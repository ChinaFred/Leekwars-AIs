import assert from "node:assert/strict"
import test from "node:test"
import { installGlobals } from "./helpers/turn-world.mjs"

installGlobals()
const { IdleTracker } = await import("../dist/Classes/Context/EnemyIdle.js")
const { leadOption } = await import("../dist/Brain/BookTurn.js")
const { DEFAULT_PLAN_WEIGHTS, objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")

// Ennemis inertes (`EnemyIdle.ts`). Combat 55760475 (nul) : Firenze91, IA en panne, reste 64 tours sur sa case sans rien lancer ; Opioleek,
// sous le profil de booster, s'arrête à 11 cases parce que l'approche coûte 52,5 de perte attendue. Échoue sans la règle : le facteur reste 1.
const foe = (over = {}) => ({ id: 1, cell: { x: 9, y: 0 }, life: 100, effects: [], ...over })
const me = (over = {}) => ({ id: 0, cell: { x: 2, y: 3 }, life: 100, effects: [], ...over })
const factors = (turns) => {
	const tracker = new IdleTracker()
	return turns.map(([enemies, mine], index) => { tracker.observe(index + 1, enemies, mine); return tracker.factor })
}

test("idle enemies: the expected loss keeps its price for 2 idle turns, half at the 3rd, free from the 4th", () => {
	const still = [[foe()], [me()]]
	assert.deepEqual(factors([still, still, still, still, still, still]), [1, 1, 1, 0.5, 0, 0])
	const tracker = new IdleTracker()
	for (let turn = 1; turn <= 5; turn++) { tracker.observe(turn, [foe()], [me()]); tracker.observe(turn, [foe({ cell: { x: 1, y: 1 } })], [me()]) }
	assert.equal(tracker.turns, 4, "one count per turn, the second call of a turn is ignored")
})

test("idle enemies: anything the enemy does brings the full price back", () => {
	const still = [[foe()], [me()]]
	const idle4 = [still, still, still, still, still]
	const last = (turn) => factors([...idle4, turn]).at(-1)
	assert.equal(last(still), 0)
	assert.equal(last([[foe({ cell: { x: 8, y: 0 } })], [me()]]), 1, "he moved")
	assert.equal(last([[foe({ life: 100 })], [me({ life: 60 })]]), 1, "he hit me")
	assert.equal(last([[foe()], [me(), { id: 5, cell: { x: 0, y: 0 }, life: 10 }]]), 0, "a new ally changes nothing")
	assert.equal(factors([...idle4.map(([e]) => [e, [me(), me({ id: 7 })]]), [[foe()], [me(), me({ id: 7, life: 40 })]]]).at(-1), 1, "he hit an ally or a bulb")
	assert.equal(factors([...idle4.map(([e]) => [e, [me(), me({ id: 7 })]]), [[foe()], [me()]]]).at(-1), 1, "one of mine died")
	assert.equal(factors([...idle4.map(() => [[foe({ life: 50 })], [me()]]), [[foe({ life: 70 })], [me()]]]).at(-1), 1, "he healed")
	assert.equal(last([[foe({ effects: [{}] })], [me()]]), 1, "he carries one more effect (shield, boost)")
	assert.equal(last([[foe({ life: 40 })], [me()]]), 0, "my own shots on him do not wake him")
	assert.equal(last([[foe(), foe({ id: 2 })], [me()]]), 1, "a new enemy (summon) starts at zero")
	assert.equal(factors([...idle4.map(() => [[foe(), foe({ id: 2, cell: { x: 5, y: 5 } })], [me()]]), [[foe(), foe({ id: 2, cell: { x: 5, y: 4 } })], [me()]]]).at(-1), 1,
		"the least idle living enemy decides")
	assert.equal(factors([[[], [me()]], [[], [me()]]]).at(-1), 1, "no enemy")
})

test("idle enemies: the factor multiplies the lead, with or without an ally, and only the price of the expected loss", () => {
	assert.deepEqual(leadOption(1, 1), {}, "nothing changes: no option")
	assert.deepEqual(leadOption(0.54, 1), { lead: 0.54 })
	assert.deepEqual(leadOption(1, 0.5), { lead: 0.5 }, "with a living ally (lead 1), idle enemies still lower the price")
	assert.deepEqual(leadOption(0.54, 0.5), { lead: 0.27 })
	assert.deepEqual(leadOption(1, 0), { lead: 0 })
	const full = objectiveOf(DEFAULT_PLAN_WEIGHTS), free = objectiveOf(DEFAULT_PLAN_WEIGHTS, undefined, undefined, undefined, leadOption(1, 0).lead)
	assert.equal(JSON.stringify(Object.keys(full)), JSON.stringify(Object.keys(free)))
})
