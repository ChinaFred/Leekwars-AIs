import assert from "node:assert/strict"
import test from "node:test"

// Fiche 317 : la sortie qu'un bulbe ferme à son chef (`Team/ChiefExit.ts`). Hausse de la perte attendue du chef (cul-de-sac, deux cartes), prix
// au poids `allyHeal` de l'objectif (`BookEntities.collateralOf`), gardes : terrain ouvert (décision et score inchangés), budget (COUPURE).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
globalThis.Chest ??= class Chest {}
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { collateralOf } = await import("../dist/Classes/Plannification/BookEntities.js")
const { BULB_WEIGHTS, objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { buildThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { CHIEF_EXIT_OPENING, chiefExitOf, openChiefExit, withChiefExit } = await import("../dist/Team/ChiefExit.js")
const { initLeekLogging, getLogConfig, LogConfig, LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
const { captureLines } = await import("./helpers/turn-world.mjs")

const quiet = new LogConfig(); quiet.setAll(false); initLeekLogging(quiet)

/** Grille 25 x 11, ligne de vue partout, obstacles `walls` ([x, y]) ; `Fight.turn` 1. */
function grid(walls = []) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	for (const [x, y] of walls) Object.assign(cells.get(`${x},${y}`), { empty: false, obstacle: true })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	globalThis.Fight = { turn: 1, getAllies: () => [], getAliveEnemies: () => [], getEnemies: () => [] }
	return (x, y) => cells.get(`${x},${y}`)
}

/** Entité posée sur sa case. */
function place(entity, cell) {
	entity.cell = cell
	cell.entity = entity
	return entity
}

/** Carte (forme de `ThreatMap`) de l'entité `entityId` au tour 1 : une part de l'ennemi #9 sur chaque case de `dangers` ([case, danger]). */
function mapOf(entityId, dangers) {
	const entries = dangers.map(([cell, danger]) => ({ cell, breakdown: danger > 0 ? [{ enemyId: 9, damage: danger }] : [] }))
	return { entityId, turn: 1, size: entries.length, entries: () => entries }
}

/** Cases à au plus `radius` (Manhattan) de `cell`, hors obstacles. */
function around(at, cell, radius) {
	const out = []
	for (let x = cell.x - radius; x <= cell.x + radius; x++) for (let y = cell.y - radius; y <= cell.y + radius; y++) {
		const next = at(x, y)
		if (next !== undefined && !next.obstacle && Math.abs(x - cell.x) + Math.abs(y - cell.y) <= radius) out.push(next)
	}
	return out
}

const HALF = () => 0.5

/** Cul-de-sac : le chef (#0, 200 PV, 3 PM) en (5,5), obstacles en (4,5), (5,4), (5,6) ; seule sortie (6,5). Moi (#2, bulbe) en (9,5). */
function deadEnd() {
	const at = grid([[4, 5], [5, 4], [5, 6]])
	const chief = place({ id: 0, life: 200, mp: 3, absoluteShield: 0, relativeShield: 0 }, at(5, 5))
	const me = place({ id: 2, life: 100, mp: 3 }, at(9, 5))
	return { at, chief, me }
}

test("chief exit (fiche 317): the only exit of a dead end costs the loss of his cell, any other cell of his zone costs nothing", () => {
	const { at, chief, me } = deadEnd()
	// Sa carte : danger 100 sur sa case, 0 ailleurs ; fraction apprise 0,5 : 50 PV attendus s'il reste, 0 s'il sort.
	const map = mapOf(chief.id, around(at, chief.cell, 4).map((cell) => [cell, cell === chief.cell ? 100 : 0]))
	const exit = chiefExitOf(me, chief, [map], HALF)
	assert.deepEqual([exit.best.cell, exit.best.loss], [at(6, 5), 0], "his best exit: (6,5), no loss")
	assert.equal(exit.closed(at(6, 5)), 50, "my final cell on (6,5): he stays on his cell, 0.5 x 100")
	assert.equal(exit.closed(at(7, 5)), 0, "on (7,5): (6,5) stays free")
	assert.equal(exit.closed(chief.cell), 0, "his own cell closes nothing")
	assert.equal(exit.closed(at(20, 5)), 0, "a cell out of his zone closes nothing")
	assert.equal(exit.line(at(7, 5)), null)
	assert.equal(exit.line(at(6, 5)), `[Bulb] exit: final cell ${at(6, 5).id} closes the best exit of chief #0: ${at(6, 5).id} loss 0.0 -> ` +
		`${chief.cell.id} loss 50.0 (+50.0 HP); zone ${computeReachableCells(chief, 3, 1, { ignoreEntityId: me.id }).size} cells, 2 final cells read, 0 ops`)
	// Sa perte, au plus ses PV : danger 1 000, fraction 0,5, 200 PV.
	const deadly = mapOf(chief.id, around(at, chief.cell, 4).map((cell) => [cell, cell === chief.cell ? 1000 : 0]))
	assert.equal(chiefExitOf(me, chief, [deadly], HALF).closed(at(6, 5)), 200)
})

test("chief exit (fiche 317): a chief map with his cell only (already shut in) reads the rest of his zone on my map", () => {
	// 55324909 T9 : `[Threat] 1/1 cells`. Sa carte seule : toute sa zone lit sa case (100), rien n'est fermé. Avec la mienne (0 hors de sa
	// case), (6,5) ferme 50 PV ; sa case garde la lecture de sa carte (la première carte gagne).
	const { at, chief, me } = deadEnd()
	const his = mapOf(chief.id, [[chief.cell, 100]])
	const mine = mapOf(me.id, around(at, chief.cell, 4).map((cell) => [cell, 0]))
	assert.equal(chiefExitOf(me, chief, [his], HALF).closed(at(6, 5)), 0)
	assert.equal(chiefExitOf(me, chief, [his, mine], HALF).closed(at(6, 5)), 50)
	assert.equal(openChiefExit(me, chief, his, mine, HALF).closed(at(6, 5)), 50)
	assert.equal(openChiefExit(me, chief, null, mine, HALF).closed(at(6, 5)), 0, "my map alone: 0 on his cell too")
	assert.equal(openChiefExit(me, chief, mapOf(me.id, [[chief.cell, 100]]), null, HALF), null, "a map of another entity is not his")
	assert.equal(openChiefExit(me, { ...chief, life: 0 }, his, mine, HALF), null, "dead chief")
})

test("chief exit (fiche 317): a closed exit is priced in the bulb objective as the HP of a protected ally (allyHeal)", () => {
	const { at, chief, me } = deadEnd()
	const exit = chiefExitOf(me, chief, [mapOf(chief.id, around(at, chief.cell, 4).map((cell) => [cell, cell === chief.cell ? 100 : 0]))], HALF)
	const objective = objectiveOf(BULB_WEIGHTS)
	const threat = { collateralAt: () => 0 }
	const without = collateralOf(threat, () => [], objective)
	const priced = withChiefExit(exit, () => collateralOf(threat, () => [], objective))
	assert.equal(without(at(6, 5)), 0)
	assert.equal(priced(at(6, 5)), BULB_WEIGHTS.allyHeal * 50)
	assert.equal(priced(at(6, 5)), objective.score({ damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0, allyHeal: 50 }))
	assert.equal(priced(at(7, 5)), 0)
	assert.equal(withChiefExit(exit, () => 1), 1)
	assert.equal(collateralOf(threat, () => [], objective)(at(6, 5)), 0, "outside withChiefExit: no exit")
})

// Monde du livre de `retreat-exit.test.mjs` (fiche 158) : moi (#1, 10 PT, 5 PM, pistolet de 20) en (8,5), ennemi (#3, 2 PM, arme de 100 à 1-6)
// en (16,5) ; mon chef (#0) en (4,5), terrain ouvert.
const feature = (type, min, max) => ({ type, minValue: min, maxValue: max, turns: 0, targets: 31, modifiers: 0 })
const gun = () => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
const blaster = () => ({ id: 60, name: "blaster", cost: 10, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 100, 100)] })

function openWorld() {
	const at = grid()
	const weapon = gun()
	const me = place({ id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp: 5, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0,
		resistance: 0, absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips: [], effects: [], launchedEffects: [],
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }, at(8, 5))
	const enemy = place({ id: 3, name: "enemy", life: 1000, maxLife: 1000, mp: 2, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [] }, at(16, 5))
	const chief = place({ id: 0, name: "chief", life: 200, mp: 3, absoluteShield: 0, relativeShield: 0 }, at(4, 5))
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, 5, 1)
	const threat = buildThreatMap(me, reachable, [{ id: enemy.id, name: enemy.name, strength: 0, tp: 10, weapon: blaster(), otherWeapons: [], chips: [],
		boosts: [], reachable: computeReachableCells(enemy, 2, 1, { ignoreEntityId: me.id }) }], 1)
	// Carte du chef : la même règle qu'au cul-de-sac (100 sur sa case, 0 ailleurs), mais sa zone est ouverte.
	const map = mapOf(chief.id, around(at, chief.cell, 4).map((cell) => [cell, cell === chief.cell ? 100 : 0]))
	return { at, me, chief, map, context: { reachable, threat }, profile: new LeekProfile() }
}

test("chief exit (fiche 317), guard: in open ground no final cell closes anything, decision and score do not move", () => {
	const plain = openWorld()
	const before = planBeam(plain.me, plain.context, plain.profile, { depth: 2, deepen: true, collateral: true }).result
	const open = openWorld()
	const exit = openChiefExit(open.me, open.chief, open.map, null, HALF)
	assert.ok(exit !== null)
	for (const entry of open.context.reachable.entries()) assert.equal(exit.closed(entry.cell), 0, `${entry.x},${entry.y}`)
	const after = withChiefExit(exit, () => planBeam(open.me, open.context, open.profile, { depth: 2, deepen: true, collateral: true })).result
	const path = (result) => result.best.steps.map((step) => `${step.finalCell.x},${step.finalCell.y}`)
	assert.deepEqual(path(after), path(before))
	assert.deepEqual(path(after), ["7,5", "5,5"])
	assert.equal(after.best.score.toFixed(3), before.best.score.toFixed(3))
	assert.equal(exit.line(after.best.steps[0].finalCell), null, "no exit line")
})

test("chief exit (fiche 317), budget guard: below the opening cost the bulb pays no exit this turn, COUPURE in clear", () => {
	const previous = getLogConfig()
	const errors = new LogConfig(); errors.setAll(false).setEnabled(LOG_CONTEXT.ERROR, true)
	const oldDebug = globalThis.Debug
	const { at, chief, me } = deadEnd()
	const map = mapOf(chief.id, around(at, chief.cell, 4).map((cell) => [cell, cell === chief.cell ? 100 : 0]))
	try {
		initLeekLogging(errors)
		// Livre : 0,95 du maximum depuis maintenant, sous 0,90 du maximum (`bookSearchCap`, 1 M) : reste 900 000 - compteur.
		const MAX = 1000000
		let result
		globalThis.System = { operations: 900000 - CHIEF_EXIT_OPENING + 1, maxOperations: MAX }
		const lines = captureLines(() => { result = openChiefExit(me, chief, map, null, HALF) })
		assert.equal(result, null)
		const cuts = lines.filter((line) => line.startsWith("COUPURE"))
		assert.equal(cuts.length, 1, lines.join("\n"))
		assert.ok(cuts[0].startsWith("COUPURE [sortie du chef] : plus assez d'opérations pour lire la sortie que le bulbe fermerait à son chef — "), cuts[0])
		assert.ok(cuts[0].endsWith(` ; reste ${CHIEF_EXIT_OPENING - 1} < ouverture ${CHIEF_EXIT_OPENING} ; le bulbe ne paie aucune sortie ce tour`), cuts[0])
		globalThis.System = { operations: 900000 - CHIEF_EXIT_OPENING, maxOperations: MAX }
		const read = captureLines(() => { result = openChiefExit(me, chief, map, null, HALF) })
		assert.equal(result.closed(at(6, 5)), 50, "the rest covers the opening: read")
		assert.deepEqual(read.filter((line) => line.startsWith("COUPURE")), [])
	} finally {
		delete globalThis.System
		globalThis.Debug = oldDebug
		initLeekLogging(previous)
	}
})
