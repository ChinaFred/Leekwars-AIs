// @version:5.8
// file version: 1
import { type ReachableCells, MOVE_NEIGHBOR_OFFSETS, computeReachableCells } from "../Context/ReachableCells.js"
import { isAllySummon } from "../../Team/TeamRoles.js"
import type { BeamNode, SimState, TurnStep, Zone } from "./BeamTypes.js"
import type { LeapItem } from "./BookCatalog.js"

/**
 * Mes chemins et mes bulbes (fiche 328). Le moteur fait jouer un bulbe juste après son invocateur : à mon prochain tour, mes bulbes ont déjà
 * joué et ne sont plus forcément sur leur case. Aux tours simulés de mon faisceau, un de mes bulbes qui peut bouger ne bouche donc plus mes
 * chemins (`movableBulbsOf`) ; ennemis, alliés d'un autre invocateur et bulbes immobiles restent des murs. En retour, je publie la route du
 * tour 2 de mon enchaînement retenu et, pour chacune de ses cases, les dégâts de ce tour que je perds si elle est occupée (`nextTurnRoute`) :
 * mes bulbes la lisent à leur tour (`TeamOrders.routeFor`) et paient la case finale qui la ferme (`Team/ChiefExit.ts`).
 */

/**
 * Mes bulbes vivants qui peuvent quitter leur case avant mon prochain tour (ids) : des PM (`mp` hors de son tour : ses PM totaux courants, entraves
 * comprises) et une voisine libre (dans la grille, ni obstacle ni entité). Un bulbe à 0 PM ou entouré reste un mur. Coût : les champs de mes
 * bulbes et au plus 4 cases par bulbe (`Field.cellFromXY`).
 */
export function movableBulbsOf(me: Entity): number[] {
	const ids: number[] = []
	for (const ally of Fight.getAllies()) {
		if (ally.id === me.id || !(ally.life > 0) || !isAllySummon(ally) || ally.summoner?.id !== me.id || !(ally.mp > 0)) continue
		const cell = ally.cell
		const x = cell.x
		const y = cell.y
		for (const [dx, dy] of MOVE_NEIGHBOR_OFFSETS) {
			const next = Field.cellFromXY(x + dx, y + dy)
			if (next !== null && !next.obstacle && next.entity === null) { ids.push(ally.id); break }
		}
	}
	return ids
}

/** Route du tour 2 de mon enchaînement retenu, publiée pour mes bulbes (`TeamOrders.publishRoute`). */
export interface NextTurnRoute {
	/** Dégâts du tour 2 retenu (`outcome.damage`). */
	readonly damage: number
	/** Cases de sa route dans l'ordre (ids) : marche jusqu'au saut ou à la case de tir, case d'arrivée du saut, marche jusqu'à la case de tir. */
	readonly cells: readonly number[]
	/** `lossesWith([])` : cases qui m'ôtent des dégâts du tour 2 quand elles sont seules occupées (journal du chef). */
	readonly losses: ReadonlyMap<number, number>
	/**
	 * Cases (ids) dont l'occupation m'ôte des dégâts du tour 2, et ces dégâts (> 0), quand les cases `taken` sont déjà prises (bulbes qui ont joué
	 * avant dans la manche) : dégâts du tour 2 retenu (fermé par `taken` : du meilleur encore possible) moins ceux du meilleur tour 2 possible avec
	 * `taken` et la case, parmi le tour 2 retenu et ceux des autres enchaînements du faisceau au même premier tour (0 sans aucun). Une case que je
	 * contourne dans mes PM ne coûte rien, ni celle qui me laisse un autre tour 2 d'au moins autant de dégâts.
	 */
	lossesWith(taken: readonly Cell[]): ReadonlyMap<number, number>
}

/** Zones du faisceau (`BeamEnv.zone`, `BeamEnv.leapZone`) : mémoïsées, celles que la recherche a déjà lues sont relues sans appel au jeu. */
export interface RouteZones {
	zone(state: SimState, k: number, mp: number): Zone
	leapZone?(state: SimState, k: number, base: Zone, leap: LeapItem): Zone | null
}

/** Écarts de clé des voisines (`cellKey(x, y) = x × 4096 + y`, linéaire), dans l'ordre de `MOVE_NEIGHBOR_OFFSETS`. */
const NEIGHBOR_DELTAS = MOVE_NEIGHBOR_OFFSETS.map(([dx, dy]) => dx * 4096 + dy)
const keyOf = (cell: Cell): number => cell.x * 4096 + cell.y
const NONE: ReadonlySet<number> = new Set()

/**
 * PM depuis `from` dans les cases `cells` (clés), sans les cases `blocked`, au plus `budget` : parcours en largeur en mémoire, sans appel au jeu,
 * arrêté dès que `to` est atteinte (absente : parcours entier).
 */
function distances(cells: ReadonlyMap<number, number>, from: number, blocked: ReadonlySet<number>, budget: number, to?: number): Map<number, number> {
	const seen = new Map<number, number>([[from, 0]])
	if (from === to) return seen
	const queue = [from]
	for (let head = 0; head < queue.length; head++) {
		const key = queue[head]!
		const cost = seen.get(key)!
		if (cost >= budget) break
		for (const delta of NEIGHBOR_DELTAS) {
			const next = key + delta
			if (seen.has(next) || blocked.has(next) || !cells.has(next)) continue
			seen.set(next, cost + 1)
			if (next === to) return seen
			queue.push(next)
		}
	}
	return seen
}

/** Cases d'un plus court chemin de la source de `seen` à `to` (source exclue, `to` comprise), à rebours par les distances. */
function pathTo(seen: ReadonlyMap<number, number>, to: number): number[] {
	const path: number[] = []
	let at = to
	let cost = seen.get(at)
	while (cost !== undefined && cost > 0) {
		path.push(at)
		const back = NEIGHBOR_DELTAS.map((delta) => at + delta).find((key) => seen.get(key) === cost! - 1)
		if (back === undefined) break
		at = back
		cost = cost - 1
	}
	return path.reverse()
}

/** Une étape de tour 2 lue pour la route : ses dégâts, sa case de tir, ses PM, sa zone de marche et son saut (clés de case). */
interface RouteStep {
	readonly damage: number
	readonly shot: number
	readonly budget: number
	readonly walk: ReadonlyMap<number, number>
	readonly leap: { readonly from: number; readonly to: number; readonly cells: ReadonlyMap<number, number> } | null
}

/**
 * Route publiée de l'enchaînement `node` (`NextTurnRoute`), ou null : pas de tour 2 qui tire. Le tour 2 part de la case finale du tour 1 ; ses
 * zones sont celles du faisceau (`zones`, mes bulbes mobiles non comptés comme murs). Des cases occupées ferment une étape si sa case de tir (ou son
 * départ de saut, sa case d'arrivée, puis sa case de tir) n'est plus atteignable dans les PM de l'étape (PM du tour + boost de PM de sa variante).
 * Étapes lues : le tour 2 retenu et ceux des autres enchaînements du faisceau `beam` au même premier tour (aucune nouvelle recherche). Cases
 * essayées par `lossesWith` : celles d'un plus court chemin du tour 2 retenu, ou du meilleur encore possible quand les cases prises le ferment
 * (une case hors de ce chemin le laisse ouvert).
 * Coût : des parcours en mémoire (un par case essayée et par zone, arrêtés à la case visée), coordonnées des cases de tir et de saut lues une fois.
 */
export function nextTurnRoute(zones: RouteZones, node: BeamNode, beam: readonly BeamNode[]): NextTurnRoute | null {
	const first = node.steps[0]
	const second = node.steps[1]
	if (first === undefined || second === undefined || !(second.outcome.damage > 0)) return null
	const state = second.plan.state
	const k = second.plan.k
	const startCell = state.cell
	const start = keyOf(startCell)
	// Zones lues (marche, saut) : l'id d'une case de route se lit dans celle qui la porte, à la demande.
	const read: Zone[] = []
	const ids = new Map<number, number | null>()
	const idOf = (key: number): number | null => {
		let id = ids.get(key)
		if (id === undefined) {
			id = null
			for (const zone of read) { const at = zone.byKey.get(key); if (at !== undefined) { id = zone.cells[at]!.cell.id; break } }
			ids.set(key, id)
		}
		return id
	}
	const readStep = (step: TurnStep): RouteStep | null => {
		const from = step.plan.state
		if (!(step.outcome.damage > 0) || from.cell.id !== startCell.id || from.mp !== state.mp) return null
		const budget = state.mp + step.plan.variant.mpGain
		const base = zones.zone(state, k, budget)
		const shot = keyOf(step.shotCell)
		const leap = step.plan.leap
		const zone = leap === undefined ? null : zones.leapZone?.(state, k, base, leap.item) ?? null
		if (leap !== undefined && zone === null) return null
		for (const seen of [base, zone]) if (seen !== null && !read.includes(seen)) read.push(seen)
		return leap === undefined || zone === null ? { damage: step.outcome.damage, shot, budget, walk: base.byKey, leap: null }
			: { damage: step.outcome.damage, shot, budget, walk: base.byKey, leap: { from: keyOf(leap.route.from), to: keyOf(leap.route.to), cells: zone.byKey } }
	}
	const retained = readStep(second)
	if (retained === null) return null
	const steps: RouteStep[] = [retained]
	const known = new Set<string>([second.key])
	for (const other of beam) {
		const step = other.steps[1]
		if (step === undefined || other.steps[0]!.key !== first.key || known.has(step.key)) continue
		known.add(step.key)
		const found = readStep(step)
		if (found !== null) steps.push(found)
	}
	// Distances mémoïsées par zone, puis par (départ, cases bloquées, PM, case visée).
	const walks = new Map<ReadonlyMap<number, number>, Map<string, Map<number, number>>>()
	const walkFrom = (cells: ReadonlyMap<number, number>, from: number, blocked: ReadonlySet<number>, budget: number, to?: number): Map<number, number> => {
		let byStart = walks.get(cells)
		if (byStart === undefined) walks.set(cells, byStart = new Map())
		const id = `${from}:${[...blocked].join(",")}:${budget}:${to ?? ""}`
		let found = byStart.get(id)
		if (found === undefined) byStart.set(id, found = distances(cells, from, blocked, budget, to))
		return found
	}
	const open = (step: RouteStep, blocked: ReadonlySet<number>): boolean => {
		if (blocked.has(step.shot)) return false
		if (step.leap === null) return walkFrom(step.walk, start, blocked, step.budget, step.shot).has(step.shot)
		if (blocked.has(step.leap.to)) return false
		const before = walkFrom(step.walk, start, blocked, step.budget, step.leap.from).get(step.leap.from)
		return before !== undefined && walkFrom(step.leap.cells, step.leap.to, blocked, step.budget - before, step.shot).has(step.shot)
	}
	/** Meilleure étape encore possible avec `blocked` (null : aucune). */
	const bestWith = (blocked: ReadonlySet<number>): RouteStep | null => {
		let best: RouteStep | null = null
		for (const step of steps) if ((best === null || step.damage > best.damage) && open(step, blocked)) best = step
		return best
	}
	/** Un plus court chemin de l'étape `step` avec `blocked` (clés, départ exclu). */
	const pathOf = (step: RouteStep, blocked: ReadonlySet<number>): number[] => {
		if (step.leap === null) return pathTo(walkFrom(step.walk, start, blocked, step.budget), step.shot)
		const walked = walkFrom(step.walk, start, blocked, step.budget)
		const landed = walkFrom(step.leap.cells, step.leap.to, blocked, step.budget - (walked.get(step.leap.from) ?? 0))
		return [...pathTo(walked, step.leap.from), step.leap.to, ...pathTo(landed, step.shot)]
	}
	const lossesWith = (taken: readonly Cell[]): ReadonlyMap<number, number> => {
		const blocked = new Set(taken.map(keyOf))
		const losses = new Map<number, number>()
		// Référence : le tour 2 retenu s'il reste possible ; fermé par les cases prises, le meilleur encore possible.
		const best = open(retained, blocked) ? retained : bestWith(blocked)
		if (best === null) return losses
		for (const key of new Set(pathOf(best, blocked))) {
			const id = idOf(key)
			if (key === start || id === null) continue
			const kept = bestWith(new Set([...blocked, key]))?.damage ?? 0
			if (best.damage > kept) losses.set(id, best.damage - kept)
		}
		return losses
	}
	const route: number[] = []
	for (const key of new Set(pathOf(retained, NONE))) { const id = idOf(key); if (key !== start && id !== null) route.push(id) }
	return { damage: retained.damage, cells: route, losses: lossesWith([]), lossesWith }
}

/** Ligne `[Book] route` du tour du chef : cases de la route du tour 2, dégâts, cases qui en ôtent. */
export function routeLine(route: NextTurnRoute, ops: number): string {
	const losses = [...route.losses].map(([id, lost]) => `${id} -${lost.toFixed(1)}`).join(", ")
	return `[Book] route: turn 2 via ${route.cells.join(">") || "-"} dmg ${route.damage.toFixed(1)}; ` +
		`${route.losses.size === 0 ? "no cell closes it" : `closing cells ${losses}`}; ${ops} ops`
}

/**
 * Cases de ma zone du tour réel que mes alliés me retirent (étape 6 de la fiche 328, indicateur des combats) : ma zone (`reachable`) refaite sans
 * les entités alliées à au plus PM + 1 de moi, si l'une d'elles y retire au moins une case ; null sinon (aucun allié proche : aucun parcours).
 */
export function alliesBlock(me: Entity, reachable: ReachableCells): { readonly removed: number; readonly total: number; readonly ids: readonly number[] } | null {
	const cell = me.cell
	const x = cell.x
	const y = cell.y
	const near: number[] = []
	for (const ally of Fight.getAllies()) {
		if (ally.id === me.id || !(ally.life > 0)) continue
		const at = ally.cell
		if (Math.abs(at.x - x) + Math.abs(at.y - y) <= reachable.mp + 1) near.push(ally.id)
	}
	if (near.length === 0) return null
	const free = computeReachableCells(me, reachable.mp, reachable.turn, { ignoreEntityIds: near })
	return free.size > reachable.size ? { removed: free.size - reachable.size, total: free.size, ids: near } : null
}
