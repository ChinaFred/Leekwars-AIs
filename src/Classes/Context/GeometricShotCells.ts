// @version:5.8
// file version: 1
import { isLaser, laserReaches, LINE_FREE, LINE_OBSTACLE, LINE_OUTSIDE } from "./LaserLine.js"
import { isCellInLaunchPattern, LAUNCH_TYPE } from "./LaunchPattern.js"
import { infoOf, ItemInfo, ShotItem } from "./ShotPlan.js"
import { Shooter, ShotCellsProvider } from "./ThreatTypes.js"

/** Cases de tir géométriques d'un ennemi (portée, motif, ligne de vue, laser) : fournisseur de la carte de danger (fiche 216). */

/** Entrées maximales du cache de ligne de vue partagé, et de chaque cache propre à un tireur (mémoire bornée ; vidé au-delà). */
export const MAX_SIGHT_CACHE = 20000

/** Clé numérique d'une paire ordonnée de cases (fx, fy) → (tx, ty) (coordonnées décalées pour rester positives). */
function pairKey(fx: number, fy: number, tx: number, ty: number): number {
	return ((fx + 1024) * 2048 + (fy + 1024)) * 4194304 + (tx + 1024) * 2048 + (ty + 1024)
}

/**
 * Méthode géométrique : distance de Manhattan |dx| + |dy| dans [minRange, maxRange], motif du type de
 * lancer (`isCellInLaunchPattern`, hypothèse de masque), puis — seulement si `item.needsLos` et seulement
 * après ces deux filtres — `Field.lineOfSight(from, target)`, mémorisée par paire ordonnée (S, X). Le cache
 * peut être FOURNI et partagé entre cartes : une paire déjà vue ne coûte plus d'appel. Vérifié dans le moteur
 * (leek-wars-generator, `FieldClass.lineOfSight` → `Map.verifyLoS`) : une case occupée par une entité, hors départ, arrivée
 * et case du poireau qui appelle, bloque la vue ; la réponse dépend donc de la position des entités, et le fournisseur du
 * cache le vide dès qu'elle change (`EnemyMemory.sightProvider`). `launchType` absent → CIRCLE. Ignore la zone d'effet (`area`), sauf le laser (`area` = 2, `laser`) : le laser tiré
 * depuis S touche-t-il X ? X aligné avec S, portée et motif, puis aucune case hors carte ni (si `needsLos`) obstacle de S exclu à
 * X inclus (`laserReaches`, cases mémorisées pour la carte) ; les entités ne comptent pas, aucun appel à `Field.lineOfSight`.
 *
 * Case du tireur (`shooter`) : une paire bloquée dont la case de tir S n'est pas E0 (sa case actuelle) et dont la boîte de S et X
 * contient E0 est redemandée sans son corps, `Field.lineOfSight(S, X, [id])` (moteur : un tableau ignore l'appelant et les entités
 * listées) : s'il tire d'ailleurs, il a quitté E0. De même sans ses corps retirés dans la boîte (`Shooter.removed` : tués avant le tir).
 * Réponse rangée dans un cache PROPRE au tireur et à ses corps retirés (`shooterSight`, clé `Shooter.key`), jamais dans le cache
 * partagé : une réponse « sans le corps de A » fausserait la carte de B.
 *
 * `hitSignature` est la forme groupée utilisée par `buildThreatMap` : tous les items d'une paire (S, X) en un
 * appel, une seule lecture de dx/dy/distance et une seule ligne de vue par paire. Mêmes réponses et mêmes appels
 * à `Field.lineOfSight` que `canHit` item par item.
 *
 * Coordonnées (fiche 207) : `cell.x` et `cell.y` sont des accesseurs natifs facturés à chaque lecture (5 opérations). `canHitAt` et
 * `visibleAt` reçoivent celles que l'appelant connaît déjà (`bestThreat` : cases de tir `PreparedEnemy.sx`, `sy`) ; `canHit` et
 * `visible` les lisent puis les appellent. Mêmes réponses, mêmes appels à `Field.lineOfSight`.
 */
export class GeometricShotCells implements ShotCellsProvider {
	lineOfSightCalls = 0
	readonly launchPatterns = true
	/** État des cases lues par le laser (`LINE_FREE`, `LINE_OBSTACLE`, `LINE_OUTSIDE`), par clé `x * 4096 + y` : fixe sur le combat. */
	private readonly lineStates = new Map<number, number>()
	private readonly lineState = (x: number, y: number): number => {
		const key = x * 4096 + y
		let state = this.lineStates.get(key)
		if (state === undefined) {
			const cell = Field.cellFromXY(x, y)
			state = cell === null ? LINE_OUTSIDE : cell.obstacle ? LINE_OBSTACLE : LINE_FREE
			this.lineStates.set(key, state)
		}
		return state
	}

	constructor(
		private readonly sight: Map<number, boolean> = new Map(),
		private readonly shooterSight: Map<number | string, Map<number, boolean>> = new Map()
	) {}

	canHit(from: Cell, target: Cell, item: ShotItem, shooter: Shooter | null = null): boolean {
		return this.canHitAt(from, from.x, from.y, target, target.x, target.y, item, shooter)
	}

	/** `canHit`, coordonnées de `from` (fx, fy) et de `target` (tx, ty) fournies. */
	canHitAt(from: Cell, fx: number, fy: number, target: Cell, tx: number, ty: number, item: ShotItem, shooter: Shooter | null = null): boolean {
		const dx = tx - fx
		const dy = ty - fy
		const distance = Math.abs(dx) + Math.abs(dy)
		const info = infoOf(item)
		if (distance < info.minRange || distance > info.maxRange) {
			return false
		}
		if (isLaser(info)) {
			return this.laser(fx, fy, dx, dy, info)
		}
		if (info.launchType !== LAUNCH_TYPE.CIRCLE && !isCellInLaunchPattern(info.launchType, dx, dy)) {
			return false
		}
		if (!info.needsLos) {
			return true
		}
		return this.visibleAt(from, fx, fy, target, tx, ty, shooter)
	}

	/**
	 * Variante groupée utilisée par `bestThreat` : une seule lecture de dx/dy/distance pour tous les items d'une
	 * paire. Même réponse que `distance >= minRange && distance <= maxRange && canHit(...)` item par item, mêmes
	 * appels (et même ordre) à `Field.lineOfSight`. Remplit `hits` et renvoie la somme des `weights` des items qui touchent.
	 */
	hitSignature(
		from: Cell, target: Cell, items: readonly ShotItem[], weights: readonly number[], hits: boolean[], shooter: Shooter | null = null
	): number {
		const fx = from.x
		const fy = from.y
		const tx = target.x
		const ty = target.y
		const dx = tx - fx
		const dy = ty - fy
		const distance = Math.abs(dx) + Math.abs(dy)
		let signature = 0
		let sight = -1 // ligne de vue de la paire : inconnue (-1), obstruée (0), dégagée (1) ; un seul appel par paire
		for (let i = 0; i < items.length; i++) {
			const info = infoOf(items[i]!)
			let hit = distance >= info.minRange && distance <= info.maxRange
			if (hit && isLaser(info)) {
				hit = this.laser(fx, fy, dx, dy, info)
			} else {
				if (hit && info.launchType !== LAUNCH_TYPE.CIRCLE) {
					hit = isCellInLaunchPattern(info.launchType, dx, dy)
				}
				if (hit && info.needsLos) {
					if (sight < 0) {
						sight = this.visibleAt(from, fx, fy, target, tx, ty, shooter) ? 1 : 0
					}
					hit = sight === 1
				}
			}
			hits[i] = hit
			if (hit) {
				signature += weights[i]!
			}
		}
		return signature
	}

	/**
	 * Laser (`isLaser(info)`) tiré de la case (fx, fy) sur la case au décalage (dx, dy) : alignement, portée, motif, puis `laserReaches`.
	 * Portée min ≤ 0 (`laserOwnCell`) : la colonne vers +y est touchée quel que soit le motif.
	 */
	laser(fx: number, fy: number, dx: number, dy: number, info: ItemInfo): boolean {
		const distance = Math.abs(dx) + Math.abs(dy)
		if ((dx !== 0 && dy !== 0) || distance < info.minRange || distance > info.maxRange) {
			return false
		}
		if (info.launchType !== LAUNCH_TYPE.CIRCLE && !isCellInLaunchPattern(info.launchType, dx, dy) && !laserOwnCell(info, dx, dy)) {
			return false
		}
		return laserReaches(fx, fy, dx, dy, info.needsLos, this.lineState)
	}

	/** La ligne d'un laser tiré de (fx, fy) passe-t-elle jusqu'au décalage aligné (dx, dy) (`laserReaches`, cases mémorisées) ? Fiche 215. */
	reaches(fx: number, fy: number, dx: number, dy: number, needsLos: boolean): boolean {
		return laserReaches(fx, fy, dx, dy, needsLos, this.lineState)
	}

	/**
	 * Ligne de vue S → X, mémorisée par paire ordonnée (un seul appel à `Field.lineOfSight` par paire inconnue) ; bloquée, redemandée
	 * sans le corps du tireur si sa case E0 peut être sur le segment (voir la classe), et sans ses corps retirés (`Shooter.removed`) qui
	 * sont dans la boîte des deux cases.
	 */
	visible(from: Cell, target: Cell, shooter: Shooter | null = null): boolean {
		return this.visibleAt(from, from.x, from.y, target, target.x, target.y, shooter)
	}

	/** `visible`, coordonnées de `from` (fx, fy) et de `target` (tx, ty) fournies. */
	visibleAt(from: Cell, fx: number, fy: number, target: Cell, tx: number, ty: number, shooter: Shooter | null = null): boolean {
		const key = pairKey(fx, fy, tx, ty)
		let visible = this.sight.get(key)
		if (visible === undefined) {
			this.lineOfSightCalls++
			visible = Field.lineOfSight(from, target) === true
			if (this.sight.size >= MAX_SIGHT_CACHE) {
				this.sight.clear()
			}
			this.sight.set(key, visible)
		}
		if (visible || shooter === null) {
			return visible
		}
		// Un corps en S ou X ne bloque jamais (départ et arrivée) ; hors de la boîte de S et X, il n'est pas sur le segment.
		const onSegment = (x: number, y: number): boolean => !((x === fx && y === fy) || (x === tx && y === ty) ||
			x < Math.min(fx, tx) || x > Math.max(fx, tx) || y < Math.min(fy, ty) || y > Math.max(fy, ty))
		let ids: number[] | null = onSegment(shooter.x, shooter.y) ? [shooter.id] : null
		for (const body of shooter.removed ?? []) if (onSegment(body.x, body.y)) (ids ??= []).push(body.id)
		if (ids === null) {
			return false
		}
		const cache = shooter.key ?? shooter.id
		let own = this.shooterSight.get(cache)
		if (own === undefined) {
			own = new Map()
			this.shooterSight.set(cache, own)
		}
		let clear = own.get(key)
		if (clear === undefined) {
			this.lineOfSightCalls++
			clear = Field.lineOfSight(from, target, ids) === true
			if (own.size >= MAX_SIGHT_CACHE) {
				own.clear()
			}
			own.set(key, clear)
		}
		return clear
	}
}

/**
 * Un laser de portée min ≤ 0 visé sur la case du tireur touche-t-il le décalage (dx, dy) hors de son motif ? Moteur : `Map.verifyRange`
 * permet la case du lanceur quel que soit le motif (ligne de vue : la case elle-même) ; `AreaLaserLine.getArea` tire alors vers +y (même
 * case : dy = 1), de la portée min à la portée max. Oui pour dx = 0 et dy > 0 ; portée max et obstacles : `GeometricShotCells.laser`.
 */
export function laserOwnCell(info: ItemInfo, dx: number, dy: number): boolean {
	return info.minRange <= 0 && dx === 0 && dy > 0
}
