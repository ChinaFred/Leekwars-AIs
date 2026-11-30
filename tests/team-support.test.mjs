import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const support = await import("../dist/Classes/Plannification/AllySupport.js")
const { playBookTurn } = await import("../dist/Brain/BookTurn.js")
const orders = await import("../dist/Team/TeamOrders.js")
const bulbTurn = await import("../dist/Team/BulbTurn.js")
const kassbi = await import("../dist/Main/Kassbi_Book.js")
const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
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
	world.me.summoned = true
	world.me.id = 9
	world.me.maxLife = 100
	world.me.life = 100
	return world
}

/** Profil kamikaze des bulbes (`Main/Kassbi_Book.ts`) : soin des poireaux à 1, jamais de soin personnel. */
const KAMIKAZE = { attack: 1, kill: 0.5, defense: 0, shield: 0, selfHeal: 0, allyHeal: 1, allyBoost: 1, progress: 1.25, survival: 0 }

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

// Un tour 1 fait du seul soutien d'un allié, lancé sans bouger, est exécuté : il n'est pas jeté comme « ne fait rien ».
test("bulb: a plan made of the leader's heal alone, cast without moving, is played and not dropped", () => {
	orders.resetTeamOrders()
	const world = bulbWorld({ ally: leek(0, "Kassbi", 210, 564), allyAt: [5, 7], enemyAt: [25, 5] })
	world.me.mp = 0
	giveHeal(world)
	const lines = captureLines(() => bulbTurn.playBulbTurn(new LeekProfile(BULB_WEIGHTS)))
	assert.deepEqual(world.actions, ["heal:0"])
	assert.ok(!lines.some((text) => text.includes("best sequence does nothing")), lines.join("\n"))
})

test("leek: with no MP and no shot in reach, the plan still heals the allied leek", () => {
	orders.resetTeamOrders()
	const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally: leek(4, "Sub", 100), allyAt: [5, 7], enemyAt: [25, 5] })
	world.me.mp = 0
	giveHeal(world)
	kassbi.turn()
	assert.deepEqual(world.actions, ["heal:4"])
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
	const bulb = { ...leek(7, "puny_bulb", 20, 100), summoned: true }
	const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally: bulb, allyAt: [5, 7] })
	giveHeal(world, healChip({ cost: 2 }))
	kassbi.turn()
	assert.deepEqual(world.actions, ["shoot", "shoot"])
})

// Boost d'un poireau allié : option du livre au tour 1, créditée par le gain de dégâts estimé de l'allié (`AllySupport.ts`).
const strengthChip = (overrides = {}) => ({
	id: 310, name: "protein", cost: 3, cooldown: 3, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: false,
	features: [{ type: 6, minValue: 80, maxValue: 80, turns: 3 }], ...overrides
})
const bigGun = { id: 91, name: "big gun", cost: 5, minRange: 1, maxRange: 7, needsLos: false, maxUses: 2, features: [{ type: 1, minValue: 50, maxValue: 50 }] }
const armedLeek = (id, name) => ({ ...leek(id, name, 300), tp: 10, strength: 100, agility: 0, weapons: [bigGun], weapon: bigGun })

test("ally boost value: the ally's extra damage per turn (best item, its PT) times the turns covered after this one", () => {
	support.resetAllyTp()
	const ally = armedLeek(4, "Sub")
	// 2 tirs de 50 x (1 + force/100) : 200 à 100 de force, 280 à 180 ; protein 3 tours -> 2 tours de l'allié couverts.
	assert.equal(support.allyTurnDamage(ally, 100, 10, 0), 200)
	const items = [{ chip: strengthChip(), stat: "strength", gain: 80, turns: 3, cost: 3 }]
	assert.equal(support.allyBoostValue(ally, items), 160)
	assert.equal(support.allyBoostValue({ ...ally, effects: [{ type: 6, turns: 1, value: 50 }] }, items), 0, "already boosted")
	assert.equal(support.allyBoostValue(ally, [{ ...items[0], turns: 1 }]), 0, "no turn of the ally covered")
})

/** Puce de boost utilisable : `canUseChip` (PT, recharge, portée), `useChip` (action `boost:#id`). */
function giveBoost(world, chip = strengthChip()) {
	const me = world.me
	me.chips = [...me.chips, chip]
	me.canUseChip = (candidate, target) => candidate.currentCooldown === 0 && candidate.cost <= me.tp &&
		distance(me.cell, target.cell) >= candidate.minRange && distance(me.cell, target.cell) <= candidate.maxRange
	me.useChip = (candidate, target) => {
		world.actions.push(`boost:${target.id}`)
		me.tp -= candidate.cost
		candidate.currentCooldown = candidate.cooldown
		return 1
	}
}

test("leek: the plan boosts an allied leek when allyBoost makes the ally's extra damage worth a shot; never with allyBoost 0", () => {
	for (const [allyBoost, boosted] of [[0, false], [2, true]]) {
		orders.resetTeamOrders()
		support.resetAllyTp()
		const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally: armedLeek(4, "Sub"), allyAt: [5, 7] })
		giveBoost(world)
		const lines = captureLines(() => playBookTurn(new LeekProfile({ allyBoost }), new LeekProfile(KAMIKAZE)))
		assert.equal(world.actions.includes("boost:4"), boosted, world.actions.join(","))
		assert.ok(world.actions.includes("shoot"))
		if (boosted) {
			assert.equal(world.actions[0], "boost:4", "cast before the shots")
			assert.match(chosenLine(lines), /ally boost:protein>#4 160\.0/)
		}
	}
})

test("bulb: the kamikaze profile boosts an allied leek rather than firing its second shot", () => {
	orders.resetTeamOrders()
	support.resetAllyTp()
	const world = bulbWorld({ ally: armedLeek(0, "Kassbi") })
	giveBoost(world)
	bulbTurn.playBulbTurn(new LeekProfile(KAMIKAZE))
	assert.deepEqual(world.actions, ["boost:0", "shoot"])
})
