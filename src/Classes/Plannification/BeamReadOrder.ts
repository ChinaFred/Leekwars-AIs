// @version:5.8
// file version: 1
import { shapeOf } from "./CombatBook.js"
import type { SimEnemy, Zone } from "./BeamTypes.js"

/**
 * Ordre dans lequel le tour joué lit les cases de ma zone (`BeamExpand.expandTurn`). Il ne compte que pour une lecture coupée par la réserve
 * (`BookBudget.readRoom`) : une lecture complète note les mêmes candidats, quel que soit l'ordre.
 */

/**
 * Ordre de lecture des cases du tour joué (demande de l'éleveur du 20 décembre 2026) : d'abord les cases d'où le plus d'items du livre portent
 * sur une cible vivante (`usable` : items utilisables à cette distance et dans cette forme, ligne de vue supposée ; le plus grand nombre sur
 * les cibles), puis à égalité l'ordre de la zone (coût croissant) ; les cases d'où rien ne porte en dernier. Une lecture complète note les
 * mêmes candidats ; seule une lecture coupée par la réserve (`BookBudget.readRoom`) change : elle garde des tirs. Au colosse du 20 décembre
 * (GrosPoivreau, 18 PM, 235 cases, ennemis à 12 cases et plus), les 109 premières cases de la zone n'en avaient aucun et le livre jouait un
 * boost et un bulbe là où le plan B tirait deux grenades. Indices de `zone.cells`.
 */
export function firingFirst(zone: Pick<Zone, "cells">, alive: readonly Pick<SimEnemy, "cell" | "life">[], usable: (distance: number, shape: number) => number): number[] {
	const counts = zone.cells.map((entry) => {
		const cell = entry.cell
		let best = 0
		for (const enemy of alive) {
			if (enemy.life <= 0) continue
			const dx = cell.x - enemy.cell.x
			const dy = cell.y - enemy.cell.y
			let bits = usable(Math.abs(dx) + Math.abs(dy), shapeOf(dx, dy))
			let count = 0
			while (bits !== 0) { bits &= bits - 1; count++ }
			if (count > best) best = count
		}
		return best
	})
	return counts.map((_count, index) => index).sort((a, b) => counts[b]! - counts[a]! || a - b)
}

/**
 * Place en deuxième dans l'ordre de lecture (`firingFirst`) la case la moins dangereuse de la zone (`dangers`, par indice de `zone.cells` ; à
 * égalité la première de l'ordre : rien ne bouge quand la zone est sans danger, ni quand la case la plus sûre est déjà lue en premier ou en
 * deuxième). Une lecture coupée par la réserve garde ainsi un abri à côté de ses tirs, et les poids du profil choisissent entre les deux ; la
 * première case reste une case de tir. En battle royale du tournoi d'IA (26 décembre 2026, 10 poireaux), le livre ne lisait que 4 cases sur
 * 142, toutes de tir, et ne pouvait pas s'écarter quel que soit le poids de la survie. Rend `order`, modifié.
 */
export function shelterSecond(order: number[], dangers: readonly number[]): number[] {
	let best = 0
	for (let at = 1; at < order.length; at++) {
		if (dangers[order[at]!]! < dangers[order[best]!]!) best = at
	}
	if (best > 1) {
		const shelter = order[best]!
		order.copyWithin(2, 1, best)
		order[1] = shelter
	}
	return order
}
