import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld, teamMessage, withNetwork } from "./helpers/turn-world.mjs"

installGlobals()
const plans = await import("../dist/Team/TeamPlans.js")
const profiles = await import("../dist/Team/TeamProfiles.js")
const orders = await import("../dist/Team/TeamOrders.js")
const support = await import("../dist/Classes/Plannification/AllySupport.js")
const bulbTurn = await import("../dist/Team/BulbTurn.js")
const reserve = await import("../dist/Team/AllyPlanReserve.js")
const { searchGlobalCap, SEARCH_GLOBAL_FRACTION } = await import("../dist/Classes/Plannification/ExecutionBudget.js")
const kassbi = await import("../dist/Main/Kassbi_Book.js")
const subordinate = await import("../dist/Main/Kassbi_Subordinate.js")
const poireautecteur = await import("../dist/Main/Poireautecteur_Book.js")
const { enemyMemory, observeForBulb } = await import("../dist/Brain/TurnObservation.js")
const { planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { executeTacticalPlan } = await import("../dist/Classes/Plannification/TacticalExecution.js")

const KAMIKAZE = { attack: 1, kill: 0.5, defense: 0, shield: 0, selfHeal: 0, allyHeal: 1, allyBoost: 1, progress: 1.25, survival: 0 }
/** Poids de Kassbi et du subalterne (`Main/`), et ceux du soigneur Poireautecteur (soin perso et allié à 2). */
const KASSBI = { attack: 1, kill: 0.5, defense: 0.5, shield: 0, selfHeal: 0.5, allyHeal: 0.5, allyBoost: 0.5, progress: 1.25, survival: 1 }
const HEALER = { ...KASSBI, selfHeal: 2, allyHeal: 2 }
/** Annonce de profil telle qu'elle voyage (`TeamProfiles.ts`) : étiquette puis les 9 poids, dans l'ordre de `DEFAULT_PLAN_WEIGHTS`. */
const announcement = (w) => ["kassbi-profile-1", w.attack, w.kill, w.defense, w.shield, w.selfHeal, w.allyHeal, w.allyBoost, w.progress, w.survival]
const teamLines = (lines) => lines.filter((text) => text.startsWith("[Team]")).join("\n")

/** Kassbi (chef, `me` du monde) et un allié en (5,7) avec la même arme : bulbe ou poireau. */
function teamWorld({ bulb = true } = {}) {
	orders.resetTeamOrders()
	plans.resetTeamPlans()
	profiles.resetTeamProfiles()
	support.resetAllyTp()
	reserve.resetAllyPlansReserve()
	const ally = {
		id: 9, name: bulb ? "puny_bulb" : "Sub", level: 10, life: 100, maxLife: 100, mp: 3, tp: 10, strength: 0, agility: 0, wisdom: 0,
		science: 0, magic: 0, resistance: 0, chips: [], effects: [], launchedEffects: [], summoned: bulb
	}
	const world = makeTurnWorld({ turnNumber: 3, meName: "Kassbi", ally, allyAt: [5, 7] })
	ally.weapon = { ...world.me.weapon }
	ally.weapons = [ally.weapon]
	return { world, ally }
}

/** L'allié devient l'entité qui joue (`Fight.me`), avec les actions simulées du monde ; `play` joue son tour. */
function playAs(world, ally, play) {
	const me = world.me
	Object.assign(ally, {
		canUseWeapon: me.canUseWeapon, useWeapon: me.useWeapon, moveToward: me.moveToward, moveAwayFrom: me.moveAwayFrom,
		setWeapon: me.setWeapon, canUseChip: () => false, chipCells: () => [], useChip: me.useChip, say() {},
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) }
	})
	globalThis.Fight.me = ally
	const start = world.actions.length
	const lines = captureLines(play)
	return { lines, actions: world.actions.slice(start) }
}

const playBulb = () => bulbTurn.playBulbTurn(new LeekProfile(KAMIKAZE))

/** Plan d'exemple pour l'encodage : 2 tirs, un soin sur Kassbi. */
const sentPlanInput = (world, ally) => ({
	target: world.enemy, shotCell: world.cell(5, 6), destination: world.cell(5, 6), beforeMp: 1, afterMp: 0, weapon: ally.weapon,
	weaponShots: 2, chips: [], protection: [], allySupports: [{ chip: { id: 300 }, ally: world.me, kind: "heal" }], tpUsed: 11,
	usefulDamage: 45, danger: 3, score: 40, state: { turn: 3, enemies: [{ enemy: world.enemy, cell: world.enemy.cell }] }
})

test("plan encoding: a sent plan survives the message round trip; foreign or malformed messages are refused", () => {
	const { world, ally } = teamWorld()
	captureLines(kassbi.turn)
	const sent = plans.sentPlanOf(world.me.id, ally, sentPlanInput(world, ally))
	assert.deepEqual(plans.decodePlan(plans.encodePlan(sent)), sent)
	assert.equal(plans.decodePlan(["kassbi-orders-1", 3, 1, 2]), null)
	assert.equal(plans.decodePlan([...plans.encodePlan(sent).slice(0, 10)]), null)
	assert.deepEqual(plans.intentOf(sent), { target: world.enemy.id, aid: { allyId: world.me.id, kind: "heal" } })
	// Puce de zone visée sur une case voisine de la cible (`chipAims`) : la case voyage avec le plan.
	const aimed = plans.sentPlanOf(world.me.id, ally, { ...sentPlanInput(world, ally), chips: [{ id: 301 }, { id: 302 }], chipAims: [world.cell(9, 5), null] })
	assert.deepEqual(aimed.chipAims, [[9, 5], null])
	assert.deepEqual(plans.decodePlan(plans.encodePlan(aimed)).chipAims, [[9, 5], null])
})

// Suite du livre (« achever puis entamer ») : champ final optionnel du message ; un message sans lui (25 champs) reste valide.
test("plan encoding: the follow-up travels as an optional last field; an old message without it decodes unchanged", () => {
	const { world, ally } = teamWorld()
	captureLines(kassbi.turn)
	const other = { id: 3, cell: world.cell(9, 7) }
	const followUp = { target: other, chips: [{ id: 301 }], chipAims: [world.cell(9, 6)], weaponSegments: [{ weapon: { id: 39 }, shots: 2 }], usefulDamage: 30 }
	const sent = plans.sentPlanOf(world.me.id, ally, { ...sentPlanInput(world, ally), followUp })
	assert.deepEqual(sent.followUp, { target: 3, chips: [301], chipAims: [[9, 6]], segments: [[39, 2]], usefulDamage: 30 })
	const message = plans.encodePlan(sent)
	assert.equal(message.length, 26)
	assert.deepEqual(plans.decodePlan(message), sent)
	// Ancien message : 25 champs, décodé à l'identique, sans suite.
	const old = plans.sentPlanOf(world.me.id, ally, sentPlanInput(world, ally))
	assert.equal(plans.encodePlan(old).length, 25)
	assert.deepEqual(plans.decodePlan(plans.encodePlan(old)), old)
	assert.equal("followUp" in plans.decodePlan(plans.encodePlan(old)), false)
	assert.deepEqual(plans.decodePlan(message.slice(0, 25)), old, "the follow-up field dropped: the same plan without it")
	// Suite malformée : le message est refusé.
	assert.equal(plans.decodePlan([...message.slice(0, 25), [3, ["x"], [], [], 30]]), null)
	assert.equal(plans.decodePlan([...message.slice(0, 25), [3, [301], [], [[39, 2]], 30]]), null, "one aimed cell per chip")
})

test("bulb: a leader plan with a follow-up is executed as is, follow-up included (A dies, the second weapon goes to B)", () => {
	const { world, ally } = teamWorld()
	captureLines(kassbi.turn)
	// B (#3) en (9,7), à 4 cases du bulbe ; A (#2) à 20 PV, à 7 cases : portée 8 pour les deux armes du bulbe.
	const other = { id: 3, name: "B", level: 10, life: 300, maxLife: 300, mp: 3, tp: 10, strength: 0, agility: 0, wisdom: 0, resistance: 0, science: 0,
		magic: 0, weapon: null, weapons: [], chips: [], effects: [], launchedEffects: [] }
	const at = world.cell(9, 7)
	at.entity = other; at.empty = false; other.cell = at
	const foes = [world.enemy, other]
	Object.assign(globalThis.Fight, { getAliveEnemies: () => foes.filter((e) => e.life > 0), getEnemies: () => foes })
	world.enemy.life = 20
	ally.weapon = { ...ally.weapon, maxRange: 8 }
	const pistol = { ...ally.weapon, id: 39, name: "pistol", cost: 3 }
	ally.weapons = [ally.weapon, pistol]
	const sent = {
		turn: 3, leader: world.me.id, ally: ally.id, origin: [5, 7], target: world.enemy.id, shot: [5, 7], destination: [5, 7], beforeMp: 0, afterMp: 0,
		tpUsed: 8, segments: [[ally.weapon.id, 1]], chips: [], chipAims: [], protection: [], boosts: [], tpGain: 0, mpBoost: -1, mpGain: 0, supports: [],
		enemies: [[world.enemy.id, 10, 5], [3, 9, 7]], laserAllies: [], usefulDamage: 42, danger: 0, score: 40,
		followUp: { target: 3, chips: [], chipAims: [], segments: [[39, 1]], usefulDamage: 22 }
	}
	withNetwork({ inbox: () => [teamMessage(world.me.id, plans.encodePlan(sent))] }, () => {
		let plan = null
		const { lines, actions } = playAs(world, ally, () => {
			plan = plans.followLeaderPlan(ally, world.me.id, false).plan
			executeTacticalPlan(ally, plan)
		})
		assert.ok(lines.includes("[Team] leader plan for #9: executed as is (target #2)"), teamLines(lines))
		assert.deepEqual([plan.followUp.target, plan.followUp.weaponSegments.map((s) => `${s.weapon.name}x${s.shots}`).join()], [other, "pistolx1"])
		assert.deepEqual(actions, ["shoot", "equip", "shoot"], "A, swap to the pistol, then B")
	})
	assert.deepEqual([world.enemy.life <= 0, other.life], [true, 278])
})

test("leader: it computes a plan for its bulb and sends it; the bulb executes it as is, without a search of its own", () => {
	const { world, ally } = teamWorld()
	const leaderLines = captureLines(kassbi.turn)
	assert.ok(leaderLines.some((text) => text.startsWith("[Team] plan sent to #9 (bulb): target #2")), teamLines(leaderLines))
	const { lines, actions } = playAs(world, ally, playBulb)
	assert.ok(lines.includes("[Team] leader plan for #9: executed as is (target #2)"), teamLines(lines))
	assert.ok(actions.includes("shoot"), actions.join(","))
	assert.ok(!lines.some((text) => text.startsWith("[Book] chosen")), "no search of its own")
})

test("bulb: a plan made stale by an enemy move inspires its own plan (same target)", () => {
	const { world, ally } = teamWorld()
	captureLines(kassbi.turn)
	const from = world.enemy.cell, to = world.cell(10, 6)
	from.entity = null; from.empty = true; to.entity = world.enemy; to.empty = false; world.enemy.cell = to
	const { lines, actions } = playAs(world, ally, playBulb)
	assert.ok(lines.includes("[Team] leader plan for #9: enemies moved, own plan inspired by it (target #2)"), teamLines(lines))
	assert.ok(lines.some((text) => text.startsWith("[Book] chosen")))
	assert.ok(actions.includes("shoot"))
})

test("subordinate: the leader sends its plan by message; the subordinate executes it as is", () => {
	const { world, ally } = teamWorld({ bulb: false })
	// Le subalterne a annoncé son profil (son tour précédent) : sans annonce, le chef ne lui calcule pas de plan.
	const inbox = [teamMessage(ally.id, announcement(KASSBI))]
	withNetwork({ inbox: () => inbox, onSend: (type, params) => { inbox.push(teamMessage(world.me.id, params, type)) } }, () => {
		const leaderLines = captureLines(kassbi.turn)
		assert.ok(leaderLines.some((text) => text.startsWith("[Team] plan sent to #9 (leek): target #2") && text.includes("board + message (Network)")),
			teamLines(leaderLines))
		const { lines, actions } = playAs(world, ally, subordinate.turn)
		assert.ok(lines.includes("[Team] leader plan for #9: executed as is (target #2)"), teamLines(lines))
		assert.ok(lines.some((text) => text.includes("[Book] planning ops") && text.includes("plan leader plan")))
		assert.ok(actions.includes("shoot"), actions.join(","))
	})
})

// Intention d'un plan non exécutable : le seul soutien d'allié permis est celui que le chef avait prévu.
test("inspiration: the intended ally support is the only one the book may choose", () => {
	const { world } = teamWorld({ bulb: false })
	const a = { id: 4, name: "A", life: 100, maxLife: 300, cell: world.cell(5, 6), weapons: [], chips: [], effects: [] }
	const b = { id: 6, name: "B", life: 290, maxLife: 300, cell: world.cell(4, 5), weapons: [], chips: [], effects: [] }
	const heal = { id: 300, name: "bandage", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: false,
		features: [{ type: 2, minValue: 25, maxValue: 35, turns: 0 }] }
	world.me.chips = [heal]
	const supported = (allyAid) => {
		const context = observeForBulb(world.me)
		return planWithBook(world.me, context, new LeekProfile(), { allies: [a, b], allyAid })?.allySupports?.[0]?.ally.id
	}
	assert.equal(supported(undefined), a.id, "free: the most wounded")
	assert.equal(supported({ allyId: b.id, kind: "heal" }), b.id, "inspired: the ally the leader chose")
	assert.equal(supported({ allyId: b.id, kind: "boost" }), undefined, "no heal when the leader planned a boost")
})

// Le calcul fait pour un allié est rangé dans SON entrée de la mémoire du chef ; la zone et la carte du chef restent les siennes.
test("memory: the zone and threat map computed for an ally are stored in the ally's entry, the leader keeps its own", () => {
	const { world, ally } = teamWorld()
	captureLines(kassbi.turn)
	const leaderMap = enemyMemory.getThreatMap()
	assert.equal(leaderMap.entityId, world.me.id)
	const allyMap = enemyMemory.getAllyThreatMap(ally.id)
	assert.equal(allyMap.entityId, ally.id)
	assert.ok(enemyMemory.getReachable(ally.id).isUpToDate(ally.id, ally.cell, ally.mp, 3), "ally zone of this turn, from its cell")
	playAs(world, ally, playBulb)
	assert.equal(enemyMemory.getThreatMap(), leaderMap, "the bulb's own turn does not replace the leader's map either")
	assert.equal(enemyMemory.getAllyThreatMap(ally.id).entityId, ally.id)
})

// Combat 55084891 : à la fin du tour de Kassbi (60 à 70 % des opérations), la carte de danger d'un 2e allié était coupée par le
// plafond de 60 % de MON tour : pas de plan pour lui. Les plans d'alliés ont leur plafond, 95 % (rien ne reste à jouer ensuite).
test("leader: an ally plan is still computed past 60% of the operations, under the 95% team plan ceiling", () => {
	const { world } = teamWorld()
	captureLines(kassbi.turn)
	plans.resetTeamPlans()
	reserve.resetAllyPlansReserve()
	globalThis.System = { operations: 1850000, maxOperations: 3000000 }
	try {
		const lines = captureLines(() => plans.planForAllies(world.me, new LeekProfile(KAMIKAZE), world.enemy.id))
		assert.ok(lines.some((text) => text.startsWith("[Team] plan sent to #9 (bulb)")), teamLines(lines) + lines.filter((t) => t.includes("SEARCH CUT")).join("\n"))
		assert.ok(!lines.some((text) => text.includes("SEARCH CUT")), "no cut")
	} finally {
		delete globalThis.System
	}
})

test("leader: one more ally plan only if the last measured ally plan cost still fits under 95%", () => {
	assert.equal(plans.allyPlanAffordable(2000000, 3000000, 300000), true)
	assert.equal(plans.allyPlanAffordable(2700000, 3000000, 300000), false)
	assert.equal(plans.allyPlanAffordable(2840000, 3000000, 0), true, "first ally plan: no measure yet")
	assert.equal(plans.allyPlanAffordable(5000000, Number.POSITIVE_INFINITY, 300000), true, "outside the game")
})

// Combat 55085491 tour 1 : la recherche du chef a pris 2 831 302 ops (96,7 % au total, plafond de recherche à 95 %) ; `TEAM_PLANS` (95 %)
// n'avait plus rien pour les plans d'alliés (« skipped », ou livre coupé : l'allié joue sans plan, `leader plan: none received`). Le chef qui
// a un allié vivant s'arrête à 95 % moins la réserve de ses plans d'alliés ; les plans d'alliés gardent leur plafond de 95 %.
const MAX_OPS = 3000000
const near = (value, expected) => Math.abs(value - expected) < 1e-9
const reserveLine = (lines) => lines.find((text) => text.startsWith("[Team] ops reserve for ally plans")) ?? ""

/** `System` simulé le temps de `run` : horloge qui avance de `step` opérations à chaque lecture (`step()` rend le pas courant). */
function withClock({ start = 0, step = () => 0 }, run) {
	const clock = { now: start, reads: 0 }
	globalThis.System = { maxOperations: MAX_OPS, get operations() { clock.reads++; clock.now += step(); return clock.now } }
	try {
		return run(clock)
	} finally {
		delete globalThis.System
	}
}

test("ally plans reserve: the primer without a measure, then the measure, capped at half of the global cap", () => {
	assert.deepEqual(reserve.allyPlansReserve(null, MAX_OPS), { fraction: 0.2, source: "primer" })
	assert.deepEqual(reserve.allyPlansReserve(450000, MAX_OPS), { fraction: 0.15, source: "measured" })
	assert.deepEqual(reserve.allyPlansReserve(2000000, MAX_OPS), { fraction: 0.475, source: "capped" }, "a very long ally plan does not starve the leader")
	assert.equal(SEARCH_GLOBAL_FRACTION, 0.95, "the base cap is unchanged")
})

test("ally plans reserve: set at the start of the leader's turn with a living ally, zero for a follower, a bulb, no ally and outside the game", () => {
	const { world, ally } = teamWorld()
	globalThis.System = { operations: 0, maxOperations: MAX_OPS }
	try {
		const arm = (me, leading) => { const lines = captureLines(() => reserve.armAllyPlansReserve(me, leading)); return { cap: searchGlobalCap(), lines } }
		const leader = arm(world.me, true)
		assert.ok(near(leader.cap, 0.75), `leader with a living ally: cap ${leader.cap}`)
		assert.equal(reserveLine(leader.lines), "[Team] ops reserve for ally plans: 600000 ops (20.0 % of 3000000, primer, no ally plan measured yet), leader search cap 75.0 %")
		assert.equal(arm(world.me, false).cap, SEARCH_GLOBAL_FRACTION, "a follower plans for nobody: the reserve of the previous turn does not leak")
		arm(world.me, true)
		assert.equal(arm(ally, true).cap, SEARCH_GLOBAL_FRACTION, "a bulb plans for nobody")
		arm(world.me, true)
		ally.life = 0
		const alone = arm(world.me, true)
		assert.equal(alone.cap, SEARCH_GLOBAL_FRACTION, "no living ally")
		assert.equal(reserveLine(alone.lines), "")
		ally.life = 100
		arm(world.me, true)
		reserve.resetAllyPlansReserve()
		assert.equal(searchGlobalCap(), SEARCH_GLOBAL_FRACTION, "reset by the tests")
	} finally {
		delete globalThis.System
	}
	const outside = captureLines(() => reserve.armAllyPlansReserve(world.me, true))
	assert.equal(searchGlobalCap(), SEARCH_GLOBAL_FRACTION, "no System: no reserve")
	assert.equal(reserveLine(outside), "")
})

test("ally plans reserve: the measure replaces the primer, 0 or a missing measure falls back on the primer, and the reset forgets it", () => {
	const { world } = teamWorld()
	globalThis.System = { operations: 0, maxOperations: MAX_OPS }
	try {
		reserve.noteAllyPlansCost(450000)
		const lines = captureLines(() => reserve.armAllyPlansReserve(world.me, true))
		assert.ok(near(searchGlobalCap(), 0.8), `cap ${searchGlobalCap()}`)
		assert.equal(reserveLine(lines), "[Team] ops reserve for ally plans: 450000 ops (15.0 % of 3000000, measured at the last turn with ally plans), leader search cap 80.0 %")
		reserve.noteAllyPlansCost(2400000)
		const capped = captureLines(() => reserve.armAllyPlansReserve(world.me, true))
		assert.ok(near(searchGlobalCap(), 0.475), "half of the global cap stays for the leader")
		assert.match(reserveLine(capped), /1425000 ops \(47\.5 % of 3000000, measured 2400000 ops, capped at half of the global cap\), leader search cap 47\.5 %$/)
		reserve.noteAllyPlansCost(0)
		reserve.armAllyPlansReserve(world.me, true)
		assert.ok(near(searchGlobalCap(), 0.75), "no usable measure: primer")
		reserve.noteAllyPlansCost(450000)
		reserve.resetAllyPlansReserve()
		reserve.armAllyPlansReserve(world.me, true)
		assert.ok(near(searchGlobalCap(), 0.75), "the reset forgets the measure")
	} finally {
		delete globalThis.System
	}
})

// Sans le correctif, la recherche du chef va jusqu'à 95 % (arrêt vers 2 850 000), `planForAllies` voit plus de 95 % et écrit `skipped` :
// aucun plan pour l'allié. Horloge simulée : 15 000 ops par lecture pendant la recherche du chef, 1 000 ensuite (dès l'envoi des ordres,
// qui précède les plans d'alliés), départ à 1 000 000 (observation faite). Le livre s'arrête à son plafond (75 %) : coupure `global cap`,
// ou, depuis la fiche 107, garde par parent (`beam nodes bound`), juste avant le plafond qu'elle lit dans le reste.
test("leader: its search stops at 95% minus the ally plans reserve, which leaves the ally plan to be computed and sent", () => {
	teamWorld()
	let step = 15000
	const lines = withNetwork({ onSend: () => { step = 1000 } }, () => withClock({ start: 1000000, step: () => step }, () => captureLines(kassbi.turn)))
	const stops = lines.filter((text) => text.startsWith("SEARCH CUT [livre]")).map((text) => Number(/ops=(\d+)\//.exec(text)[1]))
	assert.ok(stops.length > 0, `the leader's book search reaches its cap\n${lines.filter((t) => t.includes("SEARCH CUT")).join("\n")}`)
	assert.ok(stops[0] >= MAX_OPS * 0.70 && stops[0] < MAX_OPS * 0.80, `first stop at ${stops[0]}: at the leader's cap (75 %), far before 95 %`)
	assert.ok(lines.some((text) => text.startsWith("[Team] plan sent to #9 (bulb)")), teamLines(lines))
	// Le plan d'allié n'est pas sauté (`[Team] plan for #<id>: skipped`) ; le `skipped level 3` du livre du chef n'en est pas un.
	assert.ok(!lines.some((text) => text.startsWith("[Team] plan for") && text.includes("skipped")), teamLines(lines))
	assert.equal(searchGlobalCap(), SEARCH_GLOBAL_FRACTION, "the reserve is lifted once the ally plans start")
	assert.match(reserveLine(lines), /primer, no ally plan measured yet\), leader search cap 75\.0 %$/)
})

test("leader: the cost measured at one turn (execution + biggest ally plan) is the reserve of the next turn, logged both times", () => {
	const { world } = teamWorld()
	const turns = [1, 2].map((i) => {
		Object.assign(globalThis.Fight, { turn: 2 + i })
		Object.assign(world.me, { tp: 10, mp: 3 })
		let step = 15000
		return withNetwork({ onSend: () => { step = 1000 } }, () => withClock({ start: 1000000, step: () => step }, () => captureLines(kassbi.turn)))
	})
	const cost = turns[0].find((text) => text.startsWith("[Team] ally plans cost: ")) ?? ""
	const measured = Number(/reserve for the next turns (\d+) ops$/.exec(cost)?.[1])
	assert.ok(measured > 0, cost)
	assert.match(cost, /^\[Team\] ally plans cost: \d+ ops after \d+ ops of leader execution, reserve for the next turns \d+ ops$/)
	const second = reserveLine(turns[1])
	assert.ok(second.startsWith(`[Team] ops reserve for ally plans: ${measured} ops (`) && second.includes("measured at the last turn with ally plans"), second)
	assert.ok(turns[1].some((text) => text.startsWith("[Team] plan sent to #9 (bulb)")), teamLines(turns[1]))
})

test("leader: the ally plans keep the 95% ceiling: the reserve is lifted when they start, for the danger map and the book", () => {
	const { world } = teamWorld()
	captureLines(kassbi.turn)
	globalThis.System = { operations: 0, maxOperations: MAX_OPS }
	try {
		reserve.armAllyPlansReserve(world.me, true)
		assert.ok(near(searchGlobalCap(), 0.75))
		const caps = new Set()
		Object.defineProperty(globalThis.System, "operations", { get() { caps.add(searchGlobalCap()); return 1500000 } })
		const lines = captureLines(() => plans.planForAllies(world.me, new LeekProfile(KAMIKAZE), world.enemy.id))
		assert.ok(lines.some((text) => text.startsWith("[Team] plan sent to #9 (bulb)")), teamLines(lines))
		assert.deepEqual([...caps], [SEARCH_GLOBAL_FRACTION], "every check made by an ally plan reads the base cap")
	} finally {
		delete globalThis.System
	}
})

// Un plan d'allié refusé pour le coût du tour précédent aurait annulé la réserve : le premier allié d'un tour n'est jamais refusé pour son
// coût (la recherche du chef lui a gardé sa place), seul un allié de plus dépend du coût mesuré du plan précédent de CE tour.
test("leader: the first ally plan of a turn is not refused for the cost of the previous turn's plans", () => {
	const { world } = teamWorld()
	captureLines(kassbi.turn)
	const profile = new LeekProfile(KAMIKAZE)
	let now = 1000000
	globalThis.System = { maxOperations: MAX_OPS, get operations() { now += 1000; return now } }
	try {
		const first = captureLines(() => plans.planForAllies(world.me, profile, world.enemy.id))
		assert.ok(first.some((text) => text.startsWith("[Team] plan sent to #9 (bulb)")), teamLines(first))
		now = MAX_OPS * 0.93
		const second = captureLines(() => plans.planForAllies(world.me, profile, world.enemy.id))
		assert.ok(!second.some((text) => text.includes("skipped")), `93 % used, the plan of the turn before cost more than the 2 % left\n${teamLines(second)}`)
	} finally {
		delete globalThis.System
	}
})

test("bulb: its turn lifts the leader's reserve, it shares the module and plans for nobody", () => {
	const { world, ally } = teamWorld()
	captureLines(kassbi.turn)
	const caps = new Set()
	globalThis.System = { maxOperations: MAX_OPS, get operations() { caps.add(searchGlobalCap()); return 1500000 } }
	try {
		reserve.armAllyPlansReserve(world.me, true)
		assert.ok(near(searchGlobalCap(), 0.75))
		playAs(world, ally, playBulb)
		assert.ok(caps.size > 0, "the bulb's search reads the operations")
		assert.deepEqual([...caps], [SEARCH_GLOBAL_FRACTION], "its own search keeps the base cap")
	} finally {
		delete globalThis.System
	}
})

// Hors de son tour, `tp`/`mp` d'un allié sont ses restes (0 juste après une invocation) : le plan part de `maxTP`/`maxMP`.
test("leader: the ally plan starts from the ally's maxTP and maxMP, not from what it has left outside its turn", () => {
	const { ally } = teamWorld()
	Object.assign(ally, { tp: 0, mp: 0, maxTP: 10, maxMP: 3 })
	const lines = captureLines(kassbi.turn)
	const sent = lines.find((text) => text.startsWith("[Team] plan sent to #9 (bulb)")) ?? ""
	assert.match(sent, /target #2, ([1-9]\d*) TP/, teamLines(lines))
})

/** Poireau allié #9 blessé (100/300 PV), 10 PT, l'arme du chef et une puce de soin (25 à 35 PV, 3 PT, portée 0 à 4). */
function woundedLeekWorld() {
	const { world, ally } = teamWorld({ bulb: false })
	ally.maxLife = 300
	ally.chips = [{
		id: 300, name: "bandage", cost: 3, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: false,
		features: [{ type: 2, minValue: 25, maxValue: 35, turns: 0 }]
	}]
	return { world, ally }
}

/** Tour du chef Kassbi avec les messages `inbox` reçus : ses lignes et les plans qu'il a envoyés par message (décodés). */
function leaderTurn(inbox) {
	const sent = []
	const lines = withNetwork({ inbox: () => inbox, onSend: (type, params) => { sent.push(params) } }, () => captureLines(kassbi.turn))
	return { lines, sent: sent.map((params) => plans.decodePlan(params)).filter((plan) => plan !== null) }
}

const shotsOf = (plan) => plan.segments.reduce((sum, [, shots]) => sum + shots, 0)

// Le chef cherche le plan d'un poireau allié avec les poids que celui-ci a annoncés, pas avec les siens (avant : profil du chef, un
// soigneur suivait les poids 0,5 de Kassbi). Allié à 100/300 PV, 10 PT : deux tirs (2 x 22,5 = 45) ou le soin (30 PV) + un tir ;
// poids 0,5 : 15 + 22,5 = 37,5 < 45, deux tirs ; poids 2 : 60 + 22,5 = 82,5, soin puis tir (bascule au-dessus de 0,75).
test("leader: the plan for an allied leek uses the weights it announced: a healer gets a heal where Kassbi's weights fire twice", () => {
	const runs = [[KASSBI, false], [HEALER, true]].map(([weights, heals]) => {
		const { ally } = woundedLeekWorld()
		const { lines, sent } = leaderTurn([teamMessage(ally.id, announcement(weights))])
		return { weights, heals, lines, plan: sent.find((entry) => entry.ally === ally.id) }
	})
	for (const { weights, heals, lines, plan } of runs) {
		assert.ok(plan !== undefined, teamLines(lines))
		assert.deepEqual([plan.protection.includes(300), shotsOf(plan)], heals ? [true, 1] : [false, 2], `selfHeal ${weights.selfHeal}\n${teamLines(lines)}`)
	}
	for (const { weights, lines } of runs) {
		const line = `, announced weights attack 1, kill 0.5, defense 0.5, shield 0, selfHeal ${weights.selfHeal}, allyHeal ${weights.allyHeal}, `
		assert.ok(lines.some((text) => text.startsWith("[Team] plan sent to #9 (leek)") && text.includes(line)), teamLines(lines))
	}
})

test("leader: an allied leek that has not announced its profile gets no plan: it searches itself with its own weights", () => {
	woundedLeekWorld()
	const { lines, sent } = leaderTurn([])
	assert.deepEqual(sent, [])
	assert.ok(lines.includes("[Team] plan for #9: none (profile not yet announced): it searches itself"), teamLines(lines))
})

test("profile encoding: the 9 weights survive the round trip; a foreign or malformed announcement is ignored", () => {
	const weights = new LeekProfile(HEALER).weights
	assert.deepEqual(profiles.encodeProfile(weights), announcement(HEALER))
	assert.deepEqual(profiles.decodeProfile(profiles.encodeProfile(weights)), weights)
	const good = announcement(HEALER)
	for (const bad of [good.slice(0, 9), [...good, 1], ["kassbi-plan-1", ...good.slice(1)], [good[0], -1, ...good.slice(2)],
		[good[0], "1", ...good.slice(2)], [good[0], Number.NaN, ...good.slice(2)], [good[0], Number.POSITIVE_INFINITY, ...good.slice(2)],
		"kassbi-profile-1", null]) {
		assert.equal(profiles.decodeProfile(bad), null, JSON.stringify(bad))
	}
	woundedLeekWorld()
	const { lines, sent } = leaderTurn([teamMessage(9, [good[0], 1, 0.5]), teamMessage(9, ["kassbi-orders-1", 3, 9, 2])])
	assert.deepEqual(sent, [])
	assert.ok(lines.includes("[Team] plan for #9: none (profile not yet announced): it searches itself"), teamLines(lines))
	assert.ok(!lines.some((text) => text.startsWith("[Team] profile of")), teamLines(lines))
})

// Le jeu efface un message à la fin du tour de son destinataire : le profil reçu reste dans le module du chef, journalisé une fois.
test("leader: an announced profile is kept from one turn to the next once its message is gone, and logged only when it changes", () => {
	const { world, ally } = woundedLeekWorld()
	const turns = [[teamMessage(ally.id, announcement(HEALER))], [], [teamMessage(ally.id, announcement(HEALER))]]
	turns.forEach((inbox, i) => {
		Object.assign(globalThis.Fight, { turn: 3 + i })
		Object.assign(world.me, { tp: 10, mp: 3 })
		const { lines, sent } = leaderTurn(inbox)
		const plan = sent.find((entry) => entry.ally === ally.id)
		assert.ok(plan !== undefined && plan.protection.includes(300), `turn ${3 + i}\n${teamLines(lines)}`)
		const logged = lines.filter((text) => text.startsWith("[Team] profile of #9 announced: "))
		assert.deepEqual(logged, i === 0 ? ["[Team] profile of #9 announced: " +
			"attack 1, kill 0.5, defense 0.5, shield 0, selfHeal 2, allyHeal 2, allyBoost 0.5, progress 1.25, survival 1"] : [], `turn ${3 + i}`)
	})
})

test("follower: each leek announces its own weights: Poireautecteur, following Kassbi, sends its healer weights", () => {
	orders.resetTeamOrders()
	plans.resetTeamPlans()
	profiles.resetTeamProfiles()
	makeTurnWorld({ turnNumber: 2, meName: "Poireautecteur", ally: { id: 0, name: "Kassbi", life: 300, maxLife: 300, weapons: [], chips: [],
		effects: [], launchedEffects: [] }, allyAt: [2, 5] })
	const sent = []
	withNetwork({ onSend: (type, params) => { sent.push(params) } }, () => captureLines(poireautecteur.turn))
	assert.deepEqual(sent, [announcement(HEALER)])
})
