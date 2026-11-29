// @version:5.8
// file version: 1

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
 */
type Callable = (...args: unknown[]) => unknown

export interface Received {
	readonly author: number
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
