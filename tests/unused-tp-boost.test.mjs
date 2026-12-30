import assert from "node:assert/strict"
import test from "node:test"

// Boost de PT inutile (30 décembre 2026). Combat 56819656, tour 2 : GrosPoivreau, hors de portée, lance l'Adrénaline seule (1 PT, +5 PT) puis
// garde 21 PT ; l'étape « Adrénaline sans tir » valait autant que « rien » et l'Adrénaline perdait sa recharge de 7 tours pour le contact.
// Une étape qui dépense au plus les PT de l'état n'a pas besoin du boost de PT : elle est retirée du puits.
const { dropUnusedTpBoosts } = await import("../dist/Classes/Plannification/BookBeam.js")

const ADRENALINE = { stat: "tp", gain: 5, turns: 1, cost: 1 }
const MOTIVATION = { stat: "tp", gain: 2, turns: 3, cost: 4 }
const step = (name, tpGain, tpUsed, boosts = tpGain > 0 ? [ADRENALINE] : []) => ({ name, tpGain, tpUsed, boosts })

test("a TP boost whose gained TP are not spent is dropped, the same step without it stays", () => {
	const sink = [step("adrenaline alone", 5, 1), step("nothing", 0, 0), step("adrenaline + 4 shots", 5, 22), step("shots", 0, 17)]
	dropUnusedTpBoosts(sink, 17)
	assert.deepEqual(sink.map((s) => s.name), ["nothing", "adrenaline + 4 shots", "shots"])
})

test("a TP boost that pays for part of the turn is kept", () => {
	const sink = [step("adrenaline + 18 TP", 5, 19)]
	dropUnusedTpBoosts(sink, 17)
	assert.equal(sink.length, 1)
})

test("if every step has an unused TP boost, the sink is left as it is", () => {
	const sink = [step("adrenaline alone", 5, 1)]
	dropUnusedTpBoosts(sink, 17)
	assert.equal(sink.length, 1)
})

test("a TP boost that lasts several turns may be cast without spending its TP now (later turns use them)", () => {
	const sink = [step("motivation alone", 2, 4, [MOTIVATION]), step("nothing", 0, 0)]
	dropUnusedTpBoosts(sink, 17)
	assert.equal(sink.length, 2)
})
