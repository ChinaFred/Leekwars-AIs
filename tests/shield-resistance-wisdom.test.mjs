import assert from "node:assert/strict"
import test from "node:test"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam, planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { OBJECTIVES } = await import("../dist/Classes/Plannification/BookObjective.js")
const { advanceTowardMe, stayStill, futureDangerOf } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { TURN_WEIGHTS, FLEE_NO_SHOT_WEIGHT, penalizeFleeNoShot } = await import("../dist/Classes/Plannification/BookBeam.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const gun = () => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
const rock = (cooldown = 3) => chip(10, "rock", 5, cooldown, [feature(1, 40, 40)])
const protein = (turns) => chip(11, "protein", 3, 4, [feature(3, 60, 60, turns)])
const motivation = () => chip(12, "motivation", 2, 6, [feature(8, 4, 4, 3)])
const cure = (heal = 40) => chip(13, "cure", 4, 2, [feature(2, heal, heal)])

/** Grille ouverte 25 x 11 ; `danger(cell)` : carte de danger du jeu ; ennemis : `[x, y, life, extra]`. */
function world({ me: at = [6, 5], tp = 10, mp = 3, life = 300, strength = 0, chips = [], enemies = [[10, 5, 1000]], danger = () => 0, turn = 1, effects = [], walls = [] } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	for (const [x, y] of walls) cells.get(`${x},${y}`).obstacle = true
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = gun()
	const me = { id: 1, name: "me", level: 25, life, maxLife: 300, mp, tp, strength, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects, launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp, extra = {}], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: hp, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`), ...extra }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, turn)
	const threat = new ThreatMap(me.id, turn, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: danger(cell), breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	const profile = new LeekProfile()
	return { me, foes, profile, context: { reachable, threat }, cells }
}

const shieldChip = (turns, abs = 20) => chip(20, "shield", 4, 4, [feature(6, abs, abs, turns)])
const solidification = () => chip(21, "solidification", 6, 5, [feature(42, 180, 200, 3)])
const knowledge = () => chip(22, "knowledge", 5, 4, [feature(44, 250, 270, 2)])
const best = (w, depth = 2) => planBeam(w.me, w.context, w.profile, { deepen: true, depth }).result.best
const credits = (node) => node.steps.map((s) => ({ shield: s.outcome.shield, heal: s.outcome.heal, danger: s.danger, supports: s.supports.map((x) => x.chip.name), boosts: s.boosts.map((x) => x.chip.name) }))

test("shield duration: a 3-turn shield still absorbs at the next simulated turn, a 1-turn shield does not", () => {
	// Danger 10 par tour, bouclier 30 : le reste (20) protège encore le tour suivant s'il dure 3 tours.
	const long = credits(best(world({ chips: [shieldChip(3, 30)], danger: () => 10, enemies: [[22, 5, 5000]] })))
	const short = credits(best(world({ chips: [shieldChip(1, 30)], danger: () => 10, enemies: [[22, 5, 5000]] })))
	assert.deepEqual(long.map((c) => c.shield), [10, 10])
	assert.deepEqual(short.map((c) => c.shield), [10, 0])
	assert.deepEqual(long[1].supports, [], "not recast: only the carried shield is credited")
})

test("shield duration: the absolute shield is a fixed removal per hit, never consumed: credited again every turn it lasts", () => {
	// Moteur (`EffectDamage`) : `d -= d x relatif / 100 + absolu` à chaque coup, aucune réserve de points. Bouclier 30 sur 3 tours, danger 400
	// (carte sans détail par coup : un seul bloc) : 30 retirés à chaque phase adverse tant qu'il dure (avant : 30 puis 0, modèle de réserve).
	const steps = credits(best(world({ chips: [shieldChip(3, 30)], danger: () => 400, enemies: [[22, 5, 5000]] })))
	assert.deepEqual(steps.map((c) => c.shield), [30, 30])
	const brief = credits(best(world({ chips: [shieldChip(1, 30)], danger: () => 400, enemies: [[22, 5, 5000]] })))
	assert.deepEqual(brief.map((c) => c.shield), [30, 0], "a 1-turn shield still ends after the phase it covers")
})

test("a shield already active on me is credited and expires with its turns", () => {
	const effects = [{ type: 6, value: 25, turns: 2 }]
	const steps = credits(best(world({ chips: [], effects, danger: () => 10, enemies: [[22, 5, 5000]] }), 3))
	assert.deepEqual(steps.map((c) => c.shield).slice(0, 3), [10, 10, 0])
})

test("resistance scales the shield: 20 x (1 + 100 / 100) = 40", () => {
	const w = world({ chips: [shieldChip(3, 20)], danger: () => 400, enemies: [[22, 5, 5000]] })
	w.me.resistance = 100
	assert.equal(credits(best(w))[0].shield, 40)
})

test("Solidification (+180-200 resistance) is cast BEFORE the shield and amplifies it: 20 x (1 + 190 / 100) = 58", () => {
	const steps = credits(best(world({ chips: [shieldChip(3, 20), solidification()], danger: () => 400, enemies: [[22, 5, 5000]] })))
	assert.deepEqual(steps[0].boosts, ["solidification"])
	assert.deepEqual(steps[0].supports, ["shield"])
	assert.equal(steps[0].shield, 58)
})

test("Solidification is not cast without a shield to amplify, nor when the shield is not wanted", () => {
	const alone = credits(best(world({ chips: [solidification()], danger: () => 400, enemies: [[22, 5, 5000]] })))
	assert.deepEqual(alone[0].boosts, [])
})

test("Knowledge (+250-270 wisdom) is cast before the heal and amplifies it: 40 x (1 + 260 / 100) = 144", () => {
	const steps = credits(best(world({ chips: [cure(40), knowledge()], life: 100, danger: () => 0, enemies: [[22, 5, 5000]] })))
	assert.deepEqual(steps[0].boosts, ["knowledge"])
	assert.deepEqual(steps[0].supports, ["cure"])
	assert.equal(steps[0].heal, 144)
})

test("Knowledge is not cast at full life (nothing to heal)", () => {
	const steps = credits(best(world({ chips: [cure(40), knowledge()], danger: () => 0, enemies: [[22, 5, 5000]] })))
	assert.deepEqual(steps[0].boosts, [])
})

// --- boucliers coup par coup : moteur `EffectDamage`, `d -= d x relatif / 100 + absolu` à CHAQUE coup, plancher 0 ; jamais consommé ---
// La carte de danger donne les coups de chaque ennemi (`ThreatMap.breakdownAt`, `hits`) ; ici posés à la main sur toutes les cases.
const withHits = (w, parts) => {
	for (const entry of w.context.threat.byKey.values()) entry.breakdown = parts
	return w
}
const part = (hits, unshielded = 0) => [{ enemyId: 2, name: "enemy0", damage: hits.reduce((a, b) => a + b, unshielded), hits, unshielded }]

test("per hit: five small hits are cancelled by a 10-point shield, one big hit of the same total mostly passes it", () => {
	const run = (hits) => credits(best(withHits(world({ chips: [shieldChip(1, 10)], danger: () => 50, enemies: [[22, 5, 5000]] }), part(hits))))[0]
	assert.equal(run([10, 10, 10, 10, 10]).shield, 50, "5 x min(10, 10)")
	assert.equal(run([50]).shield, 10, "one removal of 10")
	assert.equal(run([30, 10, 5, 5]).shield, 10 + 10 + 5 + 5)
})

test("per hit: the beam casts the shield against small hits and keeps its two shots against one big hit", () => {
	// Même danger 50 : 2 tirs de 20 (40 - 0,5 x 50 = 15) contre bouclier + 1 tir (20 - 0,5 x (50 - crédit)). Petits coups : crédit 50, 20 ;
	// gros coup : crédit 10, 0. Avant (réserve), crédit 10 dans les deux cas : jamais de bouclier.
	const first = (hits) => best(withHits(world({ chips: [shieldChip(1, 10)], danger: () => 50, enemies: [[10, 5, 5000]] }), part(hits))).steps[0]
	assert.deepEqual(first([10, 10, 10, 10, 10]).supports.map((s) => s.chip.name), ["shield"])
	assert.deepEqual(first([50]).supports, [])
})

test("per hit: the shield is not consumed, the same hits are removed again at the next simulated turn", () => {
	// 4 coups de 10 sous un bouclier de 30 sur 3 tours : 40 évités à chaque phase adverse (avant : 30 puis 0).
	const steps = credits(best(withHits(world({ chips: [shieldChip(3, 30)], danger: () => 40, enemies: [[22, 5, 5000]] }), part([10, 10, 10, 10]))))
	assert.deepEqual(steps.map((c) => c.shield), [40, 40])
	assert.deepEqual(steps.map((c) => c.supports), [["shield"], []])
})

test("per hit: poison is not reduced by shields", () => {
	const steps = credits(best(withHits(world({ chips: [shieldChip(3, 30)], danger: () => 40, enemies: [[22, 5, 5000]] }), part([], 40))))
	assert.deepEqual(steps.map((c) => c.shield), [0, 0])
})
