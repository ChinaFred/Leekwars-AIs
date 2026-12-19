import assert from "node:assert/strict"
import test from "node:test"

import { installGlobals } from "./helpers/turn-world.mjs"

// Manche Éleveur du tournoi d'IA (19 décembre 2026, poireaux imposés niveau 254, 9 à 14 cœurs, 17 à 20 puces) : la carte de danger prenait
// 2 à 5 M sur 11 M, le livre ne rendait aucun plan à 70 % des tours de l'agile, puis était sauté aux tours suivants, et le plan B soignait.
installGlobals()
const { OPS_BUDGET } = await import("../dist/Toolbox/Budgets.js")
const { tournamentCeiling } = await import("../dist/Classes/Context/EnemyMemory.js")
const { BookStarvation, bookSkips } = await import("../dist/Brain/BookStarvation.js")

const inContext = (context, run) => {
	const saved = { context: Fight.context, Context: Fight.Context }
	try {
		Fight.context = context
		Fight.Context = { GARDEN: 2, AI_TOURNAMENT: 4 }
		return run()
	} finally {
		Fight.context = saved.context
		Fight.Context = saved.Context
	}
}

test("AI tournament: the turn's danger map stops at 30 % of the operations, elsewhere at the usual ceiling", () => {
	assert.equal(OPS_BUDGET.THREAT_MAP_AI_TOURNAMENT, 0.30)
	assert.ok(OPS_BUDGET.THREAT_MAP_AI_TOURNAMENT < OPS_BUDGET.THREAT_MAP)
	assert.deepEqual(inContext(4, () => tournamentCeiling()), { ceilingFraction: 0.30 })
	assert.deepEqual(inContext(2, () => tournamentCeiling()), {}, "garden: the map keeps its own ceiling")
})

test("AI tournament: the book is never skipped after a try without a plan; elsewhere the starvation rule holds", () => {
	const starvation = new BookStarvation()
	starvation.record(1_000_000, 4, false, true)
	assert.equal(bookSkips(starvation, 1_000_000, 4, false), true, "garden: skipped while its room has not grown")
	assert.equal(bookSkips(starvation, 1_000_000, 4, true), false, "AI tournament: tried every turn")
})
