import assert from "node:assert/strict"
import test from "node:test"

// Fiche 328 : le bulbe paie le tir qu'il bouche à son chef. Aux tours simulés du chef, ses bulbes qui peuvent bouger ne sont plus des murs
// (`BookRoute.movableBulbsOf`) ; le chef publie la route du tour 2 de son enchaînement retenu et les dégâts qu'il perd par case occupée
// (`BookRoute.nextTurnRoute`, `TeamOrders.publishRoute`) ; la case finale d'un bulbe sur cette route paie ces dégâts au poids `allyBoost` de son
// objectif (`ChiefExit.blocked`, `BookEntities.collateralOf`), les cases prises par les bulbes qui ont déjà joué comprises (`takeRouteCell`).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
globalThis.Chest ??= class Chest {}
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { collateralOf } = await import("../dist/Classes/Plannification/BookEntities.js")
const { BULB_WEIGHTS, objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { alliesBlock, movableBulbsOf, nextTurnRoute, routeLine } = await import("../dist/Classes/Plannification/BookRoute.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { buildThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { openChiefExit, withChiefExit } = await import("../dist/Team/ChiefExit.js")
const { publishRoute, resetTeamOrders, routeFor, takeRouteCell } = await import("../dist/Team/TeamOrders.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const quiet = new LogConfig(); quiet.setAll(false); initLeekLogging(quiet)

/** Grille 25 x 11, ligne de vue partout, obstacles `walls` ([x, y]) ; `Fight.turn` 1. */
function grid(walls = []) {
	delete globalThis.System
	resetBookCache()
	resetTeamOrders()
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

/** Couloir y = 5 : obstacles sur toute la ligne y = 4 et y = 6, sauf `gaps` ([x, y]). */
const corridor = (gaps = []) => {
	const walls = []
	for (let x = 0; x < 25; x++) for (const y of [4, 6]) if (!gaps.some(([gx, gy]) => gx === x && gy === y)) walls.push([x, y])
	return walls
}

// --- Bulbes mobiles : plus des murs aux tours simulés du chef. ---

test("route (fiche 328): my bulb with MP and a free neighbor can move before my next turn; 0 MP or surrounded, it stays a wall", () => {
	const at = grid(corridor())
	const me = place({ id: 0, life: 300 }, at(5, 5))
	const bulb = place({ id: 2, life: 100, mp: 3, summoned: true, summoner: me }, at(6, 5))
	const other = place({ id: 4, life: 100, mp: 3, summoned: true, summoner: { id: 7 } }, at(10, 5))
	globalThis.Fight.getAllies = () => [me, bulb, other]
	assert.deepEqual(movableBulbsOf(me), [2], "(7,5) is free: it moves; the bulb of another summoner stays a wall")
	bulb.mp = 0
	assert.deepEqual(movableBulbsOf(me), [], "0 MP: a wall")
	bulb.mp = 3
	place({ id: 5, life: 100 }, at(7, 5))
	assert.deepEqual(movableBulbsOf(me), [], "surrounded (me, two obstacles, an entity): a wall")
})

// Couloir : moi (#0, chef, 3 PM, 10 PT, pistolet de 20 à 1-6) en (2,5), mon bulbe (#2) en (6,5), ennemi (#3, immobile, arme de 1 à portée 1)
// en (13,5). Tour 1 (réel) : le bulbe est un mur, je finis au mieux en (5,5), à 8 de l'ennemi. Tour 2 (simulé) : il a joué avant, je passe.
const feature = (type, min, max) => ({ type, minValue: min, maxValue: max, turns: 0, targets: 31, modifiers: 0 })
const gun = () => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
const stick = () => ({ id: 60, name: "stick", cost: 10, minRange: 1, maxRange: 1, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 1, 1)] })

function corridorWorld(bulbMp) {
	const at = grid(corridor())
	const weapon = gun()
	const me = place({ id: 0, name: "me", level: 25, life: 300, maxLife: 300, mp: 3, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0,
		resistance: 0, absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips: [], effects: [], launchedEffects: [],
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }, at(2, 5))
	const bulb = place({ id: 2, name: "bulb", life: 100, maxLife: 100, mp: bulbMp, summoned: true, summoner: me, absoluteShield: 0, relativeShield: 0,
		effects: [], launchedEffects: [] }, at(6, 5))
	const enemy = place({ id: 3, name: "enemy", life: 1000, maxLife: 1000, mp: 0, tp: 10, weapon: { maxRange: 1 }, weapons: [], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [] }, at(13, 5))
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me, bulb] }
	const reachable = computeReachableCells(me, 3, 1)
	const threat = buildThreatMap(me, reachable, [{ id: enemy.id, name: enemy.name, strength: 0, tp: 10, weapon: stick(), otherWeapons: [], chips: [],
		boosts: [], reachable: computeReachableCells(enemy, 0, 1, { ignoreEntityId: me.id }) }], 1)
	return { at, me, bulb, context: { reachable, threat }, profile: new LeekProfile() }
}

test("route (fiche 328): at my simulated turn 2, my movable bulb no longer blocks the corridor; with 0 MP it still does", () => {
	const moving = corridorWorld(3)
	const run = planBeam(moving.me, moving.context, moving.profile, { depth: 2, deepen: true })
	const [first, second] = run.result.best.steps
	assert.ok(first.finalCell.x <= 5, `turn 1 (real): the bulb is a wall, ${first.finalCell.x}`)
	assert.ok(second.finalCell.x >= 7, `turn 2 (simulated): through (6,5), ${second.finalCell.x}`)
	assert.ok(second.outcome.damage > 0, "turn 2 shoots")
	const stuck = corridorWorld(0)
	const blocked = planBeam(stuck.me, stuck.context, stuck.profile, { depth: 2, deepen: true }).result.best.steps
	assert.ok(blocked.every((step) => step.finalCell.x <= 5), blocked.map((step) => step.finalCell.x).join(","))
	assert.ok(blocked.every((step) => !(step.outcome.damage > 0)), "0 MP: the corridor stays shut, no shot")
})

test("route (fiche 328): the route of turn 2 is published with the plan; each corridor cell closes it, the shot cell included", () => {
	const { at, me, context, profile } = corridorWorld(3)
	const run = planBeam(me, context, profile, { depth: 2, deepen: true })
	const route = run.routeOf(run.result.best)
	assert.ok(route !== null)
	const second = run.result.best.steps[1]
	assert.equal(route.damage, second.outcome.damage)
	const start = run.result.best.steps[0].finalCell
	const ids = []
	for (let x = start.x + 1; x <= second.shotCell.x; x++) ids.push(at(x, 5).id)
	assert.deepEqual(route.cells, ids, "the corridor from my turn-1 cell to my shot cell")
	// Dégâts perdus : le meilleur tour 2 du faisceau au même premier tour qui reste possible ; une case plus proche tire encore.
	for (const id of ids) assert.ok(route.losses.get(id) > 0, `${id} closes it`)
	assert.equal(routeLine(route, 0).split(";")[0], `[Book] route: turn 2 via ${ids.join(">")} dmg ${route.damage.toFixed(1)}`)
})

// --- Route publiée : dégâts perdus par case, cases prises, détour. ---

/** Zone (forme `Zone` du faisceau) de `from` à `mp` PM dans la grille `at`, sans les cases `walls`. */
function zoneOf(at, from, mp, walls = []) {
	const cells = [{ cell: from, cost: 0 }]
	const byKey = new Map([[from.x * 4096 + from.y, 0]])
	for (let head = 0; head < cells.length; head++) {
		const { cell, cost } = cells[head]
		if (cost >= mp) continue
		for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
			const next = at(cell.x + dx, cell.y + dy)
			if (next === undefined || next.obstacle || walls.includes(next) || byKey.has(next.x * 4096 + next.y)) continue
			byKey.set(next.x * 4096 + next.y, cells.length)
			cells.push({ cell: next, cost: cost + 1 })
		}
	}
	return { cells, byKey }
}

/** Enchaînement du faisceau : premier tour `first` (clé), tour 2 depuis `start` à `mp` PM qui tire `damage` de `shot`. */
const node = (first, start, mp, shot, damage, key = `${shot.id}`) => ({
	steps: [{ key: first }, { key, shotCell: shot, outcome: { damage }, plan: { state: { cell: start, mp }, k: 1, variant: { mpGain: 0 } } }]
})

test("route (fiche 328): a cell I walk around in my MP costs nothing; the shot cell costs what the best other turn 2 does not deal", () => {
	const at = grid()
	const start = at(5, 5)
	const zones = { zone: (state, k, mp) => zoneOf(at, state.cell, mp) }
	// Tir de (8,5), 3 cases : à 3 PM, aucun détour ; à 5 PM, (6,5) et (7,5) se contournent (3 + 2 PM).
	const tight = nextTurnRoute(zones, node("a", start, 3, at(8, 5), 100), [])
	assert.deepEqual(tight.cells, [at(6, 5).id, at(7, 5).id, at(8, 5).id])
	assert.deepEqual([...tight.losses], [[at(6, 5).id, 100], [at(7, 5).id, 100], [at(8, 5).id, 100]], "3 MP for 3 cells: no detour")
	const open = nextTurnRoute(zones, node("a", start, 5, at(8, 5), 100), [])
	assert.deepEqual([...open.losses], [[at(8, 5).id, 100]], "5 MP: a detour of 2, only the shot cell closes it")
	// Autre enchaînement du faisceau au même premier tour : 60 de (7,5) ; un autre premier tour ne compte pas.
	const beam = [node("a", start, 5, at(7, 5), 60), node("b", start, 5, at(8, 4), 100)]
	const alternative = nextTurnRoute(zones, node("a", start, 5, at(8, 5), 100), beam)
	assert.deepEqual([...alternative.losses], [[at(8, 5).id, 40]], "(8,5) taken: 60 from (7,5)")
	// Un autre tour 2 de plus de dégâts (classé après au score) : la route reste celle du tour 2 retenu, et aucune case ne me coûte rien.
	const richer = nextTurnRoute(zones, node("a", start, 3, at(8, 5), 100), [node("a", start, 3, at(5, 8), 120)])
	assert.deepEqual(richer.cells, [at(6, 5).id, at(7, 5).id, at(8, 5).id])
	assert.deepEqual([...richer.losses], [], "120 from (5,8) stays open")
	assert.deepEqual([...richer.lossesWith([at(5, 7)])], [[at(6, 5).id, 100], [at(7, 5).id, 100], [at(8, 5).id, 100]], "(5,7) taken: back to the corridor")
	assert.equal(nextTurnRoute(zones, node("a", start, 5, at(8, 5), 0), []), null, "turn 2 does not shoot: no route")
})

test("route (fiche 328): cells taken by bulbs that played before price the cells that now close the route with them", () => {
	// Deux couloirs parallèles de (5,5) vers (8,5) : par (6,5)-(7,5) et par (5,4)-(6,4)-(7,4)-(8,4)… 5 PM : l'un ou l'autre suffit.
	const at = grid([[6, 6], [7, 6], [5, 6], [8, 6], [6, 3], [7, 3], [5, 3], [8, 3], [4, 4], [4, 5], [9, 5], [9, 4]])
	const start = at(5, 5)
	const zones = { zone: (state, k, mp) => zoneOf(at, state.cell, mp) }
	const route = nextTurnRoute(zones, node("a", start, 5, at(8, 5), 100), [])
	assert.deepEqual([...route.losses], [[at(8, 5).id, 100]], "alone, (6,5) or (7,5) leaves the other corridor")
	const after = route.lossesWith([at(6, 4)])
	assert.equal(after.get(at(6, 5).id), 100, "(6,4) taken: (6,5) shuts the last corridor")
	assert.equal(after.get(at(6, 4).id), undefined, "a taken cell is not priced again")
})

// --- Tableau du module : la route du chef, lue par ses bulbes ce tour. ---

test("route (fiche 328): the route is read by the bulbs of its owner, this turn only, with the final cells already taken", () => {
	const at = grid()
	const chief = { id: 0 }
	const route = { damage: 100, cells: [at(6, 5).id], losses: new Map([[at(6, 5).id, 100]]), lossesWith: () => new Map() }
	publishRoute(chief, route)
	assert.deepEqual(routeFor(0), { turn: 1, owner: 0, route, taken: [] })
	assert.equal(routeFor(1), null, "another owner")
	takeRouteCell(0, at(6, 5))
	takeRouteCell(1, at(7, 5))
	assert.deepEqual(routeFor(0).taken, [at(6, 5)])
	globalThis.Fight.turn = 2
	assert.equal(routeFor(0), null, "next turn: gone")
	globalThis.Fight.turn = 1
	publishRoute(chief, null)
	assert.equal(routeFor(0), null, "no route this turn: withdrawn")
})

// --- Côté attaque de la sortie du chef : prix au poids allyBoost, ajouté au côté défense. ---

/** Route publiée de 100 dégâts : cases `closing` ([case, dégâts perdus]) ; `lossesWith` lit les cases prises. */
function published(at, closing, taken = []) {
	const losses = new Map(closing.map(([cell, lost]) => [cell.id, lost]))
	const seen = []
	return {
		route: { damage: 100, cells: closing.map(([cell]) => cell.id), losses, lossesWith: (cells) => { seen.push(cells); return losses } },
		taken, seen
	}
}

test("route (fiche 328): a final cell on the published route costs the damage lost at the allyBoost weight of the bulb objective", () => {
	const at = grid()
	const chief = place({ id: 0, life: 200, mp: 3, absoluteShield: 0, relativeShield: 0 }, at(5, 5))
	const me = place({ id: 2, life: 100, mp: 3 }, at(9, 5))
	const board = published(at, [[at(6, 5), 80]], [at(7, 5)])
	const exit = openChiefExit(me, chief, null, null, () => 0.5, board)
	assert.ok(exit !== null, "no map this turn: the route alone counts")
	assert.deepEqual(board.seen, [[at(7, 5)]], "losses read once, with the taken cells")
	assert.equal(exit.blocked(at(6, 5)), 80)
	assert.equal(exit.blocked(at(8, 5)), 0)
	assert.equal(exit.closed(at(6, 5)), 0)
	assert.equal(openChiefExit(me, chief, null, null, () => 0.5, null), null, "neither map nor route: nothing")
	const objective = objectiveOf(BULB_WEIGHTS)
	const threat = { collateralAt: () => 0 }
	const priced = withChiefExit(exit, () => collateralOf(threat, () => [], objective))
	assert.ok(BULB_WEIGHTS.allyBoost > 0)
	assert.equal(priced(at(6, 5)), objective.score({ damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0,
		boostsCast: 0, allyBoost: 80 }))
	assert.equal(priced(at(6, 5)), BULB_WEIGHTS.allyBoost * 80)
	assert.equal(priced(at(8, 5)), 0)
	assert.equal(exit.routeLine(at(9, 5), at(6, 5)), `[Bulb] exit: chief #0 turn-2 route ${at(6, 5).id} dmg 100.0, 1 cells taken: start ${at(9, 5).id} off, ` +
		`final ${at(6, 5).id} on it (-80.0); 0 ops`)
	assert.equal(exit.routeLine(at(6, 5), at(8, 5)), `[Bulb] exit: chief #0 turn-2 route ${at(6, 5).id} dmg 100.0, 1 cells taken: start ${at(6, 5).id} on it ` +
		`(-80.0), final ${at(8, 5).id} off; 0 ops`)
	assert.equal(exit.routeLine(at(9, 5), at(8, 5)), null, "neither start nor final on it")
})

// Monde du livre de `chief-exit.test.mjs` (fiche 317) : moi (#1, bulbe, 10 PT, 5 PM, pistolet de 20) en (8,5), ennemi (#3, 2 PM, arme de 100 à
// 1-6) en (16,5) ; mon chef (#0) en (4,5), terrain ouvert. Mon meilleur enchaînement finit en (7,5).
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
	return { at, me, chief, context: { reachable, threat }, profile: new LeekProfile() }
}

const path = (result) => result.best.steps.map((step) => `${step.finalCell.x},${step.finalCell.y}`)

test("route (fiche 328), guard: in open ground no final cell of mine closes his route, decision and score do not move", () => {
	const plain = openWorld()
	const before = planBeam(plain.me, plain.context, plain.profile, { depth: 2, deepen: true, collateral: true }).result
	const open = openWorld()
	// Sa route passe loin de ma zone : aucune case finale ne la ferme.
	const exit = openChiefExit(open.me, open.chief, null, null, () => 0.5, published(open.at, [[open.at(4, 9), 100]]))
	for (const entry of open.context.reachable.entries()) assert.equal(exit.blocked(entry.cell), 0, `${entry.x},${entry.y}`)
	const after = withChiefExit(exit, () => planBeam(open.me, open.context, open.profile, { depth: 2, deepen: true, collateral: true })).result
	assert.deepEqual(path(after), path(before))
	assert.deepEqual(path(after), ["7,5", "5,5"])
	assert.equal(after.best.score.toFixed(3), before.best.score.toFixed(3))
})

test("route (fiche 328): my best final cell on his route is left for another one when it closes his shot", () => {
	const plain = openWorld()
	const before = planBeam(plain.me, plain.context, plain.profile, { depth: 2, deepen: true, collateral: true }).result
	assert.deepEqual(path(before).slice(0, 1), ["7,5"])
	const shut = openWorld()
	const exit = openChiefExit(shut.me, shut.chief, null, null, () => 0.5, published(shut.at, [[shut.at(7, 5), 100]]))
	const after = withChiefExit(exit, () => planBeam(shut.me, shut.context, shut.profile, { depth: 2, deepen: true, collateral: true })).result
	assert.notEqual(path(after)[0], "7,5", `(7,5) closes 100 of his damage: ${path(after)}`)
})

// --- Journal du chef : cases de sa zone que ses alliés lui retirent. ---

test("route (fiche 328): allies block counts the cells of my zone my allies take from me, nothing without a near ally", () => {
	const at = grid(corridor())
	const me = place({ id: 0, life: 300 }, at(5, 5))
	const bulb = place({ id: 2, life: 100, mp: 3, summoned: true, summoner: me }, at(6, 5))
	globalThis.Fight.getAllies = () => [me, bulb]
	const zone = computeReachableCells(me, 3, 1)
	assert.deepEqual(alliesBlock(me, zone), { removed: 3, total: 7, ids: [2] }, "(6,5) shuts (6,5), (7,5), (8,5)")
	bulb.cell.entity = null
	place(bulb, at(20, 5))
	assert.equal(alliesBlock(me, computeReachableCells(me, 3, 1)), null, "too far to matter: no walk")
})
