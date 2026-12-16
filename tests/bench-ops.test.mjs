import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { instrumentSource } from "../scripts/bench/instrument.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { phasesOf } from "../scripts/bench/ops.mjs"
import { createMeter } from "../scripts/bench/ops-model.mjs"
import { createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Banc de coût en opérations (`scripts/bench/ops.mjs`) : instrumenteur, compteur et facturation du simulacre de l'API. Ni réseau, ni
// cache : la table des coûts et celle des items sont fournies ici.
const importSource = (code) => import(`data:text/javascript,${encodeURIComponent(code)}`)

test("the instrumenter counts a known number of events and keeps the module's result", async () => {
	const code = "export function sum(n) { let s = 0; for (let i = 0; i < n; i++) s += i; return s }"
	const original = await importSource(code)
	const counted = await importSource(instrumentSource(code))
	globalThis.__J = { n: 0 }
	// `let s = 0` : 1 + 1 ; `for` : 1, `let i = 0` : 1, `i < n` : 3 par test (n + 1 tests), `i++` : 3, `s += i` : 4 par tour ;
	// `return s` : 1 + 1. Total : 9 + 10 × n.
	for (const n of [0, 4, 10]) {
		const before = globalThis.__J.n
		assert.equal(counted.sum(n), original.sum(n))
		assert.equal(globalThis.__J.n - before, 9 + 10 * n, `n = ${n}`)
	}
})

test("by function, the instrumenter counts the same events and gives each to the named function around it", async () => {
	const code = "export function sum(n) { let s = 0; for (let i = 0; i < n; i++) s += i; return s }\n" +
		"export const twice = (n) => { return 2 * sum(n) }\nexport class Box { size(n) { return twice(n) } }"
	globalThis.__J = { n: 0, c: {} }
	const counted = await importSource(instrumentSource(code, "Dir/Toy.js", { byFunction: true }))
	globalThis.__J = { n: 0, c: {} }
	assert.equal(new counted.Box().size(4), 12)
	// `sum(4)` : 9 + 10 × 4, comme sans attribution ; le reste à `twice` et à la méthode `size`.
	assert.equal(globalThis.__J.c["Toy:sum"], 49)
	assert.ok(globalThis.__J.c["Toy:twice"] > 0 && globalThis.__J.c["Toy:size"] > 0)
	assert.equal(Object.values(globalThis.__J.c).reduce((total, events) => total + events, 0), globalThis.__J.n)
})

test("the billed world charges each game call at its cost, and total = native + floor(0.6 × events)", () => {
	const fight = JSON.parse(readFileSync(new URL("./data/fight-55005067.json", import.meta.url), "utf8"))
	const spark = { id: 18, template: 9, name: "spark", cost: 3, cooldown: 0, min_range: 0, max_range: 10, launch_type: 7, area: 1, los: false,
		max_uses: 5, initial_cooldown: 0, team_cooldown: false, effects: [{ id: 1, value1: 8, value2: 8, turns: 0, targets: 31, modifiers: 0 }] }
	const replay = createReplay(fight, tablesFrom({ chips: { chips: { 18: spark } }, weapons: { weapons: {} }, summons: { summon_templates: {} } }))
	let turn = nextTurn(replay)
	while (turn.entity !== 0) turn = nextTurn(replay)
	const meter = createMeter({ getCellX: 5, getChipEffects: 125, getEntity: 5, getCell: 5, canUseChip: 45, getMessages: -1 })
	const log = console.log
	const world = installWorld(replay, () => {}, meter)
	console.log = log
	const seen = {}
	world.play(0, () => {
		const me = Fight.me, enemy = Fight.getAliveEnemies()[0]
		const chip = me.chips.find((item) => item.name === "spark")
		meter.active = true
		meter.reset()
		const cell = me.cell
		seen.me = meter.native
		cell.x; cell.x
		seen.coords = meter.native - seen.me
		chip.features
		seen.features = meter.native - seen.me - seen.coords
		// Ce que le simulacre lit pendant un appel (cases, portée, ligne de vue) est natif dans le moteur : seul l'appel est facturé.
		me.canUseChip(chip, enemy)
		Network.getMessages()
		meter.active = false
	})
	assert.deepEqual(seen, { me: 10, coords: 10, features: 125 }, "me.cell = getEntity + getCell; two cell.x = 2 × 5; features = 125")
	assert.equal(meter.native, 190, "canUseChip 45, getMessages (variable cost −1) 0")
	assert.deepEqual([...meter.unknown], [], "every game function called while the meter is active has a cost in the table")
	globalThis.__J.n = meter.js0 + 7
	assert.equal(meter.total(), 190 + Math.floor(0.6 * 7))
	assert.equal(meter.snapshot().families.coords, 10)
})

test("phases are read from the ops lines of a turn log", () => {
	const phases = phasesOf([
		"[Observe] ops: memory 1200, reachable 3400, threat 5600",
		"[Book] ops: prepare 44843, beam 2778504 (units are not ops), levels 1:1n/276627 (cand 52552, retreat 510, support 640, summon 163351, rest 1, LoS 23) 2:5n/859450! (cand 100703, retreat 48060, support 3520, LoS 53)",
		"[Book] planning ops: 2831302, plan found",
		"Operations: 2901301/3000000 (96.7%)"
	])
	assert.deepEqual(Object.fromEntries(phases), {
		"tour": 2901301, "planification": 2831302, "reste du tour": 69999, "observation : mémoire": 1200, "observation : zone": 3400,
		"observation : danger": 5600, "prepare": 44843, "niveau 1": 276627, "niveau 1 : cand": 52552, "niveau 1 : retreat": 510,
		"niveau 1 : support": 640, "niveau 1 : summon": 163351, "niveau 1 : rest": 1, "niveau 2": 859450, "niveau 2 : cand": 100703,
		"niveau 2 : retreat": 48060, "niveau 2 : support": 3520
	})
})
