// @version:5.8
// file version: 6

import type { EnemyStance } from "../Context/EnemyBehavior.js"

/**
 * Hypothèses sur l'adversaire aux tours SIMULÉS (le tour 1 lit la carte de danger du jeu). Isolées ici : remplacer
 * `EnemyMover` ou `futureDangerOf` change l'hypothèse sans toucher au faisceau.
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
 * Danger d'une case hors de la carte du tour 1 : celui de la case connue la plus proche (Manhattan). Hypothèse simple :
 * la menace dépend surtout de la distance aux ennemis, pas de la case exacte.
 */
export function futureDangerOf(known: ReadonlyMap<number, { cell: Cell; danger: number }>): (cell: Cell) => number {
	const memo = new Map<number, number>()
	return (cell) => {
		const key = cell.x * 4096 + cell.y
		const direct = known.get(key)
		if (direct !== undefined) return direct.danger
		let value = memo.get(key)
		if (value === undefined) {
			let best = Infinity
			value = 0
			for (const entry of known.values()) {
				const distance = Math.abs(entry.cell.x - cell.x) + Math.abs(entry.cell.y - cell.y)
				if (distance < best) { best = distance; value = entry.danger }
			}
			memo.set(key, value)
		}
		return value
	}
}
