// @version:5.8
// file version: 17
//
// Journalisation par contexte : TOUTE sortie texte (log de combat) passe par `log(texte, contexte)`.
// Ce fichier est le seul de `src/` autorisé à appeler `console.log` / `Debug.log` (voir
// tests/logging-policy.test.mjs). Les sorties VISUELLES (Debug.mark / markText / clearMarks / pause / show)
// vivent dans `Marker.ts`, qui s'appuie sur ce module pour l'activation des contextes. Ce fichier n'importe
// rien : aucun risque de dépendance circulaire.
//
// - Un contexte actif => le texte est émis tel quel (aucun préfixe ajouté) ; inactif => aucune sortie.
// - Par défaut TOUS les contextes sont actifs, même sans `initLeekLogging` explicite.
// - Désactiver `ERROR` masque aussi les rapports d'erreur de `reportError` (choix assumé : configurable).
// - Le contexte `ERROR` sort en ROUGE, `TEAM_MESSAGE` en VERT FONCÉ : `Debug.log(texte, couleur)` (couleur explicite
//   `options.color` prioritaire ; `Color.rgb` indisponible : ligne sans couleur). Aucun équivalent TypeScript de `debugE`
//   n'est documenté (la doc officielle ne donne que la forme LeekScript) ; la forme à 2 arguments
//   `Debug.log(valeur, couleur)` n'est pas non plus confirmée par la doc TypeScript (voir `emit`).
// - `log` ne lève jamais (configuration absente, texte non chaîne, console indisponible, texte paresseux qui lève).
// - Tour d'un bulbe (`setBulbTurnLogging`, fiche 309) : seules sortent les erreurs et les lignes `essential`.
// - Budget du journal sur le combat (fiche 313, `openJournalTurn`) : une ligne ordinaire ne sort que si elle laisse la place des lignes
//   essentielles de toutes les manches restantes ; erreurs et lignes `essential` sortent toujours.

/** Ensemble fermé des contextes de log. Les valeurs sont stables (utilisables comme clés de configuration). */
export const LOG_CONTEXT = {
	/** Déplacement (actions et décisions de mouvement). */
	MOVEMENT: "movement",
	/** Décisions de stratégie (prédictions, vérifications de repli/défense). */
	STRATEGY: "strategy",
	/** État du combat (PV, PT, PM, distance) et journal des décisions de combat. */
	COMBAT: "combat",
	/** Armes (choix, équipement, tirs). */
	WEAPON: "weapon",
	/** Armures / boucliers. */
	ARMOR: "armor",
	/** Puces (attaque, soin). */
	CHIP: "chip",
	/** Plannification générale (exécution de la liste d'actions). */
	PLANNING: "planning",
	/** Options de tir (aucun émetteur actuellement). */
	SHOOTING: "shooting",
	/** Mémoire de l'adversaire. */
	MEMORY: "memory",
	/** Cases atteignables. */
	REACHABLE: "reachable",
	/** Carte de danger. */
	THREAT: "threat",
	/** Opérations (compteurs System.operations). */
	OPERATIONS: "operations",
	/** Répliques du poireau. */
	SPEECH: "speech",
	/** Rapports d'erreur. */
	ERROR: "error",
	/** Début et fin de tour. */
	SYSTEM: "system",
	/** Dumps de débogage génériques (ensembles, maps, monde). */
	DEBUG: "debug",
	/** Zone accessible de chaque poireau : log du nom + marques + pause (voir `Marker.ts`). */
	ACCESSIBLE_ZONE: "accessible_zone",
	/** Zone de danger de mon poireau : log, marques colorées avec les dégâts + pause (voir `Marker.ts`). */
	DANGER_ZONE: "danger_zone",
	/** Zone visée : toutes les cases qu'un ennemi peut toucher, mêmes marques que la zone de danger (voir `Marker.ts`). */
	TARGET_ZONE: "target_zone",
	/** Messages d'équipe reçus par un suiveur ou un bulbe, ordre ou plan lu sur le tableau (`Team/TeamChannel.ts`). */
	TEAM_MESSAGE: "team_message"
} as const

export type LogContext = (typeof LOG_CONTEXT)[keyof typeof LOG_CONTEXT]

/** Tous les contextes, dans l'ordre de déclaration. */
export const LOG_CONTEXTS: readonly LogContext[] = Object.values(LOG_CONTEXT)

/** Drapeaux partiels par contexte (les contextes absents restent actifs). */
export type LogFlags = Partial<Record<LogContext, boolean>>

/**
 * Texte à journaliser : chaîne, ou fonction évaluée seulement si le contexte est actif (évite le coût
 * des gabarits de chaîne et de `toFixed` quand le contexte est désactivé). Toute autre valeur (ex. tableau)
 * est transmise telle quelle à la sortie.
 */
export type LogText = string | (() => unknown)

export interface LogOptions {
	/** Couleur : le texte est alors émis par `Debug.log(texte, couleur)` (console.log ne colore pas). */
	color?: number
	/** Canal de sortie : « console » (défaut) ou « debug » (`Debug.log`, utilisé par les rapports d'erreur). */
	sink?: "console" | "debug"
	/**
	 * Ligne que lit l'analyse, gardée au tour d'un bulbe (`setBulbTurnLogging`) et jusqu'à la dernière manche quand le journal du combat
	 * approche du quota (`openJournalTurn`) : `[Book] chosen`, `[Book] later aids`, `[Bulb] … ops`, `[Team] bulb #…`, `[Team] objective #…`, `[History]`,
	 * `=== KASSBI BOOK TURN END ===`, `Operations:`, `[Book] fight end` (3 derniers tours, pas au tour d'un bulbe).
	 */
	essential?: boolean
}

/**
 * Tour d'un bulbe en cours (`BulbTurn.ts`, fiche 309) : seules sortent les erreurs (contexte `ERROR`) et les lignes `essential` ; tout
 * autre contexte est inactif, `isLogEnabled` compris (aucun texte paresseux évalué). Remis à faux au début du tour du poireau
 * (`BookTurn.ts`) : un tour de bulbe interrompu par le moteur ne coupe pas le journal du suivant.
 */
let bulbTurn = false

/** Ouvre (vrai) ou ferme (faux) le journal réduit du tour d'un bulbe. */
export function setBulbTurnLogging(enabled: boolean): void {
	bulbTurn = enabled === true
}

/** Vrai pendant le tour d'un bulbe (journal réduit). */
export function isBulbTurnLogging(): boolean {
	return bulbTurn
}

/**
 * Quota du journal (moteur leek-wars-generator, `FarmerLog.MAX_LENGTH`) : 500 000 caractères par ÉLEVEUR et par combat ; au-delà, une
 * marque `TOO_MUCH_DEBUG` et plus aucune ligne. L'API n'en donne pas la taille : ce module compte ce qu'il écrit (fiche 313).
 */
export const JOURNAL_QUOTA = 500000

/** Caractères comptés par ligne en plus de son texte (`FarmerLog.addLog` : `addSize(20 + message.length())`). */
export const JOURNAL_LINE_COST = 20

/**
 * Budget du journal de ce module sur le combat (fiche 313). Les poireaux d'un éleveur partagent son quota, chacun avec son IA, et aucun
 * ne voit ce qu'écrivent les autres : ce module en prend une part égale (`journalShare`). Les bulbes jouent dans le module de leur
 * invocateur : leurs lignes comptent ici. `written` : caractères écrits (comptés comme le moteur) ; `turn` : manche ouverte (`Fight.turn`) ;
 * `turnsLeft` : manches restantes, celle-ci comprise ; `roundEssential` : lignes essentielles écrites dans cette manche ;
 * `essentialPerRound` : la plus grosse manche essentielle finie ; `leeks` : 0 tant qu'aucune manche n'est ouverte (aucun budget).
 */
const journal = { leeks: 0, turn: 0, turnsLeft: 0, written: 0, roundEssential: 0, essentialPerRound: 0 }

function resetJournal(): void {
	journal.leeks = 0; journal.turn = 0; journal.turnsLeft = 0; journal.written = 0; journal.roundEssential = 0; journal.essentialPerRound = 0
}

/** Part du quota de l'éleveur pour ce module : `JOURNAL_QUOTA` / ses poireaux en combat (au moins un). */
export function journalShare(leeks: number): number {
	return JOURNAL_QUOTA / Math.max(1, leeks)
}

/** Place gardée aux lignes essentielles : manches restantes (celle-ci comprise) × la plus grosse manche essentielle vue. */
export function journalReserve(turnsLeft: number, essentialPerRound: number): number {
	return Math.max(0, turnsLeft) * essentialPerRound
}

/**
 * Ouvre la manche `turn` du budget (début du tour du poireau, `BookTurn.ts`, une fois par manche ; ses bulbes jouent ensuite dans la
 * même manche) : `maxTurns` (`Fight.MAX_TURNS`), `leeks` : poireaux de mon éleveur (le plus grand nombre vu reste : la part est fixée au
 * premier tour). En combat, `Fight.turn` croît d'un tour du poireau au suivant : un tour qui ne dépasse pas la manche ouverte commence
 * un autre combat (tests, banc de rejeu), compteurs remis à zéro.
 */
export function openJournalTurn(turn: number, maxTurns: number, leeks: number): void {
	if (turn <= journal.turn) resetJournal()
	journal.essentialPerRound = Math.max(journal.essentialPerRound, journal.roundEssential)
	journal.roundEssential = 0
	journal.turn = turn
	journal.turnsLeft = Math.max(1, maxTurns - turn + 1)
	journal.leeks = Math.max(journal.leeks, leeks, 1)
}

/** État du budget du journal (diagnostic, tests). */
export function journalState(): { readonly written: number; readonly share: number; readonly reserve: number } {
	return {
		written: journal.written,
		share: journalShare(journal.leeks),
		reserve: journalReserve(journal.turnsLeft, Math.max(journal.essentialPerRound, journal.roundEssential))
	}
}

/** Vrai si une ligne ordinaire de `size` caractères laisse la réserve des lignes essentielles ; toujours vrai sans manche ouverte. */
function journalRoom(size: number): boolean {
	if (journal.leeks === 0) return true
	const reserve = journalReserve(journal.turnsLeft, Math.max(journal.essentialPerRound, journal.roundEssential))
	return journal.written + size + reserve <= journalShare(journal.leeks)
}

/** Configuration de journalisation d'un poireau : un drapeau par contexte, tous actifs par défaut. */
export class LogConfig {
	private readonly flags = new Map<LogContext, boolean>()

	constructor(initial?: LogFlags) {
		for (const context of LOG_CONTEXTS) {
			this.flags.set(context, true)
		}
		if (initial !== null && initial !== undefined && typeof initial === "object") {
			for (const context of LOG_CONTEXTS) {
				const value = initial[context]
				if (typeof value === "boolean") {
					this.flags.set(context, value)
				}
			}
		}
	}

	/** Vrai si le contexte est actif ; faux pour un contexte inconnu. */
	isEnabled(context: LogContext): boolean {
		return this.flags.get(context) === true
	}

	/** Active/désactive un contexte ; un contexte inconnu est ignoré. */
	setEnabled(context: LogContext, enabled: boolean): this {
		if (this.flags.has(context)) {
			this.flags.set(context, enabled === true)
		}
		return this
	}

	/** Active/désactive tous les contextes. */
	setAll(enabled: boolean): this {
		for (const context of LOG_CONTEXTS) {
			this.flags.set(context, enabled === true)
		}
		return this
	}

	/** Contextes actifs, dans l'ordre de `LOG_CONTEXTS`. */
	enabledContexts(): LogContext[] {
		return LOG_CONTEXTS.filter((context) => this.flags.get(context) === true)
	}
}

/** Configuration courante (état du module) : tous les contextes actifs tant qu'aucune init n'a eu lieu. */
let currentConfig = new LogConfig()

/** Vrai dès qu'une configuration a été installée par `initLeekLogging` (faux après `resetLeekLogging`). */
let installed = false

/** Vrai si une configuration a déjà été installée : un profil de poireau ne l'écrase alors pas (voir `LeekProfile`). */
export function isLeekLoggingInstalled(): boolean {
	return installed
}

/**
 * Installe la configuration de journalisation du poireau et la renvoie. Accepte une `LogConfig` (utilisée
 * telle quelle, donc modifiable ensuite) ou des drapeaux partiels ; toute autre valeur (absente, `null`,
 * non objet) donne une configuration par défaut, tous contextes actifs.
 */
export function initLeekLogging(config?: LogConfig | LogFlags | null): LogConfig {
	installed = true
	// Installée au chargement du module, donc au début du combat : budget du journal neuf.
	resetJournal()
	if (config instanceof LogConfig) {
		currentConfig = config
	} else if (config !== null && config !== undefined && typeof config === "object") {
		currentConfig = new LogConfig(config)
	} else {
		currentConfig = new LogConfig()
	}
	return currentConfig
}

/** Réinitialise : nouvelle configuration par défaut, tous contextes actifs, budget du journal neuf (utile aux tests). */
export function resetLeekLogging(): LogConfig {
	installed = false
	resetJournal()
	currentConfig = new LogConfig()
	return currentConfig
}

/** Configuration courante. */
export function getLogConfig(): LogConfig {
	return currentConfig
}

/**
 * Vrai si le contexte est actif ; permet d'éviter une boucle ou un calcul coûteux avant `log`. Faux, sauf pour `ERROR`, au tour d'un
 * bulbe et quand le budget du journal ne laisse plus la place d'une ligne ordinaire. Ne lève jamais.
 */
export function isLogEnabled(context: LogContext): boolean {
	try {
		return (context === LOG_CONTEXT.ERROR || (!bulbTurn && journalRoom(JOURNAL_LINE_COST))) && currentConfig.isEnabled(context)
	} catch (_error) {
		return false
	}
}

/** Rouge des messages d'erreur (composantes RVB). */
export const ERROR_COLOR_RGB: readonly [number, number, number] = [255, 0, 0]

/** Vert foncé (« darkgreen » CSS) des messages d'équipe (composantes RVB). */
export const TEAM_MESSAGE_COLOR_RGB: readonly [number, number, number] = [0, 100, 0]

/** Couleur par défaut d'un contexte (RVB), null : sans couleur. */
function defaultColorOf(context: LogContext): readonly [number, number, number] | null {
	if (context === LOG_CONTEXT.ERROR) return ERROR_COLOR_RGB
	if (context === LOG_CONTEXT.TEAM_MESSAGE) return TEAM_MESSAGE_COLOR_RGB
	return null
}

/** Couleur via `Color.rgb` (évaluée seulement quand une ligne colorée est réellement émise) ; null si indisponible. */
function colorOf(rgb: readonly [number, number, number]): number | null {
	try {
		const color = Color.rgb(rgb[0], rgb[1], rgb[2])
		return typeof color === "number" ? color : null
	} catch (_error) {
		return null
	}
}

function emit(value: unknown, options?: LogOptions): void {
	const color = options?.color
	const hasColor = typeof color === "number"
	if ((hasColor || options?.sink === "debug") && typeof Debug !== "undefined" && typeof Debug.log === "function") {
		try {
			if (hasColor) {
				try {
					Debug.log(value, color)
					return
				} catch (_error) {
					// La forme à 2 arguments n'est pas confirmée par la doc TypeScript : repli sans couleur
					// plutôt que de perdre le message (ex. erreur d'arité de l'hôte).
				}
			}
			Debug.log(value)
			return
		} catch (_error) {
			// Debug.log inutilisable : dernier repli sur console.log ci-dessous.
		}
	}
	if (typeof console !== "undefined" && typeof console.log === "function") {
		console.log(value)
		return
	}
	if (typeof Debug !== "undefined" && typeof Debug.log === "function") {
		Debug.log(value)
	}
}

/** Nombre lisible par l'éleveur : milliers séparés par une espace (2 750 000). */
export function readableNumber(value: number): string {
	return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, " ")
}

/** Raison d'une coupure en clair, d'après sa cause technique (même cause pour toute origine) ; une cause inconnue reste telle quelle. */
const CUT_REASONS: readonly (readonly [RegExp, string])[] = [
	[/time guard/, "garde de temps atteinte"],
	[/global cap/, "plafond d'opérations du tour atteint"],
	[/book fraction/, "part d'opérations du livre épuisée"],
	[/remaining ops < node cost/, "plus assez d'opérations pour ouvrir le niveau suivant"],
	[/remaining ops < retreat exit cost/, "plus assez d'opérations pour lire la sortie d'une case de repli"],
	[/remaining ops < chief exit cost/, "plus assez d'opérations pour lire la sortie que le bulbe fermerait à son chef"],
	[/beam nodes bound/, "niveau développé en partie faute d'opérations"],
	[/operations ceiling|allowance/, "plafond d'opérations de cette recherche atteint"],
	[/work limit/, "borne de travail atteinte"],
	[/pairs (cap|bound)/, "trop de paires case × ennemi à évaluer"],
	[/candidate bound/, "trop de candidats"],
	[/cells bound/, "trop de cases"],
	[/enemies bound/, "trop d'ennemis"],
	[/book items bound/, "trop d'objets pour le livre"],
	[/truncated data/, "données de la carte incomplètes"],
	[/threat weapons bound/, "trop d'armes ennemies, les suivantes sont ignorées"],
	[/threat boosts bound/, "trop de puces de boost ennemies, les suivantes sont ignorées"],
	[/route/, "route de marche bornée"]
]
/** Causes de coupure par manque d'opérations : la note de la garde de temps (`setCutLimitNote`) s'y ajoute quand elle est la limite. */
const OPERATIONS_CAUSE = /time guard|global cap|book fraction|remaining ops|beam nodes bound|operations ceiling|allowance/
/**
 * Bornes de structure de la carte de danger (armes ou puces de boost ennemies étudiées) : rien n'est coupé faute d'opérations, des
 * options sont seulement ignorées. Leur ligne en clair commence par `BORNE` et non `COUPURE`, et le dit.
 */
const STRUCTURE_CAUSE = /threat (weapons|boosts) bound/

/**
 * Note de la limite d'opérations de l'exécution, fournie par la garde de temps (`ExecutionBudget.ts`, fiche 147) sans que ce module l'importe :
 * texte en clair si la garde est plus basse que le maximum du poireau, null sinon.
 */
let cutLimitNote: () => string | null = () => null
export function setCutLimitNote(note: () => string | null): void {
	cutLimitNote = note
}

/**
 * Une recherche coupée : DEUX lignes rouges (contexte ERROR, toujours écrites, au tour d'un poireau comme d'un bulbe). D'abord, en clair
 * (demande de l'éleveur, 3 décembre : « un message clair en rouge, quelle que soit la raison de la coupe ») : `COUPURE [origine] : <raison> — N
 * opérations utilisées sur M permises[, garde de temps …] ; <détail>` (borne de structure, `STRUCTURE_CAUSE` : `BORNE [origine] : …`). Puis la ligne technique, lue par le banc et l'analyse :
 * `SEARCH CUT [origine] cause=<cause> <détail>`. À appeler une seule fois, au point où la coupure est attrapée.
 */
export function logSearchCut(origin: string, cause: string, detail: string): void {
	log(() => {
		const reason = CUT_REASONS.find(([pattern]) => pattern.test(cause))?.[1] ?? cause
		const inGame = typeof System !== "undefined"
		const ops = inGame ? ` — ${readableNumber(System.operations)} opérations utilisées sur ${readableNumber(System.maxOperations)} permises` : ""
		const note = inGame && OPERATIONS_CAUSE.test(cause) ? cutLimitNote() : null
		if (STRUCTURE_CAUSE.test(cause)) {
			const bound = /\((\d+ > \d+)\)/.exec(cause)?.[1]
			const used = inGame ? ` (${readableNumber(System.operations)} opérations utilisées sur ${readableNumber(System.maxOperations)} permises)` : ""
			return `BORNE [${origin}] : ${reason}${bound === undefined ? "" : ` (${bound})`}, borne de structure et non manque d'opérations${used}` +
				`${detail ? ` ; ${detail}` : ""}`
		}
		return `COUPURE [${origin}] : ${reason}${ops}${note === null ? "" : `, ${note}`}${detail ? ` ; ${detail}` : ""}`
	}, LOG_CONTEXT.ERROR)
	log(`SEARCH CUT [${origin}] cause=${cause} ${detail}`, LOG_CONTEXT.ERROR)
}

/** Détail `ops=<utilisées>/<max>` d'une coupure (`?` hors du jeu). Un seul appel par coupure. */
export function cutOperations(): string {
	return `ops=${typeof System === "undefined" ? "?" : System.operations}/${typeof System === "undefined" ? "?" : System.maxOperations}`
}

/**
 * Fonction unique de sortie. Si `context` est actif, `text` (ou son évaluation, si c'est une fonction)
 * est émis sans modification ; sinon rien n'est affiché ni évalué. Une ligne ordinaire (ni `ERROR` ni `essential`) ne sort que si
 * le budget du journal lui laisse la place (`journalRoom`) ; sans la place d'une ligne vide, son texte n'est pas évalué. Ne lève jamais.
 */
export function log(text: LogText, context: LogContext, options?: LogOptions): void {
	try {
		const essential = context === LOG_CONTEXT.ERROR || options?.essential === true
		if (!currentConfig.isEnabled(context) || (!essential && (bulbTurn || !journalRoom(JOURNAL_LINE_COST)))) {
			return
		}
		const value = typeof text === "function" ? text() : text
		// Taille comptée par le moteur : `console.log` lui passe `String(valeur)` (prélude `JS_CONSOLE_SETUP`), plus 20 par ligne.
		const size = JOURNAL_LINE_COST + String(value).length
		if (!essential && !journalRoom(size)) {
			return
		}
		journal.written += size
		if (essential) journal.roundEssential += size
		let effective = options
		const rgb = defaultColorOf(context)
		if (rgb !== null && options?.color === undefined) {
			// Erreurs en rouge, messages d'équipe en vert foncé ; la couleur n'est calculée que pour un message réellement émis.
			const color = colorOf(rgb)
			if (color !== null) {
				effective = { ...options, color }
			}
		}
		emit(value, effective)
	} catch (_error) {
		// Un log de diagnostic ne doit jamais interrompre le tour.
	}
}
