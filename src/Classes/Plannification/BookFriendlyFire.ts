// @version:5.8
// file version: 4
import { AreaOffset, areaFactor, areaOffsets, infoOf } from "../Context/ShotPlan.js"
import { BookItem, bookItemOf } from "./BookItem.js"
import { Shield, Stats, castsNet } from "./BookDamage.js"

/**
 * Mes coups de zone sur mes entités amies (fiche 128). Moteur (`Attack.applyOnCell`, relu) : un lancer touche toute entité vivante des cases
 * de sa zone (`Area.getArea` ; aucune ligne de vue n'y est lue) que les cibles de chaque effet retiennent (`filterTarget` : camp du lanceur,
 * invocation ou non), à `1 − 0,2 × distance` de la case visée (`getPowerForCell`), avec le jet et le critique du lancer. Une seule règle pour
 * tout item de zone du livre visé sur la case de sa cible : l'item tel que l'entité amie le reçoit (`bookItemOf`, cibles « alliés » de ses
 * effets, `reachesAlly`), réduit au facteur de sa distance, sous ses boucliers, dans l'ordre joué (`castsNet`). Hors de cette règle : un item
 * d'éclaboussure (sa case visée n'a ni allié ni coffre dans sa zone, `BookAim.ts`) et le laser (ligne, sans case autour : `laserChecked`).
 */

/** Entité amie qu'un coup de zone peut toucher : poireau allié, bulbe (le mien ou celui d'un allié). */
export interface FriendBody {
	/** Identifiant de l'entité ; -1 : bulbe invoqué dans l'enchaînement. */
	readonly id: number
	readonly cell: Cell
	/** Invocation : cibles des effets (`TARGET_SUMMONS`). */
	readonly summoned: boolean
	/** PV : la perte d'un tour est plafonnée à eux. */
	readonly life: number
	/** Boucliers lus au tour réel (aucun pour un bulbe invoqué dans l'enchaînement). */
	readonly shield: Shield
	/**
	 * Prix d'un PV perdu, en points de mon score : poids du soin d'un allié du profil pour un poireau (`PlanWeights.allyHeal`) ; bulbe du terrain,
	 * ce que vaut sa vie (`bulbLifeValue`, la lecture de sa mort, fiche 172) divisé par ses PV (`BookEntities.ts`, `friendsOf`).
	 */
	readonly price: number
}

/** Un tir d'une étape : case visée (celle de la cible) et lancers dans l'ordre joué ; `counts` : nombre de cibles de la zone par indice. */
export interface ZoneShot { readonly center: Cell; readonly casts: readonly number[]; readonly counts?: readonly number[] }

export class FriendlyFire {
	/** Items du livre (bits) dont la zone peut toucher une entité amie ; 0 : aucun calcul. */
	readonly bits: number
	private readonly zones: ReadonlyArray<readonly AreaOffset[] | null>
	private readonly memo = new Map<number, BookItem | null>()

	constructor(private readonly items: readonly BookItem[]) {
		this.zones = items.map((item) => {
			if (item.splash !== undefined || item.ref === undefined) return null
			const offsets = areaOffsets(infoOf(item.ref).area)
			return offsets.length === 0 ? null : offsets
		})
		let bits = 0
		this.zones.forEach((zone, index) => {
			if (zone !== null && (this.itemAt(index, false, 0) !== null || this.itemAt(index, true, 0) !== null)) bits |= 1 << index
		})
		this.bits = bits
	}

	/** Distance de `at` à la case visée `center` si `at` est dans la zone de l'item `index` (centre exclu : la cible y est) ; -1 sinon. */
	reach(index: number, center: Cell, at: Cell): number {
		const zone = this.zones[index]
		if (zone === null || zone === undefined) return -1
		const dx = at.x - center.x
		const dy = at.y - center.y
		for (const [x, y] of zone) if (x === dx && y === dy) return Math.abs(dx) + Math.abs(dy)
		return -1
	}

	/** L'item `index` tel que le reçoit une entité amie (invocation : `summoned`) à `distance` de la case visée ; null s'il ne la touche pas. */
	itemAt(index: number, summoned: boolean, distance: number): BookItem | null {
		const key = (index * 2 + (summoned ? 1 : 0)) * 64 + Math.min(63, distance)
		let found = this.memo.get(key)
		if (found !== undefined) return found
		const item = this.items[index]!
		const base = item.ref === undefined ? null : bookItemOf(item.ref, !item.isWeapon, 0, summoned, true)
		const factor = areaFactor(distance)
		found = base === null || factor <= 0 ? null : factor === 1 ? base : {
			...base, hits: base.hits.map((hit) => hit * factor), lows: base.lows.map((low) => low * factor),
			...(base.highs === undefined ? {} : { highs: base.highs.map((high) => high * factor) }),
			...(base.ticks === undefined ? {} : { ticks: base.ticks.map((tick) => tick * factor) })
		}
		this.memo.set(key, found)
		return found
	}

	/** Items parmi `bits` dont la zone visée sur `center` touche une entité de `bodies` (bits) ; 0 si aucun. */
	maskAt(bits: number, center: Cell, bodies: readonly FriendBody[]): number {
		let mask = 0
		const zoned = bits & this.bits
		if (zoned === 0) return 0
		for (let index = 0; index < this.items.length; index++) {
			if ((zoned & (1 << index)) === 0) continue
			for (const body of bodies) {
				const distance = this.reach(index, center, body.cell)
				if (distance > 0 && this.itemAt(index, body.summoned, distance) !== null) { mask |= 1 << index; break }
			}
		}
		return mask
	}

	/**
	 * PV que les lancers du tir `shot` retirent à `body` (statistiques du tireur `stats`, avant le plafond par ses PV) : appel pour une case
	 * visée et une entité amie données.
	 */
	hurtOn(shot: ZoneShot, body: FriendBody, stats: Stats): number {
		let received: Array<BookItem | null> | null = null
		for (const index of shot.casts) {
			if ((this.bits & (1 << index)) === 0) continue
			const distance = this.reach(index, shot.center, body.cell)
			const item = distance > 0 ? this.itemAt(index, body.summoned, distance) : null
			if (item !== null) (received ??= new Array<BookItem | null>(this.items.length).fill(null))[index] = item
		}
		return received === null ? 0 : castsNet(received, shot.casts, stats, body.shield, (index) => this.items[index]!.self, shot.counts)
	}

	/** PV retirés aux entités amies par les tirs `shots` (chacune plafonnée à ses PV) et leur prix en points (`FriendBody.price`). */
	lossOf(shots: readonly ZoneShot[], bodies: readonly FriendBody[], stats: Stats): { readonly hurt: number; readonly loss: number } {
		let hurt = 0
		let loss = 0
		for (const body of bodies) {
			let taken = 0
			for (const shot of shots) taken += this.hurtOn(shot, body, stats)
			taken = Math.min(Math.max(0, body.life), taken)
			hurt += taken
			loss += body.price * taken
		}
		return { hurt, loss }
	}
}

const fires = new WeakMap<readonly BookItem[], FriendlyFire>()

/** Modèle des coups de zone d'un livre (items `items`), une fois par livre. */
export function friendlyFireOf(items: readonly BookItem[]): FriendlyFire {
	let fire = fires.get(items)
	if (fire === undefined) fires.set(items, fire = new FriendlyFire(items))
	return fire
}
