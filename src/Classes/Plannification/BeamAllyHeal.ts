// @version:5.8
// file version: 3
import { allyBits, launchAllowed } from "../Context/ItemReach.js"
import type { ReachableCell, ReachableCells } from "../Context/ReachableCells.js"
import { infoOf } from "../Context/ShotPlan.js"
import { nextTurnStats } from "../Context/ThreatInputs.js"
import { isAllySummon } from "../../Team/TeamRoles.js"
import type { BeamEnv } from "./BeamTypes.js"
import { pureHealOf } from "./BookCatalog.js"

/**
 * Soin qu'un poireau allié soigneur me donne entre deux de mes tours simulés (fiche 136), dans `nextState` après le tour de mes bulbes : même
 * règle que leur soin sur moi (lecture de la puce `pureHealOf`, plafond à mes PV manquants après mon tour et le leur, PV de l'état suivant,
 * PV manquants du tour réel `SimState.unhealed`, valeur au poids de mon soin personnel), pesé par la chance mesurée qu'il le fasse.
 */

/**
 * Chance qu'un poireau allié soigneur me soigne à son tour quand je suis blessé et à sa portée (fiche 136) : mesurée sur les combats d'éleveur
 * de J4 à J6.1 (23 combats, rejeu du banc, PV et PV maximaux suivis, érosion comprise) : au début de son tour, Kassbi blessé à la portée exacte
 * de Poireautecteur (sa zone, son bandage prêt, portée, motif, ligne de vue du moteur), 111 soins sur 118 tours (J6.1 seul : 10 sur 14) ;
 * hors de cette portée, 0 sur 102. Paramètre du modèle, pas un seuil.
 */
export const ALLY_HEAL_CHANCE = 0.94

/** Puce de soin pur d'un allié qui m'atteint : soin moyen à sa sagesse, premier de mes tours simulés après lequel elle est prête, recharge. */
export interface AllyHeal {
	readonly chip: Chip
	readonly heal: number
	/** Tour simulé k après lequel il peut la lancer d'abord (0 : son prochain tour, juste après mon tour joué). */
	readonly first: number
	/** Recharge de base (`Chip.cooldown`) : ≤ 1, à chaque tour ; négative, une fois par combat. */
	readonly cooldown: number
}

/** Poireau allié soigneur lu au tour réel (`allyHealersOf`) : ses soins (le plus fort d'abord) et les cases d'où il les lance. */
export interface AllyHealer {
	readonly entity: Entity
	readonly heals: readonly AllyHeal[]
	/** Cases qu'il atteint à son prochain tour (zone de l'observation, ses PM de ce tour), coordonnées comprises. */
	readonly zone: readonly ReachableCell[]
	/** Bits de `heals` lançables sur `cell` depuis une case de sa zone (portée, motif, ligne de vue), mémoïsés par case. */
	reach(cell: Cell): number
}

/**
 * Hypothèse (fiche 136) : il lance chaque puce de soin dès qu'elle est prête. Elle l'est donc après mon tour simulé k si k ≥ `first` et, avec une
 * recharge c ≥ 2, si k − `first` est un multiple de c ; une fois par combat (recharge négative), au seul tour `first`.
 */
export function healReadyAt(heal: AllyHeal, k: number): boolean {
	if (k < heal.first) return false
	if (heal.cooldown < 0) return k === heal.first
	return heal.cooldown <= 1 || (k - heal.first) % heal.cooldown === 0
}

/**
 * Poireaux alliés soigneurs du tour réel, lus une fois par recherche (`BookPlanner.ts`) : poireau allié vivant (ni moi ni un bulbe) dont la zone
 * de l'observation est celle de ce tour (`zoneOf`), avec au moins une puce de soin pur dont un soin atteint un poireau allié (`pureHealOf`, sa
 * sagesse lue maintenant, cibles de ses effets), payable avec ses PT de son prochain tour (`nextTurnStats`) et prête un jour (`currentCooldownOf`, 30 opérations :
 * lue hors de son tour, une valeur ≤ 1 veut dire « prête à son prochain tour »). Aucun quand je suis un bulbe : nos poireaux ne soignent que des
 * poireaux (`BookTurn.ts`, alliés sans invocations ; mesuré : 0 soin sur 19 tours où un bulbe blessé de Kassbi était à portée de Poireautecteur).
 */
export function allyHealersOf(
	me: Me, allies: readonly Entity[], zoneOf: (id: number) => ReachableCells | null, lineOfSight: (from: Cell, to: Cell) => boolean,
	tick: (units: number) => void
): AllyHealer[] {
	if (isAllySummon(me)) return []
	const healers: AllyHealer[] = []
	for (const ally of allies) {
		if (ally.id === me.id || !(ally.life > 0) || isAllySummon(ally)) continue
		const reachable = zoneOf(ally.id)
		if (reachable === null || reachable.turn !== Fight.turn) continue
		const wisdom = ally.wisdom || 0
		let tp: number | null = null
		const heals: AllyHeal[] = []
		for (const chip of ally.chips ?? []) {
			// Ses soins qui atteignent un poireau allié (moi) seuls (`pureHealOf`, fiche 141), sa sagesse et son critique (fiche 142).
			const heal = pureHealOf(chip, wisdom, allyBits(false), ally.agility || 0)
			if (!(heal > 0)) continue
			tp ??= nextTurnStats(ally).tp
			const info = infoOf(chip)
			if (!(info.cost <= tp)) continue
			const left = typeof chip.currentCooldownOf === "function" ? chip.currentCooldownOf(ally) : 0
			const first = Math.max(0, (Number.isFinite(left) ? left : 0) - 1)
			heals.push({ chip, heal, first, cooldown: info.cooldown ?? 0 })
		}
		if (heals.length === 0) continue
		heals.sort((a, b) => b.heal - a.heal)
		const zone = [...reachable.entries()]
		const memo = new Map<number, number>()
		healers.push({
			entity: ally, heals, zone,
			reach(cell) {
				const known = memo.get(cell.id)
				if (known !== undefined) return known
				tick(1)
				let bits = 0
				const x = cell.x
				const y = cell.y
				heals.forEach((heal, i) => {
					const info = infoOf(heal.chip)
					for (const from of zone) {
						const dx = x - from.x
						const dy = y - from.y
						// Il ne lance pas depuis ma case finale (j'y suis) ; portée et motif (`launchAllowed`), puis ligne de vue si la puce l'exige.
						if ((dx === 0 && dy === 0) || !launchAllowed(info, dx, dy)) continue
						if (info.needsLos && !lineOfSight(from.cell, cell)) continue
						bits |= 1 << i
						break
					}
				})
				memo.set(cell.id, bits)
				return bits
			}
		})
	}
	return healers
}

/**
 * PV que les poireaux alliés soigneurs (`BeamEnv.allyHealers`) me rendent, en espérance, après mon tour simulé `k` fini sur `cell` avec `missing`
 * PV manquants (après mon soin et celui de mes bulbes) : pour chacun, le plus fort de ses soins prêts à ce tour (`healReadyAt`) qu'il lance sur ma
 * case depuis sa zone du tour réel (hypothèse : il y reste aux tours simulés), plafonné à ce qui me manque encore, × `ALLY_HEAL_CHANCE`. Un
 * soin par allié et par tour. 0 sans allié soigneur.
 */
export function allyHealAfter(env: BeamEnv, cell: Cell, k: number, missing: number): number {
	const healers = env.allyHealers
	if (healers === undefined || !(missing > 0)) return 0
	let left = missing
	let total = 0
	for (const healer of healers) {
		if (!(left > 0)) break
		const bits = healer.reach(cell)
		if (bits === 0) continue
		const heal = healer.heals.find((entry, i) => (bits & (1 << i)) !== 0 && healReadyAt(entry, k))
		if (heal === undefined) continue
		const gain = ALLY_HEAL_CHANCE * Math.min(left, heal.heal)
		total += gain
		left -= gain
	}
	return total
}
