import assert from "node:assert/strict"
import test from "node:test"

// Fiche 196 : le poison déjà posé sur moi, qui tombe au début de mon prochain tour (moteur `EffectPoison.applyStartTurn`, à la cible), est une
// perte sûre : comme mes tirs sur moi, il baisse la limite létale et la chance de mort du tour se lit sur ce qui reste (`fateIn`, deux mondes
// compris), sans celui d'un lanceur tué (`Entity.die` retire ses effets) ; au score depuis la fiche 204 (`poison-symmetry.test.mjs`). Avant : l'état de départ du faisceau ne le lisait
// pas (`SimState.poison` absent au tour réel). Combat 55583849 T2 (GrosPoivreau) : `poison-on-me-fight-55583849.test.mjs`.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
const { fateIn, poisonDueOf, chanceOf } = await import("../dist/Classes/Plannification/BeamFacts.js")
const { myPoisonOf } = await import("../dist/Classes/Plannification/BookEntities.js")
const { LETHAL_PENALTY } = await import("../dist/Classes/Plannification/TacticalScore.js")
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { nextPoison } = await import("../dist/Classes/Plannification/BeamNext.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} (expected ${expected})`)

// Poireau (courbe `LEEK_DEATH`), poids de survie 1.
const env = { objective: { survival: 1 } }

test("fateIn: the poison posed on me that falls before my next turn is a sure loss off the lethal limit (55583849 T2 numbers)", () => {
	// 791 PV, soin du tour 25,4, borne 502,4 : sous la limite (816,4) sans le poison ; 334 de poison à tomber : limite 482,4 ≤ 502,4.
	const bare = fateIn(env, null, false, 791, 25.4, 0, 502.4)
	assert.equal(bare.lethal, false)
	const fate = fateIn(env, null, false, 791, 25.4, 0, 502.4, 334)
	assert.equal(fate.lethal, true, "avant : le poison posé n'entrait pas dans la limite létale")
	near(fate.limit, 482.4, "limit: my end-of-turn life minus the poison that falls")
	near(fate.chance, chanceOf(env, 502.4 / 482.4), "chance on the bound / what the poison leaves me")
	near(fate.death, fate.chance * (LETHAL_PENALTY + 502.4 - 482.4), "death cost on the excess")
	// Poison qui me tue seul (55583901 T47 : Kassbi 33 PV + 5,2 de soin, 62 de poison) : mort sûre, même sans danger.
	const doomed = fateIn(env, null, false, 33, 5.2, 0, 0, 62)
	assert.equal(doomed.lethal, true)
	assert.equal(doomed.chance, 1)
	// Poison que mes PV encaissent, sans danger : pas mortel.
	assert.equal(fateIn(env, null, false, 300, 0, 0, 0, 120).lethal, false)
	// Tour gagné : le combat s'arrête, le poison ne tombe pas ; seuls mes tirs sur moi le rendent mortel.
	assert.equal(fateIn(env, null, true, 791, 0, 0, 0, 5000).lethal, false)
	// Duel (acceptation 2) : la perte sûre baisse les PV avant l'acceptation, comme mes tirs sur moi.
	const duel = { accept: 2 }
	assert.equal(fateIn(env, duel, false, 300, 0, 0, 500).lethal, false)
	const dueling = fateIn(env, duel, false, 300, 0, 0, 500, 100)
	assert.equal(dueling.lethal, true)
	near(dueling.limit, 400, "duel limit (300 - 100) x 2")
})

test("poisonDueOf: first tick of each poison posed at the real turn, without the poison of the dead or killed casters", () => {
	const state = { poison: [{ enemyId: 2, ticks: [118, 0], posed: true }, { enemyId: 3, ticks: [85, 85], posed: true }, { enemyId: 2, ticks: [131, 131], posed: true }] }
	assert.equal(poisonDueOf(state, []), 334)
	assert.equal(poisonDueOf(state, [2]), 85, "a caster's death removes its effects (Entity.die)")
	assert.equal(poisonDueOf({}, []), 0)
	// Poison du plan d'un ennemi à une phase simulée (`nextPoison`) : posé seulement s'il joue ce plan, pas une perte sûre.
	assert.equal(poisonDueOf({ poison: [{ enemyId: 2, ticks: [50] }, { enemyId: 3, ticks: [85], posed: true }] }, []), 85)
	// Le tour simulé suivant garde la marque du poison posé (`nextPoison`) : ses ticks suivants restent une perte sûre.
	const next = nextPoison([{ enemyId: 2, ticks: [80, 80], posed: true }], [{ enemyId: 3, later: [40] }], [])
	assert.equal(next.due, 80)
	assert.deepEqual(next.pending, [{ enemyId: 2, ticks: [80], posed: true }, { enemyId: 3, ticks: [40] }])
})

test("myPoisonOf: my poison effects, one tick of value per remaining turn, per caster; none while I am invincible", () => {
	const effects = [
		{ type: 13, value: 118, turns: 1, caster: { id: 2 } }, { type: 13, value: 85, turns: 2, caster: 2 }, { type: 13, value: 131, turns: 2, caster: 3 },
		{ type: 38, value: 159, turns: 2, caster: 1 }, { type: 13, value: 40, turns: 0, caster: 2 }
	]
	assert.deepEqual(myPoisonOf(effects, 0), [{ enemyId: 2, ticks: [203, 85], posed: true }, { enemyId: 3, ticks: [131, 131], posed: true }])
	// Invincible pendant la phase qui suit mon tour réel (k < 1) : le 1er tick ne retire rien (`EffectPoison`), le décompte continue.
	assert.deepEqual(myPoisonOf(effects, 1), [{ enemyId: 2, ticks: [0, 85], posed: true }, { enemyId: 3, ticks: [0, 131], posed: true }])
	assert.equal(myPoisonOf([{ type: 6, value: 20, turns: 2, caster: 1 }], 0), undefined)
})

// Monde minimal du livre (comme `book-beam-equivalence.test.mjs`) : moi en (6, 5), mes ennemis `[x, y, PV, part du danger]`, danger uniforme
// (somme des parts).
const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const gun = () => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: true, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
function world({ life, enemies, effects }) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = gun()
	const me = { id: 1, name: "me", level: 25, life, maxLife: 400, mp: 3, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips: [], effects, launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp], i) => {
		const foe = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: 1000, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }
		foe.cell.entity = foe
		return foe
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes,
		getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const flat = enemies.reduce((sum, enemy) => sum + enemy[3], 0)
	const parts = (cell) => foes.map((foe, i) => ({ enemyId: foe.id, name: foe.name, damage: enemies[i][3], shotCell: cell, weapon: null, weaponShots: 0,
		chips: [], swapTp: 0, boostTp: 0, strengthGain: 0, tpGain: 0 }))
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: flat, breakdown: parts(cell) }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSight: 0, lineOfSightCalls: 0 })
	return { me, context: { reachable, threat }, profile: new LeekProfile() }
}

test("played turn: every step is lethal with the enemy's poison on me, not without it; pruned scoring agrees with built steps", () => {
	// 200 PV, danger 150 partout : sous la limite sans poison ; 80 de poison posé par l'ennemi (2 tours) : limite 120 ≤ 150.
	const poisoned = { type: 13, value: 80, turns: 2, caster: 2 }
	for (const [effects, lethal] of [[[], false], [[poisoned], true]]) {
		const make = () => world({ life: 200, enemies: [[10, 5, 1000, 150]], effects })
		const w1 = make()
		const full = planBeam(w1.me, w1.context, w1.profile, { deepen: true, depth: 2, everyCandidate: true })
		const w2 = make()
		const pruned = planBeam(w2.me, w2.context, w2.profile, { deepen: true, depth: 2 })
		assert.ok(full.trace.candidates.length > 0)
		for (const step of full.trace.candidates) {
			assert.equal(step.lethal, lethal, `${step.key}: lethal ${step.lethal}`)
			assert.equal(step.poison, lethal ? 80 : undefined)
		}
		// Tour simulé 2 : le 2e tick du poison posé tombe avant mon tour 3, il compte aussi.
		const second = full.result.beam.map((node) => node.steps[1]).filter((step) => step !== undefined)
		assert.ok(second.length > 0)
		for (const step of second) assert.equal(step.poison, lethal ? 80 : undefined, step.key)
		assert.deepEqual(pruned.result.beam.map((node) => [node.key, node.score]), full.result.beam.map((node) => [node.key, node.score]),
			"pruned scoring (`expandTurn`) and built steps (`stepOf`) give the same beam")
	}
})

test("played turn: killing the poisoner for sure takes his poison off my lethal bound, in pruned scoring as in built steps", () => {
	// Empoisonneur à 9 PV (part 30, poison 80), tué à coup sûr par un tir (gun 20) ; l'autre ennemi (part 150) vit : pas de victoire. Sans tir :
	// 180 ≥ 200 − 80, mortel ; empoisonneur tué : 150 < 200, son poison tombe avec lui (s'il restait : 150 ≥ 200 − 80).
	const make = () => world({ life: 200, enemies: [[10, 5, 9, 30], [12, 5, 1000, 150]], effects: [{ type: 13, value: 80, turns: 2, caster: 2 }] })
	const w1 = make()
	const full = planBeam(w1.me, w1.context, w1.profile, { deepen: true, depth: 2, everyCandidate: true })
	const steps = full.trace.candidates
	const idle = steps.filter((step) => step.combo.items.length === 0)
	const kills = steps.filter((step) => step.target?.enemy.id === 2 && step.outcome.kills && !step.outcome.won)
	assert.ok(idle.length > 0 && kills.length > 0)
	for (const step of idle) assert.equal(step.lethal, true, step.key)
	for (const step of kills) {
		assert.equal(step.lethal, false, step.key)
		assert.equal(step.poison, undefined)
	}
	const w2 = make()
	const pruned = planBeam(w2.me, w2.context, w2.profile, { deepen: true, depth: 2 })
	assert.deepEqual(pruned.result.beam.map((node) => [node.key, node.score]), full.result.beam.map((node) => [node.key, node.score]))
})

test("simulated turn 2: my life lost the first tick in full (a sure loss, not the expected loss), its limit loses the second one", () => {
	// 300 PV, danger 60 (non mortel), 40 de poison posé sur 2 tours : même enchaînement avec et sans poison ; au tour simulé 2, la limite perd
	// 40 (1er tick ôté en entier de mes PV, dans les deux mondes) + 40 (2e tick, qui tombe avant mon tour 3) = 80.
	const run = (effects) => { const w = world({ life: 300, enemies: [[10, 5, 1000, 60]], effects }); return planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 }) }
	const bare = run([]).result.best
	const poisoned = run([{ type: 13, value: 40, turns: 2, caster: 2 }]).result.best
	assert.equal(poisoned.key, bare.key)
	near(bare.steps[0].limit - poisoned.steps[0].limit, 40, "turn 1 limit")
	near(bare.steps[1].limit - poisoned.steps[1].limit, 80, "turn 2 limit: avant, 1er tick à la perte attendue seulement")
})
