// @version:5.8
// file version: 5
import { isLogEnabled, log, LOG_CONTEXT } from "../Toolbox/Logger.js"

/**
 * Canal de messages entre alliés. Chaque poireau exécute sa propre IA : seul un message passe de l'un à l'autre (un bulbe, lui,
 * partage le module de son invocateur et lit ses ordres sans message, `TeamOrders.ts`).
 *
 * API officielle (`leekwars.d.ts` du client, github.com/leek-wars/leek-wars `public/leekwars.d.ts`, copie partielle dans
 * `types/leekwars.d.ts`) : `Network.sendAll(type, params)` envoie à toutes les entités alliées, `Network.getMessages()` rend mes
 * messages, des objets `Message` (`author` : l'entité, `type`, `params`). Doc LeekScript : `sendAll` coûte 40 opérations (`sendTo`,
 * vers un seul allié, 15) ; un message est effacé à la fin du tour de son destinataire (le suiveur lit donc ceux reçus depuis son
 * tour précédent) ; 200 messages alliés au plus entre deux tours. Type envoyé : `Message.Type.CUSTOM` (paramètres libres) ; nos
 * messages se reconnaissent à leur étiquette, pas au type. Sans `Network`, sans `Message` (hors du jeu) ou sans `Message.Type.CUSTOM`
 * numérique : pas de canal, chacun applique la règle locale de `TeamOrders.ts`. Pas de type de repli : `ATTACK` est une demande
 * d'attaque, que l'IA d'un allié d'un autre éleveur pourrait suivre.
 * Journal (contexte `TEAM_MESSAGE`) : `logTeamMessages` affiche les messages reçus au tour d'un poireau suiveur (un bulbe ne lit plus
 * ses messages depuis la fiche 304), `logBoardMessage` l'ordre qu'un bulbe lit sur le tableau (ou un plan, lu par `TeamPlans.ts`).
 */
export interface Received {
	readonly author: number
	/** `type` du `Message`, null s'il n'est pas un nombre. */
	readonly type: number | null
	readonly params: unknown
}

export interface Channel {
	/** API qui porte le canal (`Network`), pour le journal. */
	readonly where: string
	sendAll(params: readonly unknown[]): void
	received(): Received[]
}

/** `Message` officiel : `author` est l'entité auteur (son `id`) ; null si l'auteur n'a pas d'`id` numérique. */
function parse(message: Message | null | undefined): Received | null {
	if (typeof message?.author?.id !== "number") return null
	return { author: message.author.id, type: typeof message.type === "number" ? message.type : null, params: message.params }
}

/** Canal disponible ce tour, ou null hors du jeu (`Network` ou `Message` absent) ou sans `Message.Type.CUSTOM` numérique. */
export function teamChannel(): Channel | null {
	if (typeof Network === "undefined" || typeof Message === "undefined") return null
	const type: unknown = Message.Type?.CUSTOM
	if (typeof type !== "number") return null
	return {
		where: "Network",
		sendAll(params) { Network.sendAll(type, [...params]) },
		received() {
			const raw: unknown = Network.getMessages()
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
 * Tour d'un poireau suiveur : une ligne `[Team] message from #<auteur> type <type>: <paramètres JSON>` par message rendu
 * par `Network.getMessages` (tous, pas seulement les nôtres), ou `[Team] messages: no message channel` sans canal ; rien si aucun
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
