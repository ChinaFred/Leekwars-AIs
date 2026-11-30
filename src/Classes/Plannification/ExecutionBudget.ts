// @version:5.8
// file version: 7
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
 * Les actions n'y sont pas soumises (voir `room`). Plafond DE BASE : les recherches lisent `searchGlobalCap()`.
 */
export const SEARCH_GLOBAL_FRACTION = OPS_BUDGET.SEARCH_GLOBAL

/** Part du total retirée au plafond de recherche du chef pour ses plans d'alliés (0 : aucune ; posée par `Team/AllyPlanReserve.ts`). */
let searchReserve = 0

/** Pose la réserve (part de `System.maxOperations`) ; une valeur négative ou non finie vaut 0. */
export function setSearchReserve(fraction: number): void {
	searchReserve = Number.isFinite(fraction) && fraction > 0 ? fraction : 0
}

/**
 * Plafond EFFECTIF de la recherche (livre, plan conjoint, plan B, carte de danger, boost de PM, route de stagnation) :
 * `SEARCH_GLOBAL_FRACTION` moins la réserve des plans d'alliés du chef. Lu à chaque contrôle, jamais mémorisé d'un tour à l'autre.
 */
export function searchGlobalCap(): number {
	return SEARCH_GLOBAL_FRACTION - searchReserve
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
