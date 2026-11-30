import assert from "node:assert/strict"
import test from "node:test"
import { engineLineOfSight } from "./helpers/engine-sight.mjs"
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
const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")

const KAMIKAZE = { attack: 1, kill: 0.5, defense: 0, shield: 0, selfHeal: 0, allyHeal: 1, allyBoost: 1, progress: 1.25, survival: 0 }
/** Poids de Kassbi et du subalterne (`Main/`), et ceux du soigneur Poireautecteur (soin perso et allié à 2). */
const KASSBI = { attack: 1, kill: 0.5, defense: 1, shield: 0, selfHeal: 0.5, allyHeal: 0.5, allyBoost: 0.5, progress: 1.25, survival: 1 }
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
	support.resetPlannedDamage()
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

// Fiche 109 (journal 55084891, tour 28 : le plan du chef pour son bulbe retenait la protéine, s 82,5, contre le bandage, s 30,8, avec
// `dmg 0.0` sur les trois tours de son enchaînement). Kassbi blessé (100/300, tirs de 50), ennemi à 25 cases : son livre ne prévoit aucun
// tir aux tours suivants ; le bulbe (4 PT) n'a les PT que d'une puce. Avant : protéine (gain d'un tour, 90, x 1,5) contre 2 x 30.
// Fiche 304 (réécrit) : le choix se fait au tour du bulbe, par son propre livre (poids des bulbes), et non plus dans le plan du chef.
test("bulb: after the leader's turn, its own book bandages the leader rather than boosting the damage the leader does not plan", () => {
	const { world, ally } = teamWorld()
	world.me.life = 100
	world.me.agility = 0
	world.me.weapon = { ...world.me.weapon, features: [{ type: 1, minValue: 50, maxValue: 50 }] }
	world.me.weapons = [world.me.weapon]
	world.enemy.cell.entity = null
	world.enemy.cell = world.cell(30, 5)
	world.enemy.cell.entity = world.enemy
	Object.assign(ally, { tp: 4, maxTP: 4 })
	ally.chips = [
		{ id: 300, name: "bandage", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, features: [{ type: 2, minValue: 25, maxValue: 35, turns: 0 }] },
		{ id: 310, name: "protein", cost: 3, cooldown: 3, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: false, features: [{ type: 6, minValue: 80, maxValue: 100, turns: 2 }] }
	]
	captureLines(kassbi.turn)
	assert.ok(support.plannedDamageOf(world.me.id)?.every((turn) => turn.damage === 0), JSON.stringify(support.plannedDamageOf(world.me.id)))
	const { lines } = playAs(world, ally, () => bulbTurn.playBulbTurn(new LeekProfile(BULB_WEIGHTS)))
	const chosen = lines.find((text) => text.startsWith("[Book] chosen")) ?? ""
	assert.ok(chosen.includes(" ally heal:bandage>#1 ") && !chosen.includes("ally boost"), `${chosen}\n${teamLines(lines)}`)
})

// Fiche 303, test B (réécrit, fiche 304) : le bulbe observe à chaque tour (sa carte est refaite depuis les positions actuelles, ici après
// un déplacement de l'ennemi) et cherche son plan ; le chef ne calcule plus sa carte en fin de tour.
test("bulb: at its turn it observes (its map is rebuilt from the current positions) and plays its own book", () => {
	const { world, ally } = teamWorld()
	captureLines(kassbi.turn)
	const leaderMade = enemyMemory.getAllyThreatMap(ally.id)
	const from = world.enemy.cell, to = world.cell(10, 6)
	from.entity = null; from.empty = true; to.entity = world.enemy; to.empty = false; world.enemy.cell = to
	const { lines, actions } = playAs(world, ally, playBulb)
	const rebuilt = enemyMemory.getAllyThreatMap(ally.id)
	assert.ok(rebuilt !== null && rebuilt !== leaderMade && rebuilt.entityId === ally.id, "rebuilt from the current positions")
	assert.ok(lines.some((text) => text.startsWith("[Book] chosen")), teamLines(lines))
	assert.ok(actions.includes("shoot"), actions.join(","))
})

// Fiche 302, commit 1 (réécrit, fiche 304). Kassbi blessé après son tour ; le bulbe a une puce de soin prête (2 PT) et reçoit par message
// un plan (périmé : ennemi listé à une autre case) qui prévoyait un boost de Kassbi. Avant la fiche 302 ce boost était le seul soutien
// permis ; avant la fiche 304 le plan était lu (« own plan inspired by it »). Le bulbe ne lit plus aucun plan : son livre choisit sur les
// PV réels, soin (30 PV) puis deux tirs, 10 PT.
test("bulb: a leader plan in its messages is not read; its own book heals the wounded leader when the heal scores best", () => {
	const { world, ally } = teamWorld()
	const bandage = { id: 300, name: "bandage", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: false,
		features: [{ type: 2, minValue: 25, maxValue: 35, turns: 0 }] }
	ally.chips = [bandage]
	captureLines(kassbi.turn)
	plans.resetTeamPlans()
	world.me.life = 100
	const sent = {
		turn: 3, leader: world.me.id, ally: ally.id, origin: [5, 7], target: world.enemy.id, shot: [5, 7], destination: [5, 7], beforeMp: 0, afterMp: 0,
		tpUsed: 8, segments: [[ally.weapon.id, 2]], chips: [], chipAims: [], protection: [], boosts: [], tpGain: 0, mpBoost: -1, mpGain: 0,
		supports: [[301, world.me.id, "boost"]], enemies: [[world.enemy.id, 11, 5]], laserAllies: [], usefulDamage: 45, danger: 0, score: 45
	}
	const { lines, actions } = withNetwork({ inbox: () => [teamMessage(world.me.id, plans.encodePlan(sent))] }, () => playAs(world, ally, () => {
		ally.canUseChip = (chip, target) => chip.currentCooldown === 0 && chip.cost <= ally.tp && ally.distance(target) >= chip.minRange &&
			ally.distance(target) <= chip.maxRange
		ally.useChip = (chip, target) => {
			world.actions.push(`heal:${target.id}`)
			ally.tp -= chip.cost
			chip.currentCooldown = chip.cooldown
			target.life = Math.min(target.maxLife, target.life + 30)
			return 1
		}
		playBulb()
	}))
	assert.ok(!lines.some((text) => text.startsWith("[Team] leader plan")), "no leader plan read\n" + teamLines(lines))
	const chosen = lines.find((text) => text.startsWith("[Book] chosen")) ?? ""
	assert.match(chosen, / ally heal:bandage>#1 /, chosen)
	assert.deepEqual(actions.filter((action) => action !== "move"), ["heal:1", "shoot", "shoot"], `${teamLines(lines)}\n${chosen}`)
	assert.equal(world.me.life, 130)
})

/** Plan du chef pour le poireau #9 tel qu'il voyageait par message : 1 PM vers (5,6), `shots` tirs sur l'ennemi #2 resté en (10,5). */
const leekPlanMessage = (world, ally, shots) => teamMessage(world.me.id, plans.encodePlan({
	turn: 3, leader: world.me.id, ally: ally.id, origin: [5, 7], target: world.enemy.id, shot: [5, 6], destination: [5, 6], beforeMp: 1, afterMp: 0,
	tpUsed: 4 * shots, segments: [[ally.weapon.id, shots]], chips: [], chipAims: [], protection: [], boosts: [], tpGain: 0, mpBoost: -1, mpGain: 0,
	supports: [], enemies: [[world.enemy.id, 10, 5]], laserAllies: [], usefulDamage: 22.5 * shots, danger: 0, score: 22.5 * shots
}))

// Fiche 301, test A. Avant : le chef calculait un plan pour chaque poireau allié (0,5 à 1,2 M d'opérations par plan, 21 combats à deux
// poireaux de la version 7ed890c) et l'envoyait ; un ennemi joue entre les deux, le plan était lu sur un état qui avait changé.
test("leader: no plan is computed or sent for an allied leek, whether it announced its profile or not", () => {
	for (const announced of [true, false]) {
		const { ally } = teamWorld({ bulb: false })
		const { lines, sent } = leaderTurn(announced ? [teamMessage(ally.id, announcement(KASSBI))] : [])
		assert.deepEqual(sent, [], `announced ${announced}: no kassbi-plan-1 message`)
		assert.ok(!lines.some((text) => text.startsWith("[Team] plan sent to #9") || text.startsWith("[Team] plan for #9")), teamLines(lines))
		assert.equal(profiles.announcedProfile(ally.id) !== null, announced, "the announcement is still read and kept")
	}
})

// Fiche 301, test B : le plan reçu ne fait qu'UN tir ; exécuté tel quel (avant) le suiveur tirait une fois, son livre en tire deux.
test("subordinate: a leader plan received by message is not read; it searches its own plan on the real state", () => {
	const { world, ally } = teamWorld({ bulb: false })
	const inbox = [leekPlanMessage(world, ally, 1)]
	const { lines, actions } = withNetwork({ inbox: () => inbox }, () => playAs(world, ally, subordinate.turn))
	assert.ok(!lines.some((text) => text.startsWith("[Team] leader plan for #9")), teamLines(lines))
	assert.ok(lines.some((text) => text.startsWith("[Book] chosen")), "its own search")
	const planning = lines.find((text) => text.includes("[Book] planning ops")) ?? ""
	assert.match(planning, /plan found$/)
	assert.deepEqual(actions.filter((action) => action === "shoot"), ["shoot", "shoot"], actions.join(","))
})

// Fiche 301, plan périmé (sonde `v2-plan-perime.mjs`, cas 1) : le chef a prévu 2 tirs sur A ; A joue SANS bouger et pose un bouclier absolu
// de 30 (chaque tir de 20 à 25 y fait 0) ; `bindPlan` ne voit ni PV ni boucliers : avant, « executed as is », 8 PT pour 0 dégât. Le gain
// complet (frapper B, non protégé) demande la fiche 302 : la cible désignée A, touchable, restreint encore le livre du suiveur.
test("subordinate: a leader plan made stale by an enemy that shielded itself without moving is not executed as is", () => {
	const { world, ally } = teamWorld({ bulb: false })
	const other = { id: 3, name: "B", level: 10, life: 300, maxLife: 300, mp: 3, tp: 10, strength: 0, agility: 0, wisdom: 0, resistance: 0, science: 0,
		magic: 0, weapon: world.enemy.weapon, weapons: [], chips: [], effects: [], launchedEffects: [], absoluteShield: 0, relativeShield: 0 }
	const at = world.cell(9, 8)
	at.entity = other; at.empty = false; other.cell = at
	const foes = [world.enemy, other]
	Object.assign(globalThis.Fight, { getAliveEnemies: () => foes.filter((e) => e.life > 0), getEnemies: () => foes })
	const inbox = [leekPlanMessage(world, ally, 2)]
	Object.assign(world.enemy, { absoluteShield: 30, effects: [{ type: 3, value: 30, turns: 3 }] })
	const { lines } = withNetwork({ inbox: () => inbox }, () => playAs(world, ally, subordinate.turn))
	assert.ok(!lines.some((text) => text.includes("executed as is")), teamLines(lines))
	const planning = lines.find((text) => text.includes("[Book] planning ops")) ?? ""
	assert.ok(planning !== "" && !planning.endsWith("plan leader plan"), `its own book runs: ${planning}`)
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

// La zone et la carte d'un bulbe sont rangées dans SON entrée de la mémoire de l'invocateur ; la zone et la carte du chef restent les
// siennes. Fiche 304 (réécrit) : le bulbe les calcule lui-même à son tour (avant : le chef, pour le plan qu'il lui envoyait).
test("memory: the zone and threat map a bulb computes at its turn are stored in its entry, the leader keeps its own", () => {
	const { world, ally } = teamWorld()
	captureLines(kassbi.turn)
	const leaderMap = enemyMemory.getThreatMap()
	assert.equal(leaderMap.entityId, world.me.id)
	const start = ally.cell, mp = ally.mp
	playAs(world, ally, playBulb)
	assert.equal(enemyMemory.getThreatMap(), leaderMap, "the bulb's turn does not replace the leader's map")
	assert.equal(enemyMemory.getAllyThreatMap(ally.id).entityId, ally.id)
	assert.ok(enemyMemory.getReachable(ally.id).isUpToDate(ally.id, start, mp, 3), "its zone of this turn, from its cell")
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

// ---- Fiche 304, voie A (décision de l'éleveur, 30 novembre 2026) : le chef ne calcule plus de plan pour ses bulbes ni de réserve ; chaque
// bulbe cherche le sien à son tour, sur l'état réel, avec la cible désignée par le chef (ordre lu sur le tableau du module). ----

// Test 3. Avant : le chef qui avait un bulbe vivant posait une réserve (amorce 20 % : sa recherche s'arrêtait à 75 %), calculait le plan du
// bulbe en fin de tour et l'envoyait (`[Team] plan sent`) ; le bulbe l'exécutait tel quel, sans recherche (aucune ligne `[Book] chosen`).
test("leader with a living bulb: no plan sent, no reserve, its search reads the 95 % cap; the bulb searches its own plan", () => {
	const { world, ally } = teamWorld()
	const caps = new Set()
	globalThis.System = { maxOperations: MAX_OPS, get operations() { caps.add(searchGlobalCap()); return 1000000 } }
	try {
		const leader = captureLines(kassbi.turn)
		assert.ok(!leader.some((text) => /^\[Team\] (plan sent|plan for|ops reserve|ally plans cost)/.test(text)), teamLines(leader))
		assert.deepEqual([...caps], [SEARCH_GLOBAL_FRACTION], "every check of the leader's search reads the base cap")
		assert.ok(leader.includes("[Team] orders: focus #2 (leader plan), no message channel"), teamLines(leader))
		const { lines, actions } = playAs(world, ally, playBulb)
		assert.equal(lines.filter((text) => text.startsWith("[Book] chosen")).length, 1, teamLines(lines))
		assert.ok(lines.includes("[Team] bulb #9: leader #1, focus #2"), `the designated target reaches the bulb\n${teamLines(lines)}`)
		assert.ok(!lines.some((text) => text.startsWith("[Team] leader plan")), teamLines(lines))
		assert.ok(actions.includes("shoot"), actions.join(","))
	} finally {
		delete globalThis.System
	}
})

/** Kassbi (chef, `me` du monde) et les bulbes `bulbs` de notre éleveur (invocateur : Kassbi), `walls` : cases obstacles. */
function bulbsWorld({ enemyAt = [10, 5], bulbs, walls = [] }) {
	orders.resetTeamOrders()
	plans.resetTeamPlans()
	profiles.resetTeamProfiles()
	support.resetAllyTp()
	support.resetPlannedDamage()
	reserve.resetAllyPlansReserve()
	const world = makeTurnWorld({ turnNumber: 3, meName: "Kassbi", enemyAt })
	for (const [x, y] of walls) Object.assign(world.cell(x, y), { obstacle: true, empty: false })
	const made = bulbs.map(({ id, at, ...rest }) => {
		const bulb = { id, name: "puny_bulb", level: 10, life: 100, maxLife: 100, mp: 3, maxMP: 3, tp: 10, maxTP: 10, strength: 0, agility: 0, wisdom: 0,
			science: 0, magic: 0, resistance: 0, chips: [], effects: [], launchedEffects: [], summoned: true, weapon: { ...world.me.weapon }, ...rest }
		bulb.weapons ??= [bulb.weapon]
		Object.defineProperty(bulb, "summoner", { get: () => world.me })
		placeOn(bulb, world.cell(at[0], at[1]))
		return bulb
	})
	globalThis.Fight.getAllies = () => [world.me, ...made]
	return { world, bulbs: made }
}

/** Pose `entity` sur `cell` (sa case d'avant est libérée). */
function placeOn(entity, cell) {
	if (entity.cell !== undefined) Object.assign(entity.cell, { entity: null, empty: true })
	Object.assign(cell, { entity, empty: false })
	entity.cell = cell
}

// Test 2 (sonde `v3-collision-naturelle.mjs`). Deux bulbes à 3 PM : leur griffe (portée 1, 50 dégâts) ne touche l'ennemi que depuis (13,5)
// (murs en (14,4), (14,6), (15,5)), leur pistolet (portée 1 à 6, 15 dégâts) de plus loin. Avant : le chef calculait les deux plans sur le
// même état et envoyait les deux bulbes tirer depuis (13,5) ; le premier s'y posait, le second trouvait sa case prise (`shot cell blocked`)
// et gardait ses 10 PT. Chacun cherche maintenant sur l'état réel de son tour : le second tire au pistolet depuis une autre case.
test("bulbs: two bulbs whose best shot starts from the same cell both play: the second shoots from another cell", () => {
	const arms = () => {
		const claw = { id: 50, name: "claw", cost: 4, minRange: 1, maxRange: 1, needsLos: false, maxUses: -1, features: [{ type: 1, minValue: 50, maxValue: 50 }] }
		return { weapon: claw, weapons: [claw, { id: 39, name: "pistol", cost: 4, minRange: 1, maxRange: 6, needsLos: false, maxUses: -1,
			features: [{ type: 1, minValue: 15, maxValue: 15 }] }] }
	}
	const { world, bulbs: [first, second] } = bulbsWorld({ enemyAt: [14, 5], walls: [[14, 4], [14, 6], [15, 5]],
		bulbs: [{ id: 8, at: [11, 4], ...arms() }, { id: 9, at: [11, 6], ...arms() }] })
	captureLines(kassbi.turn)
	const one = playAs(world, first, playBulb)
	assert.deepEqual([one.actions.filter((action) => action === "shoot").length, first.cell.x, first.cell.y], [2, 13, 5], teamLines(one.lines))
	const two = playAs(world, second, playBulb)
	assert.ok(!two.lines.some((text) => text.includes("shot cell blocked")), teamLines(two.lines))
	assert.deepEqual(two.actions.filter((action) => action === "shoot"), ["shoot", "shoot"], `${two.actions.join(",")}\n${teamLines(two.lines)}`)
	assert.ok(second.cell.x !== 13 || second.cell.y !== 5)
})

// Test 1 (combat 55084891, manche 10, sonde `v5-combat-55084891-t10.mjs` : le bulbe #3 se pose en 391, sur la ligne du bulbe #2 (408) vers
// le chef (321) ; le plan du chef, calculé avant, faisait lancer le bandage depuis 408 : refusé par le jeu, 4 PT perdus). Monde réduit, ligne
// de vue du moteur (`engine-sight.mjs`) : Kassbi blessé en (5,5), immobile ; bulbe #9 en (7,5), 4 PT, un bandage (portée 0 à 2, ligne de
// vue) ; ennemi hors de portée. Après le tour du chef, le bulbe #8 se pose en (6,5), entre les deux. Avant : plan du chef exécuté tel quel,
// `chip unavailable: bandage`. Le bulbe cherche maintenant sur l'état réel : il soigne Kassbi depuis une case d'où il le voit.
test("bulbs: when the first bulb lands on the line of the second toward the leader, the second still heals the leader from another cell", () => {
	const bandage = { id: 300, name: "bandage", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 2, needsLos: true,
		features: [{ type: 2, minValue: 25, maxValue: 35, turns: 0 }] }
	const { world, bulbs: [lander, healer] } = bulbsWorld({ enemyAt: [25, 5],
		bulbs: [{ id: 8, at: [3, 9] }, { id: 9, at: [7, 5], tp: 4, maxTP: 4, chips: [bandage] }] })
	Object.assign(world.me, { life: 100, mp: 0 })
	globalThis.Field.lineOfSight = engineLineOfSight((x, y) => world.cell(x, y), () => globalThis.Fight.me.cell)
	captureLines(kassbi.turn)
	placeOn(lander, world.cell(6, 5))
	const { lines, actions } = playAs(world, healer, () => {
		healer.canUseChip = (chip, target) => chip.currentCooldown === 0 && chip.cost <= healer.tp && healer.distance(target) >= chip.minRange &&
			healer.distance(target) <= chip.maxRange && (!chip.needsLos || globalThis.Field.lineOfSight(healer.cell, target.cell))
		healer.useChip = (chip, target) => {
			world.actions.push(`heal:${target.id}`)
			healer.tp -= chip.cost
			target.life = Math.min(target.maxLife, target.life + 30)
			return 1
		}
		playBulb()
	})
	assert.ok(!lines.some((text) => text.includes("chip unavailable")), teamLines(lines))
	assert.deepEqual(actions.filter((action) => action.startsWith("heal")), ["heal:1"], `${actions.join(",")}\n${teamLines(lines)}`)
	assert.equal(world.me.life, 130)
})

// Passe 1 de la fiche 304 (combat 55109809, tour 4) : protéine du bulbe prête, celle de Kassbi en recharge, Kassbi non boosté. Le jeu donne
// la recharge d'une puce pour l'entité qui joue (`chip.currentCooldown`, objet puce partagé) : le livre que le chef calculait pour son bulbe
// y lisait la recharge de Kassbi et ne proposait jamais la protéine (182 tours de J2). Le bulbe cherche à son tour avec les poids des
// bulbes (`BULB_WEIGHTS`, ceux de `Kassbi_Book.ts`) : il la lance sur Kassbi, qui prévoit de tirer (2 tirs par tour, 45) :
// 1,5 x (0,88 + 0,63) x 40,5 = 91,8, plus un tir (0,4 x 22,5), contre deux tirs (0,4 x 45).
test("bulb: its protein is ready while the leader's cools down: at its own turn it casts it on the leader, who is not boosted", () => {
	const { world, ally } = teamWorld()
	const protein = { id: 310, name: "protein", cost: 3, cooldown: 3, minRange: 0, maxRange: 4, needsLos: false,
		get currentCooldown() { return globalThis.Fight.me.id === world.me.id ? 2 : 0 }, features: [{ type: 6, minValue: 80, maxValue: 100, turns: 2 }] }
	// Champs que le jeu donne toujours (son tir modélisé en dépend : PT maximaux, agilité des critiques).
	Object.assign(world.me, { chips: [protein], maxTP: 10, agility: 0 })
	ally.chips = [protein]
	captureLines(kassbi.turn)
	assert.ok(support.plannedDamageOf(world.me.id)?.some((turn) => turn.damage > 0), JSON.stringify(support.plannedDamageOf(world.me.id)))
	assert.deepEqual(world.me.effects, [], "the leader is not boosted")
	const { lines, actions } = playAs(world, ally, () => {
		ally.canUseChip = (chip, target) => chip.currentCooldown === 0 && chip.cost <= ally.tp && ally.distance(target) >= chip.minRange &&
			ally.distance(target) <= chip.maxRange
		ally.useChip = (chip, target) => { world.actions.push(`${chip.name}:${target.id}`); ally.tp -= chip.cost; return 1 }
		bulbTurn.playBulbTurn(new LeekProfile(BULB_WEIGHTS))
	})
	assert.ok(actions.includes("protein:1"), `${actions.join(",")}\n${teamLines(lines)}`)
})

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

// Fiche 301, test C : la réserve garde la place d'un plan d'allié ; un poireau allié n'en reçoit plus, il n'arme donc rien. Avant : tout
// allié vivant posait l'amorce de 20 % à chaque tour, la recherche du chef s'arrêtait à 75 % pour un plan qui n'était plus calculé.
test("ally plans reserve: an allied leek alone sets no reserve (it gets no plan), a living bulb still does", () => {
	const arm = (me) => { const lines = captureLines(() => reserve.armAllyPlansReserve(me, true)); return { cap: searchGlobalCap(), line: reserveLine(lines) } }
	globalThis.System = { operations: 0, maxOperations: MAX_OPS }
	try {
		const leek = teamWorld({ bulb: false })
		assert.deepEqual(arm(leek.world.me), { cap: SEARCH_GLOBAL_FRACTION, line: "" }, "allied leek only: the leader keeps its 95 %")
		const bulb = teamWorld()
		assert.ok(near(arm(bulb.world.me).cap, 0.75), "a living bulb gets a plan: reserve set")
	} finally {
		reserve.resetAllyPlansReserve()
		delete globalThis.System
	}
})

// Fiche 301, test D. Avant : tout bulbe allié vivant, même celui d'un autre éleveur, armait la réserve (plafond 75 %) et recevait un plan
// calculé et diffusé ; `sendAll` écrit dans la boîte de toutes les IA de l'équipe (100 opérations par message à la charge du lecteur).
test("leader: allies of another farmer (a leek and its bulb) set no reserve, get no plan and no message", () => {
	teamWorld()
	const stranger = { id: 9, name: "Zombizou", farmerID: 512, level: 300, life: 3000, maxLife: 3000, mp: 6, tp: 20, strength: 0, agility: 0, wisdom: 0,
		science: 0, magic: 0, resistance: 0, weapon: null, weapons: [], chips: [], effects: [], launchedEffects: [], summoned: false }
	const world = makeTurnWorld({ turnNumber: 3, meName: "Kassbi", ally: stranger, allyAt: [5, 7] })
	const bulb = { id: 10, name: "puny_bulb", level: 10, life: 100, maxLife: 100, mp: 3, tp: 10, strength: 0, agility: 0, wisdom: 0, science: 0, magic: 0,
		resistance: 0, weapon: { ...world.me.weapon }, chips: [], effects: [], launchedEffects: [], summoned: true, summoner: stranger }
	bulb.weapons = [bulb.weapon]
	const at = world.cell(5, 8)
	at.entity = bulb; at.empty = false; bulb.cell = at
	globalThis.Fight.getAllies = () => [world.me, stranger, bulb]
	const caps = new Set()
	let sends = 0
	globalThis.System = { maxOperations: MAX_OPS, get operations() { caps.add(searchGlobalCap()); return 1000000 } }
	try {
		const lines = withNetwork({ onSend: () => { sends++ } }, () => captureLines(kassbi.turn))
		assert.deepEqual([...caps], [SEARCH_GLOBAL_FRACTION], "the leader's search keeps its 95 %")
		assert.ok(!lines.some((text) => text.startsWith("[Team] ops reserve") || text.startsWith("[Team] plan sent") || text.startsWith("[Team] plan for")), teamLines(lines))
		assert.equal(sends, 0, "no sendAll: nobody of ours would read it")
		assert.ok(lines.some((text) => text.startsWith("[Book] chosen")), "the leader still plays its book")
	} finally {
		delete globalThis.System
	}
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

// Fiche 304 (réécrit ; avant : la recherche du chef qui avait un bulbe vivant s'arrêtait à 95 % moins la réserve de ses plans d'alliés,
// amorce 20 % : vers 75 %, pour laisser la place au plan du bulbe). Il ne calcule plus de plan pour ses bulbes : sa recherche va jusqu'au
// plafond de base. Horloge simulée : 15 000 ops par lecture, départ à 1 000 000 (observation faite). Avant, première coupure du livre vers
// 2 245 000 (75 %) ; maintenant le niveau 2 va jusqu'au plafond de 95 % et la coupure (niveau 3 refusé) est écrite au-delà.
test("leader with a living bulb: its search goes up to the base cap of 95 %, no reserve is kept for ally plans", () => {
	teamWorld()
	const lines = withNetwork({}, () => withClock({ start: 1000000, step: () => 15000 }, () => captureLines(kassbi.turn)))
	const stops = lines.filter((text) => text.startsWith("SEARCH CUT [livre]")).map((text) => Number(/ops=(\d+)\//.exec(text)[1]))
	assert.ok(stops.length > 0, `the leader's book search reaches its cap\n${lines.filter((t) => t.includes("SEARCH CUT")).join("\n")}`)
	assert.ok(stops[0] >= MAX_OPS * 0.90, `first stop at ${stops[0]}: at the base cap (95 %), past the old 75 %`)
	assert.equal(reserveLine(lines), "")
	assert.ok(!lines.some((text) => text.startsWith("[Team] plan")), teamLines(lines))
})

// Fiche 304 (réécrit) : le chef ne pose plus de réserve (`planForAllies` et `armAllyPlansReserve` sans appelant, retrait : fiche 305).
// La chaîne reste vérifiée sur ces deux fonctions tant qu'elles existent : le coût noté par les plans d'un tour est la réserve du suivant.
test("ally plans reserve: the cost measured by the ally plans of one turn is the reserve set at the next, logged both times", () => {
	const { world } = teamWorld()
	captureLines(kassbi.turn)
	let now = 1000000
	globalThis.System = { maxOperations: MAX_OPS, get operations() { now += 1000; return now } }
	try {
		const first = captureLines(() => plans.planForAllies(world.me, new LeekProfile(KAMIKAZE), world.enemy.id, 5000))
		const cost = first.find((text) => text.startsWith("[Team] ally plans cost: ")) ?? ""
		const measured = Number(/reserve for the next turns (\d+) ops$/.exec(cost)?.[1])
		assert.ok(measured > 5000, cost)
		assert.match(cost, /^\[Team\] ally plans cost: \d+ ops after 5000 ops of leader execution, reserve for the next turns \d+ ops$/)
		const second = reserveLine(captureLines(() => reserve.armAllyPlansReserve(world.me, true)))
		assert.ok(second.startsWith(`[Team] ops reserve for ally plans: ${measured} ops (`) && second.includes("measured at the last turn with ally plans"), second)
	} finally {
		reserve.resetAllyPlansReserve()
		delete globalThis.System
	}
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

// Fiche 303, commit 2. Le compteur d'un bulbe part du report hôte du chef et des bulbes précédents (1 à 1,6 M sur 3 M mesurés, combat
// 55084891). Avant : sa carte de danger s'arrêtait à 60 % du TOTAL ; à une entrée de 1,81 M (sonde `probe_bulb_entry.mjs`) elle était
// coupée avant sa première case, le livre refusait de jouer (données tronquées) et le plan B marchait sans rien lancer.
const { OPS_BUDGET, bulbThreatMapFraction } = await import("../dist/Toolbox/Budgets.js")

/** Tour du bulbe #9 sans plan du chef, son compteur partant de `entry` (horloge croissante : 50 opérations par lecture). */
function bulbFromEntry(entry) {
	const { world, ally } = teamWorld()
	const played = withClock({ start: entry, step: () => 50 }, () => playAs(world, ally, playBulb))
	return { ...played, chosen: played.lines.find((text) => text.startsWith("[Book] chosen")) ?? null,
		mapCut: played.lines.filter((text) => text.startsWith("SEARCH CUT [carte de danger]")) }
}

// Test D : la part vaut 0,60 à l'entrée 0 et rejoint le plafond global à une entrée de 95 %, sans jamais le dépasser.
test("bulb danger map ceiling: 0.60 at entry 0, 0.82 at 60 %, 0.95 at 95 %, never above SEARCH_GLOBAL", () => {
	const max = 3000000
	assert.ok(near(bulbThreatMapFraction(0, max), OPS_BUDGET.THREAT_MAP))
	assert.ok(Math.abs(bulbThreatMapFraction(0.60 * max, max) - 0.82) < 0.005, `${bulbThreatMapFraction(0.60 * max, max)}`)
	assert.ok(near(bulbThreatMapFraction(0.95 * max, max), OPS_BUDGET.SEARCH_GLOBAL))
	for (const share of [0.99, 1, 1.5]) assert.equal(bulbThreatMapFraction(share * max, max), OPS_BUDGET.SEARCH_GLOBAL, `entry ${share}`)
	assert.equal(bulbThreatMapFraction(1000, 0), OPS_BUDGET.THREAT_MAP, "no valid maximum: the base share")
	assert.equal(bulbThreatMapFraction(1000, Number.POSITIVE_INFINITY), OPS_BUDGET.THREAT_MAP, "outside the game")
})

// Test C : entrée à 62 % du total (au-dessus de l'ancien plafond de 60 %) : même plan qu'à l'entrée 0, carte construite, livre joué.
test("bulb: entering its turn at 62 % of the operations, its danger map is built and its book plays the same plan as from 0", () => {
	const fresh = bulbFromEntry(0)
	assert.ok(fresh.chosen !== null && fresh.actions.includes("shoot"), teamLines(fresh.lines))
	const carried = bulbFromEntry(1860000)
	assert.deepEqual(carried.mapCut, [], "the bulb's danger map is not cut")
	assert.ok(carried.chosen !== null, `its book returns a plan\n${carried.lines.filter((t) => t.includes("SEARCH CUT")).join("\n")}`)
	assert.deepEqual(carried.actions, fresh.actions)
})

// Test E : entrée à 95 % du total ou plus : le plafond global reste absolu, aucune recherche ne démarre (comme avant).
test("bulb: entering its turn at 95 % of the operations or more, no search starts (the global cap stays absolute)", () => {
	for (const entry of [2850000, 2860000]) {
		const late = bulbFromEntry(entry)
		assert.equal(late.chosen, null, `entry ${entry}: no book plan`)
		assert.deepEqual(late.actions, [], `entry ${entry}: no action\n${late.lines.filter((t) => t.includes("SEARCH CUT")).join("\n")}`)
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

// Hors de son tour, `tp`/`mp` d'un allié sont ses restes (0 juste après une invocation) : le plan part de `maxTP`/`maxMP`. Fiche 304
// (réécrit) : `planForAllies` n'a plus d'appelant (retrait : fiche 305) ; la vue de l'allié reste vérifiée sur un appel direct.
test("ally plan: it starts from the ally's maxTP and maxMP, not from what it has left outside its turn", () => {
	const { world, ally } = teamWorld()
	Object.assign(ally, { tp: 0, mp: 0, maxTP: 10, maxMP: 3 })
	captureLines(kassbi.turn)
	const lines = captureLines(() => plans.planForAllies(world.me, new LeekProfile(KAMIKAZE), world.enemy.id))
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

/** Le poireau #9 reçoit de quoi lancer sa puce de soin (30 PV rendus, action `heal:#id`), comme dans `poireautecteur-entry.test.mjs`. */
function playWoundedLeek(world, ally, entry) {
	return playAs(world, ally, () => {
		const distance = (other) => Math.abs(ally.cell.x - other.cell.x) + Math.abs(ally.cell.y - other.cell.y)
		ally.canUseChip = (chip, target) => chip.currentCooldown === 0 && chip.cost <= ally.tp && distance(target) >= chip.minRange && distance(target) <= chip.maxRange
		ally.useChip = (chip, target) => {
			world.actions.push(`heal:${target.id}`)
			ally.tp -= chip.cost
			chip.currentCooldown = chip.cooldown
			target.life = Math.min(target.maxLife, target.life + 30)
			return 1
		}
		entry.turn()
	})
}

// Les poids d'un poireau décident de SON plan (avant la fiche 301 : le chef cherchait le plan du poireau allié avec les poids annoncés).
// Suiveur à 100/300 PV, 10 PT, chef Kassbi vivant : deux tirs (2 x 22,5 = 45) ou le soin (30 PV) + un tir ; poids 0,5 : 15 + 22,5 = 37,5 < 45,
// deux tirs ; poids 2 : 60 + 22,5 = 82,5, soin puis tir (bascule au-dessus de 0,75). Le chef n'envoie de plan ni à l'un ni à l'autre.
test("follower: an allied leek plans with its own weights: a healer heals itself where Kassbi's weights fire twice, no leader plan", () => {
	for (const [weights, entry, expected] of [[KASSBI, subordinate, ["shoot", "shoot"]], [HEALER, poireautecteur, ["heal:9", "shoot"]]]) {
		const { world, ally } = woundedLeekWorld()
		const inbox = [teamMessage(ally.id, announcement(weights))]
		const fromLeader = []
		withNetwork({ inbox: () => inbox, onSend: (type, params) => { fromLeader.push(teamMessage(world.me.id, params, type)) } }, () => captureLines(kassbi.turn))
		assert.deepEqual(fromLeader.map((message) => plans.decodePlan(message.params)).filter((plan) => plan !== null), [], "no plan sent")
		const { lines, actions } = withNetwork({ inbox: () => fromLeader }, () => playWoundedLeek(world, ally, entry))
		assert.ok(!lines.some((text) => text.startsWith("[Team] leader plan for")), teamLines(lines))
		assert.deepEqual(actions.filter((action) => action !== "move"), expected, `selfHeal ${weights.selfHeal}\n${teamLines(lines)}`)
	}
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
	assert.equal(profiles.announcedProfile(9), null, "nothing kept from a malformed or foreign message")
	assert.ok(!lines.some((text) => text.startsWith("[Team] profile of")), teamLines(lines))
})

// Le jeu efface un message à la fin du tour de son destinataire : le profil reçu reste dans le module du chef, journalisé une fois.
test("leader: an announced profile is kept from one turn to the next once its message is gone, and logged only when it changes", () => {
	const { world, ally } = woundedLeekWorld()
	const turns = [[teamMessage(ally.id, announcement(HEALER))], [], [teamMessage(ally.id, announcement(HEALER))]]
	turns.forEach((inbox, i) => {
		Object.assign(globalThis.Fight, { turn: 3 + i })
		Object.assign(world.me, { tp: 10, mp: 3 })
		const { lines } = leaderTurn(inbox)
		assert.deepEqual(profiles.announcedProfile(ally.id)?.weights, new LeekProfile(HEALER).weights, `turn ${3 + i}\n${teamLines(lines)}`)
		const logged = lines.filter((text) => text.startsWith("[Team] profile of #9 announced: "))
		assert.deepEqual(logged, i === 0 ? ["[Team] profile of #9 announced: " +
			"attack 1, kill 0.5, defense 1, shield 0, selfHeal 2, allyHeal 2, allyBoost 0.5, progress 1.25, survival 1"] : [], `turn ${3 + i}`)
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
