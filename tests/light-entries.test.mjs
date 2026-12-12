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
	const source = readFileSync(new URL("GrosPoivreau.js", DIST), "utf8")
	assert.ok(source.includes('import("../Main/GrosPoivreau_Book.js")'))
	// Même code, livre remplacé par un témoin : on vérifie l'enchaînement sans charger le vrai livre ni le jeu.
	const stub = `data:text/javascript,${encodeURIComponent("export function turn() { globalThis.__lightEntryCalls.push('turn') }")}`
	globalThis.__lightEntryCalls = calls
	const entry = await import(`data:text/javascript,${encodeURIComponent(source.replace('"../Main/GrosPoivreau_Book.js"', JSON.stringify(stub)))}`)
	entry.turn()
	entry.turn() // pendant le chargement : rien de plus, pas de second import
	await new Promise((resolve) => setTimeout(resolve, 50))
	assert.deepEqual(calls, ["turn"])
	entry.turn()
	assert.deepEqual(calls, ["turn", "turn"])
	delete globalThis.__lightEntryCalls
})

// Entrée de Kassbi : même enchaînement, plus le hook `beforeFight()` et la mémoire des mages. Le livre et le logger sont remplacés par des
// témoins ; `Registers` et `Fight` par des objets factices.
async function kassbiEntry(registers, enemies, setLoadout) {
	const said = []
	globalThis.__kassbiEntry = { said, turns: 0 }
	const data = (code) => `data:text/javascript,${encodeURIComponent(code)}`
	const book = data("export function turn() { globalThis.__kassbiEntry.turns++ }")
	const logger = data("export const LOG_CONTEXT = { SYSTEM: 'system' }; export function log(text) { globalThis.__kassbiEntry.said.push(text) }")
	const source = readFileSync(new URL("Kassbi.js", DIST), "utf8")
		.replace('"../Main/Kassbi_Book.js"', JSON.stringify(book))
		.replace('"../Toolbox/Logger.js"', JSON.stringify(logger))
	globalThis.Registers = { get: (name) => registers[name] ?? null, set: (name, value) => { registers[name] = value; return true } }
	globalThis.Fight = { me: { name: "Kassbi", setLoadout }, getEnemies: () => enemies }
	const entry = await import(`${data(source)}#${Math.random()}`)
	return { entry, said, state: globalThis.__kassbiEntry, settle: () => new Promise((resolve) => setTimeout(resolve, 50)) }
}

test("Kassbi : un mage noté au tour 1 déclenche l'équipement anti-mage au combat suivant", async () => {
	const registers = {}
	const mage = { name: "Stockholm", leekID: 77, magic: 340, summoned: false }
	const brute = { name: "Darcia", leekID: 78, magic: 149, summoned: false }
	const bulb = { name: "puny_bulb", leekID: 0, magic: 400, summoned: true }
	const calls = []
	const first = await kassbiEntry(registers, [mage, brute, bulb], (name, stats) => { calls.push([name, stats]); return true })
	first.entry.beforeFight()
	assert.deepEqual(calls, [], "registre vide : aucun équipement")
	first.entry.turn()
	await first.settle()
	assert.equal(first.state.turns, 1)
	assert.equal(registers.mages, "77")
	assert.deepEqual(first.said, ["[Mages] +Stockholm"])
	first.entry.turn()
	assert.equal(first.state.turns, 2)
	assert.equal(registers.mages, "77", "noté une seule fois")

	// Combat suivant : ennemis masqués pendant le hook (magie illisible), id lisible.
	const second = await kassbiEntry(registers, [{ name: "Stockholm", leekID: 77, summoned: false }], (name, stats) => { calls.push([name, stats]); return true })
	second.entry.beforeFight()
	assert.deepEqual(calls, [["Anti_Mage_Kassbi", false]])
	second.entry.turn()
	await second.settle()
	assert.deepEqual(second.said, ["[Loadout] Anti_Mage_Kassbi: Stockholm known -> applied"])

	// Ancien registre « foes » (version 50) : entrée de type M reconnue, les autres types non ; id 7 ne doit pas matcher 77.
	const third = await kassbiEntry({ foes: "12:F:1.0.0:0.0.0,77:M:0.1.0:1.0.0" }, [{ name: "X", leekID: 7, summoned: false }, { name: "Y", leekID: 12, summoned: false }], () => { calls.push("non"); return true })
	third.entry.beforeFight()
	assert.equal(calls.length, 1)
	delete globalThis.__kassbiEntry
	delete globalThis.Registers
	delete globalThis.Fight
})

test("Kassbi : le hook ne lève jamais, même si le jeu refuse ou lève", async () => {
	const refused = await kassbiEntry({ mages: "77" }, [{ name: "Stockholm", leekID: 77, summoned: false }], () => false)
	refused.entry.beforeFight()
	refused.entry.turn()
	await refused.settle()
	assert.deepEqual(refused.said, ["[Loadout] Anti_Mage_Kassbi: Stockholm known -> refused"])
	const thrown = await kassbiEntry({ mages: "77" }, [{ name: "Stockholm", leekID: 77, summoned: false }], () => { throw new Error("boom") })
	assert.doesNotThrow(() => thrown.entry.beforeFight())
	delete globalThis.__kassbiEntry
	delete globalThis.Registers
	delete globalThis.Fight
})
