import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import test from "node:test"

// Entrées légères `Entry/<Nom>.ts` : le moteur charge l'entrée et ses imports statiques avant le combat dès qu'un fichier du compte
// nomme un hook (`tests/no-fight-hooks.test.mjs`). Une entrée légère ne doit donc avoir AUCUN import statique : le livre vient par import
// dynamique au premier tour, et son tour se joue dans la suite de cet import.
const SRC = new URL("../src/Entry/", import.meta.url)
const BOOKS = new URL("../src/Main/", import.meta.url)
const DIST = new URL("../dist/Entry/", import.meta.url)
const entries = readdirSync(SRC).filter((name) => name.endsWith(".ts"))

test("chaque livre de poireau a son entrée légère, sans import statique", () => {
	const books = readdirSync(BOOKS).filter((name) => name.endsWith("_Book.ts"))
	assert.deepEqual(entries.map((name) => name.replace(".ts", "")), books.map((name) => name.replace("_Book.ts", "")))
	for (const name of entries) {
		const source = readFileSync(new URL(name, SRC), "utf8")
		assert.ok(!/^\s*(import|export)\s[^(\n]*\bfrom\b/m.test(source), `${name} : import statique interdit`)
		assert.ok(!/^\s*import\s+["']/m.test(source), `${name} : import statique interdit`)
		assert.ok(source.includes(`import("../Main/${name.replace(".ts", "_Book.js")}")`), `${name} doit charger son propre livre`)
		assert.ok(existsSync(new URL(name.replace(".ts", ".js"), DIST)))
	}
})

test("une entrée légère joue le tour du livre dès le premier appel, puis directement", async () => {
	const calls = []
	const source = readFileSync(new URL("Kassbi.js", DIST), "utf8")
	assert.ok(source.includes('import("../Main/Kassbi_Book.js")'))
	// Même code, livre remplacé par un témoin : on vérifie l'enchaînement sans charger le vrai livre ni le jeu.
	const stub = `data:text/javascript,${encodeURIComponent("export function turn() { globalThis.__lightEntryCalls.push('turn') }")}`
	globalThis.__lightEntryCalls = calls
	const entry = await import(`data:text/javascript,${encodeURIComponent(source.replace('"../Main/Kassbi_Book.js"', JSON.stringify(stub)))}`)
	entry.turn()
	entry.turn() // pendant le chargement : rien de plus, pas de second import
	await new Promise((resolve) => setTimeout(resolve, 50))
	assert.deepEqual(calls, ["turn"])
	entry.turn()
	assert.deepEqual(calls, ["turn", "turn"])
	delete globalThis.__lightEntryCalls
})
