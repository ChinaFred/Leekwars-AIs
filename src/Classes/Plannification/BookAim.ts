// @version:5.8
// file version: 3
import { LaserKind } from "../Context/LaserLine.js"
import { laserKinds } from "../Context/LaserShot.js"
import { isCellInLaunchPattern } from "../Context/LaunchPattern.js"
import { AreaOffset, areaFactor, areaOffsets, selfHitRadius } from "../Context/ShotPlan.js"
import { CombatBook } from "./CombatBook.js"
import { SplashGroup } from "./BookItem.js"

/**
 * Puce de zone visée sur une autre case que celle de l'ennemi (livre seulement ; plan conjoint et plan B inchangés). Pour un couple (ma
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

/** Aucun coffre ni allié vivant dans la zone de `center` (centre compris) ; mon entité (`self`) n'est pas lue ici. */
function zoneClear(world: Pick<AimWorld, "cellAt" | "kindOf">, offsets: readonly AreaOffset[], center: Cell): boolean {
	for (let i = -1; i < offsets.length; i++) {
		const cell = i < 0 ? center : world.cellAt(center.x + offsets[i]![0], center.y + offsets[i]![1])
		const entity = cell?.entity ?? null
		if (entity === null || !(entity.life > 0)) continue
		const kind = world.kindOf(entity)
		if (kind === "chest" || kind === "ally") return false
	}
	return true
}

/** La cible E est strictement entre S et T = (x, y) sur une même ligne ou colonne (la ligne S → T passe par sa case). */
function behindTarget(shot: Cell, enemy: Cell, x: number, y: number): boolean {
	if (shot.x === x) return enemy.x === x && (enemy.y - shot.y) * (enemy.y - y) < 0
	if (shot.y === y) return enemy.y === y && (enemy.x - shot.x) * (enemy.x - x) < 0
	return false
}

/** Somme des facteurs de zone des autres ennemis `others` dans la zone de (x, y), centre compris ; sans appel au jeu. */
function gainAt(offsets: readonly AreaOffset[], others: readonly Cell[], x: number, y: number): number {
	let gain = 0
	for (const other of others) {
		const dx = other.x - x
		const dy = other.y - y
		if (inZone(offsets, dx, dy)) gain += areaFactor(Math.abs(dx) + Math.abs(dy))
	}
	return gain
}

/**
 * Meilleure case visée de la puce du groupe parmi les niveaux `levels` (indices d'items d'éclaboussure, distance croissante). `spread` :
 * au moins un autre ennemi touché, valeur = facteur du niveau + somme des facteurs des autres ennemis touchés ; sinon le premier niveau où
 * une case convient, puis la case de ce niveau la plus riche en autres ennemis. À valeur égale, la première. Null sans case convenable.
 */
function bestCell(
	book: CombatBook, world: AimWorld, group: SplashGroup, shot: Cell, enemy: Cell, levels: readonly number[], others: readonly Cell[], spread: boolean
): { index: number; cell: Cell } | null {
	const direct = book.items[group.of]!
	const offsets = areaOffsets((direct.ref as Chip).area)
	const touchesMe = (direct.selfRadius ?? 0) > 0
	let best: { index: number; cell: Cell } | null = null
	let bestValue = 0
	for (const index of levels) {
		const level = book.items[index]!.splash!.distance
		const factor = spread ? areaFactor(level) : 0
		for (const [dx, dy] of offsets) {
			if (Math.abs(dx) + Math.abs(dy) !== level) continue
			world.tick(1)
			// Géométrie seule d'abord (sans appel au jeu), puis la case, sa zone, et la ligne de vue en dernier.
			const x = enemy.x + dx
			const y = enemy.y + dy
			const ox = x - shot.x
			const oy = y - shot.y
			const reach = Math.abs(ox) + Math.abs(oy)
			if (reach < direct.minRange || reach > direct.maxRange || !isCellInLaunchPattern(direct.launchType, ox, oy)) continue
			if (touchesMe && inZone(offsets, -ox, -oy)) continue
			if (direct.needsLos && behindTarget(shot, enemy, x, y)) continue
			const gain = others.length === 0 ? 0 : gainAt(offsets, others, x, y)
			if (spread && !(gain > 0)) continue
			const value = factor + gain
			if (best !== null && !(value > bestValue)) continue
			const center = world.cellAt(x, y)
			if (center === null || center.obstacle) continue
			if (!zoneClear(world, offsets, center)) continue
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
	return {
		bits(shot, enemy, distance, los, shape) {
			if (!book.splashGroups.some((group) => triggered(book, group.of, distance, los, shape))) return 0
			const key = shot.id * 4096 + enemy.id
			let set = memo.get(key)
			if (set === undefined) {
				let bits = 0
				const found = new Map<number, Cell>()
				for (const group of book.splashGroups) {
					if (!triggered(book, group.of, distance, los, shape)) continue
					const aim = bestCell(book, world, group, shot, enemy, group.levels, NO_CELLS, false)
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
				cell = group === undefined ? null : bestCell(book, world, group, shot, enemy, [index], close, false)?.cell ?? null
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
					const aim = bestCell(book, world, group, shot, enemy, group.levels, close, true)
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
export function aimRefusal(me: Me, chip: Chip, cell: Cell, target: Entity): string | null {
	const offsets = areaOffsets(chip.area)
	if (!(target.life > 0) || !inZone(offsets, target.cell.x - cell.x, target.cell.y - cell.y)) return `target outside the zone of (${cell.x},${cell.y})`
	if (selfHitRadius(chip) > 0 && inZone(offsets, me.cell.x - cell.x, me.cell.y - cell.y)) return `I would be in the zone of (${cell.x},${cell.y})`
	if (!zoneClear({ cellAt: (x, y) => Field.cellFromXY(x, y), kindOf: laserKinds(me) }, offsets, cell)) {
		return `chest or ally in the zone of (${cell.x},${cell.y})`
	}
	return null
}
