// @version:5.8
// file version: 2
import type { EnemyPart } from "../Context/ThreatTypes.js"
import { type KnownDanger, nearestKnownOf } from "./BookEnemyModel.js"

/**
 * Carte de danger coupée (fiche 159). La carte s'arrête au plafond d'opérations (`buildThreatMap`, `OPS_BUDGET.THREAT_MAP`) ; elle lit ma
 * zone par coût croissant : les cases non lues sont les plus lointaines, celles où un plan aveugle m'enverrait. Le livre joue quand même : une
 * case non lue prend l'entrée de la case lue la plus dangereuse de l'anneau (cases lues voisines d'une case non lue), ou celle de sa case lue la
 * plus proche (`nearestKnownOf`) si elle est plus dangereuse. Lecture prudente, pas un seuil : le score choisit entre rester sur les cases lues
 * et avancer. Mesure (fiche 159, 21 tours coupés de J9 à la version 3, rejoués) : 33 des 297 cases non lues ont un danger réel au-dessus de
 * l'anneau, dans 10 tours (le plus souvent une carte coupée tôt, ennemis au-delà de l'anneau).
 *
 * Règle « qui me vise » lue case par case (`ThreatMap.aimersAt`) : seuls les ennemis qui me visent sur une case non lue peuvent y avoir une
 * part. Son danger est alors au plus la somme de leurs plus fortes parts lues ; un ennemi sans part lue compte pour la plus forte part lue de
 * tous. Cette somme ne remplace la lecture ci-dessus que si elle est plus basse : une case que peu d'ennemis visent se lit moins dangereuse
 * qu'une case visée par tous. En battle royale à 10 (tournoi d'IA du 26 décembre 2026), la carte ne lisait que les 50 cases les plus proches
 * sur 142 et toutes les autres valaient le pire de l'anneau : le livre ne voyait aucune raison de s'éloigner.
 */
export interface CutMapReading {
	/** Cases non lues dont le danger est la somme des plus fortes parts lues des ennemis qui les visent, sous l'anneau (`aimersAt`). */
	readonly lowered: number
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
export function readCutMap(known: Map<number, KnownDanger>, unread: readonly Cell[], aimersAt?: (cell: Cell) => readonly number[] | null): CutMapReading {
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
	// Plus forte part lue de chaque ennemi, et la plus forte de toutes (ennemi qui vise une case non lue sans aucune part lue).
	const strongest = new Map<number, EnemyPart>()
	let top = 0
	if (aimersAt !== undefined) {
		for (const entry of known.values()) {
			for (const part of entry.parts ?? []) {
				const held = strongest.get(part.enemyId)
				if (held === undefined || part.damage > held.damage) strongest.set(part.enemyId, part)
				if (part.damage > top) top = part.damage
			}
		}
	}
	let raised = 0
	let raisedDanger = 0
	let lowered = 0
	coords.forEach(({ cell, x, y }, i) => {
		const base = bases[i]
		if (base === null || base === undefined) return
		const aimers = aimersAt === undefined ? null : aimersAt(cell)
		if (aimers !== null) {
			let sum = 0
			const parts: EnemyPart[] = []
			for (const id of aimers) {
				const part = strongest.get(id)
				if (part === undefined) sum += top
				else { sum += part.damage; parts.push(part) }
			}
			if (sum < base.danger) {
				lowered++
				known.set(cell.id, { cell, x, y, danger: sum, parts, ...(base.source === undefined ? {} : { source: base.source }) })
				return
			}
		}
		if (base !== worst) { raised++; raisedDanger = Math.max(raisedDanger, base.danger) }
		known.set(cell.id, { cell, x, y, danger: base.danger, ...(base.parts === undefined ? {} : { parts: base.parts }), ...(base.source === undefined ? {} : { source: base.source }) })
	})
	return { read, unread: unread.length, ring, ringDanger: worst?.danger ?? 0, raised, raisedDanger, lowered }
}

/**
 * Journal (contexte PLANNING) : `[Book] cut threat map: 43/61 cells read; 18 unread read at the ring max 2193.6 (13 ring cells)`, puis
 * `, 2 of them at their nearest read cell (up to 2500.0)` s'il y en a, puis `, 30 of them at the sum of their aimers' strongest parts`.
 */
export function cutMapLine(reading: CutMapReading): string {
	const { read, unread, ring, ringDanger, raised, raisedDanger, lowered } = reading
	return `[Book] cut threat map: ${read}/${read + unread} cells read; ${unread} unread read at the ring max ${ringDanger.toFixed(1)} (${ring} ring cells)` +
		(raised > 0 ? `, ${raised} of them at their nearest read cell (up to ${raisedDanger.toFixed(1)})` : "") +
		(lowered > 0 ? `, ${lowered} of them at the sum of their aimers' strongest parts` : "")
}
