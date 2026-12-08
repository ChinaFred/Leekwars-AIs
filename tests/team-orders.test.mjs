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
	// Faille 3 (7 décembre 2026, réécrit) : l'ordre porte aussi la perte attendue du plan joué (l'arme de l'ennemi fait 1 par tir, 3 PV
	// d'exposition) et les PV du chef ; avant : `[TAG, 3, chef, cible]` seuls. Part de la perte selon l'écart (8 décembre 2026, `LossShare.ts`,
	// réécrit) : 1,0 PV, avant 1,1 (3 × 0,381, part moyenne à deux). Devant son allié de 3 cases en (5,5), le chef recule d'un pas en (4,5), à
	// portée 6 : même exposition, mêmes tirs, écart −2, 3 × 0,503 × 0,658 = 0,99. Part devant seule (même jour, réécrit) : même pas en arrière,
	// écart −3 -> −2, facteur 1,16 -> 1,064 : 3 × 0,381 × 1,064 = 1,2 (sans le pas : 1,3 ; part moyenne d'avant : 1,1).
	assert.deepEqual(world.actions, ["move", "shoot", "shoot"])
	assert.deepEqual(sent[1], [TAG, 3, world.me.id, world.enemy.id, 1.2, 300])
	assert.deepEqual(orders.boardOrders(world.me.id), { turn: 3, leader: world.me.id, focus: world.enemy.id, expected: { loss: 1.2, life: 300 } })
})

test("leader alone: the board is written, nothing is sent", () => {
	orders.resetTeamOrders()
	const world = makeTurnWorld({ turnNumber: 3 })
	const sent = withChannel([], () => kassbi.turn())
	assert.deepEqual(sent, [])
	assert.equal(orders.boardOrders(world.me.id)?.focus, world.enemy.id)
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
		// Faille 3 (réécrit) : avec la perte attendue du plan joué et les PV du chef (300). Part selon l'écart (`LossShare.ts`, réécrit) : 1,0,
		// avant 1,1 (le chef recule d'un pas vers son allié, voir le test du chef plus haut) ; part devant seule : 1,2.
		assert.deepEqual(inbox[1].params, [TAG, 4, leader.id, 2, 1.2, 300])
		// Tour du suiveur (#5) dans un monde neuf : son allié Kassbi est le chef, même id que l'auteur du message.
		orders.resetTeamOrders()
		channel.resetTeamMessages()
		const follower = makeTurnWorld({ turnNumber: 4, ally: { ...leaderAlly(), id: leader.id }, allyAt: [2, 5] })
		follower.me.id = 5
		return captureLines(subordinate.turn)
	})
	// Fiche 302 (réécrit) : avant, le suiveur visait la cible reçue (`[Team] follow leader #… : focus #2 (message)`). Après : il recopie
	// l'ordre sur son tableau, que lisent ses bulbes (objectif, fiche 308) ; son propre livre n'en tient pas compte.
	assert.deepEqual(orders.boardOrders(leader.id), { turn: 4, leader: leader.id, focus: 2, expected: { loss: 1.2, life: 300 } }, lines.join("\n"))
	assert.ok(lines.includes(`[Team] message from #${leader.id} type ${MESSAGE_TYPE.CUSTOM}: ["${TAG}",4,${leader.id},2,1.2,300]`), lines.join("\n"))
	assert.ok(!lines.some((text) => text.includes("[object Object]")))
})

// Deux ennemis à portée. Fiche 302 (réécrit, décision de l'éleveur du 1er décembre) : avant, l'ordre du chef imposait sa cible au suiveur
// (les deux cas : seule la cible désignée touchée, ligne `[Team] follow leader #0: focus #… (message), in reach`) ; après, le suiveur jouait les
// tirs de son livre libre (A deux fois, quel que soit l'ennemi désigné). Fiche 312 (réécrit) : le suiveur reçoit l'objectif de ses bulbes ; ici
// le tir sur la cible désignée (deux tirs, 45), qui vaut 1,5 fois son poids au tour joué (`ORDER.suivi`) : il se combine avec le score, n'impose
// rien. Les deux ennemis se valent (300 PV, à portée) : la cible désignée les départage, pour les mêmes dégâts que le livre libre. L'ordre reçu
// est recopié sur son tableau pour ses bulbes.
test("follower: the designated enemy breaks the tie between two equal enemies, for the free book's damage; the order is relayed to its board", () => {
	const free = followerShots(undefined, () => {})
	assert.equal(free.shots.length, 2, "two shots in reach")
	for (const focusId of [2, 3]) {
		const { shots, lines } = followerShots(focusId, () => {})
		assert.deepEqual(shots, [focusId, focusId], `focus #${focusId}`)
		assert.ok(lines.includes(`[Team] objective #1: attack #${focusId} value 45.0`), lines.filter((text) => text.startsWith("[Team]")).join("\n"))
		assert.ok(!lines.some((text) => text.startsWith("[Team] follow leader")), lines.join("\n"))
		assert.deepEqual(orders.boardOrders(0), { turn: 4, leader: 0, focus: focusId }, "relayed to the board of its bulbs")
	}
})

// Fiche 302 (réécrit) : avant, l'ordre périmé était ignoré et la règle locale désignait l'ennemi le plus proche du chef au suiveur. Le
// suiveur n'a plus de cible désignée ; un ordre périmé n'est pas non plus recopié sur son tableau (ses bulbes n'ont alors pas d'objectif).
test("follower: stale orders (two turns old) are ignored: not relayed to its board", () => {
	orders.resetTeamOrders()
	const world = makeTurnWorld({ turnNumber: 6, ally: leaderAlly(), allyAt: [9, 7] })
	addEnemy(world, 3, 5, 9)
	withChannel([teamMessage(0, [TAG, 4, 0, 3])], () => captureLines(subordinate.turn))
	assert.equal(orders.boardOrders(0), null)
	assert.ok(world.actions.includes("shoot"), "its book still plays")
})

// Fiche 302 : le bulbe ne filtre plus sa cible ; l'ordre lu sur le tableau donne son objectif (fiche 308 : tir sur la cible désignée, poids
// de l'ordre × 1,5 au tour joué), que son livre combine avec ses poids. Ici, à PV égaux, l'objectif départage les deux ennemis.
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

// ---- Fiche 302, commit 2 (décision de l'éleveur, 1er décembre) : l'ordre du chef n'impose plus sa cible au livre d'un poireau suiveur ;
// son livre choisit par le score. Avant : `followerFocus` -> `focusInReach` (case de tir native sur la cible dans ma zone) -> `BookOptions.focus`.

/** Cibles des tirs du tour (`useWeapon`), dans l'ordre ; dégâts du monde : 22 moins le bouclier absolu de la cible. */
function recordShots(world) {
	const shots = []
	world.me.useWeapon = function (target) {
		assert.ok(this.canUseWeapon(target), "shot must be legal")
		this.tp -= this.weapon.cost
		target.life -= Math.max(0, 22 - (target.absoluteShield ?? 0))
		shots.push(target.id)
		world.actions.push("shoot")
		return 1
	}
	return shots
}

/**
 * Tour du subalterne (#1) contre A (#2, en (10,5)) et B (#3, en (8,7)) : avec Kassbi chef (#0) et l'ordre `focus` reçu par message, ou seul
 * (`focus` undefined : aucun chef, livre libre ; `ally` : Kassbi présent, sans message). `setup(world, b)` prépare les ennemis. Rend les cibles
 * des tirs et les ennemis.
 */
function followerShots(focus, setup, ally = focus !== undefined) {
	orders.resetTeamOrders()
	const led = focus !== undefined
	const world = ally ? makeTurnWorld({ turnNumber: 4, ally: leaderAlly(), allyAt: [2, 5] }) : makeTurnWorld({ turnNumber: 4 })
	const other = addEnemy(world, 3, 8, 7)
	setup(world, other)
	const shots = recordShots(world)
	const lines = []
	withChannel(led ? [teamMessage(0, [TAG, 4, 0, focus])] : [], () => lines.push(...captureLines(subordinate.turn)))
	return { shots, a: world.enemy, b: other, lines }
}

// Test A. A (10 PV) désignée, B (300 PV), les deux à portée (2 tirs de 4 PT, 20 à 25 dégâts). Sonde de la fiche (791ed05) : deux tirs sur A,
// 10 dégâts utiles. Au commit de départ (16ee2d9), la suite « achever puis entamer » libérait déjà le 2e tir : A puis B (32,5 prévus, 32 réels),
// alors que le livre libre, sur le même état, tire deux fois sur B (beam 84,0 contre 81,6 : A, presque inoffensive, ne vaut pas plus que ses
// 10 PV). Après : le suiveur joue les tirs du livre libre. Fiche 185 (une mise à mort vaut aussi les PV qu'elle épargne à mes poireaux alliés) :
// le livre libre se joue dans le même monde, Kassbi compris, sans message, et tire toujours deux fois sur B (enchaînement 85,4 ; A puis B : 80,6).
// Avec l'ordre, le crédit de l'objectif sur A (fiche 312 : 15,0 au tour joué, +5,0 sur l'étape) et celui d'équipe de la mort d'A (0,4 ; 0,6
// au tour simulé 2) portent A puis B à 85,6 : l'ordre départage ce quasi-nul (avant ce crédit : 85,2, B deux fois). Le suiveur ne tire
// toujours qu'une fois sur A.
// Fusion avec la part de la perte selon l'écart aux alliés (8 décembre 2026, `LossShare.ts`) : les cases des tours simulés reculent derrière
// Kassbi (189, 186, 93 au lieu de 160) et la perte attendue baisse plus pour B deux fois (danger 6 : 85,4 -> 87,7) que pour A puis B (danger
// 3 : 85,6 -> 86,5) ; la marge de 0,2 était fortuite, l'ordre ne départageait plus. Monde rendu net : A à 12 PV au lieu de 10 (toujours tuée
// d'un tir, 20 au moins). Livre libre : B deux fois 87,7 contre A puis B 84,5 (marge 3,2) ; avec l'ordre : A puis B 90,5 contre 87,7 (marge 2,8).
test("fiche 302 A: the leader designates A (12 PV): the follower never fires twice at A; the order breaks a near tie with B twice (fiche 185)", () => {
	const life = 12
	const setup = (world) => { world.enemy.life = life }
	const free = followerShots(undefined, setup, true)
	const { shots, a, b } = followerShots(2, setup)
	assert.ok(shots.filter((id) => id === a.id).length <= 1, `shots: ${shots.join(",")}`)
	const useful = (life - Math.max(0, a.life)) + (300 - b.life)
	assert.ok(useful > life, `useful damage ${useful}, shots ${shots.join(",")}`)
	assert.deepEqual(free.shots, [b.id, b.id], "the free book, Kassbi present: B twice")
	assert.deepEqual(shots, [a.id, b.id], "the order on A breaks the near tie: A then B")
})

// Test B (sonde `refactoring/sondes/equipe-protocole/v2-plan-perime.mjs`, cas 3). A désignée sous un bouclier absolu de 30 (chaque tir de 20 à
// 25 y fait 0), B à portée sans bouclier. Avant : « in reach: book targets it only », `[Book] chosen … dmg 0.0`, 0 action utile, 10 PT restants.
test("fiche 302 B: the designated A is shielded beyond one shot, B in reach: the follower deals its damage to B", () => {
	const { shots, a, b, lines } = followerShots(2, (world) => {
		Object.assign(world.enemy, { absoluteShield: 30, effects: [{ type: 3, value: 30, turns: 3 }] })
	})
	assert.ok(b.life < 300, `B hit: shots ${shots.join(",")}\n${lines.filter((text) => /^\[(Team|Book)\]/.test(text)).join("\n")}`)
	assert.equal(a.life, 300, "no shot wasted on the shielded A")
})

// Test C. `focusInReach` appelait `Fight.weaponCells` (arme payable) puis `me.chipCells` (puce de dégâts prête) : 25 834 opérations natives
// par appel (coût officiel). Le tour du suiveur fait désormais autant d'appels que le même tour joué sans chef (livre libre) : le repli gelé et
// le boost de force peuvent aussi les appeler, d'où la comparaison plutôt qu'un zéro.
test("fiche 302 C: a follower turn calls Fight.weaponCells and me.chipCells as often as the same turn played without a leader", () => {
	const count = (world) => {
		const calls = { weaponCells: 0, chipCells: 0 }
		const weaponCells = globalThis.Fight.weaponCells
		globalThis.Fight.weaponCells = (...args) => { calls.weaponCells++; return weaponCells(...args) }
		const chipCells = world.me.chipCells
		world.me.chipCells = (...args) => { calls.chipCells++; return chipCells(...args) }
		return calls
	}
	orders.resetTeamOrders()
	const free = makeTurnWorld({ turnNumber: 4 })
	addEnemy(free, 3, 8, 7)
	const alone = count(free)
	withChannel([], () => captureLines(subordinate.turn))
	orders.resetTeamOrders()
	const led = makeTurnWorld({ turnNumber: 4, ally: leaderAlly(), allyAt: [2, 5] })
	addEnemy(led, 3, 8, 7)
	const follower = count(led)
	withChannel([teamMessage(0, [TAG, 4, 0, led.enemy.id])], () => captureLines(subordinate.turn))
	assert.deepEqual(follower, alone)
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
