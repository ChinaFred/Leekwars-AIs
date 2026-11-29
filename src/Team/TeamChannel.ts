// @version:5.8
// file version: 2

/**
 * Canal de messages entre alliés. Chaque poireau exécute sa propre IA : seul un message passe de l'un à l'autre (un bulbe, lui,
 * partage le module de son invocateur et lit ses ordres sans message, `TeamOrders.ts`).
 *
 * Doc officielle TypeScript (`leekwars.d.ts` du client) : objet `Network`, « communication entre les poireaux de votre équipe » :
 * `Network.sendTo(entity, type, params)`, `sendAll(type, params)`, `getMessages(entity?)` ; un message est un `Message` (`author` :
 * l'entité alliée qui l'a envoyé, `type`, `params`, `raw` = `[auteur, type, params]`). Aide LeekScript : un message adressé à une
 * entité est effacé à la fin de son tour (le suiveur lit ceux reçus depuis son tour précédent). Avant : `Network` n'était pas
 * cherché, canal absent à chaque tour (`no message channel`, combat 55084891). Les fonctions restent cherchées par nom (`Network`,
 * puis `globalThis`, `Fight`, `Fight.me`), sans erreur si absentes : chacun applique alors la règle locale. Type du message :
 * `Message.CUSTOM` (ou `Message.Type.CUSTOM`), sinon `MESSAGE_CUSTOM`, `MESSAGE_ATTACK`, sinon 0 ; nos messages se reconnaissent
 * à leur étiquette, pas au type.
 */
type Callable = (...args: unknown[]) => unknown

export interface Received {
	readonly author: number
	readonly params: unknown
}

export interface Channel {
	/** Objet où les fonctions ont été trouvées (`Network`, `global`, `Fight`, `me`), pour le journal. */
	readonly where: string
	sendAll(params: readonly unknown[]): void
	received(): Received[]
}

function holders(): Array<[string, unknown]> {
	const fight = typeof Fight === "undefined" ? undefined : Fight
	// Constante globale du moteur (`declare const Network`) : pas forcément une propriété de `globalThis`, lue par son nom.
	const network = typeof Network === "undefined" ? undefined : Network
	return [["Network", network], ["global", globalThis], ["Fight", fight], ["me", fight?.me]]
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
	const message = typeof Message === "undefined" ? undefined : Message as { CUSTOM?: unknown; Type?: { CUSTOM?: unknown } } | undefined
	for (const value of [message?.CUSTOM, message?.Type?.CUSTOM, constants.MESSAGE_CUSTOM, constants.MESSAGE_ATTACK]) {
		if (typeof value === "number") return value
	}
	return 0
}

function idOf(value: unknown): number | null {
	if (typeof value === "number") return value
	const id = (value as { id?: unknown } | null | undefined)?.id
	return typeof id === "number" ? id : null
}

/** Message documenté `[auteur, type, paramètres]`, ou objet `{ author, params }` si l'API TypeScript le rend ainsi. */
function parse(message: unknown): Received | null {
	if (Array.isArray(message)) {
		const author = idOf(message[0])
		return author === null ? null : { author, params: message[2] }
	}
	if (message !== null && typeof message === "object") {
		const record = message as { author?: unknown; params?: unknown }
		const author = idOf(record.author)
		return author === null ? null : { author, params: record.params }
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
