// @version:5.8
// file version: 3
import { LOSS_TEAM_EXPONENT } from "./EnemyProfile.js"

/**
 * Part de la perte devant mes alliés. Écart = ma distance à l'ennemi moins celle de mon poireau allié vivant le plus proche de lui (négatif : je
 * suis devant). Seul devant, je prends plus que la part moyenne d'un poireau parmi n (`n^-LOSS_TEAM_EXPONENT`, `EnemyProfile.lossFraction`) : le
 * facteur `frontShare` monte de 1 (écart ≥ `LOSS_FRONT_START`) vers `n^LOSS_TEAM_EXPONENT` (la fraction du duel) loin devant, sans marche :
 * `1 + (n^0,4 − 1) × u² / (1 + u²)`, `u = (LOSS_FRONT_START − écart) / LOSS_FRONT_WIDTH`. Derrière un allié et à sa hauteur le facteur vaut
 * exactement 1 : la perte attendue reste celle de la part moyenne. Hypothèse de modèle assumée (décision de l'éleveur, 8 décembre 2026) : la perte
 * réelle derrière un allié est bien plus basse (réel / prévu 0,26 à l'écart ≥ 3) mais elle est mesurée sur les cases que le livre choisissait
 * avec la part moyenne, sans preuve hors de cette politique ; la baisser faisait avancer les suiveurs sans gain sur des cases plus dangereuses
 * (banc v33 à v40 : 35 tours, +148 de danger brut en moyenne).
 * Ajusté par moindres carrés sur toute l'archive (8 décembre 2026, version 40 comprise : 380 combats en équipe, 31 versions, 7 292 parts d'ennemi
 * annoncées ; exposition sous mes boucliers de la carte rejouée à la case réellement jouée, perte par ennemi lue dans `fight.json`, fraction
 * apprise simulée phase après phase). Chaque version jugée avec les deux paramètres appris sur les autres (18 plis, −1 et 2 dans 16) : erreur
 * quadratique de la perte prévue par ennemi 116,5 -> 114,4 PV (gain 2,1, intervalle par combat 1,4 à 2,9 ; 23 versions sur 31 ; la version 40
 * seule, 178 parts : 114,3 -> 117,6) ; réel / prévu hors pli devant (écart ≤ −3) 1,37 -> 1,10 (1,06 à 1,15), à hauteur (−2 à 2) 0,81 -> 0,83,
 * derrière (≥ 3) 0,26 -> 0,27 (non corrigés, voulu). La forme à deux côtés d'avant (part réduite derrière) gagnait 5,6 sur les mêmes données.
 * Hypothèses : distance de Manhattan sans obstacle ni ligne de vue ; alliés à leur case du moment (ils ne bougent pas avant la phase adverse, ni
 * aux tours simulés) ; mes bulbes et ceux des alliés ne comptent pas.
 */
export const LOSS_FRONT_START = -1
export const LOSS_FRONT_WIDTH = 2

/**
 * Facteur de ma part à cet écart, parmi `leeks` poireaux vivants de mon camp (moi compris) : 1 à `LOSS_FRONT_START` et au-delà (à hauteur,
 * derrière), croissant devant jusqu'à `leeks^LOSS_TEAM_EXPONENT`. Il multiplie la fraction apprise à la lecture (livre) et l'exposition annoncée à
 * l'apprentissage (`EnemyMemory.endMyTurn`).
 */
export function frontShare(gap: number, leeks: number): number {
	if (gap >= LOSS_FRONT_START) return 1
	const u = (LOSS_FRONT_START - gap) / LOSS_FRONT_WIDTH
	const v = u * u
	return 1 + (Math.pow(leeks, LOSS_TEAM_EXPONENT) - 1) * v / (1 + v)
}

/** Facteur de ma part face à un ennemi en (`ex`, `ey`) si je finis en (`x`, `y`) (`frontShare` de l'écart). */
export type TeamShare = (x: number, y: number, ex: number, ey: number) => number

/**
 * Facteur de part du tour, pour les poireaux alliés vivants `allies` (sans moi ni invocations) lus une fois ; null sans allié poireau vivant
 * (solo, seul survivant : la fraction du duel, inchangée). Distance de l'allié le plus proche d'une case d'ennemi et facteur d'un écart mémoïsés.
 */
export function teamShareOf(allies: readonly Entity[]): TeamShare | null {
	const xs: number[] = []
	const ys: number[] = []
	for (const ally of allies) {
		if (!(ally.life > 0)) continue
		const cell = ally.cell
		xs.push(cell.x)
		ys.push(cell.y)
	}
	const count = xs.length
	if (count === 0) return null
	const fronts = new Map<number, number>()
	const shares = new Map<number, number>()
	return (x, y, ex, ey) => {
		// Coordonnées de la grille entre −64 et 63.
		const key = (ex + 64) * 128 + ey + 64
		let front = fronts.get(key)
		if (front === undefined) {
			front = Number.POSITIVE_INFINITY
			for (let i = 0; i < count; i++) front = Math.min(front, Math.abs(xs[i]! - ex) + Math.abs(ys[i]! - ey))
			fronts.set(key, front)
		}
		const gap = Math.abs(x - ex) + Math.abs(y - ey) - front
		if (gap >= LOSS_FRONT_START) return 1
		let share = shares.get(gap)
		if (share === undefined) shares.set(gap, share = frontShare(gap, count + 1))
		return share
	}
}

/** Ennemi d'un état du livre (`SimEnemy`) : son id et sa case simulée. */
interface PlacedEnemy {
	readonly enemy: { readonly id: number }
	readonly cell: { readonly x: number; readonly y: number }
}

/**
 * Facteur de part lu par le livre (`BookPlanner.rateOfEntry`) : pour ma case finale `cell` et l'ennemi `enemyId`, à sa case de l'état
 * (`enemies`), sinon à sa case réelle (`realOf` : un ennemi de la carte hors de l'état), sinon 1. La case d'un allié (jamais une de mes cases
 * finales : elle est occupée) rend 1 : le danger qu'il y court (`BeamGuard`, fiche 146) garde la part moyenne. Null sans allié poireau vivant.
 * Coût (8 décembre 2026, banc v33 à v39 : 1 308 lectures par tour de Kassbi en équipe, 13 états, 172 couples ennemi et case distincts) : la
 * case de l'ennemi est cherchée une fois par état (`enemies`, comparé par identité) et le facteur calculé une fois par case d'ennemi et case
 * finale ; mêmes valeurs qu'un calcul à chaque lecture.
 */
export function cellShareOf(
	allies: readonly Entity[], realOf: (enemyId: number) => { readonly x: number; readonly y: number } | undefined
): ((cell: Cell, enemyId: number, enemies: readonly PlacedEnemy[]) => number) | null {
	const share = teamShareOf(allies)
	if (share === null) return null
	const held = new Set<number>()
	for (const ally of allies) if (ally.life > 0) held.add(ally.cell.id)
	/** Facteurs déjà calculés pour un ennemi à cette case, par case finale ; `x` null : ennemi sans case connue, facteur 1. */
	interface Row { readonly x: number | null; readonly y: number; readonly at: Map<number, number> }
	const rows = new Map<number, Row>()
	const rowAt = (at: { readonly x: number; readonly y: number } | undefined): Row => {
		const key = at === undefined ? -1 : (at.x + 64) * 128 + at.y + 64
		let row = rows.get(key)
		if (row === undefined) rows.set(key, row = { x: at === undefined ? null : at.x, y: at === undefined ? 0 : at.y, at: new Map() })
		return row
	}
	let state: readonly PlacedEnemy[] | null = null
	let rowOf = new Map<number, Row>()
	return (cell, enemyId, enemies) => {
		if (enemies !== state) {
			state = enemies
			rowOf = new Map()
		}
		let row = rowOf.get(enemyId)
		if (row === undefined) {
			let at: { readonly x: number; readonly y: number } | undefined
			for (const enemy of enemies) if (enemy.enemy.id === enemyId) { at = enemy.cell; break }
			rowOf.set(enemyId, row = rowAt(at ?? realOf(enemyId)))
		}
		let value = row.at.get(cell.id)
		if (value === undefined) row.at.set(cell.id, value = row.x === null || held.has(cell.id) ? 1 : share(cell.x, cell.y, row.x, row.y))
		return value
	}
}
