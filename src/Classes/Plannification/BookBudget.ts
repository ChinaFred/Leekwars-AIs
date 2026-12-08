// @version:5.8
// file version: 17
import { bookSearchCap, timeGuardBookCap } from "./ExecutionBudget.js"

/**
 * Part du total d'opérations que le faisceau peut consommer depuis sa création (0,75 → 0,95) : seul le plafond absolu du livre la borne
 * en pratique (`bookSearchCap()`, qui garde la fin du tour depuis la fiche 135 : 0,90 à 1 M, 0,9167 à 2 M et 3 M). Politique, non mesurée.
 */
export const BOOK_SEARCH_FRACTION = 0.95

/** Même part pendant un duel (AGGRESSIVE, voir `BookStandoff.ts`). 0,70 → 0,95, comme hors duel. Politique, non mesurée. */
export const BOOK_DUEL_SEARCH_FRACTION = 0.95

export class BookCut extends Error {}

/** Compteur lu hors du jeu (pas de `System`) : jamais de coupure par les opérations. */
const NO_CLOCK: { readonly operations: number } = { operations: 0 }

/**
 * Budget du faisceau : unités de travail (itérations élémentaires, pas des opérations du jeu), plafond optionnel pour les
 * tests, et garde sur `System.operations` (plafond global du livre, `bookSearchCap()`, et garde de temps, `timeGuardBookCap()`). Lève
 * `BookCut` à la coupure.
 * `link` rattache le compteur de travail d'un livre (construction des tables) aux unités du faisceau.
 */
export class BookBudget {
	/** Unités comptées par `tick`, plus le travail des livres liés avant le dernier (`link`) ; `work` y ajoute celui du livre lié. */
	private own = 0
	private source: { work: number } | null = null
	private sourceSeen = 0
	/** Plafond d'unités fini (tests) : `tick` contrôle alors `work` ; en combat, aucun (Infinity), rien à lire de plus. */
	private readonly limited: boolean
	/** `System` du jeu, lu à la création (`NO_CLOCK` hors jeu) : `guard` y lit les opérations, sans relire le maximum. */
	private readonly clock: { readonly operations: number } = typeof System === "undefined" ? NO_CLOCK : System
	private readonly start = this.clock.operations
	readonly fraction: number
	/**
	 * Plafond absolu du tour, en opérations : min(maximum × `bookSearchCap()` (0,90 à 1 M, 0,9167 à 2 M et 3 M) ; garde de temps
	 * `timeGuardBookCap()`, fiche 147) ; Infinity hors jeu.
	 */
	private readonly capOps: number
	/** La garde de temps est le plafond absolu (cause de la coupure). */
	private readonly timeGuarded: boolean
	/**
	 * Opérations où le livre coupe, calculées une fois à la création (fiche 135) : min(plafond absolu ; début + maximum × `fraction`) ;
	 * Infinity hors jeu ou maximum invalide. `guard` les compare au compteur à chaque unité de travail.
	 */
	private readonly limit: number

	constructor(private readonly workLimit = Infinity, fraction = BOOK_SEARCH_FRACTION) {
		this.limited = workLimit !== Infinity
		this.fraction = fraction
		const maximum = this.clock === NO_CLOCK ? Number.NaN : System.maxOperations
		const valid = Number.isFinite(maximum) && maximum > 0
		const globalCap = valid ? maximum * bookSearchCap() : Infinity
		const guardCap = valid ? timeGuardBookCap() : Infinity
		this.capOps = Math.min(globalCap, guardCap)
		this.timeGuarded = guardCap < globalCap
		this.limit = valid ? Math.min(this.capOps, this.start + maximum * fraction) : Infinity
	}

	/**
	 * Unités de travail : celles de `tick`, plus le travail du livre lié (tables construites à la lecture) depuis `link`, lu ici (fiche 194 :
	 * plus à chaque unité).
	 */
	get work(): number {
		const source = this.source
		return source === null ? this.own : this.own + source.work - this.sourceSeen
	}

	/** Compte aussi le travail du livre (tables construites à la lecture) depuis maintenant ; celui du livre lié avant reste compté. */
	link(source: { work: number }): void {
		this.own = this.work
		this.source = source
		this.sourceSeen = source.work
	}

	/**
	 * Compte `count` unités, puis contrôle le plafond (`guard`) : à chaque appel depuis la fiche 135 (avant : toutes les 64 unités). Appelé à
	 * chaque unité de travail (4 % des opérations du tour, fiche 187) : sans plafond d'unités, une addition avant `guard` (fiche 194 : le
	 * travail du livre lié n'y est plus relu, `work` le lit).
	 */
	tick(count = 1): void {
		this.own += count
		if (this.limited && this.work > this.workLimit) throw new BookCut("work limit")
		this.guard()
	}

	/** Une comparaison : coupe (`cut`) quand le compteur atteint la limite. */
	guard(): void {
		if (this.clock.operations >= this.limit) this.cut()
	}

	/** Coupure : par le plafond absolu s'il est la limite (garde de temps ou plafond global), sinon par la part du livre. */
	private cut(): never {
		throw new BookCut(this.limit !== this.capOps ? "operations reserve (book fraction)"
			: this.timeGuarded ? "operations reserve (time guard)" : "operations reserve (global cap)")
	}

	/** `System.operations` (0 hors jeu) : pour mesurer une phase par différence. */
	ops(): number { return typeof System === "undefined" ? 0 : System.operations }

	/** Opérations encore permises avant la coupure (Infinity hors jeu) : lues par la garde par parent de `runBeam`, seule garde de profondeur. */
	remainingOps(): number {
		return this.limit - this.clock.operations
	}
}
