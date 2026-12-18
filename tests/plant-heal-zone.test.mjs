import assert from "node:assert/strict"
import test from "node:test"

// Maïs (plante enracinée qui soigne) : son soin ne compte que si ma case finale est dans sa zone (rayon 3), et sa case d'invocation est
// choisie de préférence dans cette zone. Un bulbe qui marche (chétif) n'est pas touché.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { bulbWorthOf, summonValue, valueWeights } = await import("../dist/Classes/Plannification/BookSummonValue.js")
const { PLANT_ZONE, bulbModelOf, chooseSummonCell, inPlantZone, plantHeals } = await import("../dist/Classes/Plannification/BookSummon.js")
const { DEFAULT_PLAN_WEIGHTS, objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")

const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
const stats = (mp) => ({ 0: [100, 900], 1: [4, 6], 2: [mp, mp], 3: [0, 0], 4: [0, 0], 6: [0, 400], 12: [0, 0], 13: [0, 0] })
// Maïs officiel : 0 PM, Pop-corn (soin 35 à 45 sur sa zone, portée 0, recharge 3).
const corn = () => chip(164, "corn", 8, 8, [feature(14, 9, 9)], {
	minRange: 1, maxRange: 5, needsLos: true, bulbChips: [chip(447, "popcorn", 6, 3, [feature(2, 35, 45)], { maxRange: 0, area: 5 })], bulbStats: stats(0)
})
const walker = () => chip(73, "walking heal bulb", 8, 8, [feature(14, 9, 9)], {
	minRange: 1, maxRange: 5, needsLos: true, bulbChips: [chip(447, "popcorn", 6, 3, [feature(2, 35, 45)], { maxRange: 0, area: 5 })], bulbStats: stats(3)
})
const weights = valueWeights(objectiveOf(DEFAULT_PLAN_WEIGHTS))
const facts = { missing: 300, taken: 100, force: 160, boosted: 0, damage: 78 }
const at = (x, y) => ({ id: y * 100 + x, x, y })

test("plant: a rooted model with a pure heal is a healing plant, a walking one is not; zone radius 3", () => {
	assert.equal(PLANT_ZONE, 3)
	assert.equal(plantHeals(bulbModelOf(corn(), 86)), true)
	assert.equal(plantHeals(bulbModelOf(walker(), 86)), false)
	assert.equal(inPlantZone(at(0, 0), at(2, 1)), true)
	assert.equal(inPlantZone(at(0, 0), at(2, 2)), false)
})

test("plant value: its heal counts only when my final cell is in its zone", () => {
	const worth = bulbWorthOf(bulbModelOf(corn(), 86))
	assert.ok(worth.heal > 0, "popcorn is a heal")
	const inside = summonValue(worth, weights, facts)
	const outside = summonValue(worth, weights, { ...facts, outOfZone: true })
	assert.ok(inside.heal > 0)
	assert.equal(outside.heal, 0, "out of its zone: no heal")
	assert.ok(outside.total < inside.total)
})

test("plant cell: among safe cells, one whose zone holds my final cell comes before the one nearest the enemy", () => {
	const from = at(0, 0)
	const cells = [at(2, 0), at(5, 0)]
	const foes = [at(9, 0)]
	assert.equal(chooseSummonCell(cells, bulbModelOf(corn(), 86), foes, () => 0, () => true, from).x, 2, "corn: in my zone")
	assert.equal(chooseSummonCell(cells, bulbModelOf(walker(), 86), foes, () => 0, () => true, from).x, 5, "walking bulb: nearest to the enemy")
	assert.equal(chooseSummonCell(cells, bulbModelOf(corn(), 86), foes, (cell) => cell.x === 2 ? 1e9 : 0, () => true, from).x, 5,
		"the zone cell is lethal: safety first")
})
