import assert from "node:assert/strict"
import test from "node:test"

// Fiche 149 : le soin d'un ennemi à ses phases adverses simulées arrive par paquets. Chaque puce de soin est prête ou non selon sa recharge en cours
// (`currentCooldownOf`), puis sa recharge de base après chaque lancer ; le paquet est plafonné à ses PV manquants avant la part apprise ; sa
// vitalité (`BOOST_MAX_LIFE`) compte en PV et en vie max. Mesuré (J9 et J9.2, 3 369 phases) : soin réel / attendu 0,93 quand une puce de soin
// recharge (ancien modèle 0,74), Radio 0,75 prête comme en recharge (ancien : 0,94 et 0,43).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, BOOST_MAX_LIFE: 12, POISON: 13 }
globalThis.Fight = { turn: 1 }
const { EnemyMemory, packetAt, phaseHealOf } = await import("../dist/Classes/Context/EnemyMemory.js")
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual} (expected ${expected})`)

/** Puces du jeu (`chip/get-all`) ; `left` : recharge en cours lue hors de son tour (`currentCooldownOf`). */
const chipOf = (id, name, cost, cooldown, type, min, max, left = 0) => ({
	id, name, cost, cooldown, currentCooldown: left, currentCooldownOf: () => left, minRange: 0, maxRange: 6, needsLos: true, launchType: 7, maxUses: -1,
	area: 1, features: [{ type, minValue: min, maxValue: max, turns: 0, targets: 31, modifiers: 0 }]
})
const bandage = (left = 0) => chipOf(3, "bandage", 2, 1, 2, 23, 28, left)
const cure = (left = 0) => chipOf(4, "cure", 4, 2, 2, 38, 46, left)
const armoring = (left = 0) => chipOf(67, "armoring", 5, 5, 12, 25, 30, left)

/** Grille ouverte 25 x 11 ; moi en (6,5), hors de portée de l'ennemi #2 (`life`/`maxLife`, sagesse `wisdom`, puces `chips`) en (22,5). */
function world({ life = 300, maxLife = 1000, wisdom = 0, chips = [] } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const gun = { id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1,
		features: [{ type: 1, minValue: 20, maxValue: 20, turns: 0, targets: 31, modifiers: 0 }] }
	const me = { id: 1, name: "me", level: 100, life: 300, maxLife: 300, mp: 3, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0,
		resistance: 0, absoluteShield: 0, relativeShield: 0, weapon: gun, weapons: [gun], chips: [], effects: [], launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "Radio", level: 300, mp: 0, tp: 20, weapon: { maxRange: 6 }, weapons: [], chips, absoluteShield: 0, relativeShield: 0,
		effects: [], launchedEffects: [], life, maxLife, strength: 0, agility: 0, wisdom, resistance: 0, science: 0, magic: 0, cell: cells.get("22,5") }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) => [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: 0, breakdown: [] }])),
		{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 })
	const memory = new EnemyMemory()
	memory.identify(enemy, 1)
	return { me, enemy, memory, context: { reachable, threat } }
}
/** PV et vie max de l'ennemi au début de chacun de mes tours simulés du meilleur enchaînement (après chaque phase adverse). */
function phases(w, options = {}) {
	const best = planBeam(w.me, w.context, new LeekProfile(), { depth: 3, deepen: true, healOf: (enemy) => w.memory.healOf(enemy), ...options }).result.best
	return best.steps.slice(1).map((step) => [step.plan.state.enemies[0].life, step.plan.state.enemies[0].maxLife ?? step.plan.state.enemies[0].enemy.maxLife])
}

test("Radio (55324906 T14): cure in recharge read at 2, the first phase is the bandage alone, the cure comes back at the second", () => {
	// Sagesse 280 : bandage 25,5 x 3,8 = 96,9 ; cure 42 x 3,8 = 159,6. Avant : 96,9 + 159,6 / 2 = 176,7 à chaque phase, cure lancée ou non.
	const w = world({ wisdom: 280, chips: [bandage(), cure(2)] })
	const heal = w.memory.healOf(w.enemy)
	assert.deepEqual(heal.ready, [0, 1], "bandage prêt, cure prête à sa 2e phase")
	near(packetAt(heal, heal.ready, 0, true).heal, 25.5 * 3.8, "phase 1 : bandage seul")
	near(packetAt(heal, heal.ready, 1, true).heal, (25.5 + 42) * 3.8, "phase 2 : bandage et cure")
	// Chaque paquet compte à la part qu'il se rend (a priori 0,55 sans phase observée, étape 3 ; fiche 218 : sans son vol de vie).
	const f = heal.fraction
	const [first, second] = phases(w)
	near(first[0], 300 + f * 25.5 * 3.8, "après sa 1re phase (avant : 476,7)")
	near(second[0], 300 + f * (25.5 * 2 + 42) * 3.8, "après sa 2e phase")
	// Cure prête : lancée à la 1re phase, en recharge à la 2e (recharge de base 2).
	const ready = world({ wisdom: 280, chips: [bandage(), cure(0)] })
	const [one, two] = phases(ready)
	near(one[0], 300 + f * (25.5 + 42) * 3.8, "cure prête : bandage et cure")
	near(two[0], 300 + f * (25.5 * 2 + 42) * 3.8, "puis bandage seul")
})

test("a packet is capped by the missing HP before the chance it is cast: 300 against 50 missing at 0.6 gives 30, not 50", () => {
	const heal = { chips: [{ chip: null, heal: 300, vitality: 0, paid: 0, cooldown: 1, uses: 1 }], tp: Number.POSITIVE_INFINITY, ready: [0], fraction: 0.6 }
	near(phaseHealOf(heal, undefined, 0, 950, 1000).heal, 30, "0,6 x min(300, 50)")
	assert.equal(phaseHealOf(heal, undefined, 0, 1000, 1000).heal, 0, "PV pleins : rien")
	assert.deepEqual(phaseHealOf(heal, undefined, 0, 1000, 1000).ready, [0], "PV pleins : la puce n'est pas lancée, elle reste prête")
	assert.deepEqual(phaseHealOf(heal, undefined, 0, 950, 1000).ready, [1], "lancée à la phase 0, prête à la phase 1 (recharge 1)")
})

test("armoring vitality counts as HP and max life, even at full life, then waits for its cooldown", () => {
	// Sagesse 100 : 27,5 x 2 = 55 de vitalité, à la part qu'il se rend (a priori 0,55, étape 3) ; recharge 5 : une seule fois sur l'horizon.
	const w = world({ life: 500, maxLife: 500, wisdom: 100, chips: [armoring()] })
	const gain = w.memory.healOf(w.enemy).fraction * 55
	const [first, second] = phases(w)
	near(first[0], 500 + gain, "PV + 55 x part")
	near(first[1], 500 + gain, "vie max + 55 x part")
	assert.deepEqual(second, first, "en recharge à la 2e phase")
	// En recharge lue à 3 : prête à sa 3e phase seulement (au-delà de l'horizon de 2 phases lues ici).
	assert.deepEqual(phases(world({ life: 500, maxLife: 500, wisdom: 100, chips: [armoring(3)] })), [[500, 500], [500, 500]])
})

test("guard: an enemy without heal chip keeps the same beam with or without the heal reading", () => {
	const plain = world({ chips: [] })
	assert.equal(plain.memory.healOf(plain.enemy), null)
	const keys = (w, options) => planBeam(w.me, w.context, new LeekProfile(), { depth: 3, deepen: true, ...options }).result.beam
		.map((node) => `${node.key} ${node.score.toFixed(6)}`)
	assert.deepEqual(keys(world({ chips: [] }), { healOf: (enemy) => plain.memory.healOf(enemy) }), keys(world({ chips: [] }), {}))
})

// Fiche 149, étape 3 : part de son paquet qu'un ennemi se rend, apprise sur ses phases (lancers repérés par leur recharge), a priori et poids 4.
// Fiche 218 : a priori 0,6 → 0,55, sans son vol de vie (9,4 % du soin réel mesuré), compté à part à la phase simulée.
test("learned heal share: 5 phases at 0.3 of the expected packet lower the share from 0.55 to 0.41; no observation keeps the prior", async () => {
	const { healFraction, HEAL_CAST_SHARE, HEAL_CAST_WEIGHT } = await import("../dist/Classes/Context/EnemyProfile.js")
	assert.deepEqual([HEAL_CAST_SHARE, HEAL_CAST_WEIGHT], [0.55, 4])
	assert.equal(healFraction(null), 0.55)
	assert.equal(healFraction({ healPhases: 0, healExpected: 0, healCast: 0 }), 0.55)
	near(healFraction({ healPhases: 5, healExpected: 500, healCast: 150 }), 0.55 + 5 * (0.3 - 0.55) / 9, "0,3 x R sur 5 phases")
	near(healFraction({ healPhases: 5, healExpected: 500, healCast: 500 }), 0.55 + 5 * 0.45 / 9, "tout lancé : la part monte")
})

test("learned heal share in the fight: one bandage cast in 5 hurt phases, spotted by its cooldown, lowers the simulated heal", () => {
	let left = 0
	const chip = { ...bandage(), currentCooldownOf: () => left }
	const w = world({ chips: [chip] })
	assert.equal(w.memory.healOf(w.enemy).fraction, 0.55, "a priori")
	near(phases(w)[0][0], 300 + 0.55 * 25.5, "a priori : 0,55 x bandage")
	for (let turn = 1; turn <= 5; turn++) {
		w.memory.endMyTurn(w.me, turn, [w.enemy])
		// Sa phase : un bandage lancé au 3e tour seulement (recharge 1 encore là au début de mon tour suivant).
		left = turn === 3 ? 1 : 0
		w.memory.update(w.enemy, w.me, turn + 1)
		left = 0
	}
	const heal = w.memory.healOf(w.enemy)
	assert.equal(heal.seen, 5)
	near(heal.fraction, 0.55 + 5 * (0.2 - 0.55) / 9, "1 sur 5")
	near(phases(w)[0][0], 300 + heal.fraction * 25.5, "soin de sa phase : part apprise x bandage")
})
