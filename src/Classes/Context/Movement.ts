// @version:5.8
// file version: 2
import { cutOperations, logSearchCut } from "../../Toolbox/Logger.js"
import { isCellInLaunchPattern } from "./LaunchPattern.js"
import {
	MAX_REACHABLE_CELLS, MOVE_NEIGHBOR_OFFSETS, type ReachableCell, ReachableCells, type ReachableOptions, cellKey, computeReachableCells
} from "./ReachableCells.js"
import { featuresOf, infoOf } from "./ShotPlan.js"

/**
 * Déplacements par effet (fiche 144), lus dans les effets de l'item (moteur officiel relu : `State.useChip`, `Attack.applyOnCell`,
 * `Map.getFirstEntity`, `Map.getAttractLastAvailableCell`) : le saut (`TYPE_TELEPORT`, 10 : le lanceur va sur la case visée, libre) et
 * l'attraction (`TYPE_ATTRACT`, 46 : la première entité de la ligne glisse vers la case visée). Rien ici ne lance d'item.
 */

export const TELEPORT_ID = 10
export const ATTRACT_ID = 46
/** Zone « premier en ligne » (moteur `Area.TYPE_FIRST_IN_LINE`, `AreaFirstInLine`) : seule zone d'attraction lue. */
export const AREA_FIRST_IN_LINE = 13

/** Géométrie de lancer d'une puce de déplacement : coût, portées (Manhattan), motif, ligne de vue. */
export interface MoveCast {
	readonly chip: Chip
	readonly cost: number
	/** Portée minimale, au moins 1 : la case du lanceur n'est jamais libre pour un saut, ni derrière lui pour une attraction. */
	readonly minRange: number
	readonly maxRange: number
	readonly launchType: number | undefined
	readonly needsLos: boolean
}

function castOf(chip: Chip): MoveCast | null {
	const info = infoOf(chip)
	if (!Number.isInteger(info.cost) || info.cost < 0 || !Number.isFinite(info.maxRange) || !(info.maxRange >= 1)) return null
	const minRange = Math.max(1, Number.isFinite(info.minRange) ? info.minRange : 1)
	return minRange > info.maxRange ? null : { chip, cost: info.cost, minRange, maxRange: info.maxRange, launchType: info.launchType, needsLos: info.needsLos === true }
}

/** Lectures mémorisées par puce (caractéristiques fixes) : l'observation les relit pour chaque puce connue de chaque ennemi, à chaque tour. */
const leapCache = new WeakMap<object, MoveCast | null>()
const pullCache = new WeakMap<object, MoveCast | null>()

/** Saut (Saut, Téléportation, Kemuridama) : une puce qui téléporte son lanceur (effet 10) ; null sinon. */
export function leapOf(chip: Chip): MoveCast | null {
	let cast = leapCache.get(chip)
	if (cast === undefined) leapCache.set(chip, cast = featuresOf(chip).some((feature) => feature.type === TELEPORT_ID) ? castOf(chip) : null)
	return cast
}

/** Attraction (Grappin) : une puce qui attire la première entité de sa ligne (effet 46, zone « premier en ligne ») ; null sinon. */
export function pullOf(chip: Chip): MoveCast | null {
	let cast = pullCache.get(chip)
	if (cast === undefined) {
		cast = featuresOf(chip).some((feature) => feature.type === ATTRACT_ID) && infoOf(chip).area === AREA_FIRST_IN_LINE ? castOf(chip) : null
		pullCache.set(chip, cast)
	}
	return cast
}

/** Directions unitaires (dx, dy) d'une attraction : celles que son motif de lancer permet (Grappin, LINE : les 4 lignes) ; par puce. */
const directionsCache = new WeakMap<object, ReadonlyArray<readonly [number, number]>>()
export function pullDirections(pull: MoveCast): ReadonlyArray<readonly [number, number]> {
	let directions = directionsCache.get(pull.chip)
	if (directions === undefined) {
		const found: Array<readonly [number, number]> = []
		for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
			if (isCellInLaunchPattern(pull.launchType, dx, dy)) found.push([dx, dy])
		}
		directionsCache.set(pull.chip, directions = found)
	}
	return directions
}

/** Décalages (dx, dy) d'un saut depuis la case du lanceur : portée et motif de la puce, mémorisés par puce. */
const offsetsCache = new WeakMap<object, ReadonlyArray<readonly [number, number]>>()
function leapOffsets(leap: MoveCast): ReadonlyArray<readonly [number, number]> {
	let offsets = offsetsCache.get(leap.chip)
	if (offsets === undefined) {
		const found: Array<readonly [number, number]> = []
		for (let distance = leap.minRange; distance <= leap.maxRange; distance++) {
			for (let dx = -distance; dx <= distance; dx++) {
				const rest = distance - Math.abs(dx)
				for (const dy of rest === 0 ? [0] : [-rest, rest]) if (isCellInLaunchPattern(leap.launchType, dx, dy)) found.push([dx, dy])
			}
		}
		offsetsCache.set(leap.chip, offsets = found)
	}
	return offsets
}

/**
 * Décalages d'un saut en écarts de clé (`cellKey` est linéaire : clé(x + dx, y + dy) = clé(x, y) + clé(dx, dy)), même ordre, et `rings` : indice
 * du 1er décalage de chaque distance de la portée min à max + 1 (`leapOffsets` est rangé par distance), null si un de ces anneaux n'est pas plein
 * (motif de lancer autre que CIRCLE). Par puce.
 */
interface LeapDeltas { readonly deltas: readonly number[]; readonly rings: readonly number[] | null }
const deltasCache = new WeakMap<object, LeapDeltas>()
function leapDeltas(leap: MoveCast): LeapDeltas {
	let found = deltasCache.get(leap.chip)
	if (found === undefined) {
		const offsets = leapOffsets(leap)
		const rings: number[] = []
		let full = true
		for (let distance = leap.minRange, at = 0; distance <= leap.maxRange + 1; distance++) {
			const first = at
			while (at < offsets.length && Math.abs(offsets[at]![0]) + Math.abs(offsets[at]![1]) === distance) at++
			rings.push(first)
			if (distance <= leap.maxRange && at - first !== 4 * distance) full = false
		}
		deltasCache.set(leap.chip, found = { deltas: offsets.map(([dx, dy]) => cellKey(dx, dy)), rings: full ? rings : null })
	}
	return found
}

/**
 * Garde de coût : paires (case de départ du saut, décalage) examinées par zone de saut. Saut (portée 1 à 3, 24 décalages) : 113 cases × 24 =
 * 2 712 ; Téléportation (1 à 12, 312 décalages) : ses 64 premières cases de départ ; Kemuridama (1 à 50) : 3. Au-delà, les cases de départ
 * suivantes (les plus coûteuses en PM) ne sont pas lues (ligne `SEARCH CUT`, zone non tronquée : un sous-ensemble).
 */
export const MAX_LEAP_PAIRS = 20000

/** Comment une case d'une zone de saut est atteinte : marcher jusqu'à `from`, sauter sur `to`, puis marcher jusqu'à la case. */
export interface LeapRoute { readonly from: Cell; readonly to: Cell }

/** Zone avec un saut (`computeLeapCells`) : le coût d'une case est en PM ; `route` dit d'où sauter et où atterrir. */
export class LeapCells extends ReachableCells {
	readonly leap: MoveCast
	private readonly routes: ReadonlyMap<number, LeapRoute>

	constructor(base: ReachableCells, byKey: ReadonlyMap<number, ReachableCell>, truncated: boolean, leap: MoveCast, routes: ReadonlyMap<number, LeapRoute>) {
		super(base.entityId, base.startCell, base.mp, base.turn, byKey, truncated, base.mp + leap.maxRange)
		this.leap = leap
		this.routes = routes
	}

	/** Route qui atteint la case (x, y) au moindre coût ; null hors de la zone. */
	routeAt(x: number, y: number): LeapRoute | null {
		return this.routes.get(cellKey(x, y)) ?? null
	}
}

/**
 * Cases atteintes avec un saut `leap` et au plus `mp` PM (fiche 144) : marcher (zone `walk`, parcours en largeur aux mêmes options), sauter
 * d'une case W de la marche sur une case J libre (moteur : `target.available`, ni obstacle ni entité ; distance W → J dans la portée, motif de
 * lancer, ligne de vue W → J si la puce l'exige) au coût de W, puis marcher de J avec les PM restants. Coût d'une case : le moindre en PM sur
 * toutes les routes à un saut. Mon entité et celles des options ne bloquent pas (je pars de ma case). Garde : `MAX_LEAP_PAIRS`.
 */
export function computeLeapCells(
	entity: Pick<Entity, "id" | "cell">, mp: number, turn: number, leap: MoveCast, options: ReachableOptions = {},
	walk: ReachableCells = computeReachableCells(entity, mp, turn, options)
): LeapCells {
	const ignoreId = options.ignoreEntityId
	const ignored = options.ignoreEntityIds ?? []
	const steps = walk.mp
	// Cases libres lues une fois (`Field.cellFromXY`, obstacle, entité) ; les cases de la marche le sont déjà.
	const free = new Map<number, Cell | null>()
	for (const entry of walk.entries()) free.set(cellKey(entry.x, entry.y), entry.cell)
	const freeAt = (x: number, y: number): Cell | null => {
		const key = cellKey(x, y)
		let cell = free.get(key)
		if (cell === undefined) {
			cell = Field.cellFromXY(x, y)
			if (cell !== null && cell.obstacle) cell = null
			const blocker = cell === null ? null : cell.entity
			if (blocker !== null && blocker.id !== entity.id && blocker.id !== ignoreId && !ignored.includes(blocker.id)) cell = null
			free.set(key, cell)
		}
		return cell
	}
	// Atterrissages : cases de départ par coût croissant (ordre du parcours), le premier départ valide d'une case est le moins cher.
	const offsets = leapOffsets(leap)
	const { deltas, rings } = leapDeltas(leap)
	const count = deltas.length
	const landing = new Map<number, number>()
	// Cases tranchées (fiche 199) : atterrissage trouvé, ou jamais libre (`freeAt` null) ; une paire sur l'une d'elles se lit en une recherche.
	// Une case libre que la vue refuse depuis ce départ ne l'est pas : un départ suivant peut la voir.
	const settled = new Set<number>()
	// Sans vue exigée et à anneaux pleins (`rings`), un départ lu tranche toute case à min..max de lui. D'un départ W voisin d'un départ déjà lu P
	// (tout départ de la marche sauf le 1er : il y entre depuis un voisin), un décalage de distance d dans [min + 1, max − 1] vise une case à
	// min..max de P (inégalité triangulaire), déjà tranchée : seuls les anneaux min et max sont lus.
	const band = rings !== null && !leap.needsLos && leap.maxRange - leap.minRange >= 2
	const inner = band ? rings![1]! : count
	const outer = band ? rings![leap.maxRange - leap.minRange]! : count
	const read = new Set<number>()
	const column = cellKey(1, 0)
	const buckets: Array<Array<{ readonly cell: Cell; readonly x: number; readonly y: number; readonly route: LeapRoute }>> = []
	for (let cost = 0; cost <= steps; cost++) buckets.push([])
	let pairs = 0
	let cut = false
	for (const origin of walk.entries()) {
		if (pairs + offsets.length > MAX_LEAP_PAIRS) { cut = true; break }
		pairs += offsets.length
		const base = cellKey(origin.x, origin.y)
		let skip = count
		let resume = count
		if (band) {
			if (read.has(base - 1) || read.has(base + 1) || read.has(base - column) || read.has(base + column)) {
				skip = inner
				resume = outer
			}
			read.add(base)
		}
		// Deux tranches de décalages : [0, skip) puis [resume, count).
		for (let i = 0, end = skip, part = 0; part < 2; part++, i = resume, end = count) {
			for (; i < end; i++) {
				const key = base + deltas[i]!
				if (settled.has(key)) continue
				const offset = offsets[i]!
				const x = origin.x + offset[0]
				const y = origin.y + offset[1]
				const cell = freeAt(x, y)
				if (cell === null) { settled.add(key); continue }
				if (leap.needsLos && !Field.lineOfSight(origin.cell, cell)) continue
				settled.add(key)
				landing.set(key, origin.cost)
				buckets[origin.cost]!.push({ cell, x, y, route: { from: origin.cell, to: cell } })
			}
		}
	}
	if (cut) logSearchCut("saut", `leap pairs bound (${MAX_LEAP_PAIRS}, ${leap.chip.name ?? leap.chip.id})`, `${cutOperations()} repli=départs suivants ignorés`)
	// Marche après le saut : parcours par coût croissant depuis les atterrissages (plusieurs sources, coûts de départ différents).
	const reached = new Map<number, ReachableCell>()
	const routes = new Map<number, LeapRoute>()
	const best = new Map<number, number>(landing)
	let truncated = false
	search:
	for (let cost = 0; cost <= steps; cost++) {
		for (const entry of buckets[cost]!) {
			const key = cellKey(entry.x, entry.y)
			if (reached.has(key) || best.get(key) !== cost) continue
			if (reached.size >= MAX_REACHABLE_CELLS) { truncated = true; break search }
			reached.set(key, { cell: entry.cell, cost, x: entry.x, y: entry.y })
			routes.set(key, entry.route)
			if (cost >= steps) continue
			for (const [dx, dy] of MOVE_NEIGHBOR_OFFSETS) {
				const x = entry.x + dx
				const y = entry.y + dy
				const next = cellKey(x, y)
				if (reached.has(next) || (best.get(next) ?? Number.POSITIVE_INFINITY) <= cost + 1) continue
				const cell = freeAt(x, y)
				if (cell === null) continue
				best.set(next, cost + 1)
				buckets[cost + 1]!.push({ cell, x, y, route: entry.route })
			}
		}
	}
	return new LeapCells(walk, reached, truncated || walk.truncated, leap, routes)
}
