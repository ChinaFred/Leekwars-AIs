import assert from "node:assert/strict"
import test from "node:test"

// Fiche 218 : à la phase adverse simulée, l'ennemi qui me touche regagne sa perte attendue sur moi (fiche 116) × sagesse / 1000 et le soin de son
// passif `CRITICAL_TO_HEAL` à chaque critique ; avec son soin, plafonné à ses PV manquants (`SimEnemy.regained`).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
globalThis.Fight = { turn: 1 }
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { EnemyMemory } = await import("../dist/Classes/Context/EnemyMemory.js")
const { initLeekLogging, LogConfig, getLogConfig, LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
const { captureLines } = await import("./helpers/turn-world.mjs")
const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
const spark = chip(31, "spark", 3, 0, [feature(1, 31, 31)], { maxRange: 10 })
const blast = chip(32, "blast", 7, 2, [feature(1, 150, 150)], { maxRange: 10 })
const names = (run, step) => step.combo.items.map((i) => run.catalog.book.items[i].ref.name)

/**
 * Moi en (6,5), 3 PM, 1 000 PV ; ennemis immobiles (`x`, `life`, `maxLife`, `wisdom`, `agility`, `weapons`). Carte du jeu : sur chacune de mes cases,
 * chaque ennemi à `part` > 0 y pèse `part` (coups `hits` facultatifs).
 */
function world({ tp = 10, chips = [], foes: specs = [] } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const gun = { id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] }
	const me = { id: 1, name: "me", level: 25, life: 1000, maxLife: 1000, mp: 3, tp, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: gun, weapons: [gun], chips, effects: [], launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = specs.map(({ x, life, maxLife = life, wisdom = 0, agility = 0, weapons = [], part = 0, hits, summoned }, i) => {
		const foe = { id: 2 + i, name: `foe${i}`, life, maxLife, mp: 0, tp: 10, weapon: weapons[0] ?? { maxRange: 6 }, weapons, chips: [], absoluteShield: 0,
			relativeShield: 0, effects: [], launchedEffects: [], strength: 0, agility, wisdom, resistance: 0, science: 0, magic: 0, cell: cells.get(`${x},5`), part, hits,
			...(summoned ? { summoned } : {}) }
		foe.cell.entity = foe
		return foe
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes, getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) => {
		const breakdown = foes.filter((foe) => foe.part > 0).map((foe) => ({ enemyId: foe.id, name: foe.name, damage: foe.part, ...(foe.hits ? { hits: foe.hits } : {}) }))
		return [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: breakdown.reduce((sum, part) => sum + part.damage, 0), breakdown }]
	})), { candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, foes, context: { reachable, threat }, profile: new LeekProfile() }
}

/** Mémoire des ennemis du monde (`EnemyMemory.stealOf`, comme au tour joué). */
function memoryOf(foes) {
	const memory = new EnemyMemory()
	for (const foe of foes) memory.identify(foe, 1)
	return memory
}

// Ennemi hors de portée (22,5), 300 / 1 000 PV, sagesse 500 ; sa part 600 sur chacune de mes cases × sa fraction 0,5 : il me fait perdre 300 PV.
const farWorld = (wisdom) => world({ chips: [spark], foes: [{ x: 22, life: 300, maxLife: 1000, wisdom, part: 600 }] })
const farOptions = { depth: 2, advanceOf: () => 0, lossRateOf: () => 0.5 }

test("life steal (fiche 218): wisdom 500 and a 300-HP expected loss at his phase: he regains 150 HP in the next state", () => {
	const w = farWorld(500)
	const memory = memoryOf(w.foes)
	assert.deepEqual(memory.stealOf(w.foes[0]), { wisdom: 500, critHeal: 0, critical: 0 })
	const run = planBeam(w.me, w.context, w.profile, { ...farOptions, stealOf: (enemy) => memory.stealOf(enemy) })
	const first = run.result.best.steps[0]
	assert.equal(first.outcome.exposed, 600, "aucun coup sur lui, exposé à sa part entière")
	const next = run.result.best.steps[1].plan.state.enemies[0]
	assert.equal(next.life, 450, "300 + 600 x 0,5 x 500 / 1000")
	assert.equal(next.regained, 150)
})

test("life steal (fiche 218): capped with his heal at his missing HP", () => {
	const w = world({ chips: [spark], foes: [{ x: 22, life: 900, maxLife: 1000, wisdom: 500, part: 600 }] })
	const memory = memoryOf(w.foes)
	const run = planBeam(w.me, w.context, w.profile, { ...farOptions, stealOf: (enemy) => memory.stealOf(enemy) })
	const next = run.result.best.steps[1].plan.state.enemies[0]
	assert.equal(next.life, 1000)
	assert.equal(next.regained, 100)
})

test("life steal (fiche 218): a plan that kills him over two turns no longer outranks this turn's kill", () => {
	// Ennemi à 60 / 300 PV et sagesse 500 qui pèse 100 sur mes cases, un second à 1 000 PV. Spark (3 PT, 31) et blast (7 PT, 150, recharge 2).
	// Sans son vol de vie, l'enchaînement qui le finit au tour suivant passe devant ; avec, il regagne 25 PV et ce tour le tue. Fiche 188 : la
	// mise à mort du tour simulé suivant compte à c_1 (`win`, étape du monde raté), sauf la cible achevée d'une suite (deux étincelles, puis #3).
	// Fiche 193 : il est une invocation ; poireau non dernier, sa mort vaudrait la base mesurée (434 + 0,19 x 100) et ce tour le tuerait même sans
	// son vol de vie.
	const plan = (read) => {
		const w = world({ chips: [spark, blast], foes: [{ x: 10, life: 60, maxLife: 300, wisdom: 500, part: 100, summoned: true }, { x: 11, life: 1000 }] })
		const memory = memoryOf(w.foes)
		// Invocation factice (`summoned`, pas un `Bulb`) : une cible, comme un bulbe qui m'a touché (`Targets.isSummon` lit `summoned`).
		w.context.hitMe = () => true
		const run = planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true, advanceOf: () => 0, lossRateOf: () => 0.5,
			...(read ? { stealOf: (enemy) => memory.stealOf(enemy) } : {}) })
		const first = run.result.best.steps[0]
		return { run, first, kills: first.outcome.kills === true }
	}
	const blind = plan(false)
	assert.equal(blind.kills, false, `sans vol de vie : ${names(blind.run, blind.first)} (repère de la fiche)`)
	assert.equal(blind.run.result.best.steps[1].outcome.kills, true, "sans vol de vie, il le finit au tour simulé suivant")
	const seen = plan(true)
	assert.equal(seen.kills, true, `avec son vol de vie, la mise à mort de ce tour : ${names(seen.run, seen.first)}`)
	assert.equal(seen.first.target?.enemy.id, 2)
	const delayed = seen.run.result.beam.find((node) => (node.steps[1]?.outcome.kills === true || node.steps[1]?.win !== undefined) &&
		node.steps[1].target?.enemy.id === 2 && !node.steps[0].outcome.kills)
	assert.ok(delayed !== undefined && delayed.steps[1].plan.state.enemies[0].regained === 25, "l'enchaînement retardé compte ses 25 PV regagnés")
	assert.ok(delayed.score < seen.run.result.best.score)
})

test("life steal (fiche 218) guard: wisdom 0 and no passive, no steal read and the beam is unchanged", () => {
	const w = farWorld(0)
	const memory = memoryOf(w.foes)
	assert.equal(memory.stealOf(w.foes[0]), null)
	const read = planBeam(w.me, w.context, w.profile, { ...farOptions, stealOf: (enemy) => memory.stealOf(enemy) })
	const v = farWorld(0)
	const plain = planBeam(v.me, v.context, v.profile, farOptions)
	assert.deepEqual(read.result.beam.map((node) => [node.key, node.score]), plain.result.beam.map((node) => [node.key, node.score]))
	const next = read.result.best.steps[1].plan.state.enemies[0]
	assert.equal(next.life, 300)
	assert.equal(next.regained, undefined)
})

test("life steal (fiche 218): CRITICAL_TO_HEAL read on an observed enemy weapon; his direct hits heal him on criticals", () => {
	const passive = { id: 60, name: "healing gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1,
		features: [feature(1, 50, 50)], passiveFeatures: [{ type: 58, minValue: 50, maxValue: 150, turns: 0, targets: 0, modifiers: 0 }] }
	// Trois coups directs (`shielded`) et deux ticks de poison : seuls les coups directs comptent ; sagesse 0, agilité 200.
	const hits = [{ amount: 150, count: 3, shielded: true }, { amount: 75, count: 2, shielded: false }]
	const w = world({ chips: [spark], foes: [{ x: 22, life: 300, maxLife: 1000, agility: 200, weapons: [passive], part: 600, hits }] })
	const memory = memoryOf(w.foes)
	const steal = memory.stealOf(w.foes[0])
	assert.deepEqual(steal, { wisdom: 0, critHeal: 100, critical: 0.2 }, "(50 + 150) / 2, agilité 200 / 1000")
	const run = planBeam(w.me, w.context, w.profile, { ...farOptions, stealOf: (enemy) => memory.stealOf(enemy) })
	const next = run.result.best.steps[1].plan.state.enemies[0]
	assert.ok(Math.abs(next.life - 330) < 1e-9, `3 coups x 0,5 x 0,2 x 100 = 30 : ${next.life}`)
	const bare = world({ chips: [spark], foes: [{ x: 22, life: 300, maxLife: 1000, agility: 200, weapons: [{ ...passive, passiveFeatures: [] }], part: 600, hits }] })
	assert.equal(memoryOf(bare.foes).stealOf(bare.foes[0]), null, "sans le passif ni sagesse : rien")
})

test("journal (fiche 218): the life steal line gives wisdom, rate and the HP regained at each simulated phase; no decision changes", () => {
	const previous = getLogConfig()
	const oldDebug = globalThis.Debug
	const planning = new LogConfig(); planning.setAll(false).setEnabled(LOG_CONTEXT.PLANNING, true)
	try {
		initLeekLogging(planning)
		let run = null
		const lines = captureLines(() => {
			const w = farWorld(500)
			const memory = memoryOf(w.foes)
			run = planBeam(w.me, w.context, w.profile, { ...farOptions, stealOf: (enemy) => memory.stealOf(enemy) })
		})
		const line = lines.find((entry) => entry.startsWith("[Book] enemy life steal: "))
		assert.equal(line, "[Book] enemy life steal: foe0 #2 wisdom 500 rate 0.50: 150.0 > 150.0", lines.join("\n"))
		initLeekLogging(config)
		const w = farWorld(500)
		const memory = memoryOf(w.foes)
		const quiet = planBeam(w.me, w.context, w.profile, { ...farOptions, stealOf: (enemy) => memory.stealOf(enemy) })
		assert.deepEqual(quiet.result.beam.map((node) => [node.key, node.score]), run.result.beam.map((node) => [node.key, node.score]))
	} finally {
		globalThis.Debug = oldDebug
		initLeekLogging(previous)
	}
})
