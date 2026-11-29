import assert from "node:assert/strict"
import test from "node:test"
import { installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
const roles = await import("../dist/Team/TeamRoles.js")
const summoning = await import("../dist/Team/BulbSummoning.js")
const bulbTurn = await import("../dist/Team/BulbTurn.js")
const orders = await import("../dist/Team/TeamOrders.js")
const kassbi = await import("../dist/Main/Kassbi_Book.js")

const member = (id, name, { alive = true, summon = false } = {}) => ({ id, name, alive, summon })

test("leader: Kassbi first, then lowest id; the dead and bulbs never lead", () => {
	const team = [member(7, "Sub"), member(5, "Kassbi"), member(9, "Bulb", { summon: true })]
	assert.equal(roles.electLeader(team), 5)
	assert.equal(roles.electLeader([member(7, "Sub"), member(5, "Kassbi", { alive: false }), member(9, "Bulb", { summon: true })]), 7)
	assert.equal(roles.electLeader([member(8, "B"), member(3, "A")]), 3)
	assert.equal(roles.electLeader([member(5, "Kassbi", { alive: false }), member(9, "Bulb", { summon: true })]), null)
})

test("role: leader, follower or bulb; succession changes the roles of the survivors", () => {
	const alive = [member(5, "Kassbi"), member(7, "Sub"), member(9, "Bulb", { summon: true })]
	assert.deepEqual([5, 7, 9].map((id) => roles.roleOf(id, alive)), ["leader", "follower", "bulb"])
	const afterDeath = [member(5, "Kassbi", { alive: false }), member(7, "Sub"), member(9, "Bulb", { summon: true })]
	assert.deepEqual([7, 9].map((id) => roles.roleOf(id, afterDeath)), ["leader", "bulb"])
})

test("observeLeader logs the succession once, when the leader changes", () => {
	const lines = []
	const original = console.log
	console.log = (...args) => lines.push(args.join(" "))
	try {
		roles.observeLeader([member(5, "Kassbi"), member(7, "Sub")])
		roles.observeLeader([member(5, "Kassbi"), member(7, "Sub")])
		roles.observeLeader([member(5, "Kassbi", { alive: false }), member(7, "Sub")])
		roles.observeLeader([member(5, "Kassbi", { alive: false }), member(7, "Sub")])
	} finally {
		console.log = original
	}
	assert.equal(lines.filter((text) => text.includes("succession: leader #5 -> #7")).length, 1)
})

const bulbChip = (overrides = {}) => ({
	id: 200, name: "puny_bulb", cost: 2, cooldown: 0, currentCooldown: 0, minRange: 1, maxRange: 3, needsLos: false,
	features: [{ type: 14, minValue: 0, maxValue: 0 }], ...overrides
})

test("summon cell: free, in range, closest to the enemy", () => {
	const world = makeTurnWorld({ turnNumber: 2, enemyAt: [10, 5] })
	const cell = summoning.summonCell(world.me, bulbChip(), [world.enemy])
	assert.deepEqual([cell.x, cell.y], [8, 5])
})

test("no summon chip: no API call, no action", () => {
	const world = makeTurnWorld({ turnNumber: 2 })
	assert.equal(summoning.summonBulbIfSpare(world.me), false)
	assert.equal(world.calls.allies, 0)
})

test("summon chip is skipped when not ready or too expensive", () => {
	const world = makeTurnWorld({ turnNumber: 2 })
	world.me.chips = [bulbChip({ currentCooldown: 1 }), bulbChip({ cost: 11 })]
	assert.equal(summoning.readySummonChip(world.me), null)
})

test("turn: the summon comes after the plan and uses only spare PT", () => {
	const world = makeTurnWorld({ turnNumber: 5 })
	world.me.chips = [bulbChip()]
	world.me.summon = (chip, cell, ai) => { assert.equal(typeof ai, "function"); world.actions.push(`summon:${cell.x},${cell.y}`); world.me.tp -= chip.cost; return 1 }
	kassbi.turn()
	assert.deepEqual(world.actions.filter((a) => a === "shoot").length, 2)
	assert.equal(world.actions.at(-1), "summon:8,5")
})

const bulbWorld = (options = {}) => {
	const world = makeTurnWorld({
		turnNumber: 2, meName: "Bulb", allyAt: [5, 9],
		ally: { id: 0, name: "Kassbi", life: 300, summon: false, weapons: [], chips: [], effects: [], launchedEffects: [] }, ...options
	})
	world.me.summon = true
	world.me.id = 9
	return world
}

test("bulb: strikes the enemy in range without moving", () => {
	const world = bulbWorld()
	bulbTurn.playBulbTurn()
	assert.deepEqual(world.actions, ["shoot", "shoot"])
	assert.equal(roles.roleOf(world.me.id, roles.teamMembers()), "bulb")
})

test("bulb: approaches when the enemy is out of range", () => {
	const world = bulbWorld({ enemyAt: [7, 5] })
	world.me.weapon = { ...world.me.weapon, minRange: 1, maxRange: 1 }
	bulbTurn.playBulbTurn()
	assert.equal(world.actions[0], "move")
})

test("bulb focus: the enemy closest to the leader, lowest id on a tie", () => {
	const near = { id: 4, cell: { x: 3, y: 3 } }
	const far = { id: 2, cell: { x: 9, y: 9 } }
	const tie = { id: 1, cell: { x: 3, y: 3 } }
	assert.equal(bulbTurn.focusEnemy({ x: 3, y: 4 }, [far, near]).id, 4)
	assert.equal(bulbTurn.focusEnemy({ x: 3, y: 4 }, [near, tie]).id, 1)
	assert.equal(bulbTurn.focusEnemy({ x: 3, y: 4 }, []), null)
})

test("leader with a summon chip sends its target by message at the end of the turn", () => {
	const world = makeTurnWorld({ turnNumber: 6 })
	world.me.chips = [bulbChip()]
	const sent = []
	world.me.sendAll = (type, params) => { sent.push([type, params]); return true }
	kassbi.turn()
	assert.deepEqual(sent, [[2, world.enemy.id]])
})

test("no summon chip: no message", () => {
	const world = makeTurnWorld({ turnNumber: 6 })
	const sent = []
	world.me.sendAll = (type, params) => { sent.push([type, params]) }
	kassbi.turn()
	assert.deepEqual(sent, [])
})

test("order: last attack message of the leader only, array or object form, missing API tolerated", () => {
	const me = { getMessages: () => [[5, 2, [7]], [9, 2, 8], [5, 1, 3], { author: { id: 5 }, type: 2, params: 6 }] }
	assert.equal(orders.readAttackOrder(me, 5), 6)
	assert.equal(orders.readAttackOrder(me, 9), 8)
	assert.equal(orders.readAttackOrder(me, 4), null)
	assert.equal(orders.readAttackOrder({}, 5), null)
	assert.equal(orders.sendAttackOrder({}, 3), false)
})

test("bulb target: the leader's order, else the closest-to-leader fallback", () => {
	const near = { id: 4, cell: { x: 3, y: 3 } }
	const far = { id: 2, cell: { x: 9, y: 9 } }
	const withOrder = { getMessages: () => [[5, 2, 2]] }
	assert.equal(bulbTurn.bulbTarget(withOrder, 5, { x: 3, y: 4 }, [near, far]).id, 2)
	const deadOrder = { getMessages: () => [[5, 2, 99]] }
	assert.equal(bulbTurn.bulbTarget(deadOrder, 5, { x: 3, y: 4 }, [near, far]).id, 4)
	assert.equal(bulbTurn.bulbTarget({}, 5, { x: 3, y: 4 }, [near, far]).id, 4)
})
