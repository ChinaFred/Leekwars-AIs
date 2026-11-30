// @version:5.8
// file version: 13

import type { EnemyStance } from "../Context/EnemyBehavior.js"
import type { HealTp } from "../Context/EnemyMemory.js"
import { addTicks } from "../Context/ShotPlan.js"
import type { ShotHit } from "../Context/ShotPlan.js"
import type { EnemyPart, ThreatMap } from "../Context/ThreatMap.js"

/**
 * Hypothèses sur l'adversaire aux tours SIMULÉS (le tour 1 lit la carte de danger du jeu). Isolées ici : remplacer
 * `EnemyMover`, `nearestKnownOf` ou `followedDangerOf` change l'hypothèse sans toucher au faisceau.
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
 * coordonnées de `cell`, lues une fois à la construction (`cell.x` est un accesseur facturé à chaque lecture). Aux tours simulés, une
 * entrée suivie (`followedDangerOf`) remplace la part des ennemis déplacés (`followed`) par leur capacité depuis leur case simulée.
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
	readonly parts?: readonly EnemyPart[]
	/** Carte d'où viennent les parts : relue à PT réduits pour un ennemi qui paie son soin (`healingPartOf`) ; absente : pas de relecture. */
	readonly source?: ThreatMap
	/** Entrée suivie : ennemis dont la part est leur capacité depuis leur case simulée (`ThreatMap.reachOf`) ; absente : parts de la carte. */
	readonly followed?: readonly number[]
	/** Entrée suivie : la case connue d'où viennent les autres parts (relue sans des corps, `followedFreedOf`). */
	readonly known?: KnownDanger
}

/** Ennemi vivant que l'état simulé a déplacé (case ≠ sa case du tour réel) : son identifiant et sa case simulée. */
export interface MovedEnemy { readonly id: number; readonly x: number; readonly y: number }

/**
 * Hypothèse des tours simulés (fiche 114) : danger de la case (`x`, `y`) quand des ennemis ont bougé dans l'état simulé. Un ennemi déplacé
 * la menace par sa capacité à la distance de sa case simulée (`ThreatMap.reachOf` de la carte de `entry` : tous ses items à portée
 * touchent depuis une case à ses PM ; majorant, ni obstacle ni ligne de vue), au lieu de sa part de la case connue ; les autres gardent
 * leur part de la case connue `entry`, ligne de vue comprise. Sans capacité lisible (carte faite à la main), sa part de la carte reste.
 * Rend `entry` si aucune part ne change de source.
 */
export function followedDangerOf(entry: KnownDanger | null, moved: readonly MovedEnemy[], x: number, y: number): KnownDanger | null {
	const source = entry?.source
	if (entry === null || source === undefined) return entry
	let parts: EnemyPart[] | null = null
	let followed: number[] | null = null
	let danger = entry.danger
	for (const enemy of moved) {
		const reach = source.reachOf(enemy.id)
		if (reach === null) continue
		const kept: EnemyPart[] = []
		for (const part of parts ?? entry.parts ?? NO_PARTS) {
			if (part.enemyId === enemy.id) danger -= part.damage
			else kept.push(part)
		}
		const part = reach(Math.abs(x - enemy.x) + Math.abs(y - enemy.y))
		if (part !== null) { kept.push(part); danger += part.damage }
		parts = kept
		if (followed === null) followed = []
		followed.push(enemy.id)
	}
	if (parts === null || followed === null) return entry
	return { cell: entry.cell, x: entry.x, y: entry.y, danger: Math.max(0, danger), parts, source, followed, known: entry }
}

/** Part relue sans des corps (`BookBeam.FreedParts`) : dégâts, coups et poison à venir. */
type FreedPart = { readonly enemyId: number; readonly damage: number; readonly hits?: readonly ShotHit[]; readonly later?: readonly number[] }

/**
 * Parts d'une entrée suivie quand les corps de `gone` ne bouchent plus rien (`BeamEnv.freedAt`), d'après celles de sa case connue
 * (`freed`, relue sans eux) : un ennemi déplacé garde sa capacité (elle ignore déjà chemins et vue), les autres prennent leur part relue ;
 * gain : celui des seuls ennemis non déplacés. Null si la case connue ne change pas.
 */
export function followedFreedOf(
	entry: KnownDanger, freed: { readonly parts: readonly FreedPart[] } | null, gone: readonly number[]
): { gain: number; parts: FreedPart[] } | null {
	const followed = entry.followed
	if (freed === null || followed === undefined) return null
	let gain = 0
	const parts: FreedPart[] = []
	for (const part of freed.parts) if (!followed.includes(part.enemyId)) { parts.push(part); gain += part.damage }
	for (const part of entry.known?.parts ?? NO_PARTS) if (!followed.includes(part.enemyId) && !gone.includes(part.enemyId)) gain -= part.damage
	for (const part of entry.parts ?? NO_PARTS) if (followed.includes(part.enemyId) && !gone.includes(part.enemyId)) parts.push(part)
	return { gain: Math.max(0, gain), parts }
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

/**
 * Part d'un ennemi qui paie son soin avant de tirer : dégâts sur la case, ticks de poison à venir de ce plan (`EnemyThreat.later`) et ses
 * coups (`ShotPlan.hits`, nombre de chaque coup pondéré par la probabilité de sa dépense : l'exposé sous mes boucliers est linéaire en
 * eux, `BookBeam.shieldedExposure`) ; `hits` absent : coups inconnus.
 */
export interface HealingPart { readonly damage: number; readonly later: readonly number[]; readonly hits?: readonly ShotHit[] }

/**
 * Part de l'ennemi `enemyId` sur cette case connue quand son soin lui prend des PT (`spent`, `EnemyMemory.healModelOf`) : espérance des plans relus à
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
