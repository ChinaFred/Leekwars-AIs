import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld, MESSAGE_TYPE, teamMessage, withNetwork } from "./helpers/turn-world.mjs"

installGlobals()
const orders = await import("../dist/Team/TeamOrders.js")
const channel = await import("../dist/Team/TeamChannel.js")
const bulbTurn = await import("../dist/Team/BulbTurn.js")
const kassbi = await import("../dist/Main/Kassbi_Book.js")
const subordinate = await import("../dist/Main/Kassbi_Subordinate.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")

const TAG = "kassbi-orders-1"
/** Annonce de profil du chef (`TeamProfiles.ts`), envoyée en début de tour dès qu'un poireau allié vit. */
const PROFILE_TAG = "kassbi-profile-1"

/** Canal de messages simulé (`Network`, `Message.Type`), retiré après `run` ; renvoie les paramètres envoyés. */
function withChannel(inbox, run) {
	const sent = []
	withNetwork({ inbox: () => inbox, onSend: (type, params) => { sent.push(params) } }, run)
	return sent
}

/** Second ennemi, même équipement que le premier, en (x, y). */
function addEnemy(world, id, x, y) {
	const other = { ...world.enemy, id, name: `enemy${id}` }
	const cell = world.cell(x, y)
	cell.entity = other
	cell.empty = false
	other.cell = cell
	const enemies = [world.enemy, other]
	const fight = globalThis.Fight
	fight.getEnemies = () => enemies
	fight.getAliveEnemies = () => enemies.filter((enemy) => enemy.life > 0)
	fight.getNearestEnemy = () => [...fight.getAliveEnemies()].sort((a, b) => world.me.distance(a) - world.me.distance(b))[0] ?? null
	return other
}

const leaderAlly = () => ({ id: 0, name: "Kassbi", life: 300, maxLife: 300, weapons: [], chips: [], effects: [], launchedEffects: [] })

test("orders: encoded and decoded, foreign or malformed messages refused", () => {
	const sample = { turn: 4, leader: 0, focus: 7 }
	assert.deepEqual(orders.decodeOrders(orders.encodeOrders(sample)), sample)
	assert.deepEqual(orders.decodeOrders(orders.encodeOrders({ ...sample, focus: null })), { ...sample, focus: null })
	assert.equal(orders.decodeOrders(["other", 4, 0, 7]), null)
	assert.equal(orders.decodeOrders([TAG, 4, 0]), null)
	assert.equal(orders.decodeOrders("attack"), null)
})

test("leader: at the end of its turn, the target of its plan is published on the board and sent to the team", () => {
	orders.resetTeamOrders()
	const sub = { id: 4, name: "Sub", life: 300, maxLife: 300, weapons: [], chips: [], effects: [], launchedEffects: [] }
	const world = makeTurnWorld({ turnNumber: 3, meName: "Kassbi", ally: sub, allyAt: [2, 5] })
	const sent = withChannel([], () => kassbi.turn())
	assert.ok(world.actions.includes("shoot"))
	assert.deepEqual(sent.map((params) => params[0]), [PROFILE_TAG, TAG])
	assert.deepEqual(sent[1], [TAG, 3, world.me.id, world.enemy.id])
	assert.deepEqual(orders.receiveOrders(world.me.id, true), { orders: { turn: 3, leader: world.me.id, focus: world.enemy.id }, source: "board" })
})

test("leader alone: the board is written, nothing is sent", () => {
	orders.resetTeamOrders()
	const world = makeTurnWorld({ turnNumber: 3 })
	const sent = withChannel([], () => kassbi.turn())
	assert.deepEqual(sent, [])
	assert.equal(orders.receiveOrders(world.me.id, true)?.orders.focus, world.enemy.id)
})

// Régression (combat 55084891, 23 lignes « no message channel ») : l'API TypeScript est `Network` / `Message`, pas de `sendAll` global.
test("channel: through Network only, the leader's order goes out as Message.Type.CUSTOM and the follower acts on it", () => {
	orders.resetTeamOrders()
	const sub = { id: 4, name: "Sub", life: 300, maxLife: 300, weapons: [], chips: [], effects: [], launchedEffects: [] }
	const leaderWorld = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally: sub, allyAt: [2, 5] })
	const leader = leaderWorld.me
	// Ce que le chef envoie arrive au suiveur sous la forme officielle : `author` est l'entité du chef.
	const inbox = []
	const deliver = (type, params) => { inbox.push({ raw: [leader.id, type, params], author: leader, type, params }) }
	const lines = withNetwork({ inbox: () => inbox, onSend: deliver }, () => {
		assert.equal(globalThis.sendAll, undefined)
		assert.equal(globalThis.getMessages, undefined)
		const leaderLines = captureLines(kassbi.turn)
		assert.ok(leaderLines.some((text) => text.includes("[Team] orders: focus #2 (leader plan), sent (Network)")), leaderLines.join("\n"))
		assert.deepEqual(inbox.map((message) => [message.type, message.params[0]]), [[MESSAGE_TYPE.CUSTOM, PROFILE_TAG], [MESSAGE_TYPE.CUSTOM, TAG]])
		assert.deepEqual(inbox[1].params, [TAG, 4, leader.id, 2])
		// Tour du suiveur (#5) dans un monde neuf : son allié Kassbi est le chef, même id que l'auteur du message.
		orders.resetTeamOrders()
		channel.resetTeamMessages()
		const follower = makeTurnWorld({ turnNumber: 4, ally: { ...leaderAlly(), id: leader.id }, allyAt: [2, 5] })
		follower.me.id = 5
		return captureLines(subordinate.turn)
	})
	assert.ok(lines.some((text) => text.includes(`[Team] follow leader #${leader.id}: focus #2 (message)`)), lines.join("\n"))
	assert.ok(lines.includes(`[Team] message from #${leader.id} type ${MESSAGE_TYPE.CUSTOM}: ["${TAG}",4,${leader.id},2]`), lines.join("\n"))
	assert.ok(!lines.some((text) => text.includes("[object Object]")))
})

// Deux ennemis à portée : sans ordre, le livre choisit lui-même ; l'ordre du chef impose sa cible au suiveur (les deux cas).
test("follower: the book targets only the enemy designated by the leader when it can hit it", () => {
	for (const focusId of [2, 3]) {
		orders.resetTeamOrders()
		const world = makeTurnWorld({ turnNumber: 4, ally: leaderAlly(), allyAt: [2, 5] })
		const other = addEnemy(world, 3, 8, 7)
		const lines = []
		withChannel([teamMessage(0, [TAG, 4, 0, focusId])], () => lines.push(...captureLines(subordinate.turn)))
		const focus = focusId === 2 ? world.enemy : other
		const spared = focusId === 2 ? other : world.enemy
		assert.ok(focus.life < 300, `focus #${focusId} hit`)
		assert.equal(spared.life, 300, "the other enemy is not targeted")
		assert.ok(lines.some((text) => text.includes(`[Team] follow leader #0: focus #${focusId} (message), in reach`)))
	}
})

test("follower: stale orders (two turns old) are ignored, the local rule designates the enemy nearest to the leader", () => {
	orders.resetTeamOrders()
	const world = makeTurnWorld({ turnNumber: 6, ally: leaderAlly(), allyAt: [9, 7] })
	const other = addEnemy(world, 3, 5, 9)
	const lines = []
	withChannel([teamMessage(0, [TAG, 4, 0, other.id])], () => lines.push(...captureLines(subordinate.turn)))
	assert.ok(lines.some((text) => text.includes(`focus #${world.enemy.id} (local rule)`)))
	assert.equal(other.life, 300)
})

test("bulb: attacks the target published by its summoner on the board, not the enemy nearest to the leader", () => {
	orders.resetTeamOrders()
	const world = makeTurnWorld({ turnNumber: 2, meName: "Bulb", ally: leaderAlly(), allyAt: [9, 5] })
	world.me.summoned = true
	world.me.id = 9
	const other = addEnemy(world, 3, 5, 8)
	orders.publishOrders({ turn: 2, leader: 0, focus: other.id }, "leader plan")
	bulbTurn.playBulbTurn(new LeekProfile({ defense: 0, selfHeal: 0, allyHeal: 1, survival: 0 }))
	assert.ok(other.life < 300)
	assert.equal(world.enemy.life, 300)
})

// Doc officielle `leekwars.d.ts` : les messages passent par l'objet `Network`, un message est un `Message` (author, type, params).
// Avant : `Network` n'était pas cherché, « no message channel » à chaque tour (combat 55084891).
test("channel: Network.sendAll / Network.getMessages are found, Message objects are read, Message.Type.CUSTOM is the type", async () => {
	const channelModule = await import("../dist/Team/TeamChannel.js")
	const sent = []
	globalThis.Network = {
		sendAll(type, params) { sent.push([type, params]) },
		getMessages() { return [{ author: { id: 0 }, type: 13, params: [TAG, 4, 0, 3], raw: [0, 13, [TAG, 4, 0, 3]] }] }
	}
	// Typings officiels : `declare namespace Message { namespace Type { const CUSTOM } }` ; un `Message.CUSTOM` seul ne suffit pas.
	globalThis.Message = { CUSTOM: 13 }
	try {
		assert.equal(channelModule.teamChannel(), null)
		globalThis.Message = { Type: { CUSTOM: 13 } }
		const channel = channelModule.teamChannel()
		assert.equal(channel?.where, "Network")
		channel.sendAll([TAG, 4, 1, 2])
		assert.deepEqual(sent, [[13, [TAG, 4, 1, 2]]])
		assert.deepEqual(channel.received(), [{ author: 0, type: 13, params: [TAG, 4, 0, 3] }])
	} finally {
		delete globalThis.Network
		delete globalThis.Message
	}
})
