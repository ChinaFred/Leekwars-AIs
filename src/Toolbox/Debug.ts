// @version:5.8
// file version: 8
import { COLORS } from "./Constants.js"
import { isLogEnabled, log, LOG_CONTEXT } from "./Logger.js"
import { pauseFight } from "./Marker.js"

export const DEBUGS = {
	CONST_DEBUG_PAUSE: false,
	OPERATIONS: false
}

/**
 * Rapport d'erreur structuré (JSON) via le contexte ERROR, sur le canal `Debug.log` comme avant ; le contexte
 * ERROR sort en rouge (couleur ajoutée par `log`, voir Logger.ts).
 * Désactiver le contexte ERROR masque aussi ces rapports.
 */
export function reportError(file: string, functionName: string, error: unknown): void {
	log(() => {
		const details = error instanceof Error
			? {
				name: error.name,
				message: error.message,
				stack: error.stack ?? null
			}
			: {
				name: typeof error,
				message: String(error),
				stack: null
			}
		return JSON.stringify({
			level: "ERROR",
			file,
			function: functionName,
			error: details
		})
	}, LOG_CONTEXT.ERROR, { sink: "debug" })
}

/** Exécute une étape annexe : une erreur est journalisée (`ERROR`) sans interrompre le tour ; vaut alors `null`. */
export function guarded<T>(file: string, functionName: string, action: () => T): T | null {
	try {
		return action()
	} catch (error) {
		reportError(file, functionName, error)
		return null
	}
}

export function withErrorReporting<T>(
	file: string,
	functionName: string,
	action: () => T
): T {
	try {
		return action()
	} catch (error) {
		reportError(file, functionName, error)
		throw error
	}
}

/**
 * Pourcentage d'utilisation (non arrondi, 0 à 100 en fonctionnement normal) ; 0 si le maximum est absent,
 * nul, négatif ou non fini, ou si le nombre d'opérations n'est pas un nombre fini. Ne lève jamais.
 */
export function operationsPercentage(operations: number | null | undefined, maxOperations: number | null | undefined): number {
	if (typeof operations !== "number" || typeof maxOperations !== "number") {
		return 0
	}
	if (!Number.isFinite(operations) || !Number.isFinite(maxOperations) || maxOperations <= 0) {
		return 0
	}
	return operations / maxOperations * 100
}

/** Ligne de log pure, ex. `Operations: 1234567/20000000 (6.2%)` (pourcentage à une décimale). */
export function formatOperationsLine(operations: number | null | undefined, maxOperations: number | null | undefined): string {
	const used = typeof operations === "number" && Number.isFinite(operations) ? operations : 0
	const max = typeof maxOperations === "number" && Number.isFinite(maxOperations) ? maxOperations : 0
	return `Operations: ${used}/${max} (${operationsPercentage(used, max).toFixed(1)}%)`
}

/**
 * Journalise les opérations du tour. `System.operations` est remis à zéro à chaque tour (doc officielle :
 * « opérations utilisées depuis le début du tour »), donc la valeur lue en fin de tour est celle du tour.
 * Le log lui-même consomme quelques opérations : le total inclut tout sauf ce log. Ne lève jamais
 * (System absent ou incomplet : 0/0 (0.0%)).
 */
export function logTurnOperations(): void {
	try {
		if (!isLogEnabled(LOG_CONTEXT.OPERATIONS)) {
			return
		}
		let operations: number | undefined
		let maxOperations: number | undefined
		try {
			operations = System.operations
			maxOperations = System.maxOperations
		} catch (_error) {
			// System indisponible (hors jeu) : valeurs par défaut.
		}
		log(formatOperationsLine(operations, maxOperations), LOG_CONTEXT.OPERATIONS)
	} catch (_error) {
		// Un log de diagnostic ne doit jamais interrompre le tour.
	}
}

/** Compteur d'opérations du jeu ; 0 hors jeu (`System` absent). */
export function readOperations(): number {
	return typeof System === "undefined" ? 0 : System.operations
}

/** Compteur lu à la fin du dernier tour de poireau de ce module, et son tour de combat (`noteLeekTurnEnd`) ; null : aucun. */
let leekTurnEnd: { turn: number; operations: number } | null = null

/** Fin de tour du poireau (`playBookTurn`, juste avant `logTurnOperations`) : mémorise le compteur, lu par la ligne `[Bulb] … ops`. */
export function noteLeekTurnEnd(): void {
	leekTurnEnd = { turn: Fight.turn, operations: readOperations() }
}

/**
 * Ligne pure du tour d'un bulbe, ex. `[Bulb] #9 ops: entry 1200000, end 1650000/3000000 (55.0 %), leader ended at 1180000`.
 * Début figé jusqu'à `(<p> %)` (lu par `FightSummary`) ; jamais le texte `Operations:` (attribué au tour du poireau).
 */
export function formatBulbOperationsLine(id: number, entry: number, end: number, maxOperations: number, leaderEnd: number | null): string {
	return `[Bulb] #${id} ops: entry ${entry}, end ${end}/${maxOperations} (${operationsPercentage(end, maxOperations).toFixed(1)} %), ` +
		`leader ended at ${leaderEnd ?? "?"}`
}

/**
 * Tour d'un bulbe (`playBulbTurn`, dans son `finally`) : son compteur part du report hôte de l'invocateur (`entry`), lu ici à la fin ;
 * `leader ended at` : fin du tour du poireau de ce module au même tour de combat, `?` sinon. Contexte `OPERATIONS`. Ne lève jamais.
 */
export function logBulbOperations(entry: number): void {
	try {
		const end = readOperations()
		const max = typeof System === "undefined" ? 0 : System.maxOperations
		const leaderEnd = leekTurnEnd !== null && leekTurnEnd.turn === Fight.turn ? leekTurnEnd.operations : null
		log(() => formatBulbOperationsLine(Fight.me.id, entry, end, max, leaderEnd), LOG_CONTEXT.OPERATIONS)
	} catch (_error) {
		// Un log de diagnostic ne doit jamais interrompre le tour.
	}
}

/** Ligne de log pure de la RAM, ex. `RAM: 1234/50000 (2.5%)` : valeurs brutes de `System`, puis pourcentage à une décimale. */
export function formatRamLine(usedRam: number | null | undefined, maxRam: number | null | undefined): string {
	const used = typeof usedRam === "number" && Number.isFinite(usedRam) ? usedRam : 0
	const max = typeof maxRam === "number" && Number.isFinite(maxRam) ? maxRam : 0
	return `RAM: ${used}/${max} (${operationsPercentage(used, max).toFixed(1)}%)`
}

/**
 * Journalise la RAM en fin de tour, juste après la ligne des opérations (`logTurnOperations`) : brut `utilisée/max` et
 * pourcentage. Même contexte `OPERATIONS` (coût du tour). Ne lève jamais (System absent ou incomplet : 0/0 (0.0%)).
 */
export function logTurnRam(): void {
	try {
		if (!isLogEnabled(LOG_CONTEXT.OPERATIONS)) {
			return
		}
		let usedRam: number | undefined
		let maxRam: number | undefined
		try {
			usedRam = System.usedRAM
			maxRam = System.maxRAM
		} catch (_error) {
			// System indisponible (hors jeu) : valeurs par défaut.
		}
		log(formatRamLine(usedRam, maxRam), LOG_CONTEXT.OPERATIONS)
	} catch (_error) {
		// Un log de diagnostic ne doit jamais interrompre le tour.
	}
}

export class Operations {
	private readonly startCount = System.operations
	private readonly text: string
	private readonly paused: boolean

	constructor(text = "", paused = false) {
		this.text = text
		this.paused = paused
	}

	debugOperations(): void {
		if (!DEBUGS.OPERATIONS) {
			return
		}
		const operations = System.operations
		if (isLogEnabled(LOG_CONTEXT.OPERATIONS)) {
			const used = operations - this.startCount
			const percentage = Math.floor(operationsPercentage(operations, System.maxOperations))
			log(`${this.text} - # Operations: ${used}`, LOG_CONTEXT.OPERATIONS, { color: COLORS.DEBUG })
			log(`Total # of operations: ${operations}/${System.maxOperations} (${percentage}%)`, LOG_CONTEXT.OPERATIONS, { color: COLORS.DEBUG })
		}
		if (this.paused) {
			// Pause historique : drapeau DEBUGS.OPERATIONS (déjà vérifié ci-dessus) ET contexte OPERATIONS actif.
			pauseFight(LOG_CONTEXT.OPERATIONS, DEBUGS.OPERATIONS)
		}
	}
}

export function debugPause(): void {
	// Pause historique : drapeau DEBUGS.CONST_DEBUG_PAUSE (faux par défaut) ET contexte SYSTEM actif.
	pauseFight(LOG_CONTEXT.SYSTEM, DEBUGS.CONST_DEBUG_PAUSE)
}

export function debugBeginTurn(): void {
	if (!isLogEnabled(LOG_CONTEXT.SYSTEM)) {
		return
	}
	const green = { color: Color.rgb(0, 255, 0) }
	log("*********************************************", LOG_CONTEXT.SYSTEM, green)
	log(() => `********** Tour ${Fight.turn}`, LOG_CONTEXT.SYSTEM, green)
	log(() => `********** ${Fight.me.name} (${Fight.me.id})`, LOG_CONTEXT.SYSTEM, green)
	log("*********************************************", LOG_CONTEXT.SYSTEM, green)
}

export function debugEndTurn(): void {
	const green = { color: Color.rgb(0, 255, 0) }
	log(() => `End Turn ${Fight.turn}`, LOG_CONTEXT.SYSTEM, green)
	log("-------", LOG_CONTEXT.SYSTEM, green)
	log(() => `OPERATIONS: ${System.operations}/${System.maxOperations}`, LOG_CONTEXT.OPERATIONS, green)
	debugPause()
}

export function debugSet<T>(text: string, values: Iterable<T>): void {
	if (!isLogEnabled(LOG_CONTEXT.DEBUG)) {
		return
	}
	log("Debug set", LOG_CONTEXT.DEBUG)
	for (const value of values) {
		log(`${text} ${String(value)}`, LOG_CONTEXT.DEBUG)
	}
	log("fin debug set", LOG_CONTEXT.DEBUG)
}

export function debugMap<K, V>(text: string, values: ReadonlyMap<K, V>): void {
	if (!isLogEnabled(LOG_CONTEXT.DEBUG)) {
		return
	}
	for (const [key, value] of values) {
		log(`${text} ${String(key)} : ${String(value)}`, LOG_CONTEXT.DEBUG)
	}
}
