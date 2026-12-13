import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld, teamMessage, withNetwork } from "./helpers/turn-world.mjs"

// Faille 3 du lot du 7 décembre 2026 (20 combats du duo Kassbi + Poireautecteur, versions 38 et 39) : la zone de soin de la marche d'un
// soigneur n'existait que pour un allié DÉJÀ blessé (`allyAidsOf` : `missing > 0`). Chef intact, le soigneur marchait vers la seule zone de tir.
// Le chef joint maintenant à son ordre la perte attendue de son plan joué et ses PV (`TeamOrders.expected`, `Team/LeaderLoss.ts`) ; la zone de
// soin de la marche du suiveur compte les PV manquants PRÉVUS du chef (`BookEntities.needyAids`), au prix du score (`allyHeal`), sans seuil.
installGlobals()
globalThis.Effect = { ...globalThis.Effect, LIFE_DAMAGE: 28 }
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const orders = await import("../dist/Team/TeamOrders.js")
const profiles = await import("../dist/Team/TeamProfiles.js")
const support = await import("../dist/Classes/Plannification/AllySupport.js")
const { leaderLossLeft, plannedLoss } = await import("../dist/Team/LeaderLoss.js")
const poireautecteur = await import("../dist/Main/Poireautecteur_Book.js")
const kassbi = await import("../dist/Main/Kassbi_Book.js")

const ORDERS = "kassbi-orders-1"
const feature = (type, min, max) => ({ type, minValue: min, maxValue: max, turns: 0, targets: 31, modifiers: 0 })
/** Soin de 100 à 120 (moyenne 110), 4 PT, portée 0 à 6 : au poids `allyHeal` 2 de Poireautecteur, 220 points pour 110 PV manquants ou plus. */
const cure = () => ({ id: 4, name: "cure", cost: 4, cooldown: 2, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, features: [feature(2, 100, 120)] })

/**
 * Poireautecteur (#1, 4 PM, soin `cure`) en (16,5), suiveur de Kassbi (#0, `life` / 300 PV) à 12 cases à l'est, en (28,5) ; l'ennemi (#2) à 16
 * cases à l'ouest, en (0,5) : sa zone de tir (arme du monde, portée 1 à 6, deux tirs de 22,5) est à 10 pas à l'ouest, la portée du soin à 6 pas
 * à l'est.
 */
function followerWorld({ life = 300 } = {}) {
	orders.resetTeamOrders()
	profiles.resetTeamProfiles()
	support.resetAllyTp()
	support.resetPlannedDamage()
	resetBookCache()
	const ally = { id: 0, name: "Kassbi", life, maxLife: 300, tp: 10, mp: 6, weapons: [], chips: [], effects: [], launchedEffects: [] }
	const world = makeTurnWorld({ turnNumber: 4, meName: "Poireautecteur", ally, allyAt: [28, 5], enemyAt: [0, 5] })
	const me = world.me
	me.mp = 4
	me.cell.entity = null
	me.cell.empty = true
	me.cell = world.cell(16, 5)
	me.cell.entity = me
	me.cell.empty = false
	me.chips = [cure()]
	me.canUseChip = () => false
	return world
}
const play = (world, params) => withNetwork({ inbox: () => [teamMessage(0, params)] }, () => captureLines(poireautecteur.turn))
const gapToLeader = (world) => Math.abs(world.me.cell.x - world.ally.cell.x) + Math.abs(world.me.cell.y - world.ally.cell.y)
const zonesOf = (lines) => lines.find((line) => line.startsWith("[Book] walk zones: ")) ?? ""

test("faille 3: the leader unhurt announces a loss of 300, the healer 12 cells away walks to its heal range instead of the firing zone", () => {
	const silent = followerWorld()
	const before = play(silent, [ORDERS, 4, 0, silent.enemy.id])
	const told = followerWorld()
	const after = play(told, [ORDERS, 4, 0, told.enemy.id, 300, 300])
	assert.ok(after.includes("[Team] leader loss: expected 300.0 (announced 300.0 at 300 HP, now 300)"), after.filter((line) => line.startsWith("[Team]")).join("\n"))
	// Kassbi intact : la zone de soin vaut min(300 PV manquants prévus, 110) x 2 = 220, à 6 pas ; la zone de tir, à 10 pas.
	assert.match(zonesOf(after), /fire>#2 [\d.]+ at 10, heal:cure>#0 220\.0 at 6$/, after.join("\n"))
	assert.ok(after.includes("[Book] support walk: Kassbi #0 missing 300"), after.filter((line) => line.startsWith("[Book] support")).join("\n"))
	assert.equal(gapToLeader(silent), 16, `without the announcement it walks its 4 MP west, to the firing zone: ${before.join("\n")}`)
	assert.equal(gapToLeader(told), 8, `with it, its 4 MP east, toward the heal range of Kassbi: ${after.join("\n")}`)
	assert.ok(!told.actions.includes("chip"), "nobody is hurt yet: no heal is cast")
})

test("faille 3 guard: no announced loss (or an order of the old format), the walk is the one before: firing zone alone", () => {
	for (const params of [[ORDERS, 4, 0, 2], [ORDERS, 4, 0, 2, 0, 300], [ORDERS, 4, 0, 2, "300", 300]]) {
		const world = followerWorld()
		const lines = play(world, params)
		assert.ok(!lines.some((line) => line.startsWith("[Team] leader loss")), lines.filter((line) => line.startsWith("[Team]")).join("\n"))
		assert.ok(!lines.some((line) => line.startsWith("[Book] support walk")), lines.filter((line) => line.startsWith("[Book] support")).join("\n"))
		assert.equal(zonesOf(lines), "", "a single zone, the firing zone: no line")
		assert.equal(gapToLeader(world), 16, `${JSON.stringify(params)}: ${lines.join("\n")}`)
	}
})

test("faille 3: the HP the leader lost since its announcement are part of the announced loss: only the rest is still expected", () => {
	// Annoncé : 100 PV de perte à 300 PV. Kassbi en a perdu 60 (240 / 300) : 40 restent attendus, PV manquants prévus 60 + 40 = 100.
	const world = followerWorld({ life: 240 })
	const lines = play(world, [ORDERS, 4, 0, world.enemy.id, 100, 300])
	assert.ok(lines.includes("[Team] leader loss: expected 40.0 (announced 100.0 at 300 HP, now 240)"), lines.filter((line) => line.startsWith("[Team]")).join("\n"))
	assert.ok(lines.includes("[Book] support walk: Kassbi #0 missing 100"), lines.filter((line) => line.startsWith("[Book] support")).join("\n"))
	// Toute la perte annoncée déjà prise (150 perdus pour 100 annoncés) : plus rien d'attendu, les PV manquants réels seuls.
	const taken = followerWorld({ life: 150 })
	const after = play(taken, [ORDERS, 4, 0, taken.enemy.id, 100, 300])
	assert.ok(after.includes("[Team] leader loss: expected 0.0 (announced 100.0 at 300 HP, now 150)"), after.filter((line) => line.startsWith("[Team]")).join("\n"))
	assert.ok(after.includes("[Book] support walk: Kassbi #0 missing 150"), after.filter((line) => line.startsWith("[Book] support")).join("\n"))
	const leader = { id: 0, life: 320 }
	assert.equal(leaderLossLeft({ turn: 4, leader: 0, focus: 2, expected: { loss: 100, life: 300 } }, leader), 100, "healed since: the whole loss is still expected")
	assert.equal(leaderLossLeft({ turn: 4, leader: 0, focus: 2 }, leader), 0, "no announcement")
	assert.equal(leaderLossLeft({ turn: 4, leader: 0, focus: 2, expected: { loss: 100, life: 300 } }, { id: 0, life: 0 }), 0, "leader dead")
})

test("faille 3: the order carries the expected loss and the HP of the leader, and stays readable without them", () => {
	const sample = { turn: 4, leader: 0, focus: 7, expected: { loss: 123.4, life: 812 } }
	assert.deepEqual(orders.encodeOrders(sample), [ORDERS, 4, 0, 7, 123.4, 812])
	assert.deepEqual(orders.decodeOrders(orders.encodeOrders(sample)), sample)
	assert.deepEqual(orders.encodeOrders({ turn: 4, leader: 0, focus: 7 }), [ORDERS, 4, 0, 7], "no loss: the message of before")
	assert.deepEqual(orders.decodeOrders([ORDERS, 4, 0, 7, -5, 812]), { turn: 4, leader: 0, focus: 7 }, "a negative loss is no loss")
	assert.deepEqual(orders.decodeOrders([ORDERS, 4, 0, 7, 50]), { turn: 4, leader: 0, focus: 7 }, "no HP: no announcement")
	const cell = { id: 12 }
	assert.equal(plannedLoss({ cell }, { expectedLoss: 80, destination: cell }), 80)
	assert.equal(plannedLoss({ cell }, { expectedLoss: 80, destination: { id: 13 } }), 0, "the plan stopped before its final cell: nothing announced")
	assert.equal(plannedLoss({ cell }, { destination: cell }), 0, "fallback plan: no expected loss")
	assert.equal(plannedLoss({ cell }, null), 0)
})

// Chef : Kassbi (#1 du monde, 300 PV) tire sur l'ennemi à 5 cases, dont l'arme (portée 0 à 6, `damage` par tir) le menace sur sa case finale.
function leaderTurn(damage) {
	orders.resetTeamOrders()
	profiles.resetTeamProfiles()
	resetBookCache()
	const ally = { id: 4, name: "Poireautecteur", life: 300, maxLife: 300, weapons: [], chips: [], effects: [], launchedEffects: [] }
	const enemyWeapon = { id: 90, name: "enemy gun", cost: 3, minRange: 0, maxRange: 6, needsLos: false, features: [feature(1, damage, damage)] }
	const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally, enemyWeapon })
	world.enemy.weapons = [enemyWeapon]
	const sent = []
	const lines = withNetwork({ onSend: (_type, params) => sent.push(params) }, () => captureLines(kassbi.turn))
	return { world, lines, order: sent.find((params) => params[0] === ORDERS) ?? assert.fail(lines.join("\n")) }
}

test("faille 3: the leader joins to its order the expected loss of the plan it played (the value of its journal) and its HP", () => {
	const { world, lines, order } = leaderTurn(40)
	const loss = Number(/ loss ([\d.]+)$/.exec(lines.find((line) => line.startsWith("[Book] danger by enemy")) ?? assert.fail(lines.join("\n")))[1])
	assert.ok(loss > 0, `the final cell of the plan is exposed: ${lines.join("\n")}`)
	// Garde de la base (13 décembre 2026, réécrit) : sans tourelle alliée, la base est le chef.
	assert.deepEqual(order, [ORDERS, 4, world.me.id, world.enemy.id, loss, world.me.life, world.me.id, 0])
})
