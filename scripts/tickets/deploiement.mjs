// Déploiement des tickets automatiques appliqués (`traiter.mjs`). Sans HQ_TICKET_DEPLOY_TOKEN : le workflow « Déploiement Leek Wars » est lancé,
// avec l'entrée `tickets`. Avec ce jeton (HQ est le déployeur) : le commit testé doit être la tête de la branche par défaut, il reçoit le statut
// de commit `tickets/tests` (HQ exige des contrôles verts ; un push par GITHUB_TOKEN n'en lance aucun), puis HQ décide : POST
// <base>/api/ticket-deploy {commit, tickets (50 au plus)}, Authorization: Bearer. Réponses : 200 {mode: "workflow"} → workflow ; 200 {mode: "hq",
// deploymentId, numero} → HQ déploie ; 422 {enCours: true} (contrôles du commit pas finis) → nouvel essai toutes les 30 s, 10 min au plus ; 409
// (déploiement déjà en cours, verrou de 20 min au plus) → nouvel essai, 25 min au plus ; réseau, 502/503/504 et 429 sans le JSON {error} du
// plafond (infrastructure saturée) → quelques nouveaux essais espacés ; tout le reste (autre 422, 400, 401, 429 du plafond, 500) → erreur,
// SANS repli sur le workflow (deux numérotations sinon) : les tickets restent sur la branche par défaut et le déploiement se fait depuis HQ.
// Le jeton n'est jamais journalisé.
export const HQ_BASE_URL = "https://leekwars-ais-prod.web.app"
export const RETRY_DELAY_MS = 30_000
export const PENDING_LIMIT_MS = 10 * 60_000
export const BUSY_LIMIT_MS = 25 * 60_000
export const TRANSIENT_DELAYS_MS = [5_000, 15_000, 45_000]
export const MAX_TICKETS = 50
export const STATUS_CONTEXT = "tickets/tests"

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Erreur de la demande de déploiement à HQ ; son message ne contient jamais le jeton. */
export class TicketDeployError extends Error {}

const excerpt = (text) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 300)

/** Contrôles du commit encore en cours : champ `enCours`, sinon (ancien serveur) le texte de l'erreur. */
const checksPending = (status, body) => status === 422 && (body?.enCours === true || (typeof body?.enCours !== "boolean" && /en cours/i.test(String(body?.error ?? ""))))

/** Panne passagère : 502/503/504, ou 429 qui n'est pas le plafond journalier du serveur (corps JSON `{error}`). */
const transientStatus = (status, body) => [502, 503, 504].includes(status) || (status === 429 && typeof body?.error !== "string")

/** Numéros envoyés à HQ : entiers distincts, 50 au plus (les suivants sont journalisés, pas envoyés). */
export function ticketsForHq(tickets, log = console.log) {
	const distinct = [...new Set(tickets)].filter((number) => Number.isInteger(number) && number > 0)
	if (distinct.length > MAX_TICKETS) {
		log(`::warning::${distinct.length} tickets appliqués : seuls les ${MAX_TICKETS} premiers sont envoyés à HQ ; non envoyés : ${distinct.slice(MAX_TICKETS).join(", ")}.`)
	}
	return distinct.slice(0, MAX_TICKETS)
}

/**
 * Demande à HQ qui déploie ce commit. Rend `{mode: "workflow"}` ou `{mode: "hq", deploymentId, numero}` ; lève `TicketDeployError` sinon.
 * @param {{ token: string, commit: string, tickets: number[], baseUrl?: string, fetch?: typeof fetch, wait?: (ms: number) => Promise<void>,
 *   log?: (line: string) => void, delayMs?: number, pendingLimitMs?: number, busyLimitMs?: number, transientDelays?: number[] }} options
 */
export async function requestTicketDeploy({
	token, commit, tickets, baseUrl = HQ_BASE_URL, fetch = globalThis.fetch, wait = pause, log = console.log,
	delayMs = RETRY_DELAY_MS, pendingLimitMs = PENDING_LIMIT_MS, busyLimitMs = BUSY_LIMIT_MS, transientDelays = TRANSIENT_DELAYS_MS,
}) {
	if (!/^[0-9a-f]{40}$/.test(commit ?? "")) throw new TicketDeployError(`commit invalide pour le déploiement HQ : ${commit}`)
	const sent = ticketsForHq(tickets, log)
	if (sent.length === 0) throw new TicketDeployError("aucun numéro de ticket valide à envoyer à HQ")
	const url = `${String(baseUrl).replace(/\/+$/, "")}/api/ticket-deploy`
	const advice = "les tickets restent appliqués sur la branche par défaut ; déploie cette version depuis l'écran Déploiement de HQ"
	// Une requête dont la réponse s'est perdue a pu mettre le déploiement en file : HQ répond alors 409 puis refuse, sans qu'on puisse le distinguer.
	const lostNote = " ; une requête précédente dont la réponse s'est perdue a peut-être déjà mis ce déploiement en file : vérifie l'écran Déploiement de HQ avant de redéployer"
	let waited = 0
	let transientTries = 0
	let lost = false
	for (;;) {
		let response = null
		let text = ""
		let failure = null
		try {
			response = await fetch(url, {
				method: "POST",
				headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
				body: JSON.stringify({ commit, tickets: sent }),
			})
			text = await response.text()
		} catch (error) {
			failure = excerpt(error?.message) || "erreur réseau"
		}
		let body = null
		try {
			body = JSON.parse(text)
		} catch {
			body = null
		}
		const status = response?.status ?? null
		if (status === 200 && body?.mode === "workflow") return { mode: "workflow" }
		if (status === 200 && body?.mode === "hq") return { mode: "hq", deploymentId: body.deploymentId ?? null, numero: body.numero ?? null }
		const detail = failure ?? `${status} ${excerpt(body?.error ?? text) || "sans détail"}`
		if (failure !== null || transientStatus(status, body)) {
			if (transientTries < transientDelays.length) {
				const delay = transientDelays[transientTries++]
				lost = true
				log(`HQ : panne passagère (${detail}) ; nouvel essai dans ${Math.round(delay / 1000)} s.`)
				await wait(delay)
				continue
			}
			throw new TicketDeployError(`HQ injoignable ou saturé (${detail}, après ${transientTries + 1} essais)${lost && transientTries > 0 ? lostNote : ""} : ${advice}.`)
		}
		const pending = checksPending(status, body)
		const busy = status === 409
		const limit = busy ? busyLimitMs : pendingLimitMs
		if ((pending || busy) && waited + delayMs <= limit) {
			log(`HQ : ${detail} ; nouvel essai dans ${Math.round(delayMs / 1000)} s.`)
			await wait(delayMs)
			waited += delayMs
			continue
		}
		const why = pending || busy ? `toujours ${status} après ${Math.round(waited / 60_000)} min d'attente` : `réponse ${status}`
		const note = lost && (busy || status === 422) ? lostNote : ""
		throw new TicketDeployError(`déploiement HQ refusé (${why} : ${excerpt(body?.error ?? text) || "sans détail"})${note} : ${advice}.`)
	}
}

/**
 * Déploie les tickets appliqués : par HQ si `token` est défini et que HQ le prend, sinon par le workflow (`dispatch(tickets)`).
 * Avec `token` : `head()` (sha de tête de la branche par défaut, relu sur le dépôt distant) doit valoir `commit` (le commit poussé et testé),
 * puis `attest(commit)` pose le statut `tickets/tests` ; si l'un échoue, HQ n'est pas appelé.
 * Rend « workflow » ou « hq » ; lève `TicketDeployError` si HQ refuse ou ne répond pas (aucun repli sur le workflow).
 */
export async function deployTickets({ token, commit, tickets, dispatch, head, attest, log = console.log, ...options }) {
	if (!String(token ?? "").trim()) {
		await dispatch(tickets)
		log(`${tickets.length} ticket(s) appliqué(s) : déploiement lancé (workflow « Déploiement Leek Wars »).`)
		return "workflow"
	}
	const advice = "HQ n'est pas appelé ; les tickets restent appliqués sur la branche par défaut : déploie depuis HQ"
	let current
	try {
		current = String(await head()).trim()
	} catch (error) {
		throw new TicketDeployError(`tête de la branche par défaut illisible (${excerpt(error?.message)}) : ${advice}.`)
	}
	if (current !== commit) {
		throw new TicketDeployError(`la branche par défaut a avancé (${current.slice(0, 12) || "?"}) après le commit testé et poussé (${String(commit).slice(0, 12)}) : statut non posé, ${advice}.`)
	}
	try {
		await attest(commit)
	} catch (error) {
		throw new TicketDeployError(`statut de commit « ${STATUS_CONTEXT} » non posé sur ${String(commit).slice(0, 12)} (${excerpt(error?.message)}) : ${advice}.`)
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
