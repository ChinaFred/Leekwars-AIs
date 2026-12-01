// @version:5.8
// file version: 11
import { OPS_BUDGET } from "../../Toolbox/Budgets.js"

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
 * `SEARCH_GLOBAL_FRACTION`. Fonction gardée (lue par le repli gelé) ; la réserve des plans d'alliés qui s'en retirait est supprimée
 * (fiche 305, aucun plan d'allié depuis la fiche 304).
 */
export function searchGlobalCap(): number {
	return SEARCH_GLOBAL_FRACTION
}

/** Plus petit maximum réel (un cœur) : en dessous (tests à 100 ou 1 000 opérations), la marge absolue mangerait tout le tour. */
const BOOK_END_MARGIN_FROM = 1000000

/**
 * Plafond du livre (`BookBudget`, poireau comme bulbe) : 1 − marge / maximum, au plus `SEARCH_GLOBAL_FRACTION`, à partir de 1 000 000
 * d'opérations ; marge max(`OPS_BUDGET.BOOK_END_MARGIN` ; maximum × `OPS_BUDGET.BOOK_END_SHARE`) (0,90 à 1 M ; 0,9167 à 2 M et 3 M).
 * Sous 1 M, hors jeu ou maximum non fini : `SEARCH_GLOBAL_FRACTION`.
 */
export function bookSearchCap(): number {
	const maximum = typeof System === "undefined" ? Number.NaN : System.maxOperations
	if (!Number.isFinite(maximum) || maximum < BOOK_END_MARGIN_FROM) return SEARCH_GLOBAL_FRACTION
	return Math.min(SEARCH_GLOBAL_FRACTION, 1 - Math.max(OPS_BUDGET.BOOK_END_MARGIN, maximum * OPS_BUDGET.BOOK_END_SHARE) / maximum)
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
