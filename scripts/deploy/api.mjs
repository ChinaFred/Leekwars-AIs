// Client de l'API Leek Wars pour le déploiement, portage de l'ancien `LWApi.py` de Garden (mêmes points d'accès, mêmes reprises) :
// - requêtes espacées d'au moins 0,21 s ; `rate_limit` : attente de `retry_after` puis jusqu'à 3 reprises ;
// - GET seulement : jusqu'à 2 reprises après une erreur réseau ou un 5xx (0,5 s puis 1 s) ;
// - 401 d'une requête authentifiée : nouvelle connexion (login ou clé) puis rejeu, une fois ; connexion refusée : plus de reconnexion
//   jusqu'à la prochaine connexion réussie ; échec temporaire (réseau, 5xx, 429) : pause de 30 s ; point d'accès encore en 401
//   après une reconnexion réussie : il n'en déclenche plus jusqu'à sa prochaine réussite.
// - `readOnly` (essai `--dry-run`) : toute requête autre qu'un GET est refusée AVANT l'envoi, sauf la connexion et `ai/read`
//   (qui ne modifient rien, mais que Leek Wars n'accepte qu'en POST).
// Jamais de mot de passe, de jeton ni de cookie dans les messages.

export const ROOT = "https://leekwars.com/api/"
export const ENDPOINTS = {
	login: "farmer/login-token",
	getSelf: "farmer/get-from-token",
	createAi: "ai/create",
	getAiTree: "ai/get-farmer-tree",
	readAi: "ai/read",
	writeAi: "ai/write",
	newFolder: "ai-folder/create",
	deleteAi: "ai/delete",
	deleteFolder: "ai-folder/delete",
	setLeekAi: "leek/set-ai",
	getTeam: "team/get/",
	setTurretAi: "team/set-turret-ai",
	getAiWeek: "ai-tournament/get-week/0/0",
	registerAiWeek: "ai-tournament/register-week",
	setAiWeekAi: "ai-tournament/set-ai",
}
/** POST acceptés en lecture seule : ils ne modifient ni les IA ni le compte. */
export const READ_ONLY_POSTS = new Set([ENDPOINTS.login, ENDPOINTS.readAi])

export const RATE_LIMIT_RETRIES = 3
export const TRANSIENT_RETRIES = 2
export const TRANSIENT_BACKOFF_MS = 500
export const REAUTH_COOLDOWN_MS = 30_000
export const MIN_REQUEST_INTERVAL_MS = 210

export class ReadOnlyViolation extends Error {}

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value)
const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Réponse simplifiée : statut, `ok` (statut < 400, comme requests), corps JSON (`null` s'il n'en est pas) et texte. */
async function wrap(response) {
	const text = await response.text()
	let body = null
	try {
		body = JSON.parse(text)
	} catch {
		body = null
	}
	return { status: response.status, ok: response.status < 400, body, text }
}

export class LeekWarsApi {
	/**
	 * @param {object} [options]
	 * @param {typeof fetch} [options.fetch] transport (injecté par les tests)
	 * @param {() => number} [options.clock] horloge monotone en ms
	 * @param {(ms: number) => Promise<void>} [options.sleep]
	 * @param {boolean} [options.readOnly] essai : refuse toute écriture
	 * @param {(line: string) => void} [options.log]
	 * @param {string} [options.root]
	 */
	constructor({ fetch: transport = globalThis.fetch, clock = () => performance.now(), sleep = realSleep, readOnly = false, log = console.log, root = ROOT } = {}) {
		this.transport = transport
		this.clock = clock
		this.sleep = sleep
		this.readOnly = readOnly
		this.log = log
		this.root = root
		this.token = ""
		this.reconnect = null
		this.lastRequestAt = null
		this.reauthFailed = false
		this.reauthRetryAt = null
		this.rejectedEndpoints = new Set()
		this.loginTransient = false
		this.authMode = "none"
		this.lastReauth = "not_attempted"
	}

	// --- Connexion ---

	async connect(login, password) {
		this.clearAuthentication()
		this.loginTransient = false
		const response = await this.request("POST", ENDPOINTS.login, { login, password }, { reauthenticate: false })
		if (!response.ok) {
			this.loginTransient = isTransient(response)
			return false
		}
		if (!isObject(response.body)) {
			this.loginTransient = true // réponse illisible : ne dit rien des identifiants
			return false
		}
		const token = response.body.token
		if (typeof token !== "string" || !token) return false
		this.setAuthentication(token)
		this.connectionSucceeded(() => this.connect(login, password), "login")
		return true
	}

	async connectWithApiKey(apiKey) {
		const key = String(apiKey ?? "").trim()
		if (!key) return false
		this.clearAuthentication()
		this.loginTransient = false
		this.setAuthentication(key)
		const response = await this.request("GET", ENDPOINTS.getSelf, undefined, { reauthenticate: false })
		const payload = response.ok ? response.body : {}
		if (!isObject(payload) || !("farmer" in payload)) {
			this.loginTransient = !response.ok ? isTransient(response) : !isObject(payload)
			this.clearAuthentication()
			return false
		}
		this.connectionSucceeded(() => this.connectWithApiKey(key), "api_key")
		return true
	}

	/**
	 * ESSAIS SEULEMENT, en lecture seule : aucune authentification envoyée, le proxy de la session (Claude Code) injecte celle
	 * du compte. Pas de reconnexion possible.
	 */
	async connectWithProxySession() {
		if (!this.readOnly) throw new ReadOnlyViolation("la session du proxy est réservée aux essais en lecture seule (--dry-run)")
		this.clearAuthentication()
		const response = await this.request("GET", ENDPOINTS.getSelf, undefined, { reauthenticate: false })
		if (!response.ok || !isObject(response.body) || !("farmer" in response.body)) return false
		this.connectionSucceeded(null, "proxy")
		return true
	}

	connectionSucceeded(reconnect, mode) {
		this.reconnect = reconnect
		this.authMode = mode
		this.reauthFailed = false
		this.reauthRetryAt = null
		this.rejectedEndpoints.clear()
	}

	setAuthentication(token) {
		this.token = token
	}

	clearAuthentication() {
		this.token = ""
		this.reconnect = null
	}

	async reauthenticate() {
		const previousToken = this.token
		const previousReconnect = this.reconnect
		let renewed
		try {
			renewed = await this.reconnect()
		} catch {
			renewed = false
			this.loginTransient = true
		}
		if (renewed) {
			this.lastReauth = "succeeded"
			return true
		}
		this.clearAuthentication()
		this.setAuthentication(previousToken)
		this.reconnect = previousReconnect
		if (this.loginTransient) {
			this.lastReauth = "transient"
			this.reauthRetryAt = this.clock() + REAUTH_COOLDOWN_MS
			this.log(`API re-authentication failed (temporary error); retrying later, not before ${REAUTH_COOLDOWN_MS / 1000} s.`)
		} else {
			this.lastReauth = "refused"
			this.reauthFailed = true
			this.log("API re-authentication failed; not retrying.")
		}
		return false
	}

	reloginRefused() {
		return this.reauthFailed
	}

	/** Mode de connexion (login, api_key, proxy ou none ; jamais l'identifiant) et sort du dernier 401. */
	authDiagnostics() {
		const mode = this.token || this.authMode === "proxy" ? this.authMode : "none"
		return { mode, reauthentication: this.lastReauth }
	}

	// --- Transport ---

	async waitForRequestSlot() {
		if (this.lastRequestAt !== null) {
			const wait = MIN_REQUEST_INTERVAL_MS - (this.clock() - this.lastRequestAt)
			if (wait > 0) await this.sleep(wait)
		}
		this.lastRequestAt = this.clock()
	}

	async send(method, endpoint, body) {
		if (this.readOnly && method !== "GET" && !READ_ONLY_POSTS.has(endpoint)) {
			throw new ReadOnlyViolation(`essai en lecture seule : requête ${method} ${endpoint} refusée avant envoi`)
		}
		const idempotent = method === "GET"
		let retries = 0
		let transientRetries = 0
		for (;;) {
			await this.waitForRequestSlot()
			let response = null
			let failure = null
			try {
				const headers = { Accept: "application/json" }
				if (this.token) headers.Authorization = `Bearer ${this.token}`
				const init = { method, headers }
				if (body !== undefined) {
					headers["Content-Type"] = "application/json"
					init.body = JSON.stringify(body)
				}
				response = await wrap(await this.transport(this.root + endpoint, init))
			} catch (error) {
				if (error instanceof ReadOnlyViolation) throw error
				if (!idempotent || transientRetries >= TRANSIENT_RETRIES) throw error
				failure = error
			}
			if (failure || (idempotent && response.status >= 500)) {
				if (transientRetries >= TRANSIENT_RETRIES) return response
				await this.sleep(TRANSIENT_BACKOFF_MS * 2 ** transientRetries)
				transientRetries++
				continue
			}
			if (response.ok || retries >= RATE_LIMIT_RETRIES) return response
			const payload = response.body
			if (!isObject(payload) || payload.error !== "rate_limit") return response
			const retryAfter = payload.retry_after
			if (!Number.isInteger(retryAfter) || retryAfter <= 0) return response
			this.log(`API rate limit reached; retrying in ${retryAfter} second(s).`)
			await this.sleep(retryAfter * 1000)
			this.lastRequestAt = null
			retries++
		}
	}

	/** Envoie une requête ; sur le 401 d'un appel authentifié, se reconnecte une fois et la rejoue. */
	async request(method, endpoint, body, { reauthenticate = true } = {}) {
		let response = await this.send(method, endpoint, body)
		if (!reauthenticate) return response
		this.lastReauth = "not_attempted"
		const key = endpoint.replace(/\d+$/, "")
		if (response.ok) {
			this.rejectedEndpoints.delete(key)
		} else if (response.status === 401 && this.token && this.reconnect !== null) {
			if (this.reauthFailed || (this.reauthRetryAt !== null && this.clock() < this.reauthRetryAt) || this.rejectedEndpoints.has(key)) {
				this.lastReauth = "blocked"
				return response
			}
			this.log("API session rejected (HTTP 401); authenticating again.")
			if (await this.reauthenticate()) {
				response = await this.send(method, endpoint, body)
				if (response.status === 401) this.rejectedEndpoints.add(key)
			}
		}
		return response
	}

	// --- Points d'accès (ceux de l'ancien LWApi.py utilisés par le déploiement) ---

	async getFarmerSelf() {
		return (await this.request("GET", ENDPOINTS.getSelf)).body
	}

	async getAiTree() {
		return (await this.request("GET", ENDPOINTS.getAiTree)).body
	}

	createAi(folder, name, version = 4) {
		return this.request("POST", ENDPOINTS.createAi, { folder, name, version })
	}

	async readAi(path) {
		return (await this.request("POST", ENDPOINTS.readAi, { path })).body
	}

	writeAi(path, code) {
		return this.request("POST", ENDPOINTS.writeAi, { path, code })
	}

	newFolder(path) {
		return this.request("POST", ENDPOINTS.newFolder, { path })
	}

	deleteAi(path) {
		return this.request("DELETE", ENDPOINTS.deleteAi, { path })
	}

	deleteFolder(path) {
		return this.request("DELETE", ENDPOINTS.deleteFolder, { path })
	}

	/** Assigne une IA (par chemin) à un poireau du compte connecté. */
	setLeekAi(leekId, path) {
		return this.request("POST", ENDPOINTS.setLeekAi, { leek_id: leekId, ai_path: path })
	}

	/** Équipe `teamId` (lecture publique) : `turret_ai` est l'IA de sa tourelle, ou null. */
	async getTeam(teamId) {
		return (await this.request("GET", `${ENDPOINTS.getTeam}${teamId}`)).body
	}

	/** Donne une IA du compte connecté (par chemin) à la tourelle de son équipe (client officiel : PUT `team/set-turret-ai`). */
	setTurretAi(path) {
		return this.request("PUT", ENDPOINTS.setTurretAi, { ai_path: path })
	}

	/** Semaine du tournoi d'IA en cours (session du compte) : `tournament` (id, `finished`), `tournaments` (manches, `registration`, `registration_open`). */
	async getAiWeek() {
		return (await this.request("GET", ENDPOINTS.getAiWeek)).body
	}

	/** Inscrit le compte connecté au tournoi d'IA de la semaine `weekId` avec l'IA `path` (client officiel : POST `ai-tournament/register-week`). */
	registerAiWeek(weekId, path) {
		return this.request("POST", ENDPOINTS.registerAiWeek, { id: weekId, ai_path: path, turret_ai_path: "" })
	}

	/** Change l'IA inscrite du compte connecté au tournoi d'IA de la semaine `weekId` (client officiel : POST `ai-tournament/set-ai`). */
	setAiWeekAi(weekId, path) {
		return this.request("POST", ENDPOINTS.setAiWeekAi, { id: weekId, ai_path: path })
	}
}

function isTransient(response) {
	return response.status >= 500 || response.status === 429
}
