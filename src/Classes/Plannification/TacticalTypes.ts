// @version:5.8
// file version: 29
import { OPS_BUDGET } from "../../Toolbox/Budgets.js"
import type { PlannedTurn } from "./AllySupport.js"
import type { NextTurnRoute } from "./BookRoute.js"
import { cutOperations, logSearchCut } from "../../Toolbox/Logger.js"
import { ReachableCells } from "../Context/ReachableCells.js"
import type { LeapCells } from "../Context/Movement.js"
import { ThreatMap } from "../Context/ThreatMap.js"
import { searchGlobalCap } from "./ExecutionBudget.js"
import { StagnationTracker } from "../Context/StagnationTracker.js"
import type { BoostOption } from "../../Brain/StrengthBoost.js"

export interface TacticalContext {
	readonly reachable: ReachableCells | null
	readonly threat: ThreatMap | null
	/** Compteur de stagnation et de passivité (optionnel : sans lui, ni sortie de stagnation ni baisse du poids du risque). */
	readonly stagnation?: StagnationTracker
	/**
	 * Boost de PM candidat, calculé À LA DEMANDE par l'observation (lecture seule, aucune dépense) : `unlock` = un tir
	 * est débloqué par PM + gain (`decideMpBoost`), `flee` = le meilleur plan sans boost est létal (`decideFleeMpBoost`).
	 * Null : pas de candidat. Absent : aucun boost de PM n'est comparé.
	 */
	readonly mpBoost?: (kind: "unlock" | "flee", preparation: TacticalPreparation) => MpBoostCandidate | null
	/**
	 * Livre : zone atteignable et carte de danger à mes PM + `gain` (boost de PM prêt), calculées À LA DEMANDE, lecture seule ;
	 * null = indisponible (zone tronquée, carte de danger tronquée, plafond d'opérations). Absent : le livre ne lance pas de boost de PM.
	 */
	readonly mpZone?: (gain: number) => { readonly reachable: ReachableCells; readonly threat: ThreatMap } | null
	/**
	 * Livre (fiche 144) : zone atteinte avec le saut `chip` et mes PM (`Movement.computeLeapCells`) et sa carte de danger, calculées À LA
	 * DEMANDE, lecture seule ; null : indisponibles. Absent : aucun saut au tour joué.
	 */
	readonly leapZone?: (chip: Chip) => { readonly reachable: LeapCells; readonly threat: ThreatMap } | null
	/**
	 * Livre (Inversion, `BookSwap.ts`) : zone atteinte depuis la case de l'ennemi `enemy` avec mes PM et sa carte de danger, calculées À LA
	 * DEMANDE, lecture seule ; null : indisponibles. Absent : aucun échange au tour joué.
	 */
	readonly swapZone?: (enemy: Entity) => { readonly reachable: ReachableCells; readonly threat: ThreatMap } | null
	/** Un dégât sur moi lui a été attribué (`EnemyMemory.hasHitMe`) ; absent : jamais. Lu pour les invocations (`livingTargets`). */
	readonly hitMe?: (enemyId: number) => boolean
	/**
	 * Plan B APRÈS une marche (`Brain/BookTurn.ts` ; `reachable` et `threat` y sont nuls : ma case et mes PM ont changé, ils sont
	 * périmés) : la carte de danger du DÉBUT du tour et l'état (tour, positions ennemies) où elle a été calculée. Elle ne dépend pas de
	 * ma case (zones de tir ennemies calculées en ignorant mon corps, `EnemyMemory.enemyInputs` ; ligne de vue où mon corps ne bloque
	 * pas, `GeometricShotCells`), et mes cases atteignables d'après la marche sont parmi celles du début du tour (coût de la marche +
	 * coût restant <= mes PM du début). Le plan B ne la lit que si l'état est toujours celui des ennemis et si elle couvre TOUTES ses
	 * cases atteignables ; sinon il joue comme sans elle (danger inconnu, jamais fictif). Absent : aucun effet.
	 */
	readonly startThreat?: StartThreat
}

/** Carte de danger d'un début de tour et état (tour, ennemis et leurs cases) où elle a été calculée. */
export interface StartThreat {
	readonly threat: ThreatMap
	readonly state: { readonly turn: number; readonly enemies: ReadonlyArray<{ readonly enemy: Entity; readonly cell: Cell }> }
}

/** Zone atteignable et carte de danger à PM + gain d'un boost de PM, pour la seconde recherche du planificateur. */
export interface MpBoostCandidate {
	readonly option: BoostOption
	readonly reachable: ReachableCells
	readonly threat: ThreatMap
	readonly reason: string
}

/** Éphémère, sans dépense : réutilisable par le secours uniquement au même état. */
export interface TacticalPreparation {
	readonly entityId: number
	readonly origin: Cell
	readonly reachable: ReachableCells | null
	readonly turn: number
	readonly mp: number
	readonly tp: number
	readonly enemies: Array<{ enemy: Entity; cell: Cell }>
	dangers: ReadonlyMap<number, number> | null
	readonly weaponCells: Map<Entity, Map<Weapon, Cell[]>>
	/** Listes natives de cases de tir des puces offensives, par cible : indépendantes de mes PM, partagées avec le boost de PM. */
	readonly chipCells: Map<Entity, Map<Chip, Cell[]>>
	readonly currentWeapons: Map<Entity, Map<Weapon, boolean>>
}

/**
 * Tirs consécutifs d'une arme. `cell` : arme de zone tirée sur une case voisine de la cible (livre, `BookAim.ts` : cible cachée derrière un
 * obstacle ou juste hors de portée), zone revérifiée avant chaque tir (`aimRefusal`) ; absent : tir sur la cible.
 */
export interface WeaponSegment { readonly weapon: Weapon; readonly shots: number; readonly cell?: Cell }

/**
 * Livre : suite d'un plan qui achève sa cible (« achever puis entamer », `BookBeam.ts`) : actions sur un 2e ennemi depuis la même case de
 * tir, jouées après celles sur `target` (équiper sa 1re arme si besoin, puces, segments). `usefulDamage` : ses dégâts utiles prévus.
 */
export interface FollowUpPlan {
	readonly target: Entity
	readonly chips: readonly Chip[]
	/** Case visée de chaque lancer de `chips` (même indice) pour une puce de zone visée à côté de `target` ; absent : sur la cible. */
	readonly chipAims?: readonly (Cell | null)[]
	readonly weaponSegments: readonly WeaponSegment[]
	readonly usefulDamage: number
}

/** Segments d'arme du plan, dans l'ordre joué (vide sans tir d'arme). */
export function weaponSegmentsOf(plan: Pick<TacticalPlan, "weapon" | "weaponShots" | "weaponSegments">): readonly WeaponSegment[] {
	if (plan.weaponSegments !== undefined) return plan.weaponSegments
	return plan.weapon !== null && plan.weaponShots > 0 ? [{ weapon: plan.weapon, shots: plan.weaponShots }] : []
}

export interface TacticalPlan {
	readonly target: Entity
	readonly shotCell: Cell
	readonly destination: Cell
	readonly beforeMp: number
	readonly afterMp: number
	/** Première arme du plan (null sans tir d'arme) ; `weaponShots` : TOTAL des tirs d'arme, toutes armes confondues. */
	readonly weapon: Weapon | null
	readonly weaponShots: number
	/**
	 * Livre : suite ordonnée de segments d'arme (équiper, tirer N fois, équiper la suivante...), 2 armes distinctes au plus ; absent
	 * = un seul segment (`weapon`, `weaponShots`). Lire par `weaponSegmentsOf`.
	 */
	readonly weaponSegments?: readonly WeaponSegment[]
	/** Arme laser : ids des alliés que la ligne touche et que le plan accepte de toucher (jamais de coffre) ; revérifié avant chaque tir. */
	readonly laserAllies?: readonly number[]
	readonly chips: readonly Chip[]
	/**
	 * Livre : case visée de chaque lancer de `chips` (même indice) quand une puce de zone vise une case voisine de la cible
	 * (`BookAim.ts`) ; null : lancer sur la cible. Absent : tous les lancers sur la cible.
	 */
	readonly chipAims?: readonly (Cell | null)[]
	readonly protection: readonly Chip[]
	/**
	 * Livre : case visée de chaque lancer de `protection` (même indice) d'un soutien visé (Perfusion, `BeamAimedCare.ts`), null : sur moi ; absent :
	 * tous sur moi.
	 */
	readonly protectionCells?: readonly (Cell | null)[]
	/** Livre : soins, boosts ou protections (fiche 146) sur des alliés, lancés depuis `shotCell` juste après les protections ; absent : aucun. */
	readonly allySupports?: ReadonlyArray<{ readonly chip: Chip; readonly ally: Entity; readonly kind: "heal" | "boost" | "protect" }>
	/**
	 * Boosts lancés avant la protection (PT, force, puis agilité de remplissage) ; `tpGain` : PT que le plan compte recevoir du boost de PT.
	 * `cells` (livre, fiche 200) : case visée de chaque lancer de `chips` (même indice) d'un boost visé, null : sur moi ; absent : tous sur moi.
	 */
	readonly boost?: { readonly chips: readonly Chip[]; readonly tpGain: number; readonly cells?: readonly (Cell | null)[] }
	/**
	 * Boost de PM : PREMIÈRE action exécutée ; le plan est cherché sur la zone à PM + `gain`, avec `chip.cost` PT de moins. `cell` (livre, fiche
	 * 200) : case visée d'un boost visé, lancé de ma case ; absent : sur moi.
	 */
	readonly mpBoost?: { readonly chip: Chip; readonly gain: number; readonly cell?: Cell }
	/** Livre, saut (fiche 144) : marcher jusqu'à `from`, lancer `chip` sur `to`, puis l'approche jusqu'à la case de tir ; un échec arrête le plan. */
	readonly leap?: { readonly chip: Chip; readonly from: Cell; readonly to: Cell }
	/**
	 * Livre, Inversion (`BookSwap.ts`) : lancée de `from` (la case de tir) sur `target` en `to`, avant les autres puces ; je finis sur `to`, la
	 * cible sur `from`, d'où les tirs suivants et le déplacement final partent. Un échec arrête le plan.
	 */
	readonly swap?: { readonly chip: Chip; readonly from: Cell; readonly to: Cell }
	/** Livre : invocation d'un bulbe, DERNIÈRE action exécutée, sur `cell` (choisie par le faisceau depuis `destination`, `BookSummon.ts`). */
	readonly summon?: { readonly chip: Chip; readonly cell: Cell }
	/** Livre : suite sur un 2e ennemi après la mise à mort de `target` (`TacticalExecution.ts`) ; absente : tout sur `target`. */
	readonly followUp?: FollowUpPlan
	/**
	 * Livre : entraves d'appoint (`BookAppoint.ts`), lancées de la case de tir après les tirs et la suite, avant le déplacement final, avec les PT
	 * que le plan laisse ; un élément par lancer. Absentes : aucune.
	 */
	readonly appoint?: { readonly target: Entity; readonly chips: readonly Chip[] }
	/** PT dépensés, boosts compris, boost de PM, suite et invocation compris (les PT gagnés ne sont pas déduits). */
	readonly tpUsed: number
	/** Dégâts utiles prévus, suite comprise (`followUp.usefulDamage`). */
	readonly usefulDamage: number
	/** Danger brut conservé, même si les dégâts moyens dépassent les PV de la cible. */
	readonly danger: number
	/**
	 * Livre : perte attendue du tour joué sur `destination` (celle de la ligne `[Book] danger by enemy`, `BookPlanner.planWithBook`) ; le chef
	 * l'annonce avec son ordre (`Team/LeaderLoss.ts`). Absente : plan du repli.
	 */
	readonly expectedLoss?: number
	readonly score: number
	/** Terme `N` du score : valeur de la case finale pour le tour suivant (voir `NEXT_TURN_WEIGHT`) ; absent = 0. */
	readonly nextTurn?: number
	readonly progress?: number
	readonly progressModel?: "future firing route" | "stagnation walk route" | "stagnation approach"
	/** Sortie de stagnation : tours sans progrès et distance de MARCHE (BFS) vers une zone de tir, avant/après (repli `approach` : Manhattan à la cible). */
	readonly stagnation?: { readonly turns: number; readonly walkBefore: number; readonly walkAfter: number }
	/** Distance dans le graphe courant vers une case de tir native, si connue. */
	readonly firingDistance?: number
	/** Distance vers une case de tir géométrique hypothétique, non native. */
	readonly futureRouteDistance?: number
	readonly searchStatus?: string
	/**
	 * Livre seulement : tours SIMULÉS après celui-ci par le meilleur enchaînement (`turns`, 0 = profondeur 1), première arme
	 * qu'il y utilise (`weapon`, null si aucune) et, pour chacun dans l'ordre, ses dégâts prévus (`outcome.damage`, suite comprise), la
	 * force qui les a donnés et ce que je m'y booste moi-même (`planned`, `PlannedTurn`). Lu par `equipOpeningWeapon` et la valeur d'un boost
	 * d'allié (`AllySupport.ts`) ; absent = plan sans livre (repli).
	 */
	readonly later?: {
		readonly turns: number; readonly weapon: Weapon | null
		readonly planned: readonly PlannedTurn[]
	}
	readonly state?: { readonly turn: number; readonly enemies: ReadonlyArray<{ enemy: Entity; cell: Cell }> }
	/**
	 * Livre, fiche 328 : route du tour 2 de l'enchaînement retenu et dégâts que j'y perds par case occupée (`BookRoute.nextTurnRoute`), publiée en
	 * fin de tour pour mes bulbes (`TeamOrders.publishRoute`) ; absente : aucun bulbe qui joue après moi, pas de tour 2 qui tire, ou repli.
	 */
	readonly route?: NextTurnRoute
}

export class Unavailable extends Error {}

/**
 * Bornes de recherche, pas des mesures d'opérations moteur. Aucun plan partiel n'est exécuté.
 * `cells` 85 → 113 (losange de 7 PM en terrain ouvert : 5 PM + bottes) quand le budget du tour est passé à
 * 2 000 000 d'opérations (pic d'opérations relevé : 44 % à 5 PM). Coût à 113 cases non mesuré en combat.
 */
export const TACTICAL_LIMITS = {
	cells: 113, enemies: 4, weapons: 4, attackChips: 8, protectionChips: 3, tp: 30, work: 100000
} as const

/** Liste native de cases de tir (`getCellsToUse*`) : la carte compte 613 cases au plus ; au-delà, la donnée est refusée. */
export const NATIVE_CELLS_LIMIT = 613

/**
 * Arrêt de la recherche, en fraction de `System.maxOperations`. Relevé de 15 % à 30 % (combat 54939649, tours 4 et 5 :
 * la recherche interrompue à 150 000 laissait au plan B une attaque à danger 147 alors que le planificateur complet
 * choisissait une case sûre), puis à 60 % (1 200 000 sur 2 000 000), sur demande : 30 % bridait la recherche du plan conjoint.
 * Aucun coût réel mesuré : politique, pas borne moteur.
 */
const SEARCH_FRACTION = OPS_BUDGET.TACTICAL_SEARCH

/**
 * Compteurs de l'évaluation : puces écartées, cause d'un plan nul sans progrès (sinon raison générique), tour condamné
 * et score du meilleur plan classé, même s'il est nul faute d'action (rester sur place) : référence du boost de PM.
 */
export interface Skipped { refused: number; noProgress: string | null; doomed: boolean; leaderScore: number | null }

export class Budget {
	private work = 0
	private readonly start = typeof System === "undefined" ? 0 : System.operations
	private readonly fraction: number
	incumbent: TacticalPlan | null = null

	/** Ticks de recherche consommés (mesure indirecte : un tick n'est pas une opération du moteur). */
	get used(): number { return this.work }

	private cutLogged = false

	/**
	 * `fraction` : part de `System.maxOperations` permise depuis la construction (recherche : `SEARCH_FRACTION`).
	 * `origin` : étiquette de la ligne rouge `SEARCH CUT` émise à la coupure ; `fallback` : ce qui reprend la main (`repli=`).
	 */
	constructor(
		fraction: number = SEARCH_FRACTION, private readonly origin: string = "tactique", private readonly fallback: string = "plan B"
	) { this.fraction = fraction }

	/** Une seule ligne par budget, là où la coupure est décidée (l'exception remonte ensuite sans autre ligne). */
	private cut(cause: string): never {
		this.emit(cause, `${cutOperations()} ticks=${this.work}/${TACTICAL_LIMITS.work}`)
		throw new Unavailable(cause === "search bound" ? cause : "operations reserve")
	}

	private emit(cause: string, detail: string): void {
		if (this.cutLogged) return
		this.cutLogged = true
		logSearchCut(this.origin, cause, detail)
	}

	/**
	 * Recherche refusée avant ou pendant son déroulement (borne de volume, données tronquées) : une ligne rouge puis
	 * l'exception `message` (inchangé) ; `fallback` reprend la main.
	 */
	refuse(cause: string, message: string, fallback: string = this.fallback): never {
		this.emit(cause, `${cutOperations()} repli=${fallback}`)
		throw new Unavailable(message)
	}

	/** Borne de volume de `TACTICAL_LIMITS` (ou équivalente) dépassée : cause `<quoi> bound (<valeur> > <borne>)`. */
	bound(what: string, value: number, limit: number, message: string, fallback?: string): never {
		return this.refuse(`${what} bound (${value} > ${limit})`, message, fallback)
	}

	tick(): void {
		if (++this.work > TACTICAL_LIMITS.work) {
			this.cut("search bound")
		}
		if (this.work % 64 === 1) this.check()
	}

	check(): void {
		if (typeof System !== "undefined" &&
			Number.isFinite(System.maxOperations) && System.maxOperations > 0) {
			if (System.operations >= System.maxOperations * searchGlobalCap()) this.cut("operations reserve (global cap)")
			if (System.operations - this.start >= System.maxOperations * this.fraction) this.cut("operations reserve (search fraction)")
		}
	}
}

export function key(cell: Cell): number { return cell.x * 4096 + cell.y }
export function same(a: Cell, b: Cell): boolean { return key(a) === key(b) }
export function validCost(cost: number): boolean { return Number.isInteger(cost) && cost > 0 }
