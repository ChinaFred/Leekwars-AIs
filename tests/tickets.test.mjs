import assert from "node:assert/strict"
import { cpSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"

import { validateCommitMessage } from "../scripts/check-commit-message.mjs"
import { TicketError, applyTicket, blockOf } from "../scripts/tickets/ticket.mjs"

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
