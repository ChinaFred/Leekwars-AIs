// @version:5.8
// file version: 13
import { OPS_BUDGET } from "../../Toolbox/Budgets.js"
import { isBulbTurnLogging, log, LOG_CONTEXT } from "../../Toolbox/Logger.js"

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
 * `SEARCH_GLOBAL_FRACTION`, et en jeu au plus la garde de temps de l'exécution (fiche 147 : `timeGuardCeiling()` / maximum). Le repli gelé
 * le lit sans changement de code : quand le livre n'a pas de plan, sa recherche s'arrête aussi à la garde (combat 55317939 tour 3 rejoué,
 * garde sur le livre seul : livre coupé au niveau 1, repli jusqu'à 3,56 M d'opérations modélisées ; avec ce plafond, 3,05 M). La réserve des
 * plans d'alliés qui s'en retirait est supprimée (fiche 305, aucun plan d'allié depuis la fiche 304).
 */
export function searchGlobalCap(): number {
	if (typeof System === "undefined") return SEARCH_GLOBAL_FRACTION
	const maximum = System.maxOperations
	if (!Number.isFinite(maximum) || maximum <= 0) return SEARCH_GLOBAL_FRACTION
	return Math.min(SEARCH_GLOBAL_FRACTION, timeGuardCeiling(1) / maximum)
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
/**
 * Garde de temps par tour (fiche 147) : état du module, donc du contexte du moteur (un tour coupé le ferme, le tour suivant recharge le
 * module). `executions` : exécutions ouvertes dans ce contexte (tours du poireau et de ses bulbes) ; `guardStart` : compteur au début de
 * l'exécution en cours ; `guardOps` : sa garde (`OPS_BUDGET.TIME_GUARD_COLD` à la première, code froid, sinon `OPS_BUDGET.TIME_GUARD`).
 * Aucune exécution ouverte (tests d'un module seul) : aucune garde (Infinity). En jeu, chaque tour l'ouvre (`openTurnGuard`).
 */
let executions = 0
let guardStart = 0
let guardOps: number = Number.POSITIVE_INFINITY
/** Recherches déjà signalées en rouge dans l'exécution en cours (`logTimeGuardCut`) : une ligne par recherche et par exécution. */
let reported: string[] = []

/**
 * Ouvre la garde d'une exécution : tour d'un poireau (`start` 0 : le moteur remet son compteur à zéro), tour d'un bulbe (`start` : son
 * compteur d'entrée, qui garde les opérations hôte de l'invocateur). Rend son rang dans le contexte : 0, la première (garde du code froid).
 */
export function openTimeGuard(start: number): number {
	const rank = executions++
	guardStart = Number.isFinite(start) && start > 0 ? start : 0
	guardOps = rank === 0 ? OPS_BUDGET.TIME_GUARD_COLD : OPS_BUDGET.TIME_GUARD
	reported = []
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
 * garde × `OPS_BUDGET.BOOK_END_SHARE`) (250 000 à 3 M, 191 667 à 2,3 M), comme `bookSearchCap()` sous le maximum. Infinity hors jeu ou sans
 * exécution ouverte.
 */
export function timeGuardBookCap(): number {
	const ceiling = timeGuardCeiling(1)
	return Number.isFinite(ceiling) ? ceiling - Math.max(OPS_BUDGET.BOOK_END_MARGIN, guardOps * OPS_BUDGET.BOOK_END_SHARE) : ceiling
}

/** Nombre d'opérations lisible par l'éleveur : milliers séparés par une espace (2 750 000). */
function readableOps(ops: number): string {
	return String(Math.round(ops)).replace(/\B(?=(\d{3})+(?!\d))/g, " ")
}

/**
 * Message rouge d'une recherche arrêtée par la garde de temps (fiche 147 ; demande de l'éleveur, 3 décembre : « quand on coupe, un message clair
 * en rouge dans le log »), écrit dans le contexte `ERROR`, donc toujours, au tour d'un poireau comme d'un bulbe : la recherche `search` (« le
 * livre », « la carte de danger ») s'est arrêtée à N opérations alors que le poireau en avait M, pour rester sous la limite de 5 s par tour du
 * jeu ; `detail` dit où (niveau, profondeur atteinte, cases lues). Une ligne par recherche et par exécution ; hors jeu, rien.
 */
export function logTimeGuardCut(search: string, detail: string): void {
	if (typeof System === "undefined" || !Number.isFinite(guardOps) || reported.includes(search)) return
	reported.push(search)
	const ops = System.operations
	const maximum = System.maxOperations
	log(() => `GARDE DE TEMPS : ${search} s'arrête à ${readableOps(ops)} opérations sur ${readableOps(maximum)} permises (garde de ${readableOps(guardOps)} ` +
		`par tour pour rester sous les 5 s du jeu)${detail ? ` ; ${detail}` : ""}`, LOG_CONTEXT.ERROR)
}

/**
 * Ligne `[Guard]` du journal (fiche 147), en jeu seulement : essentielle au tour d'un poireau (elle situe une coupure du moteur dans le
 * prochain combat), absente au tour d'un bulbe (journal réduit, fiche 309 : sa ligne `[Bulb] … ops` et `SEARCH CUT` y restent).
 */
export function logGuard(text: () => string): void {
	if (typeof System === "undefined") return
	log(text, LOG_CONTEXT.OPERATIONS, { essential: !isBulbTurnLogging() })
}

/**
 * Ouvre la garde du tour (`openTimeGuard`) et, si cette exécution recharge le module après le tour 1 (le moteur a fermé le contexte : tour
 * ou tour de bulbe coupé, plafond de mémoire), l'écrit au journal. `start` : voir `openTimeGuard`.
 */
export function openTurnGuard(start: number, turn: number): void {
	const rank = openTimeGuard(start)
	if (rank === 0 && turn > 1) {
		logGuard(() => `[Guard] context reloaded at turn ${turn}: an earlier execution was cut (too_much_ops) or the module rebuilt; guard ${guardOps}`)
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
