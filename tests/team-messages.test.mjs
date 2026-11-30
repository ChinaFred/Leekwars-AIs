import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld, MESSAGE_TYPE, teamMessage, withNetwork } from "./helpers/turn-world.mjs"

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

/** Canal simulé (`Network`, `Message.Type`) ; `reads` compte les appels à `getMessages`. */
function withChannel(inbox, run) {
	let reads = 0
	const result = withNetwork({ inbox: () => { reads++; return inbox } }, run)
	return { result, reads }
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
	const inbox = [teamMessage(0, ["kassbi-orders-1", 4, 0, 2]), teamMessage(5, "hello", MESSAGE_TYPE.ATTACK), teamMessage(6, [1], "x")]
	const { world, lines, reads } = playSubordinate(inbox)
	assert.deepEqual(messageLines(lines), [
		`[Team] message from #0 type ${MESSAGE_TYPE.CUSTOM}: ["kassbi-orders-1",4,0,2]`,
		`[Team] message from #5 type ${MESSAGE_TYPE.ATTACK}: "hello"`,
		"[Team] message from #6 type ?: [1]"
	])
	assert.equal(reads, 3, `profiles + journal + order reads: ${reads}`)
	// Second passage dans le même tour (même entité) : aucune nouvelle ligne.
	const again = withChannel(inbox, () => captureLines(() => plans.followerPlanning(world.me, 0, null, false)))
	assert.deepEqual(messageLines(again.result), [])
})

test("follower: no channel gives one 'no message channel' line; a channel with nothing received gives none", () => {
	assert.deepEqual(messageLines(playSubordinate(null).lines), ["[Team] messages: no message channel"])
	assert.deepEqual(messageLines(playSubordinate([]).lines), [])
})

test("TEAM_MESSAGE off: no line and no extra read; the follower plays the same actions", () => {
	const inbox = [teamMessage(0, ["kassbi-orders-1", 4, 0, 2])]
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

// Fiche 304 (réécrit) : au tour d'un bulbe, seule reste la ligne de l'ordre lu sur le tableau. Le bulbe ne lit plus ses messages (ni plan
// du chef, ni journal `logTeamMessages` : sans canal, la ligne « no message channel » disparaît). Le plan posé sur le tableau par
// `planForAllies` (sans appelant depuis la fiche 304, retrait : fiche 305) reste journalisé quand `followerPlanning` le lit.
// Fiche 309 (réécrit) : le journal du tour d'un bulbe est réduit ; la ligne de l'ordre lu sur le tableau n'y est plus écrite, l'ordre
// se lit dans la cible de `[Team] bulb #… focus #…`. Hors d'un tour de bulbe, la ligne du tableau reste.
test("bulb: the order read on the board is used (focus of the [Team] bulb line), its board line is no longer written; a plan read on the board too", () => {
	// Ordre seul sur le tableau : `receiveOrders` le prend.
	orders.resetTeamOrders()
	plans.resetTeamPlans()
	channel.resetTeamMessages()
	const world = makeTurnWorld({ turnNumber: 2, meName: "Bulb", ally: leaderAlly(), allyAt: [9, 5] })
	world.me.summoned = true
	world.me.id = 9
	orders.publishOrders({ turn: 2, leader: 0, focus: world.enemy.id }, "leader plan")
	const lines = captureLines(() => bulbTurn.playBulbTurn(new LeekProfile({ defense: 0, selfHeal: 0, allyHeal: 1, survival: 0 })))
	assert.deepEqual(messageLines(lines), [], "no team message line in a bulb turn")
	assert.ok(lines.includes(`[Team] bulb #9: leader #0, focus #${world.enemy.id}`), lines.join("\n"))
	// Plan posé pour le bulbe par un appel direct de `planForAllies` : `receivePlan` le prend sur le tableau.
	orders.resetTeamOrders()
	plans.resetTeamPlans()
	channel.resetTeamMessages()
	const bulb = { id: 9, name: "puny_bulb", level: 10, life: 100, maxLife: 100, mp: 3, tp: 10, strength: 0, agility: 0, wisdom: 0,
		science: 0, magic: 0, resistance: 0, chips: [], effects: [], launchedEffects: [], summoned: true }
	const team = makeTurnWorld({ turnNumber: 3, meName: "Kassbi", ally: bulb, allyAt: [5, 7] })
	bulb.weapon = { ...team.me.weapon }
	bulb.weapons = [bulb.weapon]
	captureLines(kassbi.turn)
	captureLines(() => plans.planForAllies(team.me, new LeekProfile({ defense: 0, selfHeal: 0, allyHeal: 1, survival: 0 }), team.enemy.id))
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
