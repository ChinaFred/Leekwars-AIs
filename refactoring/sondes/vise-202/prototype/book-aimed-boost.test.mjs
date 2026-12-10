import assert from "node:assert/strict"
import test from "node:test"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam, planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache, catalogFor } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { aimedCastFrom } = await import("../dist/Classes/Plannification/BeamAimedBoost.js")
const { boostVariants } = await import("../dist/Classes/Plannification/BeamVariants.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

// Fiche 200 : Convoitise (puce 120, `chip/get-all` du 8 décembre 2026) : 2 PT, portée 0 à 8, vue, zone X 2 (area 9), RAW_BUFF_TP (32) de 1
// sur 2 tours, cibles 29, modificateurs 6 (multiplié par les cibles, sur le lanceur). Moteur (`Attack.applyOnCell`, `EffectRawBuffTP`) : PT =
// round(1 × entités de la zone de la case visée que les cibles retiennent), le lanceur jamais compté. Le livre la lance sur une case de sa portée
// depuis la case de tir, au gain exact de cette case, le score juge. Fiche 202 : un gain plus grand que le coût (3 cibles pour 2 PT) agrandit le
// combo du tour, c'est une variante lue par la boucle des candidats ; un gain au plus égal au coût est une option des groupes raffinés
// (`BeamRefine.aimedSteps`) : la boucle des candidats n'en paie rien.

const feature = (type, min, max, turns = 0, targets = 31, modifiers = 0) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers })
const gun = (cost) => ({ id: 1, name: "gun", cost, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
const covetousness = (extra = {}) => ({
	id: 120, name: "covetousness", cost: 2, cooldown: 2, currentCooldown: 0, minRange: 0, maxRange: 8, needsLos: true, launchType: 7, maxUses: -1, area: 9,
	features: [feature(32, 1, 1, 2, 29, 6)], ...extra
})

/**
 * Grille ouverte 31 x 11, moi en (2,5), ennemis aux cases `foes` ([x, y]), danger nul ; `blocked` : cases d'où (ou vers où) la vue est coupée
 * (`Field.lineOfSight`).
 */
function world({ foes = [[8, 5]], chips = [covetousness()], tp = 10, mp = 3, cost = 4, sight = () => true } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 31; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 31 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: (from, to) => sight(from, to) }
	const weapon = gun(cost)
	const me = { id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp, tp, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects: [], launchedEffects: [], cell: cells.get("2,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemies = foes.map(([x, y], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: 1000, maxLife: 1000, mp: 0, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => enemies, getNearestEnemy: () => enemies[0], getEnemies: () => enemies, getAllies: () => [me] }
	const threatOf = (reachable) => new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost: mpCost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost, danger: 0, breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: enemies.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	const reachable = computeReachableCells(me, me.mp, 1)
	return { me, enemies, cells, context: { reachable, threat: threatOf(reachable) }, profile: new LeekProfile() }
}
const run = (w, options = {}) => planBeam(w.me, w.context, w.profile, options)
const cast = (step) => step.boosts.map((boost) => `${boost.chip.name} ${boost.gain}`)
/** La case visée `cell` a-t-elle l'ennemi `enemy` dans sa zone X 2 (centre compris) ? */
const inX2 = (cell, enemy) => {
	const dx = Math.abs(enemy.cell.x - cell.x)
	const dy = Math.abs(enemy.cell.y - cell.y)
	return dx === dy && dx <= 2
}

test("two enemies in one X: covetousness is cast on a cell that covers both, +2 TP now and next turn", () => {
	// Ennemis en (8,4) et (9,5) : une zone X 2 les couvre (case visée (8,4) ou (9,5)). Arme à 4 PT : 2 tirs à 10 PT ; avec Convoitise, 10 − 2 + 2 :
	// 2 tirs, puis 12 PT au tour suivant : 3 tirs.
	const w = world({ foes: [[8, 4], [9, 5]] })
	const best = run(w).result.best
	assert.deepEqual(cast(best.steps[0]), ["covetousness 2"])
	assert.equal(best.steps[0].tpGain, 2)
	assert.equal(best.steps[1].plan.state.tp, 12, "PT du tour suivant : 10 + 2 (effet de 2 tours, le lancer compte)")
	assert.ok(best.steps[1].plan.state.cooldowns.some((cooldown) => cooldown > 0), "recharge de la puce suivie")
	const plan = planWithBook(w.me, w.context, w.profile, {})
	assert.deepEqual(plan.boost.chips.map((chip) => chip.name), ["covetousness"])
	const cell = plan.boost.cells[0]
	assert.ok(cell !== null && w.enemies.every((enemy) => inX2(cell, enemy)), `case visée (${cell?.x},${cell?.y}) : les deux ennemis dans sa zone`)
	assert.ok(Math.abs(cell.x - plan.shotCell.x) + Math.abs(cell.y - plan.shotCell.y) <= 8, "à portée de la case de tir")
})

test("one enemy: covetousness only when the score says its TP are worth its cost", () => {
	// Arme à 5 PT, 9 PT : 1 tir sans elle ; avec, 9 − 2 + 1 = 8 PT, 1 tir, puis 10 PT au tour suivant : 2 tirs au lieu d'1.
	const pays = run(world({ cost: 5, tp: 9 })).result.best
	assert.deepEqual(cast(pays.steps[0]), ["covetousness 1"])
	assert.equal(pays.steps[1].plan.state.tp, 10)
	// Arme à 4 PT, 10 PT : 2 tirs avec ou sans elle, 11 PT au tour suivant ne font pas un 3e tir : rien à gagner, pas lancée.
	const idle = run(world({ cost: 4, tp: 10 })).result
	assert.deepEqual(cast(idle.best.steps[0]), [])
	assert.ok(idle.beam.every((node) => node.steps[0].boosts.length === 0 || node.score <= idle.best.score))
})

test("aimed cast is exact: range from the shot cell, line of sight, me never counted", () => {
	const w = world({ foes: [[8, 4], [9, 5]] })
	const catalog = catalogFor(w.me)
	const aimed = catalog.aimed[0]
	assert.equal(aimed.stat, "tp")
	const state = { cell: w.me.cell, enemies: w.enemies.map((enemy) => ({ enemy, cell: enemy.cell, life: enemy.life })), bulbs: [], buffs: [], cooldowns: [0], tp: 10, mp: 3 }
	const env = { cellAt: (x, y) => w.cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const at = (x, y, sight = env) => aimedCastFrom(sight, state, aimed, w.cells.get(`${x},${y}`), x, y)
	assert.equal(at(2, 5).gain, 2, "(8,4) à 7 de (2,5) : les deux ennemis")
	assert.equal(at(0, 10), null, "(0,10) : aucune case visée utile à portée 8")
	assert.equal(at(0, 6).gain, 1, "(0,6) : la case (6,6) couvre (8,4) seul ; les cases qui couvrent les deux sont à 10")
	// Vue coupée vers les cases qui touchent les deux ennemis ((7,3), (8,4), (9,5), (10,6)) : 1.
	const both = new Set(["7,3", "8,4", "9,5", "10,6"])
	const hidden = { ...env, lineOfSight: (from, to) => !both.has(`${to.x},${to.y}`) }
	assert.equal(at(2, 5, hidden).gain, 1)
	// Moi dans la zone de la case visée : jamais compté (seul ennemi (8,4), moi en (7,3) : 1, pas 2).
	const alone = { ...state, enemies: state.enemies.slice(0, 1) }
	assert.equal(aimedCastFrom(env, alone, aimed, w.cells.get("7,3"), 7, 3).gain, 1)
})

test("gain above the cost (three enemies in one X): a variant of the candidate loop, its TP spent this turn", () => {
	// Ennemis en (8,4), (9,5), (10,6) : la zone X 2 visée en (9,5) les couvre tous, +3 PT pour 2. Arme à 4 PT, 7 PT : 1 tir sans elle ; avec,
	// 7 − 2 + 3 = 8 PT : 2 tirs dès ce tour (une option relue à moins de PT ne le pourrait pas), et 10 PT au tour suivant.
	const w = world({ foes: [[8, 4], [9, 5], [10, 6]], tp: 7 })
	const best = run(w).result.best
	assert.deepEqual(cast(best.steps[0]), ["covetousness 3"])
	assert.equal(best.steps[0].combo.tp, 8, "deux tirs à 8 PT")
	assert.equal(best.steps[0].plan.variant.aim?.gain, 3, "variante du gain 3")
	const plan = planWithBook(w.me, w.context, w.profile, {})
	assert.equal(plan.weaponShots, 2)
	const cell = plan.boost.cells[0]
	assert.ok(cell !== null && w.enemies.every((enemy) => inX2(cell, enemy)), `case visée (${cell?.x},${cell?.y}) : les trois ennemis dans sa zone`)
})

test("gain at most the cost: no variant, the candidate loop pays nothing, one option per refined step with exact TP", () => {
	// Coût de la boucle des candidats : variantes × cases × ennemis. Le prototype de la fiche 200 y ajoutait une variante par gain (ici 2 et 1).
	const variantsOf = (foes) => {
		const w = world({ foes })
		const catalog = catalogFor(w.me, w.enemies)
		const state = { cell: w.me.cell, enemies: w.enemies.map((enemy) => ({ enemy, cell: enemy.cell, life: enemy.life })), bulbs: [], buffs: [], cooldowns: [0], tp: 10, mp: 3 }
		const env = { me: w.me, catalog, cellAt: (x, y) => w.cells.get(`${x},${y}`) ?? null, lineOfSight: () => true, rootMpGain: 0,
			supportAllowed: () => ({ heal: false, shield: false }) }
		return boostVariants(env, state, 0).map((variant) => variant.aim?.gain ?? 0)
	}
	assert.deepEqual(variantsOf([[8, 4], [9, 5]]), [0], "gains 2 et 1 pour 2 PT : aucune variante")
	assert.deepEqual(variantsOf([[8, 4], [9, 5], [10, 6]]), [0, 3], "gain 3 pour 2 PT : sa seule variante")
	// Deux ennemis en X, 13 PT (plafond du livre 15 avec ou sans la puce), un seul tour lu : les mêmes étapes que sans la puce (clés, scores), plus
	// les options du raffinement.
	const foes = [[8, 4], [9, 5]]
	const plain = run(world({ foes, chips: [], tp: 13 }), { depth: 1 })
	const aimed = run(world({ foes, tp: 13 }), { depth: 1 })
	const isOption = (step) => step.boosts.some((boost) => boost.aimed !== undefined)
	const options = aimed.trace.candidates.filter(isOption)
	assert.ok(options.length > 0)
	const read = (steps) => steps.map((step) => `${step.key} ${step.score}`)
	assert.deepEqual(read(aimed.trace.candidates.filter((step) => !isOption(step))), read(plain.trace.candidates))
	for (const step of options) {
		assert.ok(step.boosts[0].gain <= step.boosts[0].cost && step.plan.variant.aim === undefined, "option, pas variante")
		assert.ok(step.tpUsed <= 13 + step.tpGain, `PT payables (${step.key})`)
		assert.match(step.key, /:B\d+$/, "groupe d'actions propre")
	}
	// Gain 1 pour 2 PT quand le combo prend tous les PT (arme à 5 PT, 10 PT, un ennemi) : combo relu à 9 PT, un tir.
	const short = run(world({ cost: 5, tp: 10 }), { depth: 1 }).trace.candidates.filter((step) => isOption(step) && step.target !== null)
	assert.ok(short.length > 0)
	for (const step of short) {
		assert.equal(step.tpGain, 1)
		assert.equal(step.combo.tp, 5, "un tir à 9 PT")
		assert.equal(step.tpUsed, 7)
	}
})
