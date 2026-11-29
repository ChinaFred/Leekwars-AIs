import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld, teamMessage, withNetwork } from "./helpers/turn-world.mjs"

installGlobals()
const plans = await import("../dist/Team/TeamPlans.js")
const profiles = await import("../dist/Team/TeamProfiles.js")
const orders = await import("../dist/Team/TeamOrders.js")
const support = await import("../dist/Classes/Plannification/AllySupport.js")
const bulbTurn = await import("../dist/Team/BulbTurn.js")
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
	plans.resetAllyPlanCost()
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
