// @version:5.8
// file version: 11

import type { EnemyStance } from "../Context/EnemyBehavior.js"
import type { HealCast } from "../Context/EnemyMemory.js"
import { addTicks } from "../Context/ShotPlan.js"
import type { ShotHit } from "../Context/ShotPlan.js"
import type { EnemyThreat, ThreatMap } from "../Context/ThreatMap.js"

/**
 * Hypothèses sur l'adversaire aux tours SIMULÉS (le tour 1 lit la carte de danger du jeu). Isolées ici : remplacer
 * `EnemyMover` ou `nearestKnownOf` change l'hypothèse sans toucher au faisceau.
 */

/** Position de l'ennemi après son tour, sachant que je finis le mien sur `me`. */
export type EnemyMover = (enemy: { cell: Cell; mp: number; id?: number }, me: Cell) => Cell

/** Hypothèse « il reste là ». */
export const stayStill: EnemyMover = (enemy) => enemy.cell

/**
 * Hypothèse par défaut : il avance vers moi de ses PM, un pas à la fois sur l'axe de plus grand écart (puis l'autre),
 * sans entrer dans un obstacle ni une case occupée, et s'arrête au contact. Non vérifiée en combat. Mêmes pas pour les cases
 * candidates du bulbe simulé (`BookSummon.ts`, vers sa cible ou vers moi), avec un cache de cases (`cellAt`).
 */
export const advanceTowardMe: EnemyMover = (enemy, me) => advanceToward(enemy, me, (x, y) => Field.cellFromXY(x, y))

export function advanceToward(enemy: { cell: Cell; mp: number }, me: Cell, cellAt: (x: number, y: number) => Cell | null): Cell {
	let cell = enemy.cell
	for (let step = 0; step < enemy.mp; step++) {
		const dx = me.x - cell.x
		const dy = me.y - cell.y
		if (Math.abs(dx) + Math.abs(dy) <= 1) break
		const axes: Array<[number, number]> = Math.abs(dx) >= Math.abs(dy)
			? [[Math.sign(dx), 0], [0, Math.sign(dy)]] : [[0, Math.sign(dy)], [Math.sign(dx), 0]]
		let moved = false
		for (const [sx, sy] of axes) {
			if (sx === 0 && sy === 0) continue
			const next = cellAt(cell.x + sx, cell.y + sy)
			if (next !== null && !next.obstacle && next.entity === null) { cell = next; moved = true; break }
		}
		if (!moved) break
	}
	return cell
}

/**
 * Hypothèse d'un ennemi à posture défensive qui vient de fuir (`EnemyBehavior.ts`) : il recule de ses PM, un pas à la fois sur l'axe de plus
 * grand écart (puis l'autre), uniquement si le pas l'éloigne de moi ; il s'arrête contre un obstacle, une entité ou le bord.
 * Ni soin ni armure simulés. Non vérifiée en combat.
 */
export const retreatFromMe: EnemyMover = (enemy, me) => {
	let cell = enemy.cell
	for (let step = 0; step < enemy.mp; step++) {
		const dx = cell.x - me.x
		const dy = cell.y - me.y
		const away = (delta: number): number => delta === 0 ? 1 : Math.sign(delta)
		const axes: Array<[number, number]> = Math.abs(dx) >= Math.abs(dy)
			? [[away(dx), 0], [0, away(dy)]] : [[0, away(dy)], [away(dx), 0]]
		let moved = false
		for (const [sx, sy] of axes) {
			const next = Field.cellFromXY(cell.x + sx, cell.y + sy)
			if (next !== null && !next.obstacle && next.entity === null) { cell = next; moved = true; break }
		}
		if (!moved) break
	}
	return cell
}

/**
 * Hypothèse choisie par ennemi : recul s'il est `defensive` ET a fui à son dernier tour observé (`retreating`) ; sinon avance
 * vers moi, SAUF s'il ne s'est pas rapproché à son dernier tour observé (`approaching` faux : il tient sa distance) : il reste
 * alors là. La posture compte soin et armure comme défensifs : un soigneur immobile n'est plus imaginé en fuite (combat 55082502,
 * 59 tours `defensive` pour 0 fuite). Sans cela le faisceau attend un ennemi qui ne vient pas et reporte son tir de tour en tour
 * (combat 55039476, tours 9 à 64). Défauts : sans observation, il avance et ne recule pas.
 */
export function moverByStance(stanceOf: (enemyId: number) => EnemyStance, approaching: (enemyId: number) => boolean = () => true,
	retreating: (enemyId: number) => boolean = () => false): EnemyMover {
	return (enemy, me) => {
		if (enemy.id === undefined) return advanceTowardMe(enemy, me)
		if (stanceOf(enemy.id) === "defensive" && retreating(enemy.id)) return retreatFromMe(enemy, me)
		return approaching(enemy.id) ? advanceTowardMe(enemy, me) : stayStill(enemy, me)
	}
}

/**
 * Case de la carte du tour 1 (ou de la zone du boost de PM) : son danger sans coffre et la part de chaque ennemi. `x` et `y` : les
 * coordonnées de `cell`, lues une fois à la construction (`cell.x` est un accesseur facturé à chaque lecture).
 */
export interface KnownDanger {
	readonly cell: Cell
	readonly x: number
	readonly y: number
	readonly danger: number
	/**
	 * Parts par ennemi (`ThreatMap.breakdownAt` : dégâts > 0 seulement), avec les ticks de poison de son plan qui tombent après mon
	 * prochain tour (`EnemyThreat.later`) et les coups de son plan (`EnemyThreat.hits`) ; absentes : aucune part connue.
	 */
	readonly parts?: readonly EnemyThreat[]
	/** Carte d'où viennent les parts : relue à PT réduits pour un ennemi qui paie son soin (`healingPartOf`) ; absente : pas de relecture. */
	readonly source?: ThreatMap
}

/**
 * Case connue qui donne le danger d'une case : elle-même si elle est sur la carte du tour 1, sinon la case connue la plus proche
 * (Manhattan, la première à égalité) ; null sans case connue. Hypothèse simple : la menace dépend surtout de la distance aux
 * ennemis, pas de la case exacte. L'entrée est mémoïsée par case : danger et parts par ennemi se lisent sur la même. `known` et le
 * mémo sont indexés par `cell.id` ; les coordonnées d'une case inconnue sont lues une fois, celles des cases connues dans l'entrée.
 */
export function nearestKnownOf(known: ReadonlyMap<number, KnownDanger>): (cell: Cell) => KnownDanger | null {
	const memo = new Map<number, KnownDanger | null>()
	return (cell) => {
		const key = cell.id
		const direct = known.get(key)
		if (direct !== undefined) return direct
		let nearest = memo.get(key)
		if (nearest === undefined) {
			const x = cell.x
			const y = cell.y
			let best = Infinity
			nearest = null
			for (const entry of known.values()) {
				const distance = Math.abs(entry.x - x) + Math.abs(entry.y - y)
				if (distance < best) { best = distance; nearest = entry }
			}
			memo.set(key, nearest)
		}
		return nearest
	}
}

/** Part de l'ennemi `enemyId` dans le danger de cette case connue ; 0 sans case ou sans part. */
export function partOf(entry: KnownDanger | null, enemyId: number): number {
	if (entry === null || entry.parts === undefined) return 0
	for (const part of entry.parts) if (part.enemyId === enemyId) return part.damage
	return 0
}

const NO_PARTS: NonNullable<KnownDanger["parts"]> = []

/** Parts par ennemi de cette case connue (coups des plans compris) ; vide sans case ou sans part. */
export function partsOf(entry: KnownDanger | null): NonNullable<KnownDanger["parts"]> {
	return entry === null || entry.parts === undefined ? NO_PARTS : entry.parts
}

/** PT qu'une phase adverse simulée retire des tirs d'un ennemi pour son soin (`less`), avec leur probabilité (`weight`, somme 1). */
export interface HealTp { readonly less: number; readonly weight: number }

/**
 * PT que le soin simulé d'un ennemi prend à ses tirs, à chaque phase adverse simulée où il se soigne (`BookBeam`) : chaque puce de son
 * soin (`HealCast`) est lancée à sa cadence, indépendamment des autres. Même hypothèse que le soin attendu (`EnemyMemory.healModelOf`,
 * Σ cadence × soin moyen) : une puce de cadence 1 (cooldown 0 ou 1) est lancée à chaque phase, une de cooldown 2 une phase sur deux.
 */
export function healTpSpent(casts: readonly HealCast[]): readonly HealTp[] {
	let spread: HealTp[] = [{ less: 0, weight: 1 }]
	for (const { cost, rate } of casts) {
		const next = new Map<number, number>()
		for (const { less, weight } of spread) {
			if (rate < 1) next.set(less, (next.get(less) ?? 0) + weight * (1 - rate))
			next.set(less + cost, (next.get(less + cost) ?? 0) + weight * rate)
		}
		spread = [...next].map(([less, weight]) => ({ less, weight }))
	}
	return spread
}

/**
 * Part d'un ennemi qui paie son soin avant de tirer : dégâts sur la case, ticks de poison à venir de ce plan (`EnemyThreat.later`) et ses
 * coups (`ShotPlan.hits`, nombre de chaque coup pondéré par la probabilité de sa dépense : l'exposé sous mes boucliers est linéaire en
 * eux, `BookBeam.shieldedExposure`) ; `hits` absent : coups inconnus.
 */
export interface HealingPart { readonly damage: number; readonly later: readonly number[]; readonly hits?: readonly ShotHit[] }

/**
 * Part de l'ennemi `enemyId` sur cette case connue quand son soin lui prend des PT (`spent`, `healTpSpent`) : espérance des plans relus à
 * PT réduits sur la carte de la case (`ThreatMap.withFewerTp` : même case de tir, mêmes items qui touchent). Null : aucune part de cet
 * ennemi, ou relecture impossible (carte faite à la main) : la part de la carte reste.
 */
export function healingPartOf(entry: KnownDanger | null, enemyId: number, spent: readonly HealTp[]): HealingPart | null {
	const part = entry?.parts?.find((candidate) => candidate.enemyId === enemyId)
	const source = entry?.source
	if (part === undefined || source === undefined) return null
	let damage = 0
	const later: number[] = []
	let hits: ShotHit[] | null = []
	for (const { less, weight } of spent) {
		const plan = source.withFewerTp(part, less)
		if (plan === null) return null
		damage += weight * plan.damage
		addTicks(later, plan.later, weight)
		// Plan sans coups connus (hors plan vide) : coups inconnus pour toute la part.
		if (plan.hits === undefined) {
			if (plan.damage > 0) hits = null
		} else if (hits !== null) {
			for (const hit of plan.hits) hits.push({ ...hit, count: hit.count * weight })
		}
	}
	return hits === null ? { damage, later } : { damage, later, hits }
}

const NO_POISON: ReadonlyArray<{ readonly enemyId: number; readonly later: readonly number[] }> = []

/** Ticks de poison à venir de chaque ennemi sur cette case connue (parts avec `later`) ; vide sans case ou sans poison. */
export function poisonOf(entry: KnownDanger | null): ReadonlyArray<{ readonly enemyId: number; readonly later: readonly number[] }> {
	if (entry === null || entry.parts === undefined) return NO_POISON
	let found: Array<{ readonly enemyId: number; readonly later: readonly number[] }> | null = null
	for (const part of entry.parts) if (part.later !== undefined && part.later.length > 0) (found ??= []).push({ enemyId: part.enemyId, later: part.later })
	return found ?? NO_POISON
}
