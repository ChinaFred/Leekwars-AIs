import assert from "node:assert/strict"
import test from "node:test"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam, planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { OBJECTIVES } = await import("../dist/Classes/Plannification/BookObjective.js")
const { advanceTowardMe, stayStill, futureDangerOf } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { TURN_WEIGHTS, FLEE_NO_SHOT_WEIGHT } = await import("../dist/Classes/Plannification/BeamTypes.js")
const { penalizeFleeNoShot } = await import("../dist/Classes/Plannification/BookBeam.js")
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

test("shield duration: the absolute shield is credited once per simulated turn while it lasts, never consumed", () => {
	// Bouclier 30 de 3 tours sur danger 400 : crédité 30 à chaque tour simulé (moteur : retiré de chaque coup, jamais consommé). Réécrit
	// (fiche 112) : avant, la consommation simulée le vidait au premier tour, [30, 0].
	const steps = credits(best(world({ chips: [shieldChip(3, 30)], danger: () => 400, enemies: [[22, 5, 5000]] })))
	assert.deepEqual(steps.map((c) => c.shield), [30, 30])
	assert.deepEqual(steps[1].supports, [], "not recast (cooldown 4): only the carried shield is credited")
})

test("an active shield is not consumed: 40 for 3 turns covers a danger of 30 at each of the three simulated turns", () => {
	// Moteur : un bouclier est une statistique, retirée de chaque coup, jamais consommée (`EffectDamage`). Avant : le livre le vidait
	// comme une réserve, exposé 0 / 20 / 30 et 275 PV simulés.
	const node = best(world({ effects: [{ type: 6, value: 40, turns: 3 }], danger: () => 30, enemies: [[22, 5, 5000]] }), 3)
	assert.equal(node.steps.length, 3)
	assert.deepEqual(node.steps.map((s) => s.outcome.exposed), [0, 0, 0])
	assert.deepEqual(node.steps.map((s) => s.shields.map((shield) => [shield.absolute, shield.turns])), [[[40, 3]], [[40, 2]], [[40, 1]]])
	assert.equal(node.state.life, 300)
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

test("Solidification is cast at turn 1 for the shield ready only at turn 2, when turn 2 cannot pay both (no pairing filter)", () => {
	// Bouclier en recharge au tour 1, prêt au tour 2 ; 8 PT : Solidification (6) et bouclier (4) ne tiennent pas dans le même tour. Avant : le
	// filtre d'appariement (puce de bouclier prête et payable après le boost) ne la proposait à aucun des deux tours.
	const steps = credits(best(world({ tp: 8, chips: [shieldChip(3, 20), solidification()].map((c, i) => i === 0 ? { ...c, currentCooldown: 1 } : c),
		danger: () => 400, enemies: [[22, 5, 5000]] })))
	assert.deepEqual(steps[0].boosts, ["solidification"])
	assert.deepEqual(steps[1].supports, ["shield"])
	assert.equal(steps[1].shield, 58)
})

test("Knowledge is cast without any heal chip when spare TP buy life steal at missing life, not at full life", () => {
	// Trois tirs de 20 (12 PT sur 17) : Connaissance (5 PT) vole 60 × 260 / 1000 = 15,6 PV. Avant : jamais sans puce de soin prête.
	const hurt = credits(best(world({ tp: 17, life: 100, chips: [knowledge()], enemies: [[10, 5, 5000]] })))
	assert.deepEqual(hurt[0].boosts, ["knowledge"])
	const full = credits(best(world({ tp: 17, chips: [knowledge()], enemies: [[10, 5, 5000]] })))
	assert.deepEqual(full[0].boosts, [])
})

test("non-raw resistance and wisdom boosts (21, 22) are read on me, x (1 + science / 100)", async () => {
	const { boostItemsOf } = await import("../dist/Classes/Plannification/BookCatalog.js")
	const bark = chip(30, "bark", 3, 2, [feature(21, 60, 60, 2)])
	const collar = chip(31, "collar", 3, 2, [feature(22, 80, 80, 2)])
	assert.deepEqual(boostItemsOf(bark, 100).map((b) => [b.stat, b.gain, b.turns]), [["resistance", 120, 2]])
	assert.deepEqual(boostItemsOf(collar, 50).map((b) => [b.stat, b.gain, b.turns]), [["wisdom", 120, 2]])
	// Cibles 22 (Écorce, Collier du jeu : alliés, lanceur, invocations, sans « non-invocations ») : rien sur moi, poireau.
	assert.deepEqual(boostItemsOf({ ...bark, features: [{ ...bark.features[0], targets: 22 }] }, 100), [])
})
