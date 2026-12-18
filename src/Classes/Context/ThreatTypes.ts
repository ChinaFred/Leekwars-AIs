// @version:5.8
// file version: 10
import { OPS_BUDGET } from "../../Toolbox/Budgets.js"
import { searchGlobalCap } from "../Plannification/ExecutionBudget.js"
import { ReachableCells } from "./ReachableCells.js"
import { ShotHit, ShotItem } from "./ShotPlan.js"
import type { ThreatMap } from "./ThreatMapView.js"

/** Carte de danger : types publics, bornes (paires, opérations) et clés de case (fiche 216 : découpage de `ThreatMap.ts`). */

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
 * 0,60) de `System.maxOperations`, jamais au-delà du plafond global de recherche (`searchGlobalCap()`, 0,95) pour laisser au repli
 * (recherche tactique, plan B) de quoi jouer : à 0,80 la carte pouvait épuiser le tour seule (combat 55041971 tour 6).
 * Sans lui, `MAX_THREAT_PAIRS` paires pouvaient dépasser à elles seules le total du tour (erreur
 * d'exécution, aucune action) ; avec lui, la carte s'arrête et le planificateur se replie sur `operations reserve`.
 * Contrôlé avant chaque case X et avant chaque ennemi d'une case (fiche 203 : au plus les cases de tir d'un ennemi entre deux contrôles).
 * Sans `System` : aucun plafond d'ops.
 */
export function operationsCeiling(fraction: number): number {
	return typeof System === "undefined" || !Number.isFinite(System.maxOperations) || System.maxOperations <= 0
		? Number.POSITIVE_INFINITY
		: System.maxOperations * Math.min(fraction, searchGlobalCap())
}

export function overCeiling(ceiling: number): boolean {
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
	/**
	 * Puces de saut PRÊTES (fiche 144, `Movement.leapOf` : téléportation du lanceur) : une option de plus par saut, ses cases de tir élargies des
	 * cases qu'il ouvre (`Movement.computeLeapCells` : marcher, sauter sur une case libre, marcher encore, au plus ses PM), son coût en PT payé
	 * avant de tirer ; sans boost de PM avec. Absent = aucune.
	 */
	readonly leaps?: readonly Chip[]
	/**
	 * Puces d'attraction PRÊTES (fiche 144, `Movement.pullOf` : Grappin) : une option de plus par puce, où il m'attire vers sa case de tir
	 * (`ThreatPull.ts`) puis tire sur ma case d'arrivée, son coût en PT payé d'abord. Absent = aucune.
	 */
	readonly pulls?: readonly Chip[]
	/** Science de l'ennemi (amplifie `BUFF_STRENGTH` et `BUFF_TP`) ; absente = 0. */
	readonly science?: number
	/** Magie de l'ennemi (amplifie le poison de ses armes et puces, `threatCandidate` : le 1er tick dans le danger, les suivants à part) ; absente = 0. */
	readonly magic?: number
	/** Puissance de l'ennemi à son prochain tour (× (1 + puissance / 100) sur ses dégâts et son poison, `threatCandidate`) ; absente = 0. */
	readonly power?: number
	/** Sagesse de l'ennemi : soin que ses tirs me rendent (b_laser, `ShotCandidate.heal`, fiche 142) ; absente = 0. */
	readonly wisdom?: number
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

/**
 * Puces de boost combinées par ennemi (2^n configurations de force, dont « aucun boost ») sous `THREAT_BOOSTS_WIDE_OPS` opérations
 * permises. Borne de structure, pas un manque d'opérations : au-delà, les puces suivantes de la liste sont ignorées.
 */
export const MAX_THREAT_BOOSTS = 3

/**
 * Borne des poireaux à gros budget (`threatBoostsBound`). Rejeu de 80 combats des 14 au 16 décembre (1 673 tours) : la borne 3 coupait
 * 544 tours et sous-estimait le danger maximal dans 108 (+15 % en médiane, jusqu'à 0 au lieu de 431) ; la borne 4 en rattrape 108 sur 109
 * (la borne 7, la 109e). Coût de la carte : +1 % à +4 % pour GrosPoivreau (22 M), mais +23 % à +39 % pour Kassbi et Poireautecteur
 * (5 à 7 M), d'où le seuil.
 */
export const MAX_THREAT_BOOSTS_WIDE = 4

/** Opérations permises (`System.maxOperations`) à partir desquelles la carte combine `MAX_THREAT_BOOSTS_WIDE` boosts. */
export const THREAT_BOOSTS_WIDE_OPS = 10000000

/** Boosts combinés par ennemi pour ce poireau : `MAX_THREAT_BOOSTS_WIDE` à `THREAT_BOOSTS_WIDE_OPS` permises ou plus, sinon (et hors du jeu) `MAX_THREAT_BOOSTS`. */
export function threatBoostsBound(): number {
	return typeof System !== "undefined" && Number.isFinite(System.maxOperations) && System.maxOperations >= THREAT_BOOSTS_WIDE_OPS
		? MAX_THREAT_BOOSTS_WIDE
		: MAX_THREAT_BOOSTS
}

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
	/** Saut de l'option (fiche 144, `ThreatEnemy.leaps`) : id de la puce ; `shotCell` est une case qu'il ouvre ; absent : aucun. */
	readonly leap?: number
	/** Attraction de l'option (fiche 144, `ThreatEnemy.pulls`) : id de la puce ; absent : aucune. */
	readonly pull?: number
	/** Ma case d'arrivée sous cette attraction, d'où `damage` est lu (`shotCell` : sa case de tir) ; absente : ma case. */
	readonly pulled?: Cell
	/** Corps tué avant de tirer (`ThreatMapOptions.bodies`, `bodyOption`) : son id ; absent : aucun. */
	readonly killed?: number
	/** PT payés pour le tuer (lancers de l'item, changement d'arme compris), hors `boostTp` ; absent : 0. */
	readonly killTp?: number
	/**
	 * Ticks de poison du plan qui tombent APRÈS mon prochain tour, hors `damage` (qui n'en compte que le 1er) : [au début de mon 2e tour
	 * suivant, 3e…] (`ShotPlan.later`) ; absent : aucun. Le faisceau les retire de mes PV simulés (`BeamNext.nextState`).
	 */
	readonly later?: readonly number[]
	/**
	 * Items (et niveaux d'éclaboussure) qui touchent la case depuis `shotCell` : signature de la paire retenue (somme des 2^i), ou leur
	 * tableau si la signature n'est pas exacte (`MAX_SIGNATURE_ITEMS`). Relue par `ThreatMap.withFewerTp` ; absente : carte faite à la main.
	 */
	readonly hit?: number | readonly boolean[]
	/**
	 * Coups du plan retenu (`ShotPlan.hits`, même objet que le plan mémoïsé : aucun coût par case) : le faisceau y retire mes boucliers coup
	 * par coup (`BeamFacts.ts`, `shieldedExposure`) ; absent : coups inconnus (borne d'une déduction).
	 */
	readonly hits?: readonly ShotHit[]
	/** Nombres de cibles des items multipliés de l'ennemi sur cette case (`targetCount`, clé de ses options) ; absent : 1 chacun. */
	readonly countKey?: string
}

/** PV qu'une entité amie de la carte (`ThreatBody`, par son id) perd par les coups de zone des ennemis qui visent ma case (fiche 215). */
export interface FriendHit {
	readonly id: number
	readonly damage: number
}

/**
 * Ce que le livre lit d'une part d'un ennemi (`KnownDanger.parts`) : une part de la carte (`EnemyThreat`), ou sa capacité contre une case
 * à une distance donnée (`ThreatMap.reachOf`), sans case de tir. `hit`, `mpGain`, `leap`, `pull` et `killed` la font relire à PT réduits (`withFewerTp`).
 * Arme, tirs et puces du plan (absents : inconnus, carte faite à la main) : ses entraves sur moi (fiche 143, `BeamShackle.enemyShacklesOn`).
 */
export type EnemyPart = Pick<EnemyThreat, "enemyId" | "name" | "damage" | "mpGain" | "leap" | "pull" | "killed" | "later" | "hit" | "hits" | "countKey"> &
	Partial<Pick<EnemyThreat, "weapon" | "weaponShots" | "chips">>

/**
 * Capacité d'un ennemi contre une case à `distance` (Manhattan) de la case d'où il part (`ThreatMap.reachOf`), avec `less` PM de moins (entrave,
 * fiche 143 ; défaut 0) ; null : aucun dégât.
 */
export type EnemyReach = (distance: number, less?: number) => EnemyPart | null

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
	 * elle laisse sa place à ma recherche). Tour d'un bulbe : part relative à son compteur d'entrée (`bulbThreatMapFraction`).
	 */
	readonly ceilingFraction?: number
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
	 * partis (`ThreatEnemy.departed`), et que ses coups de zone sur ma case touchent aussi (collatéral, `jointCollateral`, fiche 215) ;
	 * absent : aucun. La zone visée ne les lit pas.
	 */
	readonly bodies?: readonly ThreatBody[]
	/**
	 * Entités vivantes du combat à leur case actuelle, l'entité de la carte comprise (`CountedEntity`) : celles que compte un item multiplié
	 * par le nombre de cibles (`targetCount`). Absent : aucune autre que moi. Lue seulement si un ennemi porte un tel item.
	 */
	readonly others?: readonly CountedEntity[]
	/**
	 * Préparations des ennemis gardées d'une carte à l'autre du même tour (`PreparedStore`, tenu par `EnemyMemory` : carte du tour, puis
	 * cartes d'une autre zone) ; absent : chaque carte prépare ses ennemis. La zone visée ne le lit pas.
	 */
	readonly prepared?: PreparedStore
	/**
	 * L'ennemi `enemyId` vise-t-il l'entité de la carte sur la case (`x`, `y`) (`ThreatTargets.aimLimits`, tournoi d'IA en équipe et en guerre) ?
	 * Faux : sa part sur cette case est nulle, sans paire ni ligne de vue. Ne dépend que de la case : les cases reprises de `known` restent justes.
	 * Absent : tout ennemi compte sur toute case.
	 */
	readonly aims?: (enemyId: number, x: number, y: number) => boolean
}

/**
 * Préparations des ennemis d'un tour (`ThreatOptions.storedOptions`), par entrée ennemie : valables pour les cartes de l'entité `owner` bâties
 * avec les mêmes entrées, les mêmes corps et les mêmes entités comptées (mêmes positions). Contenu propre à `ThreatOptions.ts`.
 */
export interface PreparedStore { readonly owner: number; readonly entries: Map<ThreatEnemy, unknown> }

export type TargetZoneOptions = ThreatMapOptions

export function cellKey(cell: Cell): number {
	return cell.x * 4096 + cell.y
}

/** `cellKey` de la case (x, y), coordonnées déjà lues. */
export function keyAt(x: number, y: number): number {
	return x * 4096 + y
}
