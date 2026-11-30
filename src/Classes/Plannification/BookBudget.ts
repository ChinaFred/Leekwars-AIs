// @version:5.8
// file version: 11
import { bookSearchCap } from "./ExecutionBudget.js"

/**
 * Part du total d'opérations que le faisceau peut consommer depuis sa création. 0,75 → 0,95 avec le plafond global (0,80 → 0,95) :
 * plus de marge de 20 % gardée inutilement ; seul le plafond global du tour la borne en pratique. Politique, non mesurée.
 */
export const BOOK_SEARCH_FRACTION = 0.95

/** Même part pendant un duel (AGGRESSIVE, voir `BookStandoff.ts`). 0,70 → 0,95, comme hors duel. Politique, non mesurée. */
export const BOOK_DUEL_SEARCH_FRACTION = 0.95

export class BookCut extends Error {}

/**
 * Budget du faisceau : unités de travail (itérations élémentaires, pas des opérations du jeu), plafond optionnel pour les
 * tests, et garde sur `System.operations` (plafond global du livre, `bookSearchCap()`). Lève `BookCut` à la coupure.
 * `link` rattache le compteur de travail d'un livre (construction des tables) aux unités du faisceau.
 */
export class BookBudget {
	work = 0
	private checked = 0
	private source: { work: number } | null = null
	private sourceSeen = 0
	private readonly start = typeof System === "undefined" ? 0 : System.operations
	readonly fraction: number
	/**
	 * `globalCap` : plafond absolu du tour, lu à la création (livre du poireau : `bookSearchCap()`, 0,95 ou 1 − 100 000 / maximum à
	 * partir de 1 M, moins la réserve des plans d'alliés du chef ; plans d'alliés en fin de tour : `TEAM_PLANS`, 0,95, sans réserve).
	 */
	constructor(private readonly workLimit = Infinity, fraction = BOOK_SEARCH_FRACTION, private readonly globalCap: number = bookSearchCap()) {
		this.fraction = fraction
	}

	/** Compte aussi le travail du livre (tables construites à la lecture) depuis maintenant. */
	link(source: { work: number }): void { this.source = source; this.sourceSeen = source.work }

	tick(count = 1): void {
		if (this.source !== null) { count += this.source.work - this.sourceSeen; this.sourceSeen = this.source.work }
		this.work += count
		if (this.work > this.workLimit) throw new BookCut("work limit")
		if (this.work - this.checked >= 64) { this.checked = this.work; this.guard() }
	}

	/** Coupe par le plafond global d'abord (il borne le tour), sinon par la part du livre ; la cause est dans le message. */
	guard(): void {
		if (typeof System === "undefined" || !Number.isFinite(System.maxOperations) || !(System.maxOperations > 0)) return
		if (System.operations >= System.maxOperations * this.globalCap) throw new BookCut("operations reserve (global cap)")
		if (System.operations - this.start >= System.maxOperations * this.fraction) throw new BookCut("operations reserve (book fraction)")
	}

	/** `System.operations` (0 hors jeu) : pour mesurer une phase par différence. */
	ops(): number { return typeof System === "undefined" ? 0 : System.operations }

	/** Opérations encore permises avant la coupure (Infinity hors jeu) : lues par la garde par parent de `runBeam`, seule garde de profondeur. */
	remainingOps(): number {
		if (typeof System === "undefined" || !(System.maxOperations > 0)) return Infinity
		return Math.min(System.maxOperations * this.fraction - (System.operations - this.start),
			System.maxOperations * this.globalCap - System.operations)
	}
}
