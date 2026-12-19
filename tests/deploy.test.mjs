import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"

import { LeekWarsApi, ReadOnlyViolation } from "../scripts/deploy/api.mjs"
import { buildContent, isReleaseFile } from "../scripts/deploy/release.mjs"
import { deploymentOrigin, loadPublications, mergePublications, nextVersionNumber, parseTickets, recordPublication, serializePublications } from "../scripts/deploy/publications.mjs"
import { compileSource, getLocalAis, remotePathOf } from "../scripts/deploy/sources.mjs"
import { extraAccounts, parseArguments, pushUnattended } from "../scripts/deploy/push.mjs"

// Déploiement Node (`scripts/deploy/`, portage de `Garden.py push`) contre une API Leek Wars simulée : mêmes appels, mêmes règles
// (création par login seulement, suppression par login + option seulement, clé API sans création), publications et DEPLOYED.ts.

const MESSAGE = "feat(livre): tire plus\n\nVersion: Le livre tire plus souvent\nStratégie: seuil 30 % -> 40 %\nTests: npm test"

function git(dir, ...args) {
	return execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", ...args], { encoding: "utf8" })
}

/** Dépôt temporaire : src/ avec les fichiers donnés (texte ou octets), commité. */
function repository(files, message = MESSAGE) {
	const dir = mkdtempSync(join(tmpdir(), "deploy-"))
	git(dir, "init", "-q", "-b", "Master")
	for (const [path, content] of Object.entries(files)) {
		mkdirSync(join(dir, "src", path, ".."), { recursive: true })
		writeFileSync(join(dir, "src", path), content)
	}
	commit(dir, message)
	return { dir, src: join(dir, "src"), data: join(dir, "data") }
}

function commit(dir, message) {
	git(dir, "add", "-A")
	git(dir, "commit", "-q", "--allow-empty", "-m", message)
	return git(dir, "rev-parse", "HEAD").trim()
}

/** API Leek Wars simulée : comptes (mot de passe, clé, arborescence), jetons, appels enregistrés. */
function leekWars(accounts) {
	const state = {}
	for (const [login, account] of Object.entries(accounts)) {
		state[login] = { password: account.password ?? "pw", apiKey: account.apiKey, refuse: account.refuse ?? false,
			folders: new Set(account.folders ?? []), files: new Map(Object.entries(account.files ?? {})), leeks: account.leeks, leekAis: account.leekAis, team: account.team, aiWeek: account.aiWeek, aiWeekPast: account.aiWeekPast }
	}
	const tokens = new Map()
	const calls = []
	let next = 0
	const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
	async function fetch(url, init) {
		const endpoint = url.replace("https://leekwars.com/api/", "")
		const body = init.body ? JSON.parse(init.body) : undefined
		const bearer = /^Bearer (.+)$/.exec(init.headers?.Authorization ?? "")?.[1]
		calls.push({ method: init.method, endpoint, body, bearer })
		if (endpoint === "farmer/login-token") {
			const account = state[body.login]
			if (!account || account.password !== body.password || account.refuse) return reply(401, { error: "wrong_login" })
			const token = `tok-${body.login}-${++next}`
			tokens.set(token, body.login)
			return reply(200, { token })
		}
		const login = tokens.get(bearer) ?? Object.keys(state).find((name) => state[name].apiKey && state[name].apiKey === bearer)
		if (!login) return reply(401, { error: "wrong_token" })
		const account = state[login]
		switch (`${init.method} ${endpoint}`) {
			case "GET farmer/get-from-token": return reply(200, { farmer: { login, id: 1, leeks: account.leeks ?? {}, team: account.team ?? null } })
			case "GET team/get/2480": return reply(200, { id: 2480, turret_ai: state.turretAi ? { path: state.turretAi } : null })
			case "PUT team/set-turret-ai":
				if (account.refuseAssign) return reply(400, { error: "ai_not_found" })
				state.turretAi = body.ai_path
				return reply(200, [])
			case "GET ai-tournament/get-week/0/0": return reply(200, { tournament: { id: 14, finished: false }, tournaments: [{ id: 25, registration: account.aiWeekPast ? { ai: { path: account.aiWeekPast } } : null, registration_open: false }, { id: 30, registration: account.aiWeek ? { ai: { path: account.aiWeek } } : null, registration_open: true }] })
			case "POST ai-tournament/register-week":
				if (body.id !== 14) return reply(400, { error: "wrong_week" })
				account.aiWeek = body.ai_path
				return reply(200, { tournaments: [] })
			case "POST ai-tournament/set-ai":
				if (account.refuseAssign) return reply(400, { error: "ai_not_found" })
				account.aiWeek = body.ai_path
				return reply(200, { tournaments: [] })
			case "GET ai/get-farmer-tree": return reply(200, { folders: [...account.folders], files: [...account.files.keys()].map((path) => ({ path })), bin: [], leek_ais: account.leekAis ?? {} })
			case "POST leek/set-ai":
				if (account.refuseAssign) return reply(400, { error: "ai_not_found" })
				account.leekAis = { ...account.leekAis, [body.leek_id]: body.ai_path }
				return reply(200, [])
			case "POST ai/read": return account.files.has(body.path) ? reply(200, { code: account.files.get(body.path) }) : reply(404, { error: "ai_not_found" })
			case "POST ai/write":
				if (!account.files.has(body.path)) return reply(404, { error: "ai_not_found" })
				account.files.set(body.path, body.code)
				return reply(200, { modified: 1 })
			case "POST ai/create": {
				const path = [body.folder, body.name].filter(Boolean).join("/")
				if (body.folder && !account.folders.has(body.folder)) return reply(400, { error: "folder_not_found" })
				account.files.set(path, "")
				return reply(200, { path })
			}
			case "POST ai-folder/create": account.folders.add(body.path); return reply(200, {})
			case "DELETE ai/delete": account.files.delete(body.path); return reply(200, { deleted: 1 })
			case "DELETE ai-folder/delete": account.folders.delete(body.path); return reply(200, { deleted: 1 })
			default: return reply(400, { error: "wrong_method" })
		}
	}
	return { fetch, state, calls, tokens, writes: () => calls.filter((call) => call.method !== "GET" && !["farmer/login-token", "ai/read"].includes(call.endpoint)) }
}

async function push(repo, server, environ, extra = {}) {
	const lines = []
	const code = await pushUnattended({
		environ, sourceFolder: repo.src, dataFolder: repo.data, now: 1_800_000_000, log: (line) => lines.push(line),
		apiFactory: (opts) => new LeekWarsApi({ ...opts, fetch: server.fetch, sleep: async () => {} }), assignments: {}, ...extra,
	})
	return { code, output: lines.join("\n") }
}

const LOGIN = { LEEKWARS_LOGIN: "Kassbi", LEEKWARS_PASSWORD: "pw" }

test("deploy: a login session creates folders (shallowest first) and AIs with Garden's naming, and skips the archive", async () => {
	const repo = repository({
		"Main/Kassbi.ts": "// main\r\nturn()\r\n", "Classes/Items/Chip.leek": "class Chip {}", "Toolbox/accent.leek": Buffer.from([0x2f, 0x2f, 0x20, 0x43, 0x61, 0x66, 0xe9]),
		"_oldLeekScript/legacy.leek": "old", "notes.txt": "not an AI", "Empty/.keep": "",
	})
	const server = leekWars({ Kassbi: {} })
	const { code, output } = await push(repo, server, LOGIN)
	assert.equal(code, 0, output)
	const account = server.state.Kassbi
	const folderCalls = server.calls.filter((call) => call.endpoint === "ai-folder/create").map((call) => call.body.path)
	assert.deepEqual(folderCalls, ["Classes", "Empty", "Main", "Toolbox", "Classes/Items"])
	assert.deepEqual(server.calls.filter((call) => call.endpoint === "ai/create").map((call) => call.body),
		[{ folder: "Classes/Items", name: "Chip", version: 4 }, { folder: "Main", name: "Kassbi.ts", version: 4 }, { folder: "Toolbox", name: "accent", version: 4 }, { folder: "", name: "DEPLOYED.ts", version: 4 }])
	assert.equal(account.files.get("Main/Kassbi.ts"), "// main\nturn()\n")
	assert.equal(account.files.get("Toolbox/accent"), "// Café")
	assert.ok(!account.files.has("_oldLeekScript/legacy") && !account.folders.has("_oldLeekScript"))
	assert.match(output, /Info: Toolbox\/accent\.leek uses Windows-1252/)
	assert.match(output, /Deployment complete: 3 created, 0 updated, 0 unchanged, 0 remote AIs and 0 folders moved to trash\./)
	assert.match(account.files.get("DEPLOYED.ts"), /^\/\/ Version : 1 \([0-9a-f]{7}\) — Le livre tire plus souvent$/m)
})

test("deploy: only changed AIs are written; an unchanged account records no publication", async () => {
	const repo = repository({ "a.ts": "new", "b.leek": "same" })
	const server = leekWars({ Kassbi: { files: { "a.ts": "old", b: "same" } } })
	const first = await push(repo, server, LOGIN)
	assert.equal(first.code, 0)
	assert.deepEqual(server.writes().filter((call) => call.endpoint === "ai/write").map((call) => call.body.path), ["a.ts", "DEPLOYED.ts"])
	assert.match(first.output, /0 created, 1 updated, 1 unchanged/)
	const again = await push(repo, server, LOGIN)
	assert.match(again.output, /0 created, 0 updated, 2 unchanged/)
	assert.match(again.output, /Publication not recorded: nothing changed on Kassbi\./)
	assert.equal(loadPublications(repo.data).length, 1)
})

test("deploy: remote-only AIs and folders go to the trash only with a login session and LEEKWARS_DELETE_REMOTE_ONLY=true", async () => {
	const repo = repository({ "main.ts": "code" })
	const remote = () => ({ password: "pw", apiKey: "key", folders: ["Old", "Old/Sub"], files: { "main.ts": "code", "Old/stale": "x", "Old/Sub/staler": "y", "deployed.ts": "// v" } })
	for (const [environ, deleted] of [
		[LOGIN, false],
		[{ LEEKWARS_API_KEY: "key", LEEKWARS_DELETE_REMOTE_ONLY: "true" }, false],
		[{ ...LOGIN, LEEKWARS_DELETE_REMOTE_ONLY: "TRUE " }, true],
	]) {
		const server = leekWars({ Kassbi: remote() })
		const { code, output } = await push(repo, server, environ)
		assert.equal(code, 0, output)
		const deletions = server.calls.filter((call) => call.method === "DELETE").map((call) => `${call.endpoint} ${call.body.path}`)
		assert.deepEqual(deletions, deleted ? ["ai/delete Old/Sub/staler", "ai/delete Old/stale", "ai-folder/delete Old/Sub", "ai-folder/delete Old"] : [], JSON.stringify(environ))
		assert.ok(server.state.Kassbi.files.has("deployed.ts"), "the release file is never a deletion candidate")
	}
})

test("deploy: an API key writes existing AIs only, and writes nothing when one would have to be created", async () => {
	const repo = repository({ "main.ts": "code", "new.ts": "fresh" })
	const server = leekWars({ Kassbi: { apiKey: "key", files: { "main.ts": "old", "new.ts": "" } } })
	assert.equal((await push(repo, server, { LEEKWARS_API_KEY: " key " })).code, 0)
	assert.equal(server.state.Kassbi.files.get("new.ts"), "fresh")

	const missing = leekWars({ Kassbi: { apiKey: "key", files: { "main.ts": "old" } } })
	const { code, output } = await push(repo, missing, { LEEKWARS_API_KEY: "key" })
	assert.equal(code, 1)
	assert.match(output, /PUSH failed: nothing was deployed: .*new\.ts/)
	assert.deepEqual(missing.writes(), [])
	assert.equal(loadPublications(repo.data).length, 1, "only the first push is recorded")
})

test("deploy: a refused login does not fall back to the API key; missing credentials exit 2; dirty sources exit 3", async () => {
	const repo = repository({ "main.ts": "code" })
	const server = leekWars({ Kassbi: { apiKey: "key", files: { "main.ts": "old" } } })
	assert.equal((await push(repo, server, { LEEKWARS_LOGIN: "Kassbi", LEEKWARS_PASSWORD: "wrong", LEEKWARS_API_KEY: "key" })).code, 2)
	assert.equal((await push(repo, server, {})).code, 2)
	writeFileSync(join(repo.src, "main.ts"), "uncommitted")
	const dirty = await push(repo, server, LOGIN)
	assert.equal(dirty.code, 3)
	assert.match(dirty.output, /sources differ from the last commit .*main\.ts/)
	assert.deepEqual(server.writes(), [])
	assert.equal(server.state.Kassbi.files.get("main.ts"), "old")
})

test("deploy: an expired session (401) logs in again once and replays the request", async () => {
	const repo = repository({ "main.ts": "code" })
	const server = leekWars({ Kassbi: { files: { "main.ts": "old" } } })
	const fetch = server.fetch
	let expired = false
	server.fetch = async (url, init) => {
		if (!expired && url.endsWith("ai/write")) {
			expired = true
			server.tokens.clear() // le jeton du premier login n'est plus valable
		}
		return fetch(url, init)
	}
	const { code, output } = await push(repo, server, LOGIN)
	assert.equal(code, 0, output)
	assert.match(output, /API session rejected \(HTTP 401\); authenticating again\./)
	const writes = server.calls.filter((call) => call.endpoint === "ai/write")
	assert.deepEqual(writes.map((call) => [call.body.path, call.bearer]), [["main.ts", "tok-Kassbi-1"], ["main.ts", "tok-Kassbi-2"], ["DEPLOYED.ts", "tok-Kassbi-2"]])
	assert.equal(server.calls.filter((call) => call.endpoint === "farmer/login-token").length, 2)
	assert.doesNotMatch(output, /tok-|"pw"|\bpw\b/)
})

test("deploy: a refused re-login is not retried and returns the original 401", async () => {
	const server = leekWars({ Kassbi: { files: {} } })
	const api = new LeekWarsApi({ fetch: server.fetch, sleep: async () => {}, log: () => {} })
	assert.ok(await api.connect("Kassbi", "pw"))
	server.tokens.clear()
	server.state.Kassbi.refuse = true
	assert.equal((await api.writeAi("a", "x")).status, 401)
	assert.equal((await api.writeAi("a", "x")).status, 401)
	assert.equal(server.calls.filter((call) => call.endpoint === "farmer/login-token").length, 2)
	assert.deepEqual(api.authDiagnostics(), { mode: "login", reauthentication: "blocked" })
})

test("deploy: extra accounts get the same code, delete only on request, and one failing does not stop the others but fails the run", async () => {
	const repo = repository({ "main.ts": "code" })
	const remote = { files: { "main.ts": "old", "old.ts": "x" } }
	const server = leekWars({ Kassbi: structuredClone(remote), A: { ...structuredClone(remote), refuse: true }, B: structuredClone(remote) })
	const accounts = JSON.stringify([{ login: "A", password: "pw" }, { login: "B", password: "pw" }])
	const { code, output } = await push(repo, server, { ...LOGIN, LEEKWARS_DELETE_REMOTE_ONLY: "true", LEEKWARS_ACCOUNTS: accounts, GITHUB_ACTIONS: "true" })
	assert.equal(code, 1)
	assert.match(output, /A: login refused/)
	assert.match(output, /Extra accounts recap:\n {2}A: FAILED\n {2}B: OK/)
	assert.equal(server.state.B.files.get("main.ts"), "code")
	assert.ok(!server.state.B.files.has("old.ts"), "an extra account deletes on request, like the primary")
	assert.ok(!server.state.Kassbi.files.has("old.ts"), "the primary deletes on request")
	const kept = leekWars({ Kassbi: structuredClone(remote), B: structuredClone(remote) })
	await push(repository({ "main.ts": "code" }), kept, { ...LOGIN, LEEKWARS_ACCOUNTS: JSON.stringify([{ login: "B", password: "pw" }]), GITHUB_ACTIONS: "true" })
	assert.ok(kept.state.B.files.has("old.ts"), "without the request, an extra account keeps remote-only files")
	assert.deepEqual(loadPublications(repo.data).map((record) => [record.account, record.number]), [["Kassbi", 1], ["B", 1]])
	assert.equal(output.split("\n").filter((line) => line === "::add-mask::pw").length, 2)
})

test("deploy: LEEKWARS_ACCOUNTS errors never quote the secret and deploy nothing (exit 2)", async () => {
	for (const bad of ["{oops hunter2", '{"login": "a"}', '[{"login": "a"}]', '[{"login": "", "password": "hunter2"}]']) {
		assert.throws(() => extraAccounts({ LEEKWARS_ACCOUNTS: bad }), (error) => !error.message.includes("hunter2"))
	}
	assert.deepEqual(extraAccounts({ LEEKWARS_ACCOUNTS: "  " }), [])
	const repo = repository({ "main.ts": "code" })
	const server = leekWars({ Kassbi: {} })
	assert.equal((await push(repo, server, { ...LOGIN, LEEKWARS_ACCOUNTS: "not json" })).code, 2)
	assert.deepEqual(server.calls, [])
})

test("deploy: publications keep Garden's schema, numbering and retention; DEPLOYED.ts cites the number", async () => {
	const repo = repository({ "main.ts": "v1" })
	const server = leekWars({ Kassbi: {}, B: {} })
	const environ = { ...LOGIN, LEEKWARS_ACCOUNTS: JSON.stringify([{ login: "B", password: "pw" }]) }
	assert.equal((await push(repo, server, environ)).code, 0)
	writeFileSync(join(repo.src, "main.ts"), "v2")
	const second = commit(repo.dir, "fix(x): y\n\nVersion: Corrige le tir du livre\nStratégie: aucun changement\nTests: t")
	assert.equal((await push(repo, server, environ, { now: 1_800_000_100 })).code, 0)
	const records = loadPublications(repo.data)
	assert.deepEqual(records.map((record) => [record.account, record.number]), [["Kassbi", 1], ["B", 1], ["Kassbi", 2], ["B", 2]])
	const last = records.at(-1)
	assert.deepEqual(Object.keys(last), ["id", "number", "build", "account", "published_at", "published_at_iso", "commit", "committed_at", "subject", "message",
		"has_strategy_section", "dirty", "dirty_files", "changes", "origin"])
	assert.deepEqual({ ...last, committed_at: 0 }, {
		id: second.slice(0, 7), number: 2, build: 0, account: "B", published_at: 1_800_000_100, published_at_iso: "2027-01-15T08:01:40Z", commit: second,
		committed_at: 0, subject: "fix(x): y", message: "fix(x): y\n\nVersion: Corrige le tir du livre\nStratégie: aucun changement\nTests: t", has_strategy_section: true,
		dirty: false, dirty_files: [], changes: { created: 0, updated: 1, deleted_files: 0, deleted_folders: 0 }, origin: "local",
	})
	assert.equal(readFileSync(join(repo.data, "publications.json"), "utf8"), serializePublications(records))
	assert.match(server.state.B.files.get("DEPLOYED.ts"), new RegExp(`export const DEPLOYED_VERSION = "2 \\(${second.slice(0, 7)}\\) — Corrige le tir du livre"\n$`))

	// Rétention par compte ; un numéro déjà donné à un commit est repris sur tout compte.
	const data = mkdtempSync(join(tmpdir(), "publications-"))
	const state = (index) => ({ commit: `c${index.toString(16).padStart(6, "0")}`.padEnd(40, "0"), committed_at: 1, subject: "s", message: "s", dirty: false, dirty_files: [] })
	for (let index = 0; index < 12; index++) recordPublication(data, "me", state(index), "ab".repeat(20), {}, { now: 1000 + index * 100, retention: 10 })
	recordPublication(data, "other", state(3), "ab".repeat(20), {}, { now: 500, retention: 10 })
	const kept = loadPublications(data)
	assert.equal(kept.filter((record) => record.account === "me").length, 10)
	assert.equal(kept.find((record) => record.account === "other").number, 4)
	assert.equal(nextVersionNumber(kept, "new"), 13)
	assert.equal(nextVersionNumber([], null), null)
})

test("deploy: DEPLOYED.ts content matches Garden's (ReleaseFile.build_content)", () => {
	const state = { commit: "a".repeat(40), subject: "feat: x", dirty: false, dirty_files: [],
		message: "feat: x\n\nPourquoi : détail\n- puce\nStratégie: seuil 30 %\nTests: npm test\n*/ alert(1)\n\nCo-Authored-By: A <a@b>" }
	assert.deepEqual(buildContent(state, "master", "leek-1", { now: 0 }).split("\n"), [
		"// @version:5.8",
		"// Généré par LWGarden à chaque PUSH : ne pas modifier. Seule la constante DEPLOYED_VERSION est lue par l'IA.",
		"//",
		"// Version : aaaaaaa — feat: x",
		"// Déployée le : 1970-01-01 00:00 UTC depuis master, tag leek-1",
		"// Stratégie : seuil 30 %",
		'export const DEPLOYED_VERSION = "aaaaaaa — feat: x"',
		"",
	])
	const numbered = buildContent({ ...state, message: "feat: x\n\nVersion: Le livre tire plus\nStratégie: s" }, "Master", "", { now: 0, number: 3 })
	assert.match(numbered, /^\/\/ Version : 3 \(aaaaaaa\) — Le livre tire plus$/m)
	const unknown = buildContent({ commit: null, dirty: true, dirty_files: ["Main/a.ts"] }, "", "", { now: 0 })
	assert.match(unknown, /\/\/ Version : inconnue \(git indisponible\)\n\/\/ Déployée le : 1970-01-01 00:00 UTC depuis branche inconnue\n\/\/ Stratégie : non renseignée\n/)
	assert.match(unknown, /\/\/ ATTENTION : sources modifiées localement, différentes de ce commit : Main\/a\.ts\nexport const DEPLOYED_VERSION = "inconnue"\n$/)
	for (const name of ["deployed.ts", "Deployed", "/DEPLOYED.ts/"]) assert.ok(isReleaseFile(name), name)
	assert.ok(!isReleaseFile("Main/DEPLOYED.ts"))
})

test("deploy: --dry-run reads and prints the plan but sends no write and records nothing", async () => {
	const repo = repository({ "main.ts": "code", "same.ts": "same", "Brain/new.leek": "n" })
	const server = leekWars({ Kassbi: { folders: ["Old"], files: { "main.ts": "old", "same.ts": "same", "Old/x": "x", "DEPLOYED.ts": "// v" } } })
	const { code, output } = await push(repo, server, { ...LOGIN, LEEKWARS_DELETE_REMOTE_ONLY: "true" }, { dryRun: true })
	assert.equal(code, 0, output)
	assert.deepEqual(server.writes(), [])
	assert.ok(server.calls.every((call) => call.method === "GET" || ["farmer/login-token", "ai/read"].includes(call.endpoint)))
	assert.ok(!existsSync(join(repo.data, "publications.json")))
	for (const line of ["dossiers à créer : 1", "IA à créer : 1", "IA à mettre à jour : 1", "IA inchangées : 1", "IA à mettre à la corbeille : 1",
		"dossiers à mettre à la corbeille : 1", "Publication : version 1"]) assert.ok(output.includes(line), `${line}\n${output}`)
	assert.match(output, /\n {4}Brain\/new\n/)

	// Garde-fou du client : aucune requête d'écriture ne part en lecture seule.
	const api = new LeekWarsApi({ fetch: server.fetch, readOnly: true, sleep: async () => {} })
	const before = server.calls.length
	for (const call of [() => api.writeAi("main.ts", "x"), () => api.createAi("", "y"), () => api.newFolder("Z"), () => api.deleteAi("Old/x"), () => api.deleteFolder("Old")]) {
		await assert.rejects(call, ReadOnlyViolation)
	}
	assert.equal(server.calls.length, before)
	// La session du proxy n'existe qu'en essai.
	assert.equal((await push(repo, server, {}, { proxySession: true })).code, 2)
	await assert.rejects(new LeekWarsApi({ fetch: server.fetch }).connectWithProxySession(), ReadOnlyViolation)
	assert.deepEqual(parseArguments(["--dry-run", "--proxy-session"], {}), { dryRun: true, proxySession: true })
	assert.equal(parseArguments(["push"], {}), null)
})

test("deploy: rate limits are waited for and GETs are retried after a 5xx, writes are not", async () => {
	const answers = [[429, { error: "rate_limit", retry_after: 2 }], [200, { modified: 1 }], [502, {}], [503, {}], [200, { folders: [], files: [] }], [500, {}]]
	const sleeps = []
	const sent = []
	const api = new LeekWarsApi({
		fetch: async (url, init) => { sent.push(init.method); const [status, body] = answers.shift(); return new Response(JSON.stringify(body), { status }) },
		sleep: async (ms) => { sleeps.push(ms) }, clock: () => 1e9, log: () => {},
	})
	assert.equal((await api.writeAi("a", "x")).status, 200)
	assert.deepEqual(await api.getAiTree(), { folders: [], files: [] })
	assert.equal((await api.writeAi("a", "x")).status, 500)
	assert.deepEqual(sent, ["POST", "POST", "GET", "GET", "GET", "POST"])
	assert.ok(sleeps.includes(2000) && sleeps.includes(500) && sleeps.includes(1000), JSON.stringify(sleeps))
})

const ACTIONS = { GITHUB_ACTIONS: "true", GITHUB_ACTOR: "ChinaFred", GITHUB_RUN_ID: "987654321", GITHUB_SHA: "f".repeat(40), GITHUB_REF_TYPE: "branch", GITHUB_REF_NAME: "Master" }

test("deploy: each new publication ends with its origin (workflow, ticket or local); entries already in the file are not rewritten", async () => {
	assert.deepEqual(deploymentOrigin({}), { origin: "local" })
	assert.deepEqual(deploymentOrigin(ACTIONS), { origin: "workflow", actor: "ChinaFred", run_id: 987654321, head_commit: "f".repeat(40) })
	assert.deepEqual(deploymentOrigin({ ...ACTIONS, GITHUB_REF_TYPE: "tag", GITHUB_REF_NAME: "leek-20261210-0900" }).tag, "leek-20261210-0900")
	assert.deepEqual(deploymentOrigin({ ...ACTIONS, DEPLOY_TICKETS: "12, #34,x,12" }),
		{ origin: "ticket", actor: "ChinaFred", run_id: 987654321, head_commit: "f".repeat(40), tickets: [12, 34] })
	assert.equal(deploymentOrigin({ ...ACTIONS, DEPLOY_TICKETS: " " }).origin, "workflow")
	assert.deepEqual(parseTickets(""), [])

	const repo = repository({ "main.ts": "v1" })
	const old = { id: "abcdef0", account: "Kassbi", published_at: 1, published_at_iso: "1970-01-01T00:00:01Z", commit: "a".repeat(40), committed_at: 1,
		subject: "s", message: "s", has_strategy_section: false, dirty: false, dirty_files: [], changes: { created: 1, updated: 0, deleted_files: 0, deleted_folders: 0 } }
	mkdirSync(repo.data, { recursive: true })
	writeFileSync(join(repo.data, "publications.json"), serializePublications([old]))
	const server = leekWars({ Kassbi: {} })
	const { code, output } = await push(repo, server, { ...LOGIN, ...ACTIONS, DEPLOY_TICKETS: "12" })
	assert.equal(code, 0, output)
	const [first, record] = loadPublications(repo.data)
	assert.deepEqual(first, old, "an existing entry keeps its fields")
	const head = git(repo.dir, "rev-parse", "HEAD").trim()
	assert.deepEqual(Object.keys(record).slice(-6), ["changes", "origin", "actor", "run_id", "head_commit", "tickets"])
	assert.deepEqual([record.commit, record.origin, record.actor, record.run_id, record.head_commit, record.tickets],
		[head, "ticket", "ChinaFred", 987654321, "f".repeat(40), [12]])
	assert.match(server.state.Kassbi.files.get("DEPLOYED.ts"), /^\/\/ Origine : ticket #12$/m)
})

test("deploy: DEPLOYED.ts cites the origin on its own comment line, without changing DEPLOYED_VERSION", () => {
	const state = { commit: "a".repeat(40), subject: "feat: x", message: "feat: x\n\nVersion: Le livre tire plus", dirty: false, dirty_files: [] }
	const workflow = buildContent(state, "Master", "", { now: 0, number: 3, origin: deploymentOrigin(ACTIONS) })
	assert.match(workflow, /\n\/\/ Déployée le : 1970-01-01 00:00 UTC depuis Master\n\/\/ Origine : workflow GitHub \(run 987654321, par ChinaFred\)\n/)
	assert.match(workflow, /\nexport const DEPLOYED_VERSION = "3 \(aaaaaaa\) — Le livre tire plus"\n$/)
	assert.match(buildContent(state, "Master", "", { now: 0, origin: { origin: "ticket", tickets: [12, 13] } }), /^\/\/ Origine : ticket #12, #13$/m)
	assert.match(buildContent(state, "Master", "", { now: 0, origin: { origin: "local" } }), /^\/\/ Origine : lancement local$/m)
})

// 14 décembre 2026 : le serveur traduit le TypeScript à chaque chargement à froid (~150 fichiers) ; avec un hook d'avant-combat, cette
// traduction tombe sous l'horloge de 5 s et l'IA est éteinte pour tout le combat (55826501, 55826700). Les bibliothèques partent donc
// déjà traduites ; les entrées, les IA de test, `Hook/` et le fichier de version gardent leur `.ts` (HQ, tickets, assignations).
test("deploy: library folders are sent compiled to JavaScript, entries and test AIs stay TypeScript", async () => {
	const book = 'import { play } from "../Brain/turn.js"\nconst weight: number = 1\nexport function turn(): void { play(weight) }\n'
	const lib = '// @version:5.8\nimport type { Shape } from "../Classes/shape.js"\nexport function play(weight: number): Shape | null { return weight > 0 ? null : null }\n'
	const repo = repository({ "Main/Kassbi_Book.ts": book, "Brain/turn.ts": lib, "Classes/shape.ts": "export interface Shape { readonly x: number }\n", "Tests/Test_A.ts": book, "Hook/hooks.ts": "export const a: number = 1\n" })
	const local = getLocalAis(repo.src, () => {})
	const byPath = new Map(local.files.map((file) => [remotePathOf(file), file.content]))
	assert.deepEqual([...byPath.keys()], ["Brain/turn.js", "Classes/shape.js", "Hook/hooks.ts", "Main/Kassbi_Book.ts", "Tests/Test_A.ts"])
	assert.equal(byPath.get("Main/Kassbi_Book.ts"), book, "entry untouched")
	const js = byPath.get("Brain/turn.js")
	assert.match(js, /^\/\/ @version:5\.8\n/, "header comment kept")
	assert.doesNotMatch(js, /: number|import type|Shape/, "types erased")
	assert.match(js, /export function play\(weight\) \{/)
	assert.deepEqual(getLocalAis(repo.src, () => {}, { compile: false }).files.map(remotePathOf).filter((path) => path.endsWith(".js")), [])
	assert.throws(() => compileSource("export function (", "Brain/bad.ts"), /Brain\/bad\.ts/)

	const server = leekWars({ Kassbi: {} })
	assert.equal((await push(repo, server, LOGIN)).code, 0)
	assert.equal(server.state.Kassbi.files.get("Brain/turn.js"), js)
	assert.equal(server.state.Kassbi.files.has("Brain/turn.ts"), false)
})

test("deploy: the local src/DEPLOYED.ts is not a source; a new account gets the real version file first, an existing one exactly once", async () => {
	const LOCAL = "// @version:5.8\nexport const DEPLOYED_VERSION = \"locale (non déployée)\"\n"
	const files = { "DEPLOYED.ts": LOCAL, "Brain/turn.ts": 'import { DEPLOYED_VERSION } from "../DEPLOYED.js"\n' }
	const repo = repository(files)
	assert.deepEqual(getLocalAis(repo.src, () => {}).files.map((file) => file.name), ["turn"])
	assert.equal(getLocalAis(repo.src, () => {}).release.content, LOCAL)

	// Compte neuf : DEPLOYED.ts créé et écrit avant l'IA qui l'importe, déjà avec la version numérotée, jamais avec la valeur locale.
	const server = leekWars({ Kassbi: {} })
	assert.equal((await push(repo, server, LOGIN)).code, 0)
	const writes = server.writes().filter((call) => ["ai/create", "ai/write"].includes(call.endpoint))
	const releaseWrites = writes.filter((call) => (call.body.path ?? call.body.name) === "DEPLOYED.ts")
	assert.ok(writes.indexOf(releaseWrites[0]) < writes.findIndex((call) => call.endpoint === "ai/create" && call.body.name === "turn.js"), "created before its importer")
	for (const call of releaseWrites.filter((call) => call.endpoint === "ai/write")) {
		assert.doesNotMatch(call.body.code, /locale/)
		assert.match(call.body.code, /DEPLOYED_VERSION = "1 \([0-9a-f]{7}\) — Le livre tire plus souvent"/)
	}

	// Compte existant : une seule écriture de DEPLOYED.ts, après la publication.
	writeFileSync(join(repo.src, "Brain/turn.ts"), 'import { DEPLOYED_VERSION } from "../DEPLOYED.js"\n// v2\n')
	commit(repo.dir, "fix(x): y\n\nVersion: Deuxième\nStratégie: aucun changement\nTests: t")
	const before = server.calls.length
	assert.equal((await push(repo, server, LOGIN, { now: 1_800_000_100 })).code, 0)
	const again = server.calls.slice(before).filter((call) => call.endpoint === "ai/write" && call.body.path === "DEPLOYED.ts")
	assert.equal(again.length, 1)
	assert.match(again[0].body.code, /DEPLOYED_VERSION = "2 \([0-9a-f]{7}\) — Deuxième"/)

	// Clé API : DEPLOYED.ts absent ne peut pas être créé ; rien n'est écrit plutôt qu'un import cassé.
	const keyed = leekWars({ Kassbi: { apiKey: "k", folders: ["Brain"], files: { "Brain/turn.ts": "" } } })
	const { code, output } = await push(repo, keyed, { LEEKWARS_API_KEY: "k" })
	assert.equal(code, 1)
	assert.match(output, /DEPLOYED\.ts/)
	assert.deepEqual(keyed.writes(), [])
})

test("deploy: a failing extra account still leaves the primary's publication on disk, and the next version gets a new number", async () => {
	const repo = repository({ "main.ts": "v1" })
	const server = leekWars({ Kassbi: {}, A: { refuse: true } })
	const environ = { ...LOGIN, LEEKWARS_ACCOUNTS: JSON.stringify([{ login: "A", password: "pw" }]) }
	assert.equal((await push(repo, server, environ)).code, 1)
	assert.deepEqual(loadPublications(repo.data).map((record) => [record.account, record.number]), [["Kassbi", 1]])
	writeFileSync(join(repo.src, "main.ts"), "v2")
	commit(repo.dir, "fix(x): y\n\nVersion: v2\nStratégie: aucun changement\nTests: t")
	assert.equal((await push(repo, server, environ, { now: 1_800_000_100 })).code, 1)
	assert.deepEqual(loadPublications(repo.data).map((record) => [record.account, record.number]), [["Kassbi", 1], ["Kassbi", 2]])

	// Le workflow enregistre publications.json même après un échec partiel ; le tag reste réservé au succès complet.
	const workflow = readFileSync(new URL("../.github/workflows/deploy-leek.yml", import.meta.url), "utf8")
	const step = (name) => workflow.slice(workflow.indexOf(`- name: ${name}`)).split(/\n {6}- /)[0]
	assert.match(step("Enregistrer la publication sur la branche par défaut"), /if: always\(\) && \(steps\.deploy\.outcome == 'success' \|\| steps\.deploy\.outcome == 'failure'\)/)
	assert.match(step("Enregistrer la publication sur la branche par défaut"), /git diff --cached --quiet/)
	assert.match(step("Publier le tag de déploiement"), /if: success\(\) && /)
	assert.match(step("Déployer vers Leek Wars"), /id: deploy[\s\S]*DEPLOY_TICKETS: \$\{\{ inputs\.tickets \}\}/)
	assert.match(workflow, /\n {6}tickets:\n {8}description: [^\n]+\n {8}type: string\n {8}required: false\n/)
})

test("deploy: recording a publication after the branch moved adds only this run's entries to the branch's current file, without losing another run's", () => {
	const entry = (account, id, at, number) => ({ id, number, account, published_at: at })
	const before = [entry("Kassbi", "aaa", 1, 1)]
	const ours = [...before, entry("Kassbi", "bbb", 3, 2), entry("A", "bbb", 4, 2)]
	const base = [...before, entry("Kassbi", "ccc", 2, 2)]
	const merged = mergePublications(base, before, ours)
	assert.equal(merged.added, 2)
	assert.deepEqual(merged.publications.map((record) => `${record.account}:${record.id}`), ["Kassbi:aaa", "Kassbi:ccc", "Kassbi:bbb", "A:bbb"])
	// Déjà enregistrées (essai précédent poussé) : rien d'ajouté.
	assert.equal(mergePublications(merged.publications, before, ours).added, 0)

	const dir = mkdtempSync(join(tmpdir(), "kassbi-merge-"))
	mkdirSync(join(dir, "data"))
	const path = (name) => join(dir, name)
	writeFileSync(path("before.json"), serializePublications(before))
	writeFileSync(path("ours.json"), serializePublications(ours))
	writeFileSync(path("data/publications.json"), serializePublications(base))
	const script = new URL("../scripts/deploy/merge-publications.mjs", import.meta.url).pathname
	const out = execFileSync(process.execPath, [script, path("before.json"), path("ours.json"), path("data/publications.json")], { encoding: "utf8" })
	assert.match(out, /^2 publication\(s\) ajoutée\(s\)/)
	assert.equal(readFileSync(path("data/publications.json"), "utf8"), serializePublications(merged.publications))
	// Sans fichier « avant » (branche sans publications) : toutes nos entrées.
	writeFileSync(path("data/publications.json"), "[]")
	execFileSync(process.execPath, [script, path("absent.json"), path("ours.json"), path("data/publications.json")])
	assert.equal(loadPublications(path("data")).length, 3)

	const workflow = readFileSync(new URL("../.github/workflows/deploy-leek.yml", import.meta.url), "utf8")
	const record = workflow.slice(workflow.indexOf("- name: Enregistrer la publication sur la branche par défaut"))
	assert.match(record, /for attempt in [^\n]+; do\n\s+if git fetch origin "\$DEFAULT_BRANCH"; then\n\s+git checkout --force -B[^\n]+\n\s+node scripts\/deploy\/merge-publications\.mjs/)
	assert.match(record, /if git push origin "\$DEFAULT_BRANCH"; then exit 0; fi/)
	assert.match(workflow, /cp "\$PUBLICATIONS" "\$RUNNER_TEMP\/publications\.before\.json"/)
})

test("deploy: each account's leeks are assigned the AI of the assignment map, only when it differs and exists", async () => {
	const repo = repository({ "Main/A_Book.ts": "book", "Entry/A.ts": "entry" })
	const account = (extra) => ({ files: { "Main/A_Book.ts": "book", "Entry/A.ts": "entry" }, ...extra })
	const server = leekWars({
		Kassbi: account({ leeks: { 7: { id: 7, name: "A" }, 8: { id: 8, name: "Autre" } }, leekAis: { 7: "Main/A_Book.ts", 8: "Main/A_Book.ts" } }),
		B: account({ leeks: { 9: { id: 9, name: "A" } }, leekAis: { 9: "Entry/A.ts" } }),
	})
	const environ = { ...LOGIN, LEEKWARS_ACCOUNTS: JSON.stringify([{ login: "B", password: "pw" }]) }
	const { code, output } = await push(repo, server, environ, { assignments: { A: "Entry/A.ts", Absent: "Entry/X.ts" } })
	assert.equal(code, 0)
	assert.deepEqual(server.state.Kassbi.leekAis, { 7: "Entry/A.ts", 8: "Main/A_Book.ts" })
	assert.match(output, /Assignation A : Main\/A_Book\.ts -> Entry\/A\.ts Done!/)
	assert.equal(server.calls.filter((call) => call.endpoint === "leek/set-ai").length, 1, "an account already on the wanted AI is left alone")

	const missing = await push(repo, server, environ, { assignments: { Autre: "Entry/Nope.ts" } })
	assert.equal(missing.code, 1)
	assert.match(missing.output, /Assignation refusée : Entry\/Nope\.ts absent du site pour Autre/)
	server.state.Kassbi.refuseAssign = true
	const refused = await push(repo, server, environ, { assignments: { Autre: "Entry/A.ts" } })
	assert.equal(refused.code, 1)
	assert.match(refused.output, /Assignation Autre : .* FAILED \(400\)/)
})

// Tourelle d'équipe : une par équipe, IA prise parmi les fichiers d'un membre (`Tourelle:<éleveur>` dans assignations.json).
test("deploy: each account enters the AI tournament with the AI wanted for it, or switches its registered AI, only when it differs", async () => {
	const repo = repository({ "Main/Tournoi_Book.ts": "tournoi" })
	const server = leekWars({
		Kassbi: { files: { "Main/Tournoi_Book.ts": "tournoi" }, leeks: {} },
		B: { files: { "Main/Tournoi_Book.ts": "tournoi" }, leeks: {}, aiWeek: "Main/GrosPoivreau_Book.ts" },
		// Manche finie jouée avec une autre IA, manche en cours déjà avec la bonne : rien à changer.
		C: { files: { "Main/Tournoi_Book.ts": "tournoi" }, leeks: {}, aiWeekPast: "Main/GrosPoivreau_Book.ts", aiWeek: "Main/Tournoi_Book.ts" },
	})
	const assignments = { "Tournoi:Kassbi": "Main/Tournoi_Book.ts", "Tournoi:B": "Main/Tournoi_Book.ts", "Tournoi:C": "Main/Tournoi_Book.ts" }
	const environ = { ...LOGIN, LEEKWARS_ACCOUNTS: JSON.stringify([{ login: "B", password: "pw" }, { login: "C", password: "pw" }]) }
	const { code, output } = await push(repo, server, environ, { assignments })
	assert.equal(code, 0, output)
	assert.doesNotMatch(output, /Tournoi d'IA de C/)
	assert.equal(server.state.Kassbi.aiWeek, "Main/Tournoi_Book.ts", "not registered yet: registered with the AI")
	assert.equal(server.state.B.aiWeek, "Main/Tournoi_Book.ts", "registered with another AI: switched")
	assert.match(output, /inscription avec Main\/Tournoi_Book\.ts Done!/)
	assert.match(output, /GrosPoivreau_Book\.ts -> Main\/Tournoi_Book\.ts Done!/)
	const again = await push(repo, server, environ, { assignments })
	assert.equal(server.writes().filter((call) => call.endpoint.startsWith("ai-tournament/")).length, 2, again.output)
})

test("deploy: the team turret gets the AI wanted for its account, only when it differs; an account without a team is left alone", async () => {
	const repo = repository({ "Main/T.ts": "turret" })
	const server = leekWars({
		Kassbi: { files: { "Main/T.ts": "turret" }, leeks: {} },
		B: { files: { "Main/T.ts": "turret" }, leeks: {}, team: { id: 2480, name: "Poivreau" } },
	})
	const environ = { ...LOGIN, LEEKWARS_ACCOUNTS: JSON.stringify([{ login: "B", password: "pw" }]) }
	const assignments = { "Tourelle:Kassbi": "Main/T.ts", "Tourelle:B": "Main/T.ts" }
	const first = await push(repo, server, environ, { assignments })
	assert.equal(first.code, 0)
	assert.equal(server.state.turretAi, "Main/T.ts")
	assert.match(first.output, /Tourelle de Kassbi : compte sans équipe/)
	assert.match(first.output, /Assignation tourelle \(équipe 2480\) : aucune IA -> Main\/T\.ts Done!/)
	await push(repo, server, environ, { assignments })
	assert.equal(server.calls.filter((call) => call.endpoint === "team/set-turret-ai").length, 1, "a turret already on the wanted AI is left alone")
	// Deux comptes dans la même équipe, chacun avec son fichier : le premier pose le sien, le second le laisse (pas d'échange à chaque déploiement).
	server.state.Kassbi.team = { id: 2480 }
	server.state.turretAi = null
	for (const account of [server.state.Kassbi, server.state.B]) account.files.set("Main/U.ts", "turret")
	const shared = await push(repository({ "Main/T.ts": "turret", "Main/U.ts": "turret" }), server, environ, { assignments: { "Tourelle:Kassbi": "Main/T.ts", "Tourelle:B": "Main/U.ts" } })
	assert.equal(server.state.turretAi, "Main/T.ts")
	assert.match(shared.output, /garde Main\/T\.ts, déjà posée par un autre de nos comptes/)
})
