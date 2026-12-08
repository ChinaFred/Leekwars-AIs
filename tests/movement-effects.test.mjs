import assert from "node:assert/strict"
import test from "node:test"

// Fiche 144 : sauts (TELEPORT, effet 10) et attractions (ATTRACT, effet 46), ceux de l'ennemi et les miens. Archive (882 combats, mesuré,
// scratchpad f144b/measure.mjs) : 52 sauts ennemis (12 combats, surtout KrazyKlick), 14 tours où il me touche après un saut (3 143 PV), dont
// 5 d'une case hors de sa marche et de sa portée (1 059 PV) ; 35 grappins ennemis, tous sur ses alliés ou un coffre, aucun sur mon camp.
// Puces de la table du jeu (API chip/get-all) : Saut (id 144, niveau 70, 4 PT, portée 1-3, CIRCLE, sans vue, recharge 3, agilité +100 2 tours
// sur le lanceur) ; Grappin (id 162, niveau 120, 3 PT, portée 1-8, LINE, zone 13 premier en ligne, vue, 4 lancers).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
globalThis.Fight = { turn: 1 }
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { buildThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { computeLeapCells, leapOf, pullOf } = await import("../dist/Classes/Context/Movement.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const jump = () => ({ id: 144, name: "jump", cost: 4, cooldown: 3, minRange: 1, maxRange: 3, launchType: 7, needsLos: false, area: 1, maxUses: -1,
	features: [{ type: 10, minValue: 0, maxValue: 0, turns: 0, targets: 31, modifiers: 0 }, { type: 41, minValue: 100, maxValue: 100, turns: 2, targets: 31, modifiers: 4 }] })
const grapple = () => ({ id: 162, name: "grapple", cost: 3, cooldown: 0, minRange: 1, maxRange: 8, launchType: 1, needsLos: true, area: 13, maxUses: 4,
	features: [{ type: 46, minValue: 0, maxValue: 0, turns: 0, targets: 31, modifiers: 0 }, { type: 44, minValue: 30, maxValue: 40, turns: 1, targets: 30, modifiers: 1 },
		{ type: 47, minValue: 15, maxValue: 20, turns: 1, targets: 29, modifiers: 1 }] })
/** Arme de contact : 100 par coup, 4 PT, portée 1. */
const fist = () => ({ id: 7, name: "fist", cost: 4, minRange: 1, maxRange: 1, launchType: 7, needsLos: true, area: 1, maxUses: 3,
	features: [{ type: 1, minValue: 100, maxValue: 100, turns: 0, targets: 31, modifiers: 0 }] })

/** Grille ouverte 25 × 11 ; `walls` : obstacles ; `bodies` : [x, y, id] d'autres entités. */
function grid({ walls = [], bodies = [] } = {}) {
	const cells = new Map()
	for (let x = -2; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: (y + 2) * 30 + x + 2, x, y, obstacle: false, entity: null })
	for (const [x, y] of walls) cells.get(`${x},${y}`).obstacle = true
	for (const [x, y, id] of bodies) cells.get(`${x},${y}`).entity = { id }
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	return cells
}

/** Carte de danger de moi (`at`, 0 PM) contre l'ennemi #2 en `foe`, avec ses puces de déplacement prêtes. */
function dangerMap({ at = [5, 5], foe = [0, 5], mp = 1, tp = 10, leaps = [], pulls = [], walls = [], bodies = [], myMp = 0 } = {}) {
	const cells = grid({ walls, bodies })
	const me = { id: 1, cell: cells.get(`${at[0]},${at[1]}`) }
	me.cell.entity = me
	const enemy = { id: 2, cell: cells.get(`${foe[0]},${foe[1]}`) }
	enemy.cell.entity = enemy
	const map = buildThreatMap(me, computeReachableCells(me, myMp, 1), [{
		id: 2, name: "enemy", strength: 0, tp, weapon: fist(), otherWeapons: [], chips: [], boosts: [], ...(leaps.length === 0 ? {} : { leaps }),
		...(pulls.length === 0 ? {} : { pulls }), reachable: computeReachableCells(enemy, mp, 1, { ignoreEntityId: me.id })
	}], 1)
	return { map, me, cells }
}

test("movement chips are read from their effects: jump teleports, grapple attracts the first in line; others are neither", () => {
	assert.deepEqual({ ...leapOf(jump()), chip: undefined }, { chip: undefined, cost: 4, minRange: 1, maxRange: 3, launchType: 7, needsLos: false })
	assert.equal(pullOf(jump()), null)
	assert.deepEqual({ ...pullOf(grapple()), chip: undefined }, { chip: undefined, cost: 3, minRange: 1, maxRange: 8, launchType: 1, needsLos: true })
	assert.equal(leapOf(grapple()), null)
	assert.equal(leapOf(fist()), null, "guard: a weapon")
	assert.equal(pullOf({ ...grapple(), area: 1 }), null, "an attraction outside a first-in-line area is not read")
})

test("leap zone: walk, jump onto a free cell (over walls), walk again, at most the MP; each cell keeps its route", () => {
	// Enfermé par 4 murs, 1 PM : il ne marche pas, saute à 3 cases au plus puis marche 1 case.
	const cells = grid({ walls: [[1, 5], [-1, 5], [0, 4], [0, 6]] })
	const enemy = { id: 2, cell: cells.get("0,5") }
	enemy.cell.entity = enemy
	const zone = computeLeapCells(enemy, 1, 1, leapOf(jump()))
	assert.equal(zone.costAt(3, 5), 0, "landed from its cell: no MP")
	assert.equal(zone.costAt(4, 5), 1, "one step after the landing")
	assert.equal(zone.costAt(5, 5), null, "beyond the jump and the MP")
	assert.equal(zone.costAt(1, 5), null, "a wall is never a landing cell")
	assert.equal(zone.reach, 4, "MP + jump range")
	const route = zone.routeAt(4, 5)
	assert.deepEqual([route.from.x, route.from.y], [0, 5])
	assert.equal(Math.abs(route.to.x - 4) + Math.abs(route.to.y - 5), 1)
	// Une case occupée n'est pas une case d'atterrissage.
	const busy = grid({ bodies: [[3, 5, 9]] })
	const other = { id: 2, cell: busy.get("0,5") }
	assert.equal(computeLeapCells(other, 0, 1, leapOf(jump())).costAt(3, 5), null)
})

test("enemy with a jump ready: danger of a cell out of its walk but within its jump (4 TP paid first); without the jump: 0", () => {
	// Ennemi en (0,5), 1 PM, 10 PT, poing (portée 1, 4 PT, 100) ; moi en (5,5) : il marche 1, saute 3, frappe une fois (10 − 4 = 6 PT).
	assert.equal(dangerMap({}).map.dangerAt(dangerMap({}).me.cell), 0, "before the fiche: its walk and its fist do not reach me")
	const { map, me } = dangerMap({ leaps: [jump()] })
	assert.equal(map.dangerAt(me.cell), 100)
	const part = map.breakdownAt(me.cell)[0]
	assert.equal(part.leap, 144)
	assert.equal(Math.abs(part.shotCell.x - 5) + Math.abs(part.shotCell.y - 5), 1)
	// Pris dans les murs : il saute par-dessus et marche après le saut.
	const walled = dangerMap({ at: [4, 5], mp: 1, leaps: [jump()], walls: [[1, 5], [-1, 5], [0, 4], [0, 6]] })
	assert.equal(walled.map.dangerAt(walled.me.cell), 100, "jump over the walls, one step after")
	// Le saut payé, plus assez de PT : 7 − 4 = 3 < 4.
	assert.equal(dangerMap({ tp: 7, leaps: [jump()] }).map.dangerAt(me.cell), 0, "no TP left to hit")
	assert.equal(dangerMap({ leaps: [{ ...jump(), features: jump().features.filter((feature) => feature.type !== 10) }] }).map.dangerAt(me.cell), 0,
		"guard: no teleport effect")
	// Capacité des tours simulés (`reachOf`) : à 5 cases, ses PM et son saut l'amènent au contact.
	assert.equal(map.reachOf(2)(5)?.damage, 100)
	assert.equal(dangerMap({}).map.reachOf(2)(5), null, "without a jump: out of reach")
})

test("enemy grapple ready: it pulls me along its line next to it, then hits my arrival cell (3 TP paid first)", () => {
	// Ennemi en (0,5), 0 PM ; moi en (5,5), alignés : il m'attire en (1,5) puis frappe (10 − 3 = 7 PT : un coup).
	const { map, me, cells } = dangerMap({ mp: 0, pulls: [grapple()] })
	assert.equal(map.dangerAt(me.cell), 100)
	const part = map.breakdownAt(me.cell)[0]
	assert.equal(part.pull, 162)
	assert.deepEqual([part.pulled.x, part.pulled.y], [1, 5], "my arrival cell")
	assert.deepEqual([part.shotCell.x, part.shotCell.y], [0, 5])
	assert.equal(dangerMap({ mp: 0 }).map.dangerAt(me.cell), 0, "before the fiche: 0")
	assert.equal(dangerMap({ mp: 0, pulls: [grapple()], at: [5, 6] }).map.dangerAt(cells.get("5,6")), 0, "not in its line")
	assert.equal(dangerMap({ mp: 0, pulls: [grapple()], bodies: [[3, 5, 9]] }).map.dangerAt(me.cell), 0, "an entity in between is pulled instead")
	assert.equal(dangerMap({ mp: 0, pulls: [grapple()], walls: [[3, 5]] }).map.dangerAt(me.cell), 0, "a wall in between")
	assert.equal(dangerMap({ mp: 0, pulls: [grapple()], at: [9, 5] }).map.dangerAt(cells.get("9,5")), 0, "beyond its range (8)")
	assert.equal(dangerMap({ mp: 0, tp: 6, pulls: [grapple()] }).map.dangerAt(me.cell), 0, "6 − 3 TP: no hit left")
	assert.equal(dangerMap({ mp: 0, pulls: [{ ...grapple(), features: grapple().features.filter((feature) => feature.type !== 46) }] }).map.dangerAt(me.cell), 0,
		"guard: no attraction effect")
	// Capacité : à 5 cases, dans la portée du grappin, il m'amène au contact.
	assert.equal(map.reachOf(2)(5)?.damage, 100)
})

const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { planBeam, planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { stayStill } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { KILL_CERTAINTY } = await import("../dist/Classes/Plannification/BeamKill.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")

/** Carte faite à la main (danger nul) d'une zone. */
const quiet = (me, zone) => new ThreatMap(me.id, 1, new Map([...zone.entries()].map(({ cell, cost }) => [cell.x * 4096 + cell.y,
	{ cell, mpCost: cost, danger: 0, breakdown: [] }])), { candidateCells: zone.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 })

/** Moi en `at`, `mp` PM, 10 PT, poing et puces `chips` ; l'ennemi #2 en `foe` avec `hp` PV ; le saut lu à l'observation (`leapZone`). */
function bookWorld({ at = [6, 5], mp = 0, foe = [10, 5], hp = 50, chips = [jump()], cooldown = 0 } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = grid()
	const weapon = fist()
	chips.forEach((chip) => { chip.currentCooldown = cooldown })
	const me = { id: 1, name: "me", level: 118, life: 1000, maxLife: 1000, mp, tp: 10, maxTP: 10, maxMP: mp, strength: 0, magic: 0, agility: 0, wisdom: 0,
		science: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects: [], launchedEffects: [],
		cell: cells.get(`${at[0]},${at[1]}`), distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: hp, maxLife: hp, mp: 0, tp: 0, strength: 0, magic: 0, weapon: null, weapons: [], chips: [], absoluteShield: 0,
		relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${foe[0]},${foe[1]}`) }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy].filter((e) => e.life > 0), getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const leapZone = (chip) => { const zone = computeLeapCells(me, me.mp, 1, leapOf(chip)); return { reachable: zone, threat: quiet(me, zone) } }
	return { me, enemy, cells, profile: new LeekProfile(), context: { reachable, threat: quiet(me, reachable), leapZone } }
}

test("my jump: proposed when it opens a lethal shot (jump, then hit); the plan carries its route; without it, no shot", () => {
	// Moi en (6,5), 0 PM, 10 PT ; l'ennemi en (10,5), 50 PV : sauter en (9,5) (4 PT), un coup de poing (4 PT) le tue.
	const w = bookWorld()
	const best = planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill }).result.best.steps[0]
	assert.equal(best.outcome.won, true)
	assert.deepEqual([best.shotCell.x, best.shotCell.y], [9, 5])
	assert.equal(best.plan.leap.item.chip.id, 144)
	assert.deepEqual([best.plan.leap.route.from.x, best.plan.leap.route.to.x], [6, 9])
	assert.equal(best.tpUsed, 8, "jump 4 + fist 4")
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 1, mover: stayStill })
	assert.deepEqual([plan.leap.chip.id, plan.leap.from.x, plan.leap.to.x, plan.shotCell.x], [144, 6, 9, 9])
	// Garde : sans puce de saut, ou saut en recharge, aucun tir possible.
	for (const guard of [bookWorld({ chips: [] }), bookWorld({ cooldown: 2 })]) {
		const step = planBeam(guard.me, guard.context, guard.profile, { depth: 1, mover: stayStill }).result.best.steps[0]
		assert.equal(step.outcome.damage, 0)
		assert.equal(step.plan.leap, undefined)
	}
	// Sans la zone du saut à l'observation (`leapZone` absent) : pas de saut au tour joué.
	const blind = bookWorld()
	const { leapZone: _drop, ...context } = blind.context
	assert.equal(planBeam(blind.me, context, blind.profile, { depth: 1, mover: stayStill }).result.best.steps[0].plan.leap, undefined)
})

test("my jump in a simulated turn: its zone is read from the state cell; once cast, it goes on cooldown and its agility lasts", () => {
	// Moi en (6,5), 3 PM ; l'ennemi en (16,5), 50 PV : hors d'atteinte au tour 1 (3 PM + 3 de saut), au contact au tour 2 simulé.
	const w = bookWorld({ mp: 3, foe: [16, 5] })
	const steps = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, mover: stayStill }).result.best.steps
	assert.equal(steps[0].outcome.damage, 0)
	// Fiche 188 : au tour simulé, sa mise à mort sûre (le dernier ennemi) gagne à c_1 (`win`) ; l'étape est le monde raté.
	assert.deepEqual([steps[1].outcome.won, steps[1].win?.last, steps[1].win?.chance], [false, true, KILL_CERTAINTY[1]], "the 2nd simulated turn reaches it")
	const jumped = steps.findIndex((step) => step.plan.leap !== undefined)
	assert.ok(jumped >= 0, "a jump in the chain")
	if (jumped === 0) {
		assert.ok(steps[1].plan.state.cooldowns[0] > 0, "jump on cooldown at the 2nd turn")
		assert.ok(steps[1].plan.state.buffs.some((buff) => buff.stat === "agility" && buff.value === 100), "the agility of the jump")
	}
})
