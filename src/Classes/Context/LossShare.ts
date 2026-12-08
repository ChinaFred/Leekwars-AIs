// @version:5.8
// file version: 2
import { LOSS_TEAM_EXPONENT } from "./EnemyProfile.js"

/**
 * Part des tirs d'un ennemi que je prends selon mon écart à mes poireaux alliés face à lui : écart = ma distance à l'ennemi moins celle de mon
 * allié poireau vivant le plus proche de lui (négatif : je suis devant). Fonction lisse et décroissante, 1 loin devant (la fraction du duel), 0
 * loin derrière : `½ × (1 − u / √(1 + u²))`, `u = (écart − LOSS_GAP_CENTER) / LOSS_GAP_WIDTH`. Ajustée par moindres carrés sur toute l'archive
 * (8 décembre 2026 : 5 332 phases en équipe, 6 617 parts d'ennemi annoncées, 364 combats, 31 versions ; exposition sous mes boucliers de la
 * carte rejouée, perte par ennemi lue dans `fight.json`, fraction apprise simulée phase après phase). Perte réelle / exposition : 0,479 à
 * l'écart −6 et moins, 0,297 de −2 à −1, 0,226 à 0, 0,089 de 3 à 5, 0,034 de 6 à 9 ; seul : 0,470. Chaque version jugée avec les deux
 * paramètres appris sur les autres (16 plis) : erreur quadratique de la perte prévue par ennemi 111,9 -> 105,8 PV (gain 6,1, intervalle par
 * combat 4,3 à 7,8) ; erreur absolue par tour 88,1 -> 75,1 (gain 13,1, 11,8 à 14,4) ; subi / prévu hors pli devant (écart ≤ −3) 1,33 -> 1,05
 * (1,01 à 1,09), à hauteur (−2 à 2) 0,76 -> 1,03 (0,95 à 1,11), derrière (≥ 3) 0,25 -> 1,14 (0,89 à 1,44). Logistique et arc tangente :
 * même erreur (105,6 et 105,7), queue derrière moins juste (1,27 et 1,06 ; 6 et plus : 1,36 et 0,68 contre 0,88).
 * Hypothèses du modèle : distance de Manhattan sans obstacle ni ligne de vue ; alliés à leur case du moment (ils ne bougent pas avant la phase
 * adverse, ni aux tours simulés) ; mes bulbes et ceux des alliés ne comptent pas (comptés comme alliés : gain 5,3 au lieu de 6,1, devant 1,15,
 * derrière 0,70) ; mesuré sur les cases que le livre a choisies. Non corrigé : subi / prévu 1,24 en équipe sans bulbe à moi (1,00 avec), 1,13
 * à deux poireaux et 0,95 à trois (amplitude et exposant de n libres : gain 6,3 au lieu de 6,1, non gardés).
 */
export const LOSS_GAP_CENTER = -0.5
export const LOSS_GAP_WIDTH = 4.5

/** Part des tirs à cet écart (`LOSS_GAP_CENTER`, `LOSS_GAP_WIDTH`), entre 0 et 1 ; la fraction du duel en est multipliée. */
export function lossShare(gap: number): number {
	const u = (gap - LOSS_GAP_CENTER) / LOSS_GAP_WIDTH
	return 0.5 * (1 - u / Math.sqrt(1 + u * u))
}

/**
 * Facteur de ma part face à un ennemi en (`ex`, `ey`) si je finis en (`x`, `y`) : `lossShare(écart)` / part moyenne d'un poireau parmi n
 * (`n^-LOSS_TEAM_EXPONENT`, déjà dans `EnemyProfile.lossFraction`). Il multiplie la fraction apprise à la lecture (livre) et l'exposition
 * annoncée à l'apprentissage (`EnemyMemory.endMyTurn`) : le relevé reste à l'échelle de la part moyenne, que lisent sans position la garde d'un
 * allié, la sortie du chef et le journal.
 */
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
	const scale = Math.pow(count + 1, LOSS_TEAM_EXPONENT)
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
		let share = shares.get(gap)
		if (share === undefined) shares.set(gap, share = scale * lossShare(gap))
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
