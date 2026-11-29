import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld, teamMessage, withNetwork } from "./helpers/turn-world.mjs"

installGlobals()
const plans = await import("../dist/Team/TeamPlans.js")
const orders = await import("../dist/Team/TeamOrders.js")
const support = await import("../dist/Classes/Plannification/AllySupport.js")
const bulbTurn = await import("../dist/Team/BulbTurn.js")
const kassbi = await import("../dist/Main/Kassbi_Book.js")
const subordinate = await import("../dist/Main/Kassbi_Subordinate.js")
const { enemyMemory, observeForBulb } = await import("../dist/Brain/TurnObservation.js")
const { planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")

const KAMIKAZE = { attack: 1, kill: 0.5, defense: 0, shield: 0, selfHeal: 0, allyHeal: 1, allyBoost: 1, progress: 1.25, survival: 0 }
const teamLines = (lines) => lines.filter((text) => text.startsWith("[Team]")).join("\n")

/** Kassbi (chef, `me` du monde) et un allié en (5,7) avec la même arme : bulbe ou poireau. */
function teamWorld({ bulb = true } = {}) {
	orders.resetTeamOrders()
	plans.resetTeamPlans()
	support.resetAllyTp()
	plans.resetAllyPlanCost()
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
	const inbox = []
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

// Combat de test (version 4e2095d), tour 5 : personne n'a bougé, le plan annonçait 104,4 de danger à sa case finale, la carte du
// suiveur au moins 175,7 sur toutes ses cases ; exécuté tel quel, 172 PV perdus sur ~209. Ici, l'arme ennemie est renforcée
// après le calcul du chef : sa carte sous-estime, celle du suiveur (bulbe, puis poireau subalterne) non.
test("follower: a leader plan whose final cell is more dangerous on its own map is rejected; its own book keeps the intent", () => {
	const strengthen = (enemy) => { enemy.weapon = { ...enemy.weapon, features: [{ type: 1, minValue: 40, maxValue: 40 }] } }
	const underestimated = /^\[Team\] leader plan for #9: danger underestimated \(own (\d+\.\d) > plan (\d+\.\d) at \(\d+,\d+\)\), own plan inspired by it \(target #2\)$/
	const bulbWorld = teamWorld()
	captureLines(kassbi.turn)
	strengthen(bulbWorld.world.enemy)
	const bulb = playAs(bulbWorld.world, bulbWorld.ally, playBulb)
	const line = bulb.lines.find((text) => underestimated.test(text))
	assert.ok(line, teamLines(bulb.lines))
	const [, own, announced] = line.match(underestimated)
	assert.ok(Number(own) > Number(announced), line)
	assert.ok(bulb.lines.some((text) => text.startsWith("[Book] chosen")), "its own book searches")
	const { world, ally } = teamWorld({ bulb: false })
	const inbox = []
	withNetwork({ inbox: () => inbox, onSend: (type, params) => { inbox.push(teamMessage(world.me.id, params, type)) } }, () => {
		captureLines(kassbi.turn)
		strengthen(world.enemy)
		const { lines } = playAs(world, ally, subordinate.turn)
		assert.ok(lines.some((text) => underestimated.test(text)), teamLines(lines))
		assert.ok(!lines.some((text) => text.includes("[Book] planning ops") && text.includes("plan leader plan")))
	})
})

// Règle seule : plan reçu par message, carte du suiveur posée à la main. Plus dangereuse que l'annonce : rejet, même cible et même
// soutien d'allié ; même danger (au bruit des virgules près), case absente, carte tronquée ou absente : exécuté tel quel.
test("follower: the danger check rejects only a final cell that its own untruncated map rates above the announced danger", () => {
	const { world, ally } = teamWorld({ bulb: false })
	ally.chips = [{ id: 300, name: "bandage", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: false,
		features: [{ type: 2, minValue: 25, maxValue: 35 }] }]
	const sent = plans.sentPlanOf(world.me.id, ally, { ...sentPlanInput(world, ally), weaponShots: 1, tpUsed: 6 })
	assert.deepEqual([sent.destination, sent.danger], [[5, 6], 3])
	const reachable = computeReachableCells(ally, ally.mp, 3)
	const mapOf = (danger, { at = world.cell(5, 6), truncated = false } = {}) => new ThreatMap(ally.id, 3,
		new Map([[at.x * 4096 + at.y, { cell: at, mpCost: 1, danger, breakdown: [] }]]),
		{ truncated, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0, candidateCells: 1 })
	const follow = (threat) => {
		let result
		const lines = withNetwork({ inbox: () => [teamMessage(world.me.id, plans.encodePlan(sent))] },
			() => captureLines(() => { result = plans.followerPlanning(ally, world.me.id, reachable, false, threat) }))
		return { result, line: lines.find((text) => text.startsWith("[Team] leader plan")) }
	}
	const rejected = follow(mapOf(53))
	assert.equal(rejected.line, "[Team] leader plan for #9: danger underestimated (own 53.0 > plan 3.0 at (5,6)), own plan inspired by it " +
		"(target #2, ally heal #1)")
	assert.deepEqual(rejected.result, { plan: null, focus: world.enemy.id, allyAid: { allyId: world.me.id, kind: "heal" } })
	const asIs = "[Team] leader plan for #9: executed as is (target #2)"
	for (const [threat, why] of [[mapOf(3), "same danger"], [mapOf(3 + 1e-9), "floating-point noise"], [mapOf(53, { at: world.cell(6, 7) }), "cell absent"],
		[mapOf(53, { truncated: true }), "truncated map"], [null, "no map"]]) {
		const { result, line } = follow(threat)
		assert.equal(line, asIs, why)
		assert.equal(result.plan?.destination, world.cell(5, 6), why)
	}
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
	plans.resetAllyPlanCost()
	globalThis.System = { operations: 1850000, maxOperations: 3000000 }
	try {
		const lines = captureLines(() => plans.planForAllies(world.me, new LeekProfile(), new LeekProfile(KAMIKAZE), world.enemy.id))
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

// Hors de son tour, `tp`/`mp` d'un allié sont ses restes (0 juste après une invocation) : le plan part de `maxTP`/`maxMP`.
test("leader: the ally plan starts from the ally's maxTP and maxMP, not from what it has left outside its turn", () => {
	const { ally } = teamWorld()
	Object.assign(ally, { tp: 0, mp: 0, maxTP: 10, maxMP: 3 })
	const lines = captureLines(kassbi.turn)
	const sent = lines.find((text) => text.startsWith("[Team] plan sent to #9 (bulb)")) ?? ""
	assert.match(sent, /target #2, ([1-9]\d*) TP/, teamLines(lines))
})
