import assert from "node:assert/strict"
import test from "node:test"

// Soutien visé (13 décembre 2026) : la Perfusion (`drip`, puce 10, catalogue du jeu : 5 PT, portée 2 à 6, motif 7, cercle 2 (area 4), vue,
// recharge 1, soin 40 + jet × 5, cibles 31) ne se lance pas sur ma case (portée min 2) ; avant, `BookCatalog.supportOf` l'écartait
// (`castsOnSelf`) : jamais jouée sur moi (30 combats de Kassbi v69, 0 lancer). Moteur (`State.useChip`, `Map.canUseAttack`,
// `Attack.getPowerForCell`) : lancée sur une case à 2 de moi, sa zone me couvre au facteur 1 − 0,2 × 2 = 0,6, et soigne tout ce qu'elle couvre,
// ennemis compris (cibles 31). Le livre la lance sur la première case de cette distance dont la zone ne couvre aucun ennemi.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam, planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { catalogFor, resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { supportSubsets } = await import("../dist/Classes/Plannification/BeamVariants.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} (expected ${expected})`)

const feature = (type, min, max, turns = 0, targets = 31) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers: 0 })
const gun = () => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: true, launchType: 7, maxUses: 2, area: 1, features: [feature(1, 20, 20)] })
const drip = () => ({ id: 10, name: "drip", cost: 5, cooldown: 1, currentCooldown: 0, minRange: 2, maxRange: 6, needsLos: true, launchType: 7, maxUses: -1,
	area: 4, features: [feature(2, 40, 45)] })

/** Grille ouverte 25 x 11, moi en (6, 5) à `life` / 400 PV, `mp` PM, 14 PT ; ennemis aux cases `foes`, danger `danger` partout. */
function world({ life = 200, mp = 0, foes = [[7, 5]], danger = 0, sight = () => true } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: (from, to) => sight(from, to) }
	const weapon = gun()
	const me = { id: 1, name: "me", level: 25, life, maxLife: 400, mp, tp: 14, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips: [drip()], effects: [], launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemies = foes.map(([x, y], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: 1000, maxLife: 1000, mp: 0, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => enemies.filter((e) => e.life > 0), getNearestEnemy: () => enemies[0], getEnemies: () => enemies,
		getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger, breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: enemies.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, enemies, cells, context: { reachable, threat }, profile: new LeekProfile() }
}

const dripped = (step) => step.supports.some((support) => support.chip.name === "drip")
/** La zone (cercle 2, centre compris) de `cell` couvre-t-elle (x, y) ? */
const covers = (cell, x, y) => Math.abs(cell.x - x) + Math.abs(cell.y - y) <= 2

test("catalog: the drip is a support aimed at a cell 2 away, read at the zone factor 0.6", () => {
	const w = world()
	const [support] = catalogFor(w.me).supports
	assert.ok(support !== undefined, "avant : `supportOf` écartait une puce de portée min 2")
	assert.equal(support.chip.name, "drip")
	near(support.heal, 42.5 * 0.6, "mean heal on me, zone factor of a cell at distance 2")
	near(support.aim.factor, 0.6, "factor")
	assert.equal(support.aim.casts.length, 8, "the 8 cells at distance 2 (launch pattern 7)")
	for (const [dx, dy] of support.aim.casts) assert.equal(Math.abs(dx) + Math.abs(dy), 2)
	// Sans case de lancer, jamais proposée ; avec, seulement si une case convient.
	const catalog = catalogFor(w.me)
	const env = { catalog, supportAllowed: () => ({ heal: true, shield: true, life: true }), cellAt: (x, y) => w.cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const state = { cooldowns: [0], enemies: w.enemies.map((enemy) => ({ enemy, cell: enemy.cell, life: enemy.life })) }
	assert.deepEqual(supportSubsets(env, state, 14), [])
	assert.deepEqual(supportSubsets(env, state, 14, w.me.cell).map((subset) => subset.map((s) => s.chip.name)), [["drip"]])
})

test("wounded, drip ready, no self-cast heal: chosen and cast on a cell 2 away whose zone covers me and no enemy", () => {
	// Ennemi collé à droite : les cases (8,5), (7,6) et (7,4) le couvriraient ; la première qui convient est (6,7).
	const w = world()
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 })
	assert.ok(dripped(run.result.best.steps[0]), `chosen: ${run.result.best.key}`)
	const plan = planWithBook(w.me, w.context, w.profile, {})
	const at = plan.protection.findIndex((chip) => chip.name === "drip")
	assert.ok(at >= 0, "the drip is in the executable plan")
	const cell = plan.protectionCells[at]
	assert.equal(Math.abs(cell.x - plan.shotCell.x) + Math.abs(cell.y - plan.shotCell.y), 2, "cast at distance 2 of the shot cell (its zone covers me)")
	for (const enemy of w.enemies) assert.ok(!covers(cell, enemy.cell.x, enemy.cell.y), `(${cell.x},${cell.y}) covers enemy #${enemy.id}`)
	assert.deepEqual([cell.x, cell.y], [6, 7])
})

test("never on a cell whose zone covers an enemy: surrounded, the drip is not proposed", () => {
	const w = world({ foes: [[7, 5], [5, 5], [6, 4], [6, 6]] })
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, everyCandidate: true })
	assert.ok(!run.trace.candidates.some(dripped), "every cell at distance 2 covers an enemy")
	// Vue bouchée vers chaque case : rien non plus.
	const blind = world({ sight: (from, to) => Math.abs(from.x - to.x) + Math.abs(from.y - to.y) !== 2 })
	assert.ok(!planBeam(blind.me, blind.context, blind.profile, { deepen: true, depth: 2, everyCandidate: true }).trace.candidates.some((step) => dripped(step)))
})

test("full life: the drip is not cast", () => {
	const w = world({ life: 400 })
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 1, everyCandidate: true })
	assert.ok(!run.trace.candidates.some(dripped))
	assert.ok(!planWithBook(w.me, w.context, w.profile, {}).protection.some((chip) => chip.name === "drip"))
})
