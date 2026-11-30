// @version:5.8
// file version: 49
import { OPS_BUDGET } from "../../Toolbox/Budgets.js"
import { cutOperations, logSearchCut } from "../../Toolbox/Logger.js"
import { searchGlobalCap } from "../Plannification/ExecutionBudget.js"
import { isLaser, laserReaches, LINE_FREE, LINE_OBSTACLE, LINE_OUTSIDE } from "./LaserLine.js"
import { isCellInLaunchPattern, LAUNCH_TYPE } from "./LaunchPattern.js"
import { computeReachableCells, MOVE_NEIGHBOR_OFFSETS, ReachableCell, ReachableCells } from "./ReachableCells.js"
import {
	AreaOffset,
	areaFactor,
	areaOffsets,
	EMPTY_PLAN,
	infoOf,
	ItemInfo,
	mpBoostOf,
	multipliedTargets,
	multipliesTargets,
	planShots,
	ShotHit,
	ShotCandidate,
	ShotItem,
	ShotPlan,
	sortByRatio,
	strengthBoostOf,
	TARGET_CASTER,
	countsEntity,
	threatCandidate,
	tpBoostOf
} from "./ShotPlan.js"

/**
 * Garde-fou : nombre maximal de paires (case de tir S de l'ennemi, ma case X) examinées par carte, tous
 * ennemis confondus. Cas courant : 41 cases (4 PM) × 25 cases (3 PM) ≈ 1 000 paires par ennemi. Une paire
 * coûte quelques appels de `canHit` (un par item offensif) et un calcul de plan ; non mesuré en ops réelles.
 * Au-delà, la carte est marquée `truncated` : seules les cases de X entièrement évaluées (pour tous les
 * ennemis) sont conservées, les autres sont absentes (donc jamais présentées comme « sûres »).
 * 8 000 → 16 000 avec `TACTICAL_LIMITS.cells` = 113 : 113 cases × 113 cases de tir (ennemi à 7 PM) = 12 769 paires.
 */
export const MAX_THREAT_PAIRS = 16000

/**
 * Plafond d'opérations de la construction (au-delà, la carte est `truncated`) : `fraction` (carte de mon tour `OPS_BUDGET.THREAT_MAP`,
 * 0,60) de `System.maxOperations`, jamais au-delà du plafond global de recherche (`searchGlobalCap()` : 0,95 moins la réserve des
 * plans d'alliés du chef, nulle pendant ces plans) pour laisser au repli
 * (recherche tactique, plan B) de quoi jouer : à 0,80 la carte pouvait épuiser le tour seule (combat 55041971 tour 6).
 * Sans lui, `MAX_THREAT_PAIRS` paires pouvaient dépasser à elles seules le total du tour (erreur
 * d'exécution, aucune action) ; avec lui, la carte s'arrête et le planificateur se replie sur `operations reserve`.
 * Contrôlé une fois par case X (au plus les cases de tir de chaque ennemi entre deux contrôles). Sans `System` : aucun plafond d'ops.
 */
function operationsCeiling(fraction: number): number {
	return typeof System === "undefined" || !Number.isFinite(System.maxOperations) || System.maxOperations <= 0
		? Number.POSITIVE_INFINITY
		: System.maxOperations * Math.min(fraction, searchGlobalCap())
}

function overCeiling(ceiling: number): boolean {
	return ceiling !== Number.POSITIVE_INFINITY && System.operations >= ceiling
}

/**
 * Plafond de paires (case de tir, case visée) EXAMINÉES par `buildTargetZone`, distinct de celui de la carte de
 * danger. Garde-fou seulement : la recherche bornée de `zoneThreat` examine quelques paires par case (compté hors jeu,
 * sous Node : moins de 2 par case pour un ennemi à 7 PM et portée 12 sur terrain dégagé, 761 cases ; l'ancien parcours
 * exhaustif en demandait ~86 000 et s'arrêtait ici). Valeur inchangée ; coût en opérations non mesuré en combat.
 */
export const MAX_TARGET_ZONE_PAIRS = 16000

/**
 * Plafond d'opérations de `buildTargetZone`, en part de `System.maxOperations` (seuil ABSOLU du tour, comme
 * `SEARCH_GLOBAL_FRACTION`, pas un budget relatif) : la zone est calculée AVANT le plan et s'arrête là pour lui laisser
 * sa fenêtre de recherche (60 % depuis son départ, mais coupée par le plafond global de 80 % : 50 % + 60 % > 80 %, il ne reste que 30 %).
 * 0,20 → 0,50 : à 20 %, une carte de danger déjà coûteuse ne laissait à la zone que les cases reprises de cette carte.
 * Valeur déduite de la fenêtre du plan, non mesurée en combat (le log `Target zone:` donne le coût réel en opérations).
 * Contrôlé une fois par anneau du parcours en largeur et une fois par case évaluée ; les marques ne sont pas comptées.
 */
export const TARGET_ZONE_OPERATIONS_FRACTION = OPS_BUDGET.TARGET_ZONE

/**
 * Fournisseur de « cases de tir » : point d'échange pour une implémentation native future
 * (`Fight.weaponCells(cell, item)`, mise en cache par (case, item)). Seule la version géométrique
 * (`GeometricShotCells`) existe aujourd'hui.
 */
export interface ShotCellsProvider {
	/**
	 * `item` peut-il être lancé depuis `from` sur la case `target` (portée, motif, ligne de vue ; la zone d'effet n'est pas lue ici :
	 * `bestThreat` demande aussi les cases visées T autour de ma case) ? Pour un laser (`isLaser`) : le laser tiré depuis `from`
	 * touche-t-il `target` (sa ligne traverse les entités) ? Doit impliquer que la distance de Manhattan
	 * `from`–`target` est dans [minRange, maxRange] : `buildThreatMap` écarte sans appel les paires hors de toutes les portées.
	 * `shooter` : l'ennemi qui tire et sa case actuelle, qu'il quitte s'il tire d'ailleurs (null : inconnu).
	 */
	canHit(from: Cell, target: Cell, item: ShotItem, shooter?: Shooter | null): boolean
	/**
	 * Optionnelle : équivalent groupé de `canHit` pour tous les `items` d'une paire (voir `GeometricShotCells`).
	 * Absente, `buildThreatMap` appelle `canHit` item par item. Doit donner exactement les mêmes réponses.
	 */
	hitSignature?(
		from: Cell, target: Cell, items: readonly ShotItem[], weights: readonly number[], hits: boolean[], shooter?: Shooter | null
	): number
	/**
	 * Optionnelle : true si `canHit` refuse tout décalage hors du motif `isCellInLaunchPattern(item.launchType, dx, dy)`.
	 * `buildTargetZone` resserre alors ses bornes par classe de décalage ; absente, seules les portées les bornent.
	 */
	readonly launchPatterns?: boolean
	/** Appels à `Field.lineOfSight` réellement effectués (statistique, optionnelle). */
	readonly lineOfSightCalls?: number
}

/** Ennemi qui tire (`ShotCellsProvider.canHit`) : son id et les coordonnées de sa case actuelle E0 (`reachable.startCell`). */
export interface Shooter {
	readonly id: number
	readonly x: number
	readonly y: number
	/**
	 * Corps qui ne bouchent plus sa vue (corps partis, `ThreatEnemy.departed`, fiche 212 ; corps qu'il tue avant de tirer, `ThreatBody`,
	 * fiche 210) : une paire bloquée est redemandée sans ceux qui sont dans la boîte des deux cases ; absent : aucun.
	 */
	readonly removed?: readonly BodyRef[]
	/** Clé du cache des réponses redemandées (le tireur et ses corps retirés) ; absente : son id. */
	readonly key?: number | string
}

/** Corps d'une entité : son id et sa case (coordonnées). */
export interface BodyRef {
	readonly id: number
	readonly x: number
	readonly y: number
}

/**
 * Corps d'une entité de mon camp autre que l'entité de la carte (allié, bulbe) : il bouche les lignes de vue et les chemins de l'ennemi,
 * qui peut le tuer avant de tirer (fiche 210, `bodyOption`). PV et boucliers lus au début du tour.
 */
export interface ThreatBody extends BodyRef {
	readonly cell: Cell
	readonly life: number
	/** Invocation (cibles des features, `reachesTarget`). */
	readonly summoned: boolean
	readonly absoluteShield: number
	readonly relativeShield: number
}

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
 * cache le vide dès qu'elle change (`EnemyMemory.sightProvider`). `ignoredEntity` (carte qu'un chef calcule pour un allié) :
 * `Field.lineOfSight(from, target, id)` (doc officielle `leekwars.d.ts`, `ignoredEntities` ; moteur `FieldClass.lineOfSight` :
 * un id seul ignore la case de cette entité SEULE, celle de l'appelant bloque alors comme les autres) ; null : appel à deux
 * arguments. `launchType` absent → CIRCLE. Ignore la zone d'effet (`area`), sauf le laser (`area` = 2, `laser`) : le laser tiré
 * depuis S touche-t-il X ? X aligné avec S, portée et motif, puis aucune case hors carte ni (si `needsLos`) obstacle de S exclu à
 * X inclus (`laserReaches`, cases mémorisées pour la carte) ; les entités ne comptent pas, aucun appel à `Field.lineOfSight`.
 *
 * Case du tireur (`shooter`) : une paire bloquée dont la case de tir S n'est pas E0 (sa case actuelle) et dont la boîte de S et X
 * contient E0 est redemandée sans son corps, `Field.lineOfSight(S, X, [id])` (moteur : un tableau ignore l'appelant et les entités
 * listées) : s'il tire d'ailleurs, il a quitté E0. De même sans ses corps retirés dans la boîte (`Shooter.removed` : tués avant le tir).
 * Réponse rangée dans un cache PROPRE au tireur et à ses corps retirés (`shooterSight`, clé `Shooter.key`), jamais dans le cache
 * partagé : une réponse « sans le corps de A » fausserait la carte de B. Pas de seconde demande avec `ignoredEntity` (carte qu'un chef
 * calcule pour un allié) : le tableau ignorerait aussi le chef, l'appelant, qui bloque pour l'allié.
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
		private readonly sight: Map<number, boolean> = new Map(), private readonly ignoredEntity: number | null = null,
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
			visible = (this.ignoredEntity === null ? Field.lineOfSight(from, target) : Field.lineOfSight(from, target, this.ignoredEntity)) === true
			if (this.sight.size >= MAX_SIGHT_CACHE) {
				this.sight.clear()
			}
			this.sight.set(key, visible)
		}
		if (visible || shooter === null || this.ignoredEntity !== null) {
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
function laserOwnCell(info: ItemInfo, dx: number, dy: number): boolean {
	return info.minRange <= 0 && dx === 0 && dy > 0
}

/** Ce qu'un ennemi sait faire, fourni à `buildThreatMap` (préparé par `EnemyMemory.updateThreatMap`). */
export interface ThreatEnemy {
	readonly id: number
	readonly name: string
	/** Force à son prochain tour : la courante (buffs en cours compris) moins ses boosts qui expirent (`EnemyMemory.nextTurnStats`). */
	readonly strength: number
	/** PT de son prochain tour : son total courant moins ses boosts qui expirent (`EnemyMemory.nextTurnStats`). */
	readonly tp: number
	/** Arme ÉQUIPÉE : utilisable sans PT de changement. */
	readonly weapon: Weapon | null
	/**
	 * Autres armes connues : chacune exige un changement d'arme (`WEAPON_SWAP_TP` PT) avant son premier tir.
	 * Absent = aucune. L'arme équipée peut y figurer : elle est ignorée.
	 */
	readonly otherWeapons?: readonly Weapon[]
	/**
	 * Puces connues et PRÊTES (cooldown déjà filtré par l'appelant) ; seules comptent celles qui me font des dégâts, m'empoisonnent ou
	 * posent une vulnérabilité sur moi (`threatCandidate`). Une puce sans cooldown de base compte autant de fois que ses PT et `maxUses` le
	 * permettent (`chipUsesOf`).
	 */
	readonly chips: readonly Chip[]
	/**
	 * Puces de boost de force, de PT ou de PM PRÊTES (cooldown déjà filtré) : l'ennemi peut en lancer sur lui avant de
	 * tirer, chacune au plus une fois, en payant son coût en PT ; la force gagnée s'ajoute à `strength` (voir
	 * `strengthBoostOf`), les PT gagnés à son budget (`tpBoostOf`, immédiats) et les PM gagnés à ses PM (`mpBoostOf` arrondi comme le
	 * moteur, `EffectBuffMP` : immédiats) : ses cases de tir sont alors celles de sa zone à PM + gain, en ignorant mon entité. Au plus
	 * `MAX_THREAT_BOOSTS` sont combinées. Absent = aucune.
	 */
	readonly boosts?: readonly Chip[]
	/** Science de l'ennemi (amplifie `BUFF_STRENGTH` et `BUFF_TP`) ; absente = 0. */
	readonly science?: number
	/** Magie de l'ennemi (amplifie le poison de ses armes et puces, `threatCandidate` : le 1er tick dans le danger, les suivants à part) ; absente = 0. */
	readonly magic?: number
	/** Puissance de l'ennemi à son prochain tour (× (1 + puissance / 100) sur ses dégâts et son poison, `threatCandidate`) ; absente = 0. */
	readonly power?: number
	/**
	 * PV courants de l'ennemi : ses dégâts selon les PV (`LIFE_DAMAGE`, `threatCandidate`) en dépendent ; absents = 0. Majorant tant qu'il
	 * ne se soigne pas avant de tirer (ses poisons et ses dégâts sur lui-même ne font que les baisser).
	 */
	readonly life?: number
	/** L'ennemi est une invocation (ses cibles le comptent-elles, `targetCount`) ; absent : non. */
	readonly summoned?: boolean
	/** Son camp (`Targets.sideOf`, fiche 213) : celui de ses alliés pour `targetCount` ; absent : illisible, deux camps (`CountedEntity.enemy`). */
	readonly side?: number
	/**
	 * Corps partis (fiche 212, `EnemyMemory.departureOf`) : entités qui jouent entre l'entité de la carte et lui ; quand il tire, elles ont
	 * quitté ces cases : absents de sa vue (`Shooter.removed`) et de ses chemins (`reachable` et ses zones à PM + gain les ignorent), jamais
	 * tués d'abord (`bodyOption`). Absent : aucun.
	 */
	readonly departed?: readonly BodyRef[]
	/** Cases atteignables par l'ennemi EN IGNORANT mon entité et ses corps partis (`departed`) comme obstacles. */
	readonly reachable: ReachableCells
}

/**
 * Entité du combat qu'un effet multiplié par le nombre de cibles peut compter (`MULTIPLIED_BY_TARGETS`, `ThreatMapOptions.others`) : sa
 * case actuelle, invocation ou non, et son camp.
 */
export interface CountedEntity {
	readonly id: number
	readonly x: number
	readonly y: number
	readonly summoned: boolean
	/**
	 * Règle à deux camps, quand un camp est illisible : du camp des ennemis de la carte (alliée du tireur) ; faux : de mon camp, ou coffre
	 * (ennemie du tireur).
	 */
	readonly enemy: boolean
	/** Camp lu (`Targets.sideOf`, fiche 213) : alliée du tireur si c'est le sien (`ThreatEnemy.side`), ennemie sinon ; absent : illisible, coffre. */
	readonly side?: number
}

/** Coût en PT d'un changement d'arme (règle du jeu : `setWeapon` coûte 1 PT). */
export const WEAPON_SWAP_TP = 1

/** Armes examinées par ennemi (équipée comprise) : borne le coût de la carte. */
export const MAX_THREAT_WEAPONS = 4

/** Puces de boost combinées par ennemi (2^n configurations de force, dont « aucun boost »). */
export const MAX_THREAT_BOOSTS = 3

/** Meilleur plan d'un ennemi contre une case X (détail conservé pour chaque ennemi). */
export interface EnemyThreat {
	readonly enemyId: number
	readonly name: string
	/** Dégâts potentiels du plan retenu (> 0). */
	readonly damage: number
	/** Case de tir S retenue (la moins coûteuse en PM parmi les ex æquo). */
	readonly shotCell: Cell
	/** Arme du plan (null si le plan n'utilise que des puces). */
	readonly weapon: Weapon | null
	readonly weaponShots: number
	readonly chips: readonly Chip[]
	/** PT de changement d'arme payés par le plan (0 : arme équipée ou aucune arme). */
	readonly swapTp: number
	/** PT dépensés en boosts de force avant de tirer (0 : aucun boost). */
	readonly boostTp: number
	/** Force gagnée par ces boosts (0 : aucun boost). */
	readonly strengthGain: number
	/** PT gagnés par ces boosts (0 : aucun boost de PT). */
	readonly tpGain: number
	/** PM gagnés par ces boosts (puces de PM, `ThreatEnemy.boosts`) : `shotCell` est dans sa zone à PM + gain ; absent : 0. */
	readonly mpGain?: number
	/** Corps tué avant de tirer (`ThreatMapOptions.bodies`, `bodyOption`) : son id ; absent : aucun. */
	readonly killed?: number
	/** PT payés pour le tuer (lancers de l'item, changement d'arme compris), hors `boostTp` ; absent : 0. */
	readonly killTp?: number
	/**
	 * Ticks de poison du plan qui tombent APRÈS mon prochain tour, hors `damage` (qui n'en compte que le 1er) : [au début de mon 2e tour
	 * suivant, 3e…] (`ShotPlan.later`) ; absent : aucun. Le faisceau les retire de mes PV simulés (`BookBeam.nextState`).
	 */
	readonly later?: readonly number[]
	/**
	 * Items (et niveaux d'éclaboussure) qui touchent la case depuis `shotCell` : signature de la paire retenue (somme des 2^i), ou leur
	 * tableau si la signature n'est pas exacte (`MAX_SIGNATURE_ITEMS`). Relue par `ThreatMap.withFewerTp` ; absente : carte faite à la main.
	 */
	readonly hit?: number | readonly boolean[]
	/**
	 * Coups du plan retenu (`ShotPlan.hits`, même objet que le plan mémoïsé : aucun coût par case) : le faisceau y retire mes boucliers coup
	 * par coup (`BookBeam.ts`) ; absent : coups inconnus (borne d'une déduction).
	 */
	readonly hits?: readonly ShotHit[]
	/** Nombres de cibles des items multipliés de l'ennemi sur cette case (`targetCount`, clé de ses options) ; absent : 1 chacun. */
	readonly countKey?: string
}

/**
 * Ce que le livre lit d'une part d'un ennemi (`KnownDanger.parts`) : une part de la carte (`EnemyThreat`), ou sa capacité contre une case
 * à une distance donnée (`ThreatMap.reachOf`), sans case de tir. `hit`, `mpGain` et `killed` la font relire à PT réduits (`withFewerTp`).
 */
export type EnemyPart = Pick<EnemyThreat, "enemyId" | "name" | "damage" | "mpGain" | "killed" | "later" | "hit" | "hits" | "countKey">

/** Capacité d'un ennemi contre une case à `distance` (Manhattan) de la case d'où il part (`ThreatMap.reachOf`) ; null : aucun dégât. */
export type EnemyReach = (distance: number) => EnemyPart | null

/** Une case que je peux atteindre, avec son danger. */
export interface ThreatCell {
	readonly cell: Cell
	/** PM que je dois dépenser pour y arriver (0 = ma case actuelle) ; -1 : case hors de mes cases atteignables (`buildTargetZone`). */
	readonly mpCost: number
	/** Somme, sur les ennemis, de leurs meilleurs dégâts potentiels sur cette case. */
	readonly danger: number
	readonly breakdown: readonly EnemyThreat[]
}

export interface ThreatMapOptions {
	readonly provider?: ShotCellsProvider
	readonly maxPairs?: number
	/** Danger ajouté à chaque case de la carte de danger (coffres : `ChestDanger.ts`) ; absent = 0. N'ajoute aucun ennemi. */
	readonly extraDanger?: (cell: Cell) => number
	/**
	 * Plafond de la construction en part de `System.maxOperations` ; absent : `OPS_BUDGET.THREAT_MAP` (0,60, carte de mon tour :
	 * elle laisse sa place à ma recherche). Plan qu'un chef calcule pour un allié en fin de tour : plafond global (`TeamPlans.ts`).
	 */
	readonly ceilingFraction?: number
	/** Origine affichée dans les lignes de coupure ; absent : « carte de danger ». */
	readonly label?: string
	/** Ennemis vivants de la carte, armés ou non ; absent : le nombre d'entrées `enemies` (les seules armées, voir `EnemyMemory`). */
	readonly enemyCount?: number
	/**
	 * Carte de danger du même tour construite avec les MÊMES `enemies` : ses cases sont reprises sans paire ni ligne de vue de plus.
	 * `buildThreatMap` : la part de chaque ennemi telle quelle, le danger refait de leur somme (sans le terme de coffre de `known`) plus
	 * `extraDanger` de cette carte, et le coût en PM de cette zone. `buildTargetZone` : la case de `known` telle quelle.
	 */
	readonly known?: ThreatMap | null
	/**
	 * Corps de mon camp autres que l'entité de la carte (alliés, bulbes) qu'un ennemi peut tuer avant de tirer (`bodyOption`), sauf ses corps
	 * partis (`ThreatEnemy.departed`) ; absent : aucun. La zone visée ne les lit pas.
	 */
	readonly bodies?: readonly ThreatBody[]
	/**
	 * Entités vivantes du combat à leur case actuelle, l'entité de la carte comprise (`CountedEntity`) : celles que compte un item multiplié
	 * par le nombre de cibles (`targetCount`). Absent : aucune autre que moi. Lue seulement si un ennemi porte un tel item.
	 */
	readonly others?: readonly CountedEntity[]
}

export type TargetZoneOptions = ThreatMapOptions

function cellKey(cell: Cell): number {
	return cell.x * 4096 + cell.y
}

/** `cellKey` de la case (x, y), coordonnées déjà lues. */
function keyAt(x: number, y: number): number {
	return x * 4096 + y
}

/**
 * Carte de danger de mon poireau pour un tour : une entrée par case que je peux atteindre (case actuelle
 * incluse). Immuable en pratique, remplacée à chaque tour (pas d'accumulation). Sert aussi de conteneur à la
 * zone visée (`buildTargetZone`) : une entrée par case qu'un ennemi peut toucher, atteignable par moi ou non.
 */
export class ThreatMap {
	readonly entityId: number
	readonly turn: number
	/** true si `MAX_THREAT_PAIRS` (ou `maxPairs`) a coupé le calcul : cases non évaluées absentes. */
	readonly truncated: boolean
	/** true si une `ReachableCells` en entrée (la mienne ou celle d'un ennemi) était elle-même tronquée. */
	readonly inputsTruncated: boolean
	/** Ennemis vivants au calcul, armés ou non (ceux sans item offensif utilisable n'ajoutent rien au danger). */
	readonly enemyCount: number
	/** Paires (S, X) examinées. */
	readonly pairsEvaluated: number
	/** Appels effectués à `Field.lineOfSight`. */
	readonly lineOfSightCalls: number
	/** Nombre de cases que je pouvais atteindre (évaluées ou non). */
	readonly candidateCells: number
	/** Zone visée seulement : candidates entièrement évaluées (retenues ou à danger nul) ; null pour la carte de danger. */
	readonly evaluatedCells: number | null
	/** Zone visée seulement : opérations consommées par sa construction ; null sans `System` et pour la carte de danger. */
	readonly operations: number | null
	private readonly byKey: ReadonlyMap<number, ThreatCell>
	private cachedMax: number | null = null
	private cachedMin: number | null = null
	/** Relecture d'un plan à PT réduits (`withFewerTp`) : donnée par `buildThreatMap` ; absente (carte faite à la main) : null. */
	private readonly replan: ((threat: EnemyPart, less: number) => ShotPlan | null) | null
	/** Relecture d'une case sans des corps (`withoutBodies`) : donnée par `buildThreatMap` ; absente (carte faite à la main) : null. */
	private readonly freed: ((cell: Cell, gone: readonly BodyRef[]) => readonly EnemyThreat[] | null) | null
	/** Capacité par distance d'un ennemi (`reachOf`) : donnée par `buildThreatMap` ; absente (carte faite à la main) : null. */
	private readonly reach: ((enemyId: number) => EnemyReach | null) | null

	constructor(
		entityId: number,
		turn: number,
		byKey: ReadonlyMap<number, ThreatCell>,
		stats: {
			truncated: boolean
			inputsTruncated: boolean
			enemyCount: number
			pairsEvaluated: number
			lineOfSightCalls: number
			candidateCells: number
			evaluatedCells?: number
			operations?: number | null
		},
		replan?: (threat: EnemyPart, less: number) => ShotPlan | null,
		freed?: (cell: Cell, gone: readonly BodyRef[]) => readonly EnemyThreat[] | null,
		reach?: (enemyId: number) => EnemyReach | null
	) {
		this.replan = replan ?? null
		this.freed = freed ?? null
		this.reach = reach ?? null
		this.entityId = entityId
		this.turn = turn
		this.byKey = byKey
		this.truncated = stats.truncated
		this.inputsTruncated = stats.inputsTruncated
		this.enemyCount = stats.enemyCount
		this.pairsEvaluated = stats.pairsEvaluated
		this.lineOfSightCalls = stats.lineOfSightCalls
		this.candidateCells = stats.candidateCells
		this.evaluatedCells = stats.evaluatedCells ?? null
		this.operations = stats.operations ?? null
	}

	/** Nombre de cases évaluées. */
	get size(): number {
		return this.byKey.size
	}

	/** Cases évaluées, par coût de déplacement croissant (ordre du parcours en largeur). */
	entries(): IterableIterator<ThreatCell> {
		return this.byKey.values()
	}

	has(cell: Cell): boolean {
		return this.byKey.has(cellKey(cell))
	}

	/** Entrée de la case ; null si elle n'est pas dans la carte. */
	entryAt(cell: Cell): ThreatCell | null {
		return this.byKey.get(cellKey(cell)) ?? null
	}

	/** Danger de la case ; null si elle n'est pas dans la carte (non atteignable ou non évaluée). */
	dangerAt(cell: Cell): number | null {
		return this.byKey.get(cellKey(cell))?.danger ?? null
	}

	/** Détail par ennemi (dégâts > 0 seulement) ; vide si la case est inconnue ou sans danger. */
	breakdownAt(cell: Cell): readonly EnemyThreat[] {
		return this.byKey.get(cellKey(cell))?.breakdown ?? []
	}

	/**
	 * Plan de l'ennemi d'une part de cette carte (`breakdownAt`) quand il a `less` PT de moins pour tirer (soin payé d'abord : livre, tours
	 * simulés) : même case de tir et mêmes items qui touchent (`EnemyThreat.hit`), configurations de boost et armes rejugées (`pairOutcome`).
	 * Minorant du meilleur plan à PT réduits : une autre case de tir pourrait faire mieux. Null : carte faite à la main, ou part sans `hit`.
	 * Une capacité par distance (`reachOf`) se relit de même : mêmes items à portée.
	 */
	withFewerTp(threat: EnemyPart, less: number): ShotPlan | null {
		return this.replan === null ? null : this.replan(threat, less)
	}

	/**
	 * Capacité de l'ennemi `enemyId` contre une case à `distance` (Manhattan) de la case d'où il part (fiche 114 : livre, tours simulés, ennemi
	 * déplacé) : sa meilleure part si tous ses items à portée touchaient, depuis toute case de tir à ses PM (`reachOfOptions`). Majorant : ni
	 * obstacle, ni chemin, ni ligne de vue. Null : carte faite à la main, ou ennemi absent de la carte (sans item offensif : aucune part).
	 */
	reachOf(enemyId: number): EnemyReach | null {
		return this.reach === null ? null : this.reach(enemyId)
	}

	/**
	 * Parts des ennemis survivants sur la case quand les corps `gone` (ennemis que mon plan tue : livre, fiche 210) ne bouchent plus ni
	 * leurs chemins ni leur vue : chaque option d'un survivant que l'un de ces corps peut gêner (à sa portée) est relue, zone refaite sans
	 * eux s'ils la bordent, vue redemandée sans eux (`Shooter.removed`) ; sa part est la meilleure, jamais moins que celle de la carte. Les
	 * ennemis de `gone` sont absents. Null : carte faite à la main, case inconnue, ou aucune part ne change.
	 */
	withoutBodies(cell: Cell, gone: readonly BodyRef[]): readonly EnemyThreat[] | null {
		return this.freed === null || gone.length === 0 ? null : this.freed(cell, gone)
	}

	/** `withoutBodies` peut-elle relire une case (carte de `buildThreatMap`) ? Faux : carte faite à la main, elle rend toujours null. */
	get rereadsBodies(): boolean {
		return this.freed !== null
	}

	/** Plus grand danger de la carte (0 si vide). */
	get maxDanger(): number {
		if (this.cachedMax === null) {
			let max = 0
			for (const entry of this.byKey.values()) {
				max = Math.max(max, entry.danger)
			}
			this.cachedMax = max
		}
		return this.cachedMax
	}

	/** Plus petit danger de la carte (0 si vide). */
	get minDanger(): number {
		if (this.cachedMin === null) {
			let min = Number.POSITIVE_INFINITY
			for (const entry of this.byKey.values()) {
				min = Math.min(min, entry.danger)
			}
			this.cachedMin = Number.isFinite(min) ? min : 0
		}
		return this.cachedMin
	}

	/** Cases de danger minimal, la moins coûteuse en PM d'abord (ma case actuelle en tête à égalité). */
	safestCells(): Cell[] {
		const min = this.minDanger
		const cells: Cell[] = []
		for (const entry of this.byKey.values()) {
			if (entry.danger === min) {
				cells.push(entry.cell)
			}
		}
		return cells
	}
}

/** Arme d'un ennemi prête à être évaluée, avec les PT de changement qu'elle exige (0 si équipée). */
interface PreparedWeapon {
	readonly candidate: ShotCandidate
	readonly swapTp: number
	/** Position de l'arme dans `PreparedEnemy.items` (un `canHit` par item et par paire, partagé). */
	readonly index: number
}

interface PreparedChip {
	readonly candidate: ShotCandidate
	readonly index: number
}

/**
 * Une configuration de force de l'ennemi : aucun boost, ou une combinaison de puces de boost lancées avant
 * de tirer (PT payés, force gagnée). Dégâts et PT restants ne dépendent pas de la case : calculés une fois.
 */
interface PreparedVariant {
	readonly boostTp: number
	readonly strengthGain: number
	readonly tpGain: number
	/** PM gagnés (puces de PM) : la configuration n'est jouée que depuis les cases de tir de la zone à PM + gain (`PreparedEnemy.mpGain`). */
	readonly mpGain: number
	/** PT payés pour tuer le corps de l'option (`bodyOption`) avant de tirer, déjà retirés de `tpLeft` ; 0 sans corps. */
	readonly killTp: number
	/** PT restants après les boosts (coût payé, PT gagnés ajoutés ; avant tout changement d'arme). */
	readonly tpLeft: number
	readonly weapons: readonly PreparedWeapon[]
	/** Puces triées par dégâts/PT décroissant. */
	readonly chips: readonly PreparedChip[]
}

/**
 * Éclaboussure d'un item de zone sur ma case X : X à `distance` (Manhattan) de la case visée T, dégâts × `factor`
 * (`areaFactor`). Chaque niveau est un item « virtuel » de la paire (position `index` dans `hits` / `weights`, après les items
 * directs) : dans les configurations, une copie du candidat de l'item aux dégâts × `factor`.
 */
interface SplashLevel {
	readonly distance: number
	readonly factor: number
	/** Décalages T − X de ce niveau (masque symétrique : X est dans la zone de T). */
	readonly offsets: readonly AreaOffset[]
	readonly index: number
}

interface PreparedSplash {
	/** Item de zone (position dans `PreparedEnemy.items`). */
	readonly item: number
	/** Niveaux par distance croissante, facteur > 0. */
	readonly levels: readonly SplashLevel[]
}

/**
 * Préparation d'un ennemi, calculée une fois par carte (aucune valeur dépendante de la case) : une OPTION de l'ennemi (`prepareOptions`),
 * soit ses configurations sans PM gagnés (la première), soit celles d'un même gain de PM, jouées depuis sa zone à PM + gain.
 */
interface PreparedEnemy {
	readonly enemy: ThreatEnemy
	/** L'ennemi et sa case actuelle, passés au fournisseur (`ShotCellsProvider.canHit`). */
	readonly shooter: Shooter
	/** PM gagnés par les configurations de l'option (toutes le même gain) ; 0 : option de base. */
	readonly mpGain: number
	/** Nombres de cibles de ses items multipliés lus par ses candidats (`targetCount`, `EnemyThreat.countKey`) ; "" : 1 chacun. */
	readonly countKey: string
	/**
	 * Zone dont viennent les cases de tir (`shotCells`) : `enemy.reachable`, ou sa zone à PM + `mpGain`, sans les corps `removed` ; une option
	 * de PM couverte par l'option de base (`covers`) ne garde que ses cases hors de la zone de base.
	 */
	readonly zone: ReachableCells
	/** Corps tué avant de tirer (`bodyOption`) ; null : aucun. */
	readonly killed: ThreatBody | null
	/** Corps absents des chemins et des lignes de vue de l'option (`killed`, et ceux que mon plan tue : `ThreatMap.withoutBodies`). */
	readonly removed: readonly BodyRef[]
	/** Le corps tué (`killed`) bordait la zone : elle a été refaite sans lui ; faux : même zone, seule la vue peut changer. */
	readonly moved: boolean
	/** Plus grands dégâts d'un plan de l'option (tous ses items directs touchent) : une case où l'ennemi fait déjà autant n'est pas relue. */
	top: number
	readonly variants: readonly PreparedVariant[]
	/** Items distincts (armes et puces de toutes les configurations). */
	readonly items: readonly ShotItem[]
	/** Caractéristiques fixes de `items` (`infoOf`), même ordre. */
	readonly infos: readonly ItemInfo[]
	/** Items de zone (vide pour la zone visée, `prepareOptions(…, false)`). */
	readonly splash: readonly PreparedSplash[]
	/** Portées élargies du plus grand niveau d'éclaboussure de chaque item de zone (T à k de X : S à d(S, T) ± k de X). */
	readonly minRange: number
	readonly maxRange: number
	readonly shotCells: readonly Cell[]
	/** Coordonnées des cases de tir, même ordre que `shotCells` (`shotsOf` : celles du parcours, aucune lecture de `cell.x`). */
	readonly sx: readonly number[]
	readonly sy: readonly number[]
	/** Plans déjà calculés, par (configuration, arme, masque de puces qui touchent) : un seul `planShots` par combinaison. */
	readonly plans: Map<number, ShotPlan>
	/** Réponses de `canHit` de la paire en cours, items directs puis niveaux d'éclaboussure (réutilisé, réécrit à chaque paire). */
	readonly hits: boolean[]
	/** 2^i pour l'item ou le niveau i : la signature d'une paire est la somme des poids de ce qui touche. */
	readonly weights: readonly number[]
	/** Meilleur plan d'une paire par signature (un même ensemble d'items qui touchent donne le même résultat). */
	readonly outcomes: Map<number, PairOutcome | null>
	/** Même chose à PT réduits (`withFewerTp`), par PT retirés puis signature : rempli après la carte, à la demande du livre. */
	readonly fewer: Map<number, Map<number, PairOutcome | null>>
	/** Indices des items, lasers exceptés, dont le motif de lancer n'est pas CIRCLE : leur coup dépend de (dx, dy), pas seulement de la distance. */
	readonly shaped: readonly number[]
	/** Indices des lasers (`isLaser`), quel que soit leur motif : testés paire par paire (`GeometricShotCells.laser`). */
	readonly lasers: readonly number[]
	/**
	 * Par distance de Manhattan (rempli à la demande, `distanceInfo`) : somme des poids des items CIRCLE à portée (lasers exceptés), sans
	 * ligne de vue exigée (`plainByDistance`) et avec (`sightByDistance`) ; majorant de dégâts (`boundByDistance`) =
	 * meilleur plan si TOUS les items à portée touchaient (ajouter un item ne diminue jamais le plan exact).
	 */
	readonly plainByDistance: number[]
	readonly sightByDistance: number[]
	readonly boundByDistance: number[]
	/** Réutilisés à chaque case X : indices (dans `shotCells`) des cases de tir rangées par distance, distances présentes. */
	readonly buckets: number[][]
	readonly distances: number[]
}

/** Meilleur plan d'une paire (S, X) : il ne dépend que de l'ensemble des items qui touchent depuis S. */
interface PairOutcome {
	readonly plan: ShotPlan
	readonly swap: number
	readonly variant: number
}

/** Au-delà, 2^i n'est plus exact en nombre à virgule flottante : pas de mémo par signature. */
const MAX_SIGNATURE_ITEMS = 52

/** Puces offensives retenues par configuration (les mieux classées en dégâts/PT, niveaux d'éclaboussure ensuite) : borne le masque de plans. */
const MAX_MASK_CHIPS = 30
const MASK_RADIX = 1073741824 // 2^30
/** Armes d'une configuration dans la clé des plans : `MAX_THREAT_WEAPONS` × (1 + 4 niveaux d'éclaboussure au plus) + « aucune ». */
const WEAPON_SLOTS = 32

/**
 * Candidat aux dégâts × `factor` (niveau d'éclaboussure) ; sa vulnérabilité et son poison aussi (moteur : `aoe` multiplie la valeur de
 * chaque effet).
 */
function scaled(candidate: ShotCandidate, factor: number): ShotCandidate {
	const steps = candidate.steps?.map((step) => ({ ...step, value: step.value * factor }))
	const { poison, poisonOnce, later, laterOnce, amounts } = candidate
	return {
		...candidate, damage: candidate.damage * factor, ratio: candidate.ratio * factor, ...(steps === undefined ? {} : { steps }),
		...(amounts === undefined ? {} : { amounts: amounts.map((amount) => amount * factor) }),
		...(poison === undefined ? {} : { poison: poison * factor }), ...(poisonOnce === undefined ? {} : { poisonOnce: poisonOnce * factor }),
		...(later === undefined ? {} : { later: later.map((tick) => tick * factor) }),
		...(laterOnce === undefined ? {} : { laterOnce: laterOnce.map((tick) => tick * factor) })
	}
}

/** Configuration complétée des niveaux d'éclaboussure de ses armes et puces de zone (après les directs, `MAX_MASK_CHIPS` puces en tout). */
function withSplash(variant: PreparedVariant, splash: readonly PreparedSplash[]): PreparedVariant {
	const levelsOf = new Map<number, readonly SplashLevel[]>(splash.map((entry) => [entry.item, entry.levels]))
	const weapons = [...variant.weapons]
	for (const weapon of variant.weapons) {
		for (const level of levelsOf.get(weapon.index) ?? []) {
			weapons.push({ candidate: scaled(weapon.candidate, level.factor), swapTp: weapon.swapTp, index: level.index })
		}
	}
	const chips = [...variant.chips]
	for (const chip of variant.chips) {
		for (const level of levelsOf.get(chip.index) ?? []) chips.push({ candidate: scaled(chip.candidate, level.factor), index: level.index })
	}
	return { ...variant, weapons, chips: chips.slice(0, MAX_MASK_CHIPS) }
}

/** Une configuration de boosts : PT payés, force, PT et PM gagnés. */
interface BoostConfig { cost: number; gain: number; tpGain: number; mpGain: number }

/** Configurations de force, de PT et de PM : aucun boost, puis combinaisons de puces de boost (≤ `MAX_THREAT_BOOSTS`), non dominées. */
function boostVariants(enemy: ThreatEnemy, tp: number, cuts: PrepareCuts): BoostConfig[] {
	const boosts: BoostConfig[] = []
	const candidates: BoostConfig[] = []
	for (const chip of enemy.boosts ?? []) {
		const cost = infoOf(chip).cost
		if (!Number.isInteger(cost) || cost <= 0) {
			continue
		}
		const gain = strengthBoostOf(chip, enemy.science ?? 0)
		const tpGain = tpBoostOf(chip, enemy.science ?? 0)
		// Moteur (`EffectBuffMP`, `EffectRawBuffMP`) : PM gagnés arrondis au plus proche, effet par effet.
		const mpGain = Math.round(mpBoostOf(chip, enemy.science ?? 0))
		if (gain > 0 || tpGain > 0 || mpGain > 0) {
			candidates.push({ cost, gain, tpGain, mpGain })
		}
	}
	// Les gains nets positifs retenus peuvent financer une puce auparavant inaccessible.
	// Repartir du début conserve la priorité de l'ordre fourni dès qu'une puce devient lançable.
	let maxTp = tp
	while (boosts.length < MAX_THREAT_BOOSTS) {
		const index = candidates.findIndex((boost) => boost.cost <= maxTp && boost.cost - boost.tpGain < maxTp)
		if (index < 0) break
		const boost = candidates.splice(index, 1)[0]!
		boosts.push(boost)
		maxTp += Math.max(0, boost.tpGain - boost.cost)
	}
	// Plafond atteint avec des puces encore lançables : elles sont ignorées (valeur = retenues + restantes).
	if (boosts.length >= MAX_THREAT_BOOSTS) {
		const left = candidates.filter((boost) => boost.cost <= maxTp && boost.cost - boost.tpGain < maxTp).length
		if (left > 0) cuts.boosts = Math.max(cuts.boosts, boosts.length + left)
	}
	const empty: BoostConfig = { cost: 0, gain: 0, tpGain: 0, mpGain: 0 }
	const all: BoostConfig[] = [empty]
	const states: Array<BoostConfig | null> = [empty]
	for (let mask = 1; mask < (1 << boosts.length); mask++) {
		let state: BoostConfig | null = null
		for (let i = 0; i < boosts.length; i++) {
			if ((mask & (1 << i)) !== 0) {
				const previous = states[mask ^ (1 << i)]
				const boost = boosts[i]!
				if (previous && boost.cost <= tp - previous.cost + previous.tpGain) {
					state = {
						cost: previous.cost + boost.cost, gain: previous.gain + boost.gain, tpGain: previous.tpGain + boost.tpGain,
						mpGain: previous.mpGain + boost.mpGain
					}
					break
				}
			}
		}
		states.push(state)
		if (state !== null && state.cost - state.tpGain < tp) {
			all.push(state)
		}
	}
	// Une configuration qui coûte plus de PT pour moins de force, de PT et de PM qu'une autre est inutile.
	return all.filter((variant, index) => !all.some((rival, other) =>
		other !== index && rival.gain >= variant.gain && rival.tpGain >= variant.tpGain && rival.mpGain >= variant.mpGain &&
		rival.cost <= variant.cost &&
		(rival.gain > variant.gain || rival.tpGain > variant.tpGain || rival.mpGain > variant.mpGain || rival.cost < variant.cost || other < index)))
}

/**
 * `summoned` : la cible de la carte est un bulbe (cibles des features, `threatCandidate`). `counts` : nombre de cibles de chaque item
 * multiplié (`targetCount`) ; absent : 1.
 */
function prepareVariant(
	enemy: ThreatEnemy, { cost, gain, tpGain, mpGain }: BoostConfig, tp: number, indexOf: (item: ShotItem) => number, cuts: PrepareCuts,
	summoned: boolean, counts: ReadonlyMap<ShotItem, number>
): PreparedVariant | null {
	const tpLeft = Math.floor(tp - cost + tpGain)
	const strength = enemy.strength + gain
	const magic = enemy.magic ?? 0
	const power = enemy.power ?? 0
	const life = enemy.life ?? 0
	const counted = counts.size > 0
	const candidateOf = (item: ShotItem, isChip: boolean): ShotCandidate | null =>
		threatCandidate(item, isChip, strength, summoned, magic, power, life, counted ? counts.get(item) ?? 1 : 1)
	const found: PreparedWeapon[] = []
	if (enemy.weapon !== null) {
		const candidate = candidateOf(enemy.weapon, false)
		if (candidate !== null && candidate.cost <= tpLeft) {
			found.push({ candidate, swapTp: 0, index: 0 })
		}
	}
	let dropped = 0
	for (const other of enemy.otherWeapons ?? []) {
		if (other === enemy.weapon || (enemy.weapon !== null && other.id === enemy.weapon.id)) {
			continue
		}
		const candidate = candidateOf(other, false)
		if (candidate !== null && candidate.cost + WEAPON_SWAP_TP <= tpLeft &&
			!found.some((entry) => entry.candidate.item.id === other.id)) {
			if (found.length >= MAX_THREAT_WEAPONS) {
				dropped++
				continue
			}
			found.push({ candidate, swapTp: WEAPON_SWAP_TP, index: 0 })
		}
	}
	if (dropped > 0) cuts.weapons = Math.max(cuts.weapons, found.length + dropped)
	const weapons = found.map((entry) => ({ ...entry, index: indexOf(entry.candidate.item) }))
	const chips: ShotCandidate[] = []
	for (const chip of enemy.chips) {
		const candidate = candidateOf(chip, true)
		if (candidate !== null && candidate.cost <= tpLeft) {
			chips.push(candidate)
		}
	}
	if (weapons.length === 0 && chips.length === 0) {
		return null
	}
	return {
		boostTp: cost,
		strengthGain: gain,
		tpGain,
		mpGain,
		killTp: 0,
		tpLeft,
		weapons,
		chips: sortByRatio(chips).slice(0, MAX_MASK_CHIPS).map((candidate) => ({ candidate, index: indexOf(candidate.item) }))
	}
}

/** Candidats écartés par `MAX_THREAT_WEAPONS` / `MAX_THREAT_BOOSTS` (nombre éligible observé, 0 : rien d'écarté), tous ennemis confondus. */
interface PrepareCuts { weapons: number; boosts: number }

/** Une ligne rouge par plafond effectivement atteint, une fois les ennemis préparés (jamais dans la boucle de variantes). */
function logPrepareCuts(origin: string, cuts: PrepareCuts): void {
	if (cuts.weapons > 0) logSearchCut(origin, `threat weapons bound (${cuts.weapons} > ${MAX_THREAT_WEAPONS})`, `${cutOperations()} repli=armes en trop ignorées`)
	if (cuts.boosts > 0) logSearchCut(origin, `threat boosts bound (${cuts.boosts} > ${MAX_THREAT_BOOSTS})`, `${cutOperations()} repli=puces en trop ignorées`)
}

/** Nombres de cibles d'une option (`targetCount`) : par item multiplié, leur clé, et les entités comptées (corps tués d'abord, `bodyOption`). */
interface TargetCounts {
	readonly counts: ReadonlyMap<ShotItem, number>
	readonly key: string
	readonly others: readonly CountedEntity[]
}

const NO_COUNTS: TargetCounts = { counts: new Map(), key: "", others: [] }

/** Tireur vu par `targetCount` : id, case de départ, PM (gains compris), invocation ou non, camp (`ThreatEnemy.side`). */
interface Caster { readonly id: number; readonly x: number; readonly y: number; readonly mp: number; readonly summoned: boolean; readonly side?: number }

/** Une entité comptée est-elle alliée du tireur : même camp lu (fiche 213 : en battle royale, d'un autre poireau, jamais), sinon deux camps. */
function alliedWith(caster: Caster, entity: CountedEntity): boolean {
	return caster.side !== undefined && entity.side !== undefined ? entity.side === caster.side : entity.enemy
}

/** Décalages de la zone d'effet, centre compris, par clé `(dx + 64) * 128 + dy + 64`, par type de zone (`areaOffsets`). */
const areaKeys = new Map<number, ReadonlySet<number>>()
const offsetKey = (dx: number, dy: number): number => (dx + 64) * 128 + dy + 64

function areaKeysOf(area: number, offsets: readonly AreaOffset[]): ReadonlySet<number> {
	let keys = areaKeys.get(area)
	if (keys === undefined) {
		keys = new Set([offsetKey(0, 0), ...offsets.map(([dx, dy]) => offsetKey(dx, dy))])
		areaKeys.set(area, keys)
	}
	return keys
}

/** Zones sans case autour de la case visée qui ne touchent qu'une entité : case seule (1), premier en ligne (13), absente. */
const SINGLE_TARGET_AREAS: ReadonlySet<number | undefined> = new Set([undefined, 1, 13])

/**
 * Nombre de cibles d'un lancer de `item` qui atteint l'entité de (x, y) (`MULTIPLIED_BY_TARGETS`, moteur `Attack.applyOnCell` : entités
 * vivantes de la zone que les cibles de la feature retiennent, elle comprise ; `EffectDamage` multiplie ses dégâts par ce nombre).
 * Majorant, la plus grande valeur sur les cases visées T dont la zone contient (x, y) et que le tireur peut viser d'une case de sa zone
 * (distance de T à son départ ≤ PM + portée max) : 1, plus les entités de `others` (hors `skip` et le tireur) dans la zone de T que ses
 * cibles retiennent (alliées du tireur, `alliedWith` : `TARGET_ALLIES` ; les autres : `TARGET_ENEMIES` ; invocation ou non), plus le tireur si ses
 * cibles le comptent (alliés et lanceur) et qu'une case de sa zone peut être dans celle de T (distance ≤ PM + rayon de la zone). Laser : les
 * entités de la ligne ou de la colonne de (x, y) à moins de (portée max − portée min), le tireur si la portée min est 0. Zones « ennemis »
 * et « alliés » (14, 15) ou inconnues : toutes les entités retenues. Case seule, premier en ligne : 1. Majorant aussi parce que les autres
 * entités sont lues à leur case actuelle et qu'un effet non remplaçable déjà posé (que le moteur saute) n'est pas lu. Plusieurs features
 * multipliées : la plus grande. `targets` illisible : toute entité compte. 1 sans feature multipliée qui atteint l'entité.
 */
export function targetCount(
	item: ShotItem, summoned: boolean, x: number, y: number, caster: Caster, others: readonly CountedEntity[], skip: number
): number {
	const masks = multipliedTargets(item, summoned)
	if (masks.length === 0) return 1
	const info = infoOf(item)
	const offsets = areaOffsets(info.area)
	const laser = isLaser(info)
	if (!laser && offsets.length === 0 && SINGLE_TARGET_AREAS.has(info.area)) return 1
	const keys = offsets.length > 0 ? areaKeysOf(info.area!, offsets) : null
	const radius = offsets.length > 0 ? Math.abs(offsets[offsets.length - 1]![0]) + Math.abs(offsets[offsets.length - 1]![1]) : 0
	const maxRange = Number.isFinite(info.maxRange) ? info.maxRange : 0
	const span = maxRange - Math.max(0, info.minRange)
	let best = 1
	for (const mask of masks) {
		const keeps = (enemy: boolean, kind: boolean): boolean => countsEntity(mask, enemy, kind)
		const self = keeps(true, caster.summoned) && (mask < 0 || (mask & TARGET_CASTER) !== 0)
		const kept = others.filter((entity) => entity.id !== skip && entity.id !== caster.id && keeps(alliedWith(caster, entity), entity.summoned))
		let count = 0
		if (laser) {
			let row = 0
			let column = 0
			for (const entity of kept) {
				if (entity.y === y && Math.abs(entity.x - x) <= span) row++
				if (entity.x === x && Math.abs(entity.y - y) <= span) column++
			}
			count = Math.max(row, column) + (self && info.minRange <= 0 ? 1 : 0)
		} else if (keys === null) {
			count = kept.length + (self ? 1 : 0)
		} else {
			for (const [ox, oy] of [[0, 0] as AreaOffset, ...offsets]) {
				const tx = x - ox
				const ty = y - oy
				const away = Math.abs(tx - caster.x) + Math.abs(ty - caster.y)
				if (away > caster.mp + maxRange) continue
				let inside = self && away <= caster.mp + radius ? 1 : 0
				for (const entity of kept) if (keys.has(offsetKey(entity.x - tx, entity.y - ty))) inside++
				count = Math.max(count, inside)
			}
		}
		best = Math.max(best, 1 + count)
	}
	return best
}

/** Cases de tir d'une zone et leurs coordonnées (`PreparedEnemy.shotCells`, `sx`, `sy`), dans l'ordre de ses entrées ; `keep` : filtre. */
function shotsOf(
	zone: ReachableCells, keep: ((entry: ReachableCell) => boolean) | null = null
): { shotCells: Cell[]; sx: number[]; sy: number[] } {
	const shotCells: Cell[] = []
	const sx: number[] = []
	const sy: number[] = []
	for (const entry of zone.entries()) {
		if (keep !== null && !keep(entry)) continue
		shotCells.push(entry.cell)
		sx.push(entry.x)
		sy.push(entry.y)
	}
	return { shotCells, sx, sy }
}

/**
 * Options d'un ennemi (`PreparedEnemy`), une par gain de PM de ses configurations, par gain croissant : sans puce de PM, ses cases de tir
 * sont `enemy.reachable` ; avec un gain g, sa zone à PM + g, parcourue depuis sa case en ignorant l'entité de la carte (`ownerId`) et ses
 * corps partis, comme `reachable`. Ses corps partis (`enemy.departed`, fiche 212) sont retirés de chaque option (`removed`, vue redemandée
 * sans eux). Puis, pour chacune et chaque corps de `bodies` (hors corps partis) qu'il peut tuer avant de tirer, l'option « corps tué
 * d'abord » (`bodyOption`, lignes de vue demandées à `provider`). Items, éclaboussure et portées sont communs. Vide : aucun item offensif utilisable.
 * `withSplashLevels` faux (zone visée) : tir direct seulement, sans éclaboussure ni portées élargies. `summoned` : la cible est un bulbe.
 */
function prepareOptions(
	enemy: ThreatEnemy, cuts: PrepareCuts, summoned: boolean, ownerId: number, withSplashLevels = true, bodies: readonly ThreatBody[] = [],
	provider: ShotCellsProvider | null = null, targets: TargetCounts = NO_COUNTS
): PreparedEnemy[] {
	const tp = Number.isFinite(enemy.tp) && enemy.tp > 0 ? Math.floor(enemy.tp) : 0
	const items: ShotItem[] = []
	const indexOf = (item: ShotItem): number => {
		const known = items.indexOf(item)
		if (known >= 0) {
			return known
		}
		items.push(item)
		return items.length - 1
	}
	const variants: PreparedVariant[] = []
	for (const config of boostVariants(enemy, tp, cuts)) {
		const variant = prepareVariant(enemy, config, tp, indexOf, cuts, summoned, targets.counts)
		if (variant !== null) {
			variants.push(variant)
		}
	}
	if (variants.length === 0) {
		return []
	}
	// Niveaux d'éclaboussure des items de zone, numérotés après les items directs.
	const splash: PreparedSplash[] = []
	let slots = items.length
	let minRange = Number.POSITIVE_INFINITY
	let maxRange = Number.NEGATIVE_INFINITY
	const infos = items.map(infoOf)
	infos.forEach((info, i) => {
		const levels: Array<{ distance: number; factor: number; offsets: AreaOffset[]; index: number }> = []
		for (const offset of withSplashLevels ? areaOffsets(info.area) : []) {
			const distance = Math.abs(offset[0]) + Math.abs(offset[1])
			const factor = areaFactor(distance)
			if (factor <= 0) continue
			let level = levels[levels.length - 1]
			if (level === undefined || level.distance !== distance) levels.push(level = { distance, factor, offsets: [], index: slots++ })
			level.offsets.push(offset)
		}
		const reach = levels[levels.length - 1]?.distance ?? 0
		if (levels.length > 0) splash.push({ item: i, levels })
		minRange = Math.min(minRange, info.minRange - reach)
		maxRange = Math.max(maxRange, info.maxRange + reach)
	})
	const weights: number[] = []
	for (let i = 0, weight = 1; i < slots; i++, weight *= 2) {
		weights.push(weight)
	}
	const shaped: number[] = []
	const lasers: number[] = []
	infos.forEach((info, i) => {
		if (isLaser(info)) lasers.push(i)
		else if (info.launchType !== LAUNCH_TYPE.CIRCLE) shaped.push(i)
	})
	const start = enemy.reachable.startCell
	const departed = enemy.departed ?? NO_BODIES
	const gone = departed.map((body) => body.id)
	const shooter: Shooter = departed.length === 0 ? { id: enemy.id, x: start.x, y: start.y }
		: { id: enemy.id, x: start.x, y: start.y, removed: departed, key: `${enemy.id}:${gone.join(",")}` }
	const gains = [...new Set(variants.map((variant) => variant.mpGain))].sort((a, b) => a - b)
	let base: PreparedEnemy | null = null
	const options = gains.map((mpGain) => {
		const zone = mpGain === 0 ? enemy.reachable
			: computeReachableCells({ id: enemy.id, cell: start }, enemy.reachable.mp + mpGain, enemy.reachable.turn,
				gone.length === 0 ? { ignoreEntityId: ownerId } : { ignoreEntityId: ownerId, ignoreEntityIds: gone })
		const own = variants.filter((variant) => variant.mpGain === mpGain)
		const prepared = splash.length === 0 ? own : own.map((variant) => withSplash(variant, splash))
		// Option de PM dont chaque configuration est couverte par une de l'option de base (`covers`) : depuis une case de la zone de base,
		// elle ne fait jamais plus ; seules ses cases en plus sont parcourues (même part, moins de paires).
		const known = base
		const ring = known !== null && prepared.every((variant) => known.variants.some((rival) => covers(rival, variant)))
		const option: PreparedEnemy = {
			enemy, shooter, mpGain, countKey: targets.key, zone, killed: null, removed: departed, moved: false, top: 0, variants: prepared, items, infos,
			splash, minRange, maxRange, ...shotsOf(zone, ring ? (entry) => known.zone.costAt(entry.x, entry.y) === null : null),
			plans: new Map(), hits: new Array<boolean>(slots).fill(false), weights, outcomes: new Map(), fewer: new Map(),
			shaped, lasers, plainByDistance: [], sightByDistance: [], boundByDistance: [], buckets: [], distances: []
		}
		option.top = topOf(option)
		if (mpGain === 0) base = option
		return option
	})
	if (bodies.length === 0 || provider === null) return options
	const killing: PreparedEnemy[] = []
	for (const option of options) {
		for (const body of bodies) {
			if (gone.includes(body.id)) continue
			const found = bodyOption(option, body, provider, ownerId, targets.others)
			if (found !== null) killing.push(found)
		}
	}
	return killing.length === 0 ? options : [...options, ...killing]
}

/**
 * Option « tuer d'abord le corps `body` » d'une option de l'ennemi (fiche 210) : le corps bouche peut-être un chemin ou une ligne de vue
 * vers ma case. L'ennemi le tue avec UN de ses items de la configuration (arme ou puce) : dégâts par lancer sur le corps (`threatCandidate`
 * à la force de la configuration, cibles de la sorte du corps, ses boucliers retirés de chaque coup comme le moteur `EffectDamage`) ×
 * lancers ≥ PV du corps, lancers ≤ `uses`, l'item touchant le corps depuis une case de tir de l'option, corps en place (`canHit`). Ces
 * lancers et le changement d'arme sont payés en PT avant de tirer sur moi, l'item garde ses lancers restants, une arme autre que l'équipée
 * devient l'arme en main (l'ancienne coûte alors un changement). Cases de tir : sa zone sans le corps (refaite si le corps la borde),
 * ligne de vue redemandée sans lui (`Shooter.removed`). Majorant : le déplacement pour viser le corps n'est pas retiré de ses PM. Non
 * modélisés : un corps tué par deux items, ou par l'éclaboussure d'un item de zone ; le coup qui tue le corps et me touche aussi (laser).
 * Null : corps hors d'atteinte (distance au départ de l'ennemi > PM + portée), aucun item ne le tue, ou plus aucun tir sur moi.
 * Item multiplié par le nombre de cibles : celui de la case du corps (`targetCount`, entités de `others` à leur case actuelle, moi compris).
 */
function bodyOption(
	option: PreparedEnemy, body: ThreatBody, provider: ShotCellsProvider, ownerId: number, others: readonly CountedEntity[]
): PreparedEnemy | null {
	const { enemy, zone, items } = option
	const start = zone.startCell
	const { x: ox, y: oy } = option.shooter
	if (Math.abs(ox - body.x) + Math.abs(oy - body.y) > zone.mp + option.maxRange) return null
	const magic = enemy.magic ?? 0
	const power = enemy.power ?? 0
	const life = enemy.life ?? 0
	// Nombre de cibles de chaque item sur la case du corps (1 sans feature multipliée), par position dans `items` ; null : aucune entité lue.
	const caster: Caster | null = others.length === 0 ? null : { id: enemy.id, x: ox, y: oy, mp: zone.mp, summoned: enemy.summoned === true, side: enemy.side }
	const counts = caster === null ? null
		: items.map((item) => multipliesTargets(item) ? targetCount(item, body.summoned, body.x, body.y, caster, others, body.id) : 1)
	const relative = Math.min(100, Number.isFinite(body.relativeShield) ? body.relativeShield : 0)
	const absolute = Number.isFinite(body.absoluteShield) ? body.absoluteShield : 0
	// Toutes les cases de sa zone : celles d'une option de PM réduite à ses cases en plus (`prepareOptions`) comprises.
	const all = option.shotCells.length === zone.size ? option : shotsOf(zone)
	const cells = all.shotCells
	const geometric = provider instanceof GeometricShotCells ? provider : null
	// L'item touche-t-il le corps depuis une case de sa zone, le corps en place ? Une fois par item.
	const reaches = new Map<ShotItem, boolean>()
	const canReach = (item: ShotItem): boolean => {
		let found = reaches.get(item)
		if (found === undefined) {
			found = cells.some((cell, k) => geometric !== null
				? geometric.canHitAt(cell, all.sx[k]!, all.sy[k]!, body.cell, body.x, body.y, item, option.shooter)
				: provider.canHit(cell, body.cell, item, option.shooter))
			reaches.set(item, found)
		}
		return found
	}
	const variants: PreparedVariant[] = []
	for (const variant of option.variants) {
		const strength = enemy.strength + variant.strengthGain
		// Lancers qui tuent le corps avec des PT de reste (0 : aucun dans ses `uses` et ses PT) ; la géométrie n'est lue qu'ensuite.
		const castsToKill = (item: ShotItem, index: number, isChip: boolean, uses: number, swap: number): number => {
			let perCast = 0
			for (const amount of threatCandidate(item, isChip, strength, body.summoned, magic, power, life, counts?.[index] ?? 1)?.amounts ?? []) {
				perCast += Math.max(0, amount * (1 - relative / 100) - absolute)
			}
			if (!(perCast > 0)) return 0
			const casts = Math.ceil(body.life / perCast)
			return casts <= uses && casts * infoOf(item).cost + swap < variant.tpLeft && canReach(item) ? casts : 0
		}
		for (const weapon of variant.weapons) {
			if (weapon.index >= items.length) continue // niveau d'éclaboussure : la même arme
			const item = weapon.candidate.item
			const casts = castsToKill(item, weapon.index, false, weapon.candidate.uses, weapon.swapTp)
			const killed = casts > 0 ? killVariant(variant, item, casts, weapon.swapTp, true) : null
			if (killed !== null) variants.push(killed)
		}
		for (const chip of variant.chips) {
			if (chip.index >= items.length) continue
			const item = chip.candidate.item
			const casts = castsToKill(item, chip.index, true, chip.candidate.uses, 0)
			const killed = casts > 0 ? killVariant(variant, item, casts, 0, false) : null
			if (killed !== null) variants.push(killed)
		}
	}
	if (variants.length === 0) return null
	const removed = [...option.removed, body]
	const ignored = removed.map((entry) => entry.id)
	// Le corps borde la zone (une voisine atteinte avec des PM de reste) : sans lui, la zone change.
	const borders = MOVE_NEIGHBOR_OFFSETS.some(([dx, dy]) => {
		const cost = zone.costAt(body.x + dx, body.y + dy)
		return cost !== null && cost < zone.mp
	})
	const freed = borders
		? computeReachableCells({ id: enemy.id, cell: start }, zone.mp, zone.turn, { ignoreEntityId: ownerId, ignoreEntityIds: ignored })
		: zone
	const killing: PreparedEnemy = {
		...option, killed: body, removed, zone: freed, moved: borders,
		...(freed === zone ? { shotCells: cells, sx: all.sx, sy: all.sy } : shotsOf(freed)),
		shooter: { id: enemy.id, x: ox, y: oy, removed, key: `${enemy.id}:${ignored.join(",")}` }, variants, top: 0,
		plans: new Map(), hits: new Array<boolean>(option.hits.length).fill(false), outcomes: new Map(), fewer: new Map(),
		plainByDistance: [], sightByDistance: [], boundByDistance: [], buckets: [], distances: []
	}
	killing.top = topOf(killing)
	return killing
}

/**
 * Un corps de `near` peut-il changer la vue de l'option sur `target` ? Il faut une case de tir S à portée (`maxRange`, éclaboussure
 * comprise) dont la boîte avec `target`, élargie du rayon de la plus grande zone d'effet (case visée T autour de `target`), contient le
 * corps, hors de S et de `target`. Faux : la relecture de la vue ne changerait rien sur cette case. (tx, ty) : coordonnées de `target`.
 */
function sightMatters(option: PreparedEnemy, near: readonly BodyRef[], tx: number, ty: number): boolean {
	// Case hors d'atteinte de toute case de tir : `bestThreat` la rejette aussitôt, rien à parcourir ici.
	if (Math.abs(option.shooter.x - tx) + Math.abs(option.shooter.y - ty) - option.zone.mp > option.maxRange) return false
	let reach = 0
	for (const entry of option.splash) reach = Math.max(reach, entry.levels[entry.levels.length - 1]?.distance ?? 0)
	const { sx, sy } = option
	for (let k = 0; k < sx.length; k++) {
		const fx = sx[k]!
		const fy = sy[k]!
		if (Math.abs(fx - tx) + Math.abs(fy - ty) > option.maxRange) continue
		for (const body of near) {
			if ((body.x === fx && body.y === fy) || (body.x === tx && body.y === ty)) continue
			if (body.x >= Math.min(fx, tx) - reach && body.x <= Math.max(fx, tx) + reach &&
				body.y >= Math.min(fy, ty) - reach && body.y <= Math.max(fy, ty) + reach) return true
		}
	}
	return false
}

/**
 * Configuration après la mise à mort d'un corps par `casts` lancers de `item` (`bodyOption`) : ces PT et le changement d'arme `swap`
 * retirés de `tpLeft`, l'item garde ses lancers restants ; arme (`weapon`) : elle est en main, l'ancienne coûte un changement. Null :
 * plus de PT ou plus aucun item pour tirer sur moi.
 */
function killVariant(variant: PreparedVariant, item: ShotItem, casts: number, swap: number, weapon: boolean): PreparedVariant | null {
	const killTp = casts * infoOf(item).cost + swap
	const tpLeft = variant.tpLeft - killTp
	if (tpLeft <= 0) return null
	const weapons: PreparedWeapon[] = []
	for (const entry of variant.weapons) {
		let candidate = entry.candidate
		let swapTp = entry.swapTp
		if (candidate.item === item) {
			if (candidate.uses - casts <= 0) continue
			candidate = { ...candidate, uses: candidate.uses - casts }
			swapTp = 0
		} else if (weapon && swapTp === 0) swapTp = WEAPON_SWAP_TP
		if (candidate.cost + swapTp <= tpLeft) weapons.push({ candidate, swapTp, index: entry.index })
	}
	const chips: PreparedChip[] = []
	for (const entry of variant.chips) {
		let candidate = entry.candidate
		if (candidate.item === item) {
			if (candidate.uses - casts <= 0) continue
			candidate = { ...candidate, uses: candidate.uses - casts }
		}
		if (candidate.cost <= tpLeft) chips.push({ candidate, index: entry.index })
	}
	return weapons.length === 0 && chips.length === 0 ? null : { ...variant, killTp, tpLeft, weapons, chips }
}

const NO_BODIES: readonly BodyRef[] = []

/**
 * La configuration `rival` fait-elle au moins autant que `variant` depuis toute case de tir, pour tout ensemble d'items qui touchent ?
 * Force gagnée et PT restants au moins égaux, chaque arme et puce de `variant` (même rang d'item ou de niveau d'éclaboussure) présente chez
 * `rival` avec des dégâts, des lancers au moins égaux et un changement d'arme au plus égal, aucune puce écartée chez elle (`MAX_MASK_CHIPS`).
 */
function covers(rival: PreparedVariant, variant: PreparedVariant): boolean {
	if (rival.strengthGain < variant.strengthGain || rival.tpLeft < variant.tpLeft || rival.chips.length >= MAX_MASK_CHIPS) return false
	return variant.weapons.every((weapon) => rival.weapons.some((other) => other.index === weapon.index && other.swapTp <= weapon.swapTp &&
		other.candidate.damage >= weapon.candidate.damage && other.candidate.uses >= weapon.candidate.uses)) &&
		variant.chips.every((chip) => rival.chips.some((other) => other.index === chip.index &&
			other.candidate.damage >= chip.candidate.damage && other.candidate.uses >= chip.candidate.uses))
}

/** Dégâts du meilleur plan de l'option si tous ses items directs touchaient (un niveau d'éclaboussure ne bat jamais le tir direct). */
function topOf(prepared: PreparedEnemy): number {
	const { hits, items } = prepared
	for (let i = 0; i < hits.length; i++) hits[i] = i < items.length
	return pairOutcome(prepared)?.plan.damage ?? 0
}

/**
 * Plan de l'ennemi pour une configuration, une arme (`slot` 0 = aucune) et un masque de puces qui touchent ; `less` PT de moins que ceux de
 * la configuration (soin payé avant de tirer, `withFewerTp`) : plan non gardé (`fewerTpPlan` garde le meilleur de la paire).
 */
function planFor(
	prepared: PreparedEnemy, variantIndex: number, weaponIndex: number, mask: number, less = 0
): ShotPlan {
	const variant = prepared.variants[variantIndex]!
	const key = (variantIndex * WEAPON_SLOTS + weaponIndex + 1) * MASK_RADIX + mask
	const cached = less === 0 ? prepared.plans.get(key) : undefined
	if (cached !== undefined) {
		return cached
	}
	const usable: ShotCandidate[] = []
	for (let i = 0; i < variant.chips.length; i++) {
		if ((mask & (1 << i)) !== 0) {
			usable.push(variant.chips[i]!.candidate)
		}
	}
	const weapon = weaponIndex < 0 ? null : variant.weapons[weaponIndex]!
	const plan = weapon === null
		? planShots(variant.tpLeft - less, null, usable)
		: planShots(variant.tpLeft - less - weapon.swapTp, weapon.candidate, usable)
	if (less === 0) prepared.plans.set(key, plan)
	return plan
}

/**
 * Meilleur plan d'une paire (S, X) d'après `prepared.hits` (items qui touchent depuis S) : le premier maximum
 * strictement positif dans l'ordre configurations, armes, puces seules (toujours essayées) ; null si aucun plan
 * ne fait de dégâts. `less` : PT retirés à chaque configuration (`withFewerTp`).
 */
function pairOutcome(prepared: PreparedEnemy, less = 0): PairOutcome | null {
	const { variants, hits } = prepared
	let best: ShotPlan = EMPTY_PLAN
	let bestSwap = 0
	let bestVariant = 0
	let found = false
	for (let v = 0; v < variants.length; v++) {
		const variant = variants[v]!
		let mask = 0
		for (let c = 0; c < variant.chips.length; c++) {
			if (hits[variant.chips[c]!.index]) {
				mask |= 1 << c
			}
		}
		for (let w = 0; w < variant.weapons.length; w++) {
			if (!hits[variant.weapons[w]!.index]) {
				continue
			}
			const plan = planFor(prepared, v, w, mask, less)
			if (plan.damage > best.damage) {
				best = plan
				bestSwap = variant.weapons[w]!.swapTp
				bestVariant = v
				found = true
			}
		}
		// Puces seules, même si une arme touche : un plan qui ne tire pas à l'arme ne paie pas son changement
		// (`WEAPON_SWAP_TP`, déduit du budget de `planShots` dès que l'arme est proposée).
		if (mask !== 0) {
			const plan = planFor(prepared, v, -1, mask, less)
			if (plan.damage > best.damage) {
				best = plan
				bestSwap = 0
				bestVariant = v
				found = true
			}
		}
	}
	return found ? { plan: best, swap: bestSwap, variant: bestVariant } : null
}

/** Remplit `prepared.hits` d'après une signature (somme des 2^i) : exact tant que les items ne dépassent pas `MAX_SIGNATURE_ITEMS`. */
function hitsFromSignature(prepared: PreparedEnemy, signature: number): void {
	const { hits, weights } = prepared
	for (let i = 0; i < hits.length; i++) {
		hits[i] = Math.floor(signature / weights[i]!) % 2 === 1
	}
}

/**
 * Données par distance de Manhattan, calculées une fois par ennemi : signature des items CIRCLE à portée (sans et avec
 * ligne de vue ; jamais un laser, qui ne touche que les cases alignées, quel que soit son motif) et majorant de dégâts de la distance
 * (tous les items à portée touchent, lasers compris). Écrase `prepared.hits` : à
 * n'appeler qu'entre deux paires, jamais entre le remplissage de `hits` et `pairOutcome`.
 */
function distanceInfo(prepared: PreparedEnemy, distance: number): number {
	return distanceOutcome(prepared, distance)?.plan.damage ?? 0
}

/** `distanceInfo` avec son plan majorant ; `prepared.hits` reste celui de la distance (items à portée, meilleur niveau d'éclaboussure). */
function distanceOutcome(prepared: PreparedEnemy, distance: number): PairOutcome | null {
	const { infos, hits, weights } = prepared
	let plain = 0
	let sight = 0
	for (let i = 0; i < infos.length; i++) {
		const info = infos[i]!
		const inRange = distance >= info.minRange && distance <= info.maxRange
		hits[i] = inRange
		if (inRange && info.launchType === LAUNCH_TYPE.CIRCLE && !isLaser(info)) {
			if (info.needsLos) sight += weights[i]!
			else plain += weights[i]!
		}
	}
	// Item de zone hors de portée directe : son meilleur niveau d'éclaboussure possible à cette distance.
	for (const entry of prepared.splash) {
		for (const level of entry.levels) hits[level.index] = false
		const level = hits[entry.item] ? null : reachableLevel(entry, infos[entry.item]!, distance)
		if (level !== null) hits[level.index] = true
	}
	prepared.plainByDistance[distance] = plain
	prepared.sightByDistance[distance] = sight
	const outcome = pairOutcome(prepared)
	prepared.boundByDistance[distance] = outcome?.plan.damage ?? 0
	return outcome
}

/**
 * Part majorante de l'option contre une case à `distance` de sa case de tir (`distanceOutcome` : tous ses items à portée touchent, sans
 * ligne de vue ni motif exigés) : dégâts, poison à venir et coups du plan, items qui touchent (`hit`, relu par `withFewerTp`) ; null : aucun
 * dégât. À n'appeler qu'une fois la carte bâtie (`hits` réécrits).
 */
function reachPart(prepared: PreparedEnemy, distance: number): EnemyPart | null {
	const outcome = distanceOutcome(prepared, distance)
	if (outcome === null || !(outcome.plan.damage > 0)) return null
	const { hits, weights, enemy } = prepared
	let signature = 0
	const memoizable = weights.length <= MAX_SIGNATURE_ITEMS
	if (memoizable) for (let i = 0; i < hits.length; i++) if (hits[i]) signature += weights[i]!
	const plan = outcome.plan
	return {
		enemyId: enemy.id, name: enemy.name, damage: plan.damage, ...(prepared.mpGain === 0 ? {} : { mpGain: prepared.mpGain }),
		...(plan.later === undefined ? {} : { later: plan.later }), hit: memoizable ? signature : hits.slice(),
		...(plan.hits === undefined ? {} : { hits: plan.hits })
	}
}

/**
 * Capacité d'un ennemi (fiche 114) contre une case à `distance` de la case d'où il part : sa meilleure part (`reachPart`, la première à
 * égalité) sur ses options sans corps tué (`bodyOption` : mêmes items, moins de PT et de lancers, jamais plus) et sur les distances de tir
 * r de max(1, distance − PM de l'option) à distance + PM (inégalité triangulaire : une case de tir est à ses PM de son départ, jamais sur
 * la case visée), dans la portée de l'option. Mémoïsée par option et distance de tir, puis par distance.
 */
function reachOfOptions(options: readonly PreparedEnemy[]): EnemyReach {
	const parts = options.map(() => new Map<number, EnemyPart | null>())
	const byDistance = new Map<number, EnemyPart | null>()
	return (distance) => {
		let best = byDistance.get(distance)
		if (best === undefined) {
			let found: EnemyPart | null = null
			options.forEach((option, i) => {
				const memo = parts[i]!
				const mp = option.zone.mp
				const last = Math.min(distance + mp, option.maxRange)
				for (let r = Math.max(1, distance - mp, option.minRange); r <= last; r++) {
					let part = memo.get(r)
					if (part === undefined) memo.set(r, part = reachPart(option, r))
					if (part !== null && part.damage > (found?.damage ?? 0)) found = part
				}
			})
			byDistance.set(distance, best = found)
		}
		return best
	}
}

/**
 * Premier niveau d'éclaboussure possible pour une case de tir S à `distance` de ma case X : une case visée T à k de X est à
 * d(S, T) ∈ [d − k, d + k] (inégalité triangulaire), qui doit couper la portée de l'item. Null : aucun niveau possible.
 */
function reachableLevel(entry: PreparedSplash, info: ItemInfo, distance: number): SplashLevel | null {
	const gap = distance < info.minRange ? info.minRange - distance : distance > info.maxRange ? distance - info.maxRange : 0
	for (const level of entry.levels) {
		if (level.distance >= gap) return level
	}
	return null
}

/**
 * Meilleur plan des items `hit` (part de la carte, `EnemyThreat.hit`) avec `less` PT de moins (`withFewerTp`) : `pairOutcome` à PT réduits,
 * mémoïsé par (PT retirés, signature) ; un tableau (signature inexacte) est relu à chaque appel. À n'appeler qu'une fois la carte bâtie
 * (`hits` réécrits).
 */
function fewerTpPlan(prepared: PreparedEnemy, hit: number | readonly boolean[], less: number): ShotPlan {
	if (typeof hit !== "number") {
		for (let i = 0; i < prepared.hits.length; i++) prepared.hits[i] = hit[i] === true
		return pairOutcome(prepared, less)?.plan ?? EMPTY_PLAN
	}
	let memo = prepared.fewer.get(less)
	if (memo === undefined) prepared.fewer.set(less, memo = new Map())
	let outcome = memo.get(hit)
	if (outcome === undefined) {
		hitsFromSignature(prepared, hit)
		memo.set(hit, outcome = pairOutcome(prepared, less))
	}
	return outcome?.plan ?? EMPTY_PLAN
}

/** Meilleur plan d'une signature, mémoïsé (`hits` réécrits d'après elle) ; seulement si la signature est exacte (`MAX_SIGNATURE_ITEMS`). */
function outcomeOf(prepared: PreparedEnemy, signature: number): PairOutcome | null {
	if (signature === 0) return null
	let outcome = prepared.outcomes.get(signature)
	if (outcome === undefined) {
		hitsFromSignature(prepared, signature)
		outcome = pairOutcome(prepared)
		prepared.outcomes.set(signature, outcome)
	}
	return outcome
}

/** Case de la grille, mémoïsée pour la carte (`Field.cellFromXY` : null hors carte). */
function cellAt(cells: Map<number, Cell | null>, x: number, y: number): Cell | null {
	const key = x * 4096 + y
	let cell = cells.get(key)
	if (cell === undefined) cells.set(key, cell = Field.cellFromXY(x, y))
	return cell
}

/**
 * Éclaboussure de la paire (S, X) : poids des niveaux qui touchent X, à ajouter à la signature directe `direct`. Pour chaque item
 * de zone qui ne touche pas X en direct, le premier niveau (distance croissante de T à X, facteur décroissant) où une case visée
 * T = X + décalage convient : sur la carte, non obstacle, et `provider.canHit(S, T)` (portée, motif, ligne de vue S → T si l'item
 * l'exige). Avant toute géométrie (signature exacte seulement) : la paire est d'abord majorée en mettant chaque item de zone à son
 * meilleur niveau possible (`reachableLevel`) ; −1 si ce majorant ne bat pas le meilleur plan connu (`floor`, et `tieWins` : à
 * dégâts égaux la paire gagne-t-elle ?), 0 sans aucune case visée examinée si le tir direct atteint déjà ce majorant (à dégâts
 * égaux, le plan direct est gardé). Sans signature exacte, `hits` des niveaux est réécrit. (fx, fy), (tx, ty) : coordonnées de S et X ;
 * `geometric` : le fournisseur s'il est géométrique (`canHitAt`, coordonnées de T calculées), null sinon (`provider.canHit`).
 */
function splashSignature(
	prepared: PreparedEnemy, direct: number, distance: number, from: Cell, fx: number, fy: number, tx: number, ty: number,
	provider: ShotCellsProvider, geometric: GeometricShotCells | null, cells: Map<number, Cell | null>, memoizable: boolean, floor: number,
	tieWins: boolean
): number {
	const { items, infos, splash, weights, hits } = prepared
	const touches = (i: number): boolean => memoizable ? Math.floor(direct / weights[i]!) % 2 === 1 : hits[i]!
	if (memoizable) {
		let optimistic = direct
		for (const entry of splash) {
			const level = touches(entry.item) ? null : reachableLevel(entry, infos[entry.item]!, distance)
			if (level !== null) optimistic += weights[level.index]!
		}
		if (optimistic === direct) return 0
		const top = outcomeOf(prepared, optimistic)
		if (top === null || top.plan.damage < floor || (top.plan.damage === floor && !tieWins)) return -1
		if ((outcomeOf(prepared, direct)?.plan.damage ?? 0) >= top.plan.damage) return 0
	}
	let extra = 0
	for (const entry of splash) {
		for (const level of entry.levels) hits[level.index] = false
		if (touches(entry.item)) continue
		const item = items[entry.item]!
		const first = reachableLevel(entry, infos[entry.item]!, distance)
		if (first === null) continue
		search:
		for (const level of entry.levels) {
			if (level.distance < first.distance) continue
			for (const [dx, dy] of level.offsets) {
				const cx = tx + dx
				const cy = ty + dy
				const center = cellAt(cells, cx, cy)
				if (center !== null && !center.obstacle && (geometric !== null
					? geometric.canHitAt(from, fx, fy, center, cx, cy, item, prepared.shooter) : provider.canHit(from, center, item, prepared.shooter))) {
					extra += weights[level.index]!
					hits[level.index] = true
					break search
				}
			}
		}
	}
	return extra
}

/**
 * Meilleur plan de l'ennemi contre la case `target` : MAX sur ses cases de tir S (pas de somme entre cases),
 * sur ses configurations de force (boosts payés en PT) et sur ses armes (une seule par plan ; hors équipée,
 * elle coûte `WEAPON_SWAP_TP` PT). Hypothèse « se déplace puis tire tout » : un plan = une case S, pas de
 * tir-déplacement-tir. L'ennemi ne peut pas se tenir sur la case X (je l'occupe si j'y vais). Consomme
 * `budget.pairs` (une unité par paire réellement examinée) ; retourne "aborted" si le garde-fou est atteint
 * (calcul de la case abandonné).
 *
 * Économies sans changer le résultat : une case X hors de portée de toute case de tir est écartée sans
 * parcours (distance au départ de l'ennemi − PM > portée maximale) ; les cases de tir hors de toutes les portées
 * ne sont pas examinées ; le meilleur plan d'une paire ne dépend que de l'ensemble des items qui touchent
 * (signature) : calculé une fois par signature et par carte, une paire dont aucun item ne touche est écartée.
 * Avec `GeometricShotCells`, sans ligne de vue la signature ne dépend que de la distance (table par distance) et
 * des items à motif de lancer ≠ CIRCLE et des lasers (testés par paire) ; la ligne de vue n'est demandée que si un item `needsLos`
 * autre qu'un laser figure dans la signature (une fois par paire, comme avant).
 *
 * Arrêt anticipé : à chaque distance d, le plan de tous les items à portée est un majorant des dégâts de toute paire
 * à cette distance. Les cases de tir sont parcourues par distance de majorant décroissant (ordre de `shotCells` à
 * l'intérieur d'une distance) et le parcours s'arrête quand le majorant restant est strictement inférieur au meilleur
 * plan, ou, à majorant égal, une fois dépassé l'indice de la case retenue (une case d'indice plus grand ne peut que
 * l'égaler). Le gagnant est donc exactement l'ancien : le premier maximum dans l'ordre de `shotCells` (à dégâts égaux,
 * l'indice d'origine le plus petit).
 *
 * Zone d'effet (`splashSignature`) : un item de zone qui ne touche pas X en direct menace X depuis S s'il peut être lancé sur une
 * case visée T dont la zone contient X (T non obstacle, portée et motif depuis S, ligne de vue S → T, pas S → X), aux dégâts ×
 * `areaFactor(d(T, X))` (moteur : `1 − 0,2 × distance`, Éclair sur une case voisine : × 0,8). Chaque niveau de distance est un item
 * de la signature ; le majorant par distance compte chaque item de zone à son meilleur niveau possible (portées élargies du plus
 * grand niveau) : l'arrêt anticipé reste exact. Les cases T ne sont examinées (lignes de vue comprises) que si ce majorant de la
 * paire bat le meilleur plan connu et dépasse le tir direct ; les cases T ne comptent pas dans `budget.pairs`.
 *
 * `floor` > 0 (autre option du même ennemi, `prepareOptions`) : dégâts déjà atteints par une option précédente, qui garde l'égalité ; seule
 * une paire qui fait STRICTEMENT plus est retenue (null sinon), et le parcours s'arrête dès que le majorant restant ne dépasse plus `floor`.
 */
function bestThreat(
	prepared: PreparedEnemy,
	target: Cell,
	tx: number,
	ty: number,
	provider: ShotCellsProvider,
	budget: { pairs: number, max: number },
	cells: Map<number, Cell | null>,
	floor = 0
): EnemyThreat | null | "aborted" {
	const { enemy, variants, items, infos, hits, weights, outcomes, shotCells, sx, sy, buckets, distances, boundByDistance, shaped, lasers, splash } = prepared
	// Coordonnées : (tx, ty) celles de la case X, lues une fois par l'appelant ; celles des cases de tir et de la case de départ de l'ennemi
	// sont rangées (`sx`, `sy`, `shooter`).
	if (Math.abs(prepared.shooter.x - tx) + Math.abs(prepared.shooter.y - ty) - prepared.zone.mp > prepared.maxRange) {
		return null
	}
	const memoizable = weights.length <= MAX_SIGNATURE_ITEMS
	const fast = provider instanceof GeometricShotCells ? provider : null
	const geometric = memoizable ? fast : null

	// Cases de tir rangées par distance (ordre de `shotCells` conservé), sans celles dont le majorant est nul.
	distances.length = 0
	for (let k = 0; k < sx.length; k++) {
		const distance = Math.abs(sx[k]! - tx) + Math.abs(sy[k]! - ty)
		if (distance === 0 || distance < prepared.minRange || distance > prepared.maxRange) {
			continue
		}
		const bound = boundByDistance[distance] ?? distanceInfo(prepared, distance)
		if (bound <= 0) {
			continue
		}
		let bucket = buckets[distance]
		if (bucket === undefined) {
			bucket = []
			buckets[distance] = bucket
		}
		if (bucket.length === 0) {
			let at = distances.length
			distances.push(distance)
			while (at > 0 && boundByDistance[distances[at - 1]!]! < bound) {
				distances[at] = distances[at - 1]!
				at--
			}
			distances[at] = distance
		}
		bucket.push(k)
	}

	// Plancher d'une option précédente : un meilleur fictif d'indice -1, que l'égalité ne déloge pas.
	let best: ShotPlan = floor > 0 ? { ...EMPTY_PLAN, damage: floor } : EMPTY_PLAN
	let bestSwap = 0
	let bestVariant = 0
	let bestIndex = floor > 0 ? -1 : Number.POSITIVE_INFINITY
	let bestHit: number | readonly boolean[] = 0
	let aborted = false
	scan:
	for (const distance of distances) {
		const bound = boundByDistance[distance]!
		if (bound < best.damage) {
			break
		}
		const bucket = buckets[distance]!
		for (const k of bucket) {
			// Au majorant déjà atteint, une case d'indice plus grand que la retenue ne peut que l'égaler : sans effet.
			if (best.damage >= bound && k > bestIndex) {
				break
			}
			if (budget.pairs >= budget.max) {
				aborted = true
				break scan
			}
			budget.pairs++
			const from = shotCells[k]!
			const fx = sx[k]!
			const fy = sy[k]!
			let signature = 0
			if (geometric !== null) {
				const dx = tx - fx
				const dy = ty - fy
				signature = prepared.plainByDistance[distance]!
				let sight = prepared.sightByDistance[distance]!
				for (const i of shaped) {
					const info = infos[i]!
					if (distance >= info.minRange && distance <= info.maxRange && isCellInLaunchPattern(info.launchType, dx, dy)) {
						if (info.needsLos) sight += weights[i]!
						else signature += weights[i]!
					}
				}
				if (sight > 0 && geometric.visibleAt(from, fx, fy, target, tx, ty, prepared.shooter)) {
					signature += sight
				}
				for (const i of lasers) {
					if (geometric.laser(fx, fy, dx, dy, infos[i]!)) signature += weights[i]!
				}
			} else if (provider.hitSignature !== undefined) {
				signature = provider.hitSignature(from, target, items, weights, hits, prepared.shooter)
			} else {
				for (let i = 0; i < items.length; i++) {
					const info = infos[i]!
					const hit = distance >= info.minRange && distance <= info.maxRange && provider.canHit(from, target, items[i]!, prepared.shooter)
					hits[i] = hit
					if (hit) {
						signature += weights[i]!
					}
				}
			}
			if (splash.length > 0) {
				const extra = splashSignature(prepared, signature, distance, from, fx, fy, tx, ty, provider, fast, cells, memoizable, best.damage, k < bestIndex)
				if (extra < 0) {
					continue
				}
				signature += extra
			}
			if (signature === 0) {
				continue
			}
			let outcome: PairOutcome | null | undefined = memoizable ? outcomes.get(signature) : undefined
			if (outcome === undefined) {
				if (memoizable) {
					hitsFromSignature(prepared, signature)
				}
				outcome = pairOutcome(prepared)
				if (memoizable) {
					outcomes.set(signature, outcome)
				}
			}
			if (outcome !== null && (outcome.plan.damage > best.damage || (outcome.plan.damage === best.damage && k < bestIndex))) {
				best = outcome.plan
				bestSwap = outcome.swap
				bestVariant = outcome.variant
				bestIndex = k
				bestHit = memoizable ? signature : hits.slice()
			}
		}
	}
	for (const distance of distances) {
		buckets[distance]!.length = 0
	}
	if (aborted) {
		return "aborted"
	}
	if (bestIndex === Number.POSITIVE_INFINITY || bestIndex < 0) {
		return null
	}
	return {
		enemyId: enemy.id,
		name: enemy.name,
		damage: best.damage,
		shotCell: shotCells[bestIndex]!,
		weapon: best.weapon,
		weaponShots: best.weaponShots,
		chips: best.chips,
		swapTp: best.weapon === null ? 0 : bestSwap,
		boostTp: variants[bestVariant]!.boostTp,
		strengthGain: variants[bestVariant]!.strengthGain,
		tpGain: variants[bestVariant]!.tpGain,
		...(prepared.mpGain === 0 ? {} : { mpGain: prepared.mpGain }),
		...(prepared.killed === null ? {} : { killed: prepared.killed.id, killTp: variants[bestVariant]!.killTp }),
		...(best.later === undefined ? {} : { later: best.later }),
		hit: bestHit,
		...(best.hits === undefined ? {} : { hits: best.hits }),
		...(prepared.countKey === "" ? {} : { countKey: prepared.countKey })
	}
}

/**
 * Options d'un ennemi par case (`buildThreatMap`) : celles de base, ou, s'il porte un item multiplié par le nombre de cibles, celles des
 * nombres de cibles de la case (`targetCount`, une option par clé de nombres, bâtie au premier besoin). `optionsAt` : options de la case.
 */
interface EnemyOptions {
	readonly base: readonly PreparedEnemy[]
	at(cell: Cell): readonly PreparedEnemy[]
	/** Options d'une clé de nombres (`EnemyThreat.countKey`) ; "" : celles de base. */
	of(key: string): readonly PreparedEnemy[]
}

function enemyOptions(
	base: PreparedEnemy[], me: Entity, provider: ShotCellsProvider, bodies: readonly ThreatBody[], others: readonly CountedEntity[]
): EnemyOptions {
	const summoned = me.summoned === true
	const counted = base[0]!.items.filter((item) => multiplierOf(item, summoned))
	if (counted.length === 0) return { base, at: () => base, of: () => base }
	const enemy = base[0]!.enemy
	let mp = enemy.reachable.mp
	for (const option of base) mp = Math.max(mp, option.zone.mp)
	const start = enemy.reachable.startCell
	const caster: Caster = { id: enemy.id, x: start.x, y: start.y, mp, summoned: enemy.summoned === true, side: enemy.side }
	const byKey = new Map<string, PreparedEnemy[]>([["", base]])
	const of = (key: string): readonly PreparedEnemy[] => {
		let found = byKey.get(key)
		if (found === undefined) {
			const values = key.split(",").map(Number)
			const counts = new Map(counted.map((item, i) => [item, values[i] ?? 1]))
			found = prepareOptions(enemy, { weapons: 0, boosts: 0 }, summoned, me.id, true, bodies, provider, { counts, key, others })
			byKey.set(key, found)
		}
		return found
	}
	return {
		base, of,
		at: (cell) => {
			const values = counted.map((item) => targetCount(item, summoned, cell.x, cell.y, caster, others, me.id))
			return of(values.every((value) => value === 1) ? "" : values.join(","))
		}
	}
}

const multiplierOf = (item: ShotItem, summoned: boolean): boolean => multipliesTargets(item) && multipliedTargets(item, summoned).length > 0

/**
 * Carte de danger de `me` : pour chaque case que je peux atteindre (`myReachable`, case actuelle incluse),
 * danger = Σ sur les ennemis de leurs meilleurs dégâts potentiels sur cette case (voir `bestThreat` et
 * `planShots`). Fournit le danger potentiel utilisé par le planificateur conjoint (modèle incomplet).
 *
 * Coût borné : au plus `maxPairs` (défaut `MAX_THREAT_PAIRS`) paires (S, X) ; un ennemi sans item offensif
 * utilisable (aucune arme équipée avec dégâts, aucune puce prête avec dégâts, coût > PT) n'est pas parcouru.
 * S'arrête (`truncated`) au plafond d'opérations, contrôlé une fois par case, ou au plafond de paires : la case en
 * cours est abandonnée, les suivantes sont absentes. Un ennemi a plusieurs options (`prepareOptions` : ses puces de PM, les corps
 * `options.bodies` qu'il peut tuer avant de tirer) : sa part est la meilleure (`optionsThreat`).
 */
export function buildThreatMap(
	me: Entity,
	myReachable: ReachableCells,
	enemies: readonly ThreatEnemy[],
	turn: number,
	options: ThreatMapOptions = {}
): ThreatMap {
	const provider = options.provider ?? new GeometricShotCells()
	const budget = { pairs: 0, max: options.maxPairs ?? MAX_THREAT_PAIRS }
	const prepared: EnemyOptions[] = []
	const cuts: PrepareCuts = { weapons: 0, boosts: 0 }
	let inputsTruncated = myReachable.truncated
	const bodies = options.bodies ?? []
	const others = options.others ?? []
	for (const enemy of enemies) {
		const item = prepareOptions(enemy, cuts, me.summoned === true, me.id, true, bodies, provider, { ...NO_COUNTS, others })
		inputsTruncated = inputsTruncated || enemy.reachable.truncated || item.some((option) => option.zone.truncated)
		if (item.length > 0) {
			prepared.push(enemyOptions(item, me, provider, bodies, others))
		}
	}
	const label = options.label ?? "carte de danger"
	logPrepareCuts(label, cuts)

	const ceiling = operationsCeiling(options.ceilingFraction ?? OPS_BUDGET.THREAT_MAP)
	const byKey = new Map<number, ThreatCell>()
	let truncated = false
	let cause = ""
	const cells = new Map<number, Cell | null>()
	const known = options.known ?? null
	// Options de chaque ennemi sans des corps (`withoutBodies`), par corps retirés puis par ennemi : bâties au premier besoin.
	const freedOptions = new Map<string, Map<string, FreedOption[]>>()
	evaluation:
	for (const candidate of myReachable.entries()) {
		// Coordonnées de la case lues une fois (clé et `bestThreat`).
		const tx = candidate.cell.x
		const ty = candidate.cell.y
		// Case de la carte du tour : la part de chaque ennemi ne dépend que de la case (pas de ma zone) ; aucune paire de plus.
		const reused = known === null ? null : known.entryAt(candidate.cell)
		if (reused !== null) {
			let danger = 0
			for (const threat of reused.breakdown) danger += threat.damage
			if (options.extraDanger) danger += options.extraDanger(candidate.cell)
			byKey.set(keyAt(tx, ty), { cell: candidate.cell, mpCost: candidate.cost, danger, breakdown: reused.breakdown })
			continue
		}
		if (overCeiling(ceiling)) {
			truncated = true
			cause = "operations ceiling"
			break
		}
		let danger = 0
		const breakdown: EnemyThreat[] = []
		for (const item of prepared) {
			const threat = optionsThreat(item.at(candidate.cell), candidate.cell, tx, ty, provider, budget, cells)
			if (threat === "aborted") {
				truncated = true
				cause = "pairs cap"
				break evaluation
			}
			if (threat !== null) {
				danger += threat.damage
				breakdown.push(threat)
			}
		}
		if (options.extraDanger) danger += options.extraDanger(candidate.cell)
		byKey.set(keyAt(tx, ty), { cell: candidate.cell, mpCost: candidate.cost, danger, breakdown })
	}

	if (truncated) {
		logSearchCut(label, cause, `${cutOperations()} paires=${budget.pairs}/${budget.max} cases=${byKey.size}/${myReachable.size}`)
	}
	// Capacité par distance de chaque ennemi (`reachOf`), bâtie à la première demande du livre ; la carte ne la lit pas.
	const reaches = new Map<number, EnemyReach | null>()
	return new ThreatMap(me.id, turn, byKey, {
		truncated,
		inputsTruncated,
		enemyCount: options.enemyCount ?? enemies.length,
		pairsEvaluated: budget.pairs,
		lineOfSightCalls: provider.lineOfSightCalls ?? 0,
		candidateCells: myReachable.size
	}, (threat, less) => {
		const item = prepared.find((entry) => entry.base[0]!.enemy.id === threat.enemyId)?.of(threat.countKey ?? "")
			.find((option) => option.mpGain === (threat.mpGain ?? 0) && (option.killed?.id ?? -1) === (threat.killed ?? -1))
		return item === undefined || threat.hit === undefined ? null : fewerTpPlan(item, threat.hit, less)
	}, (cell, gone) => {
		const tx = cell.x
		const ty = cell.y
		const entry = byKey.get(keyAt(tx, ty))
		if (entry === undefined) return null
		const key = gone.map((body) => body.id).sort((a, b) => a - b).join(",")
		let rebuilt = freedOptions.get(key)
		if (rebuilt === undefined) freedOptions.set(key, rebuilt = new Map())
		const extra = { pairs: 0, max: budget.max }
		let changed = false
		const parts: EnemyThreat[] = []
		for (const enemy of prepared) {
			const id = enemy.base[0]!.enemy.id
			if (gone.some((body) => body.id === id)) continue
			// Nombres de cibles de la case (les corps de `gone` y restent comptés : majorant).
			const options = enemy.at(cell)
			const optionsKey = `${id}:${options[0]?.countKey ?? ""}`
			let best = entry.breakdown.find((threat) => threat.enemyId === id) ?? null
			if (options.some((option) => option.top > (best?.damage ?? 0))) {
				let freed = rebuilt.get(optionsKey)
				if (freed === undefined) {
					freed = []
					for (const option of options) {
						const without = withoutBodiesOption(option, gone, me.id)
						if (without !== null) freed.push(without)
					}
					rebuilt.set(optionsKey, freed)
				}
				for (const { option, near, moved } of freed) {
					const floor = best?.damage ?? 0
					// Même zone : seule la vue change, et seulement si un corps retiré peut être entre une case de tir et la case (`sightMatters`).
					if (option.top <= floor || (!moved && !sightMatters(option, near, tx, ty))) continue
					const threat = bestThreat(option, cell, tx, ty, provider, extra, cells, floor)
					if (threat === "aborted") break
					if (threat !== null) { best = threat; changed = true }
				}
			}
			if (best !== null) parts.push(best)
		}
		return changed ? parts : null
	}, (enemyId) => {
		let found = reaches.get(enemyId)
		if (found === undefined) {
			// Options de base (fiche 208) : un item multiplié par le nombre de cibles y compte 1 cible, la case simulée n'en dit pas plus.
			const options = prepared.find((entry) => entry.base[0]!.enemy.id === enemyId)?.base.filter((option) => option.killed === null) ?? []
			reaches.set(enemyId, found = options.length === 0 ? null : reachOfOptions(options))
		}
		return found
	})
}

/** Option relue sans des corps (`withoutBodiesOption`) : les corps retirés à sa portée (`near`), et si sa zone a changé (`moved`). */
interface FreedOption { readonly option: PreparedEnemy; readonly near: readonly BodyRef[]; readonly moved: boolean }

/**
 * Option `option` sans les corps de `gone` qui peuvent la gêner (`ThreatMap.withoutBodies`) : ceux à sa portée (distance à son départ ≤
 * PM + portée) et pas déjà retirés (corps partis, corps tué d'abord) sont retirés de ses chemins (zone refaite si l'un la borde) et de sa
 * vue (`Shooter.removed`) ; configurations, items et plans mémoïsés sont ceux de l'option (ils ne dépendent pas des cases). Null : aucun
 * corps de `gone` ne peut la gêner.
 */
function withoutBodiesOption(option: PreparedEnemy, gone: readonly BodyRef[], ownerId: number): FreedOption | null {
	const { enemy, zone } = option
	const start = zone.startCell
	const { x: ox, y: oy } = option.shooter
	const near = gone.filter((body) => Math.abs(ox - body.x) + Math.abs(oy - body.y) <= zone.mp + option.maxRange &&
		!option.removed.some((removed) => removed.id === body.id))
	if (near.length === 0) return null
	const removed = [...option.removed, ...near]
	const ignored = removed.map((body) => body.id)
	const borders = near.some((body) => MOVE_NEIGHBOR_OFFSETS.some(([dx, dy]) => {
		const cost = zone.costAt(body.x + dx, body.y + dy)
		return cost !== null && cost < zone.mp
	}))
	const freed = borders
		? computeReachableCells({ id: enemy.id, cell: start }, zone.mp, zone.turn, { ignoreEntityId: ownerId, ignoreEntityIds: ignored })
		: zone
	return {
		near, moved: freed !== zone,
		option: {
			...option, removed, zone: freed, ...(freed === zone ? {} : shotsOf(freed)),
			shooter: { id: enemy.id, x: ox, y: oy, removed, key: `${enemy.id}:${ignored.join(",")}` }, buckets: [], distances: []
		}
	}
}

/**
 * Part d'un ennemi sur la case : le meilleur plan de ses options (`prepareOptions`), la première à égalité. Une option suivante n'est lue
 * que si son plus grand plan possible (`PreparedEnemy.top`) dépasse ce que les précédentes font déjà, et seulement pour faire mieux
 * (`bestThreat`, plancher).
 */
function optionsThreat(
	options: readonly PreparedEnemy[], target: Cell, tx: number, ty: number, provider: ShotCellsProvider, budget: { pairs: number, max: number },
	cells: Map<number, Cell | null>
): EnemyThreat | null | "aborted" {
	let best: EnemyThreat | null = null
	for (const option of options) {
		const floor = best?.damage ?? 0
		if (best !== null && option.top <= floor) continue
		// Corps tué d'abord, même zone : moins de PT pour la même géométrie, sauf si le corps peut être entre une case de tir et la case.
		if (option.killed !== null && !option.moved && !sightMatters(option, [option.killed], tx, ty)) continue
		const threat = bestThreat(option, target, tx, ty, provider, budget, cells, floor)
		if (threat === "aborted") return threat
		if (threat !== null) best = threat
	}
	return best
}

/** Classe d'un décalage (dx, dy) entre case de tir et case visée : les trois cas de `isCellInLaunchPattern`. */
const OFFSET_LINE = 0
const OFFSET_DIAGONAL = 1
const OFFSET_OTHER = 2

/** Un ennemi préparé pour la zone visée : index de ses cases de tir et bornes de dégâts par décalage. */
interface ZoneEnemy {
	readonly prepared: PreparedEnemy
	/** Portée maximale entière de ses items : profondeur du parcours en largeur, taille des tables. */
	readonly range: number
	/** Point de la grille (clé `x * 4096 + y`) → une case de tir à distance de Manhattan minimale (≤ `range`). */
	readonly nearest: Map<number, Cell>
	/** Cases de tir par ligne (y), colonne (x) et diagonales (x − y, x + y), dans l'ordre de `shotCells`. */
	readonly rows: Map<number, Cell[]>
	readonly columns: Map<number, Cell[]>
	readonly descending: Map<number, Cell[]>
	readonly ascending: Map<number, Cell[]>
	/**
	 * `bound[classe][d]` : dégâts du meilleur plan si TOUS les items que la distance d (et, si le fournisseur
	 * l'applique, le motif de lancer de la classe) autorise touchent ; 0 si la classe n'existe pas à cette distance.
	 * Une paire réelle de cette classe et de cette distance ne fait jamais plus (voir `zoneThreat`).
	 */
	readonly bound: readonly number[][]
	/** `reach[classe][d]` : maximum de `bound[classe]` sur les distances ≥ d. */
	readonly reach: readonly number[][]
}

/** Meilleur plan pour les items marqués dans `prepared.hits`, de signature `signature` (mémo par signature). */
function signatureOutcome(prepared: PreparedEnemy, signature: number): PairOutcome | null {
	if (signature === 0) {
		return null
	}
	if (prepared.items.length > MAX_SIGNATURE_ITEMS) {
		return pairOutcome(prepared)
	}
	let outcome = prepared.outcomes.get(signature)
	if (outcome === undefined) {
		outcome = pairOutcome(prepared)
		prepared.outcomes.set(signature, outcome)
	}
	return outcome
}

function appendTo(index: Map<number, Cell[]>, key: number, cell: Cell): void {
	const list = index.get(key)
	if (list === undefined) {
		index.set(key, [cell])
	} else {
		list.push(cell)
	}
}

function prepareZone(prepared: PreparedEnemy, patterns: boolean): ZoneEnemy {
	const { infos, hits, weights } = prepared
	const range = Math.floor(prepared.maxRange)
	const bound: number[][] = []
	const reach: number[][] = []
	for (let offset = OFFSET_LINE; offset <= OFFSET_OTHER; offset++) {
		const damages: number[] = [0]
		for (let distance = 1; distance <= range; distance++) {
			// Décalage représentatif de la classe à cette distance : (d, 0), (d/2, d/2) ou (d − 1, 1).
			let dx = distance
			let dy = 0
			let exists = true
			if (offset === OFFSET_DIAGONAL) {
				dx = distance / 2
				dy = dx
				exists = distance % 2 === 0
			} else if (offset === OFFSET_OTHER) {
				dx = distance - 1
				dy = 1
				exists = distance >= 3
			}
			let signature = 0
			if (exists) {
				for (let i = 0; i < infos.length; i++) {
					const info = infos[i]!
					// Laser de portée min 0 : sa colonne vers +y est dans la classe des lignes quel que soit son motif (`laserOwnCell`).
					const hit = distance >= info.minRange && distance <= info.maxRange && (!patterns ||
						isCellInLaunchPattern(info.launchType, dx, dy) || (offset === OFFSET_LINE && isLaser(info) && laserOwnCell(info, 0, distance)))
					hits[i] = hit
					if (hit) {
						signature += weights[i]!
					}
				}
			}
			damages.push(signatureOutcome(prepared, signature)?.plan.damage ?? 0)
		}
		const best = damages.slice()
		for (let distance = range - 1; distance >= 0; distance--) {
			best[distance] = Math.max(best[distance]!, best[distance + 1]!)
		}
		bound.push(damages)
		reach.push(best)
	}
	const zone: ZoneEnemy = {
		prepared, range, nearest: new Map(), rows: new Map(), columns: new Map(), descending: new Map(), ascending: new Map(),
		bound, reach
	}
	for (const cell of prepared.shotCells) {
		appendTo(zone.rows, cell.y, cell)
		appendTo(zone.columns, cell.x, cell)
		appendTo(zone.descending, cell.x - cell.y, cell)
		appendTo(zone.ascending, cell.x + cell.y, cell)
	}
	return zone
}

/** Meilleure paire trouvée pour une case visée (réutilisé d'une liste de cases de tir à l'autre). */
interface ZoneSearch {
	damage: number
	outcome: PairOutcome | null
	cell: Cell | null
}

/**
 * Examine les cases de tir de `shots` contre `target` et garde dans `search` la première strictement meilleure.
 * `only` ≥ 0 : seules les paires de cette classe de décalage comptent. Une paire dont la borne ne dépasse pas les
 * dégâts déjà trouvés n'est pas testée (ni portée, ni motif, ni ligne de vue). S'arrête dès que `goal` est atteint.
 * Chaque case de tir lue consomme `budget.pairs` ; retourne false si le garde-fou est atteint.
 */
function scanShots(
	zone: ZoneEnemy,
	shots: readonly Cell[] | undefined,
	only: number,
	goal: number,
	target: Cell,
	provider: ShotCellsProvider,
	budget: { pairs: number, max: number },
	search: ZoneSearch
): boolean {
	if (shots === undefined) {
		return true
	}
	const { prepared, range, bound } = zone
	const { items, infos, hits, weights } = prepared
	for (const from of shots) {
		if (search.damage >= goal) {
			return true
		}
		if (budget.pairs >= budget.max) {
			return false
		}
		budget.pairs++
		const dx = Math.abs(from.x - target.x)
		const dy = Math.abs(from.y - target.y)
		const distance = dx + dy
		if (distance === 0 || distance > range) {
			continue
		}
		const offset = dx === 0 || dy === 0 ? OFFSET_LINE : dx === dy ? OFFSET_DIAGONAL : OFFSET_OTHER
		if ((only >= 0 && offset !== only) || bound[offset]![distance]! <= search.damage) {
			continue
		}
		let signature = 0
		if (provider.hitSignature !== undefined) {
			signature = provider.hitSignature(from, target, items, weights, hits, prepared.shooter)
		} else {
			for (let i = 0; i < items.length; i++) {
				const info = infos[i]!
				const hit = distance >= info.minRange && distance <= info.maxRange && provider.canHit(from, target, items[i]!, prepared.shooter)
				hits[i] = hit
				if (hit) {
					signature += weights[i]!
				}
			}
		}
		const outcome = signatureOutcome(prepared, signature)
		if (outcome !== null && outcome.plan.damage > search.damage) {
			search.damage = outcome.plan.damage
			search.outcome = outcome
			search.cell = from
		}
	}
	return true
}

/**
 * Cases de tir à distance de Manhattan ≤ `radius` de `target`, sans parcourir les autres : points communs au losange
 * de rayon `radius` autour de `target` et au losange de rayon PM autour du départ de l'ennemi (toute case de tir y
 * est : son coût en PM est au moins sa distance au départ), gardés s'ils sont une case de tir (`nearest` la rend
 * alors elle-même).
 */
function shotsWithin(zone: ZoneEnemy, target: Cell, radius: number): Cell[] {
	const origin = zone.prepared.zone.startCell
	const mp = zone.prepared.zone.mp
	const nearest = zone.nearest
	const shots: Cell[] = []
	const lastX = Math.min(origin.x + mp, target.x + radius)
	for (let x = Math.max(origin.x - mp, target.x - radius); x <= lastX; x++) {
		const mine = radius - Math.abs(x - target.x)
		const theirs = mp - Math.abs(x - origin.x)
		const lastY = Math.min(origin.y + theirs, target.y + mine)
		for (let y = Math.max(origin.y - theirs, target.y - mine); y <= lastY; y++) {
			const shot = nearest.get(x * 4096 + y)
			if (shot !== undefined && shot.x === x && shot.y === y) {
				shots.push(shot)
			}
		}
	}
	return shots
}

/**
 * Meilleur plan de l'ennemi contre `target` pour la zone visée : MÊMES dégâts que `bestThreat` (maximum sur toutes ses
 * cases de tir), en n'examinant que quelques paires. Le plan d'une paire est le maximum exact (`planShots`) sur les
 * items qui touchent : ajouter un item qui touche ne le diminue jamais. Les dégâts d'une paire sont donc bornés par
 * `bound[classe][distance]`, et ceux de toute case de tir par `reach[classe][d]`, d étant la distance de `target` à
 * la case de tir la plus proche. Ordre : la case de tir la plus proche, puis — seulement si leur borne dépasse ce qui
 * est déjà trouvé — les cases de tir alignées (ligne et colonne de `target`), celles de ses diagonales, enfin les
 * autres, limitées à la distance où leur borne dépasse encore ce qui est trouvé (`shotsWithin`) ; arrêt dès que la
 * borne restante est atteinte. Terrain dégagé : une paire par case.
 *
 * Seule différence avec `bestThreat` : à dégâts égaux, la case de tir (et le plan) retenue est la première trouvée
 * dans cet ordre, pas la moins coûteuse en PM. null : hors de portée de toute case de tir ou aucun plan à dégâts ;
 * "aborted" : garde-fou de paires atteint.
 */
function zoneThreat(
	zone: ZoneEnemy,
	target: Cell,
	provider: ShotCellsProvider,
	budget: { pairs: number, max: number }
): EnemyThreat | null | "aborted" {
	const near = zone.nearest.get(cellKey(target))
	if (near === undefined) {
		return null
	}
	const { rows, columns, descending, ascending, reach } = zone
	const x = target.x
	const y = target.y
	// L'ennemi ne tire pas depuis `target` : la case de tir la plus proche est au moins à 1.
	const distance = Math.max(1, Math.abs(near.x - x) + Math.abs(near.y - y))
	if (distance > zone.range) {
		return null
	}
	const row = rows.get(y)
	const column = columns.get(x)
	const down = descending.get(x - y)
	const up = ascending.get(x + y)
	const lineGoal = row === undefined && column === undefined ? 0 : reach[OFFSET_LINE]![distance]!
	const diagonalGoal = down === undefined && up === undefined ? 0 : reach[OFFSET_DIAGONAL]![distance]!
	const otherGoal = reach[OFFSET_OTHER]![distance]!
	const search: ZoneSearch = { damage: 0, outcome: null, cell: null }
	let complete = scanShots(zone, [near], -1, Math.max(lineGoal, diagonalGoal, otherGoal), target, provider, budget, search) &&
		scanShots(zone, row, OFFSET_LINE, lineGoal, target, provider, budget, search) &&
		scanShots(zone, column, OFFSET_LINE, lineGoal, target, provider, budget, search) &&
		scanShots(zone, down, OFFSET_DIAGONAL, diagonalGoal, target, provider, budget, search) &&
		scanShots(zone, up, OFFSET_DIAGONAL, diagonalGoal, target, provider, budget, search)
	if (complete && search.damage < otherGoal) {
		// Plus grande distance où une case de tir non alignée peut encore faire mieux (elle existe : otherGoal > trouvé).
		const others = zone.bound[OFFSET_OTHER]!
		let radius = zone.range
		while (others[radius]! <= search.damage) {
			radius--
		}
		complete = scanShots(zone, shotsWithin(zone, target, radius), OFFSET_OTHER, otherGoal, target, provider, budget, search)
	}
	if (!complete) {
		return "aborted"
	}
	const outcome = search.outcome
	if (outcome === null || search.cell === null) {
		return null
	}
	const { enemy, variants } = zone.prepared
	const variant = variants[outcome.variant]!
	return {
		enemyId: enemy.id,
		name: enemy.name,
		damage: outcome.plan.damage,
		shotCell: search.cell,
		weapon: outcome.plan.weapon,
		weaponShots: outcome.plan.weaponShots,
		chips: outcome.plan.chips,
		swapTp: outcome.plan.weapon === null ? 0 : outcome.swap,
		boostTp: variant.boostTp,
		strengthGain: variant.strengthGain,
		tpGain: variant.tpGain,
		...(zone.prepared.mpGain === 0 ? {} : { mpGain: zone.prepared.mpGain }),
		...(outcome.plan.later === undefined ? {} : { later: outcome.plan.later }),
		...(outcome.plan.hits === undefined ? {} : { hits: outcome.plan.hits })
	}
}

/**
 * Zone visée : toutes les cases qu'au moins un ennemi peut toucher à son prochain tour, que je puisse les atteindre
 * ou non, avec le modèle de la carte de danger (« si j'étais sur cette case ») au tir DIRECT seulement : sans l'éclaboussure
 * des items de zone (`prepareOptions(…, false)`), sauf sur les cases reprises de `known` ; voir `zoneThreat` (un ennemi à puce de PM :
 * la meilleure de ses options). Les cases à danger nul ne
 * sont pas retenues. Le planificateur ne la lit pas (affichage).
 *
 * Candidates : par ennemi, un parcours en largeur sur les coordonnées (obstacles et bords traversés : seule la
 * distance de Manhattan compte) depuis toutes ses cases de tir, jusqu'à sa portée maximale ; il donne à chaque point
 * une case de tir la plus proche. Une candidate est un point atteint qui est une case non-obstacle
 * (`Field.cellFromXY`, un appel par point, partagé entre ennemis) ; la case d'une entité (ennemi compris) le reste.
 * Elles sont évaluées de la plus proche de `me` à la plus lointaine : une troncature garde le voisinage.
 * `mpCost` vaut -1 hors des cases de `options.known`.
 *
 * Bornes propres : `MAX_TARGET_ZONE_PAIRS` (ou `maxPairs`) et `TARGET_ZONE_OPERATIONS_FRACTION` ; au-delà, `truncated`
 * (cases non évaluées absentes). `candidateCells` compte les candidates, `evaluatedCells` celles évaluées.
 */
export function buildTargetZone(
	me: Pick<Entity, "id" | "cell"> & { readonly summoned?: boolean },
	enemies: readonly ThreatEnemy[],
	turn: number,
	options: TargetZoneOptions = {}
): ThreatMap {
	const metered = typeof System !== "undefined" && Number.isFinite(System.operations)
	const startOperations = metered ? System.operations : 0
	const provider = options.provider ?? new GeometricShotCells()
	const budget = { pairs: 0, max: options.maxPairs ?? MAX_TARGET_ZONE_PAIRS }
	const ceiling = operationsCeiling(TARGET_ZONE_OPERATIONS_FRACTION)
	const known = options.known ?? null
	// Options de chaque ennemi (puces de PM, `prepareOptions`) : une zone par option, la part de l'ennemi est la meilleure.
	const byEnemy: ZoneEnemy[][] = []
	let inputsTruncated = false
	let truncated = false
	/** Plafond qui coupe (vide : pas de coupure, ou portée infinie, entrée non gérée et non plafond). */
	let cause = ""
	const cuts: PrepareCuts = { weapons: 0, boosts: 0 }
	for (const enemy of enemies) {
		const item = prepareOptions(enemy, cuts, me.summoned === true, me.id, false)
		inputsTruncated = inputsTruncated || enemy.reachable.truncated || item.some((option) => option.zone.truncated)
		if (item.length === 0) {
			continue
		}
		if (!Number.isFinite(item[0]!.maxRange)) {
			truncated = true
			continue
		}
		byEnemy.push(item.map((option) => prepareZone(option, provider.launchPatterns === true)))
	}
	const zones = byEnemy.flat()
	logPrepareCuts("zone visée", cuts)

	// Candidates rangées par distance à ma case (anneaux) : pas de tri, ordre stable.
	const rings: Cell[][] = []
	const cells = new Map<number, Cell | null>()
	let candidateCells = 0
	const visit = (x: number, y: number, key: number, found: Cell | null): void => {
		if (cells.has(key)) {
			return
		}
		const cell = found ?? Field.cellFromXY(x, y)
		if (cell === null || cell.obstacle) {
			cells.set(key, null)
			return
		}
		cells.set(key, cell)
		const distance = Math.abs(cell.x - me.cell.x) + Math.abs(cell.y - me.cell.y)
		const ring = rings[distance]
		if (ring === undefined) {
			rings[distance] = [cell]
		} else {
			ring.push(cell)
		}
		candidateCells++
	}
	spreading:
	for (const zone of zones) {
		const nearest = zone.nearest
		let xs: number[] = []
		let ys: number[] = []
		let sources: Cell[] = []
		for (const shot of zone.prepared.shotCells) {
			const key = cellKey(shot)
			nearest.set(key, shot)
			visit(shot.x, shot.y, key, shot)
			xs.push(shot.x)
			ys.push(shot.y)
			sources.push(shot)
		}
		for (let depth = 1; depth <= zone.range; depth++) {
			if (overCeiling(ceiling)) {
				truncated = true
				cause = "operations ceiling (spreading)"
				break spreading
			}
			const nextXs: number[] = []
			const nextYs: number[] = []
			const nextSources: Cell[] = []
			for (let i = 0; i < xs.length; i++) {
				const source = sources[i]!
				for (const [dx, dy] of MOVE_NEIGHBOR_OFFSETS) {
					const x = xs[i]! + dx
					const y = ys[i]! + dy
					const key = x * 4096 + y
					if (nearest.has(key)) {
						continue
					}
					nearest.set(key, source)
					visit(x, y, key, null)
					nextXs.push(x)
					nextYs.push(y)
					nextSources.push(source)
				}
			}
			xs = nextXs
			ys = nextYs
			sources = nextSources
		}
	}

	// Un parcours interrompu laisse des `nearest` incomplets : plus aucune case n'est calculée (les connues restent).
	const byKey = new Map<number, ThreatCell>()
	let evaluatedCells = 0
	evaluation:
	for (const ring of rings) {
		if (ring === undefined) {
			continue
		}
		for (const cell of ring) {
			const reused = known === null ? null : known.entryAt(cell)
			if (reused !== null) {
				evaluatedCells++
				if (reused.danger > 0) {
					byKey.set(cellKey(cell), reused)
				}
				continue
			}
			if (truncated || overCeiling(ceiling)) {
				if (!truncated) cause = "operations ceiling"
				truncated = true
				break evaluation
			}
			let danger = 0
			const breakdown: EnemyThreat[] = []
			for (const options of byEnemy) {
				let best: EnemyThreat | null = null
				for (const zone of options) {
					const threat = zoneThreat(zone, cell, provider, budget)
					if (threat === "aborted") {
						truncated = true
						cause = "pairs cap"
						break evaluation
					}
					if (threat !== null && (best === null || threat.damage > best.damage)) best = threat
				}
				if (best !== null) {
					danger += best.damage
					breakdown.push(best)
				}
			}
			evaluatedCells++
			if (danger > 0) {
				byKey.set(cellKey(cell), { cell, mpCost: -1, danger, breakdown })
			}
		}
	}
	if (cause !== "") {
		logSearchCut("zone visée", cause, `${cutOperations()} paires=${budget.pairs}/${budget.max} cases=${evaluatedCells}/${candidateCells}`)
	}
	return new ThreatMap(me.id, turn, byKey, {
		truncated,
		inputsTruncated,
		enemyCount: enemies.length,
		pairsEvaluated: budget.pairs,
		lineOfSightCalls: provider.lineOfSightCalls ?? 0,
		candidateCells,
		evaluatedCells,
		operations: metered ? System.operations - startOperations : null
	})
}
