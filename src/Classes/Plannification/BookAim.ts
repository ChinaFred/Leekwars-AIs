// @version:5.8
// file version: 7
import { LaserKind } from "../Context/LaserLine.js"
import { laserKinds } from "../Context/LaserShot.js"
import { isCellInLaunchPattern } from "../Context/LaunchPattern.js"
import { AreaOffset, ShotItem, areaFactor, areaOffsets, selfHitRadius } from "../Context/ShotPlan.js"
import { CombatBook } from "./CombatBook.js"
import { SplashGroup } from "./BookItem.js"

/**
 * Puce ou arme de zone (Lance-grenades) visée sur une autre case que celle de l'ennemi (livre seulement ; plan conjoint et plan B inchangés) :
 * case libre devant un obstacle pour toucher l'ennemi caché derrière, ou case à portée quand l'ennemi est juste au-delà. Pour un couple (ma
 * case de tir S, case ennemie E), deux sortes de cases visées T (E dans la zone de T : T = E + décalage de la zone, `areaOffsets`) :
 * - tir direct impossible (`bits`) : la puce n'est pas utilisable sur E dans cette classe de case (`CombatBook.usableAt` : hors de sa
 *   portée ou de son motif, E caché, ou je serais dans sa zone ; fiche 145, avant : ces deux dernières raisons seulement). Item : le
 *   premier niveau (distance d(T, E)) où une case convient ; case : la plus riche en autres ennemis de ce niveau (`cellOf`) ;
 * - case qui touche un autre ennemi (`spread`, fiche 145) : pour chaque puce, la case dont la zone touche E et au moins un autre ennemi
 *   vivant et qui maximise la somme des facteurs de zone (`areaFactor`) des ennemis touchés ; le faisceau la lit en combo de rechange,
 *   sans le tir direct de la puce (`BeamExpand.ts`), et le score tranche.
 * Une case convient : sur la carte, non obstacle ; d(S, T) dans la portée et décalage dans le motif ; S hors de la zone de T si la puce
 * touche son lanceur ; aucun coffre ni allié vivant dans la zone de T (comme les gardes du laser) ; ligne de vue S → T si la puce l'exige
 * (en dernier : c'est l'appel le plus cher). À valeur égale, l'ordre des décalages (distance croissante) : sans autre ennemi, la première
 * case qui convient, comme avant. Dégâts sur E : l'item d'éclaboussure de ce niveau (`withSplashItems`, × `areaFactor`) ; sur les autres
 * ennemis de la zone : `BookZoneSum.ts`.
 * Moteur (leek-wars-generator `Map.verifyLoS`, appelé par `Field.lineOfSight`) : une entité sur la ligne bloque la vue, sauf au départ
 * et à l'arrivée. Une case T alignée avec S dont la ligne passe par la cible est donc refusée sans appel (ni zone ni ligne de vue) :
 * l'Éclair (lancer en ligne) collé à l'ennemi ne peut viser que la case derrière lui, que l'ennemi cache.
 * Autres ennemis (`others`) : cases des ennemis vivants de l'état autres que E ; seuls comptent ceux à au plus deux rayons de zone de E
 * (`near`). Les cases visées en dépendent : mémoïsées par (S, E, ces cases) pour la durée du faisceau.
 */

/** Cases visées des items d'éclaboussure utilisables pour un couple (case de tir, case ennemie). */
export interface AimSet {
	/** Bits (indices dans `book.items`) des items d'éclaboussure dont la case visée existe. */
	readonly bits: number
	/** Case visée par indice d'item d'éclaboussure. */
	readonly cells: ReadonlyMap<number, Cell>
}

const NO_AIM: AimSet = { bits: 0, cells: new Map() }
const NO_CELLS: readonly Cell[] = []

/** Ce que la géométrie lit du jeu (fourni par le planificateur : ligne de vue mémoïsée, cases, nature des entités, budget). */
export interface AimWorld {
	lineOfSight(from: Cell, to: Cell): boolean
	cellAt(x: number, y: number): Cell | null
	kindOf(entity: Entity): LaserKind
	tick(units: number): void
}

/** Tir direct de la puce `of` impossible dans cette classe de case (distance, ligne de vue S → E, forme) ; sans appel au jeu. */
function triggered(book: CombatBook, of: number, distance: number, los: boolean, shape: number): boolean {
	return (book.usableAt(distance, los, shape) & (1 << of)) === 0
}

function inZone(offsets: readonly AreaOffset[], dx: number, dy: number): boolean {
	return (dx === 0 && dy === 0) || offsets.some(([x, y]) => x === dx && y === dy)
}

/**
 * Aucun coffre ni allié vivant dans la zone de `center` (centre compris) ; mon entité (`self`) n'est pas lue ici. Coordonnées du centre lues
 * une fois (fiche 147 : `cell.x` et `cell.y` sont des appels au jeu, facturés à chaque accès).
 */
function zoneClear(world: Pick<AimWorld, "cellAt" | "kindOf">, offsets: readonly AreaOffset[], center: Cell): boolean {
	const cx = center.x
	const cy = center.y
	for (let i = -1; i < offsets.length; i++) {
		const cell = i < 0 ? center : world.cellAt(cx + offsets[i]![0], cy + offsets[i]![1])
		const entity = cell?.entity ?? null
		if (entity === null || !(entity.life > 0)) continue
		const kind = world.kindOf(entity)
		if (kind === "chest" || kind === "ally") return false
	}
	return true
}

/** La cible E = (ex, ey) est strictement entre S = (sx, sy) et T = (x, y) sur une même ligne ou colonne (la ligne S → T passe par sa case). */
function behindTarget(sx: number, sy: number, ex: number, ey: number, x: number, y: number): boolean {
	if (sx === x) return ex === x && (ey - sy) * (ey - y) < 0
	if (sy === y) return ey === y && (ex - sx) * (ex - x) < 0
	return false
}

/** Somme des facteurs de zone des autres ennemis dans la zone de (x, y), centre compris : `xy` = leurs coordonnées à plat (x0, y0, x1…). */
function gainAt(offsets: readonly AreaOffset[], xy: readonly number[], x: number, y: number): number {
	let gain = 0
	for (let i = 0; i < xy.length; i += 2) {
		const dx = xy[i]! - x
		const dy = xy[i + 1]! - y
		if (inZone(offsets, dx, dy)) gain += areaFactor(Math.abs(dx) + Math.abs(dy))
	}
	return gain
}

/** Décalages de chaque zone par niveau (distance au centre), dans leur ordre : triés une fois par zone et niveau (fiche 187). */
const rings = new Map<readonly AreaOffset[], Array<readonly AreaOffset[] | undefined>>()

/** Décalages de la zone `offsets` à la distance `level` de son centre, dans leur ordre (`rings`). */
function ringOf(offsets: readonly AreaOffset[], level: number): readonly AreaOffset[] {
	let byLevel = rings.get(offsets)
	if (byLevel === undefined) rings.set(offsets, byLevel = [])
	let ring = byLevel[level]
	if (ring === undefined) byLevel[level] = ring = offsets.filter(([dx, dy]) => Math.abs(dx) + Math.abs(dy) === level)
	return ring
}

/** Coordonnées à plat (x0, y0, x1, y1…) des cases `cells`, lues une fois. */
function coordinatesOf(cells: readonly Cell[]): number[] {
	const xy: number[] = []
	for (const cell of cells) xy.push(cell.x, cell.y)
	return xy
}

/**
 * Lectures du jeu de la visée, mémoïsées pour la durée du faisceau (fiche 147) : la case de coordonnées (x, y) (`Field.cellFromXY`), la case
 * visable (non obstacle) et « zone libre » d'une case visée pour une zone (`zoneClear`). Les entités ne bougent pas pendant la recherche :
 * mêmes réponses, sans nouvel appel. Rejeu des combats de GrosPoivreau de J9 (`de569fe`, échantillon des appelants) : la visée faisait 48 %
 * des appels au jeu du tour (coordonnées, case, entité de la case), relus pour chaque case de tir.
 */
interface AimReads {
	/** Case visable de coordonnées (x, y) : sur la carte et non obstacle, sinon null. */
	centerAt(x: number, y: number): Cell | null
	clear(offsets: readonly AreaOffset[], center: Cell): boolean
}

function aimReads(world: AimWorld): AimReads {
	const cells = new Map<number, Cell | null>()
	const clearByZone = new Map<readonly AreaOffset[], Map<number, boolean>>()
	const cellAt = (x: number, y: number): Cell | null => {
		const key = (x + 2048) * 4096 + y + 2048
		let cell = cells.get(key)
		if (cell === undefined) cells.set(key, cell = world.cellAt(x, y))
		return cell
	}
	const centers = new Map<number, Cell | null>()
	const view = { cellAt, kindOf: (entity: Entity) => world.kindOf(entity) }
	return {
		centerAt(x, y) {
			const key = (x + 2048) * 4096 + y + 2048
			let center = centers.get(key)
			if (center === undefined) {
				const cell = cellAt(x, y)
				centers.set(key, center = cell === null || cell.obstacle ? null : cell)
			}
			return center
		},
		clear(offsets, center) {
			let byCenter = clearByZone.get(offsets)
			if (byCenter === undefined) clearByZone.set(offsets, byCenter = new Map())
			let clear = byCenter.get(center.id)
			if (clear === undefined) byCenter.set(center.id, clear = zoneClear(view, offsets, center))
			return clear
		}
	}
}

/**
 * Meilleure case visée de la puce du groupe parmi les niveaux `levels` (indices d'items d'éclaboussure, distance croissante). `spread` :
 * au moins un autre ennemi touché, valeur = facteur du niveau + somme des facteurs des autres ennemis touchés ; sinon le premier niveau où
 * une case convient, puis la case de ce niveau la plus riche en autres ennemis. À valeur égale, la première. Null sans case convenable.
 */
function bestCell(
	book: CombatBook, world: AimWorld, reads: AimReads, group: SplashGroup, shot: Cell, enemy: Cell, levels: readonly number[],
	others: readonly Cell[], spread: boolean
): { index: number; cell: Cell } | null {
	const direct = book.items[group.of]!
	// Une case visée du niveau ℓ est à une distance de ma case comprise entre d − ℓ et d + ℓ (d : distance à l'ennemi) : un niveau dont toutes
	// les cases sont hors de la portée de la puce n'est pas parcouru, aucune n'y conviendrait.
	const ex = enemy.x
	const ey = enemy.y
	const sx = shot.x
	const sy = shot.y
	const apart = Math.abs(ex - sx) + Math.abs(ey - sy)
	const inReach = (level: number): boolean => apart - level <= direct.maxRange && apart + level >= direct.minRange
	if (!levels.some((index) => inReach(book.items[index]!.splash!.distance))) return null
	const offsets = areaOffsets((direct.ref as ShotItem).area)
	// Arme : `selfRadius` vaut 0 (sa portée minimale tient le lanceur hors de la zone en tir direct), pas sur une case voisine.
	const touchesMe = (direct.selfRadius ?? 0) > 0 || (direct.isWeapon && selfHitRadius(direct.ref as Chip) > 0)
	// Coordonnées lues une fois par appel (fiche 147), celles des autres ennemis à la première case qui les compte.
	let othersXY: readonly number[] | null = null
	let best: { index: number; cell: Cell } | null = null
	let bestValue = 0
	for (const index of levels) {
		const level = book.items[index]!.splash!.distance
		if (!inReach(level)) continue
		const factor = spread ? areaFactor(level) : 0
		for (const [dx, dy] of ringOf(offsets, level)) {
			world.tick(1)
			// Géométrie seule d'abord (sans appel au jeu), puis la case, sa zone, et la ligne de vue en dernier.
			const x = ex + dx
			const y = ey + dy
			const ox = x - sx
			const oy = y - sy
			const reach = Math.abs(ox) + Math.abs(oy)
			if (reach < direct.minRange || reach > direct.maxRange || !isCellInLaunchPattern(direct.launchType, ox, oy)) continue
			if (touchesMe && inZone(offsets, -ox, -oy)) continue
			if (direct.needsLos && behindTarget(sx, sy, ex, ey, x, y)) continue
			const gain = others.length === 0 ? 0 : gainAt(offsets, othersXY ??= coordinatesOf(others), x, y)
			if (spread && !(gain > 0)) continue
			const value = factor + gain
			if (best !== null && !(value > bestValue)) continue
			const center = reads.centerAt(x, y)
			if (center === null) continue
			if (!reads.clear(offsets, center)) continue
			if (direct.needsLos && !world.lineOfSight(shot, center)) continue
			best = { index, cell: center }
			bestValue = value
			// Sans autre ennemi à toucher, aucune case ne vaut plus que la première qui convient.
			if (others.length === 0) return best
		}
		if (!spread && best !== null) return best
	}
	return best
}

/**
 * Visée mémoïsée pour la durée du faisceau : `bits` (items d'éclaboussure du tir direct impossible, 0 si chaque puce de zone peut tirer
 * directement : aucune case examinée, aucune ligne de vue ; ne dépend pas des autres ennemis), `cellOf` (case visée d'un item
 * d'éclaboussure pour ce couple et ces autres ennemis : plan et somme de zone) et `spread` (cases qui touchent un autre ennemi).
 */
export function bookAimer(book: CombatBook, world: AimWorld): {
	bits(shot: Cell, enemy: Cell, distance: number, los: boolean, shape: number): number
	cellOf(shot: Cell, enemy: Cell, index: number, others?: readonly Cell[]): Cell | null
	spread(shot: Cell, enemy: Cell, others: readonly Cell[]): AimSet
} {
	const memo = new Map<number, AimSet>()
	const cells = new Map<string, Cell | null>()
	const spreads = new Map<string, AimSet>()
	const reads = aimReads(world)
	// Plus grand rayon des zones de puce : un autre ennemi à plus de deux rayons de E n'est dans aucune zone qui touche E.
	let radius = 0
	for (const group of book.splashGroups) for (const index of group.levels) radius = Math.max(radius, book.items[index]!.splash!.distance)
	const near = (enemy: Cell, others: readonly Cell[]): readonly Cell[] => {
		let found: Cell[] | null = null
		for (const other of others) if (Math.abs(other.x - enemy.x) + Math.abs(other.y - enemy.y) <= 2 * radius) (found ??= []).push(other)
		return found ?? NO_CELLS
	}
	const keyOf = (shot: Cell, enemy: Cell, others: readonly Cell[]): string => {
		let key = `${shot.id}:${enemy.id}`
		for (const other of others) key += `:${other.id}`
		return key
	}
	// Distances à l'ennemi d'où une case visée de chaque groupe peut être à portée (`bestCell` : entre d − ℓ et d + ℓ de ma case).
	const spans = book.splashGroups.map((group) => {
		const direct = book.items[group.of]!
		const levels = group.levels.map((index) => book.items[index]!.splash!.distance)
		return { near: direct.minRange - Math.max(...levels), far: direct.maxRange + Math.max(...levels) }
	})
	const reachable = (g: number, distance: number): boolean => distance >= spans[g]!.near && distance <= spans[g]!.far
	return {
		bits(shot, enemy, distance, los, shape) {
			if (!book.splashGroups.some((group, g) => reachable(g, distance) && triggered(book, group.of, distance, los, shape))) return 0
			const key = shot.id * 4096 + enemy.id
			let set = memo.get(key)
			if (set === undefined) {
				let bits = 0
				const found = new Map<number, Cell>()
				for (let g = 0; g < book.splashGroups.length; g++) {
					const group = book.splashGroups[g]!
					if (!reachable(g, distance) || !triggered(book, group.of, distance, los, shape)) continue
					const aim = bestCell(book, world, reads, group, shot, enemy, group.levels, NO_CELLS, false)
					if (aim !== null) { bits |= 1 << aim.index; found.set(aim.index, aim.cell) }
				}
				memo.set(key, set = bits === 0 ? NO_AIM : { bits, cells: found })
			}
			return set.bits
		},
		cellOf(shot, enemy, index, others = NO_CELLS) {
			const close = near(enemy, others)
			if (close.length === 0) {
				const known = memo.get(shot.id * 4096 + enemy.id)?.cells.get(index)
				if (known !== undefined) return known
			}
			const key = `${keyOf(shot, enemy, close)}#${index}`
			let cell = cells.get(key)
			if (cell === undefined) {
				const group = book.splashGroups.find((entry) => entry.levels.includes(index))
				cell = group === undefined ? null : bestCell(book, world, reads, group, shot, enemy, [index], close, false)?.cell ?? null
				cells.set(key, cell)
			}
			return cell
		},
		spread(shot, enemy, others) {
			const close = near(enemy, others)
			if (close.length === 0) return NO_AIM
			const key = keyOf(shot, enemy, close)
			let set = spreads.get(key)
			if (set === undefined) {
				let bits = 0
				const found = new Map<number, Cell>()
				for (const group of book.splashGroups) {
					const aim = bestCell(book, world, reads, group, shot, enemy, group.levels, close, true)
					if (aim !== null) { bits |= 1 << aim.index; found.set(aim.index, aim.cell) }
				}
				spreads.set(key, set = bits === 0 ? NO_AIM : { bits, cells: found })
			}
			return set
		}
	}
}

/**
 * Revérification avant le lancer sur `cell` (entités à jour) : la cible vivante est dans la zone, moi hors de la zone si la puce
 * touche son lanceur, aucun coffre ni allié dans la zone. Raison du refus, ou null.
 */
export function aimRefusal(me: Me, chip: ShotItem, cell: Cell, target: Entity): string | null {
	const offsets = areaOffsets(chip.area)
	if (!(target.life > 0) || !inZone(offsets, target.cell.x - cell.x, target.cell.y - cell.y)) return `target outside the zone of (${cell.x},${cell.y})`
	if (selfHitRadius(chip as Chip) > 0 && inZone(offsets, me.cell.x - cell.x, me.cell.y - cell.y)) return `I would be in the zone of (${cell.x},${cell.y})`
	if (!zoneClear({ cellAt: (x, y) => Field.cellFromXY(x, y), kindOf: laserKinds(me) }, offsets, cell)) {
		return `chest or ally in the zone of (${cell.x},${cell.y})`
	}
	return null
}
