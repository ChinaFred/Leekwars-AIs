import assert from "node:assert/strict"
import { cpSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"

import { validateCommitMessage } from "../scripts/check-commit-message.mjs"
import { TicketError, applyTicket, blockOf } from "../scripts/tickets/ticket.mjs"
import { FAILED, GitHubError, githubClient, processTicket } from "../scripts/tickets/traitement.mjs"
import { HQ_BASE_URL, TicketDeployError, deployTickets, requestTicketDeploy } from "../scripts/tickets/deploiement.mjs"

// Tickets automatiques de Kass'leek HQ (`scripts/tickets/ticket.mjs`, workflow « Ticket automatique ») : seuls « profil » et « repliques »
// s'appliquent sans relecture ; tout ce qui sort du contrat est refusé sans rien écrire.
const repo = new URL("..", import.meta.url).pathname
const FILES = ["src/Classes/Plannification/WeightLevels.ts", "src/Toolbox/Speeches.ts", ...readdirSync(join(repo, "src/Main")).map((f) => `src/Main/${f}`)]

function sandbox() {
	const root = mkdtempSync(join(tmpdir(), "tickets-"))
	for (const file of FILES) cpSync(join(repo, file), join(root, file), { recursive: true })
	// Profil de Kassbi ramené aux niveaux d'origine : les tests ne dépendent pas des réglages de l'éleveur.
	const kassbi = join(root, "src/Main/Kassbi_Book.ts")
	writeFileSync(kassbi, readFileSync(kassbi, "utf8").replace(/\ballyBoost: ALLY_BOOST\.\w+/, "allyBoost: ALLY_BOOST.accessoire")
		.replace(/\bprogress: PROGRESS\.\w+/, "progress: PROGRESS.normal"))
	return root
}
const ticket = (change, number = 91, title = "demande") => ({ number, title, body: `## Demande\n\n\`\`\`kassleek\n${JSON.stringify(change)}\n\`\`\`\n` })
const read = (root, file) => readFileSync(join(root, file), "utf8")
const versionOf = (source) => Number(/^\/\/ file version: (\d+)$/m.exec(source)[1])
function speechesOf(source, name) {
	const body = new RegExp(`export const ${name} = \\[\\n([\\s\\S]*?)\\n\\];?`).exec(source)[1]
	return body.split("\n").map((line) => JSON.parse(/^\s*("(?:[^"\\]|\\.)*"),?$/.exec(line)[1]))
}

test("tickets: the kassleek block is read as JSON; none is null; two, or unreadable JSON, are refused", () => {
	assert.equal(blockOf("rien à faire"), null)
	assert.deepEqual(blockOf(ticket({ type: "profil" }).body), { type: "profil" })
	assert.throws(() => blockOf("```kassleek\n{\n```\n"), TicketError)
	assert.throws(() => blockOf(`${ticket({}).body}${ticket({}).body}`), /plusieurs blocs/)
})

test("tickets: a profile ticket changes only the requested levels of leekProfile, bumps the file version, and writes a valid commit", () => {
	const root = sandbox()
	const file = "src/Main/Kassbi_Book.ts"
	const before = read(root, file)
	const result = applyTicket(root, ticket({
		type: "profil", fichier: file, poids: { allyBoost: "ALLY_BOOST.indifferent", progress: "PROGRESS.presse" }, avant: { progress: "PROGRESS.normal" }
	}))
	const after = read(root, file)
	assert.deepEqual(result.files, [file])
	assert.match(after, /\n\tallyBoost: ALLY_BOOST\.indifferent,\n\tprogress: PROGRESS\.presse,\n/)
	assert.equal(versionOf(after), versionOf(before) + 1)
	// Rien d'autre ne change : mêmes lignes une fois les deux niveaux et la version remis.
	assert.equal(after.replace("ALLY_BOOST.indifferent", "ALLY_BOOST.accessoire").replace("PROGRESS.presse", "PROGRESS.normal")
		.replace(/file version: \d+/, `file version: ${versionOf(before)}`), before)
	assert.match(result.summary, /allyBoost accessoire 0,5 -> indifferent 0 ; progress normal 1,25 -> presse 2/)
	assert.deepEqual(validateCommitMessage(result.message, result.files), [])
	assert.match(result.message, /^feat\(profil\): Kassbi, allyBoost indifferent, progress presse \(#91\)\n\n/)
})

test("tickets: a profile ticket outside the contract is refused without writing anything", () => {
	const root = sandbox()
	const file = "src/Main/Kassbi_Book.ts"
	const before = read(root, file)
	const refused = [
		{ type: "profil", fichier: file, poids: { speed: "PROGRESS.presse" } },
		{ type: "profil", fichier: file, poids: { progress: "ATTACK.principal" } },
		{ type: "profil", fichier: file, poids: { progress: "PROGRESS.supersonique" } },
		{ type: "profil", fichier: file, poids: { progress: "2" } },
		{ type: "profil", fichier: file, poids: { progress: "PROGRESS.presse" }, avant: { progress: "PROGRESS.lent" } },
		{ type: "profil", fichier: file, poids: {} },
		{ type: "profil", fichier: "src/Brain/BookTurn.ts", poids: { progress: "PROGRESS.presse" } },
		{ type: "profil", fichier: "src/Main/../Main/Kassbi_Book.ts", poids: { progress: "PROGRESS.presse" } },
		{ type: "seuil", fichier: file }
	]
	for (const change of refused) assert.throws(() => applyTicket(root, ticket(change)), TicketError, JSON.stringify(change))
	assert.equal(read(root, file), before)
})

test("tickets: every declared profile and every speech array follows the contract (a ticket that changes nothing writes nothing)", () => {
	const root = sandbox()
	for (const file of FILES.filter((f) => f.startsWith("src/Main/"))) {
		const literal = /const leekProfile = new LeekProfile\(\{([^}]*)\}\)/.exec(read(root, file))[1]
		const poids = Object.fromEntries([...literal.matchAll(/(\w+):\s*([A-Z_]+\.\w+)/g)].map(([, key, level]) => [key, level]))
		assert.equal(Object.keys(poids).length, 9, file)
		assert.deepEqual(applyTicket(root, ticket({ type: "profil", fichier: file, poids })).files, [], file)
	}
	const source = read(root, "src/Toolbox/Speeches.ts")
	const arrays = [...source.matchAll(/export const (SPEECH_[A-Z_]+) = \[\n/g)].map((match) => match[1])
	assert.ok(arrays.length >= 10, arrays.join(", "))
	for (const name of arrays) {
		const lines = speechesOf(source, name)
		applyTicket(root, ticket({ type: "repliques", fichier: "src/Toolbox/Speeches.ts", tableau: name, ajouter: ["Essai."], retirer: [lines[0]] }))
		assert.deepEqual(speechesOf(read(root, "src/Toolbox/Speeches.ts"), name), [...lines.slice(1), "Essai."], name)
	}
})

test("tickets: a speech ticket appends and removes exact lines, escapes quotes, and writes a valid commit", () => {
	const root = sandbox()
	const file = "src/Toolbox/Speeches.ts"
	const before = read(root, file)
	const lines = speechesOf(before, "SPEECH_ALCOLEEK_LIFE")
	const added = ["Il dit \"santé\" et boit \\ tout.", "Tournée de soins, c'est la maison qui offre."]
	const result = applyTicket(root, ticket({ type: "repliques", fichier: file, tableau: "SPEECH_ALCOLEEK_LIFE", ajouter: added, retirer: [lines[3]] }, 90))
	const after = read(root, file)
	assert.deepEqual(speechesOf(after, "SPEECH_ALCOLEEK_LIFE"), [...lines.slice(0, 3), ...lines.slice(4), ...added])
	assert.deepEqual(speechesOf(after, "SPEECH_LEEK_LIFE"), speechesOf(before, "SPEECH_LEEK_LIFE"))
	assert.equal(versionOf(after), versionOf(before) + 1)
	assert.ok(result.summary.endsWith(`+2 -1 (${lines.length} -> ${lines.length + 1} lignes)`), result.summary)
	assert.deepEqual(validateCommitMessage(result.message, result.files), [])
	assert.match(result.message, /Stratégie: aucun changement de comportement/)
	const refused = [
		{ tableau: "SPEECH_ALCOLEEK_LIFE", ajouter: [lines[0]] },
		{ tableau: "SPEECH_ALCOLEEK_LIFE", ajouter: ["deux\nlignes"] },
		{ tableau: "SPEECH_ALCOLEEK_LIFE", ajouter: ["x".repeat(201)] },
		{ tableau: "SPEECH_ALCOLEEK_LIFE", retirer: ["absente"] },
		{ tableau: "SPEECH_INCONNU", ajouter: ["Bonjour."] },
		{ tableau: "SPEECH_ALCOLEEK_LIFE" }
	]
	for (const change of refused) {
		assert.throws(() => applyTicket(root, ticket({ type: "repliques", fichier: file, ...change })), TicketError, JSON.stringify(change))
	}
	assert.throws(() => applyTicket(root, ticket({ type: "repliques", fichier: "src/Main/Kassbi_Book.ts", tableau: "SPEECH_ALCOLEEK_LIFE", ajouter: ["a"] })), TicketError)
	assert.equal(read(root, file), after)
	writeFileSync(join(root, file), before)
})

test("tickets: a speech ticket may give the final array (HQ's editor): reordered, added and removed lines; refused if the array changed since", () => {
	const root = sandbox()
	const file = "src/Toolbox/Speeches.ts"
	const lines = speechesOf(read(root, file), "SPEECH_PSYKEDELEEK_LIFE")
	const base = { type: "repliques", fichier: file, tableau: "SPEECH_PSYKEDELEEK_LIFE" }
	const final = [lines[2], lines[0], ...lines.slice(3), "Nouvelle ligne."]
	assert.throws(() => applyTicket(root, ticket({ ...base, lignes: final, avant: lines.slice(1) })), /a changé depuis la demande/)
	assert.throws(() => applyTicket(root, ticket({ ...base, lignes: final, ajouter: ["x"] })), TicketError)
	assert.throws(() => applyTicket(root, ticket({ ...base, lignes: [...final, lines[0]] })), /en double/)
	assert.deepEqual(applyTicket(root, ticket({ ...base, lignes: lines })).files, [])
	const result = applyTicket(root, ticket({ ...base, lignes: final, avant: lines }, 92))
	assert.deepEqual(speechesOf(read(root, file), "SPEECH_PSYKEDELEEK_LIFE"), final)
	assert.ok(result.summary.endsWith(`+1 -1 (${lines.length} -> ${lines.length} lignes)`), result.summary)
	assert.deepEqual(validateCommitMessage(result.message, result.files), [])
	const order = applyTicket(root, ticket({ ...base, lignes: [...final].reverse() }, 93))
	assert.match(order.message, /^Version: Répliques SPEECH_PSYKEDELEEK_LIFE : ordre changé \(/m)
})

/**
 * Traitement d'un ticket (`scripts/tickets/traitement.mjs`) sur un faux git et un faux GitHub. `failOn(method, path)` : l'appel rejette comme
 * `fetch` sur une coupure réseau (« fetch failed »), après ses essais.
 */
function harness({ failOn = () => false, pushFails = false } = {}) {
	const calls = { gh: [], run: [], logs: [] }
	const run = (command, args) => {
		calls.run.push(`${command} ${args.join(" ")}`)
		if (command === "git" && args[0] === "rev-parse") return args[1] === "--short" ? "abc1234\n" : "c0ffee\n"
		return ""
	}
	const push = () => {
		if (pushFails) throw new TicketError("`git push origin HEAD:Master` a échoué")
	}
	const gh = async (method, path, body) => {
		calls.gh.push({ method, path, body })
		if (failOn(method, path)) throw new TypeError("fetch failed")
		return null
	}
	const deps = {
		apply: () => ({ files: ["src/Main/Kassbi_Book.ts"], message: "feat(profil): Kassbi (#92)", summary: "profil de Kassbi" }), validate: () => [],
		run, push, gh, repo: "o/r", branch: "Master", footer: "", log: (line) => calls.logs.push(line)
	}
	return { calls, deps }
}

test("tickets: a network error on the report after the push is not a refusal: no 'Non appliqué', no label, the ticket stays open (ticket #92)", async () => {
	const { calls, deps } = harness({ failOn: (method, path) => method === "POST" && path.endsWith("/comments") })
	assert.equal(await processTicket({ number: 92 }, deps), "applied")
	assert.ok(calls.run.includes("git commit -q -F " + join(tmpdir(), "ticket-92.txt")))
	assert.ok(!calls.run.some((line) => line.startsWith("git reset")), "nothing is reset after the push")
	assert.ok(!calls.gh.some(({ path }) => path.endsWith("/labels")), "no failure label")
	assert.ok(!calls.gh.some(({ body }) => /Non appliqué/.test(body?.body ?? "")), "no refusal comment")
	assert.match(calls.gh[0].body.body, /^Appliqué : profil de Kassbi\.\n\nCommit abc1234 sur `Master`/)
	// Arrêt à la première erreur : le ticket reste ouvert, l'exécution suivante le ferme (« Déjà en place »).
	assert.ok(!calls.gh.some(({ method }) => method === "PATCH"))
	assert.equal(calls.logs.filter((line) => /^::warning::#92 : compte rendu sur GitHub incomplet \(fetch failed\)/.test(line)).length, 1)
})

test("tickets: a refused ticket goes back to the commit before it, comments and labels; a failed refusal report does not stop the run", async () => {
	const refused = harness({ pushFails: true })
	assert.equal(await processTicket({ number: 93 }, refused.deps), "refused")
	// Retour au commit d'avant le ticket, pas à HEAD : le commit local du ticket ne part pas avec le suivant.
	assert.ok(refused.calls.run.includes("git reset -q --hard c0ffee"))
	assert.match(refused.calls.gh[0].body.body, /^Non appliqué : `git push origin HEAD:Master` a échoué\n\nRien n'a été poussé\./)
	assert.deepEqual(refused.calls.gh[1], { method: "POST", path: "repos/o/r/issues/93/labels", body: { labels: [FAILED] } })

	const silent = harness({ pushFails: true, failOn: () => true })
	assert.equal(await processTicket({ number: 94 }, silent.deps), "refused")
	assert.equal(silent.calls.logs.filter((line) => /compte rendu sur GitHub incomplet/.test(line)).length, 1)
})

test("tickets: the GitHub client retries network errors, 5xx and 429 (3 attempts), never a 4xx", async () => {
	const answer = (status, json = null) => ({ ok: status < 400, status, text: async () => `status ${status}`, json: async () => json })
	const client = (replies) => {
		const seen = { calls: 0, waits: [] }
		const fetch = async () => {
			const reply = replies[seen.calls++]
			if (reply instanceof Error) throw reply
			return reply
		}
		return { seen, gh: githubClient({ token: "t", fetch, wait: async (ms) => { seen.waits.push(ms) } }) }
	}
	const flaky = client([new TypeError("fetch failed"), answer(502), answer(201, { id: 7 })])
	assert.deepEqual(await flaky.gh("POST", "repos/o/r/issues/1/comments", { body: "x" }), { id: 7 })
	assert.deepEqual(flaky.seen, { calls: 3, waits: [2000, 6000] })

	const limited = client([answer(429), answer(200, [])])
	assert.deepEqual(await limited.gh("GET", "repos/o/r/issues"), [])
	assert.equal(limited.seen.calls, 2)

	const invalid = client([answer(422), answer(201)])
	await assert.rejects(invalid.gh("POST", "repos/o/r/issues/1/labels", {}), (error) => error instanceof GitHubError && error.status === 422)
	assert.equal(invalid.seen.calls, 1)

	const down = client([new TypeError("fetch failed"), new TypeError("fetch failed"), new TypeError("fetch failed"), answer(201)])
	await assert.rejects(down.gh("POST", "repos/o/r/issues/1/comments", {}), /fetch failed/)
	assert.equal(down.seen.calls, 3)

	const gone = client([answer(404)])
	assert.equal(await gone.gh("DELETE", "repos/o/r/issues/1/labels/x"), null)
})

// Déploiement des tickets appliqués quand HQ est le déployeur (`deploiement.mjs`) : HQ répond qui déploie ; aucun repli sur le workflow.
const SHA = "c".repeat(40)
const TOKEN = "secret-hq-token"
function hq(replies) {
	const seen = { requests: [], waits: [], logs: [], dispatched: [] }
	const fetch = async (url, init) => {
		seen.requests.push({ url, init })
		const reply = replies[Math.min(seen.requests.length, replies.length) - 1]
		if (reply instanceof Error) throw reply
		const [status, body] = reply
		return new Response(typeof body === "string" ? body : JSON.stringify(body), { status })
	}
	const options = {
		token: TOKEN, commit: SHA, tickets: [12, 13], fetch, wait: async (ms) => { seen.waits.push(ms) }, log: (line) => seen.logs.push(line),
		dispatch: async (tickets) => { seen.dispatched.push(tickets) },
	}
	return { seen, options }
}
const neverLogsToken = (seen) => assert.ok(!seen.logs.some((line) => line.includes(TOKEN)))

test("tickets: without HQ_TICKET_DEPLOY_TOKEN the deployment workflow is dispatched as before, with the ticket numbers, and HQ is not called", async () => {
	for (const token of [undefined, "", "  "]) {
		const { seen, options } = hq([[500, {}]])
		assert.equal(await deployTickets({ ...options, token }), "workflow")
		assert.deepEqual([seen.requests.length, seen.dispatched], [0, [[12, 13]]])
	}
})

test("tickets: HQ answers who deploys: mode workflow dispatches the workflow, mode hq queues an HQ deployment and dispatches nothing", async () => {
	const workflow = hq([[200, { mode: "workflow" }]])
	assert.equal(await deployTickets(workflow.options), "workflow")
	assert.deepEqual(workflow.seen.dispatched, [[12, 13]])
	const [{ url, init }] = workflow.seen.requests
	assert.equal(url, `${HQ_BASE_URL}/api/ticket-deploy`)
	assert.equal(init.method, "POST")
	assert.equal(init.headers.Authorization, `Bearer ${TOKEN}`)
	assert.deepEqual(JSON.parse(init.body), { commit: SHA, tickets: [12, 13] })

	const viaHq = hq([[200, { mode: "hq", deploymentId: "dep-7", numero: 42 }]])
	assert.equal(await deployTickets({ ...viaHq.options, baseUrl: "http://localhost:5001/" }), "hq")
	assert.equal(viaHq.seen.requests[0].url, "http://localhost:5001/api/ticket-deploy")
	assert.deepEqual(viaHq.seen.dispatched, [])
	assert.ok(viaHq.seen.logs.some((line) => /déploiement HQ dep-7 mis en file, version 42/.test(line)))
	neverLogsToken(viaHq.seen)
})

test("tickets: HQ's 422 'en cours' and 409 are retried every 30 s for 10 min at most, then fail without falling back to the workflow", async () => {
	const pending = hq([[422, { error: "Contrôles du commit en cours" }], [409, { error: "Déploiement déjà en cours" }], [200, { mode: "hq", deploymentId: "d", numero: 3 }]])
	assert.equal(await deployTickets(pending.options), "hq")
	assert.deepEqual(pending.seen.waits, [30_000, 30_000])

	const stuck = hq([[409, { error: "Déploiement déjà en cours" }]])
	await assert.rejects(deployTickets(stuck.options), (error) => error instanceof TicketDeployError && /toujours 409 après 10 min/.test(error.message)
		&& /écran Déploiement de HQ/.test(error.message) && !error.message.includes(TOKEN))
	assert.equal(stuck.seen.waits.reduce((sum, ms) => sum + ms, 0), 600_000)
	assert.equal(stuck.seen.requests.length, 21)
	assert.deepEqual(stuck.seen.dispatched, [])
	neverLogsToken(stuck.seen)
})

test("tickets: any other HQ answer (422, 401, 5xx, unknown body, network failure) is an error, never a workflow dispatch", async () => {
	for (const reply of [[422, { error: "commit inconnu" }], [401, { error: "jeton refusé" }], [500, "boom"], [503, {}], [200, { mode: "?" }], new TypeError("fetch failed")]) {
		const { seen, options } = hq([reply])
		await assert.rejects(deployTickets(options), TicketDeployError, JSON.stringify(reply))
		assert.deepEqual([seen.requests.length, seen.waits, seen.dispatched], [1, [], []], JSON.stringify(reply))
	}
	await assert.rejects(requestTicketDeploy({ ...hq([]).options, commit: "abc" }), /commit invalide/)
})
