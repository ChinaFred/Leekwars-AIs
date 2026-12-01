// @version:5.8
// file version: 97
import { MIN_LIFE_RATIO_FOR_BOOST } from "../../Brain/StrengthBoost.js"
import { logSearchCut } from "../../Toolbox/Logger.js"
import { BookBudget, BookCut } from "./BookBudget.js"
import { BoostItem, Buff, Catalog, ShieldBuff, SupportItem, cooldownAfterCast } from "./BookCatalog.js"
import { EnemyMover, HealingPart } from "./BookEnemyModel.js"
import { BookObjective, LifeValue, OrderKind, TurnOutcome, deathCost } from "./BookObjective.js"
import { STANDOFF_NEVER_EXPOSED } from "./BookStandoff.js"
import {
	BulbAid, BulbAlly, BulbFoe, BulbModel, BulbScene, BulbTurn, BulbWorld, SimBulb, SummonOption, chooseSummonCell, playSimBulb, summonCells
} from "./BookSummon.js"
import {
	FIGHT_ONGOING, LivingBulb, SUMMON_HORIZON, SummonFacts, SummonValue, ValueWeights, bulbWorthOf, livingBulbOf, pebbleNet, summonValue
} from "./BookSummonValue.js"
import {
	BookItem, BookQuery, Boost, CRITICAL_FACTOR, CombatTable, Combo, EMPTY_COMBO, SHAPE, Shield, Stats, criticalChanceOf, selfGain, selfGainOf, selfHurtOf,
	shapeOf
} from "./CombatBook.js"
import { WalkField, WalkGrid } from "./BookWalk.js"
import { FriendBody, FriendlyFire, ZoneShot } from "./BookFriendlyFire.js"
import { isCellInLaunchPattern } from "../Context/LaunchPattern.js"
import { MODIFIER_ON_CASTER, STEP_RELATIVE, areaOffsets, countsEntity, featuresOf, infoOf, multipliedTargets } from "../Context/ShotPlan.js"
import type { ShotHit } from "../Context/ShotPlan.js"
import { allyBoostValue } from "./AllySupport.js"
import { KILL_MARGIN } from "./TacticalScore.js"
import { isAllySummon } from "../../Team/TeamRoles.js"

/**
 * Faisceau multi-tours sur la table de combos. Un nœud = un état simulé minimal (ma case, mes PV, mes PT, cooldowns,
 * boosts actifs, ennemis : case et PV, mes bulbes) et le chemin qui y mène. Chaque tour : tous les couples (case atteignable, cible,
 * variante de boost) sont lus dans la table, plus, quand le tir
 * achève sa cible sans gagner, une suite sur chaque autre ennemi (`FollowUp`, « achever puis entamer ») ; les `REFINE_KEEP` meilleurs
 * GROUPES d'actions (classés sur leur potentiel, danger mis à part) reçoivent une case finale de repli, un soin/bouclier et une
 * invocation (`bestSummon`) ; puis les `BEAM_WIDTH` meilleurs enchaînements sont gardés, dédupliqués par clé, plus au tour 1 un
 * éclaireur d'approche (`scoutOf` : l'étape sans tir de plus grand progrès), que les tours 2 et 3 jugent. Seul le tour 1 du
 * meilleur est exécuté.
 */
export const BEAM_WIDTH = 5
/** Tours simulés : le 2e toujours (`worthDeepening`, sauf `deepen: false`) ; un 3e si le budget le permet. */
export const BEAM_DEPTH = 3
/** Poids du tour t dans le score d'un enchaînement : décroissant, le tour 2 vaut moins que le tour 1. Non calibré. */
export const TURN_WEIGHTS: readonly number[] = [1, 0.6, 0.4]
/** Groupes d'actions d'un tour qui reçoivent repli et soin/bouclier. */
export const REFINE_KEEP = 12
/**
 * Part de l'exposition de ma case finale que je perds QUAND l'ennemi tire : mes PV au tour simulé suivant la retranchent (`nextState`),
 * pour que la garde létale de ce tour juge le cas où il tire. La perte attendue du score (`BookObjective.expectedLoss`, 0,5) compte en
 * plus les tours où il ne tire pas. Mesuré sur J2 (37e41a9, 21 combats de Kassbi seul, 65 tours où un ennemi a tiré, case finale réelle =
 * celle du plan) : PV perdus / danger prévu = 0,82 en agrégé (IC 95 % 0,72 à 0,91), médiane 0,85 ; il ne tire pas dans 40 % des tours.
 */
export const HIT_LOSS_FRACTION = 0.8
/**
 * Coût attendu du PREMIER parent d'un niveau, en multiple du coût mesuré d'un nœud du niveau précédent : le niveau n'est ouvert que
 * si le reste le couvre (`remaining ops < node cost`). Chaque parent suivant est gardé par le coût mesuré du plus cher déjà développé
 * dans ce niveau (garde par parent, `runBeam`). 0,55 → 1,0 avec cette garde : rapport niveau 3 / niveau 2 par nœud mesuré sur Kassbi
 * (51a215f à c7da0ca) de médiane 0,91, 9e décile 1,41, maximum 3,37. À 0,55 la marge fixait d'avance le nombre de parents, et un
 * niveau plus cher était coupé puis jeté (combat 55085491 tour 1 : 1,64 M ops perdues ; 5 nœuds ouverts à 0,55 comme à 1,0). Jamais
 * au-delà du plafond global : `bookSearchCap()` et `BOOK_SEARCH_FRACTION` (0,95) bornent toujours la recherche.
 */
export const NODE_COST_MARGIN = 1.0
/**
 * Crédit d'un boost de force posé SANS tir (voir `idleBoostCredit`) : part des dégâts supplémentaires du boost sur les tours
 * où il sert, à 0,75 comme les autres crédits de tours futurs (`FUTURE_TURN_WEIGHT`). Durées relevées dans fight.json : protein 2
 * tours, motivation 3 (le tour du lancer compte pour 1 ; l'effet est retiré au début de mon tour suivant la durée).
 */
export const IDLE_BOOST_SHOT_WEIGHT = 0.75
/**
 * Tempo perdu d'une fuite sans tir au tour 1 : une étape qui n'inflige rien, recule (s'éloigne à vol d'oiseau de l'ennemi visé,
 * `TurnStep.retreat`) et ne lance ni soin ou bouclier, ni soutien d'allié, ni invocation perd ce poids × les dégâts de la meilleure
 * étape NON létale du même tour qui tire (`penalizeFleeNoShot`) ; un reste de bouclier déjà actif n'exempte pas. Combat 55028419,
 * tour 8 : recul de 5 cases + protein (0 dégât) retenu à 158,4 contre un tir non létal de 93,9 dégâts écarté à 77,2 (danger
 * exposé 0,5 × 185,76). Valeur non calibrée.
 */
export const FLEE_NO_SHOT_WEIGHT = 1.0

export interface SimEnemy {
	readonly enemy: Entity
	readonly cell: Cell
	readonly life: number
	/**
	 * Part de `life` regagnée par le soin simulé et pas encore retirée (`nextState`) : les dégâts la retirent d'abord, sans crédit ni prime
	 * de mise à mort (`TurnOutcome.regained`). Absente : 0.
	 */
	readonly regained?: number
	/**
	 * Ticks de MON poison pur encore à venir sur lui, déjà crédités en dégâts utiles au tour du lancer : `poisoned[0]` tombe au début de son
	 * prochain tour, avant qu'il joue (moteur `Entity.startTurn`), puis un par tour (`nextState`). Absent : aucun.
	 */
	readonly poisoned?: readonly number[]
	/**
	 * Vulnérabilités que mes tirs ont posées sur lui et qui couvrent encore mon prochain tour (`BookItem.poses`, `exposedAfter`) : `turns`
	 * tours de plus, le prochain compris ; `item` : l'item qui l'a posée (non cumulable : un nouveau lancer la remplace). La table de ma
	 * cible les retire de ses boucliers (`targetOf`). Absent : aucune.
	 */
	readonly exposed?: readonly ExposedMark[]
}

/** Vulnérabilité posée par l'item `item` (`book.items`) sur un ennemi : valeurs, tours restants (le prochain compris), cumulable ou non. */
export interface ExposedMark { readonly item: number; readonly relative: number; readonly absolute: number; readonly turns: number; readonly stacks: boolean }

/**
 * Coup d'un combo sur `enemy` (moteur `EffectDamage`, `EffectPoison`) : `damage` = dégâts utiles crédités (poison compris, plafonnés par
 * les PV qui ne sont pas déjà promis à un poison crédité : `SimEnemy.poisoned`) ; `now` = dégâts directs du tour (sans le poison, qui
 * ne retire rien au lancer) ; `before` = ce qu'il a perdu avant de jouer son prochain tour (direct + 1er tick du combo + tick déjà
 * posé) : mise à mort, victoire et part du danger retirée se lisent sur lui ; `ticks` : ticks du combo (null sans poison).
 */
interface Blow { readonly damage: number; readonly now: number; readonly before: number; readonly ticks: readonly number[] | null }

function blowOf(enemy: SimEnemy, combo: Combo, net: number): Blow {
	const dealt = net
	const pending = enemy.poisoned
	if (combo.poison === undefined && pending === undefined) return { damage: Math.min(enemy.life, dealt), now: dealt, before: dealt, ticks: null }
	// Poison du combo à la lecture (`net` / `total` : facteur des boosts), critiques espérés compris comme le reste du combo (table).
	const scale = combo.total > 0 ? net / combo.total : 0
	const ticks = combo.poison === undefined ? null : combo.poison.map((tick) => tick * scale)
	let total = 0
	if (ticks !== null) for (const tick of ticks) total += tick
	let credited = 0
	if (pending !== undefined) for (const tick of pending) credited += tick
	const now = Math.max(0, dealt - total)
	return { damage: Math.min(Math.max(0, enemy.life - credited), dealt), now, before: now + (ticks?.[0] ?? 0) + (pending?.[0] ?? 0), ticks }
}

/** Sagesse du tour : base + boosts actifs + boosts lancés CE tour (ils partent avant soins, boucliers et tirs). */
function wisdomOf(env: BeamEnv, state: SimState, variant: Variant): number {
	let wisdom = env.catalog.base.wisdom
	for (const buff of state.buffs) if (buff.stat === "wisdom") wisdom += buff.value
	for (const buff of variant.buffs) if (buff.stat === "wisdom") wisdom += buff.value
	return wisdom
}

/**
 * Vol de vie d'un coup (moteur `EffectDamage`) : dégâts DIRECTS infligés (plafonnés aux PV de la cible, jamais le poison) × sagesse
 * / 1000 ; moyenne, sans l'arrondi par coup. L'appelant le plafonne, avec mon soin, à mes PV manquants.
 */
function stealOf(blow: Blow | null, enemy: SimEnemy | null | undefined, wisdom: number): number {
	return blow === null || enemy === null || enemy === undefined || !(wisdom > 0) ? 0 : Math.min(enemy.life, blow.now) * wisdom / 1000
}

/** Ticks `a` et `b` additionnés tick par tick (`a[0]` avec `b[0]`) ; null si les deux sont vides. */
function mergeTicks(a: readonly number[] | undefined | null, b: readonly number[] | undefined | null): number[] | null {
	if ((a === undefined || a === null || a.length === 0) && (b === undefined || b === null || b.length === 0)) return null
	const merged: number[] = []
	for (const ticks of [a, b]) if (ticks !== undefined && ticks !== null) ticks.forEach((tick, i) => { merged[i] = (merged[i] ?? 0) + tick })
	return merged
}

/** Part de `left` (PV qu'il garde après des dégâts) venue du soin simulé : les dégâts retirent d'abord les PV regagnés (`SimEnemy.regained`). */
function regainedPart(enemy: SimEnemy, left: number): number {
	const regained = enemy.regained
	return regained === undefined ? 0 : Math.max(0, regained - (enemy.life - left))
}

export interface SimState {
	readonly cell: Cell
	readonly life: number
	/**
	 * PV manquants au tour RÉEL que l'enchaînement ne m'a pas encore rendus (mes soins et vols de vie crédités, soins de mes bulbes sur moi) :
	 * plafond de mon soin crédité (`TurnOutcome.heal`, fiche 130). Ma perte simulée (danger exposé, poison, mes propres tirs) n'y entre pas : la
	 * défense la paie déjà ; la soigner rend des PV à l'état, sans crédit. Absent : `maxLife − life` (état de départ).
	 */
	readonly unhealed?: number
	/** PT disponibles au début du tour simulé (boosts de PT actifs compris). */
	readonly tp: number
	/** PM disponibles au début du tour simulé (boosts de PM actifs compris). */
	readonly mp: number
	/** Tours avant que la puce `catalog.chips[i]` soit relançable : 0 = prête. */
	readonly cooldowns: readonly number[]
	readonly buffs: readonly Buff[]
	/** Boucliers actifs au début du tour simulé, valeurs entières (jamais consommés), tours restants compris. */
	readonly shields: readonly ShieldBuff[]
	readonly enemies: readonly SimEnemy[]
	/** Indice (dans `book.items`) de l'arme en main, -1 si aucune. */
	readonly held: number
	/**
	 * Mes bulbes (`BookSummon.ts`), dans l'ordre où ils jouent après moi : le dernier invoqué d'abord. Ceux du terrain jouent un tour
	 * simulé à chaque tour (`bulbsRound`) ; ceux invoqués dans l'enchaînement (`id` -1) sont valorisés en moyenne, jamais joués. Vide
	 * sans puce d'invocation.
	 */
	readonly bulbs: readonly SimBulb[]
	/** Poison des phases adverses déjà simulées qui tombe aux tours suivants (`nextPoison`) ; absent : aucun. */
	readonly poison?: readonly PendingPoison[]
	/**
	 * Chance d'être encore en vie à cet état (fiche 132, ma vie a un prix : `BeamEnv.death`) : 1 − risque après le premier tour mortel de
	 * l'enchaînement, qui a payé ma mort une fois ; elle pèse les tours suivants (`childOf`), qui ne la paient plus (`deathOf`). Absent : aucun
	 * tour mortel avant (ou ma vie n'a pas de prix) : 1.
	 */
	readonly alive?: number
}

/** Ticks de poison d'un ennemi encore à venir : `ticks[0]` tombe au début de mon prochain tour simulé, puis un par tour. */
export interface PendingPoison { readonly enemyId: number; readonly ticks: readonly number[] }

/**
 * Passage d'un tour simulé au suivant pour le poison (moteur : un tick au début de chaque tour de la cible, `Entity.startTurn` ; les
 * effets d'un lanceur mort sont retirés, `Entity.die`). `pending` : poison à venir de l'état ; `fresh` : ticks suivants du plan de
 * chaque ennemi sur ma case finale (`EnemyThreat.later`, son 1er tick est dans le danger) ; `gone` : ennemis morts de l'état ou tués
 * par mon tour, dont le poison ne tombe plus. Rend le poison qui tombe au début de mon prochain tour et celui qui reste à venir.
 */
export function nextPoison(
	pending: readonly PendingPoison[], fresh: ReadonlyArray<{ readonly enemyId: number; readonly later: readonly number[] }>,
	gone: readonly number[]
): { due: number; pending: readonly PendingPoison[] } {
	let due = 0
	const left: PendingPoison[] = []
	for (const entry of pending) {
		if (gone.includes(entry.enemyId)) continue
		due += entry.ticks[0] ?? 0
		if (entry.ticks.length > 1) left.push({ enemyId: entry.enemyId, ticks: entry.ticks.slice(1) })
	}
	for (const part of fresh) if (!gone.includes(part.enemyId) && part.later.length > 0) left.push({ enemyId: part.enemyId, ticks: part.later })
	return { due, pending: left }
}

/**
 * Parts des survivants relues sans des corps (`BeamEnv.freedAt`) : `gain`, danger en plus sur la case (leurs parts relues moins celles de
 * la carte, ≥ 0) ; `parts`, ces parts (coups et poison à venir de leurs plans).
 */
export interface FreedParts {
	readonly gain: number
	readonly parts: ReadonlyArray<{ readonly enemyId: number; readonly damage: number; readonly hits?: readonly ShotHit[]; readonly later?: readonly number[] }>
}

/** Danger en plus sur la case quand les corps de `gone` ne bouchent plus rien (`BeamEnv.freedAt`) ; 0 sans mort ni relecture. */
function freedGain(env: BeamEnv, cell: Cell, k: number, gone: readonly number[], enemies: readonly SimEnemy[]): number {
	return gone.length === 0 || env.freedAt === undefined ? 0 : env.freedAt(cell, k, gone, enemies)?.gain ?? 0
}

/**
 * Danger d'une case dont la part des ennemis `fallen` (tués par l'étape) est déjà retirée, plus ce que leurs corps libèrent pour les
 * survivants (`freedGain` des morts de l'état et de `fallen`, moins celui des seuls morts de l'état, déjà compté par `stateDanger`).
 */
function withFreed(env: BeamEnv, facts: StateFacts, danger: number, cell: Cell, k: number, fallen: readonly number[]): number {
	if (fallen.length === 0 || env.freedAt === undefined) return danger
	const { enemies } = facts
	return Math.max(0, danger + freedGain(env, cell, k, [...facts.dead, ...fallen], enemies) - freedGain(env, cell, k, facts.dead, enemies))
}

export interface ZoneCell { readonly cell: Cell; readonly cost: number }
export interface Zone {
	readonly cells: readonly ZoneCell[]
	readonly byKey: ReadonlyMap<number, number>
	/** Indices de zone des voisines de chaque case (`bestRetreat`) : créé par lui, rempli à la première visite d'une case. */
	neighbors?: Array<readonly number[] | undefined>
}

/** Duel constaté (`BookStandoff.ts`), AGGRESSIVE seulement : limite létale élargie et poids du danger réduit. */
export interface DuelState {
	/** Limite létale en multiple de mes PV (≥ 1). */
	readonly accept: number
	/** Facteur du poids du danger exposé (1 = plein). */
	readonly riskScale: number
	readonly beyond: number
}

/** Ce que le faisceau a considéré au tour 1, pour le journal de diagnostic. */
export interface BeamTrace {
	/** Un repli après tir a-t-il été cherché (`allowHiding` et des PM) ? */
	retreat: boolean
	candidates: TurnStep[]
	groups: Map<string, { stay: TurnStep; retreat: TurnStep | null; reachedMp: number }>
}

/**
 * Mesure cumulée sur le faisceau (lue par niveau dans `BeamResult.levels`) : opérations du jeu des sous-phases de `expandTurn`
 * par différence de `BookBudget.ops` (0 hors jeu), et appels réels à `Field.lineOfSight` (hors cache, comptés par `lineOfSight`).
 */
export interface BeamMeter {
	/** Boucle des candidats : lecture de table, construction des étapes, élagage des candidats sans tir. */
	candidates: number
	/** Regroupement, classement des groupes, construction des candidats retenus (tours simulés) et repli (`bestRetreat`). */
	retreat: number
	/** Soin et bouclier ajoutés aux groupes (`bestSupport`). */
	support: number
	/** Invocation ajoutée aux groupes (`bestSummon` : case d'invocation et valeur moyenne du bulbe). */
	summon: number
	lineOfSight: number
}

/** Poireau allié vivant (`BeamEnv.allies`) : sa case et ses PV manquants (0 : indemne, ou soin interdit par le profil), lus au début du tour. */
export interface AllyTarget {
	readonly entity: Entity
	readonly cell: Cell
	readonly missing: number
}

/**
 * Soutien d'un poireau allié au tour 1 : une puce lancée sur lui. Soin (`heal` : soin moyen de BASE, × sagesse au tour, plafonné
 * par ses PV manquants) ou boost (`boost` : gain de dégâts estimé de l'allié sur la durée du boost, `AllySupport.ts`).
 */
export interface AllyAid {
	readonly chip: Chip
	readonly cost: number
	readonly ally: AllyTarget
	readonly kind: "heal" | "boost"
	readonly heal: number
	readonly boost: number
}

export interface BeamEnv {
	readonly me: Me
	readonly catalog: Catalog
	readonly objective: BookObjective
	/**
	 * Ce que vaut ma vie quand je suis un bulbe (fiche 132, `BookPlanner.ts`, `bulbLifeValue`) : un tour mortel coûte `deathCost(objective,
	 * excès, death)` au PREMIER tour mortel de l'enchaînement seulement (`deathOf`) ; les tours suivants sont pesés par la chance d'être encore
	 * en vie (`SimState.alive`, `childOf`). Absent (un poireau) : `LETHAL_PENALTY` + excès à chaque tour mortel.
	 */
	readonly death?: LifeValue
	readonly budget: BookBudget
	readonly meter: BeamMeter
	/** PM que la zone du tour 0 couvre en plus de mes PM (boost de PM prêt, zone et danger obtenus) ; 0 : pas de boost de PM au tour 0. */
	readonly rootMpGain: number
	readonly mover: EnemyMover
	/**
	 * PM dont l'ennemi avance vers moi à chaque tour simulé, même hypothèse que `mover` (`BookEnemyModel.advanceSteps`, fiche 214) : le
	 * contact du crédit d'un boost sans tir (`idleBoostCredit`) le lit. Absent : tous ses PM.
	 */
	readonly stepsOf?: (enemy: Entity) => number
	/** Cases atteignables avec `mp` PM au tour simulé `k` (0 = tour courant) depuis la case de l'état ; `cost` = PM du trajet. */
	zone(state: SimState, k: number, mp: number): Zone
	/**
	 * Danger de la case au tour simulé `k` (somme des ennemis vivants au tour réel, coffres compris) : carte du jeu au tour 0 ; ensuite
	 * hypothèse de `BookEnemyModel` sur les ennemis de l'état `enemies` : un ennemi que l'état a déplacé menace par sa capacité depuis sa
	 * case simulée (`followedDangerOf`, fiche 114), les autres par leur part de la case connue. Le faisceau en retire la part des ennemis
	 * morts (`partAt`, `stateDanger`). Les lectures qui suivent prennent la même entrée (même `k`, mêmes `enemies`) : une lecture par état.
	 */
	dangerAt(cell: Cell, k: number, enemies: readonly SimEnemy[]): number
	/**
	 * Part de l'ennemi `enemyId` dans `dangerAt(cell, k, enemies)` (`ThreatMap.breakdownAt`, même entrée que le danger) : retirée pour un
	 * ennemi mort de l'état simulé et pour la cible que l'étape tue sans gagner (un mort ne frappe plus). Absente : 0, un mort menace encore.
	 */
	partAt?(cell: Cell, enemyId: number, k: number, enemies: readonly SimEnemy[]): number
	/**
	 * Ticks de poison du plan de chaque ennemi sur la case qui tombent APRÈS mon prochain tour (`EnemyThreat.later`, même entrée que le
	 * danger, qui n'en compte que le 1er) : retirés de mes PV au tour simulé où ils tombent (`nextPoison`). Absent : aucun.
	 */
	poisonAt?(cell: Cell, k: number, enemies: readonly SimEnemy[]): ReadonlyArray<{ readonly enemyId: number; readonly later: readonly number[] }>
	/**
	 * Parts de `dangerAt(cell, k, enemies)` par ennemi avec les coups de son plan retenu (`EnemyThreat.hits`, même entrée) : mes boucliers y
	 * sont retirés coup par coup (`shieldedExposure`). Absente, ou part sans coups : borne d'une déduction.
	 */
	partsAt?(cell: Cell, k: number, enemies: readonly SimEnemy[]): ReadonlyArray<{ readonly enemyId: number; readonly damage: number; readonly hits?: readonly ShotHit[] }>
	/**
	 * Fraction de la perte attendue de la case (fiche 116, `BookOptions.lossRateOf`, `TurnOutcome.rate`) : moyenne des fractions apprises des
	 * ennemis de la même entrée que le danger, sans ceux de `removed` (morts de l'état, cibles tuées par l'étape), pondérée par leur part de la
	 * carte, le danger d'un coffre à la fraction de l'objectif ; undefined sans part vivante (coffre seul : la fraction de l'objectif). Mes
	 * boucliers se retirent de l'exposition entière : la fraction ne change pas. Absente : aucune fraction apprise.
	 */
	lossRateAt?(cell: Cell, k: number, enemies: readonly SimEnemy[], removed: readonly number[]): number | undefined
	/**
	 * La case quand les corps des ennemis `gone` (morts de l'état, tués par l'étape) ne bouchent plus les chemins ni la vue des survivants
	 * (`ThreatMap.withoutBodies`, même entrée que le danger, fiche 210 ; un ennemi déplacé garde sa capacité). Null ou absente : rien ne change.
	 */
	freedAt?(cell: Cell, k: number, gone: readonly number[], enemies: readonly SimEnemy[]): FreedParts | null
	lineOfSight(from: Cell, to: Cell): boolean
	/**
	 * Items d'éclaboussure (`CombatBook.withSplashItems`) utilisables depuis `shot` contre l'ennemi en `enemy`, pour cette classe de case
	 * (distance, ligne de vue S → E, forme) : bits dans `book.items`, 0 si le tir direct n'est refusé ni par ma zone ni par la ligne de
	 * vue (`BookAim.ts`, mémoïsé par couple de cases).
	 */
	aim(shot: Cell, enemy: Cell, distance: number, los: boolean, shape: number): number
	/**
	 * Boucliers de l'ennemi `enemy` à mon tour simulé `k` (fiche 118, `BookEnemyModel.shieldAt` : effets lus qui tombent, puces de bouclier
	 * relancées dès qu'elles sont prêtes ; k = 0 : la valeur lue au tour réel), lus par mes tables (`targetOf`) et par celles de mes bulbes
	 * du terrain à ce tour (`sceneOf`). Absente : la valeur lue sur l'entité, à tous les tours.
	 */
	shieldAt?(enemy: Entity, k: number): Shield
	/** Soin attendu de l'ennemi à chaque phase adverse simulée, avant plafond (`EnemyMemory.expectedHeal`) ; 0 sans donnée. */
	enemyHeal(enemyId: number): number
	/**
	 * Ennemis de l'état dont le soin simulé coûte des PT (identifiant → PV max) : à une phase adverse simulée où l'un d'eux se soigne
	 * (vivant et blessé après mon tour, comme le soin de `nextState`), sa part du danger de ma case aux tours simulés (k ≥ 1) est celle de
	 * son plan avec ses PT moins ceux du soin (`healingAt`, `healCut`). Absent : le soin ne coûte rien.
	 */
	readonly healers?: ReadonlyMap<number, number>
	/**
	 * Part de l'ennemi sur la case quand il paie son soin avant de tirer (`BookEnemyModel.healingPartOf`, même entrée que `dangerAt`) ; null :
	 * la part de la carte reste.
	 */
	healingAt?(cell: Cell, enemyId: number, k: number, enemies: readonly SimEnemy[]): HealingPart | null
	/** Soin et bouclier permis par le profil à cet état ; les poids du profil les départagent par le score (`objectiveOf`). */
	supportAllowed(state: SimState): { heal: boolean; shield: boolean }
	/**
	 * Poireaux alliés que je peux soigner (blessés) ou booster au TOUR 1 seulement (leur case, leurs PV et leurs tirs aux tours
	 * simulés ne sont pas modélisés) ; vide ou absent : aucun soutien d'allié. Crédits : `TurnOutcome.allyHeal`, `allyBoost`.
	 */
	readonly allies?: readonly AllyTarget[]
	/**
	 * Soutiens vers qui ma marche mène aussi (zone de soutien de `walkOf`, fiches 126 et 130) : les soins d'allié que le tour 1 sait noter
	 * (`allyAidsOf`, recharges ignorées), si mon profil note le soin d'allié (`BookPlanner.ts`, `needyAids`). Vide ou absent : la zone de tir seule.
	 */
	readonly needy?: readonly AllyAid[]
	/**
	 * Zone des coffres vivants (`chestZoneOf`, celle du danger forfaitaire que `dangerAt` compte), lue une fois par recherche : la route du
	 * progrès ne la traverse pas et la zone de tir ou de soutien n'en garde aucune case (`walkOf`, fiche 127). Absente : aucun coffre.
	 */
	readonly chestZone?: (x: number, y: number) => boolean
	/**
	 * Mes coups de zone sur mes entités amies (fiche 128, `BookFriendlyFire.ts`) : modèle des items de zone du livre et entités amies vivantes
	 * du tour réel (poireaux alliés et bulbes de mon camp, jamais moi ; un de mes bulbes de l'état est lu à sa case simulée, `bodiesOf`).
	 * Absent : aucun item du livre ne touche un ami dans sa zone, ou aucun ami ni invocation possible.
	 */
	readonly friends?: { readonly fire: FriendlyFire; readonly bodies: readonly FriendBody[] }
	/**
	 * Écart à mes entités amies (fiche 308, `BookPlanner.collateralOf`) : perte attendue, en points de mon score, des PV que les coups de zone des
	 * ennemis qui me visent sur cette case ôteraient à mes entités amies (`ThreatMap.collateralAt`, carte du tour réel) ; retranchée du score
	 * d'une étape du tour joué qui ne gagne pas. Absente : non comptée.
	 */
	readonly collateral?: (cell: Cell) => number
	/**
	 * Objectif du bulbe pour ce tour (fiche 308, `BookOptions.order`) : l'action demandée (soin ou boost du poireau allié `target`, tir sur
	 * l'ennemi `target`). Au tour joué, son crédit (`TurnOutcome.ordered`) compte au poids de l'ordre (`objectiveOf`) ; un soin ou un boost
	 * (`zone`) : la marche ne vise que les cases d'où sa puce atteint l'allié (`walkOf`). Absent : le profil seul.
	 */
	readonly order?: { readonly kind: OrderKind; readonly target: number; readonly zone?: { readonly ally: AllyTarget; readonly chip: Chip } }
	/**
	 * Invocateur connu de chaque ennemi de l'état (identifiant → identifiant, `Entity.summoner`) : le moteur tue les invocations d'une
	 * entité qui meurt (`Entity.die`, « Kill summons »), donc avec elle au faisceau (`StateFacts.summons`). Absent, ou ennemi sans entrée
	 * (invocateur inconnu) : l'ennemi ne meurt qu'à ses propres PV.
	 */
	readonly summoners?: ReadonlyMap<number, number>
	/** Retraite après tir permise (`allowHiding`). */
	readonly allowRetreat: boolean
	/** Invocation et bulbes simulés ; null sans puce d'invocation (faisceau inchangé). */
	readonly summon: SummonEnv | null
	/** Duel constaté ; null sinon (comportement inchangé). */
	readonly duel: DuelState | null
	/** Impose (true) ou interdit (false) le niveau 2 ; indéfini : règle de `worthDeepening`. */
	readonly deepen?: boolean
	readonly trace?: BeamTrace
}

/**
 * Invocation dans le faisceau : puces d'invocation dont le bulbe est modélisé, places libres de l'équipe. L'invocation est une
 * action candidate du tour simulé (`bestSummon`), jugée par le même score que les tirs ; sa valeur est la moyenne `N_eff × V̄`
 * (`BookSummonValue.ts`), sans jouer le bulbe. Mes bulbes déjà sur le terrain jouent à chaque tour simulé juste après moi
 * (`bulbsRound`) : ils choisissent avec LEURS poids (`world.objective`), leurs dégâts, soins et boosts comptent avec les miens
 * (`env.objective`) et les poids des tours (`TURN_WEIGHTS`).
 */
export interface SummonEnv {
	readonly options: readonly SummonOption[]
	/** Invocations encore permises à l'équipe au tour réel (`summonLimit()`, `Fight.SUMMON_LIMIT` − invocations vivantes de l'équipe). */
	readonly slots: number
	/** Bulbes de l'état de départ : `state.bulbs.length − rootBulbs` = invocations faites dans l'enchaînement (un bulbe n'y meurt pas : sa survie est dans sa valeur moyenne). */
	readonly rootBulbs: number
	readonly world: BulbWorld
	readonly cellAt: (x: number, y: number) => Cell | null
	/** Mes poids (dégâts, soin sur moi), lus une fois : la valeur moyenne d'un bulbe invoqué est en points de MON score. */
	readonly weights: ValueWeights
	/** Mes dégâts moyens par tour à PT pleins avec cette force (`allyTurnDamage`, D̂ de la valeur moyenne), mémoïsés par force. */
	damageAt(force: number): number
	/**
	 * Gain estimé d'un boost de bulbe sur moi (`allyBoostGain`, « déjà boosté » jugé sur l'état simulé ; mes dégâts prévus, que cette
	 * recherche donne, pas encore connus : modèle de contact), mémoïsé par puce : choix d'un bulbe du terrain.
	 */
	leaderBoost(aid: BulbAid): number
	/** Valeur d'un boost de bulbe sur un poireau allié du tour 1 (`allyBoostValue` : ses effets actifs et ses dégâts prévus comptent), mémoïsée. */
	allyBoost(ally: AllyTarget, aid: BulbAid): number
}

/**
 * Lecture de la suite sur B sans les PT. `mask` (prudent) : privé de toute famille tirée sur A (puce et ses items d'éclaboussure, arme
 * comprise) ; `wide` : privé des seules familles épuisées (lancers sur A = `uses`), égal à `mask` si aucune famille tirée n'a de lancer
 * de reste. `casts` : lancers sur A par famille (indice de la puce ou de l'arme, `Finisher.casts`), pour valider la lecture large.
 */
export interface FollowQuery {
	readonly distance: number
	readonly los: boolean
	readonly shape: number
	readonly mask: number
	readonly wide: number
	readonly held: number
	readonly casts: readonly number[]
}

/**
 * Suite d'un plan qui achève sa cible A (« achever puis entamer », `expandTurn`) : un autre ennemi vivant B frappé depuis la MÊME case
 * de tir avec les PT laissés par le combo le moins cher qui tue A avec la marge. Table de B, classe de case de B (distance, ligne de
 * vue, forme, éclaboussure via `env.aim`) ; arme en main : la dernière tirée sur A, sinon celle de l'état. Combo : la lecture large (un
 * item tiré sur A reste permis tant qu'il lui reste des lancers, `FollowQuery.wide`) si, lancers sur A compris, chaque famille reste
 * dans son `uses` et qu'elle bat la lecture prudente (`FollowQuery.mask`) ; sinon la lecture prudente.
 */
export interface FollowUp {
	readonly target: SimEnemy
	/** Indice de B dans les ennemis vivants (tables résolues de la variante). */
	readonly enemyIdx: number
	readonly combo: Combo
	/** Dégâts nets lus dans la table de B (critiques espérés compris, avant le plafond par PV). */
	readonly net: number
	/** Lecture de B sans les PT : relue à PT réduits quand un soin, un bouclier ou une invocation prend des PT (`bestSupport`, `bestSummon`). */
	readonly query: FollowQuery
}

export interface Plan {
	readonly state: SimState
	readonly k: number
	readonly target: SimEnemy | null
	readonly enemyIdx: number
	readonly variantIdx: number
	readonly shotCell: Cell
	readonly finalCell: Cell
	readonly beforeMp: number
	readonly afterMp: number
	readonly combo: Combo
	readonly net: number
	readonly variant: Variant
	readonly supports: readonly SupportItem[]
	/** Soin ou boost d'un poireau allié (tour 1), lancé depuis `shotCell` après les protections ; absent : aucun. */
	readonly allyAid?: AllyAid
	/** Distance à vol d'oiseau de ma case de départ à l'ennemi vivant le plus proche (`nearestAlive`) : recul de l'étape (`TurnStep.retreat`). */
	readonly startDistance: number
	/** Crédit d'un boost de force sans tir de cette variante (0 sinon) ; compté seulement si aucun tour suivant n'est simulé. */
	readonly idleCredit: number
	/** Invocation en dernière action du tour, depuis `finalCell` (`bestSummon`) : la case est choisie par `stepOf` ; absente sinon. */
	readonly summon?: { readonly option: SummonOption }
	/** Suite après la mise à mort de `target` (`combo` = le combo le moins cher qui l'achève) ; absente : tout sur `target`. */
	readonly follow?: FollowUp
}

/** Invocation d'une étape : puce, case, bulbe invoqué (non joué) et sa valeur moyenne pour moi. */
export interface SummonStep {
	readonly chip: Chip
	readonly cell: Cell
	/** Le bulbe invoqué (`id` -1) : dans l'état suivant, valorisé ici, jamais simulé. */
	readonly bulb: SimBulb
	/**
	 * Sa valeur (`N_eff × V̄`, `BookSummonValue.ts`) ; `value.total` est comptée dans `score`. Provisoire pour la protéine : modèle de contact
	 * sur les tours qu'elle couvre, remplacé tour par tour par les gains relus de l'enchaînement (`BeamNode.summoned`, fiche 124).
	 */
	readonly value: SummonValue
	/** Ce que la valeur a lu : relu par la correction de la protéine (`summonCredit`). */
	readonly facts: SummonFacts
}

/**
 * Valeur corrigée du bulbe invoqué à l'étape `at` de l'enchaînement (fiche 124) : `planned`, gains relus de la protéine sur mes tours
 * suivants déjà simulés ; `value`, la valeur relue avec eux, comptée dans `BeamNode.score` à la place de `SummonStep.value` (même poids de
 * tour, celui de l'invocation).
 */
export interface SummonCredit { readonly at: number; readonly planned: readonly number[]; readonly value: SummonValue }

export interface TurnStep {
	/** Cible (A) ; avec une suite, `combo` est le combo le moins cher qui l'achève. */
	readonly target: SimEnemy | null
	readonly shotCell: Cell
	readonly finalCell: Cell
	readonly beforeMp: number
	readonly afterMp: number
	readonly combo: Combo
	/** Dégâts nets lus dans la table (critiques espérés compris, avant le plafond par PV). */
	readonly net: number
	readonly boosts: readonly BoostItem[]
	readonly supports: readonly SupportItem[]
	readonly allyAid: AllyAid | null
	/** Boucliers actifs pendant la phase adverse de ce tour (avant décompte des tours) : actifs + lancés, valeurs entières. */
	readonly shields: readonly ShieldBuff[]
	readonly tpGain: number
	readonly tpUsed: number
	/**
	 * Danger retenu de la case finale : sans la part des ennemis morts de l'état, ni celle de la cible tuée sans gagner (`finishedOf`), avec
	 * ce que leurs corps libèrent pour les survivants (`BeamEnv.freedAt`).
	 */
	readonly danger: number
	/** Danger de la case finale AVANT la mise à mort de ce tour (morts de l'état retirés) : relu par soin, bouclier et invocation ajoutés. */
	readonly cellDanger: number
	readonly outcome: TurnOutcome
	/**
	 * PV que mon soin et mon vol de vie me rendent ce tour (au plus mes PV manquants de l'état) : mes PV simulés suivants et ma limite létale.
	 * `outcome.heal` en est la part créditée (au plus `SimState.unhealed`).
	 */
	readonly restored: number
	/**
	 * La case finale est plus loin à vol d'oiseau de l'ennemi vivant le plus proche que ma case de départ (`nearestAlive`) : le recul que lit la
	 * pénalité de fuite (`penalizeFleeNoShot`). Ce n'est pas le progrès (`outcome.progress`, en marche vers la zone de tir) : quitter une case
	 * de tir pour une case plus proche de l'ennemi, d'où un autre item tirera, n'est pas une fuite.
	 */
	readonly retreat: boolean
	/** Étape gagnante du tour joué dont le jet minimal tue chaque cible (`minRollKills`) ; faux pour toute autre étape. */
	readonly certain: boolean
	readonly lethal: boolean
	/** Limite létale appliquée (PV + soin, × acceptation du duel) : pour le journal. */
	readonly limit: number
	readonly score: number
	/** Pénalité de fuite sans tir déjà retranchée de `score` (tour 1, `penalizeFleeNoShot`) ; 0 sinon. */
	readonly fleePenalty: number
	/** Crédit d'un boost de force posé sans tir : ajouté au score du faisceau seulement s'il reste à un tour (voir `runBeam`). */
	readonly idleCredit: number
	/** Clé de distinction : actions et cases. */
	readonly key: string
	/** Clé des seules actions (items, boosts, soins, invocation, cible) : sert à la diversité du faisceau et au regroupement. */
	readonly group: string
	readonly plan: Plan
	/** Invocation de l'étape ; null sans invocation. */
	readonly summon: SummonStep | null
	/** Suite sur un 2e ennemi après la mise à mort de `target` (`damage` : ses dégâts utiles, comptés dans `outcome.damage`) ; null sans suite. */
	readonly follow: { readonly target: SimEnemy; readonly combo: Combo; readonly net: number; readonly damage: number } | null
}

export interface BeamNode {
	readonly state: SimState
	/** Somme pondérée des tours simulés, plus `beyond`. */
	readonly score: number
	readonly steps: readonly TurnStep[]
	readonly key: string
	readonly group: string
	/**
	 * Crédit de mes bonus encore actifs après le dernier tour de `steps` (`beyondDamage`, fiche 123), pondéré tour par tour, compris dans
	 * `score` : l'enfant le remplace par son tour simulé et son propre crédit (`childOf`). Absent : 0.
	 */
	readonly beyond?: number
	/**
	 * Bulbe invoqué dans `steps` dont la protéine compte (premier bulbe, ma force non boostée) : sa valeur corrigée par les gains relus de mes
	 * tours suivants simulés (`summonCredit`, fiche 124), comprise dans `score`. Absent : aucun.
	 */
	readonly summoned?: SummonCredit
	/**
	 * Crédit de la prochaine invocation au-delà du dernier tour de `steps` (`nextSummonCredit`, fiche 124), compris dans `score` : l'enfant le
	 * remplace par le sien (`childOf`). Absent : 0.
	 */
	readonly nextSummon?: number
}

export interface BeamResult {
	/**
	 * Meilleur enchaînement du dernier niveau gardé : complet, ou partiel sur au moins 2 parents complets (garde par parent, coupure) ;
	 * tour 1 coupé : ses étapes déjà construites. Null si aucun tour n'a pu être évalué.
	 */
	readonly best: BeamNode | null
	readonly beam: readonly BeamNode[]
	readonly depth: number
	readonly cut: string | null
	/** Pourquoi un niveau n'a pas été ouvert (règle de profondeur, budget) ; null sinon. */
	readonly skipped: string | null
	/**
	 * Un élément par niveau tenté : parents développés (celui qu'une coupure interrompt compris), opérations consommées (jusqu'à la
	 * coupure), coupé par le budget ou non (un niveau arrêté par la garde par parent n'est pas coupé), et la part de
	 * `BeamMeter` de ce niveau (sous-phases d'`expandTurn`, lignes de vue réelles). Mesure du coût par niveau.
	 */
	readonly levels: ReadonlyArray<BeamLevel>
}

/**
 * `rest` : opérations du niveau hors des quatre sous-phases d'`expandTurn`, soit la mise en place de chaque nœud (variantes de boost,
 * zone, masques, faits, avant la boucle des candidats) et le passage au niveau suivant (pénalité de fuite, `selectTop` des étapes,
 * `nextState` avec les tours simulés des bulbes). Déduit par différence : une lecture du compteur par nœud pour séparer les deux parts
 * pèserait sur les plafonds. Niveau coupé : y compte aussi le raffinement inachevé du nœud coupé.
 */
export interface BeamLevel extends Readonly<BeamMeter> { readonly nodes: number; readonly ops: number; readonly cut: boolean; readonly rest: number }

function nearestAlive(enemies: readonly SimEnemy[], cell: Cell): { enemy: SimEnemy; distance: number } | null {
	let best: { enemy: SimEnemy; distance: number } | null = null
	for (const enemy of enemies) {
		if (enemy.life <= 0) continue
		const distance = Math.abs(enemy.cell.x - cell.x) + Math.abs(enemy.cell.y - cell.y)
		if (best === null || distance < best.distance) best = { enemy, distance }
	}
	return best
}

/**
 * Grille de marche du faisceau et distances à la zone de tir et de soutien (`walkOf`), par environnement. Leur coût est dans les opérations
 * du livre (`[Book] ops`, `BookBudget.guard` à chaque case candidate d'`expandTurn`), pas dans ses unités de travail.
 */
interface WalkMemo {
	readonly grid: WalkGrid
	/** Par cases des ennemis visés : les états qui les partagent partagent le parcours. */
	readonly fields: Map<string, WalkField | null>
	readonly states: WeakMap<SimState, WalkField | null>
	/** Zone de soutien (`supportCells`) et identifiants de ses cases, la même à tous les états : calculée au premier besoin ; null avant. */
	support: { readonly cells: readonly Cell[]; readonly ids: readonly number[] } | null
}
const walkMemos = new WeakMap<BeamEnv, WalkMemo>()

/**
 * Zone de tir : cases praticables (`WalkGrid`, hors des cases des ennemis visés) d'où un item du livre touche un ennemi visé, comme la
 * lecture de la table (`expandTurn`, `geometry` puis `readClass`) : distance au plus `book.maxDistance`, classe de case (distance, ligne
 * de vue, forme) et items d'éclaboussure que la géométrie permet (`env.aim`). Ligne de vue lue seulement si elle change les items
 * utilisables. Ni PT ni recharges : c'est la géométrie de l'équipement, la même à chaque tour simulé (une puce en recharge au tour 2 sera
 * prête plus tard ; le tir de chaque tour, lui, lit les items prêts).
 */
function firingCells(env: BeamEnv, grid: WalkGrid, targets: readonly Cell[]): Cell[] {
	const book = env.catalog.book
	const mask = book.maskOf(() => true)
	const splash = book.splashMaskOf(() => true)
	const reach = book.maxDistance
	const sources: Cell[] = []
	const taken = new Set<number>()
	for (const target of targets) taken.add(target.id)
	for (const target of targets) {
		const tx = target.x
		const ty = target.y
		for (let dx = -reach; dx <= reach; dx++) {
			const span = reach - Math.abs(dx)
			for (let dy = -span; dy <= span; dy++) {
				const cell = grid.cellAt(tx + dx, ty + dy)
				if (cell === null || taken.has(cell.id) || !grid.walkable(cell)) continue
				const distance = Math.abs(dx) + Math.abs(dy)
				const shape = shapeOf(dx, dy)
				const blind = book.usableAt(distance, false, shape)
				let fires = (blind & mask) !== 0
				if (!fires) {
					const seen = book.usableAt(distance, true, shape)
					if ((seen & (mask | splash)) === 0) continue
					const los = seen !== blind && env.lineOfSight(cell, target)
					const aimed = splash === 0 ? 0 : env.aim(cell, target, distance, los, shape) & splash
					fires = (book.usableAt(distance, los, shape) & (mask | aimed)) !== 0
				}
				if (!fires) continue
				taken.add(cell.id)
				sources.push(cell)
			}
		}
	}
	return sources
}

/**
 * Effet d'une puce de soin ou de bouclier qui atteint un allié autre que moi (moteur `Attack.filterTarget` : bit des alliés, sorte de
 * l'entité, `summoned` pour un bulbe ; `ON_CASTER` : le lanceur seul). Cibles ou modificateurs illisibles (objets factices) : il l'atteint.
 */
function aidsAlly(chip: Chip, summoned: boolean): boolean {
	return featuresOf(chip).some((feature) => {
		const modifiers = Number.isInteger(feature.modifiers) ? feature.modifiers : 0
		return (modifiers & MODIFIER_ON_CASTER) === 0 && countsEntity(Number.isInteger(feature.targets) ? feature.targets : -1, true, summoned)
	})
}

/**
 * Soutiens d'allié que le tour 1 sait noter (fiche 130), dans l'ordre des options du tour 1 : puce de soin pur (ni bouclier) × poireau allié
 * blessé que ses effets atteignent (`aidsAlly`), puis puce de boost × poireau allié de valeur positive (`allyBoostValue`, lanceur `caster`).
 * Un bouclier d'allié n'est pas une option. `ready` : puce prête ; `permitted` : soutien gardé (zone de soutien de la marche : soins seuls).
 */
export function allyAidsOf(
	catalog: Catalog, allies: readonly AllyTarget[], caster: { readonly bulb: boolean }, ready: (chip: Chip) => boolean,
	permitted: (ally: AllyTarget, kind: AllyAid["kind"]) => boolean
): AllyAid[] {
	const aids: AllyAid[] = []
	for (const support of catalog.supports) {
		if (!support.heals || support.shields || !ready(support.chip)) continue
		for (const ally of allies) {
			if (ally.missing > 0 && permitted(ally, "heal") && aidsAlly(support.chip, ally.entity.summoned === true)) {
				aids.push({ chip: support.chip, cost: support.cost, ally, kind: "heal", heal: support.heal, boost: 0 })
			}
		}
	}
	const byChip = new Map<Chip, BoostItem[]>()
	for (const boost of catalog.boosts) {
		if (!ready(boost.chip)) continue
		const items = byChip.get(boost.chip)
		if (items === undefined) byChip.set(boost.chip, [boost]); else items.push(boost)
	}
	for (const [chip, items] of byChip) {
		for (const ally of allies) {
			if (!permitted(ally, "boost")) continue
			const value = allyBoostValue(ally.entity, items, caster)
			if (value > 0) aids.push({ chip, cost: chip.cost, ally, kind: "boost", heal: 0, boost: value })
		}
	}
	return aids
}

/**
 * Zone de soutien (fiches 126 et 130) : cases praticables (`WalkGrid`) d'où la puce d'un soutien que le tour 1 note (`BeamEnv.needy`) se
 * lance sur son allié : portée, motif de lancer et ligne de vue sur sa case (`castsAt`, la règle du soutien d'allié du tour 1). Ni PT ni
 * recharges, comme la zone de tir. L'allié reste à sa case du tour réel à tous les tours simulés (son déplacement n'est pas modélisé).
 * Objectif de soin ou de boost d'un bulbe (fiche 308) : la seule paire puce-allié de l'ordre.
 */
function supportCells(
	env: BeamEnv, grid: WalkGrid, needy: readonly { readonly chip: Chip; readonly ally: AllyTarget }[]
): { cells: Cell[]; ids: number[] } {
	const sources: Cell[] = []
	const ids: number[] = []
	const taken = new Set<number>()
	for (const aid of needy) {
		const chip = aid.chip
		const reach = infoOf(chip).maxRange
		const target = aid.ally.cell
		const tx = target.x
		const ty = target.y
		for (let dx = -reach; dx <= reach; dx++) {
			const span = reach - Math.abs(dx)
			for (let dy = -span; dy <= span; dy++) {
				const cell = grid.cellAt(tx + dx, ty + dy)
				if (cell === null) continue
				const id = cell.id
				if (taken.has(id) || !grid.walkable(cell) || !castsAt(env, chip, -dx, -dy, cell, target)) continue
				taken.add(id)
				sources.push(cell)
				ids.push(id)
			}
		}
	}
	return { cells: sources, ids }
}

/**
 * Distance de marche à la zone la plus proche de l'état : zone de tir (`firingCells`) des ennemis vivants de l'état, à leur case simulée
 * aux tours simulés, et zone de soutien des alliés à soutenir (`supportCells`,
 * fiche 126 ; ni sur la case d'un ennemi visé). Terrain du tour réel (`WalkGrid`) : obstacles, entités à leur case réelle (la case réelle
 * d'un ennemi déplacé reste bloquée, sa case simulée ne l'est pas), zone des coffres vivants fermée (`BeamEnv.chestZone`, fiche 127 : ni
 * route ni source dans le danger forfaitaire). Mémoïsée par état, et par cases des cibles pour le faisceau ; null sans aucune case de tir
 * ni de soutien. Tour joué (`k` = 0) avec un objectif de soin ou de boost du bulbe (fiche 308, `BeamEnv.order`) : la seule zone d'où sa puce
 * atteint l'allié nommé (ni zone de tir, ni autre allié à soutenir) ; les tours simulés gardent la zone sans objectif.
 */
function walkOf(env: BeamEnv, state: SimState, k: number): WalkField | null {
	let memo = walkMemos.get(env)
	if (memo === undefined) {
		walkMemos.set(env, memo = { grid: new WalkGrid(env.me.id, env.chestZone ?? null), fields: new Map(), states: new WeakMap(), support: null })
	}
	const known = memo.states.get(state)
	if (known !== undefined) return known
	const zone = k === 0 ? env.order?.zone : undefined
	const targets = state.enemies.filter((enemy) => enemy.life > 0).map((enemy) => enemy.cell)
	const ids = targets.map((cell) => cell.id)
	const key = zone !== undefined ? "order" : ids.join(",")
	let field = memo.fields.get(key)
	if (field === undefined) {
		const sources = zone !== undefined ? [] : firingCells(env, memo.grid, targets)
		const support = zone !== undefined ? supportCells(env, memo.grid, [zone])
			: env.needy !== undefined && env.needy.length > 0 ? memo.support ??= supportCells(env, memo.grid, env.needy) : null
		if (support !== null) {
			support.cells.forEach((cell, i) => { if (!ids.includes(support.ids[i]!)) sources.push(cell) })
		}
		field = sources.length === 0 ? null : new WalkField(memo.grid, sources)
		memo.fields.set(key, field)
	}
	memo.states.set(state, field)
	return field
}

/**
 * Progrès vers la zone de tir ou de soutien (`TurnOutcome.progress`) : pas de marche de la case de l'état à la zone la plus proche
 * (`walkOf`) moins ceux de `cell` ; négatif si `cell` s'en éloigne. 0 sans zone ni route (case de l'état ou `cell` dans la zone d'un
 * coffre, ou zone hors d'atteinte sans la traverser).
 */
function progressOf(walk: WalkField | null, state: SimState, cell: Cell): number {
	if (walk === null) return 0
	const start = walk.distanceOf(state.cell)
	if (start === null) return 0
	const here = walk.distanceOf(cell)
	return here === null ? 0 : start - here
}

export interface Variant {
	readonly boosts: readonly BoostItem[]; readonly cost: number; readonly tpGain: number; readonly buffs: readonly Buff[]; readonly tp: number
	/** PM gagnés dès le lancer (boost de PM) : la zone du tour s'élargit d'autant. */
	readonly mpGain: number
}

/**
 * Le meilleur boost PRÊT d'une statistique (puce prête, abordable, aucun effet de la même statistique actif), ou undefined.
 * Aucun seuil de PV : à PV bas, le danger exposé et le classement des tours mortels jugent la variante. Le bonus d'une arme simulé
 * (`Buff.item`) ne compte pas comme effet actif : le moteur le cumule avec celui d'une puce.
 */
export function bestReadyBoost(env: Pick<BeamEnv, "me" | "catalog">, state: SimState, stat: Buff["stat"]): BoostItem | undefined {
	if (state.buffs.some((buff) => buff.stat === stat && buff.turns > 0 && buff.item === undefined)) return undefined
	let best: BoostItem | undefined
	for (const boost of env.catalog.boosts) {
		if (boost.stat !== stat || state.cooldowns[env.catalog.chipIndex.get(boost.chip)!] !== 0 || boost.cost > state.tp) continue
		if (best === undefined || boost.gain > best.gain || (boost.gain === best.gain && boost.cost < best.cost)) best = boost
	}
	return best
}

/**
 * Le meilleur boost de résistance (Solidification) ou de sagesse (Connaissance) PRÊT, ou undefined. Il ne sert qu'à amplifier un
 * bouclier (résistance) ou un soin (sagesse) lancé APRÈS lui : proposé seulement si une puce de ce type est prête, permise par le
 * profil et abordable avec les PT restants une fois le boost payé ; le soin exige des PV manquants. Pas de seuil de PV minimal.
 * Aucun effet du même type déjà actif.
 */
function bestSupportBoost(env: BeamEnv, state: SimState, stat: "resistance" | "wisdom"): BoostItem | undefined {
	if (state.buffs.some((buff) => buff.stat === stat && buff.turns > 0)) return undefined
	const allowed = env.supportAllowed(state)
	const wanted = stat === "resistance" ? allowed.shield : allowed.heal && state.life < env.me.maxLife
	if (!wanted) return undefined
	let best: BoostItem | undefined
	for (const boost of env.catalog.boosts) {
		if (boost.stat !== stat || state.cooldowns[env.catalog.chipIndex.get(boost.chip)!] !== 0 || boost.cost >= state.tp) continue
		if (best === undefined || boost.gain > best.gain || (boost.gain === best.gain && boost.cost < best.cost)) best = boost
	}
	if (best === undefined) return undefined
	const paired = env.catalog.supports.some((support) =>
		state.cooldowns[env.catalog.chipIndex.get(support.chip)!] === 0 && support.cost <= state.tp - best!.cost &&
		(stat === "resistance" ? support.shields && support.absolute > 0 : support.heals))
	return paired ? best : undefined
}

/**
 * Variantes de boost du tour : aucune, ou un sous-ensemble du meilleur boost PRÊT par statistique (PT, force, agilité, PM),
 * sans empiler un effet déjà actif, à tout niveau de PV (le score juge). Le boost de PT est lancé
 * d'abord (ses PT servent aux autres), celui de PM avant tout déplacement. Au tour 0 le boost de PM exige la zone et le danger
 * à PM + gain (`env.rootMpGain`) ; aux tours simulés la zone est calculée à PM + gain.
 */
export function boostVariants(env: BeamEnv, state: SimState, k: number): Variant[] {
	const none: Variant = { boosts: [], cost: 0, tpGain: 0, buffs: [], tp: state.tp, mpGain: 0 }
	const ready = (["tp", "strength", "agility", "mp"] as const).map((stat) => bestReadyBoost(env, state, stat))
		.filter((boost): boost is BoostItem => boost !== undefined && !(boost.stat === "mp" && k === 0 && boost.gain > env.rootMpGain))
	for (const stat of ["resistance", "wisdom"] as const) {
		const boost = bestSupportBoost(env, state, stat)
		if (boost !== undefined) ready.push(boost)
	}
	const variants: Variant[] = [none]
	for (let bits = 1; bits < 1 << ready.length; bits++) {
		const boosts = ready.filter((_, i) => (bits & (1 << i)) !== 0)
		if (new Set(boosts.map((boost) => boost.chip)).size !== boosts.length) continue
		const tpBoost = boosts.find((boost) => boost.stat === "tp")
		const tpGain = tpBoost?.gain ?? 0
		const cost = boosts.reduce((sum, boost) => sum + boost.cost, 0)
		if ((tpBoost?.cost ?? 0) > state.tp || cost > state.tp + tpGain) continue
		variants.push({
			boosts, cost, tpGain, tp: state.tp - cost + tpGain, mpGain: boosts.find((boost) => boost.stat === "mp")?.gain ?? 0,
			buffs: boosts.map((boost) => ({ stat: boost.stat, value: boost.gain, turns: boost.turns }))
		})
	}
	return variants
}

/** Sous-ensembles non vides de puces de soin/bouclier prêtes, permis par le profil (soin seulement si des PV manquent), abordables avec `tp` PT. */
function supportSubsets(env: BeamEnv, state: SimState, tp: number): SupportItem[][] {
	const allowed = env.supportAllowed(state)
	const ready = env.catalog.supports.filter((support) =>
		state.cooldowns[env.catalog.chipIndex.get(support.chip)!] === 0 && support.cost <= tp &&
		(!support.heals || allowed.heal) && (!support.shields || allowed.shield))
	const subsets: SupportItem[][] = []
	for (let bits = 1; bits < 1 << ready.length; bits++) {
		const subset = ready.filter((_, i) => (bits & (1 << i)) !== 0)
		if (subset.reduce((sum, support) => sum + support.cost, 0) <= tp) subsets.push(subset)
	}
	return subsets
}

/**
 * Signature d'un combo : lancers par item, indices croissants (`0+1x3` : un lancer de l'item 0, trois de l'item 1), mémoïsée par combo.
 * Exacte pour tout livre (une somme de 16^indice en nombre flottant confondait deux combos dès l'indice 14).
 */
const signatures = new WeakMap<Combo, string>()
export function signatureOf(combo: Pick<Combo, "items">): string {
	let signature = signatures.get(combo as Combo)
	if (signature === undefined) {
		const counts = new Map<number, number>()
		for (const index of combo.items) counts.set(index, (counts.get(index) ?? 0) + 1)
		signature = [...counts].sort((a, b) => a[0] - b[0]).map(([index, count]) => count === 1 ? `${index}` : `${index}x${count}`).join("+")
		signatures.set(combo as Combo, signature)
	}
	return signature
}

/** Ce qui ne dépend que de l'état simulé (pas de la case ni de la variante) : calculé une fois par `expandTurn`. */
interface StateFacts {
	/** Ennemis de l'état : leurs cases simulées font le danger des tours simulés (`BeamEnv.dangerAt` et les lectures de la même entrée). */
	readonly enemies: readonly SimEnemy[]
	/** Somme des boucliers absolus et relatifs déjà actifs (sans plafond), dans l'ordre de `state.shields`. */
	readonly absolute: number
	readonly relative: number
	/** Ennemis vivants. */
	readonly alive: number
	/** Identifiants des ennemis morts de l'état (PV <= 0) : leur part est retirée du danger des cases (`stateDanger`). */
	readonly dead: readonly number[]
	/** Invocations vivantes de chaque ennemi (identifiant → identifiants, les leurs comprises, `BeamEnv.summoners`) : elles meurent avec lui. */
	readonly summons: ReadonlyMap<number, readonly number[]>
	/** Duel appliqué à cet état (`env.duel`, sauf sous le seuil de PV des boosts). */
	readonly duel: DuelState | null
	/** Un ennemi vivant de l'état a des PV regagnés (`SimEnemy.regained`) ; faux : rien de plus n'est calculé pour eux. */
	readonly regaining: boolean
	/**
	 * Soigneurs (`BeamEnv.healers`) vivants et blessés dans l'état : ils se soignent après mon tour, leur part du danger des tours simulés
	 * est celle de leur plan à PT réduits (`stateDanger`). Un soigneur à PV pleins que mon tour blesse les rejoint (`hurtHealer`).
	 */
	readonly healing: readonly number[]
}

const NO_DEAD: readonly number[] = []
/** Aucune recharge lue : puces prêtes (`livingBulbOf`). */
const NO_COOLDOWNS: readonly number[] = []
const NO_SUMMONS: ReadonlyMap<number, readonly number[]> = new Map()

function factsOf(env: BeamEnv, state: SimState): StateFacts {
	let absolute = 0
	let relative = 0
	for (const active of state.shields) { absolute += active.absolute; relative += active.relative }
	let alive = 0
	let dead: number[] | null = null
	let summons: Map<number, number[]> | null = null
	let regaining = false
	let healing: number[] | null = null
	const summoners = env.summoners !== undefined && env.summoners.size > 0 ? env.summoners : null
	const healers = env.healers !== undefined && env.healers.size > 0 ? env.healers : null
	// Mon poison déjà posé qui le tue au début de son prochain tour (marge `KILL_MARGIN`, comme une mise à mort) : il ne joue plus, ses
	// invocations non plus (`Entity.die`) ; mort pour l'état (danger, victoire).
	let doomed: Set<number> | null = null
	for (const enemy of state.enemies) {
		const tick = enemy.poisoned?.[0]
		if (tick !== undefined && enemy.life > 0 && tick >= enemy.life * KILL_MARGIN) (doomed ??= new Set()).add(enemy.enemy.id)
	}
	if (doomed !== null && summoners !== null) {
		for (const enemy of state.enemies) {
			let id = enemy.enemy.id
			for (let up = summoners.get(id), n = 0; up !== undefined && n < state.enemies.length; up = summoners.get(id), n++) {
				if (doomed.has(up)) { doomed.add(enemy.enemy.id); break }
				id = up
			}
		}
	}
	for (const enemy of state.enemies) {
		if (enemy.life > 0 && (doomed === null || !doomed.has(enemy.enemy.id))) {
			alive++
			if (enemy.regained !== undefined) regaining = true
			if (healers !== null) {
				const max = healers.get(enemy.enemy.id)
				if (max !== undefined && enemy.life < max) (healing ??= []).push(enemy.enemy.id)
			}
			// Chaque invocateur connu, et le sien (borné par le nombre d'ennemis contre une boucle) : l'invocation meurt avec chacun.
			if (summoners !== null) {
				let id = enemy.enemy.id
				for (let up = summoners.get(id), n = 0; up !== undefined && n < state.enemies.length; up = summoners.get(id), n++) {
					summons ??= new Map()
					const list = summons.get(up)
					if (list === undefined) summons.set(up, [enemy.enemy.id]); else list.push(enemy.enemy.id)
					id = up
				}
			}
		} else (dead ??= []).push(enemy.enemy.id)
	}
	return {
		enemies: state.enemies, absolute, relative, alive, dead: dead ?? NO_DEAD, summons: summons ?? NO_SUMMONS,
		duel: env.duel !== null && state.life / env.me.maxLife >= MIN_LIFE_RATIO_FOR_BOOST ? env.duel : null, regaining, healing: healing ?? NO_DEAD
	}
}

/** PV regagnés par le soin simulé (`SimEnemy.regained`) que `damage` dégâts utiles retirent à `enemy` : retirés d'abord, sans crédit. */
function eatenOf(enemy: SimEnemy, damage: number): number {
	const regained = enemy.regained
	return regained === undefined ? 0 : Math.min(damage, regained)
}

/**
 * Le tour gagne-t-il si `a` meurt (et `b`, cible de la suite) ? Seule règle de victoire du faisceau : aucun ennemi vivant de l'état ne
 * reste, hors des invocations des morts (`StateFacts.summons` : le moteur les tue avec leur invocateur, et le combat s'arrête dès qu'une
 * seule équipe vit). Une invocation d'un vivant, ou d'invocateur inconnu, reste.
 */
function wins(facts: StateFacts, a: SimEnemy, b?: SimEnemy): boolean {
	const ofA = facts.summons.get(a.enemy.id)
	if (b === undefined) return 1 + (ofA?.length ?? 0) === facts.alive
	const ofB = facts.summons.get(b.enemy.id)
	if (ofB?.includes(a.enemy.id)) return 1 + ofB.length === facts.alive
	if (ofA?.includes(b.enemy.id)) return 1 + ofA.length === facts.alive
	return 2 + (ofA?.length ?? 0) + (ofB?.length ?? 0) === facts.alive
}

/**
 * `danger` sans la part de `enemy` tué ni celle de ses invocations (`StateFacts.summons`) ; `before` : cible déjà tuée dans le même tour
 * (suite), dont la part et celle de ses invocations sont déjà retirées.
 */
function withoutFallen(env: BeamEnv, facts: StateFacts, danger: number, cell: Cell, k: number, enemy: SimEnemy, before?: SimEnemy): number {
	const id = enemy.enemy.id
	const prior = before === undefined ? undefined : facts.summons.get(before.enemy.id)
	if (prior?.includes(id)) return danger
	danger = withoutPart(env, danger, cell, id, k, facts.enemies, facts.healing)
	const summons = facts.summons.get(id)
	if (summons !== undefined) {
		for (const summon of summons) {
			if (summon !== before?.enemy.id && !prior?.includes(summon)) danger = withoutPart(env, danger, cell, summon, k, facts.enemies, facts.healing)
		}
	}
	return danger
}

/**
 * Le moteur tue les invocations d'une entité qui meurt (`Entity.die`) : PV à 0 dans `lives` (même rang que `enemies`) pour chaque ennemi
 * vivant dont un invocateur connu de l'état est mort. Rien sans invocateur connu (`BeamEnv.summoners`).
 */
function killSummonsOfDead(env: BeamEnv, enemies: readonly SimEnemy[], lives: number[]): void {
	const summoners = env.summoners
	if (summoners === undefined || summoners.size === 0) return
	for (let i = 0; i < enemies.length; i++) {
		if (!(lives[i]! > 0)) continue
		let id = enemies[i]!.enemy.id
		for (let up = summoners.get(id), n = 0; up !== undefined && n < enemies.length; up = summoners.get(id), n++) {
			const j = enemies.findIndex((enemy) => enemy.enemy.id === up)
			if (j >= 0 && !(lives[j]! > 0)) { lives[i] = 0; break }
			id = up
		}
	}
}

/**
 * `danger` sans la part de l'ennemi `enemyId` sur la case (`BeamEnv.partAt`), plancher 0 ; inchangé sans part. Ennemi de `healing` : sa
 * part déjà réduite par son soin (`healCut`) est seule retirée.
 */
function withoutPart(
	env: BeamEnv, danger: number, cell: Cell, enemyId: number, k: number, enemies: readonly SimEnemy[], healing: readonly number[] = NO_DEAD
): number {
	let part = env.partAt === undefined ? 0 : env.partAt(cell, enemyId, k, enemies)
	if (part > 0 && healing.length > 0 && healing.includes(enemyId)) part -= healCut(env, cell, enemyId, k, enemies)
	return part > 0 ? Math.max(0, danger - part) : danger
}

/** Borne sûre d'une déduction : mes boucliers retirés une fois du danger total de la case (la létalité la garde ; `shieldCredit` du repli gelé). */
function boundExposure(danger: number, absolute: number, relative: number): number {
	return danger - Math.min(danger, absolute + danger * relative / 100)
}

/**
 * Danger exposé sous mes boucliers (`absolute`, `relative` % plafonné à 100). Moteur (`EffectDamage`) : chaque coup perd le relatif puis
 * l'absolu, plancher 0 ; le poison passe. Pour chaque ennemi de la case dont le plan retenu donne ses coups (`BeamEnv.partsAt`) et qui
 * n'est pas retiré (`removed` : morts de l'état, cibles tuées sans gagner, leurs invocations) : Σ coups × max(0, valeur × (1 − (relatif −
 * vulnérabilité) / 100) − (absolu − vulnérabilité absolue)) ; le reste du danger (coffres, coups inconnus) garde la borne d'une déduction.
 * Minorant : sous bouclier, l'ennemi peut préférer un autre plan à gros coups ; la létalité lit donc `boundExposure`. Null si aucun coup
 * n'est connu sur la case : la borne seule vaut alors. Soigneur de `paying` (il paie son soin, tours simulés : `healCut` a réduit sa part
 * dans `danger`) : sa part et ses coups sont ceux de son plan à PT réduits (`BeamEnv.healingAt`), pas ceux de la carte.
 */
function shieldedExposure(
	env: BeamEnv, cell: Cell, k: number, enemies: readonly SimEnemy[], danger: number, removed: readonly number[], absolute: number,
	relative: number, paying: readonly number[] = NO_DEAD
): number | null {
	// Morts retirés : les parts des survivants relues sans leurs corps (`BeamEnv.freedAt`), sinon celles de la carte.
	const parts = (removed.length === 0 ? undefined : env.freedAt?.(cell, k, removed, enemies)?.parts) ?? env.partsAt?.(cell, k, enemies)
	if (parts === undefined || parts.length === 0) return null
	let known = 0
	let exposed = 0
	for (const part of parts) {
		if (removed.includes(part.enemyId)) continue
		// Même part que `healCut` : celle du plan à PT réduits quand elle est plus petite que celle de la carte.
		const paid = k > 0 && paying.length > 0 && env.healingAt !== undefined && paying.includes(part.enemyId)
			? env.healingAt(cell, part.enemyId, k, enemies) : null
		const reduced = paid !== null && paid.damage < part.damage ? paid : null
		const hits = reduced === null ? part.hits : reduced.hits
		if (hits === undefined) continue
		known += reduced === null ? part.damage : reduced.damage
		for (const hit of hits) {
			exposed += hit.count * (!hit.shielded ? hit.amount
				: Math.max(0, hit.amount * (1 - (relative - (hit.relative ?? 0)) / 100) - (absolute - (hit.absolute ?? 0))))
		}
	}
	if (known === 0) return null
	const felt = exposed + boundExposure(Math.max(0, danger - known), absolute, relative)
	// Sous des boucliers positifs, jamais plus que le danger ; une vulnérabilité sur moi (bouclier négatif) l'augmente.
	return absolute >= 0 && relative >= 0 ? Math.min(danger, felt) : felt
}

/**
 * Effets de mes tirs du plan sur moi (`CombatBook.selfHurtOf`), dans l'ordre joué (`TacticalExecution.ts`) : puces du combo, ses tirs
 * d'arme, puis ceux de la suite ; force et chance de critique du tour (variante comprise), mes PV `life` (mon soin lancé compris) et mes
 * boucliers du tour (`absolute`, `relative`). Null si aucun item du plan n'a d'effet sur moi (`BookItem.onMe`).
 */
function hurtOf(env: BeamEnv, p: Plan, life: number, absolute: number, relative: number): ReturnType<typeof selfHurtOf> | null {
	const items = env.catalog.book.items
	const casts: number[] = []
	let hurts = false
	for (const combo of p.follow === undefined ? [p.combo] : [p.combo, p.follow.combo]) {
		for (const index of combo.items) if (!items[index]!.isWeapon) { casts.push(index); hurts ||= items[index]!.onMe !== undefined }
		for (const index of combo.items) if (items[index]!.isWeapon) { casts.push(index); hurts ||= items[index]!.onMe !== undefined }
	}
	if (!hurts) return null
	let force = env.catalog.base.strength
	let agility = env.catalog.base.agility
	for (const buff of [...p.state.buffs, ...p.variant.buffs]) {
		if (buff.stat === "strength") force += buff.value
		else if (buff.stat === "agility") agility += buff.value
	}
	return selfHurtOf(items, casts, { strength: force, magic: env.catalog.base.magic, critical: criticalChanceOf(agility) }, life, { absolute, relative })
}

/** Le combo a-t-il un item qui agit sur moi (`BookItem.onMe`) ? Faux sans un tel item au livre (`CombatBook.hurtsMe`). */
function hurtsMe(env: BeamEnv, combo: Combo): boolean {
	const book = env.catalog.book
	return book.hurtsMe && combo.items.some((index) => book.items[index]!.onMe !== undefined)
}

const NO_BODIES: readonly FriendBody[] = []
/** Entités amies de l'état (`BeamEnv.friends`), mémoïsées par état. */
const bodiesMemo = new WeakMap<SimState, readonly FriendBody[]>()

/**
 * Entités amies que mes coups de zone peuvent toucher à l'état `state` : celles du tour réel (`BeamEnv.friends`), un de mes bulbes à sa case
 * simulée (`state.bulbs`), plus mes bulbes invoqués dans l'enchaînement (`id` -1 : sans bouclier, au prix de leur valeur à l'invocation,
 * `SimBulb.price`). Les poireaux alliés restent à leur case du tour réel (le faisceau ne les déplace pas).
 */
function bodiesOf(env: BeamEnv, state: SimState): readonly FriendBody[] {
	const friends = env.friends
	if (friends === undefined) return NO_BODIES
	if (state.bulbs.length === 0) return friends.bodies
	const known = bodiesMemo.get(state)
	if (known !== undefined) return known
	const moved = new Map<number, Cell>()
	for (const bulb of state.bulbs) if (bulb.id >= 0) moved.set(bulb.id, bulb.cell)
	const list = friends.bodies.map((body) => { const cell = moved.get(body.id); return cell === undefined || cell === body.cell ? body : { ...body, cell } })
	for (const bulb of state.bulbs) {
		if (bulb.id < 0) list.push({ id: -1, cell: bulb.cell, summoned: true, life: bulb.life, shield: { relative: 0, absolute: 0 }, price: bulb.price ?? 0 })
	}
	bodiesMemo.set(state, list)
	return list
}

/** Lancers d'un combo dans l'ordre joué (`TacticalExecution.ts`) : puces, puis tirs d'arme. */
function playedOf(items: readonly BookItem[], combo: Combo): number[] {
	const casts: number[] = []
	for (const index of combo.items) if (!items[index]!.isWeapon) casts.push(index)
	for (const index of combo.items) if (items[index]!.isWeapon) casts.push(index)
	return casts
}

/**
 * PV que les coups de zone du plan (combo sur la cible, puis la suite sur la sienne) retirent à mes entités amies et leur prix en points
 * (`FriendlyFire.lossOf`) : zone centrée sur la case simulée de chaque cible, force, magie et chance de critique du tour (variante comprise),
 * mes PV du tour (dégâts selon mes PV), nombre de cibles de la zone (coup multiplié, `countsOf`). Null sans PV retiré.
 */
function friendlyOf(env: BeamEnv, p: Plan): { readonly hurt: number; readonly loss: number } | null {
	const bodies = bodiesOf(env, p.state)
	if (bodies.length === 0) return null
	const { fire } = env.friends!
	const items = env.catalog.book.items
	const fires = (combo: Combo): boolean => castsAny(combo, fire.bits)
	const follow = p.follow
	if (!fires(p.combo) && (follow === undefined || !fires(follow.combo))) return null
	const shots: ZoneShot[] = []
	const shotOf = (target: SimEnemy, combo: Combo): ZoneShot => {
		const counts = env.catalog.book.multiplies ? countsOf(env, p.state, target) : null
		return { center: target.cell, casts: playedOf(items, combo), ...(counts === null ? {} : { counts }) }
	}
	if (fires(p.combo)) shots.push(shotOf(p.target!, p.combo))
	if (follow !== undefined && fires(follow.combo)) shots.push(shotOf(follow.target, follow.combo))
	let force = env.catalog.base.strength
	let agility = env.catalog.base.agility
	for (const buff of [...p.state.buffs, ...p.variant.buffs]) {
		if (buff.stat === "strength") force += buff.value
		else if (buff.stat === "agility") agility += buff.value
	}
	const lost = fire.lossOf(shots, bodies, { strength: force, magic: env.catalog.base.magic, critical: criticalChanceOf(agility), life: p.state.life })
	return lost.hurt > 0 ? lost : null
}

/** Le combo lance-t-il un item de `bits` ? */
function castsAny(combo: Combo, bits: number): boolean {
	return bits !== 0 && combo.items.some((index) => (bits & (1 << index)) !== 0)
}

/** `enemy` et ses invocations (`StateFacts.summons`) : ce qu'une mise à mort retire du danger. */
function fallenWith(facts: StateFacts, enemy: SimEnemy): readonly number[] {
	const summons = facts.summons.get(enemy.enemy.id)
	return summons === undefined ? [enemy.enemy.id] : [enemy.enemy.id, ...summons]
}

/**
 * Danger de la case dans l'état simulé : `dangerAt` sans la part des ennemis morts (`facts.dead`), plus ce que leurs corps libèrent pour les
 * survivants (`freedGain`) et, aux tours simulés, moins ce que le soin des soigneurs blessés leur prend (`facts.healing`, `healCut`) ; rien
 * de plus sans mort ni soigneur blessé.
 */
function stateDanger(env: BeamEnv, facts: StateFacts, cell: Cell, k: number): number {
	const { enemies } = facts
	let danger = env.dangerAt(cell, k, enemies)
	for (const id of facts.dead) danger = withoutPart(env, danger, cell, id, k, enemies)
	// Leurs corps ne bouchent plus les chemins ni la vue des survivants (fiche 210).
	if (facts.dead.length > 0) danger += freedGain(env, cell, k, facts.dead, enemies)
	if (facts.healing.length > 0 && k > 0) for (const id of facts.healing) danger = Math.max(0, danger - healCut(env, cell, id, k, enemies))
	return danger
}

/**
 * Danger de la case que le soin de l'ennemi `id` lui retire au tour simulé `k` : sa part de la carte moins sa part quand il paie son soin
 * avant de tirer (`BeamEnv.healingAt`), plancher 0. Le soin simulé et ce retrait reposent sur la même hypothèse (`nextState` : il se
 * soigne, vivant et blessé après mon tour). 0 au tour réel (k = 0 : la carte du tour reste un majorant, il peut tirer de tous ses PT) ou
 * sans relecture.
 */
function healCut(env: BeamEnv, cell: Cell, id: number, k: number, enemies: readonly SimEnemy[]): number {
	if (k === 0 || env.healingAt === undefined) return 0
	const healing = env.healingAt(cell, id, k, enemies)
	if (healing === null) return 0
	const part = env.partAt === undefined ? 0 : env.partAt(cell, id, k, enemies)
	return Math.max(0, part - healing.damage)
}

/**
 * Soigneur (`BeamEnv.healers`) à PV pleins dans l'état que mon tour laisse vivant et blessé (`left` PV quand il se soigne : vie moins
 * `blowOf.before`, mes dégâts directs et le 1er tick de mon poison, comme `nextState`) : il se soignera après mon tour comme ceux de
 * `StateFacts.healing`, sa part baisse (`healCut`). Faux au tour réel.
 */
function hurtHealer(env: BeamEnv, facts: StateFacts, enemy: SimEnemy, left: number, k: number): boolean {
	if (k === 0 || env.healers === undefined) return false
	const max = env.healers.get(enemy.enemy.id)
	return max !== undefined && left > 0 && left < max && !facts.healing.includes(enemy.enemy.id)
}

/** Soigneurs à PV pleins que le plan blesse sans les tuer (`hurtHealer`) : sa cible, et celle de la suite. Même calcul que `stepOf`. */
function hurtHealersOf(env: BeamEnv, facts: StateFacts, p: Plan): readonly number[] {
	if (env.healers === undefined || p.k === 0 || p.target === null) return NO_DEAD
	let ids: number[] | null = null
	if (hurtHealer(env, facts, p.target, p.target.life - blowOf(p.target, p.combo, p.net).before, p.k)) (ids ??= []).push(p.target.enemy.id)
	const follow = p.follow
	if (follow !== undefined && hurtHealer(env, facts, follow.target, follow.target.life - blowOf(follow.target, follow.combo, follow.net).before, p.k)) {
		(ids ??= []).push(follow.target.enemy.id)
	}
	return ids ?? NO_DEAD
}

/**
 * Soigneurs vivants et blessés après mon tour, d'après les PV `lives` (même rang que `enemies`) : ceux qui se soignent à la phase adverse
 * (tour d'un bulbe, case d'invocation). Aucun au tour réel.
 */
function healingAfter(env: BeamEnv, enemies: readonly SimEnemy[], lives: readonly number[], k: number): readonly number[] {
	const healers = env.healers
	if (k === 0 || healers === undefined) return NO_DEAD
	let ids: number[] | null = null
	for (let i = 0; i < enemies.length; i++) {
		const max = healers.get(enemies[i]!.enemy.id)
		if (max !== undefined && lives[i]! > 0 && lives[i]! < max) (ids ??= []).push(enemies[i]!.enemy.id)
	}
	return ids ?? NO_DEAD
}

/**
 * Cibles tuées SANS gagner : mise à mort sûre (marge `KILL_MARGIN`, la même que pour la victoire) de la cible quand elle n'est pas le
 * dernier vivant, et de la cible de la suite (`Plan.follow`), avec leurs invocations. Rend leurs identifiants (leur part du danger de ma
 * case finale est retirée : un mort ne frappe plus) ; aucun si le tour gagne (`wins`) ou ne tue personne. Même règle que `stepOf`.
 */
function finishedOf(p: Plan, facts: StateFacts): readonly number[] {
	if (p.target === null) return NO_DEAD
	// Mort avant de jouer (`blowOf.before`) : direct et 1er tick de poison.
	const sure = blowOf(p.target, p.combo, p.net).before >= p.target.life * KILL_MARGIN
	const follow = p.follow
	const followSure = follow !== undefined && blowOf(follow.target, follow.combo, follow.net).before >= follow.target.life * KILL_MARGIN
	if (sure && (follow === undefined ? wins(facts, p.target) : followSure && wins(facts, p.target, follow.target))) return NO_DEAD
	const ids: number[] = []
	const fall = (enemy: SimEnemy): void => {
		for (const id of [enemy.enemy.id, ...facts.summons.get(enemy.enemy.id) ?? NO_DEAD]) if (!ids.includes(id)) ids.push(id)
	}
	if (sure) fall(p.target)
	if (followSure) fall(follow!.target)
	return ids.length === 0 ? NO_DEAD : ids
}

/**
 * Termes de la case finale d'un candidat noté sans étape (`expandTurn`, tours simulés), comme `stepOf` : danger, crédit de mes boucliers et
 * exposé jugé (coup par coup, `shieldedExposure`, sinon la borne), exposé borné d'une déduction (`boundExposure`) et létalité lue sur lui.
 */
interface CellTerms {
	readonly danger: number
	readonly credit: number
	readonly exposed: number
	readonly judged: number
	readonly lethal: boolean
	/** Perte attendue de l'exposé coup par coup à la fraction de la case, avant le plafond de mes PV (`TurnOutcome.lossCap`, fiche 131). */
	readonly loss: number
}

/** Ce qui ne dépend que de la case finale : lu une fois par case au lieu d'une fois par candidat. */
interface CellView {
	readonly facts: StateFacts
	/** Danger de la case dans l'état (`stateDanger`), AVANT la mise à mort de l'étape : `stepOf` retire la part de la cible qu'elle tue. */
	readonly danger: number
	/** Distance à vol d'oiseau à l'ennemi vivant le plus proche depuis la case finale (`nearestAlive`) ; null sans ennemi vivant. */
	readonly distance: number | null
	/** Progrès de la case finale (`progressOf`). */
	readonly progress: number
	/** Début de `TurnStep.key` : `finalCell:shotCell:`. */
	readonly prefix: string
}

/** Plafond de mon soin crédité à cet état (`SimState.unhealed`) : à l'état de départ, mes PV manquants. */
function unhealedOf(env: BeamEnv, state: SimState): number {
	return state.unhealed ?? Math.max(0, env.me.maxLife - state.life)
}

/**
 * Coût de mort d'une étape mortelle depuis `state`, `excess` : ce que l'exposition dépasse ma limite létale. Sans prix de ma vie (un poireau) :
 * `deathCost` à chaque tour mortel. Ma vie a un prix (un bulbe, `BeamEnv.death`, fiche 132) : compté au premier tour mortel de l'enchaînement,
 * rien aux suivants (`SimState.alive` posé : ils sont déjà pesés par la chance d'être encore en vie).
 */
function deathOf(env: BeamEnv, state: SimState, excess: number): number {
	return env.death === undefined ? deathCost(env.objective, excess) : state.alive === undefined ? deathCost(env.objective, excess, env.death) : 0
}

function stepOf(env: BeamEnv, p: Plan, view?: CellView, groupName?: string): TurnStep {
	const { state, variant } = p
	const facts = view === undefined ? factsOf(env, state) : view.facts
	const cellDanger = view === undefined ? stateDanger(env, facts, p.finalCell, p.k) : view.danger
	const follow = p.follow
	// Mise à mort et victoire lues sur ce que la cible perd avant de jouer (`blowOf.before` : un poison ne retire rien au lancer).
	const blow = p.target === null ? null : blowOf(p.target, p.combo, p.net)
	const followBlow = follow === undefined ? null : blowOf(follow.target, follow.combo, follow.net)
	const sure = blow !== null && blow.before >= p.target!.life * KILL_MARGIN
	const followSure = followBlow !== null && followBlow.before >= follow!.target.life * KILL_MARGIN
	// Tour gagné : la cible (et celle de la suite) meurt avec la marge et aucun autre vivant ne reste, hors de leurs invocations (`wins`).
	const won = sure && (follow === undefined ? wins(facts, p.target!) : followSure && wins(facts, p.target!, follow.target))
	// Cible (et cible de la suite) tuée sans gagner : sa part et celle de ses invocations quittent le danger de ma case finale
	// (exposition, boucliers, létalité, PV du tour suivant). Même règle que `finishedOf`.
	let danger = cellDanger
	// Soigneurs qui paient leur soin après mon tour : blessés dans l'état, et ceux à PV pleins que l'étape blesse sans les tuer.
	let paying = facts.healing
	const fallen = won ? NO_DEAD : finishedOf(p, facts)
	if (!won) {
		if (sure) danger = withoutFallen(env, facts, danger, p.finalCell, p.k, p.target!)
		if (followSure) danger = withoutFallen(env, facts, danger, p.finalCell, p.k, follow!.target, sure ? p.target! : undefined)
		// Leurs corps ne bouchent plus les chemins ni la vue des survivants (fiche 210).
		danger = withFreed(env, facts, danger, p.finalCell, p.k, fallen)
		// Soigneur à PV pleins que l'étape blesse sans le tuer : il se soignera, sa part baisse comme celle des soigneurs blessés.
		if (env.healers !== undefined) {
			const hurt = hurtHealersOf(env, facts, p)
			for (const id of hurt) danger = Math.max(0, danger - healCut(env, p.finalCell, id, p.k, facts.enemies))
			if (hurt.length > 0) paying = [...paying, ...hurt]
		}
	}
	let heal = 0
	let allyHeal = 0
	let allyBoost = 0
	let absolute: number
	let relative: number
	let supportCost = 0
	let supportMask = 0
	let cast: ShieldBuff[] | null = null
	// Boucliers actifs encore là après mes relances (`state.shields` sans ceux qu'une relance non cumulable remplace).
	let active: readonly ShieldBuff[] = state.shields
	if (p.allyAid !== undefined) {
		const aid = p.allyAid
		if (aid.kind === "heal") {
			// Sagesse du tour comme pour mon soin.
			allyHeal = Math.min(aid.ally.missing, aid.heal * (1 + wisdomOf(env, state, variant) / 100))
		} else allyBoost = aid.boost
		supportCost += aid.cost
		supportMask |= 1 << env.catalog.chipIndex.get(aid.chip)!
	}
	if (p.supports.length === 0) {
		// Sans soin ni bouclier lancé : seuls les boucliers actifs comptent (somme déjà faite pour l'état).
		absolute = facts.absolute
		relative = Math.min(100, facts.relative)
	} else {
		absolute = 0
		relative = 0
		cast = []
		// Résistance et sagesse du tour : base + boosts actifs + boosts lancés CE tour (ils partent avant les soins et boucliers).
		let resistance = env.catalog.base.resistance
		for (const buff of state.buffs) if (buff.stat === "resistance") resistance += buff.value
		for (const buff of variant.buffs) if (buff.stat === "resistance") resistance += buff.value
		const wisdom = wisdomOf(env, state, variant)
		// Relance d'une puce dont le bouclier est encore sur moi (moteur `Effect.createEffect`) : non cumulable, il remplace l'effet de la
		// même puce ; cumulable, il s'y ajoute ; non remplaçable, il n'est pas posé.
		active = state.shields
		for (const support of p.supports) {
			heal += support.heal * (1 + wisdom / 100)
			if (support.shields) {
				const id = support.chip.id
				const posed = active.some((shield) => shield.item === id)
				if (!(support.locked && posed)) {
					if (posed && !support.stacks) active = active.filter((shield) => shield.item !== id)
					const scaled = support.absolute * (1 + resistance / 100)
					absolute += scaled
					relative += support.relative
					cast.push({ absolute: scaled, relative: support.relative, turns: support.turns, item: id })
				}
			}
			supportCost += support.cost
			supportMask |= 1 << env.catalog.chipIndex.get(support.chip)!
		}
		heal = Math.min(Math.max(0, env.me.maxLife - state.life), heal)
		for (const shield of active) { absolute += shield.absolute; relative += shield.relative }
		relative = Math.min(100, relative)
	}
	// Effets de mes tirs sur moi (`BookItem.onMe`, après mon soin et sous mes boucliers du tour) : dégâts sûrs (`TurnOutcome.self`) et
	// vulnérabilité posée sur moi, qui me couvre pendant la phase adverse (moteur : bouclier négatif).
	const hurt = env.catalog.book.hurtsMe ? hurtOf(env, p, Math.min(env.me.maxLife, state.life + heal), absolute, relative) : null
	const self = hurt === null ? 0 : hurt.damage
	// Mes coups de zone sur mes entités amies (fiche 128) : une perte sûre, à leur prix (`FriendBody.price`).
	const friends = env.friends
	const friendly = friends === undefined || p.target === null || (state.bulbs.length === 0 && friends.bodies.length === 0) ? null : friendlyOf(env, p)
	// Vol de vie de mes coups directs, plafonné avec mon soin à mes PV manquants.
	if (blow !== null) {
		const wisdom = wisdomOf(env, state, variant)
		const steal = stealOf(blow, p.target, wisdom) + stealOf(followBlow, follow?.target, wisdom)
		if (steal > 0) heal = Math.min(Math.max(0, env.me.maxLife - state.life), heal + steal)
	}
	// Dégâts utiles : chaque cible plafonnée par ses PV ; la prime de mise à mort ne porte que sur les cibles tuées (`TurnOutcome.killed`).
	// Soin ennemi simulé : les dégâts retirent d'abord les PV regagnés (`SimEnemy.regained`), sans crédit ni prime (`TurnOutcome.regained`).
	const first = blow === null ? 0 : blow.damage
	const second = followBlow === null ? 0 : followBlow.damage
	const damage = follow === undefined ? first : first + second
	const kills = blow !== null && blow.before >= p.target!.life
	const followKills = followBlow !== null && followBlow.before >= follow!.target.life
	const regained = !facts.regaining ? 0
		: (p.target === null ? 0 : eatenOf(p.target, first)) + (follow === undefined ? 0 : eatenOf(follow.target, second))
	// Objectif du bulbe (fiche 308), tour joué seulement : crédit de l'action demandée, compté une fois de plus au poids de l'ordre.
	const order = env.order
	const ordered = order === undefined || p.k !== 0 ? 0
		: order.kind === "attack" ? (p.target !== null && p.target.enemy.id === order.target ? first - (facts.regaining ? eatenOf(p.target, first) : 0) : 0)
		: p.allyAid !== undefined && p.allyAid.kind === order.kind && p.allyAid.ally.entity.id === order.target ? (order.kind === "heal" ? allyHeal : allyBoost) : 0
	// Mes boucliers : retirés coup par coup des plans retenus par la carte (`shieldedExposure` ; plan à PT réduits d'un soigneur qui paie
	// son soin, comme son danger) pour le score et mes PV simulés ; la létalité garde la borne d'une déduction (`bound`), sûre tant que la
	// carte n'optimise pas le plan ennemi sous mon bouclier.
	const bounded = Math.min(danger, absolute + danger * relative / 100)
	let bound = won ? 0 : danger - bounded
	const felt = won || (absolute === 0 && relative === 0) ? null
		: shieldedExposure(env, p.finalCell, p.k, facts.enemies, danger, [...facts.dead, ...fallen], absolute, relative, paying)
	let exposed = felt ?? bound
	const credit = felt === null ? bounded : danger - felt
	// Ma vulnérabilité (`hurt`) relève l'exposition, coup par coup, et la borne létale (au moins l'exposition) ; le crédit de mes boucliers reste.
	if (!won && hurt !== null && (hurt.absolute !== 0 || hurt.relative !== 0)) {
		const weakAbsolute = absolute - hurt.absolute
		const weakRelative = relative - hurt.relative
		const weakBound = boundExposure(danger, weakAbsolute, weakRelative)
		exposed = shieldedExposure(env, p.finalCell, p.k, facts.enemies, danger, [...facts.dead, ...fallen], weakAbsolute, weakRelative, paying) ?? weakBound
		bound = Math.max(weakBound, exposed)
	}
	// Moteur : un bouclier est une statistique, retirée de chaque coup, jamais consommée : actifs puis lancés ce tour, valeurs entières ; ma
	// vulnérabilité y entre en bouclier négatif, pour sa durée.
	const kept: readonly ShieldBuff[] = cast === null ? state.shields : [...active, ...cast]
	const shields: readonly ShieldBuff[] = hurt === null ? kept
		: [...kept, ...hurt.marks.map((mark) => ({ absolute: -mark.absolute, relative: -mark.relative, turns: mark.turns }))]
	const progress = view === undefined ? progressOf(walkOf(env, state, p.k), state, p.finalCell) : view.progress
	const distance = view === undefined ? nearestAlive(state.enemies, p.finalCell)?.distance ?? null : view.distance
	// Fraction de la perte attendue de la case finale (fiche 116) : celle des ennemis qui la menacent encore (sans les morts de l'état ni les
	// cibles tuées) ; sans fraction apprise, celle de l'objectif.
	const rate = won || env.lossRateAt === undefined ? undefined
		: env.lossRateAt(p.finalCell, p.k, facts.enemies, fallen.length === 0 ? facts.dead : [...facts.dead, ...fallen])
	// Perte attendue (fiche 131) : au plus mes PV à la fin de mon tour (`standing`), le reste est la mort (`TurnOutcome.lossCap`).
	const standing = Math.max(0, state.life + heal - self)
	const loss = env.objective.expectedLoss(exposed, rate)
	const capped = loss > standing
	// Invocation (dernière action) : valeur moyenne du bulbe sur mes PV après mon soin ; sans case valide, ou si le tour gagne (le bulbe ne
	// sert plus), pas d'invocation (`bestSummon` écarte l'étape).
	const summon = p.summon === undefined || won ? null : summonOf(env, p, p.target === null ? 0 : Math.max(0, p.target.life - first), heal - self,
		follow === undefined ? 0 : Math.max(0, follow.target.life - second), capped ? standing : loss)
	const tpUsed = p.combo.tp + (follow === undefined ? 0 : follow.combo.tp) + variant.cost + supportCost + (summon === null ? 0 : summon.chip.cost)
	// Duel (AGGRESSIVE) : limite létale élargie, jamais sous le seuil de PV des boosts ni à 2 x mes PV ou plus. Mes tirs qui me blessent
	// (`self`) la baissent ; s'ils me tuent, le tour est mortel, même gagné (les deux camps meurent).
	const duel = facts.duel
	const limit = (state.life + heal - self) * (duel === null ? 1 : duel.accept)
	const lethal = won ? self > 0 && self >= state.life + heal
		: bound >= limit || (duel !== null && duel.accept > 1 && bound >= STANDOFF_NEVER_EXPOSED * state.life)
	// Soin crédité : seulement sur les PV manquants au tour réel que l'enchaînement ne m'a pas rendus (fiche 130) ; `heal` reste ce que l'état regagne.
	let outcome: TurnOutcome = {
		damage, heal: Math.min(heal, unhealedOf(env, state)), shield: won ? 0 : credit, exposed, ...(rate === undefined ? {} : { rate }),
		...(capped ? { lossCap: standing } : {}), kills: kills || followKills, won,
		progress, tpSpent: tpUsed, boostsCast: variant.boosts.length,
		...(allyHeal > 0 ? { allyHeal } : {}), ...(allyBoost > 0 ? { allyBoost } : {}), ...(ordered > 0 ? { ordered } : {}),
		...(follow === undefined ? {} : { killed: (kills ? first : 0) + (followKills ? second : 0) }),
		...(regained > 0 ? {
			regained, ...(kills || followKills ? {
				killed: (kills ? first - (p.target!.regained ?? 0) : 0) + (followKills ? second - (follow!.target.regained ?? 0) : 0)
			} : {})
		} : {})
	}
	if (self > 0) outcome = { ...outcome, self }
	if (friendly !== null) outcome = { ...outcome, allyHurt: friendly.hurt, allyLoss: friendly.loss }
	// Jet minimal : seulement pour une étape gagnante du tour joué, la seule que `betterWin` départage par lui.
	const certain = won && p.k === 0 && minRollKills(env, p)
	const judged = duel !== null && duel.riskScale !== 1
		? { ...outcome, exposed: exposed * duel.riskScale, ...(capped ? { lossCap: standing * duel.riskScale } : {}) } : outcome
	// La valeur moyenne du bulbe invoqué (mes poids, `summonValue`) s'ajoute au score : ni progrès ni victoire par elle (le danger de ma case reste exposé).
	let score = env.objective.score(judged) - (lethal ? deathOf(env, state, bound - limit) : 0) + (summon?.value.total ?? 0)
	if (self > 0) score -= env.objective.sureLoss(self)
	if (friendly !== null) score -= friendly.loss
	// Coups de zone ennemis sur ma case finale qui toucheraient mes entités amies (fiche 308) : leur perte attendue, au tour joué.
	if (env.collateral !== undefined && p.k === 0 && !won) score -= env.collateral(p.finalCell)
	// Nom du groupe : (cible, combo) puis, avec une suite, (cible de la suite, son combo) ; même nom que `followOf` sans soutien.
	const actions = groupName ?? `${p.target?.enemy.id ?? "-"}:${signatureOf(p.combo)}:${p.variantIdx}:${supportMask}` +
		(p.allyAid === undefined ? "" : `:a${p.allyAid.ally.entity.id}`) +
		(follow === undefined ? "" : `>${follow.target.enemy.id}:${signatureOf(follow.combo)}`)
	const group = summon === null ? actions : `${actions}:S${p.summon!.option.chipIdx}`
	const cells = view === undefined ? `${p.finalCell.id}:${p.shotCell.id}:` : view.prefix
	return {
		target: p.target, shotCell: p.shotCell, finalCell: p.finalCell, beforeMp: p.beforeMp, afterMp: p.afterMp, combo: p.combo, net: p.net,
		boosts: variant.boosts, supports: p.supports, allyAid: p.allyAid ?? null, shields, tpGain: variant.tpGain, tpUsed, danger, cellDanger, outcome, restored: heal,
		retreat: distance !== null && distance > p.startDistance, certain, lethal, limit, score, fleePenalty: 0,
		idleCredit: p.combo.items.length === 0 ? p.idleCredit : 0,
		key: summon === null ? cells + group : `${cells}${group}@${summon.cell.id}`, group, plan: p, summon,
		follow: follow === undefined ? null : { target: follow.target, combo: follow.combo, net: follow.net, damage: second }
	}
}

/**
 * Plus petit jet d'un combo sur `target` (moteur, `EffectDamage`) : par lancer, chaque feature DAMAGE à sa valeur minimale
 * (`BookItem.lows`, facteur d'éclaboussure compris) × (1 + max(0, force) / 100), sans critique, boucliers de la cible retirés à chaque
 * coup (relatif plafonné à 100 puis absolu, plancher 0 ; négatifs : vulnérabilité, chaque coup gagne), arrondi. Un poison pur n'inflige
 * rien ce tour : 0. Un tir d'arme lit aussi le bonus de force au jet minimal de ses tirs d'avant (`BookItem.self`, ordre du combo) ; les
 * puces, lancées avant les tirs, ne le lisent pas.
 */
function minRollOf(env: BeamEnv, state: SimState, k: number, combo: Combo, target: SimEnemy, force: number): number {
	const view = targetOf(env, state, target, k)
	const items = view.summoned === true ? env.catalog.book.summonItems! : env.catalog.book.items
	const relative = Math.min(100, view.relative)
	const absolute = view.absolute
	let total = 0
	let gained = 0
	// Vulnérabilité que les lancers d'avant ont posée (valeur minimale, `PoseStep.low`) : ordre joué, puces puis armes.
	let posedRelative = 0
	let posedAbsolute = 0
	const order = env.catalog.book.posing === 0 ? combo.items
		: [...combo.items.filter((index) => !items[index]!.isWeapon), ...combo.items.filter((index) => items[index]!.isWeapon)]
	order.forEach((index, at) => {
		const item = items[index]!
		const factor = 1 + Math.max(0, item.isWeapon ? force + gained : force) / 100
		const first = order.indexOf(index) === at && ((view.posedItems ?? 0) & (1 << index)) === 0
		// Coup selon mes PV (`BookItem.life`) : mes PV du tour ; coup multiplié : × le nombre de cibles de sa zone (`Shield.counts`).
		item.lows.forEach((low, j) => {
			let own = 0
			let ownAbsolute = 0
			for (const step of item.poses ?? []) {
				if (step.at <= j && (step.stacks || first)) { if (step.kind === STEP_RELATIVE) own += step.low; else ownAbsolute += step.low }
			}
			const scale = (item.life?.[j] === true ? state.life / 100 : factor) * (item.multiplied?.[j] === true ? view.counts?.[index] ?? 1 : 1)
			const kept = 1 - Math.min(100, relative - posedRelative - own) / 100
			total += Math.round(Math.max(0, low * scale * kept - (absolute - posedAbsolute - ownAbsolute)))
		})
		for (const step of item.poses ?? []) {
			if (!(step.stacks || first)) continue
			if (step.kind === STEP_RELATIVE) posedRelative += step.low
			else posedAbsolute += step.low
		}
		// Non cumulable : seul le 1er tir de l'arme pose son bonus (les suivants le remplacent).
		if (item.self !== undefined && (item.self.stacks || order.indexOf(index) === at)) gained += item.self.low
	})
	return total
}

/**
 * Le jet minimal tue-t-il chaque cible du plan (la cible, et celle de la suite s'il y en a une) ? Force du tour : base, boosts actifs
 * et boosts lancés par la variante (`BoostItem.gain`, comme la table) ; la suite lit en plus le bonus des tirs sur la cible (jet minimal).
 */
function minRollKills(env: BeamEnv, p: Plan): boolean {
	if (p.target === null) return false
	let force = env.catalog.base.strength
	for (const buff of p.state.buffs) if (buff.stat === "strength") force += buff.value
	for (const buff of p.variant.buffs) if (buff.stat === "strength") force += buff.value
	return minRollOf(env, p.state, p.k, p.combo, p.target, force) >= p.target.life && (p.follow === undefined ||
		minRollOf(env, p.state, p.k, p.follow.combo, p.follow.target, force + selfGainOf(env.catalog.book.items, p.combo.items, true)) >= p.follow.target.life)
}

/** Boucliers de l'ennemi à mon tour simulé `k` (`BeamEnv.shieldAt` ; absente : lus sur l'entité, la même valeur à tous les tours). */
function enemyShieldAt(env: BeamEnv, enemy: Entity, k: number): Shield {
	return env.shieldAt === undefined ? { relative: enemy.relativeShield || 0, absolute: enemy.absoluteShield || 0 } : env.shieldAt(enemy, k)
}

/**
 * La cible `enemy` de l'état `state` au tour simulé `k` vue par la table (`Shield`) : ses boucliers de ce tour (`enemyShieldAt`, fiche 118) ;
 * si le livre distingue les sortes de cible, invocation ou non (`CombatBook.summonItems`) ; si un item du livre est multiplié par le nombre de
 * cibles, ce nombre pour chacun (`countsOf`).
 */
function targetOf(env: BeamEnv, state: SimState, enemy: SimEnemy, k: number): Shield {
	const book = env.catalog.book
	let shield: Shield = enemyShieldAt(env, enemy.enemy, k)
	// Vulnérabilités que j'ai posées aux tours simulés d'avant et qui couvrent ce tour (bouclier négatif) ; non cumulables : retenues par item.
	if (enemy.exposed !== undefined) {
		let relative = shield.relative
		let absolute = shield.absolute
		let posedItems = 0
		for (const mark of enemy.exposed) { relative -= mark.relative; absolute -= mark.absolute; if (!mark.stacks) posedItems |= 1 << mark.item }
		shield = { relative, absolute, ...(posedItems === 0 ? {} : { posedItems }) }
	}
	const summoned = book.summonItems !== undefined && enemy.enemy.summoned === true
	const counts = book.multiplies ? countsOf(env, state, enemy) : null
	return !summoned && counts === null ? shield : { ...shield, ...(summoned ? { summoned } : {}), ...(counts === null ? {} : { counts }) }
}

/**
 * Vulnérabilités sur `enemy` au début de mon tour simulé suivant (moteur : un effet perd un tour au début du tour de son lanceur, disparaît
 * à 0) : celles qu'il portait, un tour de moins, et celles que les lancers `casts` (indices de `items`, la liste de sa sorte) viennent de
 * poser (`BookItem.poses`, × critique espéré `critical` : cumulables, une par lancer ; sinon une par item, qui remplace la précédente). Seules
 * restent celles qui couvrent encore ce tour ; undefined s'il n'en reste aucune.
 */
function exposedAfter(enemy: SimEnemy, items: readonly BookItem[], casts: readonly number[], critical: number): readonly ExposedMark[] | undefined {
	if (enemy.exposed === undefined && !casts.some((index) => items[index]!.poses !== undefined)) return undefined
	const factor = 1 + (CRITICAL_FACTOR - 1) * critical
	const fresh: ExposedMark[] = []
	const placed = new Set<number>()
	for (const index of casts) {
		const poses = items[index]!.poses
		if (poses === undefined) continue
		for (const step of poses) {
			if (!step.stacks && placed.has(index)) continue
			const value = step.value * factor
			fresh.push({ item: index, relative: step.kind === STEP_RELATIVE ? value : 0, absolute: step.kind === STEP_RELATIVE ? 0 : value, turns: step.turns - 1, stacks: step.stacks })
		}
		placed.add(index)
	}
	const kept = (enemy.exposed ?? []).map((mark) => ({ ...mark, turns: mark.turns - 1 }))
		.filter((mark) => mark.stacks || !placed.has(mark.item))
	const marks = [...kept, ...fresh].filter((mark) => mark.turns > 0)
	return marks.length === 0 ? undefined : marks
}

/**
 * Nombre de cibles de chaque item multiplié du livre (`BookItem.multiplied`) lancé sur `enemy` (moteur `Attack.applyOnCell` : entités vivantes
 * de la zone que les cibles de la feature retiennent, `countsEntity`, `targetCount` côté carte), par indice : 1 (la cible) plus, dans la zone
 * centrée sur sa case (`areaOffsets`), les autres ennemis vivants de l'état à leur case simulée, mes poireaux alliés (case du tour réel) et
 * mes bulbes ; jamais moi (une puce qui me toucherait n'est pas lancée de si près, `selfRadius`). Plusieurs features multipliées : la plus
 * grande. Item d'éclaboussure (case visée voisine, choisie par paire de cases, `BookAim.ts`) et laser : 1, la cible seule (minorant). Null si
 * tous valent 1.
 */
function countsOf(env: BeamEnv, state: SimState, enemy: SimEnemy): readonly number[] | null {
	const items = env.catalog.book.items
	let counts: number[] | null = null
	const x = enemy.cell.x
	const y = enemy.cell.y
	items.forEach((item, index) => {
		if (item.multiplied === undefined || item.splash !== undefined || item.ref === undefined) return
		const offsets = areaOffsets(infoOf(item.ref).area)
		if (offsets.length === 0) return
		const inZone = (cell: Cell): boolean => offsets.some(([dx, dy]) => cell.x - x === dx && cell.y - y === dy)
		let best = 1
		for (const mask of multipliedTargets(item.ref, enemy.enemy.summoned === true)) {
			let count = 1
			for (const other of state.enemies) {
				if (other !== enemy && other.life > 0 && inZone(other.cell) && countsEntity(mask, false, other.enemy.summoned === true)) count++
			}
			for (const ally of env.allies ?? []) if (inZone(ally.cell) && countsEntity(mask, true, ally.entity.summoned === true)) count++
			for (const bulb of state.bulbs) if (inZone(bulb.cell) && countsEntity(mask, true, true)) count++
			best = Math.max(best, count)
		}
		if (best > 1) (counts ??= new Array<number>(items.length).fill(1))[index] = best
	})
	return counts
}

/**
 * Valeur pour moi (MES poids, `env.objective`) d'un tour d'un bulbe du terrain, comme si c'étaient mes actions : dégâts plafonnés et
 * prime de mise à mort, soin sur moi (poids du soin personnel), soin et boost d'un autre poireau allié (poids des alliés). Un boost sur
 * moi vaut par mes tours suivants (bonus ajouté à l'état simulé, `bulbsRound`), pas ici. Soin ennemi simulé, même règle que mes tours :
 * ses dégâts retirent d'abord les `left` PV regagnés qui restent à sa cible, sans crédit ni prime (`TurnOutcome.regained`).
 */
function bulbValue(env: BeamEnv, turn: BulbTurn, scene: BulbScene, left: number): number {
	let heal = 0
	let allyHeal = 0
	let allyBoost = 0
	for (const cast of turn.casts) {
		if (cast.ally === 0) heal += cast.heal
		else { allyHeal += cast.heal; allyBoost += cast.boost }
	}
	if (turn.damage === 0 && heal === 0 && allyHeal === 0 && allyBoost === 0) return 0
	const life = turn.target < 0 ? 0 : scene.foes[turn.target]!.life
	const kills = turn.target >= 0 && turn.damage > 0 && turn.damage >= life
	const regained = Math.min(turn.damage, left)
	return env.objective.score({
		damage: turn.damage, heal, shield: 0, exposed: 0, progress: 0, kills, won: false,
		tpSpent: 0, boostsCast: 0, ...(allyHeal > 0 ? { allyHeal } : {}), ...(allyBoost > 0 ? { allyBoost } : {}),
		...(regained > 0 ? { regained } : {}), ...(kills && regained > 0 ? { killed: turn.damage - regained } : {})
	})
}

/** Caractéristiques dont un boost d'allié a une valeur (`AllySupport.ts`) : un bulbe n'en boost pas une déjà boostée chez moi. */
const VALUED_BOOSTS: ReadonlySet<Buff["stat"]> = new Set(["strength", "tp", "agility"])

/**
 * Mes caractéristiques boostées au moment du tour de mes bulbes : bonus actifs de ce tour et boosts que je viens de lancer ; pas le bonus
 * d'une arme simulé (`Buff.item`), que le moteur cumule avec la protéine d'un bulbe.
 */
function boostedStats(active: readonly Buff[], cast: readonly { readonly stat: Buff["stat"] }[]): Set<Buff["stat"]> {
	const stats = new Set<Buff["stat"]>()
	for (const buff of active) if (buff.turns > 0 && buff.item === undefined) stats.add(buff.stat)
	for (const boost of cast) stats.add(boost.stat)
	return stats
}

/**
 * Ce que voit mon bulbe juste après mon tour `k` : ennemis aux PV `lives`, cible désignée (celle de mon tour si elle vit, sinon la
 * règle locale : l'ennemi vivant le plus proche de ma case finale, à égalité le plus petit id, `TeamOrders.ts`), danger de ma carte
 * sans la part des ennemis morts après mon tour (PV `lives` <= 0), moi d'abord (ma case finale, PV `leaderLife`, boosts `boosted`) puis, au tour 1 seulement, les autres poireaux alliés (`env.allies`,
 * PV manquants après mon soin d'allié et ceux déjà soignés par mes bulbes, `healed`).
 */
function sceneOf(
	env: BeamEnv, state: SimState, k: number, leaderCell: Cell, lives: readonly number[], targetIdx: number, leaderLife: number,
	boosted: ReadonlySet<Buff["stat"]>, aided: { readonly aid: AllyAid | null; readonly heal: number }, healed: ReadonlyMap<number, number>
): BulbScene {
	const summon = env.summon!
	// Boucliers de l'ennemi au tour `k` (fiche 118), comme ma table de ce tour ; mes vulnérabilités posées non (`SimEnemy.exposed` : pas mes bulbes).
	const foes = state.enemies.map((enemy, i): BulbFoe => ({ enemy: enemy.enemy, cell: enemy.cell, life: lives[i]!, shield: enemyShieldAt(env, enemy.enemy, k) }))
	let dead: number[] | null = null
	for (const foe of foes) if (!(foe.life > 0)) (dead ??= []).push(foe.enemy.id)
	let focus = targetIdx >= 0 && lives[targetIdx]! > 0 ? targetIdx : -1
	if (focus < 0) {
		let best = Number.POSITIVE_INFINITY
		foes.forEach((foe, i) => {
			if (foe.life <= 0) return
			const d = Math.abs(foe.cell.x - leaderCell.x) + Math.abs(foe.cell.y - leaderCell.y)
			if (d < best || (d === best && foe.enemy.id < foes[focus]!.enemy.id)) { best = d; focus = i }
		})
	}
	const allies: BulbAlly[] = [{
		id: env.me.id, cell: leaderCell, missing: Math.max(0, env.me.maxLife - leaderLife),
		boostValue: (aid) => aid.boosts.some((boost) => VALUED_BOOSTS.has(boost.stat) && boost.gain > 0 && boosted.has(boost.stat)) ? 0 : summon.leaderBoost(aid)
	}]
	if (k === 0) {
		for (const ally of env.allies ?? []) {
			const mine = aided.aid !== null && aided.aid.ally === ally
			const missing = ally.missing - (mine && aided.aid!.kind === "heal" ? aided.heal : 0) - (healed.get(ally.entity.id) ?? 0)
			allies.push({
				id: ally.entity.id, cell: ally.cell, missing: Math.max(0, missing),
				boostValue: (aid) => mine && aided.aid!.kind === "boost" ? 0 : summon.allyBoost(ally, aid)
			})
		}
	}
	return { foes, focus, danger: dangerWithout(env, k, state.enemies, dead, healingAfter(env, state.enemies, lives, k)), allies }
}

/**
 * Danger d'une case au tour simulé `k`, ennemis aux cases de l'état (`enemies`), sans la part des ennemis `gone` (morts après mon tour : ils
 * ne frappent plus ; null : aucun mort), moins ce que leur soin prend aux soigneurs `healing` (`healingAfter`, `healCut`).
 */
function dangerWithout(
	env: BeamEnv, k: number, enemies: readonly SimEnemy[], gone: readonly number[] | null, healing: readonly number[] = NO_DEAD
): (cell: Cell) => number {
	return gone === null && healing.length === 0 ? (cell) => env.dangerAt(cell, k, enemies) : (cell) => {
		let value = env.dangerAt(cell, k, enemies)
		for (const id of gone ?? NO_DEAD) value = withoutPart(env, value, cell, id, k, enemies)
		for (const id of healing) value = Math.max(0, value - healCut(env, cell, id, k, enemies))
		return value
	}
}

/**
 * Ce que `betterStep` lit : une étape, ou un candidat sans tir pas encore construit en étape. Un tour mortel n'a pas de rang à part
 * (fiche 129) : son coût de mort, pesé par le poids de survie du profil, est déjà retranché de `score` (`deathOf`).
 */
interface Rank {
	readonly score: number; readonly danger: number; readonly tpUsed: number; readonly beforeMp: number; readonly afterMp: number
}

/**
 * Score, puis moindre danger de la case (avant mes boucliers), moins de PT (même score et même case : ne rien lancer l'emporte sur un lancer
 * sans valeur, comme un casque sur un bulbe), moins de PM.
 */
function betterStep(a: Rank, b: Rank): number {
	return b.score - a.score || a.danger - b.danger || a.tpUsed - b.tpUsed || a.beforeMp + a.afterMp - b.beforeMp - b.afterMp
}

/**
 * L'étape gagne le combat : le dernier ennemi meurt avec la marge `KILL_MARGIN` (`outcome.won`) et je survis à mes propres tirs (une étape
 * gagnante n'est mortelle que si `self` me tue : les deux camps meurent).
 */
function winsFight(step: TurnStep | undefined): boolean {
	return step !== undefined && step.outcome.won && !step.lethal
}

/**
 * Étapes du TOUR JOUÉ seulement : l'étape qui gagne le combat (`winsFight`) d'abord, puis `betterStep`. Le combat s'arrête dès qu'une seule
 * équipe vit (moteur : `State.isFinished`) : rien de ce qu'une autre étape promet (soin, invocation, progrès, tours simulés) ne vaut
 * après. C'est un rang parce qu'aucune constante du score ne borne ces promesses. Les tours simulés gardent `betterStep` : une victoire
 * seulement imaginée ne passe devant rien.
 */
function betterPlayedStep(a: TurnStep, b: TurnStep): number {
	return Number(winsFight(b)) - Number(winsFight(a)) || (winsFight(a) ? betterWin(a, b) : betterStep(a, b))
}

/** Marge moyenne d'une étape gagnante : dégâts moyens (critiques compris) sur PV, la plus petite de ses cibles. */
function marginOf(step: TurnStep): number {
	const first = step.target === null ? 0 : blowOf(step.target, step.combo, step.net).before / step.target.life
	return step.follow === null ? first
		: Math.min(first, blowOf(step.follow.target, step.follow.combo, step.follow.net).before / step.follow.target.life)
}

/**
 * Entre deux étapes gagnantes du tour joué (`won` est jugé sur la MOYENNE des dégâts) : d'abord celle dont le jet minimal tue
 * (`TurnStep.certain`), puis le moindre danger de la case finale (si le jet échoue), la plus grande marge moyenne, le moins de PM, puis
 * le score. Pas le score d'abord : il ne diffère que par des crédits sans valeur une fois le combat gagné (soin, soutien) ; ni le
 * moins de PT : ceux qui restent ne servent à rien dans un tour qui gagne.
 */
function betterWin(a: TurnStep, b: TurnStep): number {
	return Number(b.certain) - Number(a.certain) || a.danger - b.danger || marginOf(b) - marginOf(a) ||
		a.beforeMp + a.afterMp - b.beforeMp - b.afterMp || b.score - a.score
}

/**
 * Les `width` meilleurs éléments de clés distinctes, DIVERSIFIÉS : d'abord le meilleur de chaque groupe d'actions (sans cela,
 * des cases équivalentes occupent tout le faisceau et un plan qui investit, comme un boost, est élagué avant de payer), puis
 * les suivants par score. Le résultat est trié par `compare`.
 */
export function selectTop<T extends { key: string; group: string }>(
	items: T[], width: number, compare: (a: T, b: T) => number
): T[] {
	items.sort(compare)
	const seen = new Set<string>()
	const groups = new Set<string>()
	const top: T[] = []
	for (const item of items) {
		if (top.length >= width) break
		if (groups.has(item.group) || seen.has(item.key)) continue
		groups.add(item.group)
		seen.add(item.key)
		top.push(item)
	}
	for (const item of items) {
		if (top.length >= width) break
		if (seen.has(item.key)) continue
		seen.add(item.key)
		top.push(item)
	}
	return top.sort(compare)
}

/**
 * Score d'une étape si son danger final était nul : le plafond de ce que ses actions peuvent valoir (hors repli, soin, bouclier), moins ce que
 * mes tirs m'infligent (`TurnOutcome.self`, sûr où que je finisse) et ce qu'ils coûtent à mes entités amies (`TurnOutcome.allyLoss`). Sans
 * exposition, pas de perte attendue : le plafond de mes PV de la case (`TurnOutcome.lossCap`, fiche 131) ne compte pas.
 */
export function ceilingOf(env: BeamEnv, step: TurnStep): number {
	const self = step.outcome.self
	return env.objective.score({ ...step.outcome, exposed: 0, shield: 0, lossCap: undefined }) - (self === undefined ? 0 : env.objective.sureLoss(self)) -
		(step.outcome.allyLoss ?? 0)
}

const NEIGHBORS: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]]

/**
 * Meilleure case finale d'un groupe d'actions, sur TOUTES les cases de tir du groupe (`cells` : indices dans la zone, `costs` : PM
 * d'approche, dans l'ordre d'arrivée des candidats) : parcours à sources multiples dans la zone (départ = case de tir au coût
 * d'approche, un PM par pas, au plus `mp` en tout, boost de PM du groupe compris). La case de moindre danger (puis de moindre coût)
 * est retenue : à actions égales le score ne croît qu'avec la baisse du danger exposé. Danger de l'état (`dangers`, même indice que la
 * zone : le `stateDanger` que la boucle des candidats d'`expandTurn` vient de calculer) et, pour un groupe qui tue sans gagner (`spared`,
 * `finishedOf` : la cible, et celle de la suite s'il y en a une), sans la part de ces cibles (part réduite par son soin pour un ennemi de
 * `healing`), plus ce que leurs corps libèrent pour les survivants (`withFreed`, morts de l'état `facts`) ; pour un groupe qui blesse un
 * soigneur à PV pleins (`hurt`, `hurtHealersOf`), moins ce que son soin lui prend (`healCut`).
 * Les voisines d'une case sont cherchées à sa première visite et gardées sur la zone (`Zone.neighbors`) pour les groupes et les nœuds suivants.
 * `spared` et `hurt` sont uniformes dans le groupe : même cible, même combo, même variante et, avec une suite, même cible et même combo de
 * suite (le nom du groupe les contient), donc mêmes dégâts. Rend la source d'origine (rang dans `cells`), la case finale et les PM après
 * le tir, ou null si aucune case de moindre danger que le tir lui-même.
 */
function bestRetreat(
	env: BeamEnv, zone: Zone, cells: readonly number[], costs: readonly number[], k: number, mp: number, dangers: readonly number[],
	spared: readonly number[], healing: readonly number[], hurt: readonly number[], facts: StateFacts, trace?: { reachedMp: number }
): { origin: number; finalCell: Cell; afterMp: number } | null {
	const count = zone.cells.length
	const neighbors = zone.neighbors ??= new Array(count)
	const distance: number[] = new Array(count).fill(Infinity)
	const origin: number[] = new Array(count)
	const buckets: number[][] = []
	for (let cost = 0; cost <= mp; cost++) buckets.push([])
	for (let source = 0; source < cells.length; source++) {
		const index = cells[source]!
		const beforeMp = costs[source]!
		if (beforeMp > mp || beforeMp >= distance[index]!) continue
		distance[index] = beforeMp
		origin[index] = source
		buckets[beforeMp]!.push(index)
	}
	let visited = 0
	for (let cost = 0; cost <= mp; cost++) {
		for (const index of buckets[cost]!) {
			if (distance[index] !== cost || cost >= mp) continue
			visited++
			let around = neighbors[index]
			if (around === undefined) {
				const cell = zone.cells[index]!.cell
				const x = cell.x
				const y = cell.y
				const found: number[] = []
				for (const [dx, dy] of NEIGHBORS) {
					const next = zone.byKey.get((x + dx) * 4096 + y + dy)
					if (next !== undefined) found.push(next)
				}
				neighbors[index] = around = found
			}
			for (const next of around) {
				if (distance[next]! <= cost + 1) continue
				distance[next] = cost + 1
				origin[next] = origin[index]
				buckets[cost + 1]!.push(next)
			}
		}
	}
	env.budget.tick(visited + count)
	let best = -1
	let bestDanger = Infinity
	const adjusted = spared.length > 0 || hurt.length > 0
	for (let index = 0; index < count; index++) {
		if (distance[index] === Infinity) continue
		let danger = dangers[index]!
		if (adjusted) {
			const cell = zone.cells[index]!.cell
			for (const id of spared) danger = withoutPart(env, danger, cell, id, k, facts.enemies, healing)
			danger = withFreed(env, facts, danger, cell, k, spared)
			for (const id of hurt) danger = Math.max(0, danger - healCut(env, cell, id, k, facts.enemies))
		}
		if (danger < bestDanger || (danger === bestDanger && best >= 0 && distance[index]! < distance[best]!)) { best = index; bestDanger = danger }
		if (trace !== undefined) trace.reachedMp = Math.max(trace.reachedMp, distance[index]!)
	}
	if (best < 0) return null
	const source = origin[best]!
	if (distance[best] === costs[source]) return null // la case de tir elle-même : déjà candidate
	return { origin: source, finalCell: zone.cells[best]!.cell, afterMp: distance[best]! - costs[source]! }
}

/**
 * Puce lançable de `from` sur la case `to` : portée (Manhattan), forme de lancer, ligne de vue si la puce l'exige. La permission
 * native (`canUseChip`) est revérifiée à l'exécution.
 */
function canCastFrom(env: BeamEnv, chip: Chip, from: Cell, to: Cell): boolean {
	return castsAt(env, chip, to.x - from.x, to.y - from.y, from, to)
}

/** `canCastFrom` pour l'écart (`dx`, `dy`) de `from` à `to`, déjà connu ; portées, motif et vue lus une fois par puce (`infoOf`). */
function castsAt(env: BeamEnv, chip: Chip, dx: number, dy: number, from: Cell, to: Cell): boolean {
	const info = infoOf(chip)
	const range = Math.abs(dx) + Math.abs(dy)
	return range >= info.minRange && range <= info.maxRange && isCellInLaunchPattern(info.launchType, dx, dy) &&
		(!info.needsLos || env.lineOfSight(from, to))
}

/** Combo(s) d'un plan relu à PT réduits (`expandTurn`, `reread`) : celui de la cible et la suite éventuelle. */
interface Reread { readonly combo: Combo; readonly net: number; readonly follow?: FollowUp }

/** PT des combos d'un plan : celui de la cible, plus celui de la suite. */
function comboTp(plan: Plan): number {
	return plan.follow === undefined ? plan.combo.tp : plan.combo.tp + plan.follow.combo.tp
}

/**
 * Meilleur sous-ensemble de soin/bouclier ajouté à `base` (les PT servent d'abord au combo : il est relu à PT réduits, la suite d'abord,
 * `reread`). Un soin d'allié déjà porté par le plan (candidat du tour 1, `expandTurn`) est gardé, sans réemployer sa puce.
 */
function bestSupport(
	env: BeamEnv, state: SimState, base: TurnStep,
	reread: (plan: Plan, tp: number) => Reread
): TurnStep | null {
	let best: TurnStep | null = null
	const plan = base.plan
	const aid = plan.allyAid
	// Même case finale pour tous les sous-ensembles : danger, progrès et début de clé lus une fois. Danger d'AVANT la mise à mort : le
	// combo relu à PT réduits peut ne plus tuer (`stepOf` retire la part de la cible s'il la tue encore).
	const facts = factsOf(env, state)
	const view: CellView = {
		facts, danger: base.cellDanger, distance: nearestAlive(state.enemies, plan.finalCell)?.distance ?? null, progress: base.outcome.progress,
		prefix: `${plan.finalCell.id}:${plan.shotCell.id}:`
	}
	const tp = plan.variant.tp - (aid?.cost ?? 0)
	for (const subset of supportSubsets(env, state, tp)) {
		if (aid !== undefined && subset.some((support) => support.chip === aid.chip)) continue
		env.budget.tick(2)
		const spent = subset.reduce((sum, support) => sum + support.cost, 0) + (aid?.cost ?? 0)
		let next: Reread = plan
		if (plan.target !== null && comboTp(plan) > plan.variant.tp - spent) next = reread(plan, plan.variant.tp - spent)
		const { combo, net, follow } = next
		const candidate = stepOf(env, { ...plan, combo, net, follow, supports: subset, target: combo.items.length > 0 ? plan.target : null }, view)
		if (best === null || betterStep(candidate, best) < 0) best = candidate
	}
	return best
}

/**
 * Invocation ajoutée à `base` en DERNIÈRE action du tour, depuis sa case finale (le bulbe joue après tout mon tour, quel que soit le
 * moment de l'invocation : la lancer en dernier ne bouche ni ma ligne de vue ni mon chemin). Les PT vont d'abord au combo, relu à PT
 * réduits (la suite d'abord, `reread`) ; chaque sous-ensemble de soin/bouclier (aucun compris) payable avec l'invocation est essayé. La meilleure étape est rendue
 * (`betterStep`), null si la puce n'est pas prête, pas payable, sans place libre pour l'équipe ou sans case d'invocation valide.
 */
function bestSummon(
	env: BeamEnv, state: SimState, base: TurnStep, option: SummonOption, k: number,
	reread: (plan: Plan, tp: number) => Reread
): TurnStep | null {
	const summon = env.summon!
	const plan = base.plan
	// Soutien d'allié porté par le groupe (tour 1) : ses PT sont pris d'abord, sa puce n'est pas réemployée.
	const aid = plan.allyAid
	const tp = plan.variant.tp - (aid?.cost ?? 0)
	const cost = option.chip.cost
	if (state.cooldowns[option.chipIdx] !== 0 || cost > tp || state.bulbs.length - summon.rootBulbs >= summon.slots) return null
	// Danger d'AVANT la mise à mort et progrès de la case finale, comme `bestSupport` : le combo relu peut ne plus tuer.
	const facts = factsOf(env, state)
	const view: CellView = {
		facts, danger: base.cellDanger, distance: nearestAlive(state.enemies, plan.finalCell)?.distance ?? null, progress: base.outcome.progress,
		prefix: `${plan.finalCell.id}:${plan.shotCell.id}:`
	}
	let best: TurnStep | null = null
	for (const subset of [[], ...supportSubsets(env, state, tp - cost)]) {
		if (aid !== undefined && subset.some((support) => support.chip === aid.chip)) continue
		env.budget.tick(2)
		const spent = cost + subset.reduce((sum, support) => sum + support.cost, 0) + (aid?.cost ?? 0)
		let next: Reread = plan
		if (plan.target !== null && comboTp(plan) > plan.variant.tp - spent) next = reread(plan, plan.variant.tp - spent)
		const { combo, net, follow } = next
		const target = combo.items.length > 0 ? plan.target : null
		const candidate = stepOf(env, { ...plan, combo, net, follow, supports: subset, target, summon: { option } }, view)
		if (candidate.summon === null) continue
		if (best === null || betterStep(candidate, best) < 0) best = candidate
	}
	return best
}

/** Case d'invocation mémoïsée par état simulé : (case finale, ennemis encore vivants, puce). Elle ne lit ni mes PV ni mes boosts. */
const summonCellsMemo = new WeakMap<SimState, Map<string, Cell | null>>()

/**
 * Invocation de `p.summon` depuis ma case finale : case valide comme le moteur (portée, motif, ligne de vue, libre : ni ma case
 * finale, ni un ennemi vivant, ni un de mes bulbes de l'état simulé, ni une autre entité du terrain réel), choisie sans simuler le bulbe
 * (`chooseSummonCell` : non mortelle, proche d'un ennemi vivant ; danger de ma carte sans les morts de mon tour), mémoïsée par état sur
 * les ennemis VIVANTS. Valeur : moyenne `N_eff × V̄` (`summonValue`, `BookSummonValue.ts`) sur ce que je laisse : mes PV après mon soin
 * (`heal`), les dégâts que j'encaisse par tour (`taken`), ma force boostée ou non, mes dégâts par tour à PT pleins (`SummonEnv.damageAt`)
 * et mes autres bulbes vivants (`livingOf` : leurs soins attendus et leurs protéines passent d'abord, fiche 133), plafonnée par les PV que
 * les ennemis vivants gardent après mon tir (somme des `lives` positifs). `left`
 * et `followLeft` : PV de ma cible et de celle de la suite après mon tir. Protéine (fiche 124) : valeur provisoire du modèle de contact
 * (`contactOf` depuis ma case finale), mes tours suivants pondérés comme dans le faisceau
 * relativement à ce tour (`TURN_WEIGHTS`, le 3e pour tout tour au-delà) ; l'enchaînement la corrige par ses tours simulés (`summonCredit`).
 * Caillou (fiche 309) : compté à partir du premier tour du bulbe où un ennemi vivant est à sa portée depuis la case d'invocation
 * (`bulbContactOf`), net des boucliers de sa cible à chacun de ses tours (fiche 133, `pebblesOf`).
 */
function summonOf(
	env: BeamEnv, p: Plan, left: number, heal: number, followLeft: number, taken: number
): SummonStep | null {
	const summon = env.summon!
	const { state, k } = p
	const option = p.summon!.option
	const from = p.finalCell
	const targetIdx = p.target === null ? -1 : state.enemies.indexOf(p.target)
	const followIdx = p.follow === undefined ? -1 : state.enemies.indexOf(p.follow.target)
	const lives = state.enemies.map((enemy, i) => i === targetIdx ? left : i === followIdx ? followLeft : enemy.life)
	// Soigneurs qui se soignent après mon tour (`healingAfter`) : ils changent le danger des cases, donc la clé.
	const healing = healingAfter(env, state.enemies, lives, k)
	const key = `${from.id}|${lives.map(healing.length === 0 ? (life) => life > 0 ? 1 : 0
		: (life, i) => !(life > 0) ? 0 : healing.includes(state.enemies[i]!.enemy.id) ? 2 : 1).join("")}|${option.chipIdx}`
	let memo = summonCellsMemo.get(state)
	if (memo === undefined) summonCellsMemo.set(state, memo = new Map())
	let cell = memo.get(key)
	if (cell === undefined) {
		const tracked = new Set<number>([env.me.id, ...state.enemies.map((enemy) => enemy.enemy.id), ...state.bulbs.map((bulb) => bulb.id)])
		const free = (at: Cell): boolean => !at.obstacle && at.id !== from.id &&
			!state.enemies.some((enemy, i) => lives[i]! > 0 && enemy.cell.id === at.id) && !state.bulbs.some((bulb) => bulb.cell.id === at.id) &&
			(at.entity === null || at.entity === undefined || tracked.has(at.entity.id))
		const cells = summonCells(option.chip, from, summon.cellAt, free)
		env.budget.tick(cells.length + 1)
		cell = null
		if (cells.length > 0) {
			const gone = state.enemies.filter((_, i) => !(lives[i]! > 0)).map((enemy) => enemy.enemy.id)
			const foes = state.enemies.filter((_, i) => lives[i]! > 0).map((enemy) => enemy.cell)
			cell = chooseSummonCell(cells, option.model, foes, dangerWithout(env, k, state.enemies, gone.length === 0 ? null : gone, healing),
				(at) => !option.chip.needsLos || env.lineOfSight(from, at))
		}
		memo.set(key, cell)
	}
	if (cell === null) return null
	const boosted = boostedStats(state.buffs, p.variant.buffs).has("strength")
	let force = env.catalog.base.strength
	for (const buff of state.buffs) if (buff.stat === "strength") force += buff.value
	for (const buff of p.variant.buffs) if (buff.stat === "strength") force += buff.value
	let enemyLife = 0
	for (const life of lives) if (life > 0) enemyLife += life
	const last = TURN_WEIGHTS.length - 1
	const discount: number[] = []
	for (let j = 1; j < SUMMON_HORIZON + option.worth.cover; j++) discount.push((TURN_WEIGHTS[Math.min(k + j, last)] ?? 0) / (TURN_WEIGHTS[Math.min(k, last)] ?? 1))
	// Cible du bulbe (`sceneOf` : ma cible si elle vit, sinon l'ennemi le plus proche de ma case finale) : ses PV regagnés que mon tour laisse.
	const aimed = targetIdx >= 0 && lives[targetIdx]! > 0 ? targetIdx : followIdx >= 0 && lives[followIdx]! > 0 ? followIdx : nearestIdx(state.enemies, lives, from)
	const regained = aimed < 0 ? 0 : regainedPart(state.enemies[aimed]!, lives[aimed]!)
	const facts: SummonFacts = {
		missing: Math.max(0, env.me.maxLife - Math.min(env.me.maxLife, state.life + heal)), taken, force, boosted, damage: summon.damageAt(force),
		contact: contactOf(env, state.enemies, lives, from), discount, ...(state.bulbs.length > 0 ? { bulbs: livingOf(state) } : {}), enemyLife,
		bulbContact: bulbContactOf(option.model, cell, state.enemies, lives, 0), ...(regained > 0 ? { regained } : {}),
		...(aimed < 0 ? {} : { pebbles: pebblesOf(env, option.model, state.enemies[aimed]!.enemy, k) })
	}
	const value = summonValue(option.worth, summon.weights, facts)
	// Prix d'un de ses PV pour mes coups de zone des tours suivants (fiche 128) : sa valeur à l'invocation répartie sur ses PV.
	const price = option.model.life > 0 ? Math.max(0, value.total) / option.model.life : 0
	return { chip: option.chip, cell, bulb: { model: option.model, id: -1, cell, cooldowns: [], life: option.model.life, price }, value, facts }
}

/** Bulbes vivants de `livingOf`, mémoïsés par état simulé : chaque candidat « invoquer » de l'état lit la même liste. */
const livingMemo = new WeakMap<SimState, readonly LivingBulb[]>()

/**
 * Mes bulbes de l'état (terrain et invoqués dans l'enchaînement) tels que la valeur d'un bulbe suivant les lit (fiche 133) : ce que vaut
 * chacun (`bulbWorthOf`, son modèle) et la recharge de sa puce de boost (`SimBulb.cooldowns` ; vides pour un bulbe de l'enchaînement : prête).
 */
function livingOf(state: SimState): readonly LivingBulb[] {
	let living = livingMemo.get(state)
	if (living === undefined) livingMemo.set(state, living = state.bulbs.map((bulb) => livingBulbOf(bulbWorthOf(bulb.model), bulb.cooldowns)))
	return living
}

/** Cailloux nets de `pebblesOf` par recherche, modèle de bulbe puis (ennemi, mon tour) : les boucliers d'un tour ne dépendent pas de l'état. */
const pebblesMemo = new WeakMap<BeamEnv, Map<BulbModel, Map<number, readonly number[]>>>()

/**
 * Caillou du bulbe `model` sur l'ennemi `enemy` à chacun de ses tours k = 0 à R − 1 (fiche 133, `pebbleNet`) : il joue juste après mon tour
 * `at` + k, face aux boucliers de ce tour (`enemyShieldAt`, fiche 118), comme mes bulbes du terrain (`sceneOf` ; sans mes vulnérabilités posées).
 */
function pebblesOf(env: BeamEnv, model: BulbModel, enemy: Entity, at: number): readonly number[] {
	let byModel = pebblesMemo.get(env)
	if (byModel === undefined) pebblesMemo.set(env, byModel = new Map())
	let byTarget = byModel.get(model)
	if (byTarget === undefined) byModel.set(model, byTarget = new Map())
	const key = (enemy.id ?? 0) * 64 + at
	let pebbles = byTarget.get(key)
	if (pebbles === undefined) {
		const read: number[] = []
		for (let k = 0; k < SUMMON_HORIZON; k++) read.push(pebbleNet(model, enemyShieldAt(env, enemy, at + k)))
		byTarget.set(key, pebbles = read)
	}
	return pebbles
}

/** Indice de l'ennemi vivant (`lives`) le plus proche de `from` à vol d'oiseau ; -1 sans ennemi vivant. */
function nearestIdx(enemies: readonly SimEnemy[], lives: readonly number[], from: Cell): number {
	let best = -1
	let distance = Number.POSITIVE_INFINITY
	enemies.forEach((enemy, i) => {
		const d = Math.abs(enemy.cell.x - from.x) + Math.abs(enemy.cell.y - from.y)
		if (lives[i]! > 0 && d < distance) { best = i; distance = d }
	})
	return best
}

/**
 * Premier de mes tours suivants (1 : le prochain) où je peux frapper depuis `from`, modèle de contact de la fiche 109 (`AllySupport.ts`,
 * `contactTurn`) : l'écart (distance − ma portée max, `book.maxDistance`) se ferme de mes PM de base et des PM de l'ennemi par tour ; le plus
 * tôt sur les ennemis vivants (`lives`). Infini sans ennemi qui puisse être rejoint.
 */
function contactOf(env: BeamEnv, enemies: readonly SimEnemy[], lives: readonly number[], from: Cell): number {
	const reach = env.catalog.book.maxDistance
	const mp = Math.max(0, env.catalog.base.mp)
	let first = Number.POSITIVE_INFINITY
	enemies.forEach((enemy, i) => {
		if (!(lives[i]! > 0)) return
		const gap = Math.abs(enemy.cell.x - from.x) + Math.abs(enemy.cell.y - from.y) - reach
		const speed = mp + (Number.isFinite(enemy.enemy.mp) ? Math.max(0, enemy.enemy.mp) : 0)
		first = Math.min(first, gap <= 0 ? 1 : speed > 0 ? Math.max(1, Math.ceil(gap / speed)) : Number.POSITIVE_INFINITY)
	})
	return first
}

/**
 * Premier tour du bulbe `model` (0 : celui de l'invocation, il joue juste après moi) où un ennemi vivant (`lives`) est à portée de ses puces
 * à dégâts depuis `from` (fiche 309), même modèle de contact que `contactOf` : l'écart (distance − portée max de ses puces à dégâts − ses
 * PM, `closer` en moins) se ferme de ses PM et des PM de l'ennemi à chaque tour suivant ; le plus tôt sur les ennemis vivants (il vise la
 * cible désignée seulement s'il l'atteint ce tour). `closer` : portée de la puce d'invocation quand la case n'est pas encore choisie
 * (invocation future, `laterSummonValues`). Infini sans ennemi qui puisse être rejoint.
 */
function bulbContactOf(model: BulbModel, from: Cell, enemies: readonly SimEnemy[], lives: readonly number[], closer: number): number {
	const mp = Math.max(0, model.mp)
	const reach = model.book.maxDistance + mp + Math.max(0, closer)
	let first = Number.POSITIVE_INFINITY
	enemies.forEach((enemy, i) => {
		if (!(lives[i]! > 0)) return
		const gap = Math.abs(enemy.cell.x - from.x) + Math.abs(enemy.cell.y - from.y) - reach
		const speed = mp + (Number.isFinite(enemy.enemy.mp) ? Math.max(0, enemy.enemy.mp) : 0)
		first = Math.min(first, gap <= 0 ? 0 : speed > 0 ? Math.ceil(gap / speed) : Number.POSITIVE_INFINITY)
	})
	return first
}

/** Variante de boost préparée pour un tour : statistiques (chance de critique comprise), table et facteur par cible (`CombatBook.resolveBoost`), crédit sans tir. */
interface PreparedVariant {
	readonly variant: Variant
	readonly variantIdx: number
	/** Boosts de force du tour (actifs et lancés) : ceux de `resolved`. */
	readonly boosts: readonly Boost[]
	/** Statistiques de base de la variante, chance de critique de son agilité comprise (`criticalChanceOf`) : celles de `resolved`. */
	readonly stats: Stats
	/** Sagesse du tour avec cette variante (`wisdomOf`) : vol de vie de ses tirs. */
	readonly wisdom: number
	readonly resolved: ReadonlyArray<{ readonly table: CombatTable; readonly netFactor: number }>
	idle: number
}

/** Lecture de la table pour (variante, cible, classe de case : distance, ligne de vue, forme) : commune aux cases de la classe. */
interface ClassRead {
	readonly combo: Combo
	readonly net: number
	/** Groupe d'actions du tir ; null : combo vide, pas de tir. */
	readonly group: Group | null
	/** Issue du tir, comme `stepOf` : dégâts plafonnés par les PV, tour gagné, cible tuée, cible tuée sans gagner (`finishedOf`). */
	readonly damage: number
	readonly won: boolean
	readonly kills: boolean
	readonly finishes: boolean
	/**
	 * Ce que la cible perd avant de jouer son prochain tour (`blowOf.before` : direct et 1er tick de poison) : soigneur que le tir blesse
	 * (`hurtHealer`, PV quand il se soigne, comme `nextState`) ; 0 sans tir.
	 */
	readonly before: number
	/** PV regagnés par le soin simulé que le tir retire d'abord, sans crédit (`TurnOutcome.regained`, comme `stepOf`) ; 0 sans tir. */
	readonly regained: number
	/** Vol de vie du tir (`stealOf`), plafonné à mes PV manquants : mon soin du tour sans soin lancé, comme `stepOf` ; 0 sans tir. */
	readonly heal: number
	/**
	 * Lecture d'une suite (`followOf`) : `combo` est le combo le moins cher qui achève la cible, `follow` la lecture de l'autre ennemi ;
	 * `damage` les dégâts des deux, `killed` ceux des cibles tuées hors PV regagnés (`TurnOutcome.killed`, présent aussi pour une seule
	 * cible tuée qui en a), `followSure` : cible de la suite tuée avec la marge. Absents : une seule cible.
	 */
	readonly follow?: FollowUp
	readonly killed?: number
	readonly followSure?: boolean
	/** Lecture qui achève sa cible : combo le moins cher qui le fait et suites par classe de case de l'autre ennemi, au premier besoin. */
	finisher?: Finisher
	/** Lecture qui me blesse (`hurtsMe`) : ses combos de rechange de la même classe (`alternativesOf`), au premier besoin. */
	alternatives?: readonly ClassRead[]
}

/** Combo le moins cher (en PT) qui tue la cible avec la marge, items qu'il prend à la suite, arme en main après lui, suites mémoïsées. */
interface Finisher {
	readonly combo: Combo
	readonly net: number
	/** Bits (`book.items`) privés à la lecture prudente de la suite : familles tirées (arme, ou puce et ses items d'éclaboussure). */
	readonly used: number
	/** Bits des familles épuisées par le combo (lancers = `uses`) : les seules privées à la lecture large de la suite. */
	readonly spent: number
	/** Lancers du combo par famille, à l'indice de l'arme ou de la puce (un item d'éclaboussure compte pour sa puce). */
	readonly casts: readonly number[]
	readonly held: number
	readonly follows: Map<number, ClassRead | null>
}

const NO_READ: ClassRead = { combo: EMPTY_COMBO, net: 0, group: null, damage: 0, won: false, kills: false, finishes: false, before: 0, regained: 0, heal: 0 }

/** Groupe d'actions d'un tour (cible, combo, variante ; sans tir : la variante seule), dans l'ordre de première apparition. */
interface Group {
	readonly name: string
	readonly pv: PreparedVariant
	/** Cible (indice dans les ennemis vivants) ; -1 sans tir. */
	readonly enemyIdx: number
	/** Cases de tir dans l'ordre d'arrivée, sources du repli (remplies s'il est permis) : indice dans la zone, PM d'approche, combo. */
	readonly cells: number[]
	readonly costs: number[]
	readonly combos: Combo[]
	/** Groupe avec suite : la lecture de la suite de chaque case de tir (même rang que `cells`), pour le repli. */
	follows?: FollowUp[]
	/** Meilleur membre (`betterStep`, le premier arrivé à égalité) : étape au tour 0, candidat en attente aux tours simulés. */
	stay: TurnStep | null
	best: Pending | null
	/** Soutien d'un poireau allié porté par tout le groupe (tour 1) ; absent : aucun. */
	allyAid?: AllyAid
}

/** Candidat d'un tour simulé noté sans être construit (même rang que son étape) ; `step` : construit s'il peut être lu. */
interface Pending extends Rank {
	/** Rang d'arrivée : l'ordre d'origine des candidats dans `sink`, qui départage le tri stable de `selectTop`. */
	readonly seq: number
	/** Danger de la case AVANT la mise à mort (vue de `stepOf`) ; `danger` (rang) est celui retenu après. */
	readonly cellDanger: number
	readonly entry: ZoneCell
	readonly enemyIdx: number
	readonly read: ClassRead
	/** Distance à vol d'oiseau à l'ennemi visé le plus proche depuis la case (la cible désignée tant qu'elle vit). */
	readonly nearest: number
	/** Progrès de la case (`progressOf`). */
	readonly progress: number
	readonly group: Group
	step: TurnStep | null
	/** Étape déjà construite pour la notation (combo qui agit sur moi, `hurtsMe`) : reprise telle quelle si le candidat est retenu. */
	readonly built?: TurnStep
}

/** Ordre des candidats dans `sink` trié par `selectTop` : `betterStep`, puis l'ordre d'arrivée (tri stable). */
function rankOrder(a: Rank & { readonly seq: number }, b: Rank & { readonly seq: number }): number {
	return betterStep(a, b) || a.seq - b.seq
}

/** Insère `item` à son rang (`rankOrder`) dans `list` s'il est parmi les `width` premiers. */
function insertTop(list: Pending[], item: Pending, width: number): void {
	let at = list.length
	while (at > 0 && rankOrder(item, list[at - 1]!) < 0) at--
	if (at >= width) return
	list.splice(at, 0, item)
	if (list.length > width) list.pop()
}

/**
 * Étapes candidates du tour simulé `k` depuis `state`, ajoutées à `sink` : un candidat par (case atteignable, cible, variante de
 * boost) dont la table donne un tir, et un sans tir par (case, variante) contre l'ennemi le plus proche. La table est lue une fois
 * par (variante, cible, classe de case : distance, ligne de vue, forme), au premier besoin, pas une fois par case. Un tir qui achève sa
 * cible sans gagner (`ClassRead.finishes`) ajoute un candidat « achever puis entamer » par autre ennemi touché (`followOf`, mémoïsé
 * par classe de case des deux ennemis), en concurrence avec le tir ordinaire (tout sur la cible) : le score tranche. Pas de suite
 * avec un soutien d'allié (tour 1). Aucun ennemi achevable : aucune lecture de plus.
 *
 * Tour 0 (ou sans `keep`) : chaque candidat est construit en étape dès sa lecture ; une coupure du budget laisse `sink` rempli
 * d'étapes COMPLÈTES (diagnostic `env.trace.candidates`, pénalité de fuite `penalizeFleeNoShot` qui décale le score d'une partie des
 * candidats sans tir, tour 1 coupé gardé).
 *
 * Tours simulés (`k` > 0, `keep` = largeur du faisceau) : chaque candidat est noté en scalaires (même calcul que `stepOf` sans soin
 * ni bouclier lancé ; sans tir, une note par case, car l'objectif ne lit ni `tpSpent` ni `boostsCast`, laissés à 0) et seuls ceux que `selectTop`
 * ou le raffinement peuvent lire sont construits, à leur rang d'arrivée dans `sink` : les `keep` meilleurs (la 2e passe de
 * `selectTop` ne prend que les premiers), le meilleur des `keep` meilleurs groupes (la 1re passe ne prend qu'un meilleur de groupe)
 * et le meilleur des groupes raffinés. Les candidats ont des clés distinctes : le résultat de `selectTop` est identique (tri stable).
 * Une coupure abandonne le nœud en cours (`runBeam` ne garde que les parents complets) : rien n'est construit. Le budget compte tous
 * les candidats, construits ou non.
 */
export function expandTurn(env: BeamEnv, state: SimState, k: number, sink: TurnStep[], keep?: number): void {
	const { catalog, budget } = env
	const book = catalog.book
	if (!state.enemies.some((enemy) => enemy.life > 0)) return
	const variants = boostVariants(env, state, k)
	// Une seule zone, à PM + meilleur gain : une variante sans boost de PM en ignore les cases au-delà de ses PM (le coût est celui du trajet).
	const zone = env.zone(state, k, state.mp + Math.max(...variants.map((variant) => variant.mpGain)))
	const ready = (item: { readonly ref?: unknown }): boolean => state.cooldowns[catalog.chipIndex.get(item.ref as Chip)!] === 0
	const mask = book.maskOf(ready)
	// Items d'éclaboussure de puces prêtes : ajoutés au masque couple (case, ennemi) par couple, quand la géométrie le permet (`env.aim`).
	const readySplash = book.splashMaskOf(ready)
	// Mes PV du tour : dégâts selon mes PV (`BookItem.life`), lus par la table seulement si un item en a.
	const stats = { strength: catalog.base.strength, magic: catalog.base.magic, life: state.life }
	const alive = state.enemies.filter((enemy) => enemy.life > 0)
	const facts = factsOf(env, state)
	// PV manquants au début du tour : plafond du vol de vie des lectures (`ClassRead.heal`) ; crédité, au plus `unhealed` (fiche 130, `stepOf`).
	const missing = Math.max(0, env.me.maxLife - state.life)
	const creditable = unhealedOf(env, state)
	const startNearest = nearestAlive(state.enemies, state.cell)!
	// Progrès de chaque case : pas de marche gagnés vers la zone de tir de l'état (`walkOf`, `progressOf`).
	const walk = walkOf(env, state, k)
	const shieldOf = (enemy: SimEnemy): Shield => targetOf(env, state, enemy, k)
	// Une résolution par (variante de boost, cible), pas par case : table à lire et facteurs (`CombatBook.resolveBoost`).
	const preparedBase = variants.map((variant, variantIdx) => {
		let agility = catalog.base.agility
		const boosts: Boost[] = []
		for (const buff of [...state.buffs, ...variant.buffs]) {
			if (buff.stat === "strength") boosts.push({ stat: "strength", value: buff.value, turns: Math.max(1, buff.turns) })
			else if (buff.stat === "agility") agility += buff.value
		}
		// Critiques dans la table (avant les boucliers de la cible, moteur `EffectDamage`) : une table par chance de critique.
		const own: Stats = { ...stats, critical: criticalChanceOf(agility) }
		return {
			variant, variantIdx, boosts, stats: own, wisdom: wisdomOf(env, state, variant),
			resolved: alive.map((enemy) => book.resolveBoost(own, boosts, 0, shieldOf(enemy)))
		}
	})
	const prepared: PreparedVariant[] = preparedBase.map((entry) => ({ ...entry, idle: 0 }))
	const query = { distance: 0, los: false, shape: 0, tp: 0, mask, held: state.held }
	// Crédit d'un boost de force sans tir, au tour 1 seulement (les tours simulés valent les boosts pour de vrai).
	const nearestIdx = alive.indexOf(startNearest.enemy)
	const idleOf = (index: number): number => {
		const pv = prepared[index]!
		const boost = pv.variant.boosts.find((candidate) => candidate.stat === "strength")
		if (k !== 0 || boost === undefined) return 0
		return idleBoostCredit(env, state.mp, startNearest.distance, startNearest.enemy, boost.turns, prepared[0]!, pv, nearestIdx, mask, state.held)
	}
	prepared.forEach((entry, index) => { entry.idle = idleOf(index) })
	// Famille d'un item, à l'indice de l'arme ou de la puce : un item d'éclaboussure partage les lancers de sa puce.
	const rootOf = (index: number): number => book.items[index]!.splash?.of ?? index
	// Table de la suite sur l'ennemi `b` : elle est jouée après le combo `combo` sur la cible, dont les tirs d'arme à bonus posent de la
	// force sur moi (`selfGainOf`) ; sans bonus, la table de la variante. Mémoïsée par (variante, ennemi, force posée).
	const boostedFollow = new Map<string, { readonly table: CombatTable; readonly netFactor: number }>()
	const followResolved = (pv: PreparedVariant, b: number, combo: Combo): { readonly table: CombatTable; readonly netFactor: number } => {
		const gain = book.selfBoosted ? selfGainOf(book.items, combo.items) : 0
		if (gain === 0) return pv.resolved[b]!
		const key = `${pv.variantIdx}:${b}:${gain}`
		let found = boostedFollow.get(key)
		if (found === undefined) {
			boostedFollow.set(key, found = book.resolveBoost(pv.stats, [...pv.boosts, { stat: "strength", value: gain, turns: 1 }], 0, shieldOf(alive[b]!)))
		}
		return found
	}
	// Combo de suite à `tp` PT (`FollowQuery`) : lecture prudente ; lecture large gardée si elle la bat et si chaque famille, lancers sur
	// la cible achevée compris, reste dans son `uses`. `count` : une unité de travail pour la lecture large (`followOf`).
	const followCombo = (table: CombatTable, query: FollowQuery, tp: number, count: boolean): Combo => {
		if (tp <= 0) return EMPTY_COMBO
		const usable = book.usableAt(query.distance, query.los, query.shape)
		const { distance, los, shape, held } = query
		// Aucun item utilisable sur `b` hors de ceux tirés sur `a` : pas de lecture (ni ligne de table à construire).
		const safe = (usable & query.mask) === 0 ? EMPTY_COMBO : table.read({ distance, los, shape, tp, mask: query.mask, held })
		if (query.wide === query.mask || (usable & query.wide) === 0) return safe
		if (count) budget.tick(1)
		const wide = table.read({ distance, los, shape, tp, mask: query.wide, held })
		if (!(wide.total > safe.total)) return safe
		const casts = query.casts.slice()
		for (const index of wide.items) {
			const root = rootOf(index)
			if (++casts[root]! > book.items[root]!.uses) return safe
		}
		return wide
	}
	// Relecture à `tp` PT (soin, bouclier, invocation ajoutés) : avec une suite, la suite est réduite d'abord (cible de la suite relue avec
	// les PT laissés par le combo qui achève la cible, lecture large validée comme à la première lecture, `followCombo` ; rien sur elle :
	// plus de suite) ; si ce combo n'est plus payable, la cible seule.
	const reread = (plan: Plan, tp: number): Reread => {
		const follow = plan.follow
		if (follow !== undefined && plan.combo.tp <= tp) {
			const resolved = followResolved(prepared[plan.variantIdx]!, follow.enemyIdx, plan.combo)
			const combo = followCombo(resolved.table, follow.query, tp - plan.combo.tp, false)
			return combo.items.length === 0 ? { combo: plan.combo, net: plan.net }
				: { combo: plan.combo, net: plan.net, follow: { ...follow, combo, net: combo.total * resolved.netFactor } }
		}
		const enemy = plan.target!
		const dx = plan.shotCell.x - enemy.cell.x
		const dy = plan.shotCell.y - enemy.cell.y
		const resolved = prepared[plan.variantIdx]!.resolved[plan.enemyIdx]!
		const distance = Math.abs(dx) + Math.abs(dy)
		const los = env.lineOfSight(plan.shotCell, enemy.cell)
		const shape = shapeOf(dx, dy)
		const splash = readySplash === 0 || distance > book.maxDistance ? 0 : env.aim(plan.shotCell, enemy.cell, distance, los, shape) & readySplash
		const combo = resolved.table.read({ distance, los, shape, tp, mask: mask | splash, held: state.held })
		return { combo, net: combo.total * resolved.netFactor }
	}
	// Nom du groupe : une chaîne par (variante, cible, combo), pas par candidat (les combos d'une table sont des objets stables).
	const groupNames: Array<Map<Combo, string>> = []
	const shotGroup = (variantIdx: number, enemyIdx: number, combo: Combo): string => {
		const slot = variantIdx * alive.length + enemyIdx
		let names = groupNames[slot]
		if (names === undefined) groupNames[slot] = names = new Map()
		let name = names.get(combo)
		if (name === undefined) names.set(combo, name = `${alive[enemyIdx]!.enemy.id}:${signatureOf(combo)}:${variantIdx}:0`)
		return name
	}
	const idleGroup = prepared.map((entry) => `-::${entry.variantIdx}:0`)
	// Groupes dans l'ordre de première apparition : il départage le classement des groupes, donc l'ordre des étapes de repli et de soin.
	const groups: Group[] = []
	const shotGroups = new Map<string, Group>()
	const idleGroups: Array<Group | undefined> = new Array(prepared.length)
	const newGroup = (name: string, pv: PreparedVariant, enemyIdx: number): Group => {
		const group: Group = { name, pv, enemyIdx, cells: [], costs: [], combos: [], stay: null, best: null }
		groups.push(group)
		return group
	}
	// Lecture par (variante, cible, classe de case), au premier besoin : une ligne de table se construit à sa première lecture, le
	// travail compté reste celui d'une lecture par case. Le groupe d'un tir naît avec son premier candidat.
	const classCount = (book.maxDistance + 1) * 6
	const reads = new Map<number, Array<ClassRead | undefined>>()
	const readClass = (pv: PreparedVariant, enemyIdx: number, distance: number, los: boolean, shape: number, splash: number): ClassRead => {
		query.distance = distance; query.los = los; query.shape = shape; query.tp = pv.variant.tp; query.mask = mask | splash
		const resolved = pv.resolved[enemyIdx]!
		const combo = resolved.table.read(query)
		return readOf(pv, enemyIdx, combo, combo.total * resolved.netFactor)
	}
	/** Issue d'un combo sur la cible `enemyIdx` (variante `pv`), comme `stepOf` : groupe, dégâts plafonnés, victoire, mise à mort, vol de vie. */
	const readOf = (pv: PreparedVariant, enemyIdx: number, combo: Combo, net: number): ClassRead => {
		if (combo.items.length === 0) return { combo, net, group: null, damage: 0, won: false, kills: false, finishes: false, before: 0, regained: 0, heal: 0 }
		const name = shotGroup(pv.variantIdx, enemyIdx, combo)
		let group = shotGroups.get(name)
		if (group === undefined) shotGroups.set(name, group = newGroup(name, pv, enemyIdx))
		const target = alive[enemyIdx]!
		const blow = blowOf(target, combo, net)
		const damage = blow.damage
		const sure = blow.before >= target.life * KILL_MARGIN
		const won = sure && wins(facts, target)
		const kills = blow.before >= target.life
		const heal = Math.min(missing, stealOf(blow, target, pv.wisdom))
		const before = blow.before
		if (target.regained === undefined) return { combo, net, group, damage, won, kills, finishes: sure && !won, before, regained: 0, heal }
		// Soin ennemi simulé, mêmes calculs que `stepOf` : PV regagnés retirés d'abord sans crédit, prime sur le reste.
		const regained = eatenOf(target, damage)
		return { combo, net, group, damage, won, kills, finishes: sure && !won, before, regained, heal, ...(kills && regained > 0 ? { killed: damage - regained } : {}) }
	}
	// Items qui agissent sur moi (`BookItem.onMe`), bits dans `book.items` ; 0 sans tel item.
	const hurting = book.hurtsMe ? book.items.reduce((bits, item, i) => item.onMe === undefined ? bits : bits | (1 << i), 0) : 0
	// Items de zone qui, visés sur chaque ennemi vivant, touchent une entité amie (fiche 128, `FriendlyFire.maskAt`), bits ; 0 : aucun.
	const bodies = bodiesOf(env, state)
	const harmful: readonly number[] = bodies.length === 0 ? alive.map(() => 0)
		: alive.map((enemy) => env.friends!.fire.maskAt(env.friends!.fire.bits, enemy.cell, bodies))
	// Une lecture peut avoir des combos de rechange (tir qui me blesse ou qui touche un ami) : le candidat sans tir n'est noté qu'une fois par case.
	const sparing = hurting !== 0 || harmful.some((bits) => bits !== 0)
	/** Lecture sur l'ennemi `enemyIdx` qui me blesse (`hurtsMe`) ou dont un item de zone touche une entité amie (`harmful`). */
	const harms = (combo: Combo, enemyIdx: number): boolean => (hurting !== 0 && hurtsMe(env, combo)) || castsAny(combo, harmful[enemyIdx]!)
	/**
	 * Combos de rechange d'une lecture qui me blesse ou touche une entité amie : la table donne le plus de dégâts, le score retire ce que je
	 * m'inflige et ce que je leur inflige (et un tour où mes tirs me tuent est mortel). Sont aussi examinés : les combos qui blessent à moins de
	 * PT (combos distincts de la même ligne, `CombatTable.row`) et le meilleur combo sans ces items, à défaut sans tir. Mémoïsés sur la lecture.
	 */
	const alternativesOf = (read: ClassRead, pv: PreparedVariant, enemyIdx: number, distance: number, los: boolean, shape: number, splash: number): readonly ClassRead[] => {
		if (read.alternatives !== undefined) return read.alternatives
		const resolved = pv.resolved[enemyIdx]!
		// Combos distincts par leurs lancers (`signatureOf`) : la ligne rend un objet par nombre de PT.
		const seen = new Set<string>([signatureOf(read.combo)])
		const combos: Combo[] = []
		const row = resolved.table.row({ distance, los, shape, mask: mask | splash, held: state.held })
		for (let t = Math.min(Math.floor(pv.variant.tp), book.maxTp) - 1; row !== null && t >= 1; t--) {
			const combo = row[t]!
			if (!harms(combo, enemyIdx) || seen.has(signatureOf(combo))) continue
			seen.add(signatureOf(combo))
			combos.push(combo)
		}
		const spare = resolved.table.read({ distance, los, shape, tp: pv.variant.tp, mask: (mask | splash) & ~(hurting | harmful[enemyIdx]!), held: state.held })
		combos.push(spare)
		budget.tick(combos.length)
		return read.alternatives = combos.map((combo) => readOf(pv, enemyIdx, combo, combo.total * resolved.netFactor))
	}
	const planOf = (entry: ZoneCell, enemyIdx: number, pv: PreparedVariant, combo: Combo, net: number, allyAid?: AllyAid, follow?: FollowUp): Plan => ({
		state, k, target: combo.items.length > 0 ? alive[enemyIdx]! : null, enemyIdx, variantIdx: pv.variantIdx, shotCell: entry.cell,
		finalCell: entry.cell, beforeMp: entry.cost, afterMp: 0, combo, net, variant: pv.variant, supports: [],
		startDistance: startNearest.distance, idleCredit: pv.idle, ...(allyAid === undefined ? {} : { allyAid }), ...(follow === undefined ? {} : { follow })
	})
	// Géométrie (forme, ligne de vue, éclaboussure) de chaque ennemi vivant depuis la case courante, calculée au premier besoin : par la
	// boucle des ennemis, ou plus tôt par une suite qui vise un ennemi pas encore parcouru (mêmes appels, une fois par case et ennemi).
	const geoAt: number[] = new Array(alive.length).fill(-1)
	const shapes: number[] = new Array(alive.length)
	const sights: boolean[] = new Array(alive.length)
	const splashes: number[] = new Array(alive.length)
	const geometry = (e: number, cell: Cell, cellIdx: number, distance: number): void => {
		if (geoAt[e] === cellIdx) return
		geoAt[e] = cellIdx
		const enemy = alive[e]!
		const shape = shapeOf(cell.x - enemy.cell.x, cell.y - enemy.cell.y)
		const inRange = distance <= book.maxDistance
		let los = false
		if (inRange && book.usableAt(distance, true, shape) !== book.usableAt(distance, false, shape)) los = env.lineOfSight(cell, enemy.cell)
		shapes[e] = shape
		sights[e] = los
		// Puce de zone visée sur une case voisine de l'ennemi : la lecture de la classe dépend aussi des items d'éclaboussure permis.
		splashes[e] = readySplash === 0 || !inRange ? 0 : env.aim(cell, enemy.cell, distance, los, shape) & readySplash
	}
	// Suites (« achever puis entamer ») : une puce et ses items d'éclaboussure forment une famille, qui partage ses lancers.
	let families: number[] | null = null
	const familyOf = (index: number): number => {
		if (families === null) {
			const bits = book.items.map((_, i) => 1 << i)
			for (const group of book.splashGroups) {
				let family = 1 << group.of
				for (const level of group.levels) family |= 1 << level
				bits[group.of] = family
				for (const level of group.levels) bits[level] = family
			}
			families = bits
		}
		return families[index]!
	}
	/**
	 * Combo le moins cher qui achève la cible de `read` (lecture qui la tue avec la marge) : le plus petit T de la même ligne mémoïsée
	 * (meilleur combo de coût ≤ T, dégâts croissants avec T : recherche dichotomique) qui la tue encore avec la marge ; `read.combo` (T =
	 * ses PT) au pire. Mêmes calculs que `readClass` et `stepOf`.
	 */
	const finisherOf = (read: ClassRead, pv: PreparedVariant, enemyIdx: number, distance: number, los: boolean, shape: number, splash: number): Finisher => {
		if (read.finisher !== undefined) return read.finisher
		const resolved = pv.resolved[enemyIdx]!
		const target = alive[enemyIdx]!
		const row = resolved.table.row({ distance, los, shape, mask: mask | splash, held: state.held })!
		// Une unité par recherche (quelques lectures de la ligne déjà construite), comme une lecture de suite (`followOf`).
		budget.tick(1)
		let low = 1
		let high = Math.min(Math.floor(pv.variant.tp), book.maxTp)
		// `high` tue toujours (la lecture `read` le fait) : le T rendu tue, le plus petit si les dégâts avant son tour croissent avec T.
		while (low < high) {
			const middle = (low + high) >> 1
			const combo = row[middle]!
			if (blowOf(target, combo, combo.total * resolved.netFactor).before >= target.life * KILL_MARGIN) high = middle
			else low = middle + 1
		}
		const combo = row[high]!
		let used = 0
		let held = state.held
		const casts: number[] = new Array(book.items.length).fill(0)
		for (const index of combo.items) {
			used |= familyOf(index)
			casts[rootOf(index)]!++
			if (book.items[index]!.isWeapon) held = index
		}
		let spent = 0
		for (const index of combo.items) if (casts[rootOf(index)]! >= book.items[rootOf(index)]!.uses) spent |= familyOf(index)
		return read.finisher = { combo, net: combo.total * resolved.netFactor, used, spent, casts, held, follows: new Map() }
	}
	/**
	 * Suite de `read` (variante `pv`, cible `a` achevée) sur l'ennemi `b` depuis la case courante : lecture de la table de `b` à sa classe
	 * de case (éclaboussure comprise), avec les PT laissés par le combo le moins cher qui achève `a` et son arme en main : lecture prudente
	 * sans ses items, puis lecture large sans ses seuls items épuisés, gardée si elle est légale et meilleure (`followCombo`). Mémoïsée
	 * par (lecture de `a`, classe de case de `b`) ; null si `b` est hors de portée, meurt avec `a` ou si rien ne le touche.
	 */
	const followOf = (read: ClassRead, pv: PreparedVariant, a: number, b: number, cell: Cell, cellIdx: number,
		aDistance: number, aLos: boolean, aShape: number, aSplash: number): ClassRead | null => {
		const distance = distances[b]!
		// `b` invocation de `a` : il meurt avec lui (`StateFacts.summons`), pas de suite sur lui.
		if (distance > book.maxDistance || facts.summons.get(alive[a]!.enemy.id)?.includes(alive[b]!.enemy.id)) return null
		geometry(b, cell, cellIdx, distance)
		const los = sights[b]!
		const shape = shapes[b]!
		const splash = splashes[b]!
		// Aucun item prêt ne touche `b` d'ici : pas de suite, sans chercher le combo qui achève `a`.
		if ((book.usableAt(distance, los, shape) & (mask | splash)) === 0) return null
		const finisher = finisherOf(read, pv, a, aDistance, aLos, aShape, aSplash)
		const slot = (splash * alive.length + b) * classCount + (distance * 2 + (los ? 1 : 0)) * 3 + shape
		const known = finisher.follows.get(slot)
		if (known !== undefined) return known
		budget.tick(1)
		const resolved = followResolved(pv, b, finisher.combo)
		const followQuery: FollowQuery = {
			distance, los, shape, mask: (mask | splash) & ~finisher.used, wide: (mask | splash) & ~finisher.spent, held: finisher.held, casts: finisher.casts
		}
		const combo = followCombo(resolved.table, followQuery, pv.variant.tp - finisher.combo.tp, true)
		let found: ClassRead | null = null
		if (combo.items.length > 0) {
			const target = alive[a]!
			const other = alive[b]!
			const net = combo.total * resolved.netFactor
			// Mêmes calculs que `stepOf` : dégâts plafonnés par cible, prime sur les cibles tuées, PV regagnés retirés d'abord sans crédit,
			// victoire si rien d'autre ne reste (`wins`).
			const finished = blowOf(target, finisher.combo, finisher.net)
			const first = finished.damage
			const blow = blowOf(other, combo, net)
			const second = blow.damage
			const followSure = blow.before >= other.life * KILL_MARGIN
			const name = `${target.enemy.id}:${signatureOf(finisher.combo)}:${pv.variantIdx}:0>${other.enemy.id}:${signatureOf(combo)}`
			let group = shotGroups.get(name)
			if (group === undefined) { shotGroups.set(name, group = newGroup(name, pv, a)); group.follows = [] }
			found = {
				combo: finisher.combo, net: finisher.net, group, damage: first + second, won: followSure && wins(facts, target, other), kills: true, finishes: true,
				before: finished.before,
				killed: first - (target.regained ?? 0) + (blow.before >= other.life ? second - (other.regained ?? 0) : 0), followSure,
				regained: facts.regaining ? eatenOf(target, first) + eatenOf(other, second) : 0,
				heal: Math.min(missing, stealOf(finished, target, pv.wisdom) + stealOf(blow, other, pv.wisdom)),
				follow: { target: other, enemyIdx: b, combo, net, query: followQuery }
			}
		}
		finisher.follows.set(slot, found)
		return found
	}
	// Tour 1 : soutiens d'allié possibles (`allyAidsOf` : puce de soin pur prête × poireau allié blessé ; puce de boost prête × poireau
	// allié, valeur > 0), essayés à chaque case candidate d'où la puce atteint l'allié ; chacun forme ses propres groupes (repli et
	// soin/bouclier comme les autres), le score tranche. Lanceur : moi, poireau ou bulbe (un bulbe mort retire ses effets : valeur pondérée
	// par sa survie, `AllySupport.ts`).
	const allyOptions: AllyAid[] = k === 0 && env.allies !== undefined && env.allies.length > 0
		? allyAidsOf(env.catalog, env.allies, { bulb: isAllySummon(env.me) }, (chip) => state.cooldowns[env.catalog.chipIndex.get(chip)!] === 0,
			() => true)
		: []
	const allyGroups = new Map<string, Group>()
	const viewOf = (cell: Cell, danger: number, nearest: number, progress: number): CellView =>
		({ facts, danger, distance: nearest, progress, prefix: `${cell.id}:${cell.id}:` })
	const prune = keep !== undefined && keep >= 1 && k > 0
	// Tours simulés avec un soigneur dont le soin coûte des PT (`BeamEnv.healers`) : seul cas où un tir change sa part du danger (`hurtHealer`).
	const paying = k > 0 && env.healers !== undefined
	// Tours simulés : `scratch` (champs de `TurnOutcome`) et `probe` (rang) notent un candidat sans allocation ; `top` : les `keep` meilleurs.
	const scratch = {
		damage: 0, heal: 0, shield: 0, exposed: 0, rate: undefined as number | undefined, lossCap: undefined as number | undefined, kills: false, won: false, progress: 0,
		tpSpent: 0, boostsCast: 0, regained: 0, killed: undefined as number | undefined
	}
	const followScratch = {
		damage: 0, heal: 0, shield: 0, exposed: 0, rate: undefined as number | undefined, lossCap: undefined as number | undefined, kills: true, won: false, progress: 0,
		tpSpent: 0, boostsCast: 0, killed: 0, regained: 0
	}
	const probe = { score: 0, danger: 0, tpUsed: 0, beforeMp: 0, afterMp: 0, seq: 0 }
	const top: Pending[] = []
	// Candidat noté par son étape (combo qui agit sur moi, `hurtsMe` : dégâts sûrs et vulnérabilité sur moi, que la notation par la case ne
	// lit pas) : même rang que les autres, l'étape est gardée pour le raffinement.
	const noteBuilt = (step: TurnStep, read: ClassRead, group: Group, entry: ZoneCell, enemyIdx: number, nearest: number, progress: number, danger: number): void => {
		probe.score = step.score; probe.danger = step.danger; probe.tpUsed = step.tpUsed; probe.beforeMp = entry.cost; probe.seq = candidates
		const leads = group.best === null || betterStep(probe, group.best) < 0
		const ranks = top.length < keep! || rankOrder(probe, top[top.length - 1]!) < 0
		if (!leads && !ranks) return
		const pending: Pending = {
			score: step.score, danger: step.danger, cellDanger: danger, tpUsed: step.tpUsed, beforeMp: entry.cost, afterMp: 0, seq: candidates,
			entry, enemyIdx, read, nearest, progress, group, step: null, built: step
		}
		if (leads) group.best = pending
		if (ranks) insertTop(top, pending, keep!)
	}
	const relative = Math.min(100, facts.relative)
	// Boucliers actifs : exposition coup par coup (`shieldedExposure`) ; sinon le danger tel quel, sans lecture des coups.
	const shielded = facts.absolute !== 0 || relative !== 0
	const accept = facts.duel === null ? 1 : facts.duel.accept
	const limit = state.life * accept
	// Plafond de la perte attendue d'un candidat (fiche 131, `TurnOutcome.lossCap`) : mes PV de l'état plus son soin (`ClassRead.heal`), au
	// facteur de risque du duel de l'exposé jugé. Le soin est positif : une perte sous `life` n'atteint jamais le plafond.
	const life = state.life
	const riskScale = facts.duel !== null && facts.duel.riskScale !== 1 ? facts.duel.riskScale : 1
	// Limite létale relevée par le vol de vie d'une lecture (`ClassRead.heal`), comme `stepOf` : (PV + soin) × acceptation du duel.
	const lethalOf = (bare: number, healed: number): boolean => bare >= (state.life + healed) * accept ||
		(facts.duel !== null && facts.duel.accept > 1 && bare >= STANDOFF_NEVER_EXPOSED * state.life)
	const distances: number[] = new Array(alive.length)
	// Case (indice) du dernier candidat sans tir de chaque variante : un seul par case et variante, combos de rechange compris.
	const idleAt: number[] = new Array(prepared.length).fill(-1)
	// Danger de l'état de chaque case de la zone (même indice que `zone.cells`) : la boucle le calcule pour toutes, le repli le relit.
	const dangers: number[] = new Array(zone.cells.length)
	let candidates = 0
	// Sous-phases mesurées (`env.meter`) : quelques lectures d'opérations par appel, jamais par candidat. Coupure : la boucle des candidats
	// est comptée jusqu'à la coupure, le raffinement du nœud coupé ne l'est pas (le total du niveau reste exact).
	const meter = env.meter
	let mark = budget.ops()
	try {
		for (let cellIdx = 0; cellIdx < zone.cells.length; cellIdx++) {
			const entry = zone.cells[cellIdx]!
			budget.tick(1)
			const cell = entry.cell
			// Distance à chaque ennemi vivant (les suites les lisent) ; le plus proche (ennemi du candidat sans tir, recul) est le premier à
			// égalité, comme `nearestAlive`.
			let closest = 0
			for (let e = 0; e < alive.length; e++) {
				distances[e] = Math.abs(alive[e]!.cell.x - cell.x) + Math.abs(alive[e]!.cell.y - cell.y)
				if (distances[e]! < distances[closest]!) closest = e
			}
			const nearest = distances[closest]!
			const progress = progressOf(walk, state, cell)
			const danger = stateDanger(env, facts, cell, k)
			dangers[cellIdx] = danger
			const view = prune ? null : viewOf(cell, danger, nearest, progress)
			// Tours simulés : tour non gagné, crédit des boucliers actifs, exposition et létalité de la case ; note sans tir au premier besoin.
			let credit = 0
			let exposed = 0
			let judged = 0
			let lethal = false
			// Fraction de la perte attendue de la case (fiche 116), sans les morts de l'état : un soigneur blessé garde sa part (`hurt`). Perte
			// attendue à cette fraction (`loss`), plafonnée par mes PV de chaque candidat (fiche 131, `TurnOutcome.lossCap`).
			let rate: number | undefined
			let loss = 0
			if (prune) {
				// Borne pour la létalité (`exposed`), coups des plans retenus pour le score (`felt`), comme `stepOf`.
				const bounded = Math.min(danger, facts.absolute + danger * relative / 100)
				exposed = danger - bounded
				const hits = shielded ? shieldedExposure(env, cell, k, facts.enemies, danger, facts.dead, facts.absolute, relative, facts.healing) : null
				const felt = hits ?? exposed
				credit = hits === null ? bounded : danger - hits
				judged = facts.duel !== null && facts.duel.riskScale !== 1 ? felt * facts.duel.riskScale : felt
				lethal = exposed >= limit || (facts.duel !== null && facts.duel.accept > 1 && exposed >= STANDOFF_NEVER_EXPOSED * state.life)
				rate = env.lossRateAt === undefined ? undefined : env.lossRateAt(cell, k, facts.enemies, facts.dead)
				loss = env.objective.expectedLoss(felt, rate)
			}
			let idleScore: number | null = null
			for (let enemyIdx = 0; enemyIdx < alive.length; enemyIdx++) {
				const enemy = alive[enemyIdx]!
				budget.tick(variants.length)
				// Tours simulés, tir qui tue cet ennemi sans gagner : mêmes termes sans sa part du danger, au premier besoin (une fois par case et cible).
				let killDanger = -1
				let killCredit = 0
				let killExposed = 0
				let killJudged = 0
				let killLethal = false
				let killRate: number | undefined
				let killLoss = 0
				// Tir qui blesse sans le tuer un soigneur à PV pleins (`hurtHealer`) : mêmes termes moins ce que son soin lui prend, au premier besoin.
				let hurt: CellTerms | null = null
				const distance = distances[enemyIdx]!
				const inRange = distance <= book.maxDistance
				geometry(enemyIdx, cell, cellIdx, distance)
				const shape = shapes[enemyIdx]!
				const los = sights[enemyIdx]!
				const splash = splashes[enemyIdx]!
				let row: Array<ClassRead | undefined> | undefined
				for (const pv of prepared) {
					if (entry.cost > state.mp + pv.variant.mpGain) continue
					let read = NO_READ
					if (inRange && pv.variant.tp > 0) {
						if (row === undefined) {
							const slot = (splash * alive.length + enemyIdx) * classCount + (distance * 2 + (los ? 1 : 0)) * 3 + shape
							row = reads.get(slot)
							if (row === undefined) reads.set(slot, row = new Array(prepared.length))
						}
						read = row[pv.variantIdx] ??= readClass(pv, enemyIdx, distance, los, shape, splash)
					}
					const shot = read.group !== null
					// Sans tir : un seul candidat par case et variante, contre l'ennemi le plus proche (la cible désignée tant qu'elle vit).
					if (!shot && (enemyIdx !== closest || (sparing && idleAt[pv.variantIdx] === cellIdx))) continue
					candidates++
					const group = read.group ?? (idleGroups[pv.variantIdx] ??= newGroup(idleGroup[pv.variantIdx]!, pv, -1))
					if (!shot) { if (sparing) idleAt[pv.variantIdx] = cellIdx }
					else if (env.allowRetreat) { group.cells.push(cellIdx); group.costs.push(entry.cost); group.combos.push(read.combo) }
					// Tir qui me blesse (`hurtsMe`) ou touche une entité amie (`harmful`) : noté par son étape, et ses combos de rechange examinés (plus bas).
					const wounds = sparing && shot && harms(read.combo, enemyIdx)
					if (!prune) {
						const step = stepOf(env, planOf(entry, enemyIdx, pv, read.combo, read.net), view!, group.name)
						sink.push(step)
						if (group.stay === null || betterStep(step, group.stay) < 0) group.stay = step
						for (let h = 0; h < allyOptions.length; h++) {
							const allyAid = allyOptions[h]!
							const tp = pv.variant.tp - allyAid.cost
							// Une puce de boost lancée sur moi par cette variante ne peut pas l'être aussi sur l'allié.
							if (tp < 0 || pv.variant.boosts.some((boost) => boost.chip === allyAid.chip) ||
								!canCastFrom(env, allyAid.chip, cell, allyAid.ally.cell)) continue
							budget.tick(1)
							// Le soin passe d'abord : le combo est relu avec les PT qui restent.
							let combo = read.combo
							let net = read.net
							if (shot && combo.tp > tp) {
								query.distance = distance; query.los = los; query.shape = shape; query.tp = tp; query.mask = mask | splash
								const resolved = pv.resolved[enemyIdx]!
								combo = resolved.table.read(query)
								net = combo.total * resolved.netFactor
							}
							const shoots = combo.items.length > 0
							if (!shoots && enemyIdx !== closest) continue
							const name = `${shoots ? shotGroup(pv.variantIdx, enemyIdx, combo) : idleGroup[pv.variantIdx]!}:h${h}`
							let healGroup = allyGroups.get(name)
							if (healGroup === undefined) {
								allyGroups.set(name, healGroup = newGroup(name, pv, shoots ? enemyIdx : -1))
								healGroup.allyAid = allyAid
							}
							if (shoots && env.allowRetreat) { healGroup.cells.push(cellIdx); healGroup.costs.push(entry.cost); healGroup.combos.push(combo) }
							const healed = stepOf(env, planOf(entry, enemyIdx, pv, combo, net, allyAid), view!, name)
							sink.push(healed)
							if (healGroup.stay === null || betterStep(healed, healGroup.stay) < 0) healGroup.stay = healed
						}
					} else if (wounds) {
						noteBuilt(stepOf(env, planOf(entry, enemyIdx, pv, read.combo, read.net), viewOf(cell, danger, nearest, progress), group.name),
							read, group, entry, enemyIdx, nearest, progress, danger)
					} else {
						// Même calcul que `stepOf` sans soin ni bouclier lancé : tir (issue de la classe) ou sans tir (une note par case).
						const tpUsed = read.combo.tp + pv.variant.cost
						const finishes = read.finishes
						if (finishes && killDanger < 0) {
							killDanger = withFreed(env, facts, withoutFallen(env, facts, danger, cell, k, enemy), cell, k, fallenWith(facts, enemy))
							const bounded = Math.min(killDanger, facts.absolute + killDanger * relative / 100)
							killExposed = killDanger - bounded
							const hits = shielded
								? shieldedExposure(env, cell, k, facts.enemies, killDanger, [...facts.dead, ...fallenWith(facts, enemy)], facts.absolute, relative, facts.healing) : null
							const felt = hits ?? killExposed
							killCredit = hits === null ? bounded : killDanger - hits
							killJudged = facts.duel !== null && facts.duel.riskScale !== 1 ? felt * facts.duel.riskScale : felt
							killLethal = killExposed >= limit || (facts.duel !== null && facts.duel.accept > 1 && killExposed >= STANDOFF_NEVER_EXPOSED * state.life)
							killRate = env.lossRateAt === undefined ? undefined : env.lossRateAt(cell, k, facts.enemies, [...facts.dead, ...fallenWith(facts, enemy)])
							killLoss = env.objective.expectedLoss(felt, killRate)
						}
						// Termes du candidat : ceux de la case ; sans la part de la cible qu'il tue (`kill*`) ; ou moins ce que son soin prend à un
						// soigneur à PV pleins qu'il blesse sans le tuer (`hurtHealer`, `hurt`, une fois par case et cible). Sur ce danger, comme
						// `stepOf` : crédit et exposé jugé coup par coup sous mes boucliers (`shieldedExposure`), létalité sur la borne (`cellExposed`).
						let rankDanger = danger
						let cellCredit = credit
						let cellExposed = exposed
						let cellJudged = judged
						let cellLethal = lethal
						let cellRate = rate
						let cellLoss = loss
						if (finishes) {
							rankDanger = killDanger; cellCredit = killCredit; cellExposed = killExposed; cellJudged = killJudged; cellLethal = killLethal; cellRate = killRate
							cellLoss = killLoss
						} else if (paying && shot && !read.won && hurtHealer(env, facts, enemy, enemy.life - read.before, k)) {
							if (hurt === null) {
								const hurtDanger = Math.max(0, danger - healCut(env, cell, enemy.enemy.id, k, facts.enemies))
								const bounded = Math.min(hurtDanger, facts.absolute + hurtDanger * relative / 100)
								const hurtExposed = hurtDanger - bounded
								const hits = shielded
									? shieldedExposure(env, cell, k, facts.enemies, hurtDanger, facts.dead, facts.absolute, relative, [...facts.healing, enemy.enemy.id]) : null
								const felt = hits ?? hurtExposed
								hurt = {
									danger: hurtDanger, credit: hits === null ? bounded : hurtDanger - hits, exposed: hurtExposed,
									judged: facts.duel !== null && facts.duel.riskScale !== 1 ? felt * facts.duel.riskScale : felt,
									lethal: hurtExposed >= limit || (facts.duel !== null && facts.duel.accept > 1 && hurtExposed >= STANDOFF_NEVER_EXPOSED * state.life),
									loss: env.objective.expectedLoss(felt, rate)
								}
							}
							rankDanger = hurt.danger; cellCredit = hurt.credit; cellExposed = hurt.exposed; cellJudged = hurt.judged; cellLethal = hurt.lethal
							cellLoss = hurt.loss
						}
						const heal = read.heal
						const atLethal = !read.won && (heal > 0 ? lethalOf(cellExposed, heal) : cellLethal)
						let score: number
						if (shot || idleScore === null) {
							scratch.damage = read.damage
							scratch.heal = Math.min(heal, creditable)
							scratch.shield = read.won ? 0 : cellCredit
							scratch.exposed = read.won ? 0 : cellJudged
							scratch.rate = cellRate
							scratch.lossCap = cellLoss > life && cellLoss > life + heal ? (life + heal) * riskScale : undefined
							scratch.kills = read.kills
							scratch.won = read.won
							scratch.progress = progress
							if (facts.regaining) { scratch.regained = read.regained; scratch.killed = read.killed }
							score = env.objective.score(scratch) - (atLethal ? deathOf(env, state, cellExposed - (state.life + heal) * accept) : 0)
							if (!shot) idleScore = score
						} else score = idleScore
						probe.score = score; probe.danger = rankDanger; probe.tpUsed = tpUsed; probe.beforeMp = entry.cost; probe.seq = candidates
						const leads = group.best === null || betterStep(probe, group.best) < 0
						const ranks = top.length < keep! || rankOrder(probe, top[top.length - 1]!) < 0
						if (leads || ranks) {
							const pending: Pending = {
								score, danger: rankDanger, cellDanger: danger, tpUsed, beforeMp: entry.cost, afterMp: 0, seq: candidates, entry, enemyIdx,
								read, nearest, progress, group, step: null
							}
							if (leads) group.best = pending
							if (ranks) insertTop(top, pending, keep!)
						}
					}
					// Tir qui me blesse ou touche un ami : ses combos de rechange (`alternativesOf`), chacun noté par son étape, comme un candidat de la case.
					if (wounds) {
						for (const alt of alternativesOf(read, pv, enemyIdx, distance, los, shape, splash)) {
							const fires = alt.group !== null
							if (!fires && idleAt[pv.variantIdx] === cellIdx) continue
							candidates++
							const altGroup = alt.group ?? (idleGroups[pv.variantIdx] ??= newGroup(idleGroup[pv.variantIdx]!, pv, -1))
							if (!fires) idleAt[pv.variantIdx] = cellIdx
							if (fires && env.allowRetreat) { altGroup.cells.push(cellIdx); altGroup.costs.push(entry.cost); altGroup.combos.push(alt.combo) }
							const step = stepOf(env, planOf(entry, enemyIdx, pv, alt.combo, alt.net), view ?? viewOf(cell, danger, nearest, progress), altGroup.name)
							if (prune) noteBuilt(step, alt, altGroup, entry, enemyIdx, nearest, progress, danger)
							else {
								sink.push(step)
								if (altGroup.stay === null || betterStep(step, altGroup.stay) < 0) altGroup.stay = step
							}
						}
					}
					// Suites (« achever puis entamer ») : le tir achève sa cible sans gagner ; chaque autre ennemi vivant reçoit les PT laissés par
					// le combo le moins cher qui l'achève, depuis la même case. Un candidat de plus par ennemi touché, noté par le même score.
					if (!read.finishes) continue
					for (let other = 0; other < alive.length; other++) {
						if (other === enemyIdx) continue
						const followRead = followOf(read, pv, enemyIdx, other, cell, cellIdx, distance, los, shape, splash)
						if (followRead === null) continue
						candidates++
						const followGroup = followRead.group!
						const follow = followRead.follow!
						if (env.allowRetreat) {
							followGroup.cells.push(cellIdx); followGroup.costs.push(entry.cost); followGroup.combos.push(followRead.combo); followGroup.follows!.push(follow)
						}
						if (!prune) {
							const step = stepOf(env, planOf(entry, enemyIdx, pv, followRead.combo, followRead.net, undefined, follow), view!, followGroup.name)
							sink.push(step)
							if (followGroup.stay === null || betterStep(step, followGroup.stay) < 0) followGroup.stay = step
							continue
						}
						if (sparing && (harms(followRead.combo, enemyIdx) || harms(follow.combo, other))) {
							noteBuilt(stepOf(env, planOf(entry, enemyIdx, pv, followRead.combo, followRead.net, undefined, follow), viewOf(cell, danger, nearest, progress),
								followGroup.name), followRead, followGroup, entry, enemyIdx, nearest, progress, danger)
							continue
						}
						// Même calcul que `stepOf` : sans la part de la cible achevée (`killDanger`, déjà lu par le tir ordinaire) ni, tuée avec la
						// marge, celle de la cible de la suite ; tour gagné : aucune part retirée, rien d'exposé.
						const tpUsed = followRead.combo.tp + follow.combo.tp + pv.variant.cost
						const won = followRead.won
						// Corps de la cible de la suite aussi retiré (fiche 210) : relecture sans les deux, moins celle sans la cible seule (dans `killDanger`).
						let rankDanger = won ? danger : !followRead.followSure ? killDanger : Math.max(0,
							withoutFallen(env, facts, killDanger, cell, k, follow.target, enemy) +
							freedGain(env, cell, k, [...facts.dead, ...fallenWith(facts, enemy), ...fallenWith(facts, follow.target)], facts.enemies) -
							freedGain(env, cell, k, [...facts.dead, ...fallenWith(facts, enemy)], facts.enemies))
						// Cible de la suite blessée sans être tuée : un soigneur à PV pleins se soignera (`hurtHealer`), même calcul que `stepOf`.
						let payers = facts.healing
						if (paying && !won) {
							const hit = follow.target
							if (hurtHealer(env, facts, hit, hit.life - blowOf(hit, follow.combo, follow.net).before, k)) {
								rankDanger = Math.max(0, rankDanger - healCut(env, cell, hit.enemy.id, k, facts.enemies))
								payers = [...payers, hit.enemy.id]
							}
						}
						// Sur ce danger, comme `stepOf` : mes boucliers coup par coup pour le score, la borne pour la létalité.
						const bounded = Math.min(rankDanger, facts.absolute + rankDanger * relative / 100)
						const bare = won ? 0 : rankDanger - bounded
						const hits = won || !shielded ? null : shieldedExposure(env, cell, k, facts.enemies, rankDanger,
							[...facts.dead, ...fallenWith(facts, enemy), ...(followRead.followSure ? fallenWith(facts, follow.target) : [])], facts.absolute, relative, payers)
						const felt = hits ?? bare
						const shield = hits === null ? bounded : rankDanger - hits
						const heal = followRead.heal
						const atLethal = !won && lethalOf(bare, heal)
						followScratch.damage = followRead.damage
						followScratch.heal = Math.min(heal, creditable)
						followScratch.shield = won ? 0 : shield
						followScratch.exposed = facts.duel !== null && facts.duel.riskScale !== 1 ? felt * facts.duel.riskScale : felt
						followScratch.rate = won || env.lossRateAt === undefined ? undefined : env.lossRateAt(cell, k, facts.enemies,
							[...facts.dead, ...fallenWith(facts, enemy), ...(followRead.followSure ? fallenWith(facts, follow.target) : [])])
						const followLoss = env.objective.expectedLoss(felt, followScratch.rate)
						followScratch.lossCap = followLoss > life && followLoss > life + heal ? (life + heal) * riskScale : undefined
						followScratch.won = won
						followScratch.progress = progress
						followScratch.killed = followRead.killed!
						if (facts.regaining) followScratch.regained = followRead.regained
						const score = env.objective.score(followScratch) - (atLethal ? deathOf(env, state, bare - (state.life + heal) * accept) : 0)
						probe.score = score; probe.danger = rankDanger; probe.tpUsed = tpUsed; probe.beforeMp = entry.cost; probe.seq = candidates
						const leads = followGroup.best === null || betterStep(probe, followGroup.best) < 0
						const ranks = top.length < keep! || rankOrder(probe, top[top.length - 1]!) < 0
						if (!leads && !ranks) continue
						const pending: Pending = {
							score, danger: rankDanger, cellDanger: danger, tpUsed, beforeMp: entry.cost, afterMp: 0, seq: candidates, entry, enemyIdx,
							read: followRead, nearest, progress, group: followGroup, step: null
						}
						if (leads) followGroup.best = pending
						if (ranks) insertTop(top, pending, keep!)
					}
				}
			}
		}
	} finally {
		const now = budget.ops()
		meter.candidates += now - mark
		mark = now
	}
	let supportOps = 0
	let summonOps = 0
	budget.tick(candidates) // regroupement et tri des candidats
	if (env.trace !== undefined && k === 0) env.trace.candidates = sink
	// Raffinement par GROUPE d'actions, classé sur le potentiel (danger final nul) et non sur le score « sur place » : une
	// attaque dont la case de tir est létale vaut tout autant si on la quitte après le tir (combat 55005067, tour 5).
	const ranked = groups.map((group) => {
		if (!prune) {
			const stay = group.stay!
			return { group, tpUsed: stay.tpUsed, ceiling: stay.target === null ? stay.score : ceilingOf(env, stay) }
		}
		const best = group.best!
		if (best.built !== undefined) return { group, tpUsed: best.tpUsed, ceiling: ceilingOf(env, best.built) }
		const { damage, kills, won, killed, regained, heal } = best.read
		return {
			group, tpUsed: best.tpUsed, ceiling: best.read.group === null ? best.score : env.objective.score({
				damage, heal, shield: 0, exposed: 0, kills, won, progress: best.progress, tpSpent: best.tpUsed,
				boostsCast: group.pv.variant.boosts.length, ...(killed === undefined ? {} : { killed }), ...(regained > 0 ? { regained } : {})
			})
		}
	}).sort((a, b) => b.ceiling - a.ceiling || a.tpUsed - b.tpUsed).slice(0, REFINE_KEEP)
	if (prune) {
		// Construits à leur rang d'arrivée : les `keep` meilleurs, le meilleur des `keep` meilleurs groupes et des groupes raffinés.
		const leaders: Pending[] = []
		for (const group of groups) insertTop(leaders, group.best!, keep!)
		const retained = [...top, ...leaders, ...ranked.map(({ group }) => group.best!)].sort((a, b) => a.seq - b.seq)
		for (const pending of retained) {
			if (pending.step !== null) continue
			const { entry, read, group } = pending
			pending.step = pending.built ?? stepOf(env, planOf(entry, pending.enemyIdx, group.pv, read.combo, read.net, undefined, read.follow),
				viewOf(entry.cell, pending.cellDanger, pending.nearest, pending.progress), group.name)
			sink.push(pending.step)
		}
	}
	for (const { group } of ranked) {
		budget.tick(4)
		const stay = prune ? group.best!.step! : group.stay!
		let best = stay
		let retreat: TurnStep | null = null
		const reached = { reachedMp: 0 }
		const mp = state.mp + group.pv.variant.mpGain
		if (env.allowRetreat && stay.target !== null && mp > 0) {
			const found = bestRetreat(env, zone, group.cells, group.costs, k, mp, dangers, finishedOf(stay.plan, facts), facts.healing,
				hurtHealersOf(env, facts, stay.plan), facts, reached)
			if (found !== null) {
				// L'étape de repli part du plan de la case de tir d'origine (et de sa suite).
				const combo = group.combos[found.origin]!
				const plan = planOf(zone.cells[group.cells[found.origin]!]!, group.enemyIdx, group.pv, combo, combo.total * group.pv.resolved[group.enemyIdx]!.netFactor,
					group.allyAid, group.follows?.[found.origin])
				retreat = stepOf(env, { ...plan, finalCell: found.finalCell, afterMp: found.afterMp }, undefined, group.name)
				sink.push(retreat)
				if (betterStep(retreat, best) < 0) best = retreat
			}
		}
		if (env.trace !== undefined && k === 0) env.trace.groups.set(stay.group, { stay, retreat, reachedMp: reached.reachedMp })
		const before = budget.ops()
		const support = bestSupport(env, state, best, reread)
		supportOps += budget.ops() - before
		if (support !== null) sink.push(support)
		if (env.summon === null) continue
		const start = budget.ops()
		for (const option of env.summon.options) {
			const summoned = bestSummon(env, state, best, option, k, reread)
			if (summoned !== null) sink.push(summoned)
		}
		summonOps += budget.ops() - start
	}
	meter.retreat += budget.ops() - mark - supportOps - summonOps
	meter.support += supportOps
	meter.summon += summonOps
}

/**
 * Crédit d'un boost de force posé sans tir. Un boost compte pour de vrai quand le tour suivant est simulé ; sinon (niveau 2
 * non ouvert) un plan « boost seul » vaudrait le plan vide. Contact estimé : l'ennemi avance de ses pas des tours simulés (`stepsOf`, ses
 * PM sans modèle) et moi de mes PM, le premier tir est possible au tour `s` = max(1, ⌈(distance − mes PM − portée max) / (mes PM + ses
 * pas)⌉) (1 si l'écart est nul ; jamais si personne n'avance) ; le boost de durée `d`
 * (le tour du lancer compte pour 1) couvre `d − s` tours de tir. Crédit = `IDLE_BOOST_SHOT_WEIGHT` × `d − s` × gain de dégâts
 * du meilleur tour de tir avec ce boost (au meilleur éloignement, tous mes PT, plafonné aux PV de la cible). 0 si `d − s` ≤ 0.
 */
function idleBoostCredit(
	env: BeamEnv, mp: number, distance: number, target: SimEnemy, duration: number,
	plain: { resolved: ReadonlyArray<{ table: CombatTable; netFactor: number }> },
	boosted: { resolved: ReadonlyArray<{ table: CombatTable; netFactor: number }> },
	enemyIdx: number, mask: number, held: number
): number {
	const book = env.catalog.book
	const gap = distance - mp - book.maxDistance
	const speed = mp + (env.stepsOf === undefined ? target.enemy.mp : env.stepsOf(target.enemy))
	const contact = gap <= 0 ? 1 : speed > 0 ? Math.ceil(gap / speed) : Number.POSITIVE_INFINITY
	const covered = duration - contact
	if (covered <= 0) return 0
	let gain = 0
	for (let d = 1; d <= book.maxDistance; d++) {
		const query = { distance: d, los: true, shape: SHAPE.LINE, tp: env.catalog.base.tp, mask, held }
		const a = plain.resolved[enemyIdx]!
		const b = boosted.resolved[enemyIdx]!
		env.budget.tick(1)
		gain = Math.max(gain, b.table.read(query).total * b.netFactor - a.table.read(query).total * a.netFactor)
	}
	return IDLE_BOOST_SHOT_WEIGHT * covered * Math.min(gain, target.life)
}

/**
 * Case d'un ennemi après son tour, mémoïsée par (case de l'ennemi, ses PM, son id, ma case finale) pour la durée du faisceau :
 * plusieurs étapes d'un même nœud finissent sur la même case, et les nœuds d'un niveau partagent leurs ennemis. L'hypothèse
 * (`env.mover`) ne lit que ces quatre valeurs et le terrain, immobile pendant la planification.
 */
const moved = new WeakMap<BeamEnv, Map<number, Cell>>()
function moveEnemy(env: BeamEnv, enemy: SimEnemy, me: Cell): Cell {
	let memo = moved.get(env)
	if (memo === undefined) moved.set(env, memo = new Map())
	const key = (((enemy.enemy.id ?? 0) * 4096 + enemy.cell.id) * 4096 + me.id) * 128 + enemy.enemy.mp
	let cell = memo.get(key)
	if (cell === undefined) memo.set(key, cell = env.mover({ cell: enemy.cell, mp: enemy.enemy.mp, id: enemy.enemy.id }, me))
	return cell
}

/** Ce que le tour de mes bulbes laisse à l'état suivant : bulbes après leur tour, valeur pour moi, soin reçu, bonus reçus. */
interface BulbsRound { readonly bulbs: readonly SimBulb[]; readonly allies: number; readonly heal: number; readonly buffs: readonly Buff[] }

/**
 * Tour de mes bulbes DÉJÀ sur le terrain juste après le mien (ordre du moteur, `Order.addSummon` : le dernier invoqué d'abord) :
 * `playSimBulb`, LEURS poids, sur ce que je laisse et ce que les précédents ont fait. Le bulbe que j'invoque ce tour n'est pas joué :
 * sa valeur moyenne est déjà dans le score de l'étape (`summonOf`), il entre tel quel dans l'état suivant, comme ceux déjà invoqués
 * dans l'enchaînement (`id` -1). Rend les bulbes, la valeur de leurs tours pour moi (`bulbValue`, ajoutée au score de l'enchaînement
 * avec le poids du tour), le soin qu'ils me donnent et leurs boosts sur moi : bonus de mes tours suivants pendant TOUTE la durée de
 * l'effet (il tombe au début du tour du bulbe T + durée : une protéine de durée 2 couvre mes tours T + 1 et T + 2 ; avant : durée − 1,
 * sous-estimé de moitié, combats 55084891 et 55084979). `lives` est diminué de leurs dégâts.
 */
function bulbsRound(env: BeamEnv, state: SimState, step: TurnStep, lives: number[]): BulbsRound {
	const bulbs: SimBulb[] = []
	const buffs: Buff[] = []
	const boosted = boostedStats(state.buffs, step.boosts)
	const healed = new Map<number, number>()
	let allies = 0
	let heal = 0
	if (step.summon !== null) bulbs.push(step.summon.bulb)
	const targetIdx = step.target === null ? -1 : state.enemies.indexOf(step.target)
	const aided = { aid: step.allyAid, heal: step.outcome.allyHeal ?? 0 }
	for (const bulb of state.bulbs) {
		if (bulb.id < 0) { bulbs.push(bulb); continue }
		const leaderLife = Math.min(env.me.maxLife, state.life + step.restored - (step.outcome.self ?? 0) + heal)
		const scene = sceneOf(env, state, step.plan.k, step.finalCell, lives, targetIdx, leaderLife, boosted, aided, healed)
		const turn = playSimBulb(env.summon!.world, bulb, scene)
		// Soin ennemi simulé : ses dégâts retirent d'abord ce qu'il reste des PV regagnés de sa cible (`regainedPart`), sans crédit.
		let left = 0
		if (turn.target >= 0) {
			const before = lives[turn.target]!
			left = regainedPart(state.enemies[turn.target]!, before)
			lives[turn.target] = Math.max(0, before - turn.damage)
			if (lives[turn.target] === 0) killSummonsOfDead(env, state.enemies, lives)
		}
		allies += bulbValue(env, turn, scene, left)
		for (const cast of turn.casts) {
			if (cast.ally > 0) { const id = scene.allies[cast.ally]!.id; healed.set(id, (healed.get(id) ?? 0) + cast.heal); continue }
			heal += cast.heal
			for (const boost of cast.aid.boosts) {
				boosted.add(boost.stat)
				buffs.push({ stat: boost.stat, value: boost.gain, turns: boost.turns })
			}
		}
		bulbs.push(turn.bulb)
	}
	return { bulbs, allies, heal, buffs }
}

const NO_BUFFS: readonly Buff[] = []

/**
 * Bonus de force que mes tirs d'arme du tour posent sur moi (`BookItem.self`, combo puis suite) : un par arme à bonus, `selfGain` de ses
 * tirs, durée de l'effet (le tour du tir compris), marqué de l'arme (`Buff.item`). Épée large, deux tirs : +80 pour le reste du tour et
 * le tour suivant. Limite : un bonus non cumulable encore actif est compté en plus dans la table du tour (aucune arme du jeu).
 */
function firedBuffs(items: readonly BookItem[], step: TurnStep): Buff[] {
	const shots = new Map<number, number>()
	const count = (combo: Combo): void => {
		for (const index of combo.items) if (items[index]!.self !== undefined) shots.set(index, (shots.get(index) ?? 0) + 1)
	}
	count(step.combo)
	if (step.follow !== null) count(step.follow.combo)
	return [...shots].map(([item, n]) => ({ stat: "strength", value: selfGain(items[item]!, n), turns: items[item]!.self!.turns, item }))
}

/**
 * Ticks de poison à venir des plans des ennemis sur la case (`BeamEnv.poisonAt`) : ceux d'un ennemi de `healing` (il se soigne après mon tour)
 * viennent de son plan à PT réduits (`BeamEnv.healingAt`), qui donne aussi sa part du danger ; sans relecture, ceux de la carte restent.
 */
function healingPoison(
	env: BeamEnv, cell: Cell, k: number, enemies: readonly SimEnemy[], fresh: ReadonlyArray<{ readonly enemyId: number; readonly later: readonly number[] }>,
	healing: readonly number[]
): ReadonlyArray<{ readonly enemyId: number; readonly later: readonly number[] }> {
	if (healing.length === 0 || env.healingAt === undefined) return fresh
	const read = env.healingAt
	const kept = fresh.filter((part) => !healing.includes(part.enemyId) || read(cell, part.enemyId, k, enemies) === null)
	for (const id of healing) {
		const part = read(cell, id, k, enemies)
		if (part !== null && part.later.length > 0) kept.push({ enemyId: id, later: part.later })
	}
	return kept
}

/**
 * État simulé après `step` (mon tour, celui de mes bulbes, la phase adverse) ; `allies` : valeur du tour de mes bulbes pour moi ; `beyond` :
 * dégâts pondérés que mes bonus encore actifs apportent au-delà de ce tour (`beyondDamage`).
 */
function nextState(env: BeamEnv, state: SimState, step: TurnStep): { state: SimState; allies: number; beyond: number } {
	const { catalog } = env
	const used = new Set<Chip>()
	const follow = step.follow
	for (const index of step.combo.items) { const ref = catalog.book.items[index]!.ref; if (!catalog.book.items[index]!.isWeapon) used.add(ref as Chip) }
	if (follow !== null) for (const index of follow.combo.items) if (!catalog.book.items[index]!.isWeapon) used.add(catalog.book.items[index]!.ref as Chip)
	for (const boost of step.boosts) used.add(boost.chip)
	for (const support of step.supports) used.add(support.chip)
	if (step.allyAid !== null) used.add(step.allyAid.chip)
	if (step.summon !== null) used.add(step.summon.chip)
	// Une puce une fois par combat lancée ne revient pas (`cooldownAfterCast` : Infinity).
	const cooldowns = catalog.chips.map((chip, i) => used.has(chip) ? cooldownAfterCast(chip.cooldown) : Math.max(0, state.cooldowns[i]! - 1))
	// PV après mon tour : la cible perd mes dégâts directs et, avec une suite, la cible de la suite les siens (mêmes calculs que `stepOf`) ;
	// mon poison ne retire rien au lancer (`blowOf`).
	const blow = step.target === null ? null : blowOf(step.target, step.combo, step.net)
	const followBlow = follow === null ? null : blowOf(follow.target, follow.combo, follow.net)
	const lives = state.enemies.map((enemy) => enemy === step.target ? Math.max(0, enemy.life - blow!.now)
		: follow !== null && enemy === follow.target ? Math.max(0, enemy.life - followBlow!.now) : enemy.life)
	killSummonsOfDead(env, state.enemies, lives)
	const round: BulbsRound = step.summon !== null || state.bulbs.length > 0 ? bulbsRound(env, state, step, lives)
		: { bulbs: state.bulbs, allies: 0, heal: 0, buffs: [] }
	// Mon poison (posé avant et ce tour) : un tick au début du tour de chaque ennemi, après mes bulbes, avant qu'il joue et se soigne
	// (`Entity.startTurn`) ; le reste à venir passe à l'état suivant (`SimEnemy.poisoned`).
	const later: Array<readonly number[] | undefined> = new Array(state.enemies.length)
	let poisonedDead = false
	state.enemies.forEach((enemy, i) => {
		const ticks = mergeTicks(enemy.poisoned, enemy === step.target ? blow!.ticks : follow !== null && enemy === follow.target ? followBlow!.ticks : null)
		if (ticks === null || !(lives[i]! > 0)) return
		lives[i] = Math.max(0, lives[i]! - ticks[0]!)
		if (lives[i] === 0) poisonedDead = true
		else if (ticks.length > 1) later[i] = ticks.slice(1)
	})
	if (poisonedDead) killSummonsOfDead(env, state.enemies, lives)
	// Bonus de force posés sur moi par mes tirs d'arme du tour (`firedBuffs`) : décomptés comme les boosts. Un bonus non cumulable remplace
	// celui de la même arme encore actif.
	const fired = catalog.book.selfBoosted ? firedBuffs(catalog.book.items, step) : NO_BUFFS
	const carried = fired.length === 0 ? state.buffs
		: state.buffs.filter((buff) => buff.item === undefined || catalog.book.items[buff.item]!.self!.stacks || !fired.some((f) => f.item === buff.item))
	// Les boosts de mes bulbes sur moi arrivent après mon tour : ajoutés après le décompte, ils valent pour mes tours suivants. `active` :
	// bonus que les lectures de mon tour comptaient (actifs et lancés), `posed` : posés pendant (tirs d'arme) ou après (bulbes) ; tous
	// avec leurs tours restants à partir du tour suivant (`beyondDamage`).
	const remaining = (list: readonly Buff[]): Buff[] => list.map((buff) => ({ ...buff, turns: buff.turns - 1 })).filter((buff) => buff.turns > 0)
	const active = remaining([...carried, ...step.boosts.map((boost) => ({ stat: boost.stat, value: boost.gain, turns: boost.turns }))])
	const posed = remaining(fired).concat(round.buffs)
	const buffs = [...active, ...posed]
	// Seule la durée fait tomber un bouclier (rien n'est consommé).
	const shields = step.shields.map((shield) => ({ ...shield, turns: shield.turns - 1 })).filter((shield) => shield.turns > 0)
	const { bulbs, allies } = round
	// Vulnérabilités que mes tirs du tour posent sur la cible (et celle de la suite) ou qu'elle porte encore (`exposedAfter`).
	const book = catalog.book
	let critical = 0
	if (book.posing !== 0) {
		let agility = catalog.base.agility
		for (const buff of [...state.buffs, ...step.plan.variant.buffs]) if (buff.stat === "agility") agility += buff.value
		critical = criticalChanceOf(agility)
	}
	const exposedOf = (enemy: SimEnemy): readonly ExposedMark[] | undefined => {
		if (book.posing === 0) return undefined
		const items = book.summonItems !== undefined && enemy.enemy.summoned === true ? book.summonItems : book.items
		const casts = enemy === step.target ? step.combo.items : follow !== null && enemy === follow.target ? follow.combo.items : []
		return exposedAfter(enemy, items, casts, critical)
	}
	const enemies = state.enemies.map((enemy, i): SimEnemy => {
		const hurt = lives[i]!
		// Phase adverse : un ennemi vivant regagne son soin attendu, plafonné à ses PV manquants (soin réactif) ; un mort ne se soigne
		// pas : une mise à mort de ce tour reste une mise à mort. Le tour simulé suivant (victoire) lit ces PV ; les PV regagnés sont gardés
		// à part (`SimEnemy.regained`) : les dégâts suivants les retirent d'abord, sans crédit ni prime de mise à mort.
		const max = Number.isFinite(enemy.enemy.maxLife) ? Math.max(hurt, enemy.enemy.maxLife) : hurt
		const life = hurt > 0 ? Math.min(max, hurt + Math.max(0, env.enemyHeal(enemy.enemy.id))) : 0
		if (!(life > 0)) return { enemy: enemy.enemy, life, cell: enemy.cell }
		const cell = moveEnemy(env, enemy, step.finalCell)
		const poisoned = later[i]
		const exposed = exposedOf(enemy)
		if (life === hurt && enemy.regained === undefined && exposed === undefined) {
			return poisoned === undefined ? { enemy: enemy.enemy, life, cell } : { enemy: enemy.enemy, life, cell, poisoned }
		}
		const regained = regainedPart(enemy, hurt) + life - hurt
		return {
			enemy: enemy.enemy, life, cell, ...(regained > 0 ? { regained } : {}), ...(poisoned === undefined ? {} : { poisoned }),
			...(exposed === undefined ? {} : { exposed })
		}
	})
	let held = state.held
	for (const index of step.combo.items) if (catalog.book.items[index]!.isWeapon) held = index
	if (follow !== null) for (const index of follow.combo.items) if (catalog.book.items[index]!.isWeapon) held = index
	// Poison (`nextPoison`) : les ticks d'avant qui tombent au début de mon prochain tour sont retirés de mes PV comme le danger exposé
	// (perte s'il tire, `HIT_LOSS_FRACTION`), sauf ceux d'un ennemi mort ou tué par ce tour (rien si le tour gagne) ; ceux du plan de chaque
	// ennemi sur ma case finale (après son 1er tick, déjà dans le danger) restent à venir.
	let due = 0
	let poison = step.outcome.won ? undefined : state.poison
	let fresh = step.outcome.won || env.poisonAt === undefined ? [] : env.poisonAt(step.finalCell, step.plan.k, state.enemies)
	let facts: StateFacts | null = null
	// Morts de l'état et tués par l'étape : poison des plans des survivants relus sans leurs corps (fiche 210, `BeamEnv.freedAt`).
	if (env.freedAt !== undefined && !step.outcome.won) {
		facts = factsOf(env, state)
		const gone = [...facts.dead, ...finishedOf(step.plan, facts)]
		const freed = gone.length === 0 ? null : env.freedAt(step.finalCell, step.plan.k, gone, state.enemies)
		if (freed !== null) {
			const ticks: Array<{ readonly enemyId: number; readonly later: readonly number[] }> = []
			for (const part of freed.parts) if (part.later !== undefined && part.later.length > 0) ticks.push({ enemyId: part.enemyId, later: part.later })
			fresh = ticks
		}
	}
	// Aux tours simulés, le poison d'un ennemi qui se soigne vient de son plan à PT réduits, comme sa part du danger (`healingPoison`).
	if (env.healers !== undefined && step.plan.k > 0 && !step.outcome.won) {
		facts ??= factsOf(env, state)
		fresh = healingPoison(env, step.finalCell, step.plan.k, state.enemies, fresh, [...facts.healing, ...hurtHealersOf(env, facts, step.plan)])
	}
	if (fresh.length > 0 || (poison?.length ?? 0) > 0) {
		facts ??= factsOf(env, state)
		const next = nextPoison(poison ?? [], fresh, [...facts.dead, ...finishedOf(step.plan, facts)])
		due = next.due
		poison = next.pending.length > 0 ? next.pending : undefined
	}
	// Ma vie a un prix (fiche 132) : après le premier tour mortel de l'enchaînement, je ne suis plus en vie qu'à 1 − risque ; une fois.
	const alive = env.death === undefined ? undefined : state.alive ?? (step.lethal ? 1 - env.death.risk : undefined)
	return {
		state: {
			cell: step.finalCell,
			life: Math.min(env.me.maxLife, Math.max(1, state.life + step.restored - (step.outcome.self ?? 0) + round.heal - HIT_LOSS_FRACTION * (step.outcome.exposed + due))),
			unhealed: Math.max(0, unhealedOf(env, state) - step.outcome.heal - round.heal),
			tp: catalog.base.tp + buffs.filter((buff) => buff.stat === "tp").reduce((sum, buff) => sum + buff.value, 0),
			mp: catalog.base.mp + buffs.filter((buff) => buff.stat === "mp").reduce((sum, buff) => sum + buff.value, 0),
			cooldowns, buffs, shields, enemies, held, bulbs, ...(poison === undefined ? {} : { poison }), ...(alive === undefined ? {} : { alive })
		},
		allies, beyond: beyondDamage(env, state, step, active, posed, enemies)
	}
}

/** Écart de statistiques d'une relecture de l'étape (`stepReader`) : force, agilité, PT. */
interface StatDelta { readonly strength: number; readonly agility: number; readonly tp: number }
const NO_DELTA: StatDelta = { strength: 0, agility: 0, tp: 0 }

/** Écart d'un bonus `buff` (force, agilité, PT ; null pour une autre statistique), de signe `sign`. */
function deltaOf(buff: Buff, sign: number): StatDelta | null {
	const value = sign * buff.value
	return buff.stat === "strength" ? { strength: value, agility: 0, tp: 0 } : buff.stat === "agility" ? { strength: 0, agility: value, tp: 0 }
		: buff.stat === "tp" ? { strength: 0, agility: 0, tp: value } : null
}

/**
 * Lecteur des dégâts utiles de `step` (tour simulé depuis `state`) relue à sa classe de case avec la force, l'agilité et les PT de son tour
 * plus un écart (moteur : dégâts × (1 + force / 100), critiques à agilité / 1000, PT des combos) : table de la variante
 * (`CombatBook.resolveBoost`), case de tir, cible et masque de l'étape, PT de la variante moins ses soins, boucliers, soutien et invocation,
 * comme `expandTurn` ; avec une suite, la cible de la suite seule (lecture prudente de `FollowQuery`, PT laissés par le combo qui achève
 * la cible). Plafonnés aux PV (`blowOf`) ; `tp` : PT lus, `used` : PT du combo lu. Une unité de travail par lecture. Null sans tir.
 */
function stepReader(env: BeamEnv, state: SimState, step: TurnStep): ((delta: StatDelta) => { damage: number; tp: number; used: number }) | null {
	if (step.target === null) return null
	const { catalog } = env
	const book = catalog.book
	const variant = step.plan.variant
	let agility = catalog.base.agility
	const boosts: Boost[] = []
	for (const buff of [...state.buffs, ...variant.buffs]) {
		if (buff.stat === "strength") boosts.push({ stat: "strength", value: buff.value, turns: Math.max(1, buff.turns) })
		else if (buff.stat === "agility") agility += buff.value
	}
	const spent = step.supports.reduce((sum, support) => sum + support.cost, 0) + (step.allyAid?.cost ?? 0) + (step.summon?.chip.cost ?? 0)
	const follow = step.plan.follow
	const followed = follow !== undefined && step.follow !== null
	// PT du combo lu : ceux de la variante moins les autres actions, moins le combo qui achève la cible avant une suite.
	const tp = variant.tp - spent - (followed ? step.combo.tp : 0)
	const target = followed ? follow.target : step.target
	const shield = targetOf(env, state, target, step.plan.k)
	// Bonus de force que les tirs d'arme du combo qui achève la cible posent avant la suite (`followResolved`).
	const fired = followed && book.selfBoosted ? selfGainOf(book.items, step.combo.items) : 0
	if (fired !== 0) boosts.push({ stat: "strength", value: fired, turns: 1 })
	let query: BookQuery
	if (followed) {
		const { distance, los, shape, mask, held } = follow.query
		query = { distance, los, shape, tp, mask, held }
	} else {
		const ready = (item: { readonly ref?: unknown }): boolean => state.cooldowns[catalog.chipIndex.get(item.ref as Chip)!] === 0
		const readySplash = book.splashMaskOf(ready)
		const dx = step.shotCell.x - target.cell.x
		const dy = step.shotCell.y - target.cell.y
		const distance = Math.abs(dx) + Math.abs(dy)
		const shape = shapeOf(dx, dy)
		const inRange = distance <= book.maxDistance
		// Ligne de vue lue seulement si elle change les items utilisables (géométrie de la case, `expandTurn`).
		const los = inRange && book.usableAt(distance, true, shape) !== book.usableAt(distance, false, shape) && env.lineOfSight(step.shotCell, target.cell)
		const splash = readySplash === 0 || !inRange ? 0 : env.aim(step.shotCell, target.cell, distance, los, shape) & readySplash
		query = { distance, los, shape, tp, mask: book.maskOf(ready) | splash, held: state.held }
	}
	return (delta) => {
		env.budget.tick(1)
		const read = tp + delta.tp
		if (read <= 0) return { damage: 0, tp: read, used: 0 }
		const own: Stats = { strength: catalog.base.strength, magic: catalog.base.magic, critical: criticalChanceOf(agility + delta.agility), life: state.life }
		const resolved = book.resolveBoost(own, delta.strength === 0 ? boosts : [...boosts, { stat: "strength", value: delta.strength, turns: 1 }], 0, shield)
		const combo = resolved.table.read(read === query.tp ? query : { ...query, tp: read })
		return { damage: blowOf(target, combo, combo.total * resolved.netFactor).damage, tp: read, used: combo.tp }
	}
}

/**
 * Dégâts pondérés que mes bonus encore actifs après le tour simulé `step` (depuis `state`) apportent aux tours qu'ils couvrent au-delà
 * (fiche 123, hypothèse de modèle) : chaque bonus de force, d'agilité ou de PT vaut, à chacun de ses tours restants, son gain lu sur ce tour,
 * le dernier connu (`stepReader` avec et sans lui : `active`, compté par les lectures du tour, est retiré ; `posed`, posé par mes tirs d'arme
 * ou mes bulbes après elles, est ajouté). Tour par tour, les gains sont plafonnés aux PV que la cible lue garde dans l'état suivant (`after`),
 * puis pondérés comme dans le faisceau (`TURN_WEIGHTS`, le 3e tour simulé pour tout tour au-delà). 0 sans tir. PM, résistance et sagesse :
 * 0 (leur valeur passe par des déplacements, boucliers et soins que le faisceau ne voit pas au-delà). La recharge n'est pas comptée
 * au-delà : la valeur d'un lancer que le faisceau ne simule pas n'est pas lue.
 */
function beyondDamage(env: BeamEnv, state: SimState, step: TurnStep, active: readonly Buff[], posed: readonly Buff[], after: readonly SimEnemy[]): number {
	if (step.target === null || (active.length === 0 && posed.length === 0)) return 0
	const target = step.follow?.target ?? step.target
	let life = after[state.enemies.indexOf(target)]?.life ?? 0
	if (!(life > 0)) return 0
	let read: ReturnType<typeof stepReader> = null
	let plain = { damage: 0, tp: 0, used: 0 }
	// Gain de chaque tour au-delà : `gains[j]` au tour k + 1 + j.
	const gains: number[] = []
	for (const [list, sign] of [[active, -1], [posed, 1]] as const) {
		for (const buff of list) {
			const delta = deltaOf(buff, sign)
			if (delta === null) continue
			if (read === null) {
				read = stepReader(env, state, step)
				if (read === null) return 0
				plain = read(NO_DELTA)
			}
			// PT actifs que le combo lu laisse de côté : le meilleur combo à moins de PT est le même, gain nul sans relecture.
			if (delta.tp < 0 && plain.used <= plain.tp + delta.tp) continue
			const gain = Math.max(0, sign * (read(delta).damage - plain.damage))
			for (let j = 0; j < buff.turns && gain > 0; j++) gains[j] = (gains[j] ?? 0) + gain
		}
	}
	const last = TURN_WEIGHTS.length - 1
	let weighted = 0
	for (let j = 0; j < gains.length && life > 0; j++) {
		const dealt = Math.min(life, gains[j]!)
		life -= dealt
		weighted += (TURN_WEIGHTS[Math.min(step.plan.k + 1 + j, last)] ?? 0) * dealt
	}
	return weighted
}

/**
 * Le niveau suivant est toujours ouvert : un plan qui se juge sur un seul tour peut se payer au tour d'après (combat 55029810,
 * tour 2 : danger 249 sur 450 PV accepté à profondeur 1, tour 3 létal partout). Seuls `env.deepen === false` (tests, réglage) et le
 * budget (garde par parent de `runBeam`, plafonds du faisceau) le limitent encore ; le 3e tour aussi (plus de règle des 30 %).
 */
export function worthDeepening(env: BeamEnv, _beam: readonly BeamNode[]): boolean {
	return env.deepen !== false
}

/**
 * Tour 1 : retranche `FLEE_NO_SHOT_WEIGHT` × (dégâts de la meilleure étape non létale qui tire) du score de chaque étape sans
 * dégâts, en recul (`retreat`), qui ne lance ni soin ou bouclier (`supports`), ni soutien d'allié (`allyAid`), ni invocation : la règle
 * juge l'action lancée, pas `outcome.shield` (crédit de tous les boucliers actifs). Sans étape non létale qui tire, la fuite est justifiée :
 * rien n'est changé.
 * Modifie `sink` en place (les diagnostics, qui lisent le même tableau, voient le score pénalisé).
 */
export function penalizeFleeNoShot(sink: TurnStep[]): void {
	let lost = 0
	for (const step of sink) if (!step.lethal && step.outcome.damage > lost) lost = step.outcome.damage
	const penalty = FLEE_NO_SHOT_WEIGHT * lost
	if (penalty <= 0) return
	for (let i = 0; i < sink.length; i++) {
		const step = sink[i]!
		if (step.outcome.damage === 0 && step.retreat && step.supports.length === 0 && step.allyAid === null && step.summon === null) {
			sink[i] = { ...step, score: step.score - penalty, fleePenalty: penalty }
		}
	}
}

/**
 * Éclaireur d'approche du tour 1 (fiche 115) : l'étape sans tir, non mortelle, sans boost, soin, bouclier, invocation ni soutien
 * d'allié, de plus grand progrès en marche vers la zone de tir (à progrès égal, moindre danger, puis `betterStep`), si ce progrès est
 * positif et si `kept` ne l'a pas déjà (même clé) ; null sinon. Sa note du seul tour 1 paie l'entrée dans le danger et la laissait hors
 * des gardées ; ce sont ses tours 2 et 3 qui la jugent (`runBeam`).
 */
function scoutOf(sink: readonly TurnStep[], kept: readonly TurnStep[]): TurnStep | null {
	let scout: TurnStep | null = null
	for (const step of sink) {
		if (step.target !== null || step.lethal || step.boosts.length > 0 || step.supports.length > 0 || step.summon !== null || step.allyAid !== null) continue
		const progress = step.outcome.progress - (scout?.outcome.progress ?? Number.NEGATIVE_INFINITY)
		if (progress > 0 || (progress === 0 && (step.danger < scout!.danger || (step.danger === scout!.danger && betterStep(step, scout!) < 0)))) scout = step
	}
	return scout !== null && scout.outcome.progress > 0 && !kept.some((step) => step.key === scout!.key) ? scout : null
}

/**
 * Enfant de `node` par l'étape `step` du tour simulé `k` : état suivant (tour de mes bulbes compris) et score pondéré. Le crédit au-delà du
 * parent (`BeamNode.beyond`) est remplacé par ce tour simulé et par le crédit au-delà de ce tour : dégâts pondérés de `beyondDamage`
 * notés par mon objectif (dégâts seuls, linéaire). Ma vie a un prix (fiche 132) : ce tour est pesé par ma chance d'être encore en vie à son
 * début (`SimState.alive` du parent), le crédit au-delà par celle de l'état suivant.
 */
function childOf(env: BeamEnv, node: BeamNode, step: TurnStep, k: number, later: readonly number[]): BeamNode {
	// Mes bulbes jouent juste après moi : leurs dégâts de ce tour s'ajoutent au score de l'étape, au même poids.
	const after = nextState(env, node.state, step)
	const beyond = after.beyond > 0 ? (after.state.alive ?? 1) * env.objective.score({
		damage: after.beyond, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0
	}) : 0
	const summoned = summonCredit(env, node, step, k)
	const steps = [...node.steps, step]
	const nextSummon = nextSummonCredit(env, after.state, steps, later)
	return {
		state: after.state, steps, key: `${node.key}/${step.key}`, group: `${node.group}/${step.group}`,
		score: node.score - (node.beyond ?? 0) - (node.nextSummon ?? 0) + (TURN_WEIGHTS[k] ?? 0) * (node.state.alive ?? 1) * (step.score + after.allies) + beyond +
			summoned.delta + nextSummon,
		...(beyond !== 0 ? { beyond } : {}), ...(summoned.credit === undefined ? {} : { summoned: summoned.credit }),
		...(nextSummon !== 0 ? { nextSummon } : {})
	}
}

/**
 * Valeur d'une invocation future de chaque puce d'invocation (`env.summon.options`, même rang), pour le crédit au-delà de l'horizon
 * (`nextSummonCredit`, fiche 124) : la valeur moyenne d'un bulbe (`summonValue`) sur l'état du tour réel, mes bonus tombés (force de base,
 * non boostée), dégâts encaissés lus sur ma case (perte attendue, au plus mes PV : fiche 131), contact depuis elle (caillou : `bulbContactOf`,
 * la case d'invocation à la portée de la puce), mes bulbes du tour réel avant lui (fiche 133 ; leur protéine lue prête : leurs recharges au tour,
 * inconnu, de cette invocation ne sont pas celles d'aujourd'hui) et son caillou net des boucliers de l'ennemi le plus proche. La même pour
 * tout enchaînement. Vide sans puce d'invocation ni place d'équipe.
 */
function laterSummonValues(env: BeamEnv, root: SimState): readonly number[] {
	const summon = env.summon
	if (summon === null || summon.slots <= 0) return []
	const lives = root.enemies.map((enemy) => enemy.life)
	let enemyLife = 0
	for (const life of lives) if (life > 0) enemyLife += life
	const force = env.catalog.base.strength
	const facts: SummonFacts = {
		missing: Math.max(0, env.me.maxLife - root.life),
		taken: Math.min(root.life, env.objective.expectedLoss(env.dangerAt(root.cell, 0, root.enemies), env.lossRateAt?.(root.cell, 0, root.enemies, NO_DEAD))), force,
		boosted: false, damage: summon.damageAt(force), contact: contactOf(env, root.enemies, lives, root.cell),
		...(root.bulbs.length > 0 ? { bulbs: root.bulbs.map((bulb) => livingBulbOf(bulbWorthOf(bulb.model), NO_COOLDOWNS)) } : {}), enemyLife
	}
	// Caillou net des boucliers de l'ennemi vivant le plus proche de ma case (fiche 133), à partir du tour réel.
	const aimed = nearestIdx(root.enemies, lives, root.cell)
	// Contact du caillou (fiche 309) depuis ma case, la case d'invocation au plus à la portée de la puce plus près.
	return summon.options.map((option) => summonValue(option.worth, summon.weights, {
		...facts, bulbContact: bulbContactOf(option.model, root.cell, root.enemies, lives, option.chip.maxRange),
		...(aimed < 0 ? {} : { pebbles: pebblesOf(env, option.model, root.enemies[aimed]!.enemy, 0) })
	}).total)
}

/**
 * Prochaine invocation au-delà du dernier tour de `steps` (fiche 124, hypothèse de modèle ; même principe que le crédit des boosts de la
 * fiche 123) : pour chaque puce d'invocation, sa valeur future (`later`) au tour r où elle est prête (r = tours de `steps` + recharge restante
 * dans l'état `after`), au poids de ce tour (`TURN_WEIGHTS`, le 3e au-delà) × la probabilité que le combat dure encore r tours
 * (`FIGHT_ONGOING`). Tout enchaînement la reçoit, qu'il invoque ou non : invoquer tôt libère la puce plus tôt, ne pas invoquer la garde prête.
 * Aucun crédit sans place d'équipe, ni pour une puce une fois par combat déjà lancée (recharge infinie, `cooldownAfterCast`).
 */
function nextSummonCredit(env: BeamEnv, after: SimState, steps: readonly TurnStep[], later: readonly number[]): number {
	const summon = env.summon
	if (summon === null || later.length === 0 || after.bulbs.length - summon.rootBulbs >= summon.slots) return 0
	const last = TURN_WEIGHTS.length - 1
	let credit = 0
	summon.options.forEach((option, i) => {
		const value = later[i] ?? 0
		const turn = steps.length + (after.cooldowns[option.chipIdx] ?? 0)
		// Puce une fois par combat déjà lancée (au tour réel ou dans l'enchaînement) : recharge infinie, elle ne revient pas.
		if (!(value > 0) || !Number.isFinite(turn)) return
		credit += (TURN_WEIGHTS[Math.min(turn, last)] ?? 0) * FIGHT_ONGOING[Math.min(turn, FIGHT_ONGOING.length - 1)]! * value
	})
	return credit
}

/**
 * Valeur du bulbe invoqué dans l'enchaînement corrigée par l'étape `step` du tour simulé `k` (fiche 124). Une étape qui invoque un bulbe à
 * protéine, ma force non boostée, ouvre la correction (valeur de l'étape, aucun gain relu) ; un bulbe suivant aussi (fiche 133 : sa protéine
 * vaut les tours que celle de mes bulbes vivants ne couvre pas). Ensuite, tant qu'un lancer de sa protéine peut couvrir le tour (avant
 * R − 1 + cover tours après l'invocation), son gain sur cette étape (`proteinGain`) remplace celui du modèle de contact : la valeur est relue
 * (`summonValue`) et l'écart, au poids du tour de l'invocation, est rendu (`delta`). Ma force déjà boostée : pas de protéine, rien à corriger.
 */
function summonCredit(env: BeamEnv, node: BeamNode, step: TurnStep, k: number): { credit?: SummonCredit; delta: number } {
	const credit = node.summoned
	if (credit === undefined) {
		const summon = step.summon
		const opens = summon !== null && !summon.facts.boosted && step.plan.summon!.option.worth.boost > 0
		return opens ? { credit: { at: k, planned: [], value: summon.value }, delta: 0 } : { delta: 0 }
	}
	const origin = node.steps[credit.at]!
	const worth = origin.plan.summon!.option.worth
	if (credit.planned.length >= SUMMON_HORIZON - 1 + worth.cover) return { credit, delta: 0 }
	const planned = [...credit.planned, proteinGain(env, node.state, step, worth.boost)]
	const value = summonValue(worth, env.summon!.weights, { ...origin.summon!.facts, planned })
	return { credit: { at: credit.at, planned, value }, delta: (TURN_WEIGHTS[credit.at] ?? 0) * (value.total - credit.value.total) }
}

/**
 * Gain de la protéine d'un bulbe (+`gain` de force) sur mon étape `step` depuis `state` : dégâts utiles de l'étape relue avec et sans lui
 * (`stepReader` : sa case, sa cible, ses PT ; plafonnés aux PV), chacun sans les PV regagnés qu'il retire d'abord (`eatenOf`, comme le terme
 * attack de l'étape). 0 sans tir, ou si un bonus de force (hors bonus d'arme) est actif ou lancé ce tour : la protéine ne s'empile pas.
 */
function proteinGain(env: BeamEnv, state: SimState, step: TurnStep, gain: number): number {
	if (step.target === null || step.plan.variant.buffs.some((buff) => buff.stat === "strength") ||
		state.buffs.some((buff) => buff.stat === "strength" && buff.item === undefined && buff.turns > 0)) return 0
	const read = stepReader(env, state, step)
	if (read === null) return 0
	// Cible relue (`stepReader`) : celle de la suite s'il y en a une.
	const target = step.follow !== null && step.plan.follow !== undefined ? step.follow.target : step.target
	const credited = (damage: number): number => damage - eatenOf(target, damage)
	return Math.max(0, credited(read({ strength: gain, agility: 0, tp: 0 }).damage) - credited(read(NO_DELTA).damage))
}

/**
 * Lance le faisceau : `depth` tours au plus. Le tour 1 est complet avant tout autre niveau ; un niveau de plus n'est ouvert
 * que s'il en vaut la peine (`worthDeepening`), que ses nœuds n'ont pas tous le même tour 1 (il ne changerait pas le tour joué) et
 * que le reste couvre le coût MESURÉ d'un nœud du niveau précédent
 * (`NODE_COST_MARGIN`). Ses parents sont développés dans l'ordre du faisceau tant que le reste couvre le plus cher déjà développé
 * (garde par parent). Un niveau arrêté par cette garde ou coupé par le budget est gardé sur ses parents complets s'il en a au
 * moins 2 ; sinon le niveau précédent reste. Au tour 1, l'éclaireur (`scoutOf`) s'ajoute aux `width` nœuds, en dernier : dernier parent
 * développé au niveau 2, donc le premier que la garde ou une coupure retire ; sans niveau 2 gardé, il quitte le faisceau rendu.
 */
export function runBeam(env: BeamEnv, root: SimState, width = BEAM_WIDTH, depth = BEAM_DEPTH): BeamResult {
	let beam: BeamNode[] = [{ state: root, score: 0, steps: [], key: "", group: "" }]
	// Valeur d'une invocation future, la même pour tout enchaînement (`laterSummonValues`) : crédit au-delà de l'horizon (`childOf`). Lue dans
	// le niveau 1 (elle compte du budget : une coupure y est celle du tour 1).
	let later: readonly number[] | null = null
	let reached = 0
	let scout: BeamNode | null = null
	let cut: string | null = null
	let skipped: string | null = null
	let nodeOps = 0
	const levels: BeamLevel[] = []
	const meter = env.meter
	// Part du niveau dans la mesure cumulée : différence avec l'état du compteur au début du niveau. `rest` : le niveau moins les quatre
	// sous-phases (`BeamLevel.rest`), sans lecture de plus.
	const levelOf = (nodes: number, startOps: number, start: Readonly<BeamMeter>, cut: boolean): BeamLevel => {
		const ops = env.budget.ops() - startOps
		const candidates = meter.candidates - start.candidates, retreat = meter.retreat - start.retreat
		const support = meter.support - start.support, summon = meter.summon - start.summon
		return {
			nodes, ops, cut, candidates, retreat, support, summon, rest: ops - candidates - retreat - support - summon,
			lineOfSight: meter.lineOfSight - start.lineOfSight
		}
	}
	const opsDetail = (): string => `ops=${env.budget.ops()}/${typeof System === "undefined" ? "?" : System.maxOperations}`
	for (let k = 0; k < depth; k++) {
		if (k >= 1) {
			// Tour 1 gagnant en tête : le rang de victoire le garde premier quoi qu'ajoutent les niveaux suivants, ils ne sont pas ouverts.
			if (beam[0]?.steps[0]?.outcome.won === true) { skipped = `level ${k + 1}: turn 1 wins the fight`; break }
			if (!worthDeepening(env, beam)) { skipped = `level ${k + 1}: deepen disabled`; break }
			// Seul le tour 1 du meilleur est joué et tout nœud du niveau descend du faisceau : s'ils partagent tous le même tour 1 (un seul
			// nœud compris), le niveau ne peut pas changer le tour joué. Il n'est pas ouvert ; ses opérations restent libres.
			if (beam.every((node) => node.steps[0]?.key === beam[0]?.steps[0]?.key)) { skipped = `level ${k + 1}: unanimous turn 1`; break }
			// Premier parent : le reste couvre-t-il le coût mesuré d'un nœud du niveau précédent ? Les suivants : garde par parent, plus bas.
			if (env.budget.remainingOps() < Math.max(1, nodeOps * NODE_COST_MARGIN)) {
				skipped = `level ${k + 1}: remaining ops ${Math.round(env.budget.remainingOps())} < ${Math.round(nodeOps * NODE_COST_MARGIN)}`
				logSearchCut("livre", "remaining ops < node cost", `${opsDetail()} profondeur=${k + 1} niveau_atteint=${reached}`)
				break
			}
		}
		const next: BeamNode[] = []
		let sink: TurnStep[] = []
		const startOps = env.budget.ops()
		const startMeter = { ...meter }
		// Parents complets (tous leurs enfants dans `next`), longueur de `next` à la fin du dernier d'entre eux (une coupure peut tomber
		// entre deux enfants du parent en cours), coût du parent le plus cher de ce niveau (enfants et états suivants compris).
		let complete = 0
		let kept = 0
		let dearest = 0
		let stopped = false
		try {
			later ??= laterSummonValues(env, root)
			for (const node of beam) {
				// Garde par parent (k ≥ 1) : le reste ne couvre plus le parent le plus cher déjà développé, le niveau s'arrête là, sans coupure.
				if (complete > 0 && env.budget.remainingOps() < dearest) { stopped = true; break }
				const before = env.budget.ops()
				if (!node.state.enemies.some((enemy) => enemy.life > 0)) next.push(node)
				else {
					sink = []
					expandTurn(env, node.state, k, sink, width)
					if (k === 0) penalizeFleeNoShot(sink)
					const kept = selectTop(sink, width, k === 0 ? betterPlayedStep : betterStep)
					for (const step of kept) next.push(childOf(env, node, step, k, later))
					const lead = k === 0 ? scoutOf(sink, kept) : null
					if (lead !== null) scout = childOf(env, node, lead, 0, later)
				}
				dearest = Math.max(dearest, env.budget.ops() - before)
				complete++
				kept = next.length
			}
		} catch (error) {
			if (!(error instanceof BookCut)) throw error
			cut = error.message
			levels.push(levelOf(complete + 1, startOps, startMeter, true))
			logSearchCut("livre", cut, `${opsDetail()} profondeur=${k + 1} niveau_atteint=${reached}`)
			// Tour 1 coupé : les étapes déjà produites sont complètes, on garde les meilleures. Pas de `nextState` : il jouerait le tour de mes
			// bulbes et compterait du budget (donc lèverait `BookCut` hors du `try`) ; la boucle s'arrête, l'état suivant ne sert pas, et la
			// part des bulbes est omise pour toutes les étapes. Plus loin : niveau partiel gardé sur ses parents complets s'il en a au moins 2.
			if (k === 0) penalizeFleeNoShot(sink)
			if (k === 0) for (const step of selectTop(sink, width, betterPlayedStep)) {
				next.push({ state: root, score: (TURN_WEIGHTS[0] ?? 1) * step.score, steps: [step], key: step.key, group: step.group })
			}
			if (next.length > 0 && k === 0) { beam = selectNodes(next, width); reached = 1 }
			if (k > 0 && complete >= 2) { next.length = kept; beam = selectNodes(next, width); reached = k + 1 }
			break
		}
		levels.push(levelOf(complete, startOps, startMeter, false))
		if (stopped) logSearchCut("livre", `beam nodes bound (${beam.length} > ${complete})`, `${opsDetail()} profondeur=${k + 1} niveau_atteint=${reached}`)
		// Niveau arrêté par la garde : gardé s'il a au moins 2 parents complets (un niveau ouvert sur un seul parent ne change pas le tour 1).
		if (next.length === 0 || (stopped && complete < 2)) break
		beam = selectNodes(next, width)
		// Éclaireur du tour 1 : un nœud de plus, en dernier (6 parents au niveau 2) ; les niveaux suivants gardent `width` nœuds.
		if (k === 0 && scout !== null) beam.push(scout)
		reached = k + 1
		nodeOps = (env.budget.ops() - startOps) / complete
	}
	// Niveau 2 non ouvert, arrêté ou jeté : l'éclaireur n'a pas de tour 2 qui le juge, il quitte le faisceau rendu (au plus `width` plans).
	if (reached === 1 && scout !== null) beam = beam.filter((node) => node !== scout)
	// Un seul tour simulé : le boost posé sans tir n'a pas de tour suivant où payer, son crédit estimé le remplace. Seulement
	// s'il n'y a aucun tir non létal ce tour-ci : un boost seul ne doit jamais l'emporter sur un tir (combat 55005891, tour 2).
	const shootable = beam.some((node) => node.steps[0] !== undefined && node.steps[0].outcome.damage > 0 && !node.steps[0].lethal)
	if (reached === 1 && !shootable) beam = selectNodes(beam.map((node) => ({ ...node, score: node.score + (TURN_WEIGHTS[0] ?? 1) * (node.steps[0]?.idleCredit ?? 0) })), width)
	return { best: reached > 0 ? beam[0] ?? null : null, beam: reached > 0 ? beam : [], depth: reached, cut, skipped, levels }
}

/**
 * Nœuds classés : d'abord ceux dont le tour 1 gagne le combat (`winsFight`, même rang que les étapes du tour joué), puis le score (un tour 1
 * mortel y porte son coût de mort, `deathOf` : aucun rang à part, fiche 129), puis le danger du tour 1, puis ses PT (à score égal, ne
 * rien lancer l'emporte sur un lancer sans valeur). Deux tours 1 gagnants : `betterWin`, comme au tri des étapes (sans cela, le score
 * d'un soin inutile rendrait la tête au jet le plus faible).
 */
function selectNodes(nodes: BeamNode[], width: number): BeamNode[] {
	return selectTop(nodes, width, (a, b) => {
		const first = a.steps[0]
		const second = b.steps[0]
		return Number(winsFight(second)) - Number(winsFight(first)) || (winsFight(first) ? betterWin(first!, second!)
			: b.score - a.score || (first?.danger ?? 0) - (second?.danger ?? 0) || (first?.tpUsed ?? 0) - (second?.tpUsed ?? 0))
	})
}
