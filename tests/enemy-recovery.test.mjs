// Soin de l'ennemi comme donnée mesurée : mesure (EnemyProfile.healing), hypothèse (BookEnemyModel.availableRecovery) et effet sur
// le faisceau (BookBeam : vie de la cible plafonnée au maximum, crédit de dégâts net du soin).
import assert from "node:assert/strict"
import test from "node:test"

globalThis.Color = { rgb: () => 0 }
globalThis.Debug = { log() {}, pause() {} }
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { availableRecovery, recoveryByHealing, noRecovery } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { TURN_WEIGHTS } = await import("../dist/Classes/Plannification/BookBeam.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { EnemyMemory } = await import("../dist/Classes/Context/EnemyMemory.js")
const { averageHeal, STANCE_WINDOW } = await import("../dist/Classes/Context/EnemyBehavior.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const gun = () => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
const rock = () => chip(10, "rock", 5, 3, [feature(1, 40, 40)])

function world({ enemies = [[10, 5, 1000]], danger = () => 0 } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = gun()
	const me = { id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp: 3, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips: [rock()], effects: [], launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: 1000, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: danger(cell), breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, context: { reachable, threat }, profile: new LeekProfile(50) }
}
const run = (options, setup) => { const w = world(setup); return planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, ...options }).result }
const damages = (node) => node.steps.map((step) => step.outcome.damage)

test("recovery schedule: a chip only counts once its cooldown is over, then every cooldown + 1 turns", () => {
	const cure = { heal: 100, remaining: 1, cooldown: 2 }
	const at = (turn) => availableRecovery({ average: 0, chips: [cure] }, turn)
	assert.deepEqual([1, 2, 3, 4, 5, 6].map(at), [0, 100, 0, 0, 100, 0], "prête au tour simulé 2, puis 2 + 3")
	assert.equal(availableRecovery({ average: 0, chips: [{ heal: 30, remaining: 0, cooldown: 0 }, { heal: 50, remaining: 0, cooldown: 1 }] }, 2), 30)
	assert.equal(availableRecovery({ average: 0, chips: [{ heal: 30, remaining: 0, cooldown: Infinity }] }, 3), 0, "recharge infinie : une seule fois")
})

test("recovery is capped by the measured mean, falls back to either one, and is 0 without information", () => {
	const ready = { heal: 100, remaining: 0, cooldown: 0 }
	assert.equal(availableRecovery({ average: 40, chips: [ready] }, 1), 40, "le plus petit des deux")
	assert.equal(availableRecovery({ average: 400, chips: [ready] }, 1), 100)
	assert.equal(availableRecovery({ average: 0, chips: [ready] }, 1), 100, "puces seules")
	assert.equal(availableRecovery({ average: 25, chips: [] }, 4), 25, "moyenne seule")
	assert.equal(availableRecovery({ average: 40, chips: [{ ...ready, remaining: 3 }] }, 1), 0, "puce en recharge : pas de soin")
	assert.equal(availableRecovery({ average: 0, chips: [] }, 1), 0)
	assert.equal(availableRecovery(null, 1), 0)
	assert.equal(noRecovery(2, 1), 0)
	assert.equal(recoveryByHealing(() => ({ average: 7, chips: [] }))(2, 1), 7)
})

test("measured mean heal: window of recent turns, 0 without observed turn or heal", () => {
	const record = (healedLife) => ({ turn: 0, distanceDelta: 0, fled: false, approached: false, damage: 0, attacked: false, healedLife, healed: healedLife > 0, shielded: false })
	assert.equal(averageHeal([]), 0)
	assert.equal(averageHeal([record(0), record(0)]), 0)
	assert.equal(averageHeal([record(100), record(0)]), 50)
	assert.equal(averageHeal([record(900), ...Array.from({ length: STANCE_WINDOW }, () => record(10))]), 10, "hors fenêtre : ignoré")
})

test("EnemyMemory.healingOf: known heal chips with remaining cooldown and wisdom factor", () => {
	const cure = { id: 24, name: "cure", cost: 4, cooldown: 2, currentCooldown: 0, features: [{ type: 2, minValue: 40, maxValue: 60 }] }
	const shield = { id: 20, name: "shield", cost: 3, cooldown: 4, currentCooldown: 0, features: [{ type: 6, minValue: 10, maxValue: 10 }] }
	const enemy = (wisdom) => ({ id: 2, name: "e", level: 50, life: 100, maxLife: 100, tp: 10, mp: 3, strength: 0, agility: 0, wisdom, resistance: 0, science: 0, magic: 0,
		weapon: null, weapons: [], chips: [cure, shield], cell: { x: 8, y: 5 }, effects: [], launchedEffects: [] })
	const memory = new EnemyMemory()
	assert.equal(memory.healingOf(2), null)
	memory.identify(enemy(100), 1)
	assert.deepEqual(memory.healingOf(2), { average: 0, chips: [{ heal: 100, remaining: 0, cooldown: 2 }] }, "50 x (1 + 100 / 100), le bouclier est ignoré")
	memory.getProfile(2).startCooldown(cure)
	assert.equal(memory.healingOf(2).chips[0].remaining, 2)
	const unreadable = new EnemyMemory()
	unreadable.identify(enemy(undefined), 1)
	assert.equal(unreadable.healingOf(2).chips[0].heal, 50, "sagesse illisible : valeur de base")
})

test("no heal: absent, zero and empty-memory providers give the same beam as before", () => {
	const key = (options) => JSON.stringify(run(options).beam.map((node) => [node.key, node.score]))
	const base = key({})
	assert.equal(key({ recovery: noRecovery }), base)
	assert.equal(key({ recovery: () => 0 }), base)
	assert.equal(key({ recovery: recoveryByHealing(() => ({ average: 0, chips: [] })) }), base)
	assert.equal(key({ recovery: recoveryByHealing(() => null) }), base)
})

test("a heal takes back the damage credit of the turn it follows, never more than was dealt", () => {
	const healing = (id, turn) => (turn === 1 ? 100 : 0)
	const plain = run({})
	const healed = run({ recovery: healing })
	const plainScores = new Map(plain.beam.map((node) => [node.key, node.score]))
	let compared = 0
	for (const node of healed.beam) {
		if (!plainScores.has(node.key)) continue
		compared++
		const [first] = damages(node)
		assert.ok(first < 100)
		assert.ok(Math.abs(plainScores.get(node.key) - node.score - TURN_WEIGHTS[0] * first) < 1e-9, "crédit du tour 1 repris en entier (soin 100 > dégâts)")
	}
	assert.ok(compared > 0)
	// Soin énorme à chaque phase : chaque nœud perd au plus le crédit de dégâts pondéré, jamais plus.
	const flood = run({ recovery: () => 1e6 })
	for (const node of flood.beam) {
		if (!plainScores.has(node.key)) continue
		const credit = node.steps.reduce((sum, step, i) => sum + TURN_WEIGHTS[i] * step.outcome.damage, 0)
		assert.ok(node.score >= plainScores.get(node.key) - credit - 1e-9)
	}
})

test("recharge: a heal ready at the first phase steers the shot to the other target, a chip still recharging does not", () => {
	const two = { enemies: [[10, 5, 1000], [10, 7, 1000]] }
	const targetOf = (options, depth = 1) => run({ depth, ...options }, two).best.steps[0].target.enemy.id
	const base = targetOf({})
	const other = base === 2 ? 3 : 2
	const healOnly = (id, chip) => recoveryByHealing((enemyId) => (enemyId === id ? { average: 0, chips: [chip] } : null))
	const ready = { heal: 100, remaining: 0, cooldown: 5 }
	assert.equal(targetOf({ recovery: healOnly(base, ready) }), other, "son soin reprend le tir : l'autre cible vaut mieux")
	assert.equal(targetOf({ recovery: healOnly(other, ready) }), base, "symétrique : le choix suit le soin, pas l'ordre des ennemis")
	assert.equal(targetOf({ recovery: healOnly(base, { ...ready, remaining: 1 }) }), base, "puce encore en recharge à la phase 1 : aucun soin simulé")
	assert.equal(targetOf({ recovery: healOnly(base, { ...ready, remaining: 1 }) }, 2), other, "prête à la phase 2 : le tour 2 simulé le voit")
})

test("a dead enemy does not heal: the winning shot keeps its score", () => {
	const setup = { enemies: [[10, 5, 30]] }
	const plain = run({}, setup).best
	const healed = run({ recovery: () => 1e6 }, setup).best
	assert.equal(healed.score, plain.score)
})
