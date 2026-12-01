import assert from "node:assert/strict"
import test from "node:test"

// Fiche 136 : le faisceau compte le soin d'un poireau allié soigneur après chacun de mes tours simulés (`allyHealAfter`, dans `nextState`) :
// si ma case finale est à sa portée (sa zone de l'observation, sa puce de soin pur prête, portée, motif, ligne de vue), je regagne
// min(PV manquants ; soin moyen × (1 + sagesse / 100)) × la chance mesurée qu'il le fasse (`ALLY_HEAL_CHANCE`), dans mes PV simulés et au
// poids de mon soin personnel, comme le soin de mes bulbes. Seul, ou avec un allié sans puce de soin : rien ne change.
// Fiche 314 : hors de sa portée, ce soin n'avait aucun gradient ; ma marche a désormais une zone « soin reçu » par allié soigneur (`walkOf`) :
// les cases où son soin prêt m'atteint (`AllyHealer.reach`), de valeur ALLY_HEAL_CHANCE × min(PV manquants au tour réel, soin) au poids de mon
// soin personnel, pesée avec la zone de tir par `progressOf`.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { ALLY_HEAL_CHANCE, healReadyAt } = await import("../dist/Classes/Plannification/BeamAllyHeal.js")
const { TURN_WEIGHTS } = await import("../dist/Classes/Plannification/BeamTypes.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, min, max) => ({ type, minValue: min, maxValue: max, turns: 0, targets: 31, modifiers: 0 })
/** Bandage du jeu : soin 23 à 28, portée 0 à 6, ligne de vue, recharge 1. */
const bandage = (extra = {}) => ({ id: 3, name: "bandage", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: true,
	launchType: 7, maxUses: -1, area: 1, features: [feature(2, 23, 28)], currentCooldownOf: () => 0, ...extra })
const protein = () => ({ id: 8, name: "protein", cost: 3, cooldown: 3, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: true,
	launchType: 7, maxUses: -1, area: 1, features: [{ ...feature(3, 80, 100), turns: 2, targets: 30 }], currentCooldownOf: () => 0 })

/**
 * Grille ouverte (`size`, 25 x 11), sans danger. Moi en `at` (8,5), 3 PM, blessé (`life`/300), arme de portée 1 à `range` (6) ; l'ennemi en
 * `foe` (24,5) : aucun tir, le progrès me pousse vers l'est. `ally` : poireau allié en `friendAt` (0,5), 4 PM, sagesse 100, avec `chips`.
 */
function world({ life = 200, ally = null, summoned = false, size = [25, 11], at = "8,5", foe = "24,5", friendAt = "0,5", range = 6 } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	const [width, height] = size
	for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) cells.set(`${x},${y}`, { id: y * width + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const gun = { id: 1, name: "gun", cost: 4, minRange: 1, maxRange: range, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] }
	const me = { id: 1, name: "me", level: 25, life, maxLife: 300, mp: 3, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: gun, weapons: [gun], chips: [], effects: [], launchedEffects: [], cell: cells.get(at), summoned }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: 500, maxLife: 500, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [], absoluteShield: 0,
		relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(foe) }
	enemy.cell.entity = enemy
	const friends = []
	if (ally !== null) {
		const leek = { id: 3, name: "Poireautecteur", life: 400, maxLife: 474, mp: 4, tp: 10, maxTP: 10, maxMP: 4, strength: 0, agility: 0, wisdom: 100,
			science: 0, magic: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, weapon: null, weapons: [], effects: [], launchedEffects: [],
			cell: cells.get(friendAt), summoned: false, ...ally }
		leek.cell.entity = leek
		friends.push(leek)
	}
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me, ...friends] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) => [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: 0, breakdown: [] }])),
		{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 })
	// Zones de l'observation : celle de chaque allié, avec ses PM (`EnemyMemory.getReachable`).
	const zones = new Map(friends.map((friend) => [friend.id, computeReachableCells(friend, friend.mp, 1)]))
	return { me, friends, cells, profile: new LeekProfile(), context: { reachable, threat }, reachableOf: (id) => zones.get(id) ?? null }
}

const crow = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
/** Faisceau du monde, avec les zones des alliés (`reachableOf`) ou sans (le livre d'avant la fiche 136). */
const run = (w, depth, withZones = true) =>
	planBeam(w.me, w.context, w.profile, { depth, deepen: depth > 1, allies: w.friends, ...(withZones ? { reachableOf: w.reachableOf } : {}) })
const summary = (result) => result.result.beam.map((node) => `${node.key} ${node.score.toFixed(6)} ${node.state.life.toFixed(6)}`)

test("ally healer: wounded, I stay within its reach instead of walking out of it, and the heal is credited (fiche 136)", () => {
	// Sans le soin de l'allié : 3 pas vers l'est, en (11,5), à 11 cases de lui : hors de sa portée (4 PM + bandage 6).
	const bare = run(world({ ally: { chips: [bandage()] } }), 1, false).result.best.steps[0]
	assert.equal(bare.finalCell.x, 11, `before: the walk leaves its reach: ${bare.key}`)
	const w = world({ ally: { chips: [bandage()] } })
	const best = run(w, 1).result.best
	const final = best.steps[0].finalCell
	assert.ok(crow(final, w.friends[0].cell) <= 10, `the final cell stays within its reach: ${best.key}`)
	// Soin : bandage (23 + 28) / 2 x (1 + 100 / 100) = 51, sous mes 100 PV manquants, x la chance mesurée.
	const aided = ALLY_HEAL_CHANCE * 51
	assert.ok(Math.abs(best.state.aided - aided) < 1e-9, `credited heal ${best.state.aided}`)
	assert.ok(Math.abs(best.state.life - (200 + aided)) < 1e-9, `simulated life ${best.state.life}`)
	assert.ok(Math.abs(best.score - TURN_WEIGHTS[0] * (best.steps[0].score + 0.5 * aided)) < 1e-9, "valued at my self-heal weight (0.5)")
})

test("ally healer: capped by my missing life, over the turns of the chain (fiche 136)", () => {
	const w = world({ life: 280, ally: { chips: [bandage()] } })
	const best = run(w, 2).result.best
	const first = best.steps[0]
	assert.ok(crow(first.finalCell, w.friends[0].cell) <= 10, best.key)
	// Tour 1 : 20 PV manquants (moins que le bandage) ; tour 2 : ce qui manque encore, si la case finale est à sa portée.
	const after = best.steps[1].plan.state
	assert.ok(Math.abs(after.aided - ALLY_HEAL_CHANCE * 20) < 1e-9, `turn 1: ${after.aided}`)
	assert.ok(Math.abs(after.life - (280 + ALLY_HEAL_CHANCE * 20)) < 1e-9, `turn 1 life: ${after.life}`)
	const second = crow(best.steps[1].finalCell, w.friends[0].cell) <= 10 ? ALLY_HEAL_CHANCE * (300 - after.life) : 0
	assert.ok(Math.abs(best.state.aided - after.aided - second) < 1e-9, `turn 2: ${best.state.aided - after.aided}`)
})

test("ally healer, guards: alone, an ally without a heal chip, an unhurt me or a bulb planning: the beam is unchanged (fiche 136)", () => {
	for (const depth of [1, 2]) {
		const alone = world()
		assert.deepEqual(summary(run(alone, depth)), summary(run(world(), depth, false)), `alone, depth ${depth}`)
		assert.ok(run(alone, depth).result.beam.every((node) => node.state.aided === undefined))
		assert.deepEqual(summary(run(world({ ally: { chips: [protein()] } }), depth)), summary(run(world({ ally: { chips: [protein()] } }), depth, false)),
			`an ally without a heal chip, depth ${depth}`)
		// Un bulbe : nos poireaux ne soignent que des poireaux (mesuré : 0 soin sur 19 tours d'un bulbe blessé à portée de Poireautecteur).
		assert.deepEqual(summary(run(world({ ally: { chips: [bandage()] }, summoned: true }), depth)),
			summary(run(world({ ally: { chips: [bandage()] }, summoned: true }), depth, false)), `me a bulb, depth ${depth}`)
	}
	// Indemne au tour joué : rien à soigner au tour 1.
	assert.equal(run(world({ life: 300, ally: { chips: [bandage()] } }), 1).result.best.state.aided, undefined)
})

test("ally healer: a heal chip that is not ready, out of range or blocked from sight gives nothing (fiche 136)", () => {
	const notReady = world({ ally: { chips: [bandage({ currentCooldownOf: () => 2 })] } })
	assert.ok(run(notReady, 1).result.beam.every((node) => node.state.aided === undefined), "ready only after the next turn: nothing at turn 1")
	const blind = world({ ally: { chips: [bandage()] } })
	globalThis.Field.lineOfSight = () => false
	assert.equal(run(blind, 1).result.best.steps[0].finalCell.x, 11, "no line of sight from its zone: the walk is unchanged")
})

test("ally healer: each heal chip is cast as soon as it is ready (fiche 136, hypothesis)", () => {
	assert.deepEqual([0, 1, 2].map((k) => healReadyAt({ first: 0, cooldown: 1 }, k)), [true, true, true], "bandage: every turn")
	assert.deepEqual([0, 1, 2].map((k) => healReadyAt({ first: 0, cooldown: 2 }, k)), [true, false, true], "cure: every other turn")
	assert.deepEqual([0, 1, 2].map((k) => healReadyAt({ first: 1, cooldown: 2 }, k)), [false, true, false], "cure ready after one turn")
	assert.deepEqual([0, 1, 2].map((k) => healReadyAt({ first: 0, cooldown: -1 }, k)), [true, false, false], "once per fight")
})

/**
 * Fiche 314 : grille 25 x 20 ; moi en (10,10), blessé (100 PV manquants), 3 PM, arme de portée 1 à 6 ; l'ennemi en (24,14) : sa zone de tir est
 * à 12 pas, aucun tir ce tour, chaque pas vers l'est ou vers le sud m'en rapproche d'autant. Mon soigneur en (0,14), à 14 cases : sa portée
 * (4 PM + bandage 6) commence à 10 cases, 4 pas de plus que mes 3 PM ; aucune case finale n'y entre, son soin ne se crédite pas (fiche 136).
 * Une étape qui tire ne compte que le progrès de sa case de tir à sa case finale (fiche 138) : entre deux cases de tir où elle finit, la zone ne
 * départage rien ; elle joue sur un tour sans tir, comme ici, sur un repli après le tir, et aux tours simulés.
 */
const far = (options = {}) => world({ size: [25, 20], at: "10,10", foe: "24,14", friendAt: "0,14", ally: { chips: [bandage()] }, ...options })

test("ally heal zone: wounded, 14 cells from my healer, equal steps toward the firing zone: I take the one nearer its reach (fiche 314)", async () => {
	const { getLogConfig, LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
	const { captureLines } = await import("./helpers/turn-world.mjs")
	const previous = getLogConfig()
	const planning = new LogConfig(); planning.setAll(false).setEnabled(LOG_CONTEXT.PLANNING, true)
	try {
		initLeekLogging(planning)
		const w = far()
		let result
		const lines = captureLines(() => { result = run(w, 1).result })
		const step = result.best.steps[0]
		assert.equal(crow(w.me.cell, w.friends[0].cell), 14)
		assert.equal(step.outcome.damage, 0)
		assert.equal(result.best.state.aided, undefined, "its heal is not credited: no final cell within its reach")
		// Avant : (13,10), (12,11), (11,12) et (10,13) à égalité, 3 pas vers la zone de tir ; la première l'emportait, à 7 pas de sa portée.
		assert.deepEqual([step.finalCell.x, step.finalCell.y], [10, 13], `3 steps nearer its reach, 1 step away: ${step.key}`)
		// Zones pesées (fiche 137) : tir (40, mes 2 tirs) et soin reçu (0,94 x min(100, 51) x 0,5 = 24,0), 3 pas de mieux vers chacune.
		assert.ok(Math.abs(step.outcome.progress - 3) < 1e-9, `progress ${step.outcome.progress}`)
		assert.ok(lines.includes("[Book] walk zones: fire>#2 40.0 at 12, healed:bandage<#3 24.0 at 4"), lines.filter((line) => line.startsWith("[Book]")).join("\n"))
	} finally {
		initLeekLogging(previous)
	}
})

test("ally heal zone, guards: unhurt, alone, or its heal ready only after my turn: the walk is unchanged (fiche 314)", () => {
	for (const depth of [1, 2]) {
		assert.deepEqual(summary(run(far({ life: 300 }), depth)), summary(run(far({ life: 300 }), depth, false)), `unhurt, depth ${depth}`)
		assert.deepEqual(summary(run(far({ ally: null }), depth)), summary(run(far({ ally: null }), depth, false)), `alone, depth ${depth}`)
	}
	// Bandage prêt après mon prochain tour seulement : aucune zone au tour joué.
	const late = { ally: { chips: [bandage({ currentCooldownOf: () => 2 })] } }
	assert.deepEqual(summary(run(far(late), 1)), summary(run(far(late), 1, false)), "its heal not ready after my turn")
})
