import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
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

/** Profil kamikaze des bulbes (`Main/Kassbi_Book.ts`) : soin des poireaux à 1, jamais de soin personnel. */
const KAMIKAZE = { attack: 1, kill: 0.5, defense: 0, shield: 0, selfHeal: 0, allyHeal: 1, progress: 1.25, survival: 0 }

// Les bulbes jouent le livre : soigner un poireau, se soigner ou frapper se décide par le score de leurs poids.
test("bulb: its plan heals a wounded allied leek when the heal is worth more than the shot it costs", () => {
	orders.resetTeamOrders()
	const world = bulbWorld({ ally: leek(0, "Kassbi", 100) })
	giveHeal(world)
	bulbTurn.playBulbTurn(new LeekProfile(KAMIKAZE))
	assert.deepEqual(world.actions, ["heal:0", "shoot"])
	assert.equal(world.ally.life, 130)
})

test("bulb: the kamikaze profile never heals itself; a profile with a self-heal weight does", () => {
	for (const [weights, expected] of [[KAMIKAZE, ["shoot", "shoot"]], [{ ...KAMIKAZE, selfHeal: 1 }, ["heal:9", "shoot"]]]) {
		orders.resetTeamOrders()
		const world = bulbWorld()
		world.me.life = 30
		giveHeal(world)
		bulbTurn.playBulbTurn(new LeekProfile(weights))
		assert.deepEqual(world.actions, expected, `selfHeal ${weights.selfHeal}`)
	}
})

test("bulb: its plan walks within reach of a wounded leek to heal it and still shoots", () => {
	orders.resetTeamOrders()
	const world = bulbWorld({ ally: leek(0, "Kassbi", 100), allyAt: [5, 0] })
	giveHeal(world)
	bulbTurn.playBulbTurn(new LeekProfile(KAMIKAZE))
	assert.equal(world.actions[0], "move")
	assert.ok(world.actions.includes("heal:0"), world.actions.join(","))
	assert.equal(world.ally.life, 130)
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
