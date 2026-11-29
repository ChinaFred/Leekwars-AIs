// @version:5.8
// file version: 2
import { isLogEnabled, log, LOG_CONTEXT } from "../Toolbox/Logger.js"

/**
 * Canal de messages entre alliés. Chaque poireau exécute sa propre IA : seul un message passe de l'un à l'autre (un bulbe, lui,
 * partage le module de son invocateur et lit ses ordres sans message, `TeamOrders.ts`).
 *
 * Fonctions documentées par l'aide Leek Wars (pages `sendAll`, `getMessages`) : `sendAll(type, params)` envoie à toute l'équipe
 * sauf moi ; `getMessages()` rend mes messages, chacun `[auteur, type, paramètres]` ; un message adressé à une entité est effacé
 * à la fin de son tour (le suiveur lit donc ceux reçus depuis son tour précédent). L'objet qui porte ces fonctions en TypeScript
 * n'est PAS documenté : elles sont cherchées par nom sur `globalThis`, `Fight` puis `Fight.me`, sans erreur si absentes (canal
 * absent : chacun applique la règle locale de `TeamOrders.ts`). Type du message : `MESSAGE_CUSTOM`, sinon `MESSAGE_ATTACK`
 * (constantes LeekScript, présence en TypeScript non vérifiée), sinon 0 ; nos messages se reconnaissent à leur étiquette, pas au type.
 * Journal (contexte `TEAM_MESSAGE`) : `logTeamMessages` affiche les messages reçus au tour d'un suiveur ou d'un bulbe,
 * `logBoardMessage` l'ordre ou le plan qu'un bulbe lit sur le tableau.
 */
type Callable = (...args: unknown[]) => unknown

export interface Received {
	readonly author: number
	/** Type du message (`message[1]`, ou `type` de l'objet), null s'il n'est pas un nombre. */
	readonly type: number | null
	readonly params: unknown
}

export interface Channel {
	/** Objet où les fonctions ont été trouvées (`global`, `Fight`, `me`), pour le journal. */
	readonly where: string
	sendAll(params: readonly unknown[]): void
	received(): Received[]
}

function holders(): Array<[string, unknown]> {
	const fight = typeof Fight === "undefined" ? undefined : Fight
	return [["global", globalThis], ["Fight", fight], ["me", fight?.me]]
}

function find(name: string): { call: Callable; where: string } | null {
	for (const [where, holder] of holders()) {
		if (holder === null || holder === undefined) continue
		const value = (holder as Record<string, unknown>)[name]
		if (typeof value === "function") return { call: (...args) => (value as Callable).apply(holder, args), where }
	}
	return null
}

function messageType(): number {
	const constants = globalThis as Record<string, unknown>
	for (const name of ["MESSAGE_CUSTOM", "MESSAGE_ATTACK"]) {
		if (typeof constants[name] === "number") return constants[name] as number
	}
	return 0
}

function idOf(value: unknown): number | null {
	if (typeof value === "number") return value
	const id = (value as { id?: unknown } | null | undefined)?.id
	return typeof id === "number" ? id : null
}

const typeOf = (value: unknown): number | null => typeof value === "number" ? value : null

/** Message documenté `[auteur, type, paramètres]`, ou objet `{ author, type, params }` si l'API TypeScript le rend ainsi. */
function parse(message: unknown): Received | null {
	if (Array.isArray(message)) {
		const author = idOf(message[0])
		return author === null ? null : { author, type: typeOf(message[1]), params: message[2] }
	}
	if (message !== null && typeof message === "object") {
		const record = message as { author?: unknown; type?: unknown; params?: unknown }
		const author = idOf(record.author)
		return author === null ? null : { author, type: typeOf(record.type), params: record.params }
	}
	return null
}

/** Canal disponible ce tour, ou null si `sendAll` ou `getMessages` est introuvable. */
export function teamChannel(): Channel | null {
	const send = find("sendAll")
	const read = find("getMessages")
	if (send === null || read === null) return null
	return {
		where: send.where,
		sendAll(params) { send.call(messageType(), [...params]) },
		received() {
			const raw = read.call()
			if (!Array.isArray(raw)) return []
			const out: Received[] = []
			for (const message of raw) {
				const parsed = parse(message)
				if (parsed !== null) out.push(parsed)
			}
			return out
		}
	}
}

/** Dernier tour journalisé par entité : le module d'une IA est partagé avec ses bulbes, chacun a donc sa propre entrée. */
const messagesLogged = new Map<number, number>()

/** Tests : chaque IA du jeu a son propre module, les tests les partagent. */
export function resetTeamMessages(): void {
	messagesLogged.clear()
}

/**
 * Tour d'un suiveur ou d'un bulbe : une ligne `[Team] message from #<auteur> type <type>: <paramètres JSON>` par message rendu
 * par `getMessages` (tous, pas seulement les nôtres), ou `[Team] messages: no message channel` sans canal ; rien si aucun
 * message. Une fois par entité et par tour. Contexte `TEAM_MESSAGE` coupé : ni lecture des messages, ni ligne.
 */
export function logTeamMessages(entityId: number): void {
	if (!isLogEnabled(LOG_CONTEXT.TEAM_MESSAGE) || messagesLogged.get(entityId) === Fight.turn) return
	messagesLogged.set(entityId, Fight.turn)
	const channel = teamChannel()
	if (channel === null) {
		log("[Team] messages: no message channel", LOG_CONTEXT.TEAM_MESSAGE)
		return
	}
	for (const message of channel.received()) {
		log(() => `[Team] message from #${message.author} type ${message.type ?? "?"}: ${JSON.stringify(message.params)}`,
			LOG_CONTEXT.TEAM_MESSAGE)
	}
}

/** Ordre ou plan lu sur le tableau du module (bulbe) : le contenu que le message aurait porté, `[Team] message from #<auteur> (board): …`. */
export function logBoardMessage(author: number, params: () => readonly unknown[]): void {
	log(() => `[Team] message from #${author} (board): ${JSON.stringify(params())}`, LOG_CONTEXT.TEAM_MESSAGE)
}
