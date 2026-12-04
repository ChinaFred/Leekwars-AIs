// @version:5.8
// file version: 1
import { type KnownDanger, nearestKnownOf } from "./BookEnemyModel.js"

/**
 * Carte de danger coupée (fiche 159). La carte s'arrête au plafond d'opérations (`buildThreatMap`, `OPS_BUDGET.THREAT_MAP`) ; elle lit ma
 * zone par coût croissant : les cases non lues sont les plus lointaines, celles où un plan aveugle m'enverrait. Le livre joue quand même : une
 * case non lue prend l'entrée de la case lue la plus dangereuse de l'anneau (cases lues voisines d'une case non lue), ou celle de sa case lue la
 * plus proche (`nearestKnownOf`) si elle est plus dangereuse. Lecture prudente, pas un seuil : le score choisit entre rester sur les cases lues
 * et avancer. Mesure (fiche 159, 21 tours coupés de J9 à la version 3, rejoués) : 33 des 297 cases non lues ont un danger réel au-dessus de
 * l'anneau, dans 10 tours (le plus souvent une carte coupée tôt, ennemis au-delà de l'anneau).
 */
export interface CutMapReading {
	/** Cases lues par la carte et cases non lues de ma zone. */
	readonly read: number
	readonly unread: number
	/** Cases de l'anneau et le plus fort danger lu sur lui (sans coffre, comme `known`). */
	readonly ring: number
	readonly ringDanger: number
	/** Cases non lues dont la case lue la plus proche est plus dangereuse que l'anneau, et le plus fort de leurs dangers. */
	readonly raised: number
	readonly raisedDanger: number
}

/**
 * Ajoute à `known` (cases lues de la carte, sans coffre) une entrée par case non lue de ma zone : sa case et ses coordonnées (une case simulée
 * au-delà lit la case non lue la plus proche), le danger, les parts par ennemi et la carte de l'entrée retenue. Les relectures de la carte sur
 * une case non lue (sans des corps, collatéral) ne trouvent rien : la carte n'a pas cette case. `known` doit avoir au moins une case lue.
 */
export function readCutMap(known: Map<number, KnownDanger>, unread: readonly Cell[]): CutMapReading {
	const read = known.size
	const coords = unread.map((cell) => ({ cell, x: cell.x, y: cell.y }))
	const missing = new Set(coords.map(({ x, y }) => x * 4096 + y))
	let worst: KnownDanger | null = null
	let ring = 0
	for (const entry of known.values()) {
		const key = entry.x * 4096 + entry.y
		if (!missing.has(key + 4096) && !missing.has(key - 4096) && !missing.has(key + 1) && !missing.has(key - 1)) continue
		ring++
		if (worst === null || entry.danger > worst.danger) worst = entry
	}
	// Cases lues les plus proches, avant tout ajout à `known`.
	const nearest = nearestKnownOf(known)
	const bases = coords.map(({ cell }) => {
		const near = nearest(cell)
		return near !== null && (worst === null || near.danger > worst.danger) ? near : worst
	})
	let raised = 0
	let raisedDanger = 0
	coords.forEach(({ cell, x, y }, i) => {
		const base = bases[i]
		if (base === null || base === undefined) return
		if (base !== worst) { raised++; raisedDanger = Math.max(raisedDanger, base.danger) }
		known.set(cell.id, { cell, x, y, danger: base.danger, ...(base.parts === undefined ? {} : { parts: base.parts }), ...(base.source === undefined ? {} : { source: base.source }) })
	})
	return { read, unread: unread.length, ring, ringDanger: worst?.danger ?? 0, raised, raisedDanger }
}

/**
 * Journal (contexte PLANNING) : `[Book] cut threat map: 43/61 cells read; 18 unread read at the ring max 2193.6 (13 ring cells)`, puis
 * `, 2 of them at their nearest read cell (up to 2500.0)` s'il y en a.
 */
export function cutMapLine(reading: CutMapReading): string {
	const { read, unread, ring, ringDanger, raised, raisedDanger } = reading
	return `[Book] cut threat map: ${read}/${read + unread} cells read; ${unread} unread read at the ring max ${ringDanger.toFixed(1)} (${ring} ring cells)` +
		(raised > 0 ? `, ${raised} of them at their nearest read cell (up to ${raisedDanger.toFixed(1)})` : "")
}
