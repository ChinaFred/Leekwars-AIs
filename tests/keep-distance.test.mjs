import assert from "node:assert/strict"
import test from "node:test"

// Fiche 217 : l'ennemi simulé peut garder sa distance quand mon tour le presse (je m'approche de lui et je finis à sa portée). Au tour
// simulé 2, chaque étape compte (1 − p) × son score + p × mon meilleur score dans le monde où il recule des cases dont je me suis approché (au
// plus ses PM) : étapes gardées du nœud relues dans ce monde, ou attendre (sur ma case ou la moins dangereuse de ma zone). p : sa chance de le
// faire, apprise pendant le combat à partir de l'a priori de l'archive (38,1 %, compté pour 3 tours pressés).

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
globalThis.Color = { rgb: () => 0 }
globalThis.Debug = { log() {}, pause() {} }
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { keptCellOf } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { keptScore } = await import("../dist/Classes/Plannification/BeamKeep.js")
const { KEEP_DISTANCE_PRIOR, KEEP_DISTANCE_WEIGHT, keepDistanceRate } = await import("../dist/Classes/Context/EnemyBehavior.js")
const { EnemyMemory } = await import("../dist/Classes/Context/EnemyMemory.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, min, max) => ({ type, minValue: min, maxValue: max, turns: 0, targets: 31, modifiers: 0 })

/**
 * Grille ouverte 25 x 11 ; moi en (4, 5), 3 PM, une arme de portée 1 à 6 (40 par tir, 4 PT) ; un ennemi en (16, 5) ; `threats(cell)` : parts
 * de la carte du tour (`ThreatMap.breakdownAt`). De (4, 5), aucune case de tir n'est à portée au tour 2 sans m'approcher dès le tour 1.
 */
function world({ threats = () => [], walls = [] } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	for (const [x, y] of walls) cells.get(`${x},${y}`).obstacle = true
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = { id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 40, 40)] }
	const me = { id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp: 3, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips: [], effects: [], launchedEffects: [], cell: cells.get("4,5") }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: 1000, maxLife: 1000, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get("16,5") }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) => {
		const breakdown = threats(cell).map(([enemyId, damage]) => ({ enemyId, name: `#${enemyId}`, damage }))
		return [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: breakdown.reduce((sum, part) => sum + part.damage, 0), breakdown }]
	})), { candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, enemy, cells, profile: new LeekProfile(), context: { reachable, threat } }
}

// Il me touche à 40 dès que j'avance de 2 cases (x >= 6) : s'approcher au tour 1 sans tirer (exposé) ouvre un tir de 80 au tour 2.
const exposedApproach = (cell) => cell.x >= 6 ? [[2, 40]] : []

test("keep distance: the enemy steps back by the cells I closed in, at most its MP, around walls, and stops when cornered (fiche 217)", () => {
	const w = world({ walls: [[19, 5]] })
	const at = (x, y) => w.cells.get(`${x},${y}`)
	const cellAt = (x, y) => w.cells.get(`${x},${y}`) ?? null
	w.enemy.cell.entity = null
	// Je passe de (4, 5) à (7, 5) : 3 cases de gagnées, il en recule 3 loin de (7, 5) ; le mur en (19, 5) le fait passer par l'autre axe.
	assert.deepEqual(pick(keptCellOf({ cell: at(16, 5), mp: 6 }, at(4, 5), at(7, 5), cellAt)), [18, 6])
	assert.deepEqual(pick(keptCellOf({ cell: at(14, 5), mp: 6 }, at(4, 5), at(7, 5), cellAt)), [17, 5], "il retrouve sa distance (10)")
	assert.deepEqual(pick(keptCellOf({ cell: at(14, 5), mp: 2 }, at(4, 5), at(7, 5), cellAt)), [16, 5], "au plus ses PM")
	assert.deepEqual(pick(keptCellOf({ cell: at(14, 5), mp: 6 }, at(10, 5), at(8, 5), cellAt)), [14, 5], "je ne me suis pas approché : il reste")
	// Coin de la grille : plus aucune case qui l'éloigne, il s'arrête ; le long du bord, il s'éloigne encore par l'autre axe.
	assert.deepEqual(pick(keptCellOf({ cell: at(24, 10), mp: 3 }, at(18, 7), at(21, 7), cellAt)), [24, 10])
	assert.deepEqual(pick(keptCellOf({ cell: at(24, 10), mp: 3 }, at(18, 10), at(21, 10), cellAt)), [24, 7])
})
const pick = (cell) => [cell.x, cell.y]

test("keep distance: chance learned from my pressing turns, from the archive prior 0.381 counted as 3 turns (fiche 217)", () => {
	assert.equal(KEEP_DISTANCE_PRIOR, 0.381)
	assert.equal(KEEP_DISTANCE_WEIGHT, 3)
	assert.equal(keepDistanceRate(0, 0), 0.381)
	assert.ok(Math.abs(keepDistanceRate(1, 1) - (1 + 3 * 0.381) / 4) < 1e-12, "un tour pressé, il a reculé : 0,54")
	assert.ok(Math.abs(keepDistanceRate(4, 0) - 3 * 0.381 / 7) < 1e-12, "il ne recule jamais : 0,16")
	// Mémoire : mon tour le presse si je finis plus près de lui qu'au début de mon tour ET sur une case où il a une part de la carte.
	const memory = new EnemyMemory()
	const enemy = { id: 2, name: "enemy", level: 50, life: 100, maxLife: 100, tp: 10, mp: 3, strength: 0, agility: 0, wisdom: 0, resistance: 0, science: 0,
		magic: 0, weapon: null, weapons: [], chips: [], effects: [], launchedEffects: [], cell: { x: 10, y: 4 } }
	const me = (cell) => ({ id: 1, name: "me", life: 100, maxLife: 100, effects: [], absoluteShield: 0, relativeShield: 0, cell })
	const mapOn = (turn, cell, parts) => {
		memory.threatMap = new ThreatMap(1, turn, new Map([[cell.x * 4096 + cell.y, { cell, mpCost: 0, danger: 50, breakdown: parts }]]),
			{ candidateCells: 1, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 })
	}
	const turn = (n, from, to, parts, after) => {
		memory.update(enemy, me(from), n, 1)
		mapOn(n, to, parts)
		memory.endMyTurn(me(to), n, [enemy])
		enemy.cell = after
	}
	memory.identify(enemy, 1)
	const part = [{ enemyId: 2, name: "enemy", damage: 50 }]
	turn(1, { id: 1, x: 2, y: 4 }, { id: 2, x: 5, y: 4 }, part, { x: 13, y: 4 })
	turn(2, { id: 2, x: 5, y: 4 }, { id: 3, x: 8, y: 4 }, [], { x: 13, y: 4 })
	turn(3, { id: 3, x: 8, y: 4 }, { id: 4, x: 7, y: 4 }, part, { x: 15, y: 4 })
	turn(4, { id: 4, x: 7, y: 4 }, { id: 5, x: 10, y: 4 }, part, { x: 15, y: 4 })
	memory.update(enemy, me({ id: 5, x: 10, y: 4 }), 5, 1)
	// Tour 1 : pressé, il recule de 3 ; tour 2 : approche hors de sa portée ; tour 3 : à sa portée sans approche ; tour 4 : pressé, il reste.
	assert.deepEqual(memory.keepOf(2), { pressed: 2, kept: 1, rate: keepDistanceRate(2, 1) })
	assert.deepEqual(memory.keepOf(99), { pressed: 0, kept: 0, rate: 0.381 })
})

test("keep distance: a simulated step after a pressing turn counts (1 - p) x its score + p x my best score where the enemy kept its distance", () => {
	assert.equal(keptScore({ score: 100 }), 100)
	assert.equal(keptScore({ score: 100, keep: [{ enemyId: 2, p: 0.5, score: 0 }] }), 50)
	// Deux ennemis pressés : au premier ordre, leurs écarts s'ajoutent.
	assert.equal(keptScore({ score: 100, keep: [{ enemyId: 2, p: 0.5, score: 0 }, { enemyId: 3, p: 0.25, score: 40 }] }), 35)
})

test("keep distance: an exposed approach without a shot is no longer worth a shot it would lose if the enemy keeps its distance (fiche 217)", () => {
	const plan = (options) => {
		const w = world({ threats: exposedApproach })
		return planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, advanceOf: () => 0, ...options }).result.best
	}
	// Un seul monde (avant) : avance exposée de 3 cases sans tir, puis 80 au tour 2.
	const before = plan({})
	assert.equal(before.steps[0].finalCell.x, 7)
	assert.equal(before.steps[0].combo.items.length, 0)
	assert.equal(before.steps[1].outcome.damage, 80)
	assert.equal(before.steps[1].keep, undefined)
	// Il a gardé sa distance 4 fois sur 4 (chance 0,73) : il reculerait en (19, 5), hors de portée du tir du tour 2 ; Kassbi n'avance plus à découvert.
	const kept = plan({ keepOf: () => keepDistanceRate(4, 4) })
	assert.ok(kept.steps[0].finalCell.x < 6, `tour 1 à couvert : ${kept.steps[0].finalCell.x}`)
	// Il ne l'a jamais gardée (chance 0,16) : la même avance reste jouée, son tour 2 est noté dans les deux mondes.
	const approaching = plan({ keepOf: () => keepDistanceRate(4, 0) })
	assert.equal(approaching.steps[0].finalCell.x, 7)
	const [world2] = approaching.steps[1].keep
	assert.equal(world2.enemyId, 2)
	assert.ok(Math.abs(world2.p - keepDistanceRate(4, 0)) < 1e-12)
	assert.ok(world2.score < approaching.steps[1].score, "dans le monde où il recule, le tir du tour 2 est perdu")
	assert.ok(Math.abs(approaching.score - before.score - 0.6 * world2.p * (world2.score - approaching.steps[1].score)) < 1e-9,
		"seul le tour 2 change : 0,6 × p × (meilleur score du monde où il recule − score)")
	assert.equal(approaching.steps[1].plan.state.enemies[0].cell.x, 16, "le tour 3 part du monde où il reste (fiche 214)")
})

test("keep distance: an enemy that closes in every turn is still awaited, and a turn that does not press it is judged in one world", () => {
	const plan = (options) => {
		const w = world({ threats: exposedApproach })
		return planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, advanceOf: () => 3, ...options }).result.best
	}
	const before = plan({})
	const after = plan({ keepOf: () => keepDistanceRate(4, 0) })
	assert.deepEqual(after.steps.map((step) => step.key), before.steps.map((step) => step.key), "même enchaînement")
	assert.ok(after.steps[1].plan.state.enemies[0].cell.x < 16, "il avance vers moi au tour simulé")
	assert.ok(after.steps[0].finalCell.x < 6, "j'attends à couvert")
	assert.equal(after.steps[1].keep, undefined, "tour 1 à couvert : aucun ennemi pressé, un seul monde")
})
