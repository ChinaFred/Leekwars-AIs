import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import test from "node:test"

// Entrées légères `Entry/<Nom>.ts` : dès qu'un fichier du compte nomme un hook, le moteur charge l'entrée de chaque poireau et ses
// imports statiques avant le combat, sous 5 s et sans opérations pour payer ce chargement (`tests/no-fight-hooks.test.mjs`). Une entrée
// n'a donc qu'un import statique, `LightEntry.ts`, lui-même sans import statique ; le livre vient par import dynamique au premier tour.
const SRC = new URL("../src/Entry/", import.meta.url)
const BOOKS = new URL("../src/Main/", import.meta.url)
const DIST = new URL("../dist/Entry/", import.meta.url)
const COMMON = "LightEntry.ts"
const entries = readdirSync(SRC).filter((name) => name.endsWith(".ts") && name !== COMMON)
const staticImports = (source) => [...source.matchAll(/^\s*(?:import|export)\s[^(\n]*?\bfrom\s+["']([^"']+)["']|^\s*import\s+["']([^"']+)["']/gm)].map((match) => match[1] ?? match[2])

test("chaque livre de poireau a son entrée légère, dont le seul import statique est LightEntry", () => {
	const books = readdirSync(BOOKS).filter((name) => name.endsWith("_Book.ts"))
	assert.deepEqual(entries.map((name) => name.replace(".ts", "")), books.map((name) => name.replace("_Book.ts", "")))
	assert.deepEqual(staticImports(readFileSync(new URL(COMMON, SRC), "utf8")), [], "LightEntry.ts : aucun import statique")
	for (const name of entries) {
		const source = readFileSync(new URL(name, SRC), "utf8")
		assert.deepEqual(staticImports(source), ["./LightEntry.js"], `${name} : seul import statique permis`)
		assert.ok(source.includes(`import("../Main/${name.replace(".ts", "_Book.js")}")`), `${name} doit charger son propre livre`)
		assert.ok(!/\b(beforeFight|afterFight)\b/.test(source), `${name} : aucun hook du jeu (retiré en version 57)`)
		assert.match(source, /export function turn\(\): void \{\n\tplayTurn\(/)
	}
})

// `LightEntry.js` avec le logger remplacé par un témoin ; `Registers` et `Fight` factices ; le livre est un témoin passé à `playTurn`.
async function lightEntry(registers, enemies, setLoadout, name = "Kassbi") {
	const state = { said: [], turns: 0, loads: 0 }
	globalThis.__lightEntry = state
	const data = (code) => `data:text/javascript,${encodeURIComponent(code)}`
	const logger = data("export const LOG_CONTEXT = { SYSTEM: 'system' }; export function log(text) { globalThis.__lightEntry.said.push(text) }")
	const source = readFileSync(new URL("LightEntry.js", DIST), "utf8")
	assert.ok(source.includes('"../Toolbox/Logger.js"'))
	globalThis.Registers = { get: (key) => registers[key] ?? null, set: (key, value) => { registers[key] = value; return true } }
	globalThis.Fight = { me: { name, setLoadout }, getEnemies: () => enemies }
	const module = await import(`${data(source.replace('"../Toolbox/Logger.js"', JSON.stringify(logger)))}#${Math.random()}`)
	const loadBook = () => { state.loads++; return Promise.resolve({ turn: () => { state.turns++ } }) }
	return { hook: module.applyMageLoadout, turn: () => module.playTurn(loadBook), state, settle: () => new Promise((resolve) => setTimeout(resolve, 50)) }
}

function cleanup() {
	delete globalThis.__lightEntry
	delete globalThis.Registers
	delete globalThis.Fight
}

test("le premier appel charge le livre une fois et joue son tour, les suivants le jouent directement", async () => {
	const entry = await lightEntry({}, [], () => true)
	entry.turn()
	entry.turn() // pendant le chargement : rien de plus, pas de second chargement
	await entry.settle()
	assert.deepEqual([entry.state.loads, entry.state.turns], [1, 1])
	entry.turn()
	assert.deepEqual([entry.state.loads, entry.state.turns], [1, 2])
	cleanup()
})

test("un mage noté au tour 1 déclenche l'équipement anti-mage du poireau au combat suivant", async () => {
	const registers = {}
	const mage = { name: "Stockholm", leekID: 77, magic: 340, summoned: false }
	const brute = { name: "Darcia", leekID: 78, magic: 149, summoned: false }
	const bulb = { name: "puny_bulb", leekID: 0, magic: 400, summoned: true }
	const calls = []
	const first = await lightEntry(registers, [mage, brute, bulb], (loadout, stats) => { calls.push([loadout, stats]); return true })
	first.hook()
	assert.deepEqual(calls, [], "registre vide : aucun équipement")
	first.turn()
	await first.settle()
	assert.equal(first.state.turns, 1)
	assert.equal(registers.mages, "77")
	assert.deepEqual(first.state.said, ["[Mages] +Stockholm"])
	first.turn()
	assert.equal(registers.mages, "77", "noté une seule fois")

	// Combat suivant : ennemis masqués pendant le hook (magie illisible), id lisible. L'équipement porte le nom du poireau.
	const second = await lightEntry(registers, [{ name: "Stockholm", leekID: 77, summoned: false }], (loadout, stats) => { calls.push([loadout, stats]); return true }, "GrosPoivreau")
	second.hook()
	assert.deepEqual(calls, [["Anti_Mage_GrosPoivreau", false]])
	second.turn()
	await second.settle()
	assert.deepEqual(second.state.said, ["[Loadout] Anti_Mage_GrosPoivreau: Stockholm known -> applied"])

	// Ancien registre « foes » (version 50) : entrée de type M reconnue, les autres types non ; l'id 7 ne doit pas matcher 77.
	const third = await lightEntry({ foes: "12:F:1.0.0:0.0.0,77:M:0.1.0:1.0.0" }, [{ name: "X", leekID: 7, summoned: false }, { name: "Y", leekID: 12, summoned: false }], () => { calls.push("non"); return true })
	third.hook()
	assert.equal(calls.length, 1)
	cleanup()
})

test("le hook ne lève jamais, même si le jeu refuse ou lève", async () => {
	const refused = await lightEntry({ mages: "77" }, [{ name: "Stockholm", leekID: 77, summoned: false }], () => false)
	refused.hook()
	refused.turn()
	await refused.settle()
	assert.deepEqual(refused.state.said, ["[Loadout] Anti_Mage_Kassbi: Stockholm known -> refused"])
	const thrown = await lightEntry({ mages: "77" }, [{ name: "Stockholm", leekID: 77, summoned: false }], () => { throw new Error("boom") })
	assert.doesNotThrow(() => thrown.hook())
	cleanup()
})
