// @version:5.8
// file version: 52
import type { AllyAid, AllyTarget } from "./BeamAllyAids.js"
import type { TwoWorlds } from "./BeamFacts.js"
import type { AimedBoost, BoostItem, Buff, LeapItem, ShieldBuff, SupportItem } from "./BookCatalog.js"
import type { LeapRoute } from "../Context/Movement.js"
import type { TurnOutcome } from "./BookObjective.js"
import type { SimBulb, SummonOption } from "./BookSummon.js"
import type { SummonFacts, SummonValue } from "./BookSummonValue.js"
import type { Boost, Stats } from "./BookDamage.js"
import type { ShackleStat } from "./BookItem.js"
import type { CombatTable, Combo } from "./CombatBook.js"
import type { ShotHit } from "../Context/ShotPlan.js"
import type { ReleaseCast, Released } from "./BeamRelease.js"

/** Types et constantes du faisceau (`runBeam`, `BookBeam.ts`) : état simulé, étapes, nœuds, candidats d'un tour ; environnement : `BeamEnv.ts`. */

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
	/**
	 * Chance qu'il vive encore à cet état (fiche 190) : l'enchaînement continue dans le monde raté d'une mise à mort au jet incertain
	 * (`TurnStep.win`), où il ne vit qu'à 1 − la chance de chaque étape qui a tenté de le tuer (P au tour joué, c_k × P ensuite, `nextState`) ;
	 * ses invocations, qui meurent avec lui, la partagent. Les gains sur lui (dégâts, prime, crédit d'équipe, mise à mort et danger qu'elle ôte :
	 * `BeamKill.stepOddsOf`) en sont pesés, dans mes étapes et le tour de mes bulbes ; le danger qu'il fait peser et la létalité restent lus en
	 * entier (lecture prudente). Absente : 1.
	 */
	readonly alive?: number
}

/** Vulnérabilité posée par l'item `item` (`book.items`) sur un ennemi : valeurs, tours restants (le prochain compris), cumulable ou non. */
export interface ExposedMark { readonly item: number; readonly relative: number; readonly absolute: number; readonly turns: number; readonly stacks: boolean }

/**
 * Entrave posée par l'item `item` (`book.items`) sur un ennemi (fiche 143) : caractéristique, valeur moyenne posée (arrondi et critique du
 * moteur compris, `StatEffects.castValueOf`), phases adverses qu'elle couvre encore (la prochaine comprise), cumulable ou non.
 */
export interface ShackleMark { readonly item: number; readonly stat: ShackleStat; readonly value: number; readonly turns: number; readonly stacks: boolean; readonly radius?: number }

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
	 * tombe au début de mon prochain tour simulé, plafonné à mes PV manquants, puis un par tour (`nextState`). État de départ : celui déjà posé
	 * sur moi au tour réel (fiche 201, `BookEntities.myHealingOf`). Absent : aucun.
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
	 * Chance d'arriver à cet état en vie, le combat pas encore gagné (fiches 132, 178 et 119, poireau comme bulbe) : produit des 1 − chance d'y
	 * mourir (`TurnStep.death`) des tours mortels d'avant dans l'enchaînement et des 1 − P de ses mises à mort au jet incertain du dernier ennemi
	 * (`TurnStep.win`, `last` : dans le monde gagné, rien ne suit). Elle pèse le tour suivant, son coût de mort (`deathOf`) compris, et ses crédits (`childOf`).
	 * Absent : 1.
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

/**
 * Ticks de poison d'un ennemi encore à venir : `ticks[0]` tombe au début de mon prochain tour simulé, puis un par tour. `posed` : poison déjà
 * sur moi au tour réel (fiche 196, `BookEntities.myPoisonOf`), sûr dans tous les mondes ; absent : poison du plan d'un ennemi à une phase
 * simulée (`nextPoison`), qu'il ne pose que s'il joue ce plan. `cover` (fiche 201, poison posé seulement) : ticks du soin sur la durée posé sur moi
 * AVANT ce poison dans la liste de mes effets (moteur `Entity.startTurn` : ticks dans l'ordre de la liste), même indice que `ticks` : rendus
 * avant qu'il tombe (`BeamFacts.poisonDueOf`). Absent : aucun.
 */
export interface PendingPoison {
	readonly enemyId: number; readonly ticks: readonly number[]; readonly posed?: true; readonly cover?: readonly number[]
}

/**
 * Parts des survivants relues sans des corps (`BeamEnv.freedAt`) : `gain`, danger en plus sur la case (leurs parts relues moins celles de
 * la carte, ≥ 0) ; `parts`, ces parts (coups et poison à venir de leurs plans).
 */
export interface FreedParts {
	readonly gain: number
	readonly parts: ReadonlyArray<{ readonly enemyId: number; readonly damage: number; readonly hits?: readonly ShotHit[]; readonly later?: readonly number[] }>
}

/**
 * Échange de places d'une étape (Inversion, `BookSwap.ts`) : la puce, ma case de lancer `from` (la case de tir lue par la table, `Plan.shotCell`) et
 * la case `to` de la cible, où je finis l'échange : ses tirs suivants partent de `to` vers `from`, la marche restante aussi (`Plan.finalCell`).
 */
export interface SwapMove { readonly chip: Chip; readonly from: Cell; readonly to: Cell }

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
 * de tir avec les PT laissés par le combo le moins cher qui tue A à coup sûr (`BeamKill.sureKill`). Table de B, classe de case de B (distance, ligne de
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
	/** Échange de places de l'étape (Inversion, `BookSwap.ts`), 1re action offensive ; absent : aucun. */
	readonly swap?: SwapMove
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

/**
 * Mise à mort au jet incertain d'une étape (`TurnStep.win`) ; `chance` : celle que l'étape la tue, sa chance de vie comprise (fiche 190,
 * `BeamKill.stepOddsOf`) ; `last` : sa cible est le dernier ennemi (monde gagné).
 */
export interface StepWin { readonly chance: number; readonly score: number; readonly missed: number; readonly last: boolean }

/**
 * PV que la cible d'une mise à mort au jet incertain perd dans le monde raté, de chance `chance` et de dégâts `missed` (`BeamKill.KillOdds`).
 * À P = 1 à l'arrondi près (`BeamKill.oddsFrom` : jet minimal sous ses PV, monde raté sans poids, ses dégâts réduits à la part constante),
 * la cible perd ses PV, la limite du monde raté quand P tend vers 1 (fiche 185 ; fiche 186 : le dernier ennemi aussi, sans quoi le plan d'un
 * laser valait 0 dégât et la vérification de sa ligne l'écartait). Lu par l'étape (`stepOf` : ses dégâts, dont ceux du plan,
 * `TacticalPlan.usefulDamage`), la notation élaguée et l'état suivant (`StepWin.missed`).
 */
export function missedLoss(chance: number, missed: number, target: SimEnemy): number {
	return chance < 1 - 1e-9 ? missed : target.life
}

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
	/** Étape gagnante du tour joué dont le jet minimal tue chaque cible (`BeamKill.SURE_BY_ROLL`, pas la marge) ; faux pour toute autre étape. */
	readonly certain: boolean
	/**
	 * Mise à mort au jet incertain (fiche 119, `BeamKill.killOdds`) : le jet minimal ne tue pas la cible (ou celle de la suite), son jet maximal
	 * si. `chance` : P ; `score` : note de l'objectif dans le monde tué, rien d'exposé (dégâts = ses PV, prime) ; `missed` : PV qu'elle perd
	 * dans le monde raté (`missedLoss`). L'étape est celle du monde raté (`outcome`, `lethal`, rang) et son `score` vaut P × monde tué + (1 − P) × monde
	 * raté ; l'état suivant est celui du monde raté. `last` : la cible est le dernier ennemi, le monde tué est gagné et l'état suivant pesé par
	 * 1 − P (`SimState.alive`) ; sinon (fiche 185) le monde tué est l'étape où elle meurt à coup sûr, et l'état suivant n'est pas pesé.
	 * Fiche 190 : P comprend sa chance de vie (`SimEnemy.alive`) ; dans le monde raté, ses dégâts sont pesés par sa chance d'y vivre
	 * (`BeamKill.missedWeight`), et l'état suivant porte celle qui lui reste. Absente : P vaut 0 ou 1.
	 */
	readonly win?: StepWin
	readonly lethal: boolean
	/** Étape mortelle : chance mesurée d'y mourir (`chanceOf`, fiche 150 ; 181 : deux mondes), au coût de mort et au journal. */
	readonly death?: number
	/** Limite létale appliquée (PV + soin − pertes sûres : mes tirs sur moi, poison qui tombe ; × acceptation du duel ; 181 : PV touchés) : pour le journal. */
	readonly limit: number
	/**
	 * Poison posé sur moi qui tombe avant mon prochain tour (fiche 196, `BeamFacts.poisonDueOf` : net du soin sur la durée posé avant lui, fiche
	 * 201) : perte sûre, déjà retirée de `limit` (létalité, chance et coût de mort, comme mes tirs sur moi). Absent : aucun (tour gagné, lanceurs
	 * morts ou tués, antidote lancé, dernier tour du combat).
	 */
	readonly poison?: number
	/**
	 * Fiche 204 : PV que ce poison me retire, retranchés du score au prix d'une perte sûre (`BookObjective.sureLoss`) : ses ticks bruts (le soin
	 * posé qui le couvre est rendu dans tous les mondes), au plus mes PV de fin de tour ; mise à mort au jet, chaque monde à sa chance (le monde
	 * gagné ne paie rien, le monde tué pas le poison de sa cible). Lu par le plafond du raffinement (`BeamRank.ceilingOf`). Absent : 0.
	 */
	readonly poisonLoss?: number
	/** Dégâts que mon renvoi (Épine) inflige pendant la phase adverse (`BeamFacts.returnedDamage`), crédités dans `score`. Absent : 0. */
	readonly returned?: number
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
	/**
	 * Boost visé de PT de la variante (fiche 200, `BeamAimedBoost.ts`) et son gain : elle ne tire que des cases d'où ce boost donne ce gain
	 * (`aimedLists`). Absent : aucun (un PM visé, lancé de ma case de départ, a son gain fixe dans `boosts`).
	 */
	readonly aim?: { readonly boost: AimedBoost; readonly gain: number }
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
/**
 * Monde tué d'une lecture au jet incertain (`ClassRead.win`) ; `chance` : celle que le tir la tue, sa chance de vie comprise (fiche 190,
 * comme `StepWin`) ; `last` : la cible est le dernier ennemi (monde gagné) ; `killed` : base de la prime des cibles tuées (fiche 193,
 * `BeamKill.killBaseOf`, `TurnOutcome.killed`).
 */
export interface ReadWin {
	readonly chance: number; readonly damage: number; readonly regained: number; readonly killed: number; readonly ordered?: number; readonly last: boolean
	/** Crédit d'équipe du monde tué (fiche 185, `TurnOutcome.spared`) ; absent : 0. */
	readonly spared?: number
}

export interface ClassRead {
	readonly combo: Combo
	readonly net: number
	/** Groupe d'actions du tir ; null : combo vide, pas de tir. */
	readonly group: Group | null
	/**
	 * Issue du tir, comme `stepOf` : dégâts plafonnés par les PV (pesés par la chance de vie de la cible, fiche 190 : `damage`, `regained`,
	 * `killed`, `spared`), tour gagné, cible tuée, cible tuée sans gagner par le jet minimal (`finishes`, qui ouvre les suites ; au tour
	 * simulé, elle vaut c_k et se lit dans `win`, fiche 188).
	 */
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
	 * `damage` les dégâts des deux, `followSure` : cible de la suite tuée à coup sûr (`sureKill`). Absents : une seule cible. `killed` : base
	 * de la prime des cibles tuées (`TurnOutcome.killed`, `BeamKill.killBaseOf`, fiche 193), présente dès que la lecture tue.
	 */
	readonly follow?: FollowUp
	readonly killed?: number
	readonly followSure?: boolean
	/** Crédit d'équipe des cibles tuées à coup sûr (fiche 185, `TurnOutcome.spared`, comme `stepOf`) ; absent : 0. */
	readonly spared?: number
	/** Tour joué avec un ordre de tir (fiche 308, `BeamEnv.order`) : crédit de l'ordre, dégâts sur la cible désignée hors PV regagnés, comme `stepOf`. */
	readonly ordered?: number
	/**
	 * Mise à mort au jet incertain (fiche 119, `BeamKill.killOdds`, `TurnStep.win` ; fiche 185 : dernier ennemi ou non) : `chance`, P ; issue du
	 * monde tué comme `stepOf` : dégâts, PV regagnés qu'ils retirent d'abord, crédit de l'ordre. `damage` et `kills` de la lecture sont ceux du
	 * monde raté. Absente : P vaut 0 ou 1. Une suite qui l'a est notée par son étape.
	 */
	readonly win?: ReadWin
	/** Lecture qui achève sa cible : combo le moins cher qui le fait et suites par classe de case de l'autre ennemi, au premier besoin. */
	finisher?: Finisher
	/** Lecture qui me blesse (`hurtsMe`) : ses combos de rechange de la même classe (`alternativesOf`), au premier besoin. */
	alternatives?: readonly ClassRead[]
}

/** Combo le moins cher (en PT) qui tue la cible à coup sûr (`sureKill`), items qu'il prend à la suite, arme en main après lui, suites mémoïsées. */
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
	 * Candidat noté sans étape (fiche 204) : perte sûre du poison posé retranchée de `score`, en points (`TurnStep.poisonLoss` au prix `sureLoss`,
	 * mondes pesés) ; le plafond du raffinement la retire aussi. Absent : 0.
	 */
	readonly poisonLoss?: number
	/**
	 * Tour joué : candidat versé au puits quel qu'il soit (sans dégâts : pénalité de fuite et éclaireur ; tour gagnant : rang de victoire), hors
	 * des rangs (`top`, meilleurs de groupe) qui choisissent les autres.
	 */
	readonly direct?: boolean
}
