// @version:5.8
// file version: 1
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"

/**
 * Ordres du chef par MESSAGE (API officielle : `sendAll(type, params)`, `sendTo(entity, type, params)`, `getMessages(entity)` ;
 * un message est `[auteur, type, paramètres]` ; il est effacé à la fin du tour de son destinataire ; 200 messages au plus entre
 * deux tours). Ordre actuel : `MESSAGE_ATTACK` (2), paramètre = id de l'ennemi à attaquer, envoyé par le chef à toute l'équipe en
 * fin de tour. Le destinataire ne le suit que s'il vient du chef élu et que l'ennemi est vivant ; sinon il se replie sur sa propre règle.
 *
 * Non vérifié en combat réel : la forme TypeScript de ces appels (méthodes de `Fight.me` ou globales du même nom) et la forme
 * d'un message (tableau ou objet). Les deux sont essayées ; un échec est journalisé (`[Team] orders: ...`), jamais une erreur.
 */
export const MESSAGE_ATTACK = 2

type Call = (...args: unknown[]) => unknown

function callable(owner: unknown, name: string): Call | null {
	const method = (owner as Record<string, unknown> | null | undefined)?.[name]
	if (typeof method === "function") return (method as Call).bind(owner)
	const global = (globalThis as Record<string, unknown>)[name]
	return typeof global === "function" ? (global as Call) : null
}

/** Envoie l'ordre d'attaque à toute l'équipe ; renvoie vrai si un envoi a eu lieu. */
export function sendAttackOrder(me: Me, targetId: number): boolean {
	const owned = (me as unknown as Record<string, unknown>)["sendAll"]
	const send = typeof owned === "function" ? (owned as Call).bind(me) : callable(undefined, "sendAll")
	if (send === null) {
		log("[Team] orders: sendAll is not available", LOG_CONTEXT.STRATEGY)
		return false
	}
	send(MESSAGE_ATTACK, targetId)
	log(() => `[Team] orders: attack #${targetId} sent`, LOG_CONTEXT.STRATEGY)
	return true
}

function idOf(author: unknown): number | null {
	if (typeof author === "number") return author
	const id = (author as { id?: unknown } | null | undefined)?.id
	return typeof id === "number" ? id : null
}

/** Dernier ordre d'attaque reçu de `leaderId` (id de l'ennemi), ou null. */
export function readAttackOrder(me: Me, leaderId: number): number | null {
	const owned = (me as unknown as Record<string, unknown>)["getMessages"]
	let messages: unknown
	if (typeof owned === "function") messages = (owned as Call).call(me)
	else {
		const read = callable(undefined, "getMessages")
		if (read === null) return null
		messages = read(me)
	}
	if (!Array.isArray(messages)) return null
	let order: number | null = null
	for (const message of messages as unknown[]) {
		const [author, type, params] = Array.isArray(message)
			? message as unknown[]
			: [(message as Record<string, unknown>)?.["author"], (message as Record<string, unknown>)?.["type"], (message as Record<string, unknown>)?.["params"]]
		if (idOf(author) !== leaderId || type !== MESSAGE_ATTACK) continue
		const value = Array.isArray(params) ? params[0] : params
		if (typeof value === "number") order = value
	}
	return order
}
