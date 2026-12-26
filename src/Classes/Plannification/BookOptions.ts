// @version:5.8
// file version: 6
import type { ReachableCells } from "../Context/ReachableCells.js"
import type { EnemyPart } from "../Context/ThreatMap.js"
import type { LeekProfile } from "../LeekProfile.js"
import type { BeamNode, BeamResult, BeamTrace, SimState } from "./BeamTypes.js"
import type { NextTurnRoute } from "./BookRoute.js"
import type { BookBudget } from "./BookBudget.js"
import type { AimedBoost, Catalog, SupportItem } from "./BookCatalog.js"
import type { EnemyHeal, EnemySteal } from "../Context/EnemyMemory.js"
import type { EffectChips } from "../Context/StatEffects.js"
import type { EnemyMover } from "./BookEnemyModel.js"
import type { BookObjective, OrderKind } from "./BookObjective.js"
import type { StandoffTracker } from "./BookStandoff.js"

/** Options du plan par faisceau (`BookOptions`) et faisceau rendu (`BeamRun`) de `planBeam` (`BookPlanner.ts`) : types seuls (fiche 182). */

export interface BookOptions {
	readonly objective?: BookObjective
	readonly width?: number
	readonly depth?: number
	/** Hypothèse de déplacement de l'ennemi aux tours simulés (`BookEnemyModel.ts`). */
	readonly mover?: EnemyMover
	/**
	 * Avance nette moyenne observée de l'ennemi (`EnemyStanceReport.advance`, null sans tour observé) : sans `mover`, il avance d'autant à
	 * chaque tour simulé (`BookEnemyModel.moverByAdvance`). Absente : tous ses PM.
	 */
	readonly advanceOf?: (enemyId: number) => number | null
	/**
	 * Chance que l'ennemi garde sa distance quand mon tour le presse (fiche 217, `EnemyMemory.keepOf`) : l'étape du tour simulé suivant est
	 * aussi notée dans ce monde (`BeamKeep.ts`). Absente : un seul monde.
	 */
	readonly keepOf?: (enemyId: number) => number
	/**
	 * Soin de l'ennemi à ses phases adverses simulées (fiche 149, `EnemyMemory.healOf` : puces de soin, PT, recharges en cours), lu une fois par
	 * ennemi de l'état (`BeamEnv.heals`) ; null ou défaut : aucun soin.
	 */
	readonly healOf?: (enemy: Entity) => EnemyHeal | null
	/**
	 * Soin attendu par tour d'un bulbe ennemi sur son invocateur et cet invocateur (`EnemyMemory.ownerHealOf`, fiche 142), ajouté au soin de son
	 * poireau à chaque phase adverse simulée où tous deux vivent (`BeamEnv.nurses`) ; null : aucun. Défaut : aucun.
	 */
	readonly ownerHealOf?: (bulbId: number) => { readonly owner: number; readonly heal: number } | null
	/** Vol de vie de l'ennemi à ses phases simulées (fiche 218, `EnemyMemory.stealOf`), lu une fois par ennemi de l'état (`BeamEnv.steals`). */
	readonly stealOf?: (enemy: Entity) => EnemySteal | null
	/**
	 * Puces d'effet d'un ennemi face à moi (fiche 143, `EnemyMemory.effectChipsOf`) : antidote (mon poison sur lui vaut moins) et réduction d'effets
	 * (mes boucliers valent moins), avec la première phase où chacune est prête. Défaut : aucune.
	 */
	readonly effectChipsOf?: (enemy: Entity, me: Entity) => EffectChips | null
	/**
	 * Fraction de ma perte attendue sous les coups de l'ennemi (fiche 116, `EnemyMemory.lossFraction`, apprise pendant le combat) : la fraction
	 * d'une case est la moyenne de celles des ennemis vivants qui la menacent, pondérée par leur part (`BeamEnv.lossRateAt`). Absente : la
	 * fraction de l'objectif partout (`DAMAGE_TAKEN_FRACTION`).
	 */
	readonly lossRateOf?: (enemyId: number) => number
	/**
	 * Poireaux alliés vivants (sans invocations ni moi) : au tour 1 du livre, chacun peut recevoir un soin (s'il est blessé et que le
	 * profil permet le soin) ou un boost (`BeamEnv.allies`) ; le score le compare aux tirs et à mon propre soin. Absent : aucun.
	 */
	readonly allies?: readonly Entity[]
	/**
	 * Avance (`BookLead.leadScale`, lue par le tour sans poireau allié vivant) ou camp passif (`BookLead.campPassiveScale`, avec un allié) :
	 * facteur, entre 0 et 1, du prix d'un PV de ma perte attendue (`objectiveOf`). Ignoré au tour d'un bulbe ; joué aussi sous un ordre. Absent : 1.
	 */
	readonly lead?: number
	/**
	 * PV qu'un poireau allié s'attend encore à perdre avant son prochain tour (le chef : perte annoncée avec son ordre, `Team/LeaderLoss.ts`) : la
	 * zone de soutien de ma marche compte ses PV manquants prévus (`BookEntities.needyAids`) ; le soin du tour joué garde ses PV réels. Absent : 0.
	 */
	readonly expectedLossOf?: (allyId: number) => number
	/** Chef élu de l'équipe (`TeamRoles.electLeader`) : sa protection vaut `LeekProfile.leaderGuardFactor` fois (`alliesOf`). Absent : aucun. */
	readonly leaderId?: number | null
	/**
	 * Zone atteignable d'un allié calculée à l'observation de ce tour (`EnemyMemory.getReachable`, ses PM du prochain tour) : un poireau allié de
	 * `allies` qui a une puce de soin pur me soigne depuis elle après mes tours simulés (fiche 136, `BeamEnv.allyHealers`). Absent : aucun.
	 */
	readonly reachableOf?: (entityId: number) => ReachableCells | null
	/**
	 * Objectif du bulbe pour ce tour (fiche 308, `Team/BulbObjectives.ts`) : l'action demandée (soin ou boost du poireau allié `target` avec la
	 * puce `chip`, tir sur l'ennemi `target`) ; son crédit au tour joué compte `factor` fois son poids (`LeekProfile.orderFactor`, `objectiveOf`),
	 * l'action reste jugée par le score avec les autres ; un soin ou un boost : la marche vise la zone d'où sa puce atteint l'allié (`BeamEnv.order`).
	 * Absent : le profil seul.
	 */
	readonly order?: { readonly kind: OrderKind; readonly target: number; readonly chip: Chip | null; readonly factor: number }
	/**
	 * Compter, au tour joué, la perte attendue de mes entités amies sous les coups de zone des ennemis qui me visent sur ma case finale (fiche
	 * 308, `BeamEnv.collateral`) : le tour d'un bulbe (`Team/BulbTurn.ts`). Absent : non comptée.
	 */
	readonly collateral?: boolean
	/**
	 * Profil des bulbes que j'invoque (`Main/`) : leurs poids choisissent leurs actions dans le faisceau (`BookSummon.ts`). Absent :
	 * mon profil.
	 */
	readonly bulbProfile?: LeekProfile
	/** Plafond d'unités de travail (tests) ; sans lui, seul le plafond d'opérations du jeu coupe. */
	readonly workLimit?: number
	/** Compteur de duel (`BookStandoff.ts`) : lu seulement en posture AGGRESSIVE. */
	readonly standoff?: StandoffTracker
	/** Aucun dégât de ma part avant ce tour (fiche 174, `ActionHistory.struck`) : `SimState.opening`. Absent : faux (bulbes, tests). */
	readonly opening?: boolean
	/** Impose ou interdit le niveau 2 (tests) ; sinon `worthDeepening`. */
	readonly deepen?: boolean
	/** Tour joué : chaque candidat construit en étape (tests, diagnostic complet, `BeamEnv.everyCandidate`) ; sinon ceux que la recherche lit. */
	readonly everyCandidate?: boolean
	/** Budget fourni (tests : opérations simulées) ; sinon créé ici avec la part de `BOOK_SEARCH_FRACTION` ou du duel. */
	readonly budget?: BookBudget
}

export interface BeamRun {
	readonly result: BeamResult
	readonly catalog: Catalog
	readonly work: number
	readonly trace: BeamTrace
	readonly ops: { readonly prepare: number; readonly beam: number }
	/** Part du total d'opérations accordée au faisceau (`BOOK_SEARCH_FRACTION`, `BOOK_DUEL_SEARCH_FRACTION` en duel). */
	readonly budgetFraction: number
	/** Case visée d'un item d'éclaboussure lu pour ce couple (case de tir, case ennemie) pendant le faisceau ; null sinon. */
	readonly aimCell: (shot: Cell, enemy: Cell, index: number, others?: readonly Cell[]) => Cell | null
	/** Parts du danger par ennemi de la case connue de `cell` (`ThreatMap.breakdownAt`, zone du boost de PM comprise) : journal. */
	readonly partsAt: (cell: Cell) => readonly EnemyPart[]
	/** Objectif de la recherche (perte attendue de la case finale retenue : journal). */
	readonly objective: BookObjective
	/** Ennemis de l'état : les cibles, sous le plafond (fiche 157, `capTargets`). */
	readonly targets: Entity[]
	/**
	 * Route du tour 2 de l'enchaînement `node` pour mes bulbes (fiche 328, `BookRoute.nextTurnRoute`), ligne `[Book] route` ; null : aucun de mes
	 * bulbes ne bouge avant mon prochain tour (aucun bulbe mobile, aucune invocation au tour 1) ou pas de tour 2 qui tire.
	 */
	readonly routeOf: (node: BeamNode) => NextTurnRoute | null
	/** Case visée du boost visé `aimed` lancé de `from` dans l'état `state` (fiche 200, `BeamAimedBoost.aimedCastFrom`) ; null sans. */
	readonly boostCell: (aimed: AimedBoost, from: Cell, state: SimState) => Cell | null
	/** Case visée du soutien visé `support` lancé de `from` dans l'état `state` (Perfusion, `BeamAimedCare.aimedCareCell`) ; null sans. */
	readonly careCell: (support: SupportItem, from: Cell, state: SimState) => Cell | null
}
