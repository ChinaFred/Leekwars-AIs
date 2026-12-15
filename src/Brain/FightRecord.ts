// @version:5.8
// file version: 2
import type { LeekProfile } from "../Classes/LeekProfile.js"
import { profileText } from "../Classes/ProfileText.js"
import { reportError } from "../Toolbox/Debug.js"
import { log, LOG_CONTEXT, setBulbTurnLogging } from "../Toolbox/Logger.js"
import { fightResult, recordFightResult, type FightResult } from "./FoeMemory.js"

/**
 * Mémoire de nos propres résultats et bilan de fin de combat (demande de l'éleveur, 15 décembre 2026).
 * - Registre `RESULTS_REGISTER`, par poireau : une entrée `genre:profil:v.d.n` par genre de combat (`fightKind` : type et contexte du
 *   jeu) et par profil joué (`profileKey` : empreinte courte des poids), victoires.défaites.nuls. Un profil modifié ouvre une nouvelle
 *   entrée : on compare ainsi deux réglages sur le même genre de combat.
 * - Tour 1 (`noteFightProfile`, `BookTurn.ts`) : retient le profil joué et écrit ce que la mémoire en sait (`[Results] …`).
 * - Hook d'après-combat (`closeFight`, `Hook/hooks.ts`) : compte le résultat (ici et dans `FoeMemory.ts`), puis écrit le bilan
 *   `[Bilan] …` : résultat, genre, tours, vie, profil, adversaires connus.
 * Observation seulement : aucune décision de jeu ne lit ce registre. Ne lève jamais.
 */

/** Registre de nos résultats : entrées `genre:profil:v.d.n` séparées par des virgules, de la plus anciennement jouée à la plus récente. */
export const RESULTS_REGISTER = "results"
/** Longueur maximale écrite (le jeu accepte 5 000) : au-delà, les entrées les plus anciennes sortent. */
export const RESULTS_REGISTER_MAX = 2000
/** Plafond de chaque compteur. */
export const RESULT_COUNT_MAX = 9999

const FILE = "src/Brain/FightRecord.ts"

const TYPE_NAMES: Readonly<Record<number, string>> = { 0: "solo", 1: "eleveur", 2: "equipe", 3: "melee", 5: "guerre", 6: "coffres", 7: "colosse" }
const CONTEXT_NAMES: Readonly<Record<number, string>> = { 0: "test", 1: "defi", 2: "potager", 3: "tournoi", 4: "tournoi-ia", 5: "melee" }

/** Genre du combat : `solo-potager`, `equipe-tournoi`… (type puis contexte du jeu ; valeur inconnue : son nombre, absente : `?`). */
export function fightKind(type: unknown, context: unknown): string {
	const name = (names: Readonly<Record<number, string>>, value: unknown): string => (typeof value === "number" ? (names[value] ?? String(value)) : "?")
	return `${name(TYPE_NAMES, type)}-${name(CONTEXT_NAMES, context)}`
}

/** Empreinte courte et stable d'un profil : 5 caractères tirés de ses poids en niveaux nommés (`profileText`). */
export function profileKey(profile: LeekProfile): string {
	const text = profileText(profile)
	let hash = 5381
	for (let index = 0; index < text.length; index++) hash = (hash * 33 + text.charCodeAt(index)) % 60466176
	return hash.toString(36).padStart(5, "0")
}

const RESULT_INDEX: Record<FightResult, number> = { V: 0, D: 1, N: 2 }

/** Morceau `genre:profil:…` du registre, null s'il n'y est pas. */
function tokenOf(text: string, kind: string, key: string): string | null {
	const start = `,${text}`.indexOf(`,${kind}:${key}:`)
	if (start < 0) return null
	const end = text.indexOf(",", start)
	return end < 0 ? text.slice(start) : text.slice(start, end)
}

/** Victoires, défaites, nuls d'un genre de combat avec un profil ; [0, 0, 0] sans entrée lisible. */
export function tallyOf(value: unknown, kind: string, key: string): [number, number, number] {
	const token = typeof value === "string" ? tokenOf(value, kind, key) : null
	const match = token === null ? null : /:(\d+)\.(\d+)\.(\d+)$/.exec(token)
	return match === null ? [0, 0, 0] : [Number(match[1]), Number(match[2]), Number(match[3])]
}

/** Registre après un combat : le compteur du résultat monte dans l'entrée (créée au besoin), qui passe en queue ; plafond de longueur tenu. */
export function recordOwnResult(value: unknown, kind: string, key: string, result: FightResult): string {
	let text = typeof value === "string" ? value : ""
	const tally = tallyOf(text, kind, key)
	tally[RESULT_INDEX[result]] = Math.min(RESULT_COUNT_MAX, (tally[RESULT_INDEX[result]] as number) + 1)
	const token = tokenOf(text, kind, key)
	if (token !== null) {
		const start = `,${text}`.indexOf(`,${token}`)
		text = (text.slice(0, start) + text.slice(start + token.length)).replace(",,", ",").replace(/^,|,$/g, "")
	}
	const next = `${kind}:${key}:${tally.join(".")}`
	text = text === "" ? next : `${text},${next}`
	while (text.length > RESULTS_REGISTER_MAX) {
		const comma = text.indexOf(",")
		if (comma < 0) break
		text = text.slice(comma + 1)
	}
	return text
}

/** Profil joué à ce combat, retenu au tour 1 pour le hook d'après-combat ; null si aucun tour n'a été joué. */
let played: { key: string; text: string } | null = null

function kindNow(): string {
	return fightKind(Fight.type, Fight.context)
}

/** Tour 1 (`BookTurn.ts`) : retient le profil joué et écrit ce que la mémoire sait de ce genre de combat avec lui. Ne lève jamais. */
export function noteFightProfile(profile: LeekProfile): void {
	try {
		played = { key: profileKey(profile), text: profileText(profile) }
		if (typeof Registers === "undefined") return
		const kind = kindNow()
		log(`[Results] ${kind} profil ${played.key} : ${tallyOf(Registers.get(RESULTS_REGISTER), kind, played.key).join(".")} (v.d.n avant ce combat)`, LOG_CONTEXT.SYSTEM, { essential: true })
	} catch (error) {
		reportError(FILE, "noteFightProfile", error)
	}
}

/** Registres de l'essai des hooks du 14 décembre 2026, sans usage : effacés au premier combat qui les trouve (demande de l'éleveur). */
export const TRIAL_REGISTERS: readonly string[] = ["Before", "After"]

/** Efface les registres d'essai encore présents. Ne lève jamais. */
function dropTrialRegisters(): void {
	try {
		if (typeof Registers === "undefined") return
		for (const key of TRIAL_REGISTERS) if (Registers.get(key) !== null) Registers.delete(key)
	} catch (error) {
		reportError(FILE, "dropTrialRegisters", error)
	}
}

const RESULT_WORDS: Record<FightResult, string> = { V: "victoire", D: "defaite", N: "nul" }

/**
 * Corps du hook d'après-combat : compte le résultat dans les deux mémoires, puis écrit le bilan. Résultat indéterminable (chasse au
 * coffre réussie, valeur illisible) : rien n'est compté, le bilan le dit. Ne lève jamais.
 */
export function closeFight(): void {
	try {
		if (typeof Fight === "undefined") return
		// Journal entier : le dernier tour joué a pu être celui d'un de mes bulbes, qui laisse son journal réduit ouvert (`BookTurn.ts`).
		setBulbTurnLogging(false)
		dropTrialRegisters()
		const me = Fight.me
		const result = fightResult(Fight.winner, me.side)
		const kind = kindNow()
		const key = played?.key ?? "?"
		let tally = ""
		if (result !== null && played !== null && typeof Registers !== "undefined") {
			const next = recordOwnResult(Registers.get(RESULTS_REGISTER), kind, key, result)
			const written = Registers.set(RESULTS_REGISTER, next) !== false
			tally = ` (${tallyOf(next, kind, key).join(".")}${written ? "" : ", write refused"})`
		}
		const foes = recordFightResult(result)
		const outcome = result === null ? "resultat indetermine" : RESULT_WORDS[result]
		const vs = foes.length === 0 ? "" : ` | vs ${foes.join(", ")}`
		log(`[Bilan] ${outcome} | ${kind} | tour ${Fight.turn} | vie ${me.life}/${me.maxLife} | profil ${key}${tally}${vs}`, LOG_CONTEXT.SYSTEM, { essential: true })
	} catch (error) {
		reportError(FILE, "closeFight", error)
	}
}
