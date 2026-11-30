import assert from "node:assert/strict"
import test from "node:test"

// Fiche 121 : exactitude du livre pour tout item du jeu (poison pur, critique, plancher, vol de vie, mes boucliers coup par coup,
// livres de plus de 13 items). Règles du moteur : `EffectDamage`, `EffectPoison`, `Effect.createEffect`, `Entity.startTurn`.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, min, max, turns = 0, modifiers = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 8, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
const weapon = (id, name, cost, features, extra = {}) =>
	({ id, name, cost, minRange: 1, maxRange: 8, needsLos: false, launchType: 7, maxUses: 3, area: 1, features, ...extra })

/**
 * Grille ouverte 25 x 11. `danger(cell)` : danger de la carte du jeu ; `parts(cell, enemies)` : détail par ennemi (`breakdown`) ;
 * ennemis : `[x, y, life, extra]`.
 */
function world({
	me: at = [6, 5], tp = 10, mp = 3, life = 300, maxLife = 300, strength = 0, agility = 0, wisdom = 0, resistance = 0, weapons = [], chips = [],
	enemies = [[10, 5, 1000]], danger = () => 0, parts = null, effects = []
} = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const me = { id: 1, name: "me", level: 25, life, maxLife, mp, tp, strength, magic: 0, agility, wisdom, science: 0, resistance,
		absoluteShield: 0, relativeShield: 0, weapon: weapons[0] ?? null, weapons, chips, effects, launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp, extra = {}], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: hp, mp: 0, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`), ...extra }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: danger(cell), breakdown: parts === null ? [] : parts(cell, foes) }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, foes, profile: new LeekProfile(), context: { reachable, threat }, cells }
}

const run = (w, depth = 1) => planBeam(w.me, w.context, w.profile, { deepen: depth > 1, depth })
/** Part de chaque ennemi dans le danger de la case (`breakdown`, `EnemyThreat`) : `damage` chacun, `hits` si donnés. */
const shares = (damage, hits) => (cell, foes) => foes.map((foe) => ({ enemyId: foe.id, name: foe.name, damage, shotCell: cell, weapon: null,
	weaponShots: 0, chips: [], swapTp: 0, boostTp: 0, strengthGain: 0, tpGain: 0, ...(hits === undefined ? {} : { hits }) }))

// --- Constat 1 : poison pur ---------------------------------------------------------------------------------------------

const venom = () => chip(30, "venom", 4, 5, [feature(13, 30, 30, 3)], { maxUses: 1 })

test("pure poison: Venom 30 x 3 turns on an 80 HP enemy, danger 200: neither a kill nor a win, exposed 200", () => {
	// Moteur (`EffectPoison`, `Entity.startTurn`) : rien n'est retiré au lancer ; un tick au début de chaque tour de la cible. L'ennemi
	// (80 PV) joue encore ses deux tours suivants et ne meurt qu'au début du troisième. Avant : le total (90) était lu comme des dégâts du
	// tour : « kills true, won true, exposé 0 ».
	const w = world({ chips: [venom()], enemies: [[10, 5, 80]], danger: () => 200 })
	const steps = run(w).trace.candidates.filter((step) => step.combo.items.length > 0)
	assert.ok(steps.length > 0, "the venom is a candidate")
	for (const step of steps) {
		assert.equal(step.outcome.won, false)
		assert.equal(step.outcome.kills, false)
		assert.equal(step.outcome.exposed, 200)
		assert.equal(step.outcome.damage, 80, "the poison stays in the useful damage (capped by the HP)")
	}
})

test("pure poison: the ticks fall one per enemy turn in the simulated states; the enemy dies before playing its 3rd turn", () => {
	// Tour 1 : venin. Phase adverse 1 : tick 30 (80 -> 50), il joue. Tour 2 : 50 PV, ticks [30, 30] à venir. Phase adverse 2 : tick
	// (50 -> 20), il joue. Tour 3 : 20 PV, tick 30 au début de son tour : il meurt avant de jouer, sa part du danger sort de ma case.
	const w = world({ chips: [venom()], enemies: [[10, 5, 80]], danger: () => 200, parts: shares(200), mp: 1 })
	const node = run(w, 3).result.best
	assert.equal(node.steps.length, 3)
	assert.ok(node.steps[0].combo.items.length > 0, "turn 1 casts the venom")
	assert.equal(node.steps[1].plan.state.enemies[0].life, 50)
	assert.deepEqual([...node.steps[1].plan.state.enemies[0].poisoned], [30, 30])
	assert.equal(node.steps[2].plan.state.enemies[0].life, 20)
	assert.equal(node.steps[1].outcome.exposed, 200, "turn 2: it still plays")
	assert.equal(node.steps[2].outcome.exposed, 0, "turn 3: it dies at the start of its turn, before playing")
	assert.equal(node.steps[1].outcome.damage, 0, "the ticks are not credited twice")
})

test("poison already on the enemy at the real turn: a tick that kills it at the start of its turn removes its danger; shots on it earn nothing", () => {
	// Ennemi à 20 PV qui porte un poison de 30 (1 tour) : il meurt au début de son tour, avant de jouer. Avant : lu comme un ennemi qui joue.
	const gun = weapon(1, "gun", 4, [feature(1, 15, 15)])
	const poisoned = { effects: [{ type: 13, value: 30, turns: 1, caster: 1, item: 30, target: 2, critical: false, modifiers: 0 }] }
	const w = world({ weapons: [gun], enemies: [[10, 5, 20, poisoned]], danger: () => 150, parts: shares(150), mp: 0 })
	const steps = run(w).trace.candidates
	assert.ok(steps.length > 0)
	for (const step of steps) {
		assert.equal(step.outcome.exposed, 0, "it never plays its next turn")
		assert.equal(step.outcome.damage, 0, "its HP are already promised to the poison")
	}
})
