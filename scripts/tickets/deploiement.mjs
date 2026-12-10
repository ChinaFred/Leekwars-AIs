// Déploiement des tickets automatiques appliqués (`traiter.mjs`). Sans HQ_TICKET_DEPLOY_TOKEN : le workflow « Déploiement Leek Wars » est lancé,
// avec l'entrée `tickets`. Avec ce jeton (HQ est le déployeur), HQ décide : POST <base>/api/ticket-deploy {commit, tickets}, Authorization:
// Bearer. Réponses : 200 {mode: "workflow"} → workflow ; 200 {mode: "hq", deploymentId, numero} → HQ déploie, rien n'est lancé ; 422 « en
// cours » (contrôles du commit pas finis) ou 409 (déploiement déjà en cours) → nouvel essai toutes les 30 s, 10 min au plus ; tout le reste
// (autre 422, 401, 5xx, réseau) → erreur, SANS repli sur le workflow (deux numérotations sinon) : les tickets restent sur la branche par
// défaut et le déploiement se fait depuis HQ. Le jeton n'est jamais journalisé.
export const HQ_BASE_URL = "https://leekwars-ais-prod.web.app"
export const RETRY_DELAY_MS = 30_000
export const RETRY_LIMIT_MS = 10 * 60_000

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Erreur de la demande de déploiement à HQ ; son message ne contient jamais le jeton. */
export class TicketDeployError extends Error {}

const excerpt = (text) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 300)

/**
 * Demande à HQ qui déploie ce commit. Rend `{mode: "workflow"}` ou `{mode: "hq", deploymentId, numero}` ; lève `TicketDeployError` sinon.
 * @param {{ token: string, commit: string, tickets: number[], baseUrl?: string, fetch?: typeof fetch, wait?: (ms: number) => Promise<void>,
 *   log?: (line: string) => void, delayMs?: number, limitMs?: number }} options
 */
export async function requestTicketDeploy({
	token, commit, tickets, baseUrl = HQ_BASE_URL, fetch = globalThis.fetch, wait = pause, log = console.log,
	delayMs = RETRY_DELAY_MS, limitMs = RETRY_LIMIT_MS,
}) {
	if (!/^[0-9a-f]{40}$/.test(commit ?? "")) throw new TicketDeployError(`commit invalide pour le déploiement HQ : ${commit}`)
	const url = `${String(baseUrl).replace(/\/+$/, "")}/api/ticket-deploy`
	const advice = "les tickets restent appliqués sur la branche par défaut ; déploie cette version depuis l'écran Déploiement de HQ"
	let waited = 0
	for (;;) {
		let response
		let text
		try {
			response = await fetch(url, {
				method: "POST",
				headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
				body: JSON.stringify({ commit, tickets }),
			})
			text = await response.text()
		} catch (error) {
			throw new TicketDeployError(`HQ injoignable (${excerpt(error?.message)}) : ${advice}.`)
		}
		let body = null
		try {
			body = JSON.parse(text)
		} catch {
			body = null
		}
		if (response.status === 200 && body?.mode === "workflow") return { mode: "workflow" }
		if (response.status === 200 && body?.mode === "hq") return { mode: "hq", deploymentId: body.deploymentId ?? null, numero: body.numero ?? null }
		const pending = (response.status === 422 && /en cours/i.test(String(body?.error ?? ""))) || response.status === 409
		if (pending && waited + delayMs <= limitMs) {
			log(`HQ : ${response.status} ${excerpt(body?.error ?? text)} ; nouvel essai dans ${Math.round(delayMs / 1000)} s.`)
			await wait(delayMs)
			waited += delayMs
			continue
		}
		const why = pending ? `toujours ${response.status} après ${Math.round(waited / 60_000)} min d'attente` : `réponse ${response.status}`
		throw new TicketDeployError(`déploiement HQ refusé (${why} : ${excerpt(body?.error ?? text) || "sans détail"}) : ${advice}.`)
	}
}

/**
 * Déploie les tickets appliqués : par HQ si `token` est défini et que HQ le prend, sinon par le workflow (`dispatch(tickets)`).
 * Rend « workflow » ou « hq » ; lève `TicketDeployError` si HQ refuse ou ne répond pas (aucun repli sur le workflow).
 */
export async function deployTickets({ token, commit, tickets, dispatch, log = console.log, ...options }) {
	if (!String(token ?? "").trim()) {
		await dispatch(tickets)
		log(`${tickets.length} ticket(s) appliqué(s) : déploiement lancé (workflow « Déploiement Leek Wars »).`)
		return "workflow"
	}
	const answer = await requestTicketDeploy({ token: String(token).trim(), commit, tickets, log, ...options })
	if (answer.mode === "hq") {
		log(`${tickets.length} ticket(s) appliqué(s) : déploiement HQ ${answer.deploymentId} mis en file, version ${answer.numero}.`)
		return "hq"
	}
	await dispatch(tickets)
	log(`${tickets.length} ticket(s) appliqué(s) : HQ laisse le déploiement au workflow « Déploiement Leek Wars », lancé.`)
	return "workflow"
}
