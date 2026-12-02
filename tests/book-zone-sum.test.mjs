import assert from "node:assert/strict"
import test from "node:test"

// Fiche 145 : un lancer de zone vaut la somme de ses effets sur toutes les entités de sa zone, et la case visée est choisie parmi toutes
// celles dont la zone touche un ennemi. Items réels de la table officielle (`chip/get-all`) ; règles du moteur : `Attack.applyOnCell`,
// `Attack.getPowerForCell` (1 − 0,2 × distance), `EffectDamage`.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
const { planBeam, planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, min, max, turns = 0, modifiers = 0, targets = 31) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 8, needsLos: true, launchType: 7, maxUses: -1, area: 1, features, ...extra })
// iceberg : 7 PT, recharge 3, 82 à 90 (moyenne 86), cercle 2 (area 4), portée 3 à 5 en ligne. fire_ball : 6 PT, recharge 1, 80 à 90
// (moyenne 85), cercle 1 (area 3), portée 2 à 6 en cercle.
const iceberg = () => chip(30, "iceberg", 7, 3, [feature(1, 82, 90)], { minRange: 3, maxRange: 5, launchType: 1, area: 4 })
const fireball = () => chip(31, "fire_ball", 6, 1, [feature(1, 80, 90)], { minRange: 2, maxRange: 6, launchType: 7, area: 3 })
const near = (actual, expected, message = "") => assert.ok(Math.abs(actual - expected) < 1e-9, `${message} ${actual} != ${expected}`)

/** Grille ouverte 25 x 11, vue toujours dégagée ; moi sans arme ni PM ; ennemis immobiles `[x, y, life, extra]`. */
function world({ me: at = [5, 5], tp = 7, chips = [], enemies = [[10, 5, 1000]] } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const me = { id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp: 0, tp, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: null, weapons: [], chips, effects: [], launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp, extra = {}], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: hp, mp: 0, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`), ...extra }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes,
		getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: 0, breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, foes, profile: new LeekProfile(), context: { reachable, threat }, cells }
}
const best = (w) => planBeam(w.me, w.context, w.profile, { depth: 1, everyCandidate: true }).result.best.steps[0]
const aimOf = (w) => {
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 1 })
	return plan.chipAims?.[0] ?? null
}

test("iceberg aimed at a cell next to two enemies (no direct shot: neither is in line): the shot counts both at 0.8", () => {
	// Moi en (5, 5) ; ennemis en (10, 4) et (10, 6) : aucun aligné avec moi. (10, 5) est à 5 cases en ligne, chacun à 1 case de sa zone.
	// Avant : aucun iceberg (la case voisine n'était visée que si j'étais dans la zone ou si la cible était cachée).
	const w = world({ chips: [iceberg()], enemies: [[10, 4, 1000], [10, 6, 1000]] })
	const step = best(w)
	assert.ok(step.combo.items.length === 1, "iceberg cast")
	near(step.outcome.damage, 2 * 0.8 * 86, "the target and the other enemy of its zone")
	assert.deepEqual(step.zone, [0, 0.8 * 86], "the other enemy loses its share (state order)")
	const aim = aimOf(world({ chips: [iceberg()], enemies: [[10, 4, 1000], [10, 6, 1000]] }))
	assert.deepEqual([aim.x, aim.y], [10, 5])
})

test("direct zone shot: the other enemies of its zone count at their area factor, and lose it in the next state", () => {
	// fire_ball sur (10, 5) depuis (6, 5) ; l'autre ennemi en (10, 4) est à 1 case : 85 + 0,8 × 85. Avant : 85.
	const w = world({ me: [6, 5], tp: 6, chips: [fireball()], enemies: [[10, 5, 1000], [10, 4, 1000]] })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, everyCandidate: true })
	const direct = run.trace.candidates.find((step) => step.combo.items.length === 1 && step.target.enemy.id === 2 &&
		run.catalog.book.items[step.combo.items[0]].splash === undefined)
	near(direct.outcome.damage, 85 + 0.8 * 85)
	const node = run.result.beam.find((entry) => entry.steps[0].key === direct.key)
	assert.ok(node !== undefined, "the direct shot is in the beam")
	near(node.state.enemies[1].life, 1000 - 0.8 * 85, "next state: the other enemy lost its share")
})

test("spread: a cell whose zone touches two enemies beats the direct shot that touches one; execution aims at it", () => {
	// fire_ball depuis (6, 5) ; ennemis en (10, 5) et (11, 6). Tir direct sur (10, 5) : 85, (11, 6) est à 2 cases (hors du cercle 1).
	// (10, 6) : chacun à 1 case, 2 × 0,8 × 85 = 136. Avant : le tir direct.
	const w = world({ me: [6, 5], tp: 6, chips: [fireball()], enemies: [[10, 5, 1000], [11, 6, 1000]] })
	const step = best(w)
	near(step.outcome.damage, 2 * 0.8 * 85)
	const aim = aimOf(world({ me: [6, 5], tp: 6, chips: [fireball()], enemies: [[10, 5, 1000], [11, 6, 1000]] }))
	assert.deepEqual([aim.x, aim.y], [10, 6])
})

test("range + radius: an enemy one cell beyond the range of an area chip is hit through a cell of its zone in range", () => {
	// fire_ball (portée 6) depuis (3, 5) sur un ennemi en (10, 5), à 7 cases : (9, 5) est à 6, l'ennemi à 1 case de sa zone. Avant : rien.
	const w = world({ me: [3, 5], tp: 6, chips: [fireball()], enemies: [[10, 5, 1000]] })
	const step = best(w)
	near(step.outcome.damage, 0.8 * 85)
	const aim = aimOf(world({ me: [3, 5], tp: 6, chips: [fireball()], enemies: [[10, 5, 1000]] }))
	assert.deepEqual([aim.x, aim.y], [9, 5])
})

test("guard: a single enemy in reach of a direct shot keeps the same value and aims at the enemy itself", () => {
	const w = world({ me: [6, 5], tp: 6, chips: [fireball()], enemies: [[10, 5, 1000]] })
	const step = best(w)
	near(step.outcome.damage, 85)
	assert.equal(step.zone, undefined)
	assert.equal(aimOf(world({ me: [6, 5], tp: 6, chips: [fireball()], enemies: [[10, 5, 1000]] })), null)
})
