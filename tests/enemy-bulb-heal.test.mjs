import assert from "node:assert/strict"
import test from "node:test"

// Fiche 142 : le soin des bulbes ennemis sur leur poireau entre dans le soin attendu, comme ses propres soins (fiches 113, 116). Archive (882
// combats, mesuré) : 777 bandages de bulbes ennemis sur leur poireau dans 81 combats (19 658 PV, médiane 121 par combat), 26 sur eux-mêmes ;
// quand le poireau est blessé, le bulbe le soigne (749 fois) plutôt que lui-même (25).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
globalThis.Fight = { turn: 1 }
const { EnemyMemory } = await import("../dist/Classes/Context/EnemyMemory.js")
const { steadyHeal } = await import("./helpers/enemy-heal.mjs")
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} (expected ${expected})`)

/** Bandage du jeu : 23 à 28, cibles 31, recharge 1. */
const bandage = () => ({ id: 3, name: "bandage", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: true, launchType: 7,
	maxUses: -1, area: 1, features: [{ type: 2, minValue: 23, maxValue: 28, turns: 0, targets: 31, modifiers: 0 }] })

test("expected heal of an enemy bulb on its summoner: its heal chips on an allied leek, its wisdom and criticals (EnemyMemory)", () => {
	const memory = new EnemyMemory()
	const leek = { id: 2, name: "leek", level: 100, life: 300, maxLife: 500, tp: 10, mp: 3, strength: 0, agility: 0, wisdom: 0, resistance: 0,
		science: 0, magic: 0, weapons: [], chips: [], effects: [], launchedEffects: [], cell: { id: 1, x: 1, y: 0 } }
	// Bulbe chétif ennemi (niveau 49 : sagesse et agilité 16), invoqué par le poireau #2.
	const bulb = { ...leek, id: 3, name: "puny_bulb", life: 90, maxLife: 90, wisdom: 16, agility: 16, chips: [bandage()], summoned: true, summoner: leek }
	memory.identify(leek, 1)
	memory.identify(bulb, 1)
	near(memory.expectedOwnerHeal(3), 25.5 * 1.16 * 1.0048, "bandage on its leek")
	assert.deepEqual(memory.ownerHealOf(3), { owner: 2, heal: memory.expectedOwnerHeal(3) })
	assert.equal(memory.expectedOwnerHeal(2), 0, "a leek is nobody's bulb")
	assert.equal(memory.ownerHealOf(2), null)
	assert.equal(memory.healOf(leek), null, "the leek's own heal is unchanged (no heal chip)")
})

/** Grille ouverte 25 x 11 ; moi en (6,5) sans portée sur eux ; le poireau ennemi #2 (300/500) en (22,5) et son bulbe #3 (`bulbLife`/90) en (22,7). */
function world({ bulbLife = 90, leekLife = 300, asBulb = false } = {}) {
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
	const base = { mp: 0, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [], absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [] }
	const leek = { ...base, id: 2, name: "leek", life: leekLife, maxLife: 500, cell: cells.get("22,5") }
	const fields = { ...base, id: 3, name: "bulb", life: bulbLife, maxLife: 90, cell: cells.get("22,7"), summoned: true, summoner: leek }
	const bulb = asBulb ? Object.assign(Object.create(globalThis.Bulb.prototype), fields) : fields
	for (const enemy of [leek, bulb]) enemy.cell.entity = enemy
	const foes = [leek, bulb]
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => leek, getEnemies: () => foes, getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) => [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: 0, breakdown: [] }])),
		{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 2, pairsEvaluated: 0, lineOfSightCalls: 0 })
	// Bulbe factice (`summoned`, pas un `Bulb`) : une cible, comme un bulbe qui m'a touché ; `asBulb` : jamais touché, hors des cibles.
	return { me, profile: new LeekProfile(), context: asBulb ? { reachable, threat } : { reachable, threat, hitMe: () => true } }
}
/** PV des deux ennemis à l'état du tour simulé suivant du meilleur enchaînement (après la phase adverse). */
const livesAfter = (w, options) => {
	const best = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, healOf: (enemy) => enemy.id === 3 ? steadyHeal(20) : null, ...options }).result.best
	return best.steps[1].plan.state.enemies.map((enemy) => [enemy.enemy.id, enemy.life])
}

const ownerHealOf = (id) => id === 3 ? { owner: 2, heal: 30 } : null

test("beam: the enemy leek regains its bulb's heal at each simulated enemy phase; the bulb heals it instead of itself (nextState)", () => {
	// Sans le soin du bulbe sur son poireau (avant la fiche) : le poireau reste à 300, le bulbe blessé se soigne (+20).
	assert.deepEqual(livesAfter(world({ bulbLife: 50 }), {}), [[2, 300], [3, 70]])
	// Avec : 300 + 30 ; le bulbe soigne son poireau blessé, pas lui-même.
	assert.deepEqual(livesAfter(world({ bulbLife: 50 }), { ownerHealOf }), [[2, 330], [3, 50]])
})

test("beam: a bulb out of the state (never hit me, not a target) still heals its leek at every phase", () => {
	// Bulbe du jeu (`instanceof Bulb`) qui ne m'a jamais touché : pas une cible (`Targets.targetEnemies`), absent de l'état, jamais tué ; il soigne.
	globalThis.Bulb = class Bulb {}
	try {
		assert.deepEqual(livesAfter(world({ bulbLife: 50, asBulb: true }), {}), [[2, 300]], "before: only the leek, no heal")
		assert.deepEqual(livesAfter(world({ bulbLife: 50, asBulb: true }), { ownerHealOf }), [[2, 330]])
	} finally { delete globalThis.Bulb }
})

test("beam, guards: a leek at full life keeps its bulb's heal for the bulb; without bulb heal, nothing changes", () => {
	assert.deepEqual(livesAfter(world({ bulbLife: 50, leekLife: 500 }), { ownerHealOf }), [[2, 500], [3, 70]], "nothing to heal on the leek")
	assert.deepEqual(livesAfter(world({ bulbLife: 50 }), { ownerHealOf: () => null }), livesAfter(world({ bulbLife: 50 }), {}), "a bulb without heal")
})
