// @version:5.8
// file version: 2
import { type ReachableCell, MOVE_NEIGHBOR_OFFSETS, cellKey, computeReachableCells } from "../Classes/Context/ReachableCells.js"
import type { ThreatMap } from "../Classes/Context/ThreatMap.js"
import type { ThreatCell } from "../Classes/Context/ThreatTypes.js"
import { entryGuardDanger } from "../Classes/Plannification/AllyGuard.js"
import { BookBudget } from "../Classes/Plannification/BookBudget.js"
import { DAMAGE_TAKEN_FRACTION } from "../Classes/Plannification/BookObjective.js"
import type { PublishedRoute } from "./TeamOrders.js"
import { logSearchCut } from "../Toolbox/Logger.js"

/**
 * La sortie qu'un bulbe ferme à son chef (fiche 317). Au tour réel d'un bulbe, sa case finale reste occupée pendant la phase adverse et au
 * prochain tour de son invocateur, son chef : elle peut lui fermer sa meilleure case. 55324909 T8 : Kassbi finit en 378, dont 3 voisines sur
 * 4 sont des obstacles ; son bulbe finit en 395, la 4e ; aux tours 9 et 10 Kassbi n'atteint que sa case (`[Threat] 1/1 cells`), mort au tour 11.
 * Perte du chef : la perte attendue de la meilleure case de sa zone à son prochain tour (ses PM, depuis sa case ; moi ignoré, je pars ; les
 * autres entités à leur case), lue sur la carte de son tour (`enemyMemory.getThreatMap()`), puis sur la mienne (`chiefExitOf`) ; hors des
 * cartes, la case connue la plus proche ; à la fraction apprise des ennemis (`rateOf`), sous ses boucliers, au plus ses PV : la règle d'une
 * protection (`AllyGuard.ts`). Une case
 * finale coûte la hausse de cette perte quand elle est occupée : sa meilleure sortie avec la case occupée, moins sans. Son prix en points est
 * celui des PV d'un allié protégé pour l'objectif du bulbe (`allyHeal`, `BookEntities.collateralOf`) : le revers d'un casque, aucun terme ni
 * seuil nouveau. Hypothèses : les ennemis à leur case du tour du chef ; un corps ne protège pas de la ligne de vue (la carte ne change pas).
 * Coût : un parcours de sa zone (`computeReachableCells`) à l'ouverture, puis un parcours en mémoire par case finale distincte (mémoïsé,
 * arrêté à la première case qui vaut sa meilleure perte) : au plus 2 parcours par case finale. Garde de budget : `CHIEF_EXIT_OPENING`.
 * Côté attaque (fiche 328) : le tir qu'une case finale bouche à son prochain tour. Le chef publie la route du tour 2 de son enchaînement retenu et
 * les dégâts qu'il y perd par case occupée (`BookRoute.nextTurnRoute`, `TeamOrders.routeFor`) ; une case finale sur cette route coûte ces dégâts
 * au poids que mon objectif donne aux dégâts de mon chef (`allyBoost`, comme `AllySupport.allyBoostValue` : le revers d'un boost), ajouté au
 * côté défense (`BookEntities.collateralOf`). Une simple lecture de la route : sans carte de ce tour ni sous la garde de budget, elle compte.
 */
export interface ChiefExit {
	readonly chief: Entity
	/** Meilleure case de sa zone, moi parti, et sa perte attendue (PV) ; sa case, perte 0, quand seule sa route est lue. */
	readonly best: ExitCell
	/** Hausse (PV, ≥ 0) de la perte attendue de sa meilleure sortie si je finis sur `cell`. */
	closed(cell: Cell): number
	/** Dégâts (≥ 0) du prochain tour de mon chef qu'il perd si je finis sur `cell` (fiche 328 : sa route publiée) ; 0 hors de sa route. */
	blocked(cell: Cell): number
	/** Ligne `[Bulb] exit` (tour d'un bulbe) pour la case finale `cell` ; null si elle ne ferme rien. */
	line(cell: Cell): string | null
	/**
	 * Ligne `[Bulb] exit` de la route du chef (fiche 328) quand ma case de départ `start` ou ma case finale `final` y est : route évitée (départ
	 * dessus, fin dehors) ou payée (fin dessus, dégâts perdus) ; null sinon.
	 */
	routeLine(start: Cell, final: Cell): string | null
}

/**
 * Côté attaque d'une sortie (fiche 328) : dégâts que `chief` perd par case de sa route publiée `published`, les cases finales des bulbes qui ont
 * déjà joué dans la manche prises (`NextTurnRoute.lossesWith`, lu une fois à l'ouverture), et ligne de journal.
 */
function routeSide(chief: Entity, published: PublishedRoute | null): Pick<ChiefExit, "blocked" | "routeLine"> {
	const route = published?.route ?? null
	const before = typeof System === "undefined" ? 0 : System.operations
	const losses = published === null ? null : published.route.lossesWith(published.taken)
	const spent = (typeof System === "undefined" ? 0 : System.operations) - before
	const on = (cell: Cell): boolean => route !== null && (route.cells.includes(cell.id) || losses!.has(cell.id))
	const lost = (cell: Cell): number => losses?.get(cell.id) ?? 0
	const where = (cell: Cell): string => on(cell) ? `${cell.id} on it (-${lost(cell).toFixed(1)})` : `${cell.id} off`
	return {
		blocked: lost,
		routeLine(start, final) {
			if (route === null || (!on(start) && !on(final))) return null
			return `[Bulb] exit: chief #${chief.id} turn-2 route ${route.cells.join(">")} dmg ${route.damage.toFixed(1)}, ${published!.taken.length} cells taken: ` +
				`start ${where(start)}, final ${where(final)}; ${spent} ops`
		}
	}
}

/** Une case de la zone du chef et sa perte attendue (PV). */
export interface ExitCell { readonly cell: Cell; readonly loss: number }

/**
 * Opérations que l'ouverture peut coûter (parcours de la zone du chef, lecture de la carte, perte de chaque case de sa zone) : la lire laisse
 * au moins autant sous le plafond du livre (`BookBudget.remainingOps`), sinon elle est sautée (`COUPURE [sortie du chef]`). Fiche 317 : coût
 * modélisé le plus haut des 5 557 ouvertures rejouées (J9-v2 et v3 : 313 574, médiane 15 348), plus 10 % (le modèle sous-estime) ; il restait
 * au moins 1 524 412 opérations à chacune.
 */
export const CHIEF_EXIT_OPENING = 345000

const ops = (): number => typeof System === "undefined" ? 0 : System.operations

/**
 * Sortie du chef `chief` vue par le bulbe `me`, lue sur la carte du chef `chiefMap` puis sur la mienne `ownMap` (cartes de ce tour), avec la route
 * de son prochain tour `route` (fiche 328, `TeamOrders.routeFor` ; null : aucune) ; null : chef mort, ou ni route ni carte lue (aucune carte de
 * ce tour, ouverture sautée par la garde de budget). Sans carte lue, la route seule compte.
 */
export function openChiefExit(
	me: Entity, chief: Entity, chiefMap: ThreatMap | null, ownMap: ThreatMap | null, rateOf: (enemyId: number) => number,
	route: PublishedRoute | null = null
): ChiefExit | null {
	if (!(chief.life > 0)) return null
	const turn = Fight.turn
	const maps: ThreatMap[] = []
	if (chiefMap !== null && chiefMap.entityId === chief.id && chiefMap.turn === turn && chiefMap.size > 0) maps.push(chiefMap)
	if (ownMap !== null && ownMap.entityId === me.id && ownMap.turn === turn && ownMap.size > 0) maps.push(ownMap)
	const routeOnly = (): ChiefExit | null => route === null ? null
		: { chief, best: { cell: chief.cell, loss: 0 }, closed: () => 0, line: () => null, ...routeSide(chief, route) }
	if (maps.length === 0) return routeOnly()
	const remaining = new BookBudget().remainingOps()
	if (remaining < CHIEF_EXIT_OPENING) {
		logSearchCut("sortie du chef", "remaining ops < chief exit cost",
			`reste ${Math.round(remaining)} < ouverture ${CHIEF_EXIT_OPENING} ; le bulbe ne paie aucune sortie ce tour`)
		return routeOnly()
	}
	return chiefExitOf(me, chief, maps, rateOf, route)
}

/**
 * Sortie du chef, sans garde (`openChiefExit`), avec la route `route` de son prochain tour (fiche 328). Danger d'une case : sur la première carte de `maps` qui l'a, sinon sur la case connue la plus
 * proche de toutes. La carte du chef d'abord (cible exacte : un poireau) ; la mienne ensuite, faite après sa marche : sans elle, un chef déjà
 * enfermé au début de son tour n'a qu'une case sur sa carte (55324909 T9 : `[Threat] 1/1 cells`), toute sa zone s'y lit et la sortie que je
 * lui ferme ne coûte rien.
 */
export function chiefExitOf(
	me: Entity, chief: Entity, maps: readonly ThreatMap[], rateOf: (enemyId: number) => number, route: PublishedRoute | null = null
): ChiefExit {
	const start = ops()
	const life = chief.life
	const absolute = chief.absoluteShield || 0
	const relative = Math.min(100, chief.relativeShield || 0)
	// Cases connues des cartes : coordonnées lues une fois par case ; une case déjà connue garde l'entrée de la première carte.
	const known = new Map<number, ThreatCell>()
	const knownX: number[] = []
	const knownY: number[] = []
	const knownEntries: ThreatCell[] = []
	for (const map of maps) {
		for (const entry of map.entries()) {
			const x = entry.cell.x
			const y = entry.cell.y
			const key = cellKey(x, y)
			if (known.has(key)) continue
			known.set(key, entry)
			knownX.push(x)
			knownY.push(y)
			knownEntries.push(entry)
		}
	}
	const losses = new Map<number, number>()
	const lossAt = (entry: ReachableCell): number => {
		const key = cellKey(entry.x, entry.y)
		let loss = losses.get(key)
		if (loss === undefined) {
			let read = known.get(key)
			if (read === undefined) {
				let nearest = Number.POSITIVE_INFINITY
				for (let i = 0; i < knownEntries.length; i++) {
					const distance = Math.abs(knownX[i]! - entry.x) + Math.abs(knownY[i]! - entry.y)
					if (distance < nearest) { nearest = distance; read = knownEntries[i] }
				}
			}
			const danger = read === undefined ? null : entryGuardDanger(read, rateOf)
			loss = danger === null || !(danger.danger > 0) ? 0 : Math.min(life, (danger.rate ?? DAMAGE_TAKEN_FRACTION) * danger.exposure(absolute, relative))
			losses.set(key, loss)
		}
		return loss
	}
	const zone = computeReachableCells(chief, chief.mp, Fight.turn, { ignoreEntityId: me.id })
	const byKey = new Map<number, ReachableCell>()
	const byId = new Map<number, ReachableCell>()
	let origin: ReachableCell | null = null
	for (const entry of zone.entries()) {
		byKey.set(cellKey(entry.x, entry.y), entry)
		byId.set(entry.cell.id, entry)
		origin ??= entry
	}
	// Meilleure case libre, par coût croissant depuis sa case ; une case sans perte ne peut pas être battue : la lecture s'arrête.
	let best: ExitCell | null = null
	for (const entry of byKey.values()) {
		const loss = lossAt(entry)
		if (best === null || loss < best.loss) best = { cell: entry.cell, loss }
		if (!(loss > 0)) break
	}
	const free: ExitCell = best ?? { cell: chief.cell, loss: 0 }
	let reads = 0
	let spent = ops() - start
	// Meilleure case de sa zone quand `blocked` est occupée : parcours en largeur dans sa zone sans elle, à ses PM ; arrêt à la première case qui
	// vaut sa meilleure perte libre (rien de fermé).
	const blockedMemo = new Map<number, ExitCell>()
	const exitWith = (cell: Cell): ExitCell => {
		const blocked = byId.get(cell.id)
		if (blocked === undefined || origin === null || blocked === origin) return free
		let found = blockedMemo.get(cell.id)
		if (found !== undefined) return found
		const before = ops()
		reads++
		found = free
		let loss = Number.POSITIVE_INFINITY
		let at: Cell = origin.cell
		const seen = new Set<number>([cellKey(origin.x, origin.y)])
		const queue: Array<{ readonly entry: ReachableCell; readonly cost: number }> = [{ entry: origin, cost: 0 }]
		for (let head = 0; head < queue.length; head++) {
			const { entry, cost } = queue[head]!
			const value = lossAt(entry)
			if (value < loss) {
				loss = value
				at = entry.cell
				if (!(value > free.loss)) break
			}
			if (cost >= zone.mp) continue
			for (const [dx, dy] of MOVE_NEIGHBOR_OFFSETS) {
				const key = cellKey(entry.x + dx, entry.y + dy)
				const next = byKey.get(key)
				if (next === undefined || next === blocked || seen.has(key)) continue
				seen.add(key)
				queue.push({ entry: next, cost: cost + 1 })
			}
		}
		if (loss > free.loss) found = { cell: at, loss }
		blockedMemo.set(cell.id, found)
		spent += ops() - before
		return found
	}
	return {
		chief,
		best: free,
		...routeSide(chief, route),
		closed(cell) {
			const exit = exitWith(cell)
			return exit.loss > free.loss ? exit.loss - free.loss : 0
		},
		line(cell) {
			const exit = exitWith(cell)
			if (!(exit.loss > free.loss)) return null
			return `[Bulb] exit: final cell ${cell.id} closes the best exit of chief #${chief.id}: ${free.cell.id} loss ${free.loss.toFixed(1)} -> ` +
				`${exit.cell.id} loss ${exit.loss.toFixed(1)} (+${(exit.loss - free.loss).toFixed(1)} HP); zone ${byKey.size} cells, ${reads} final cells read, ${spent} ops`
		}
	}
}

/** Sortie du chef du tour de bulbe en cours (`withChiefExit`) ; null hors du tour réel d'un bulbe. */
let current: ChiefExit | null = null

/** Sortie posée par `withChiefExit`, lue par l'écart à mes amis (`BookEntities.collateralOf`) ; null hors du tour réel d'un bulbe. */
export function currentChiefExit(): ChiefExit | null {
	return current
}

/** Exécute `run` (le livre du tour réel d'un bulbe, `playBulbTurn`) avec la sortie `exit` posée, puis la retire. */
export function withChiefExit<T>(exit: ChiefExit | null, run: () => T): T {
	current = exit
	try {
		return run()
	} finally {
		current = null
	}
}
