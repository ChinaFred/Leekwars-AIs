// @version:5.8
// file version: 18
import { OPS_BUDGET } from "../../Toolbox/Budgets.js"
import { isBulbTurnLogging, log, LOG_CONTEXT, readableNumber, setCutLimitNote } from "../../Toolbox/Logger.js"

// Politique prudente, PAS une borne mesurée des primitives natives :
// garder une petite réserve fixe (`EXECUTION_TAIL`, 1 %) en fin de tour,
// plus deux segments du plus gros coût observé ENTRE contrôles d'exécution
// (prochain segment + marge d'erreur). Ne jamais y inclure la recherche passée.
const TAIL_FRACTION = OPS_BUDGET.EXECUTION_TAIL
/**
 * Part du total au-delà de laquelle ni la recherche tactique ni celle du plan B ne démarrent ni ne continuent
 * (`OPS_BUDGET.SEARCH_GLOBAL`, 0,95). Source unique : les deux plafonds ne dérivent pas l'un de l'autre, ce qui supprime la
 * fenêtre où la recherche tactique s'arrêterait alors que le plan B, plus strict, serait déjà dégradé.
 * Les actions n'y sont pas soumises (voir `room`). Les recherches lisent `searchGlobalCap()`.
 */
export const SEARCH_GLOBAL_FRACTION = OPS_BUDGET.SEARCH_GLOBAL

/**
 * Plafond de la recherche (plan conjoint, plan B, carte de danger, boost de PM, route de stagnation ; le livre lit `bookSearchCap()`) :
 * `SEARCH_GLOBAL_FRACTION`, à partir de 1 000 000 au plus 1 − `OPS_BUDGET.SEARCH_END_MARGIN` / maximum (0,87 à 1 M), et en jeu au plus la garde de temps de l'exécution (fiche 147 : `timeGuardCeiling()` / maximum). Le repli gelé
 * le lit sans changement de code : quand le livre n'a pas de plan, sa recherche s'arrête aussi à la garde (combat 55317939 tour 3 rejoué,
 * garde sur le livre seul : livre coupé au niveau 1, repli jusqu'à 3,56 M d'opérations modélisées ; avec ce plafond, 3,05 M). La réserve des
 * plans d'alliés qui s'en retirait est supprimée (fiche 305, aucun plan d'allié depuis la fiche 304).
 */
export function searchGlobalCap(): number {
	if (typeof System === "undefined") return SEARCH_GLOBAL_FRACTION
	const maximum = System.maxOperations
	if (!Number.isFinite(maximum) || maximum <= 0) return SEARCH_GLOBAL_FRACTION
	const ended = maximum < BOOK_END_MARGIN_FROM ? SEARCH_GLOBAL_FRACTION : 1 - OPS_BUDGET.SEARCH_END_MARGIN / maximum
	return Math.min(SEARCH_GLOBAL_FRACTION, ended, timeGuardCeiling(1) / maximum)
}

/** Plus petit maximum réel (un cœur) : en dessous (tests à 100 ou 1 000 opérations), les marges absolues mangeraient tout le tour. */
const BOOK_END_MARGIN_FROM = 1000000

/**
 * Plafond du livre (`BookBudget`, poireau comme bulbe) : 1 − marge / maximum, au plus `SEARCH_GLOBAL_FRACTION`, à partir de 1 000 000
 * d'opérations ; marge max(`OPS_BUDGET.BOOK_END_MARGIN` ; maximum × `OPS_BUDGET.BOOK_END_SHARE`) (0,80 à 1 M ; 0,90 à 2 M ; 0,9167 dès 2,4 M).
 * Sous 1 M, hors jeu ou maximum non fini : `SEARCH_GLOBAL_FRACTION`.
 */
export function bookSearchCap(): number {
	const maximum = typeof System === "undefined" ? Number.NaN : System.maxOperations
	if (!Number.isFinite(maximum) || maximum < BOOK_END_MARGIN_FROM) return SEARCH_GLOBAL_FRACTION
	return Math.min(SEARCH_GLOBAL_FRACTION, 1 - Math.max(OPS_BUDGET.BOOK_END_MARGIN, maximum * OPS_BUDGET.BOOK_END_SHARE) / maximum)
}
/**
 * Garde de temps par tour (fiche 147) : état du module, donc du contexte du moteur (un tour coupé le ferme, le tour suivant recharge le
 * module). `executions` : exécutions ouvertes dans ce contexte (tours du poireau et de ses bulbes) ; `guardStart` : compteur au début de
 * l'exécution en cours ; `guardOps` : sa garde (`contextGuard()` × `TIME_GUARD_COLD_SHARE` à la première, code froid, sinon `contextGuard()`).
 * `afterCut` : ce contexte a été rechargé après le tour 1 (coupure du jeu, `openTurnGuard`) : garde de repli jusqu'à la fin du combat ; un
 * second rechargement se redétecte de lui-même, l'état n'a pas à survivre au contexte.
 * Aucune exécution ouverte (tests d'un module seul) : aucune garde (Infinity). En jeu, chaque tour l'ouvre (`openTurnGuard`).
 */
let executions = 0
let guardStart = 0
let guardOps: number = Number.POSITIVE_INFINITY
let afterCut = false

/** Garde des exécutions de ce contexte : `OPS_BUDGET.TIME_GUARD`, ou après une coupure du jeu le repli, qui ne la relève jamais. */
function contextGuard(): number {
	return afterCut ? Math.min(OPS_BUDGET.TIME_GUARD, OPS_BUDGET.TIME_GUARD_AFTER_CUT) : OPS_BUDGET.TIME_GUARD
}

/** Garde de l'exécution de rang `rank` dans le contexte : part du code froid à la première. */
function guardOf(rank: number): number {
	return rank === 0 ? contextGuard() * OPS_BUDGET.TIME_GUARD_COLD_SHARE : contextGuard()
}

/**
 * Ouvre la garde d'une exécution : tour d'un poireau (`start` 0 : le moteur remet son compteur à zéro), tour d'un bulbe (`start` : son
 * compteur d'entrée, qui garde les opérations hôte de l'invocateur). Rend son rang dans le contexte : 0, la première (garde du code froid).
 */
export function openTimeGuard(start: number): number {
	const rank = executions++
	guardStart = Number.isFinite(start) && start > 0 ? start : 0
	guardOps = guardOf(rank)
	return rank
}

/**
 * Plafond absolu de la garde pour la part `share` de l'exécution (carte de danger : `OPS_BUDGET.THREAT_MAP`) ; Infinity hors jeu ou sans
 * exécution ouverte.
 */
export function timeGuardCeiling(share = 1): number {
	return typeof System === "undefined" || !Number.isFinite(guardOps) ? Number.POSITIVE_INFINITY : guardStart + share * guardOps
}

/**
 * Plafond du livre sous la garde (`BookBudget`) : fin de la garde moins la marge de fin du livre, max(`OPS_BUDGET.BOOK_END_MARGIN` ;
 * garde × `OPS_BUDGET.BOOK_END_SHARE`) (333 333 à 4 M, 1 666 667 à 20 M), comme `bookSearchCap()` sous le maximum. Infinity hors jeu ou sans
 * exécution ouverte.
 */
export function timeGuardBookCap(): number {
	const ceiling = timeGuardCeiling(1)
	return Number.isFinite(ceiling) ? ceiling - Math.max(OPS_BUDGET.BOOK_END_MARGIN, guardOps * OPS_BUDGET.BOOK_END_SHARE) : ceiling
}

/**
 * Note de la ligne rouge d'une coupure par manque d'opérations (`logSearchCut`, demande de l'éleveur : message clair) : en jeu, si la garde de
 * l'exécution est plus basse que le maximum du poireau, c'est elle qui limitait : « limitées à G par la garde de temps (5 s par tour du jeu) ».
 */
setCutLimitNote(() => {
	if (typeof System === "undefined" || !Number.isFinite(guardOps)) return null
	const maximum = System.maxOperations
	if (!Number.isFinite(maximum) || timeGuardCeiling(1) >= maximum) return null
	return `limitées à ${readableNumber(guardOps)} par la garde de temps (pour rester sous les 5 s par tour du jeu)`
})

/**
 * Ligne `[Guard]` du journal (fiche 147), en jeu seulement : essentielle au tour d'un poireau (elle situe une coupure du moteur dans le
 * prochain combat), absente au tour d'un bulbe (journal réduit, fiche 309 : sa ligne `[Bulb] … ops` et `SEARCH CUT` y restent).
 */
export function logGuard(text: () => string): void {
	if (typeof System === "undefined") return
	log(text, LOG_CONTEXT.OPERATIONS, { essential: !isBulbTurnLogging() })
}

/**
 * Ouvre la garde du tour (`openTimeGuard`). Si cette exécution recharge le module après le tour 1 (le moteur a fermé le contexte : tour ou
 * tour de bulbe coupé, plafond de mémoire), la garde du contexte descend au repli (`OPS_BUDGET.TIME_GUARD_AFTER_CUT`, décision de l'éleveur du
 * 5 décembre) pour cette exécution et toutes les suivantes, et le journal le dit. `start` : voir `openTimeGuard`.
 */
export function openTurnGuard(start: number, turn: number): void {
	const rank = openTimeGuard(start)
	if (rank === 0 && turn > 1) {
		afterCut = true
		guardOps = guardOf(rank)
		// Coupure par le jeu lui-même (fiche 147, demande de l'éleveur : message clair en rouge quelle que soit la raison) : l'IA ne peut rien
		// écrire pendant le tour coupé ; elle le voit au tour suivant, quand son module est rechargé.
		if (typeof System !== "undefined") {
			log(`COUPURE [jeu] : un tour précédent de cette IA ou de ses bulbes a dépassé les 5 s du jeu (too_much_ops, tour perdu) ou son module a ` +
				`été reconstruit ; module rechargé au tour ${turn}. Au 3e dépassement du combat, le jeu neutralise l'IA.`, LOG_CONTEXT.ERROR)
		}
		logGuard(() => `[Guard] context reloaded at turn ${turn}: an earlier execution was cut (too_much_ops) or the module rebuilt; guard ${guardOps}` +
			`, then ${contextGuard()} until the end of the fight`)
	}
}

export const EXECUTION_BUDGET_POLICY =
	"remaining > 1% total + 2 * largest observed execution segment; opaque costs not guaranteed"

function room(used: number, maximum: number, peak: number): boolean {
	return Number.isFinite(used) && maximum - used > maximum * TAIL_FRACTION + 2 * peak
}

/** Décision déjà préparée : aucun nouveau budget de recherche n'est ouvert. */
export function hasExecutionRoom(): boolean {
	if (typeof System === "undefined" || !Number.isFinite(System.maxOperations) ||
		System.maxOperations <= 0) return true
	return room(System.operations, System.maxOperations, 0)
}

/** À construire APRÈS la sélection, AVANT l'aperçu et les actions. */
export class ExecutionBudget {
	private previous = typeof System === "undefined" ? 0 : System.operations
	private peak = 0

	available(): boolean {
		if (typeof System === "undefined" || !Number.isFinite(System.maxOperations) ||
			System.maxOperations <= 0) return true
		const used = System.operations
		this.peak = Math.max(this.peak, Math.max(0, used - this.previous))
		this.previous = used
		return room(used, System.maxOperations, this.peak)
	}
}
