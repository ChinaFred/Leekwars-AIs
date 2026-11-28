// @version:5.8
// file version: 4

import type { EnemyStance } from "../Context/EnemyBehavior.js"
import type { EnemyHealing } from "../Context/EnemyProfile.js"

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
 * sans entrer dans un obstacle ni une case occupée, et s'arrête au contact. Non vérifiée en combat.
 */
export const advanceTowardMe: EnemyMover = (enemy, me) => {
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
			const next = Field.cellFromXY(cell.x + sx, cell.y + sy)
			if (next !== null && !next.obstacle && next.entity === null) { cell = next; moved = true; break }
		}
		if (!moved) break
	}
	return cell
}

/**
 * Hypothèse d'un ennemi à posture défensive (`EnemyBehavior.ts`) : il recule de ses PM, un pas à la fois sur l'axe de plus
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
 * Hypothèse choisie par ennemi : recul s'il est `defensive` ; sinon avance vers moi, SAUF s'il ne s'est pas rapproché à son
 * dernier tour observé (`approaching` faux : il tient sa distance) : il reste alors là. Sans cela le faisceau attend un ennemi
 * qui ne vient pas et reporte son tir de tour en tour (combat 55039476, tours 9 à 64).
 */
export function moverByStance(stanceOf: (enemyId: number) => EnemyStance, approaching: (enemyId: number) => boolean = () => true): EnemyMover {
	return (enemy, me) => {
		if (enemy.id === undefined) return advanceTowardMe(enemy, me)
		if (stanceOf(enemy.id) === "defensive") return retreatFromMe(enemy, me)
		return approaching(enemy.id) ? advanceTowardMe(enemy, me) : stayStill(enemy, me)
	}
}

/**
 * PV que l'ennemi `enemyId` récupère pendant sa phase qui suit mon tour simulé `simulatedTurn - 1` (1 = la phase qui suit mon tour
 * courant). Hypothèse isolée comme `EnemyMover` : le faisceau n'en lit que ce nombre.
 */
export type EnemyRecovery = (enemyId: number, simulatedTurn: number) => number

/** Hypothèse par défaut : aucun soin (comportement d'avant la simulation du soin adverse). */
export const noRecovery: EnemyRecovery = () => 0

/**
 * Soin disponible à la phase `simulatedTurn` d'après ce qui est connu : somme des soins des puces prêtes à cette phase (recharge
 * restante ≤ `simulatedTurn − 1`, puis une fois tous les `recharge + 1` tours), bornée par le soin moyen mesuré (`averageHeal`)
 * quand il est positif : le plus petit des deux si les deux existent, sinon l'un des deux, sinon 0. Non vérifiée en combat : elle
 * suppose que l'ennemi relance chaque puce de soin dès qu'elle est prête.
 */
export function availableRecovery(healing: EnemyHealing | null, simulatedTurn: number): number {
	if (healing === null) return 0
	let chips = 0
	for (const chip of healing.chips) {
		const wait = simulatedTurn - 1 - chip.remaining
		if (wait >= 0 && (chip.cooldown === Infinity ? wait === 0 : wait % (chip.cooldown + 1) === 0)) chips += chip.heal
	}
	const measured = healing.average > 0
	if (healing.chips.length === 0) return measured ? healing.average : 0
	return measured ? Math.min(chips, healing.average) : chips
}

/** Fournisseur de soin branché sur la mémoire de l'ennemi (`EnemyMemory.healingOf`). */
export function recoveryByHealing(healingOf: (enemyId: number) => EnemyHealing | null): EnemyRecovery {
	return (enemyId, simulatedTurn) => availableRecovery(healingOf(enemyId), simulatedTurn)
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
