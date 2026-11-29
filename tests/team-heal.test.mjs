import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
const heal = await import("../dist/Team/TeamHeal.js")
const orders = await import("../dist/Team/TeamOrders.js")
const bulbTurn = await import("../dist/Team/BulbTurn.js")
const kassbi = await import("../dist/Main/Kassbi_Book.js")
const subordinate = await import("../dist/Main/Kassbi_Subordinate.js")

const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/** Puce de soin (effet HEAL = 2 dans `installGlobals`) : 30 PV en moyenne, portée 0 à 4. */
const healChip = (overrides = {}) => ({
	id: 300, name: "bandage", cost: 3, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: false,
	features: [{ type: 2, minValue: 25, maxValue: 35, turns: 0 }], ...overrides
})

/** Donne à `me` la puce de soin, avec `canUseChip` (PT, recharge, portée) et `useChip` (+30 PV, action `heal:#id`). */
function giveHeal(world, chip = healChip()) {
	const me = world.me
	me.chips = [...me.chips, chip]
	me.canUseChip = (candidate, target) => candidate.currentCooldown === 0 && candidate.cost <= me.tp &&
		distance(me.cell, target.cell) >= candidate.minRange && distance(me.cell, target.cell) <= candidate.maxRange
	me.useChip = (candidate, target) => {
		world.actions.push(`heal:${target.id}`)
		me.tp -= candidate.cost
		candidate.currentCooldown = candidate.cooldown
		target.life = Math.min(target.maxLife, target.life + 30)
		return 1
	}
	return chip
}

const leek = (id, name, life, maxLife = 300) => ({ id, name, life, maxLife, weapons: [], chips: [], effects: [], launchedEffects: [] })

const bulbWorld = (options = {}) => {
	const world = makeTurnWorld({ turnNumber: 2, meName: "Bulb", ally: leek(0, "Kassbi", 300), allyAt: [5, 7], ...options })
	world.me.summon = true
	world.me.id = 9
	world.me.maxLife = 100
	world.me.life = 100
	return world
}

test("patients: me and wounded allied leeks, lowest life fraction first; never another bulb, never the full or the dead", () => {
	const me = { id: 9, life: 50, maxLife: 100 }
	const allies = [
		{ id: 0, name: "Kassbi", life: 100, maxLife: 300 }, { id: 4, name: "Sub", life: 300, maxLife: 300 },
		{ id: 7, name: "bulb", life: 1, maxLife: 100, summon: true }, { id: 5, name: "Dead", life: 0, maxLife: 300 }
	]
	assert.deepEqual(heal.patientsOf(me, allies, true).map((p) => p.id), [0, 9])
	assert.deepEqual(heal.patientsOf(me, allies, false).map((p) => p.id), [0])
})

test("bulb: heals an urgent allied leek before attacking", () => {
	orders.resetTeamOrders()
	const world = bulbWorld({ ally: leek(0, "Kassbi", 100) })
	giveHeal(world)
	bulbTurn.playBulbTurn()
	assert.equal(world.actions[0], "heal:0")
	assert.ok(world.actions.includes("shoot"))
	assert.equal(world.ally.life, 130)
})

test("bulb: heals itself when it is the one in danger", () => {
	orders.resetTeamOrders()
	const world = bulbWorld()
	world.me.life = 30
	giveHeal(world)
	bulbTurn.playBulbTurn()
	assert.equal(world.actions[0], "heal:9")
})

test("bulb: walks toward an urgent leek out of range, then heals it", () => {
	orders.resetTeamOrders()
	const world = bulbWorld({ ally: leek(0, "Kassbi", 100), allyAt: [5, 0] })
	giveHeal(world)
	// Comme le jeu : `moveToward` avance de tous ses PM vers la cible (ici en ligne droite, colonne x = 5).
	world.me.moveToward = (target) => {
		const steps = Math.min(world.me.mp, distance(world.me.cell, target.cell) - 1)
		const to = world.cell(world.me.cell.x, world.me.cell.y - steps)
		world.me.cell.entity = null
		world.me.cell.empty = true
		to.entity = world.me
		to.empty = false
		world.me.cell = to
		world.me.mp -= steps
		world.actions.push("move")
		return steps
	}
	bulbTurn.playBulbTurn()
	assert.deepEqual(world.actions.slice(0, 2), ["move", "heal:0"])
})

test("bulb: spare PT after its strikes heal a wound worth the chip, not a scratch", () => {
	for (const [life, healed] of [[290, false], [250, true]]) {
		orders.resetTeamOrders()
		const world = bulbWorld({ ally: leek(0, "Kassbi", life) })
		world.me.tp = 11
		giveHeal(world)
		bulbTurn.playBulbTurn()
		assert.deepEqual(world.actions, healed ? ["shoot", "shoot", "heal:0"] : ["shoot", "shoot"], `ally at ${life}`)
	}
})

// Le soin d'un poireau allié est une option du livre (tour 1), notée par le même score que les tirs et que mon propre soin.
const chosenLine = (lines) => lines.find((text) => text.startsWith("[Book] chosen")) ?? ""

test("leader: the plan heals a wounded allied leek when its PT pay for both the heal and the shots", () => {
	orders.resetTeamOrders()
	const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally: leek(4, "Sub", 100), allyAt: [5, 7] })
	giveHeal(world, healChip({ cost: 2 }))
	const lines = captureLines(kassbi.turn)
	assert.deepEqual(world.actions, ["heal:4", "shoot", "shoot"])
	assert.equal(world.ally.life, 130)
	assert.match(chosenLine(lines), /ally heal:bandage>#4 30\.0/)
})

// Pas de seuil d'urgence : à 100/300, un soin (0,5 x 30) ne vaut pas le tir qu'il coûterait (22,5) : le plan garde ses deux tirs.
test("leader: the plan keeps its shots when the heal would cost one of them, whatever the ally's life", () => {
	orders.resetTeamOrders()
	const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally: leek(4, "Sub", 100), allyAt: [5, 7] })
	giveHeal(world)
	kassbi.turn()
	assert.deepEqual(world.actions, ["shoot", "shoot"])
})

test("leader: with no shot possible this turn, the plan heals the ally", () => {
	orders.resetTeamOrders()
	const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally: leek(4, "Sub", 100), allyAt: [5, 7], enemyAt: [25, 5] })
	giveHeal(world)
	kassbi.turn()
	assert.ok(world.actions.includes("heal:4"), world.actions.join(","))
	assert.ok(!world.actions.includes("shoot"))
})

test("follower: the plan heals the wounded leader", () => {
	orders.resetTeamOrders()
	const world = makeTurnWorld({ turnNumber: 4, ally: leek(0, "Kassbi", 100), allyAt: [5, 7] })
	giveHeal(world, healChip({ cost: 2 }))
	subordinate.turn()
	assert.deepEqual(world.actions, ["heal:0", "shoot", "shoot"])
})

test("leek: an allied bulb is not a patient of the plan", () => {
	orders.resetTeamOrders()
	const bulb = { ...leek(7, "puny_bulb", 20, 100), summon: true }
	const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally: bulb, allyAt: [5, 7] })
	giveHeal(world, healChip({ cost: 2 }))
	kassbi.turn()
	assert.deepEqual(world.actions, ["shoot", "shoot"])
})
