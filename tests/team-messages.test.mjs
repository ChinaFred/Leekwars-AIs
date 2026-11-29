import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
const channel = await import("../dist/Team/TeamChannel.js")
const orders = await import("../dist/Team/TeamOrders.js")
const plans = await import("../dist/Team/TeamPlans.js")
const bulbTurn = await import("../dist/Team/BulbTurn.js")
const kassbi = await import("../dist/Main/Kassbi_Book.js")
const subordinate = await import("../dist/Main/Kassbi_Subordinate.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { LOG_CONTEXT, log, TEAM_MESSAGE_COLOR_RGB } = await import("../dist/Toolbox/Logger.js")

const messageLines = (lines) => lines.filter((text) => text.startsWith("[Team] message"))
const leaderAlly = () => ({ id: 0, name: "Kassbi", life: 300, maxLife: 300, weapons: [], chips: [], effects: [], launchedEffects: [] })

/** Canal simulé sur `globalThis` ; `reads` compte les appels à `getMessages`. */
function withChannel(inbox, run) {
	const counter = { reads: 0 }
	globalThis.sendAll = () => {}
	globalThis.getMessages = () => { counter.reads++; return inbox }
	try {
		return { result: run(), reads: counter.reads }
	} finally {
		delete globalThis.sendAll
		delete globalThis.getMessages
	}
}

/** Tour du subalterne (chef Kassbi #0) dans un monde neuf, avec `inbox` (null : pas de canal). */
function playSubordinate(inbox) {
	orders.resetTeamOrders()
	plans.resetTeamPlans()
	channel.resetTeamMessages()
	const world = makeTurnWorld({ turnNumber: 4, ally: leaderAlly(), allyAt: [2, 5] })
	if (inbox === null) return { world, lines: captureLines(subordinate.turn), reads: 0 }
	const { result, reads } = withChannel(inbox, () => captureLines(subordinate.turn))
	return { world, lines: result, reads }
}

test("follower: each received message is logged once (author, type, raw params), even though the turn reads them twice", () => {
	const inbox = [[0, 7, ["kassbi-orders-1", 4, 0, 2]], [5, 3, "hello"], { author: { id: 6 }, type: "x", params: [1] }]
	const { world, lines, reads } = playSubordinate(inbox)
	assert.deepEqual(messageLines(lines), [
		"[Team] message from #0 type 7: [\"kassbi-orders-1\",4,0,2]",
		"[Team] message from #5 type 3: \"hello\"",
		"[Team] message from #6 type ?: [1]"
	])
	assert.ok(reads >= 3, `journal + plan + order reads: ${reads}`)
	// Second passage dans le même tour (même entité) : aucune nouvelle ligne.
	const again = withChannel(inbox, () => captureLines(() => plans.followerPlanning(world.me, 0, null, false)))
	assert.deepEqual(messageLines(again.result), [])
})

test("follower: no channel gives one 'no message channel' line; a channel with nothing received gives none", () => {
	assert.deepEqual(messageLines(playSubordinate(null).lines), ["[Team] messages: no message channel"])
	assert.deepEqual(messageLines(playSubordinate([]).lines), [])
})

test("TEAM_MESSAGE off: no line and no extra read; the follower plays the same actions", () => {
	const inbox = [[0, 7, ["kassbi-orders-1", 4, 0, 2]]]
	const on = playSubordinate(inbox)
	const profile = new LeekProfile().showTeamMessages(false)
	try {
		const off = playSubordinate(inbox)
		assert.deepEqual(messageLines(off.lines), [])
		assert.equal(off.reads, on.reads - 1)
		assert.deepEqual(off.world.actions, on.world.actions)
		assert.equal(off.world.enemy.life, on.world.enemy.life)
	} finally {
		profile.showTeamMessages()
	}
})

test("bulb: the order and the plan read on the board are logged as the message would have carried them", () => {
	// Ordre seul sur le tableau (pas de plan) : `receiveOrders` le prend.
	orders.resetTeamOrders()
	plans.resetTeamPlans()
	channel.resetTeamMessages()
	const world = makeTurnWorld({ turnNumber: 2, meName: "Bulb", ally: leaderAlly(), allyAt: [9, 5] })
	world.me.summoned = true
	world.me.id = 9
	orders.publishOrders({ turn: 2, leader: 0, focus: world.enemy.id }, "leader plan")
	const lines = captureLines(() => bulbTurn.playBulbTurn(new LeekProfile({ defense: 0, selfHeal: 0, allyHeal: 1, survival: 0 })))
	assert.deepEqual(messageLines(lines), [
		"[Team] messages: no message channel",
		`[Team] message from #0 (board): ["kassbi-orders-1",2,0,${world.enemy.id}]`
	])
	// Plan posé par le chef pour son bulbe : `receivePlan` le prend sur le tableau.
	orders.resetTeamOrders()
	plans.resetTeamPlans()
	channel.resetTeamMessages()
	const bulb = { id: 9, name: "puny_bulb", level: 10, life: 100, maxLife: 100, mp: 3, tp: 10, strength: 0, agility: 0, wisdom: 0,
		science: 0, magic: 0, resistance: 0, chips: [], effects: [], launchedEffects: [], summoned: true }
	const team = makeTurnWorld({ turnNumber: 3, meName: "Kassbi", ally: bulb, allyAt: [5, 7] })
	bulb.weapon = { ...team.me.weapon }
	bulb.weapons = [bulb.weapon]
	captureLines(kassbi.turn)
	const read = messageLines(captureLines(() => plans.followerPlanning(bulb, team.me.id, null, true)))
	assert.equal(read.length, 2, read.join("\n"))
	assert.equal(read[0], "[Team] messages: no message channel")
	assert.ok(read[1].startsWith(`[Team] message from #${team.me.id} (board): ["kassbi-plan-1",3,${team.me.id},9,[5,7],${team.enemy.id},`), read[1])
})

test("TEAM_MESSAGE lines are dark green through Debug.log; an explicit color wins; no Color API: plain line, never lost", () => {
	const originalColor = globalThis.Color
	const originalDebug = globalThis.Debug
	const originalLog = console.log
	const seen = []
	globalThis.Color = { rgb: (red, green, blue) => (red << 16) | (green << 8) | blue }
	globalThis.Debug = { log: (...args) => { seen.push(["Debug.log", ...args]) } }
	console.log = (...args) => { seen.push(["log", ...args]) }
	try {
		assert.deepEqual([...TEAM_MESSAGE_COLOR_RGB], [0, 100, 0])
		log("[Team] message from #0 type 7: []", LOG_CONTEXT.TEAM_MESSAGE)
		log("explicit", LOG_CONTEXT.TEAM_MESSAGE, { color: 42 })
		log("plain", LOG_CONTEXT.STRATEGY)
		globalThis.Color = undefined
		log("no color api", LOG_CONTEXT.TEAM_MESSAGE)
	} finally {
		globalThis.Color = originalColor
		globalThis.Debug = originalDebug
		console.log = originalLog
	}
	assert.deepEqual(seen, [
		["Debug.log", "[Team] message from #0 type 7: []", (0 << 16) | (100 << 8) | 0],
		["Debug.log", "explicit", 42],
		["log", "plain"],
		["log", "no color api"]
	])
})
