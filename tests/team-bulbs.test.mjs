import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
const roles = await import("../dist/Team/TeamRoles.js")
const summoning = await import("../dist/Team/BulbSummoning.js")
const bulbTurn = await import("../dist/Team/BulbTurn.js")
const orders = await import("../dist/Team/TeamOrders.js")
const kassbi = await import("../dist/Main/Kassbi_Book.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")

/** Profil kamikaze des bulbes, comme dans `Main/Kassbi_Book.ts`. */
const bulbProfile = new LeekProfile({ attack: 1, kill: 0.5, defense: 0, shield: 0, selfHeal: 0, allyHeal: 1, progress: 1.25, survival: 0 })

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
	assert.equal(summoning.summonBulbIfSpare(world.me, bulbProfile), false)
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
	world.me.summon = (chip, cell) => { world.actions.push(`summon:${cell.x},${cell.y}`); world.me.tp -= chip.cost; return 1 }
	kassbi.turn()
	assert.deepEqual(world.actions.filter((a) => a === "shoot").length, 2)
	assert.equal(world.actions.at(-1), "summon:8,5")
})

// Contrat du moteur (`ChipClass.summon`, leek-wars-generator ; doc officielle `summon(chip, cell, callback, name?)`) : sans fonction
// d'IA du bulbe, -1 (combats 55082099 à 55082504 : 65 invocations sur 65 à -1, Kassbi n'a jamais eu de bulbe).
const engineSummon = (world, code = 1) => (chip, cell, callback) => {
	if (typeof callback !== "function") return -1
	if (code > 0) { world.actions.push(`summon:${cell.x},${cell.y}`); world.me.tp -= chip.cost; world.bulbAI = callback }
	return code
}

test("summon passes the bulb AI to the engine; a refusal logs its return code", () => {
	let world = makeTurnWorld({ turnNumber: 2 })
	world.me.chips = [bulbChip()]
	world.me.summon = engineSummon(world)
	assert.equal(summoning.summonBulbIfSpare(world.me, bulbProfile), true)
	assert.deepEqual(world.actions, ["summon:8,5"])
	assert.equal(typeof world.bulbAI, "function", "the bulb plays playBulbTurn (with the bulb profile) at each of its turns")
	world = makeTurnWorld({ turnNumber: 2 })
	world.me.chips = [bulbChip()]
	world.me.summon = engineSummon(world, -5)
	let result
	const lines = captureLines(() => { result = summoning.summonBulbIfSpare(world.me, bulbProfile) })
	assert.equal(result, false)
	assert.ok(lines.some((line) => line.includes("[Team] summon failed: puny_bulb on (8,5) -> -5 TOO_MANY_SUMMONS")), lines.join("\n"))
})

/** Équipe avec `living` bulbes vivants et `dead` bulbes morts ; `Fight.SUMMON_LIMIT = limit`, absent si `limit` n'est pas donné. */
const worldWithBulbs = ({ living, dead = 0, limit }) => {
	const world = makeTurnWorld({ turnNumber: 2 })
	world.me.chips = [bulbChip()]
	world.me.summon = engineSummon(world)
	const bulb = (i, life) => ({ id: 20 + i, name: "puny_bulb", life, summoned: true })
	const bulbs = Array.from({ length: living + dead }, (_, i) => bulb(i, i < living ? 91 : 0))
	const allies = Fight.getAllies
	Fight.getAllies = () => [...allies(), ...bulbs]
	if (limit !== undefined) Fight.SUMMON_LIMIT = limit
	return world
}

// Limite du jeu (doc officielle : SUMMON_LIMIT = 8 invocations vivantes par équipe ; au-delà `summon` renvoie USE_TOO_MANY_SUMMONS).
// Avant : notre propre borne, 3 bulbes vivants au plus.
test("summon limit: the game's Fight.SUMMON_LIMIT on living summons of the team, 8 if absent", () => {
	let world = worldWithBulbs({ living: 3, limit: 8 })
	assert.equal(summoning.summonBulbIfSpare(world.me, bulbProfile), true, "3 living bulbs under a limit of 8: the summon is attempted")
	assert.deepEqual(world.actions, ["summon:8,5"])
	world = worldWithBulbs({ living: 8, limit: 8 })
	assert.equal(summoning.summonBulbIfSpare(world.me, bulbProfile), false, "SUMMON_LIMIT living bulbs: no summon")
	assert.deepEqual(world.actions, [])
	world = worldWithBulbs({ living: 7, dead: 1, limit: 8 })
	assert.equal(summoning.summonBulbIfSpare(world.me, bulbProfile), true, "a dead bulb does not count")
	world = worldWithBulbs({ living: 4, limit: 4 })
	assert.equal(summoning.summonBulbIfSpare(world.me, bulbProfile), false, "the value of Fight.SUMMON_LIMIT is the one read")
	world = worldWithBulbs({ living: 7 })
	assert.equal(summoning.SUMMON_LIMIT_FALLBACK, 8)
	assert.equal(summoning.summonLimit(), 8, "Fight.SUMMON_LIMIT absent: fallback 8")
	assert.equal(summoning.summonBulbIfSpare(world.me, bulbProfile), true)
	world = worldWithBulbs({ living: 8 })
	assert.equal(summoning.summonBulbIfSpare(world.me, bulbProfile), false)
	for (const invalid of [0, -1, 2.5, "8", Number.NaN]) {
		Fight.SUMMON_LIMIT = invalid
		assert.equal(summoning.summonLimit(), 8, `invalid Fight.SUMMON_LIMIT ${String(invalid)}: fallback 8`)
	}
})

test("summon detection: Entity.summoned, or instanceof Bulb; never the summon() method of Me", () => {
	const previous = globalThis.Bulb
	globalThis.Bulb = class {}
	try {
		const bulb = Object.assign(Object.create(globalThis.Bulb.prototype), { id: 9, name: "puny_bulb", life: 50 })
		const flagged = { id: 10, name: "puny_bulb", life: 50, summoned: true }
		const leek = { id: 3, name: "Kassbi", life: 300, summoned: false, summon() { return 1 } }
		assert.equal(roles.memberOf(bulb).summon, true)
		assert.equal(roles.memberOf(flagged).summon, true)
		assert.equal(roles.memberOf(leek).summon, false)
		assert.equal(roles.electLeader([roles.memberOf(bulb), roles.memberOf(flagged), roles.memberOf({ ...leek, id: 12, name: "Sub" })]), 12)
	} finally {
		globalThis.Bulb = previous
	}
})

const bulbWorld = (options = {}) => {
	const world = makeTurnWorld({
		turnNumber: 2, meName: "Bulb", allyAt: [5, 9],
		ally: { id: 0, name: "Kassbi", life: 300, summoned: false, weapons: [], chips: [], effects: [], launchedEffects: [] }, ...options
	})
	world.me.summoned = true
	world.me.id = 9
	return world
}

test("bulb: strikes the enemy in range without moving", () => {
	const world = bulbWorld()
	bulbTurn.playBulbTurn(bulbProfile)
	assert.deepEqual(world.actions, ["shoot", "shoot"])
	assert.equal(roles.roleOf(world.me.id, roles.teamMembers()), "bulb")
})

test("bulb: approaches when the enemy is out of range", () => {
	const world = bulbWorld({ enemyAt: [7, 5] })
	world.me.weapon = { ...world.me.weapon, minRange: 1, maxRange: 1 }
	bulbTurn.playBulbTurn(bulbProfile)
	assert.equal(world.actions[0], "move")
})

test("bulb focus: the enemy closest to the leader, lowest id on a tie", () => {
	const near = { id: 4, cell: { x: 3, y: 3 } }
	const far = { id: 2, cell: { x: 9, y: 9 } }
	const tie = { id: 1, cell: { x: 3, y: 3 } }
	assert.equal(orders.nearestTo({ x: 3, y: 4 }, [far, near]).id, 4)
	assert.equal(orders.nearestTo({ x: 3, y: 4 }, [near, tie]).id, 1)
	assert.equal(orders.nearestTo({ x: 3, y: 4 }, []), null)
})
