// @version:5.8
// file version: 35
import type { AllyAid, AllyTarget } from "./BeamAllyAids.js"
import type { EnemyHeal, EnemySteal } from "../Context/HealModel.js"
import type { EffectStat } from "../Context/StatEffects.js"
import type { AllyHealer } from "./BeamAllyHeal.js"
import type { BookBudget } from "./BookBudget.js"
import type { TwoWorlds } from "./BeamFacts.js"
import type { BoostItem, Buff, Catalog, LeapItem, ShieldBuff, SupportItem } from "./BookCatalog.js"
import type { LeapRoute } from "../Context/Movement.js"
import type { EnemyMover } from "./BookEnemyModel.js"
import type { BookObjective, LifeValue, OrderKind, TurnOutcome } from "./BookObjective.js"
import type { BulbAid, BulbWorld, SimBulb, SummonOption } from "./BookSummon.js"
import type { SummonFacts, SummonValue, ValueWeights } from "./BookSummonValue.js"
import type { Boost, Shield, Stats } from "./BookDamage.js"
import type { CombatTable, Combo } from "./CombatBook.js"
import type { FriendBody, FriendlyFire } from "./BookFriendlyFire.js"
import type { ZoneSum } from "./BookZoneSum.js"
import type { ShotHit } from "../Context/ShotPlan.js"
import type { ReleaseCast, ReleaseFacts, Released } from "./BeamRelease.js"
import type { FightEnd } from "./BeamEnd.js"
import type { SupportBulb } from "./BookSupportBulbs.js"

/** Types et constantes du faisceau (`runBeam`, `BookBeam.ts`) : état simulé, environnement, étapes, nœuds, candidats d'un tour. */

/** Enchaînements gardés à chaque niveau du faisceau (`runBeam`), dédupliqués par clé. */
export const BEAM_WIDTH = 5
/** Tours simulés : le 2e toujours (`worthDeepening`, sauf `deepen: false`) ; un 3e si le budget le permet. */
export const BEAM_DEPTH = 3
/** Poids du tour t dans le score d'un enchaînement : décroissant, le tour 2 vaut moins que le tour 1. Non calibré. */
export const TURN_WEIGHTS: readonly number[] = [1, 0.6, 0.4]

/**
 * Poids de mon j-ième tour suivant (j ≥ 0) relatif à celui du tour `k` du faisceau (`TURN_WEIGHTS`, le dernier pour tout tour au-delà) : ce qu'un
 * effet lancé au tour `k` rapporte à ce tour-là compte à ce poids dans l'étape du tour `k`, déjà pesée par `TURN_WEIGHTS[k]`. Invocation
 * (`BeamSummon.summonOf`), protection et boost d'un allié (fiche 321, `BeamGuard.ts`, `BeamVariants.ts`) : un même tour couvert pèse pareil, lancé
 * maintenant ou plus tard.
 */
export function laterWeight(k: number, j: number): number {
	const last = TURN_WEIGHTS.length - 1
	return (TURN_WEIGHTS[Math.min(k + j, last)] ?? 0) / (TURN_WEIGHTS[Math.min(k, last)] ?? 1)
}
/** Groupes d'actions d'un tour qui reçoivent repli et soin/bouclier. */
export const REFINE_KEEP = 12
/**
 * Part d'une entrave ennemie que je subis (fiche 143, `BeamShackle.enemyShacklesOn`) : ses entraves du plan de la carte sur ma case finale
 * ôtent cette part de leur valeur à mes tours suivants. Mesurée pour mes PV quand il tire (J2, 37e41a9, Kassbi seul, 65 tours : 0,82, IC 95 %
 * 0,72 à 0,91), pas pour les entraves. Mes PV au tour simulé suivant perdent la perte attendue (fiche 176, `BookObjective.expectedLoss`) :
 * la courbe de mort qui les juge (`LEEK_DEATH`) est mesurée sur mes PV réels.
 */
export const HIT_LOSS_FRACTION = 0.8
/**
 * Coût attendu du PREMIER parent d'un niveau, en multiple du coût mesuré d'un nœud du niveau précédent : le niveau n'est ouvert que si le
 * reste le couvre ; chaque parent suivant, par le coût mesuré du plus cher déjà développé (`runBeam`). 0,55 → 1,0 : rapport niveau 3 / niveau 2
 * par nœud sur Kassbi (51a215f à c7da0ca), médiane 0,91, 9e décile 1,41, maximum 3,37 ; à 0,55, un niveau plus cher était coupé puis jeté
 * (combat 55085491 tour 1 : 1,64 M ops perdues). Plafond global : `bookSearchCap()` et `BOOK_SEARCH_FRACTION` (0,95).
 */
export const NODE_COST_MARGIN = 1.0
/**
 * Tempo perdu d'une fuite sans tir au tour 1 : une étape qui n'inflige rien, recule (`TurnStep.retreat`) et ne lance aucun soutien que son
 * score crédite (fiche 175 : un soin ou un bouclier crédité 0 n'exempte pas) perd ce poids × les dégâts de la meilleure étape NON létale du
 * même tour qui tire (`penalizeFleeNoShot`). Combat 55028419 tour 8 : recul + protein à 158,4 contre un tir de 93,9 à 77,2. Non calibrée.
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
	/**
	 * Entraves que mes tirs ont posées sur lui et qui couvrent encore la phase adverse qui suit mon tour (fiche 143, `BookItem.shackles`,
	 * `BeamShackle.ts`) : sa part du danger de cette phase est relue à PM, PT, force et magie réduits (`BookEnemyModel.weakenedDangerOf`). Absent :
	 * aucune.
	 */
	readonly shackled?: readonly ShackleMark[]
	/**
	 * Chance qu'il retire mes poisons pendant sa prochaine phase (fiche 143 : antidote prêt, `ANTIDOTE_CAST_CHANCE`) : les ticks d'un poison que je
	 * pose et qui tombent après le premier sont crédités à (1 − chance) (`blowOf`). Absent : 0.
	 */
	readonly cleanse?: number
	/**
	 * Vie max après mes lancers qui en retirent (fiche 145, `BookItem.nova`, `nextState`) et après sa vitalité simulée (fiche 149) : plafond de son
	 * soin simulé. Absente : `enemy.maxLife`.
	 */
	readonly maxLife?: number
	/**
	 * Première phase adverse où chacune de ses puces de soin est prête (fiche 149, `BeamEnv.heals`, `HealModel.readyAfter`) après les phases
	 * simulées d'avant. Absente : celle lue au tour réel (`EnemyHeal.ready`).
	 */
	readonly ready?: readonly number[]
	/** Réduction d'effets que je lui ai lancée (fiche 152, `BeamRelease.ts`) : ses boucliers lus valent moins tant qu'ils durent (`targetOf`). */
	readonly released?: Released
	/** Bulbe de soutien ennemi (fiche 160, `BookSupportBulbs.ts`) : mes coups ne valent que les PV retirés (`blowOf`), sa mort retire ses effets. */
	readonly support?: true
}

/** Vulnérabilité posée par l'item `item` (`book.items`) sur un ennemi : valeurs, tours restants (le prochain compris), cumulable ou non. */
export interface ExposedMark { readonly item: number; readonly relative: number; readonly absolute: number; readonly turns: number; readonly stacks: boolean }

/**
 * Entrave posée par l'item `item` (`book.items`) sur un ennemi (fiche 143) : caractéristique, valeur moyenne posée (arrondi et critique du
 * moteur compris, `StatEffects.castValueOf`), phases adverses qu'elle couvre encore (la prochaine comprise), cumulable ou non.
 */
export interface ShackleMark { readonly item: number; readonly stat: EffectStat; readonly value: number; readonly turns: number; readonly stacks: boolean }

export interface SimState {
	readonly cell: Cell
	readonly life: number
	/**
	 * PV manquants au tour RÉEL que l'enchaînement ne m'a pas encore rendus (mes soins et vols de vie crédités, soins de mes bulbes sur moi) :
	 * plafond de mon soin crédité (`TurnOutcome.heal`, fiche 130). Ma perte simulée (danger exposé, poison, mes propres tirs) n'y entre pas : la
	 * défense la paie déjà ; la soigner rend des PV à l'état, sans crédit. Absent : `maxLife − life` (état de départ).
	 */
	readonly unhealed?: number
	/** Ma vie max à cet état, gagnée dans l'enchaînement par mes soutiens (`BOOST_MAX_LIFE`, `NOVA_VITALITY`, `ItemCare.ts`). Absent : `me.maxLife`. */
	readonly maxLife?: number
	/**
	 * Soin sur la durée de mes soutiens encore à venir sur moi (`ItemCare.CareBase.ticks`, moteur `EffectHeal.applyStartTurn`) : `healing[0]`
	 * tombe au début de mon prochain tour simulé, plafonné à mes PV manquants, puis un par tour (`nextState`). Absent : aucun.
	 */
	readonly healing?: readonly number[]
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
	 * Chance d'être encore en vie à cet état (fiches 132 et 178, poireau comme bulbe) : produit des 1 − chance d'y mourir (`TurnStep.death`) des
	 * tours mortels d'avant dans l'enchaînement. Elle pèse le tour suivant, son coût de mort (`deathOf`) compris, et ses crédits (`childOf`).
	 * Absent : aucun tour mortel avant, 1.
	 */
	readonly alive?: number
	readonly worlds?: TwoWorlds
	/**
	 * PV que les poireaux alliés soigneurs m'ont rendus dans l'enchaînement, en espérance (fiche 136, `allyHealAfter`), déjà dans `life` : journal
	 * seulement (`[Book] beam … ally heal`). Absent : 0.
	 */
	readonly aided?: number
	/** Cibles de mes soutiens d'allié lues à cet état (fiche 318, `BeamAllyAids.aidTargetsAfter`). Absent : celles du tour réel. */
	readonly aidTargets?: readonly AllyTarget[]
	/**
	 * Part de mes boucliers (et de mes vulnérabilités) qui reste, en espérance, pendant la phase adverse qui suit ce tour (fiche 143) : réduction
	 * d'effets d'un ennemi vivant prête à cette phase (`BeamEnv.debuffers`, `debuffKeepOf`). Absent : 1.
	 */
	readonly debuff?: number
	/**
	 * Je n'ai encore infligé aucun dégât (fiche 174) : ni au combat avant le tour réel (`BookOptions.opening`), ni aux étapes de l'enchaînement
	 * avant cet état (`nextState`). Lu par `BeamFacts.openingShareOf`. Absent : faux.
	 */
	readonly opening?: boolean
}

/** Ticks de poison d'un ennemi encore à venir : `ticks[0]` tombe au début de mon prochain tour simulé, puis un par tour. */
export interface PendingPoison { readonly enemyId: number; readonly ticks: readonly number[] }

/**
 * Parts des survivants relues sans des corps (`BeamEnv.freedAt`) : `gain`, danger en plus sur la case (leurs parts relues moins celles de
 * la carte, ≥ 0) ; `parts`, ces parts (coups et poison à venir de leurs plans).
 */
export interface FreedParts {
	readonly gain: number
	readonly parts: ReadonlyArray<{ readonly enemyId: number; readonly damage: number; readonly hits?: readonly ShotHit[]; readonly later?: readonly number[] }>
}

/** Saut d'une case de zone (fiche 144) : la puce et sa route (marcher jusqu'à `route.from`, sauter sur `route.to`, marcher jusqu'à la case). */
export interface ZoneLeap { readonly item: LeapItem; readonly route: LeapRoute }
/** Case d'une zone et son coût en PM ; `leap` : case atteinte avec ce saut, au coût de sa route (lue par les seules variantes de ce saut). */
export interface ZoneCell { readonly cell: Cell; readonly cost: number; readonly leap?: ZoneLeap }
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
	/** Le tour joué a lu une réduction d'effets (fiche 152) : ligne `[Book] release` du journal, tirée de `candidates`. */
	release?: true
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

/** Cible et soutien d'allié d'un tour du faisceau : `BeamAllyAids.ts` (fiche 318). */
export type { AllyAid, AllyTarget }

export interface BeamEnv {
	readonly me: Me
	readonly catalog: Catalog
	readonly objective: BookObjective
	/**
	 * Ce que vaut ma vie quand je suis un bulbe (fiche 132, `BookEntities.ts`, `bulbLifeValue`) : un tour mortel coûte sa chance (`BULB_DEATH`) ×
	 * cette valeur (`deathOf`). Absent (un poireau) : chance (`LEEK_DEATH`) × (`LETHAL_PENALTY` + excès). Chaque tour mortel le paie, pesé par la
	 * chance d'y arriver vivant (`SimState.alive`, `childOf` ; fiche 178 : avant, un bulbe ne le payait qu'au premier).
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
	/**
	 * Chance que l'ennemi garde sa distance quand mon tour le presse (fiche 217, `EnemyMemory.keepOf`) : l'étape du tour simulé suivant est
	 * notée aussi dans ce monde (`BeamKeep.ts`). Absente : il suit `mover`, sans autre monde.
	 */
	readonly keepOf?: (enemyId: number) => number
	/** Cases atteignables avec `mp` PM au tour simulé `k` (0 = tour courant) depuis la case de l'état ; `cost` = PM du trajet. */
	zone(state: SimState, k: number, mp: number): Zone
	/**
	 * Zone `base` complétée des cases atteintes avec le saut `leap` et les PM de l'état (fiche 144, `Movement.computeLeapCells`), entrées
	 * `ZoneCell.leap` après celles de `base` ; null : saut non lu (tour 0 sans sa carte de danger, `rootLeaps`). Absente : aucun saut.
	 */
	leapZone?(state: SimState, k: number, base: Zone, leap: LeapItem): Zone | null
	/** Sauts dont la zone et le danger du tour réel sont lus (fiche 144) : seuls ceux-là sont des variantes au tour 0. Absent : aucun. */
	readonly rootLeaps?: ReadonlySet<Chip>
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
	 * Items d'éclaboussure (`BookItem.withSplashItems`) utilisables depuis `shot` contre l'ennemi en `enemy`, pour cette classe de case
	 * (distance, ligne de vue S → E, forme) : bits dans `book.items`, 0 si chaque puce de zone peut tirer directement sur lui (`BookAim.ts`,
	 * mémoïsé par couple de cases).
	 */
	aim(shot: Cell, enemy: Cell, distance: number, los: boolean, shape: number): number
	/**
	 * Case visée de l'item d'éclaboussure `index` depuis `shot` contre l'ennemi en `enemy`, les autres ennemis vivants en `others` (fiche 145,
	 * `BookAim.cellOf`) : somme de zone (`BookZoneSum.ts`) et plan. Absente : aucune zone lue pour un item d'éclaboussure.
	 */
	aimCell?(shot: Cell, enemy: Cell, index: number, others: readonly Cell[]): Cell | null
	/**
	 * Items d'éclaboussure dont une case visée touche l'ennemi en `enemy` et un autre ennemi de `others` (fiche 145, `BookAim.spread`), bits :
	 * lus en combo de rechange sans le tir direct de leur puce (`expandTurn`). Absente : aucun.
	 */
	spread?(shot: Cell, enemy: Cell, others: readonly Cell[]): number
	/**
	 * Mes lancers de zone sur les autres ennemis de leur zone (fiche 145, `BookZoneSum.ts`). Absent : aucun item de zone au livre.
	 */
	readonly zoneSum?: ZoneSum
	/**
	 * Soin moyen que me rend chacun de mes coups critiques (fiche 145, `CRITICAL_TO_HEAL` passif de mes armes, `RareEffects.criticalHealOf`) :
	 * `critHealOf`. Absent : aucune arme à ce passif.
	 */
	readonly criticalHeal?: number
	/**
	 * Boucliers de l'ennemi `enemy` à mon tour simulé `k` (fiche 118, `BookEnemyModel.shieldAt` : effets lus qui tombent, puces de bouclier
	 * relancées dès qu'elles sont prêtes ; k = 0 : la valeur lue au tour réel), lus par mes tables (`targetOf`) et par celles de mes bulbes
	 * du terrain à ce tour (`sceneOf`). `gone` : lanceurs morts dans l'état (fiche 160). Absente : la valeur lue sur l'entité, à tous les tours.
	 */
	shieldAt?(enemy: Entity, k: number, released?: Released, gone?: readonly number[]): Shield
	/** Bulbes de soutien ennemis de l'état, par identifiant (fiche 160, `BookSupportBulbs.ts`). Absent : aucun. */
	readonly supports?: ReadonlyMap<number, SupportBulb>
	/** Mes réductions d'effets et ce qu'elles trouvent sur chaque ennemi (fiche 152, `BeamRelease.ts`). Absent : aucune à lancer. */
	readonly release?: ReleaseFacts
	/**
	 * Soin des ennemis de l'état à leurs phases adverses simulées (fiche 149, `BookOptions.healOf`, `HealModel.phaseHealOf`), par identifiant. Absent
	 * (ou ennemi absent) : aucun soin.
	 */
	readonly heals?: ReadonlyMap<number, EnemyHeal>
	/**
	 * Bulbes ennemis vivants qui soignent leur invocateur (`BookOptions.ownerHealOf`, fiche 142), par invocateur : identifiant et soin par tour. À
	 * une phase adverse simulée où tous deux vivent (hors de l'état, il n'est jamais tué) et où l'invocateur est encore blessé après son propre
	 * soin, il le reçoit au lieu du soin du bulbe sur lui-même (`nextState`). Absent : aucun.
	 */
	readonly nurses?: ReadonlyMap<number, ReadonlyArray<{ readonly id: number; readonly heal: number }>>
	/** Vol de vie des ennemis aux phases simulées et fraction de perte, par identifiant (fiche 218, `BeamSteal.ts`). */
	readonly steals?: ReadonlyMap<number, EnemySteal & { readonly rate: number }>
	/** Ennemis à antidote (fiche 143) : identifiant → première phase adverse où il est prêt (`EffectChips.antidote`). Absent : aucun. */
	readonly cleansers?: ReadonlyMap<number, number>
	/** Ennemis à réduction d'effets sur moi (fiche 143, libération) : réduction et première phase où elle est prête. Absent : aucun. */
	readonly debuffers?: ReadonlyArray<{ readonly id: number; readonly reduction: number; readonly ready: number }>
	/** Un ennemi vivant porte une entrave sur moi (fiche 143, `EffectChips.shackles`) : ses plans sur ma case finale sont lus (`nextState`). */
	readonly shacklers?: true
	/**
	 * Soin et bouclier permis par le profil à cet état ; les poids du profil les départagent par le score (`objectiveOf`). `life` : soin sur la
	 * durée et vie max (`SupportItem.lasting`), qui valent aussi à PV pleins ; absent : comme `heal`.
	 */
	supportAllowed(state: SimState): { heal: boolean; shield: boolean; life?: boolean }
	/**
	 * Poireaux alliés que je peux soigner (blessés), booster ou protéger, lus au tour réel (aux tours simulés, fiche 318 : seulement par mes aides et
	 * la durée, `SimState.aidTargets`) ; vide ou absent : aucun soutien d'allié. Crédits : `TurnOutcome.allyHeal`, `allyBoost`, `allyGuard`.
	 */
	readonly allies?: readonly AllyTarget[]
	/**
	 * Cibles des soutiens d'allié au tour réel (fiche 141) : `allies`, puis les bulbes vivants de mon camp à PV manquants 0 (aucun soin de bulbe) : les
	 * miens reçoivent les boosts réservés aux invocations (`reservedForSummons` : Férocité, Fouet, cibles 22) ; tous, les protections qui les
	 * atteignent (fiche 146). Absent : `allies`.
	 */
	readonly aidTargets?: readonly AllyTarget[]
	/**
	 * Aides vers qui ma marche mène aussi (une zone de soutien par allié dans `walkOf`, fiches 126, 130 et 137) : les soins et boosts d'allié que
	 * le tour 1 sait noter (`allyAidsOf`, recharges ignorées), chacun si mon profil note son terme (`BookEntities.ts`, `needyAids`). Vide ou
	 * absent : la zone de tir seule.
	 */
	readonly needy?: readonly AllyAid[]
	/**
	 * Poireaux alliés soigneurs (fiche 136, `allyHealersOf`, lus une fois par recherche) : après chacun de mes tours simulés, chacun me soigne en
	 * espérance si ma case finale est à sa portée (`allyHealAfter`, dans `nextState`). Vide ou absent : aucun soin d'allié.
	 */
	readonly allyHealers?: readonly AllyHealer[]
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
	 * Écart à mes entités amies (fiche 308, `BookEntities.collateralOf`) : perte attendue, en points de mon score, des PV que les coups de zone des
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
	 * entité qui meurt (`Entity.die`), le faisceau aussi (`StateFacts.summons`). Sans entrée : l'ennemi ne meurt qu'à ses propres PV.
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
	/** Fin du combat dans l'horizon (fiche 156, `BeamEnd.ts`) : mon dernier tour simulé, sa feuille vaut l'issue. Absente : loin de la fin. */
	readonly end?: FightEnd
	readonly trace?: BeamTrace
	/**
	 * Tour joué : chaque candidat construit en étape et gardé dans `trace.candidates` (tests, diagnostic complet). Absent : seuls les candidats
	 * que lisent la sélection, le raffinement, l'éclaireur, la pénalité de fuite et le journal le sont (fiche 139, `expandTurn`).
	 */
	readonly everyCandidate?: boolean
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
	/** Saut de l'étape (fiche 144) : la route de sa case de tir (`ZoneCell.leap`) ; absent : aucun. */
	readonly leap?: ZoneLeap
	/** Crédit d'un boost de force sans tir de cette variante (0 sinon ; négatif, fiche 167) ; compté seulement si aucun tour suivant n'est simulé. */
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
	/** Danger évité en plus par mes boucliers LANCÉS (175) : `outcome.shield` moins le crédit des seuls actifs ; tour 1, recul sans dégâts. */
	readonly castShield?: number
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
	 * PV que mon soin et mon vol de vie me rendent ce tour (au plus mes PV manquants de l'état), plus ceux de mes gains de vie max (`vitality`) :
	 * mes PV simulés suivants et ma limite létale. `outcome.heal` en est la part créditée (soin au plus `SimState.unhealed`, vie max en entier).
	 */
	readonly restored: number
	/** Vie max que mes soutiens du tour m'ajoutent (`BOOST_MAX_LIFE` et `NOVA_VITALITY`, `ItemCare.careAt`). Absent : 0. */
	readonly lifted?: number
	/** PV de mes gains de vie max (`BOOST_MAX_LIFE`), compris dans `restored` et `outcome.heal` : ils ne rendent aucun PV manquant. Absent : 0. */
	readonly vitality?: number
	/** Soin sur la durée de mes soutiens du tour, aux statistiques du tour : il passe à `SimState.healing`. Absent : aucun. */
	readonly ticks?: readonly number[]
	/**
	 * La case finale est plus loin à vol d'oiseau de l'ennemi vivant le plus proche que ma case de départ (`nearestAlive`) : le recul que lit la
	 * pénalité de fuite (`penalizeFleeNoShot`). Ce n'est pas le progrès (`outcome.progress`, en marche vers la zone de tir) : quitter une case
	 * de tir pour une case plus proche de l'ennemi, d'où un autre item tirera, n'est pas une fuite.
	 */
	readonly retreat: boolean
	/** Étape gagnante du tour joué dont le jet minimal tue chaque cible (`minRollKills`) ; faux pour toute autre étape. */
	readonly certain: boolean
	readonly lethal: boolean
	/** Étape mortelle : chance mesurée d'y mourir (`chanceOf`, fiche 150 ; 181 : deux mondes), au coût de mort et au journal. */
	readonly death?: number
	/** Limite létale appliquée (PV + soin, × acceptation du duel ; 181 : PV touchés) : pour le journal. */
	readonly limit: number
	/** Coût de mort déjà retranché de `score` (`deathOf`) ; 0 : aucun. Journal (`unchosen`, fiche 323). */
	readonly deathCost: number
	/**
	 * Prix du collatéral déjà retranché de `score` au tour joué (fiche 308, `BeamEnv.collateral` : perte attendue de mes entités amies sous les
	 * coups de zone ennemis qui visent ma case finale) ; 0 : aucun. Journal (`unchosen`, fiche 323).
	 */
	readonly collateral: number
	readonly score: number
	/** Pénalité de fuite sans tir déjà retranchée de `score` (tour 1, `penalizeFleeNoShot`) ; 0 sinon. */
	readonly fleePenalty: number
	/** Crédit d'un boost de force posé sans tir, négatif possible : ajouté au score du faisceau seulement s'il reste à un tour (voir `runBeam`). */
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
	/**
	 * PV que mes lancers de zone retirent aux autres ennemis de leur zone (fiche 145, `BookZoneSum.ts`), même indice que `plan.state.enemies`,
	 * chacun plafonné à ses PV ; leur somme est comprise dans `outcome.damage`, `nextState` les retire. Absent : aucun.
	 */
	readonly zone?: readonly number[]
	/**
	 * Étape du tour simulé 2 après un tour joué qui a pressé des ennemis (fiche 217, `BeamKeep.ts`) : pour chacun, la chance `p` qu'il garde sa
	 * distance et le score de l'étape dans ce monde (attendre s'il vaut plus, `keptFor`) ; l'enchaînement la compte pour `keptScore`. Absent : un seul monde.
	 */
	readonly keep?: readonly KeptWorld[]
	/**
	 * Protection d'allié de l'étape (fiche 320, `BeamGuard.guardReadOf`) : danger de la case de l'allié à chaque phase lue qu'elle couvre, la 1re
	 * puis les suivantes, quand ils diffèrent (journal). Absent : une seule phase lue, ou le même danger à chacune.
	 */
	readonly guardPhases?: readonly number[]
}

/** Monde « il garde sa distance » d'une étape (`TurnStep.keep`) : l'ennemi, sa chance de le faire, le score de l'étape dans ce monde. */
export interface KeptWorld { readonly enemyId: number; readonly p: number; readonly score: number }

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
	/** Éclaireur du tour 1 (fiche 115, `scoutOf`) et ce qu'il devient, pour le journal `[Book] scout` (fiche 149) ; absent : aucun éclaireur. */
	readonly scout?: ScoutTrace
}

/** Éclaireur (fiche 149) : son étape du tour 1, son étape du tour 2 qui inflige le plus (null : aucune lue), niveau qui l'écarte (null : gardé). */
export interface ScoutTrace { readonly step: TurnStep; readonly shot: TurnStep | null; readonly dropped: number | null }

/**
 * `rest` : opérations du niveau hors des quatre sous-phases d'`expandTurn`, soit la mise en place de chaque nœud (variantes de boost,
 * zone, masques, faits, avant la boucle des candidats) et le passage au niveau suivant (pénalité de fuite, `selectTop` des étapes,
 * `nextState` avec les tours simulés des bulbes). Déduit par différence : une lecture du compteur par nœud pour séparer les deux parts
 * pèserait sur les plafonds. Niveau coupé : y compte aussi le raffinement inachevé du nœud coupé.
 */
export interface BeamLevel extends Readonly<BeamMeter> { readonly nodes: number; readonly ops: number; readonly cut: boolean; readonly rest: number }

export interface Variant {
	readonly boosts: readonly BoostItem[]; readonly cost: number; readonly tpGain: number; readonly buffs: readonly Buff[]; readonly tp: number
	/** PM gagnés dès le lancer (boost de PM) : la zone du tour s'élargit d'autant. */
	readonly mpGain: number
	/**
	 * Saut de la variante (fiche 144) : son coût est dans `cost`, ses effets sur moi dans `buffs` ; elle ne tire que des cases que ce saut atteint
	 * (`ZoneCell.leap`). Absent : aucun.
	 */
	readonly leap?: LeapItem
	/** Réduction d'effets lancée avant les tirs sur la cible (fiche 152, `BeamRelease.ts`) : son coût est dans `cost`. Absente : aucune. */
	readonly release?: ReleaseCast
}

/**
 * Ce que `betterStep` lit : une étape, ou un candidat sans tir pas encore construit en étape. Un tour mortel n'a pas de rang à part
 * (fiche 129) : son coût de mort, pesé par le poids de survie du profil, est déjà retranché de `score` (`deathOf`).
 */
export interface Rank {
	readonly score: number; readonly danger: number; readonly tpUsed: number; readonly beforeMp: number; readonly afterMp: number
}

/** Combo(s) d'un plan relu à PT réduits (`expandTurn`, `reread`) : celui de la cible et la suite éventuelle. */
export interface Reread { readonly combo: Combo; readonly net: number; readonly follow?: FollowUp }

/** Variante de boost préparée pour un tour : statistiques (chance de critique comprise), table et facteur par cible (`CombatBook.resolveBoost`), crédit sans tir. */
export interface PreparedVariant {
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
export interface ClassRead {
	readonly combo: Combo
	readonly net: number
	/** Groupe d'actions du tir ; null : combo vide, pas de tir. */
	readonly group: Group | null
	/** Issue du tir, comme `stepOf` : dégâts plafonnés par les PV, tour gagné, cible tuée, cible tuée sans gagner (`finishedOf`). */
	readonly damage: number
	readonly won: boolean
	readonly kills: boolean
	readonly finishes: boolean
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
	/** Tour joué avec un ordre de tir (fiche 308, `BeamEnv.order`) : crédit de l'ordre, dégâts sur la cible désignée hors PV regagnés, comme `stepOf`. */
	readonly ordered?: number
	/** Lecture qui achève sa cible : combo le moins cher qui le fait et suites par classe de case de l'autre ennemi, au premier besoin. */
	finisher?: Finisher
	/** Lecture qui me blesse (`hurtsMe`) : ses combos de rechange de la même classe (`alternativesOf`), au premier besoin. */
	alternatives?: readonly ClassRead[]
}

/** Combo le moins cher (en PT) qui tue la cible avec la marge, items qu'il prend à la suite, arme en main après lui, suites mémoïsées. */
export interface Finisher {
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

/** Groupe d'actions d'un tour (cible, combo, variante ; sans tir : la variante seule), dans l'ordre de première apparition. */
export interface Group {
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
	/** Meilleur membre (`betterStep`, le premier arrivé à égalité) : étape si chaque candidat est construit, candidat en attente sinon. */
	stay: TurnStep | null
	best: Pending | null
	/** Soutien d'un poireau allié porté par tout le groupe (tour 1) ; absent : aucun. */
	allyAid?: AllyAid
}

/** Candidat noté sans être construit (même rang que son étape) ; `step` : construit et versé au puits s'il peut être lu. */
export interface Pending extends Rank {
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
	/**
	 * Tour joué : candidat versé au puits quel qu'il soit (sans dégâts : pénalité de fuite et éclaireur ; tour gagnant : rang de victoire), hors
	 * des rangs (`top`, meilleurs de groupe) qui choisissent les autres.
	 */
	readonly direct?: boolean
}
