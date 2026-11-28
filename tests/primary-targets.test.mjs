import assert from "node:assert/strict"
import test from "node:test"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { OBJECTIVES } = await import("../dist/Classes/Plannification/BookObjective.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { executeReservePlan } = await import("../dist/Classes/Plannification/ReservePlan.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { NON_PRIMARY_TARGET_WEIGHT, primaryTargets, resetPrimaryTargets } = await import("../dist/Classes/Context/PrimaryTargets.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, min, max) => ({ type, minValue: min, maxValue: max, turns: 0, targets: 31, modifiers: 0 })
const gun = () => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })

/** Grille ouverte 25 x 11 ; ennemis `[x, y, life]` (id 2, 3, ...) ; le tour fixe `Fight.turn`. */
function world({ me: at = [6, 5], mp = 3, enemies, turn }) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = gun()
	const events = []
	const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
	const me = { id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips: [], effects: [], launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return dist(this.cell, other.cell) },
		canUseWeapon: (target) => target.life > 0 && dist(me.cell, target.cell) <= weapon.maxRange,
		canUseChip: () => false, chipCells: () => [],
		useWeapon(target) { events.push(["shoot", target.id]); me.tp -= weapon.cost; target.life -= 20; return 1 },
		moveToward(cell, limit) { events.push(["move", cell.x, cell.y]); me.cell.entity = null; me.mp -= dist(me.cell, cell); me.cell = cell; cell.entity = me; return 1 } }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: Math.max(hp, 1), mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me],
		weaponCells: (target, w) => [...cells.values()].filter((c) => !c.obstacle && dist(c, target.cell) >= w.minRange && dist(c, target.cell) <= w.maxRange) }
	const reachable = computeReachableCells(me, me.mp, turn)
	const threat = new ThreatMap(me.id, turn, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: 0, breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.filter((e) => e.life > 0).length, pairsEvaluated: 0, lineOfSight: 0, lineOfSightCalls: 0 })
	return { me, foes, events, profile: new LeekProfile(50), context: { reachable, threat } }
}

/** Tour 1 : un poireau (id 2, 1000 PV) seul ; le moteur lit les cibles principales (planification du tour 1). */
function turnOne() {
	resetPrimaryTargets()
	const w = world({ enemies: [[10, 5, 1000]], turn: 1 })
	planBeam(w.me, w.context, w.profile, { deepen: false, depth: 1 })
	assert.deepEqual([...primaryTargets()], [2])
}
const firstTarget = (run) => run.result.best.steps[0].target?.enemy.id

test("book: a killable summon (35 HP) no longer beats the primary leek at comparable raw damage", () => {
	turnOne()
	// Tour 2 : un bulbe de 35 PV (les 40 dégâts du tour le tuent) apparaît, le poireau reste à 1000 PV. Dégâts bruts : 35 contre 40.
	const w = world({ enemies: [[10, 5, 1000], [9, 5, 35]], turn: 2 })
	const run = planBeam(w.me, w.context, w.profile, { deepen: false, depth: 1 })
	assert.equal(firstTarget(run), 2, "le poireau est visé, pas le bulbe")
	// Contrôle : sans mémoire des principales (tour 1 non vu), l'ancien comportement : le bulbe (35 + bonus de kill = 52,5 contre 40) l'emporte.
	resetPrimaryTargets()
	const old = planBeam(w.me, w.context, w.profile, { deepen: false, depth: 1 })
	assert.equal(firstTarget(old), 3, "sans cibles principales : poids plein, le bulbe tuable est choisi")
})

test("book: primary out of reach, the summon stays a useful target", () => {
	turnOne()
	// Poireau à 16 cases (portée 6 + 3 PM : hors d'atteinte) ; le bulbe reste tirable avec un poids réduit.
	const w = world({ enemies: [[22, 5, 1000], [9, 5, 35]], turn: 2 })
	const run = planBeam(w.me, w.context, w.profile, { deepen: false, depth: 1 })
	assert.equal(firstTarget(run), 3)
	assert.ok(run.result.best.steps[0].outcome.damage > 0)
	assert.equal(run.result.best.steps[0].outcome.kills, false, "aucun bonus de kill sur une non-principale")
	assert.equal(run.result.best.steps[0].outcome.targetWeight, NON_PRIMARY_TARGET_WEIGHT)
})

test("book: no primary alive, every entity is a target again at full weight (kill bonus included)", () => {
	turnOne()
	const w = world({ enemies: [[10, 5, 0], [9, 5, 35]], turn: 3 })
	const run = planBeam(w.me, w.context, w.profile, { deepen: false, depth: 1 })
	const step = run.result.best.steps[0]
	assert.equal(step.target.enemy.id, 3)
	assert.equal(step.outcome.targetWeight ?? 1, 1)
	assert.equal(step.outcome.kills, true)
})

test("objective: the weight scales damage only, a kill adds no bonus when kills is false", () => {
	const base = { damage: 40, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }
	const full = OBJECTIVES.damage.score(base)
	assert.equal(OBJECTIVES.damage.score({ ...base, targetWeight: 0.5 }), full / 2)
	assert.equal(OBJECTIVES.damage.score({ ...base, kills: true }), full + 20)
})

test("memory: not fixed after turn 1, reset when the turn goes back or the entity changes", () => {
	resetPrimaryTargets()
	world({ enemies: [[10, 5, 1000], [9, 5, 35]], turn: 4 })
	assert.equal(primaryTargets(), null, "tour 1 jamais vu : aucune principale, poids plein partout")
	turnOne()
	world({ enemies: [[10, 5, 1000], [9, 5, 35]], turn: 5 })
	assert.deepEqual([...primaryTargets()], [2], "gardée aux tours suivants, bulbe exclu")
	world({ enemies: [[10, 5, 1000]], turn: 1 })
	assert.equal(primaryTargets() === null, false)
	world({ enemies: [[10, 5, 1000], [9, 5, 35]], turn: 3 })
	// Nouveau combat : le tour recule (3 -> 1) puis les ids sont relus.
	world({ enemies: [[10, 5, 1000]], turn: 1 })
	assert.deepEqual([...primaryTargets()], [2])
})

test("plan B: the fallback shoots the primary (one cell of approach) rather than the summon in range", () => {
	turnOne()
	// Moi (6,5) 2 PM, 10 PT : le bulbe (9,5) est à 3 cases (tir sans déplacement), le poireau (13,5) à 7 (portée 6 : approche de 1 PM).
	const w = world({ mp: 2, enemies: [[13, 5, 1000], [9, 5, 35]], turn: 2 })
	assert.equal(executeReservePlan(w.me, w.profile, w.context), true)
	const shots = w.events.filter((e) => e[0] === "shoot")
	assert.ok(shots.length > 0)
	assert.ok(shots.every((e) => e[1] === 2), JSON.stringify(w.events))
	// Contrôle : sans principales, l'ancien choix (tir sans approche sur le bulbe).
	resetPrimaryTargets()
	const old = world({ mp: 2, enemies: [[13, 5, 1000], [9, 5, 35]], turn: 2 })
	executeReservePlan(old.me, old.profile, old.context)
	assert.ok(old.events.filter((e) => e[0] === "shoot").every((e) => e[1] === 3), JSON.stringify(old.events))
})

test("plan B: primary out of reach, the summon is still shot", () => {
	turnOne()
	const w = world({ mp: 1, enemies: [[22, 5, 1000], [9, 5, 35]], turn: 2 })
	executeReservePlan(w.me, w.profile, w.context)
	assert.ok(w.events.some((e) => e[0] === "shoot" && e[1] === 3), JSON.stringify(w.events))
})
