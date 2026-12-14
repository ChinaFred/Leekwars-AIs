import assert from "node:assert/strict"
import test from "node:test"

// Enfermé par les miens (14 décembre 2026). Colosse 55865992 : GrosPoivreau saute dans un coin que des alliés referment, puis garde 15 PT et
// 6 PM deux tours à 28 cases du colosse, danger 0, `progress` fonceur. Cause : aucune route vers la zone de tir sur la grille où les alliés
// bouchent, donc progrès 0 pour toute case. Marche de repli : les entités mobiles de mon camp ne bouchent plus.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { stayStill } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const quiet = new LogConfig(); quiet.setAll(false); initLeekLogging(quiet)

const pebble = () => ({ id: 19, name: "pebble", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 5, needsLos: true, launchType: 7,
	maxUses: -1, area: 1, features: [{ type: 1, minValue: 2, maxValue: 34, turns: 0, targets: 31, modifiers: 0 }] })
const body = (id, name) => ({ id, name, life: 800, maxLife: 800, tp: 10, maxTP: 10, mp: 3, maxMP: 3, strength: 100, agility: 0, wisdom: 0, science: 0,
	magic: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, weapon: null, weapons: [], chips: [], effects: [], launchedEffects: [] })

/**
 * Grille ouverte 25 x 11. Moi en (0,0), 3 PM, un caillou (portée 5). `walls` : cases de mes alliés ; (2,0), (1,1) et (0,2) ferment la poche
 * (0,0), (1,0), (0,1). L'ennemi en (20,0), hors de portée de tout : aucun danger, aucun tir.
 */
function turn(walls) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const place = (entity, key) => { entity.cell = cells.get(key); entity.cell.entity = entity; return entity }
	const allies = walls.map((key, i) => place(body(30 + i, `ally${i}`), key))
	const me = place({ ...body(9, "GrosPoivreau"), chips: [pebble()] }, "0,0")
	const enemy = place({ ...body(2, "colossus"), life: 3000, maxLife: 3000, weapon: { maxRange: 6 } }, "20,0")
	globalThis.Fight = { turn: 3, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me, ...allies] }
	const reachable = computeReachableCells(me, me.mp, 3)
	const threat = new ThreatMap(me.id, 3, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: 0, breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 },
	undefined, undefined, () => () => null)
	const profile = new LeekProfile({ attack: 1.3, kill: 1, defense: 0, shield: 0, selfHeal: 0.5, allyHeal: 0, allyBoost: 0, progress: 3, survival: 0.5 })
	return planBeam(me, { reachable, threat }, profile, { depth: 1, allies: [], mover: stayStill }).result.best.steps[0]
}

test("walled in by my own side: the walk goes through mobile allies, the leek steps toward the exit instead of standing still", () => {
	const step = turn(["2,0", "1,1", "0,2"])
	assert.equal(step.finalCell.x, 1, `one step toward the enemy inside the pocket (${step.key})`)
	assert.equal(step.finalCell.y, 0)
	assert.ok(step.outcome.progress > 0, `progress ${step.outcome.progress}`)
})

test("not walled in: the walk is unchanged, allies still block the route", () => {
	// Poche ouverte en (0,2) : la route réelle contourne les alliés par le bas, (0,1), (0,2) puis (1,2) ; le progrès suit cette route.
	const step = turn(["2,0", "1,1"])
	assert.ok(step.outcome.progress > 0)
	assert.deepEqual([step.finalCell.x, step.finalCell.y], [1, 2], `the real route goes down the open side (${step.key})`)
})
