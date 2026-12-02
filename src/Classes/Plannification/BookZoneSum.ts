// @version:5.8
// file version: 1
import { AreaOffset, areaFactor, areaOffsets, infoOf } from "../Context/ShotPlan.js"
import { BookItem, bookItemOf } from "./BookItem.js"
import { Shield, Stats, castsNet } from "./BookDamage.js"

/**
 * Ce que mes lancers de zone font aux AUTRES ennemis de leur zone (fiche 145 : un lancer de zone vaut la somme de ses effets sur toutes les
 * entités de sa zone ; la cible est comptée par la table, mes entités amies par `BookFriendlyFire.ts`, moi jamais : une puce qui me toucherait
 * n'est pas lancée de si près, `selfRadius`, `BookAim.ts`). Moteur (`Attack.applyOnCell`, relu) : toute entité vivante des cases de la zone
 * (`Area.getArea`, centre compris), que les cibles de chaque effet retiennent (`filterTarget`), à `1 − 0,2 × distance` de la case visée
 * (`getPowerForCell`), avec le jet et le critique du lancer. Une seule règle pour tout item de zone du livre : l'item tel que l'ennemi le
 * reçoit (`bookItemOf`, cibles « ennemis » de ses effets, invocation ou non), au facteur de sa distance, sous ses boucliers, dans l'ordre
 * joué (`castsNet`). Case visée : celle de la cible pour un tir direct, la case visée de l'item d'éclaboussure (`BookAim.cellOf`) sinon.
 * Hors de cette règle : le laser (ligne, sans zone autour).
 */

/** Un tir d'une étape : lancers dans l'ordre joué, case visée de chacun (null : aucune zone lue), nombre de cibles par indice (coup multiplié). */
export interface ZoneCasts {
	readonly casts: readonly number[]
	readonly centerOf: (index: number) => Cell | null
	readonly counts?: readonly number[]
}

export class ZoneSum {
	/** Items du livre (bits) dont la zone peut toucher un ennemi autre que la cible (direct ou d'éclaboussure) ; 0 : aucun calcul. */
	readonly bits: number
	/** Plus grand rayon de zone des items de `bits` : un ennemi plus loin de la case visée n'est jamais touché. */
	readonly radius: number
	private readonly zones: ReadonlyArray<readonly AreaOffset[] | null>
	private readonly memo = new Map<number, BookItem | null>()

	constructor(private readonly items: readonly BookItem[]) {
		this.zones = items.map((item) => {
			if (item.ref === undefined) return null
			const offsets = areaOffsets(infoOf(item.ref).area)
			return offsets.length === 0 ? null : offsets
		})
		let bits = 0
		let radius = 0
		this.zones.forEach((zone, index) => {
			if (zone === null || (this.itemAt(index, false, 0) === null && this.itemAt(index, true, 0) === null)) return
			const last = zone[zone.length - 1]!
			bits |= 1 << index
			radius = Math.max(radius, Math.abs(last[0]) + Math.abs(last[1]))
		})
		this.bits = bits
		this.radius = radius
	}

	/** Distance de `at` à la case visée `center` si `at` est dans la zone de l'item `index`, centre compris ; -1 sinon. */
	reach(index: number, center: Cell, at: Cell): number {
		const zone = this.zones[index]
		if (zone === null || zone === undefined) return -1
		const dx = at.x - center.x
		const dy = at.y - center.y
		if (dx === 0 && dy === 0) return 0
		for (const [x, y] of zone) if (x === dx && y === dy) return Math.abs(dx) + Math.abs(dy)
		return -1
	}

	/** L'item `index` tel que le reçoit un ennemi (invocation : `summoned`) à `distance` de la case visée ; null s'il ne le touche pas. */
	itemAt(index: number, summoned: boolean, distance: number): BookItem | null {
		const key = (index * 2 + (summoned ? 1 : 0)) * 64 + Math.min(63, distance)
		let found = this.memo.get(key)
		if (found !== undefined) return found
		const item = this.items[index]!
		const base = item.ref === undefined ? null : bookItemOf(item.ref, !item.isWeapon, 0, summoned)
		const factor = areaFactor(distance)
		found = base === null || factor <= 0 ? null : factor === 1 ? base : {
			...base, hits: base.hits.map((hit) => hit * factor), lows: base.lows.map((low) => low * factor),
			...(base.highs === undefined ? {} : { highs: base.highs.map((high) => high * factor) }),
			...(base.ticks === undefined ? {} : { ticks: base.ticks.map((tick) => tick * factor) }),
			...(base.heal === undefined ? {} : { heal: base.heal * factor }), ...(base.rawHeal === undefined ? {} : { rawHeal: base.rawHeal * factor })
		}
		this.memo.set(key, found)
		return found
	}

	/** Items de `bits` dont la zone visée sur `center` touche un ennemi de `others` (case, invocation), bits ; 0 si aucun. */
	touching(bits: number, center: Cell, others: ReadonlyArray<{ readonly cell: Cell; readonly summoned: boolean }>): number {
		let mask = 0
		const zoned = bits & this.bits
		if (zoned === 0 || others.length === 0) return 0
		for (let index = 0; index < this.items.length; index++) {
			if ((zoned & (1 << index)) === 0) continue
			for (const other of others) {
				const distance = this.reach(index, center, other.cell)
				if (distance >= 0 && this.itemAt(index, other.summoned, distance) !== null) { mask |= 1 << index; break }
			}
		}
		return mask
	}

	/**
	 * Dégâts nets que les lancers `shot` infligent à l'ennemi en `at` (invocation : `summoned`, boucliers `shield`, statistiques du tireur
	 * `stats`), avant le plafond par ses PV ; 0 s'il n'est dans aucune zone.
	 */
	hurtOn(shot: ZoneCasts, at: Cell, summoned: boolean, shield: Shield, stats: Stats): number {
		let received: Array<BookItem | null> | null = null
		for (const index of shot.casts) {
			if ((this.bits & (1 << index)) === 0) continue
			const center = shot.centerOf(index)
			const distance = center === null ? -1 : this.reach(index, center, at)
			const item = distance >= 0 ? this.itemAt(index, summoned, distance) : null
			if (item !== null) (received ??= new Array<BookItem | null>(this.items.length).fill(null))[index] = item
		}
		return received === null ? 0 : castsNet(received, shot.casts, stats, shield, (index) => this.items[index]!.self, shot.counts)
	}
}

/**
 * Cases des ennemis vivants de `enemies` autres que `target`, dans l'ordre de l'état : les « autres ennemis » des cases visées
 * (`BookAim.cellOf`, `spread`). Le même ensemble à chaque lecture d'un couple (case de tir, cible) d'un état : même case visée.
 */
export function otherCells(enemies: ReadonlyArray<{ readonly cell: Cell; readonly life: number }>, target: { readonly cell: Cell } | null): Cell[] {
	const cells: Cell[] = []
	for (const enemy of enemies) if (enemy !== target && enemy.life > 0) cells.push(enemy.cell)
	return cells
}

const sums = new WeakMap<readonly BookItem[], ZoneSum>()

/** Modèle de mes lancers de zone sur les autres ennemis, une fois par livre (items `items`). */
export function zoneSumOf(items: readonly BookItem[]): ZoneSum {
	let sum = sums.get(items)
	if (sum === undefined) sums.set(items, sum = new ZoneSum(items))
	return sum
}
