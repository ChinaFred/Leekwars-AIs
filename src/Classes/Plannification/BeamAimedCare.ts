// @version:5.8
// file version: 2
import { type AreaOffset, areaFactor, areaOffsets, castsOnSelf, launchAllowed } from "../Context/ItemReach.js"
import { infoOf } from "../Context/ShotPlan.js"
import { laserKinds } from "../Context/LaserShot.js"
import type { SimState } from "./BeamTypes.js"

/**
 * Soutien visé (13 décembre 2026 ; Perfusion, `drip` : portée 2 à 6, cercle 2, soin cibles 31) : puce de soin, de vie ou de bouclier que sa
 * portée min empêche de lancer sur ma case (`castsOnSelf` faux) mais dont la zone me couvre depuis une case voisine. Moteur (`State.useChip`,
 * `Map.canUseAttack`, `Attack.getPowerForCell`) : case visée praticable, dans la portée et le motif, vue si la puce l'exige ; chaque entité de la
 * zone que ses cibles retiennent reçoit l'effet × (1 − 0,2 × sa distance à la case visée). Lu à la plus petite distance d* qui me couvre (meilleur
 * facteur : Perfusion, d* = 2, × 0,6), aux seuls décalages de cette distance que portée et motif permettent (`CareAim.casts`, 8 pour la
 * Perfusion). Case retenue (`aimedCareCell`) : la PREMIÈRE de ces cases, depuis la case de lancer (la case de tir), dont la zone ne couvre aucun
 * ennemi vivant de l'état (aucun soin rendu à l'ennemi), sur la carte, non obstacle, en vue ; aucune : la puce n'est pas proposée. Moi seul compté
 * (un allié ou un bulbe couvert reçoit aussi le soin : non crédité, minorant). Lancée par `useChipOnCell` après revérification (`careRefusal`).
 */

/** Géométrie d'un soutien visé (`careAimOf`), lue une fois par puce. */
export interface CareAim {
	/** Décalages (case visée − ma case) candidats, à la distance d*, dans l'ordre de la zone (distance croissante, tri stable). */
	readonly casts: readonly AreaOffset[]
	/** Écarts (dx × 256 + dy) entre une entité et la case visée qui la mettent dans la zone, centre compris. */
	readonly zone: ReadonlySet<number>
	/** Facteur de zone sur moi : 1 − 0,2 × d*. */
	readonly factor: number
	readonly needsLos: boolean
}

const aimCache = new WeakMap<Chip, CareAim | null>()

/** Soutien visé de la puce, ou null : lançable sur ma case, sans zone, ou aucune case de sa portée dont la zone me couvre. */
export function careAimOf(chip: Chip): CareAim | null {
	let found = aimCache.get(chip)
	if (found === undefined) aimCache.set(chip, found = readAim(chip))
	return found
}

function readAim(chip: Chip): CareAim | null {
	const info = infoOf(chip)
	if (castsOnSelf(info)) return null
	const offsets = areaOffsets(info.area)
	let best = Number.POSITIVE_INFINITY
	const casts: AreaOffset[] = []
	// Je suis en (case visée + o), o décalage de la zone : la case visée est à (−o) de moi.
	for (const [dx, dy] of offsets) {
		const distance = Math.abs(dx) + Math.abs(dy)
		if (distance > best || !launchAllowed(info, -dx, -dy)) continue
		if (distance < best) { best = distance; casts.length = 0 }
		casts.push([-dx, -dy])
	}
	if (casts.length === 0) return null
	return {
		casts, zone: new Set([0, ...offsets.map(([dx, dy]) => dx * 256 + dy)]), factor: areaFactor(best), needsLos: info.needsLos !== false
	}
}

/** Ce que la visée lit du jeu : la case de coordonnées (x, y) (null hors carte), la vue. */
export interface CareWorld {
	cellAt?(x: number, y: number): Cell | null
	lineOfSight(from: Cell, to: Cell): boolean
}

/** Case retenue par (puce, case de lancer), par état ; coordonnées des ennemis vivants, par état ; cases lues, par monde. */
const chosen = new WeakMap<SimState, Map<number, Cell | null>>()
const enemyXY = new WeakMap<object, readonly number[]>()
const cells = new WeakMap<CareWorld, Map<number, Cell | null>>()

/**
 * Case visée du soutien visé `aim` de la puce `chip` lancé de `from` dans l'état `state` (mémoïsée par état, puce et case de lancer) : la première
 * case de `aim.casts` dont la zone ne couvre aucun ennemi vivant de l'état (à sa case simulée), sur la carte, non obstacle, en vue (en dernier :
 * l'appel le plus cher) ; null sans, ou sans `cellAt`. Au plus `casts.length` cases et appels de vue par (état, puce, case de lancer).
 */
export function aimedCareCell(world: CareWorld, state: SimState, chip: Chip, aim: CareAim, from: Cell): Cell | null {
	if (world.cellAt === undefined) return null
	let byKey = chosen.get(state)
	if (byKey === undefined) chosen.set(state, byKey = new Map())
	const key = chip.id * 65536 + from.id
	let cell = byKey.get(key)
	if (cell === undefined) byKey.set(key, cell = castFrom(world, state, aim, from))
	return cell
}

/** Coordonnées (x, y, x, y…) des ennemis vivants de l'état, à leur case simulée ; lues une fois par état. */
function enemyXYOf(state: Pick<SimState, "enemies">): readonly number[] {
	let xy = enemyXY.get(state)
	if (xy === undefined) {
		const read: number[] = []
		for (const enemy of state.enemies) if (enemy.life > 0) read.push(enemy.cell.x, enemy.cell.y)
		enemyXY.set(state, xy = read)
	}
	return xy
}

const aidZones = new WeakMap<Chip, ReadonlySet<number> | null>()

/** Écarts (dx × 256 + dy, centre exclu) de la zone d'une puce lancée sur la case d'un allié ; null sans zone. */
export function aidZoneOf(chip: Chip): ReadonlySet<number> | null {
	let zone = aidZones.get(chip)
	if (zone === undefined) {
		const offsets = areaOffsets(infoOf(chip).area)
		aidZones.set(chip, zone = offsets.length === 0 ? null : new Set(offsets.map(([dx, dy]) => dx * 256 + dy)))
	}
	return zone
}

/**
 * Le soin de zone `chip` lancé sur `cell` (la case d'un allié) couvre-t-il un ennemi vivant de l'état ? Combat 55786859 T8 : la Perfusion de
 * Poireautecteur sur GrosPoivreau a rendu 165 PV à l'ennemi voisin (soin cibles 31 : tout ce que la zone couvre).
 */
export function aidHealsEnemy(state: Pick<SimState, "enemies">, chip: Chip, cell: Cell): boolean {
	const zone = aidZoneOf(chip)
	if (zone === null) return false
	const xy = enemyXYOf(state)
	for (let i = 0; i < xy.length; i += 2) if (zone.has((xy[i]! - cell.x) * 256 + xy[i + 1]! - cell.y)) return true
	return false
}

/** Revérification avant le lancer d'un soin de zone sur l'allié `target` (entités à jour) : aucun ennemi vivant dans la zone. Refus, ou null. */
export function aidRefusal(me: Me, chip: Chip, target: Entity): string | null {
	const zone = aidZoneOf(chip)
	if (zone === null) return null
	const kindOf = laserKinds(me)
	for (const offset of zone) {
		const dx = Math.round(offset / 256)
		const entity = Field.cellFromXY(target.cell.x + dx, target.cell.y + offset - dx * 256)?.entity ?? null
		if (entity !== null && entity.life > 0 && kindOf(entity) === "enemy") return `enemy #${entity.id} in the zone of ${chip.name} on #${target.id}; heal cancelled`
	}
	return null
}

function castFrom(world: CareWorld, state: SimState, aim: CareAim, from: Cell): Cell | null {
	const xy = enemyXYOf(state)
	let byXY = cells.get(world)
	if (byXY === undefined) cells.set(world, byXY = new Map())
	const fx = from.x
	const fy = from.y
	for (const [dx, dy] of aim.casts) {
		const x = fx + dx
		const y = fy + dy
		let covers = false
		for (let i = 0; i < xy.length && !covers; i += 2) covers = aim.zone.has((xy[i]! - x) * 256 + xy[i + 1]! - y)
		if (covers) continue
		const at = x * 4096 + y
		let cell = byXY.get(at)
		if (cell === undefined) {
			const found = world.cellAt!(x, y)
			byXY.set(at, cell = found === null || found.obstacle ? null : found)
		}
		if (cell === null || (aim.needsLos && !world.lineOfSight(from, cell))) continue
		return cell
	}
	return null
}

/**
 * Revérification avant le lancer sur `cell` (entités à jour) : moi dans la zone, aucun ennemi ni coffre vivant dedans. Raison du refus, ou null.
 */
export function careRefusal(me: Me, chip: Chip, aim: CareAim, cell: Cell): string | null {
	const cx = cell.x
	const cy = cell.y
	if (!aim.zone.has((me.cell.x - cx) * 256 + me.cell.y - cy)) return `I would be outside the zone of (${cx},${cy}); ${chip.name} cancelled`
	const kindOf = laserKinds(me)
	for (const offset of aim.zone) {
		const dx = Math.round(offset / 256)
		const around = Field.cellFromXY(cx + dx, cy + offset - dx * 256)
		const entity = around?.entity ?? null
		if (entity === null || !(entity.life > 0)) continue
		const kind = kindOf(entity)
		if (kind === "enemy" || kind === "chest") return `${kind} #${entity.id} in the zone of (${cx},${cy}); ${chip.name} cancelled`
	}
	return null
}
