// @version:5.8
// file version: 3
import { type LeapCells, computeLeapCells } from "../Context/Movement.js"
import type { ReachableOptions } from "../Context/ReachableCells.js"
import type { SimState, Zone, ZoneCell } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import type { BookBudget } from "./BookBudget.js"
import type { Catalog, LeapItem } from "./BookCatalog.js"
import type { KnownDanger } from "./BookEnemyModel.js"
import type { TacticalContext } from "./TacticalTypes.js"

/**
 * Mes sauts dans le faisceau (fiche 144) : zones atteintes avec un saut (`Movement.computeLeapCells` : marcher, sauter sur une case libre,
 * marcher) ajoutées à la zone d'un état (`BeamEnv.leapZone`), lues par les seules variantes de ce saut (`Variant.leap`).
 */

/** Case d'une zone de saut, ses coordonnées (lues par le parcours) et sa route. */
interface LeapEntry { readonly zone: ZoneCell; readonly x: number; readonly y: number }

/** Entrées d'une zone de saut pour le faisceau : chaque case, son coût en PM et sa route (`ZoneCell.leap`). */
function leapEntries(zone: LeapCells, item: LeapItem): LeapEntry[] {
	const entries: LeapEntry[] = []
	for (const entry of zone.entries()) {
		const route = zone.routeAt(entry.x, entry.y)
		if (route !== null) entries.push({ zone: { cell: entry.cell, cost: entry.cost, leap: { item, route } }, x: entry.x, y: entry.y })
	}
	return entries
}

/**
 * Sauts du faisceau, ou null sans puce de saut. Tour 0 : pour chaque saut prêt et payable, sa zone et sa carte de danger demandées à
 * l'observation (`TacticalContext.leapZone`, une fois) ; ses cases en plus entrent dans `known` (le danger des tours simulés les voit).
 * Indisponibles (absentes, tronquées, danger inconnu) : ce saut n'est pas une variante au tour 0 (`rootLeaps`). Tours simulés : sa zone depuis
 * la case de l'état, à ses PM, sans les murs que `walls` retire (fiche 328 : mes bulbes qui bougent) ; danger : `nearestKnown`. Zone complétée
 * mémoïsée par zone de base et saut.
 */
export function leapsOf(
	me: Me, context: TacticalContext, catalog: Catalog, cooldowns: readonly number[], known: Map<number, KnownDanger>, budget: BookBudget,
	walls: ReachableOptions = {}
): Required<Pick<BeamEnv, "leapZone" | "rootLeaps">> | null {
	if (catalog.leaps.length === 0) return null
	const roots = new Map<Chip, readonly LeapEntry[]>()
	for (const leap of context.leapZone === undefined ? [] : catalog.leaps) {
		if (cooldowns[catalog.chipIndex.get(leap.chip)!] !== 0 || leap.cost > me.tp) continue
		const found = context.leapZone!(leap.chip)
		if (found === null || found.reachable.truncated || found.threat.truncated || found.threat.inputsTruncated) continue
		const entries = leapEntries(found.reachable, leap)
		const extra: KnownDanger[] = []
		let unknown = false
		for (const { zone: entry, x, y } of entries) {
			if (known.has(entry.cell.id)) continue
			const danger = found.threat.dangerAt(entry.cell)
			if (danger === null || !Number.isFinite(danger) || danger < 0) { unknown = true; break }
			extra.push({ cell: entry.cell, x, y, danger, parts: found.threat.breakdownAt(entry.cell), source: found.threat })
		}
		if (unknown) continue
		for (const entry of extra) known.set(entry.cell.id, entry)
		roots.set(leap.chip, entries)
	}
	const merged = new WeakMap<Zone, Map<Chip, Zone>>()
	const leapZone = (state: SimState, k: number, base: Zone, leap: LeapItem): Zone | null => {
		let byLeap = merged.get(base)
		if (byLeap === undefined) merged.set(base, byLeap = new Map())
		let zone = byLeap.get(leap.chip)
		if (zone !== undefined) return zone
		let entries = k === 0 ? roots.get(leap.chip) : undefined
		if (k > 0) {
			const computed = computeLeapCells({ id: me.id, cell: state.cell }, state.mp, Fight.turn + k, leap.cast, walls)
			budget.tick(computed.size * 4)
			entries = leapEntries(computed, leap)
		}
		if (entries === undefined) return null
		const byKey = new Map(base.byKey)
		entries.forEach((entry, i) => { const key = entry.x * 4096 + entry.y; if (!byKey.has(key)) byKey.set(key, base.cells.length + i) })
		byLeap.set(leap.chip, zone = { cells: [...base.cells, ...entries.map((entry) => entry.zone)], byKey })
		return zone
	}
	return { leapZone, rootLeaps: new Set(roots.keys()) }
}
