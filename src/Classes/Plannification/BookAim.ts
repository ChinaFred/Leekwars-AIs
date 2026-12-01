// @version:5.8
// file version: 2
import { LaserKind } from "../Context/LaserLine.js"
import { laserKinds } from "../Context/LaserShot.js"
import { isCellInLaunchPattern } from "../Context/LaunchPattern.js"
import { AreaOffset, areaOffsets, selfHitRadius } from "../Context/ShotPlan.js"
import { CombatBook } from "./CombatBook.js"
import { SplashGroup } from "./BookItem.js"

/**
 * Puce de zone visée sur une case voisine de l'ennemi (livre seulement ; plan conjoint et plan B inchangés). Pour un couple (ma case
 * de tir S, case ennemie E), seulement quand le tir direct de la puce est impossible pour l'une de ces deux raisons :
 * (a) je serais dans sa zone (d(S, E) ≤ rayon d'auto-touche, `BookItem.selfRadius`) ;
 * (b) E est caché : la puce exige la ligne de vue, E est à portée et dans le motif, mais S → E est bouchée.
 * Case visée T = E + décalage de la zone (`areaOffsets`, E dans la zone de T), à la plus petite distance d(T, E) possible : T sur la
 * carte, non obstacle ; d(S, T) dans la portée et décalage dans le motif ; S hors de la zone de T si la puce touche son lanceur ;
 * aucun coffre ni allié vivant dans la zone de T (comme les gardes du laser) ; ligne de vue S → T si la puce l'exige (en dernier :
 * c'est l'appel le plus cher). Dégâts : ceux de l'item d'éclaboussure de cette distance (`withSplashItems`, × `areaFactor`).
 * Moteur (leek-wars-generator `Map.verifyLoS`, appelé par `Field.lineOfSight`) : une entité sur la ligne bloque la vue, sauf au départ
 * et à l'arrivée. Une case T alignée avec S dont la ligne passe par la cible est donc refusée sans appel (ni zone ni ligne de vue) :
 * l'Éclair (lancer en ligne) collé à l'ennemi ne peut viser que la case derrière lui, que l'ennemi cache ; (a) ne sert qu'aux puces
 * lancées hors ligne (cercle : case en diagonale de moi).
 */

/** Cases visées des items d'éclaboussure utilisables pour un couple (case de tir, case ennemie). */
export interface AimSet {
	/** Bits (indices dans `book.items`) des items d'éclaboussure dont la case visée existe. */
	readonly bits: number
	/** Case visée par indice d'item d'éclaboussure. */
	readonly cells: ReadonlyMap<number, Cell>
}

const NO_AIM: AimSet = { bits: 0, cells: new Map() }

/** Ce que la géométrie lit du jeu (fourni par le planificateur : ligne de vue mémoïsée, cases, nature des entités, budget). */
export interface AimWorld {
	lineOfSight(from: Cell, to: Cell): boolean
	cellAt(x: number, y: number): Cell | null
	kindOf(entity: Entity): LaserKind
	tick(units: number): void
}

/** (a) ou (b) pour la puce `of` à cette classe de case (distance, ligne de vue S → E, forme) ; sans appel au jeu. */
function triggered(book: CombatBook, of: number, distance: number, los: boolean, shape: number): boolean {
	const item = book.items[of]!
	if ((item.selfRadius ?? 0) > 0 && distance <= item.selfRadius!) return true
	return item.needsLos && !los && distance <= book.maxDistance && (book.usableAt(distance, true, shape) & (1 << of)) !== 0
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

/** Première case visée de la puce du groupe, à la plus petite distance de la cible ; null sans case convenable. */
function aimCell(book: CombatBook, world: AimWorld, group: SplashGroup, shot: Cell, enemy: Cell): { index: number; cell: Cell } | null {
	const direct = book.items[group.of]!
	const offsets = areaOffsets((direct.ref as Chip).area)
	const touchesMe = (direct.selfRadius ?? 0) > 0
	for (const index of group.levels) {
		const level = book.items[index]!.splash!.distance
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
			const center = world.cellAt(x, y)
			if (center === null || center.obstacle) continue
			if (!zoneClear(world, offsets, center)) continue
			if (direct.needsLos && !world.lineOfSight(shot, center)) continue
			return { index, cell: center }
		}
	}
	return null
}

/**
 * Visée mémoïsée par couple (case de tir, case ennemie) pour la durée du faisceau : `bits` (items d'éclaboussure utilisables, 0 si
 * ni (a) ni (b) : aucune case examinée, aucune ligne de vue) et `cellOf` (case visée d'un item d'éclaboussure, pour le plan).
 */
export function bookAimer(book: CombatBook, world: AimWorld): {
	bits(shot: Cell, enemy: Cell, distance: number, los: boolean, shape: number): number
	cellOf(shot: Cell, enemy: Cell, index: number): Cell | null
} {
	const memo = new Map<number, AimSet>()
	return {
		bits(shot, enemy, distance, los, shape) {
			if (!book.splashGroups.some((group) => triggered(book, group.of, distance, los, shape))) return 0
			const key = shot.id * 4096 + enemy.id
			let set = memo.get(key)
			if (set === undefined) {
				let bits = 0
				const cells = new Map<number, Cell>()
				for (const group of book.splashGroups) {
					if (!triggered(book, group.of, distance, los, shape)) continue
					const found = aimCell(book, world, group, shot, enemy)
					if (found !== null) { bits |= 1 << found.index; cells.set(found.index, found.cell) }
				}
				memo.set(key, set = bits === 0 ? NO_AIM : { bits, cells })
			}
			return set.bits
		},
		cellOf(shot, enemy, index) {
			return memo.get(shot.id * 4096 + enemy.id)?.cells.get(index) ?? null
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
