import assert from "node:assert/strict"
import test from "node:test"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam, planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache, catalogFor } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { boostVariants } = await import("../dist/Classes/Plannification/BeamVariants.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

// Boost visé (fiches 200 et 202, livré le 11 décembre 2026) : Convoitise (puce 120, `chip/get-all` du 8 décembre 2026) : 2 PT, portée 0 à 8,
// vue, zone X 2 (area 9), RAW_BUFF_TP (32) de 1 sur 2 tours, cibles 29, modificateurs 6 (multiplié par les cibles, sur le lanceur). Moteur
// (`Attack.applyOnCell`, `EffectRawBuffTP`) : PT = round(1 × entités de la zone de la case visée que les cibles retiennent), le lanceur jamais
// compté, dès le lancer et au tour suivant. Le livre la lance sur une case de sa portée depuis la case de tir, au gain exact de cette case, le
// score juge. Un gain plus grand que le coût (3 cibles pour 2 PT) est une variante de la boucle des candidats ; un gain au plus égal au coût, une
// option des groupes raffinés (`BeamRefine.aimedSteps`). Borne de coût : un lancer dont les PT rendus sur la durée ne dépassent pas le coût (gain
// × 2 ≤ 2 : une seule cible) n'est jamais construit, et sans deux ennemis qu'une même zone X couvre, rien n'est lu.

const feature = (type, min, max, turns = 0, targets = 31, modifiers = 0) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers })
const gun = (cost, maxRange = 6) => ({ id: 1, name: "gun", cost, minRange: 1, maxRange, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
const covetousness = (extra = {}) => ({
	id: 120, name: "covetousness", cost: 2, cooldown: 2, currentCooldown: 0, minRange: 0, maxRange: 8, needsLos: true, launchType: 7, maxUses: -1, area: 9,
	features: [feature(32, 1, 1, 2, 29, 6)], ...extra
})
// Précipitation (puce 122, même table) : 3 PT, RAW_BUFF_MP (31) de 1 sur 2 tours, mêmes portée, zone, cibles et modificateurs.
const precipitation = () => ({
	id: 122, name: "precipitation", cost: 3, cooldown: 2, currentCooldown: 0, minRange: 0, maxRange: 8, needsLos: true, launchType: 7, maxUses: -1, area: 9,
	features: [feature(31, 1, 1, 2, 29, 6)]
})

/**
 * Grille ouverte 31 x 11, moi en `at`, ennemis aux cases `foes` ([x, y]) de PM `foeMp`, danger nul ; `sight` : vue de `Field.lineOfSight`. Zone à
 * PM + gain fournie (`mpZone`) pour un boost de PM.
 */
function world({ foes = [[8, 5]], chips = [covetousness()], tp = 10, mp = 3, cost = 4, range = 6, at = [2, 5], foeMp = 0, sight = () => true } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 31; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 31 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: (from, to) => sight(from, to) }
	const weapon = gun(cost, range)
	const me = { id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp, tp, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects: [], launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemies = foes.map(([x, y], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: 1000, maxLife: 1000, mp: foeMp, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => enemies, getNearestEnemy: () => enemies[0], getEnemies: () => enemies, getAllies: () => [me] }
	const threatOf = (reachable) => new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost: mpCost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost, danger: 0, breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: enemies.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	const reachable = computeReachableCells(me, me.mp, 1)
	const mpZone = (gain) => { const zone = computeReachableCells(me, me.mp + gain, 1); return { reachable: zone, threat: threatOf(zone) } }
	return { me, enemies, cells, context: { reachable, threat: threatOf(reachable), mpZone }, profile: new LeekProfile() }
}
const run = (w, options = {}) => planBeam(w.me, w.context, w.profile, options)
const cast = (step) => step.boosts.map((boost) => `${boost.chip.name} ${boost.gain}`)
const isAimed = (step) => step.boosts.some((boost) => boost.aimed !== undefined)
/** La case `cell` a-t-elle l'entité `entity` dans sa zone X 2 (centre compris) ? */
const inX2 = (cell, entity) => {
	const dx = Math.abs(entity.cell.x - cell.x)
	const dy = Math.abs(entity.cell.y - cell.y)
	return dx === dy && dx <= 2
}
/** État du tour réel d'un monde, pour lire un boost visé hors du faisceau. */
const stateOf = (w) => ({ cell: w.me.cell, enemies: w.enemies.map((enemy) => ({ enemy, cell: enemy.cell, life: enemy.life })), bulbs: [], buffs: [], cooldowns: [0], tp: w.me.tp, mp: w.me.mp })
/** Variantes de boost du tour réel (gain visé de chacune, 0 sans) : la boucle des candidats en lit autant par case et ennemi. */
const variantsOf = (w) => {
	const catalog = catalogFor(w.me, w.enemies)
	const env = { me: w.me, catalog, cellAt: (x, y) => w.cells.get(`${x},${y}`) ?? null, lineOfSight: () => true, rootMpGain: 0,
		supportAllowed: () => ({ heal: false, shield: false }) }
	return boostVariants(env, stateOf(w), 0).map((variant) => variant.aim?.gain ?? 0)
}

test("two enemies in one X: covetousness is cast on a cell that covers both, 2 TP credited now and next turn", () => {
	// Ennemis en (8,4) et (9,5) : une zone X 2 les couvre (case visée (8,4) ou (9,5)). Arme à 4 PT : 2 tirs à 10 PT ; avec Convoitise, 10 − 2 + 2 :
	// 2 tirs, puis 12 PT au tour suivant : 3 tirs.
	const w = world({ foes: [[8, 4], [9, 5]] })
	const best = run(w).result.best
	assert.deepEqual(cast(best.steps[0]), ["covetousness 2"], "gain = 1 PT x 2 ennemis")
	assert.equal(best.steps[0].tpGain, 2)
	assert.equal(best.steps[0].combo.tp, 8, "deux tirs : 10 - 2 + 2 PT")
	assert.equal(best.steps[1].plan.state.tp, 12, "PT du tour suivant : 10 + 2 (effet de 2 tours, le lancer compte)")
	assert.ok(best.steps[1].plan.state.cooldowns.some((cooldown) => cooldown > 0), "recharge de la puce suivie")
	const plan = planWithBook(w.me, w.context, w.profile, {})
	assert.deepEqual(plan.boost.chips.map((chip) => chip.name), ["covetousness"])
	assert.equal(plan.boost.tpGain, 2)
	const cell = plan.boost.cells[0]
	assert.ok(cell !== null && w.enemies.every((enemy) => inX2(cell, enemy)), `case visée (${cell?.x},${cell?.y}) : les deux ennemis dans sa zone`)
	assert.ok(Math.abs(cell.x - plan.shotCell.x) + Math.abs(cell.y - plan.shotCell.y) <= 8, "à portée de la case de tir")
})

test("gain above the cost (three enemies in one X): a variant of the candidate loop, 3 TP spent this turn", () => {
	// Ennemis en (8,4), (9,5), (10,6) : la zone X 2 visée en (9,5) les couvre tous, +3 PT pour 2. Arme à 4 PT, 7 PT : 1 tir sans elle ; avec,
	// 7 − 2 + 3 = 8 PT : 2 tirs dès ce tour (une option relue à moins de PT ne le pourrait pas), et 10 PT au tour suivant.
	const w = world({ foes: [[8, 4], [9, 5], [10, 6]], tp: 7 })
	const best = run(w).result.best
	assert.deepEqual(cast(best.steps[0]), ["covetousness 3"])
	assert.equal(best.steps[0].combo.tp, 8, "deux tirs à 8 PT")
	assert.equal(best.steps[0].plan.variant.aim?.gain, 3, "variante du gain 3")
	assert.equal(best.steps[1].plan.state.tp, 10)
	const plan = planWithBook(w.me, w.context, w.profile, {})
	assert.equal(plan.weaponShots, 2)
	const cell = plan.boost.cells[0]
	assert.ok(cell !== null && w.enemies.every((enemy) => inX2(cell, enemy)), `case visée (${cell?.x},${cell?.y}) : les trois ennemis dans sa zone`)
})

test("one enemy (or two no X can cover together): no aimed candidate is built, same steps and work units as without the chip", () => {
	// Cost bound: one target returns 2 TP for 2 over the effect (one TP less now, one more next turn). Even where that shift would pay (gun at
	// 5 TP, 9 TP: one shot either way, then 10 TP next turn: two shots), nothing aimed is built, and the search does exactly the same work.
	const cases = [
		{ foes: [[8, 5]], cost: 5, tp: 9 }, { foes: [[8, 5]], cost: 4, tp: 10 }, { foes: [[7, 4]], cost: 5, tp: 10, at: [6, 3] },
		// (8,4) et (9,4) : écart (1, 0), aucune zone X ne couvre deux cases de parités différentes.
		{ foes: [[8, 4], [9, 4]], cost: 5, tp: 9 }
	]
	for (const setup of cases) {
		const label = JSON.stringify(setup)
		const plain = run(world({ ...setup, chips: [] }))
		const aimed = run(world(setup))
		assert.ok(aimed.trace.candidates.every((step) => !isAimed(step)), `${label} : aucun lancer visé candidat`)
		assert.ok(aimed.result.beam.every((node) => node.steps.every((step) => !isAimed(step))), `${label} : ni aux tours simulés`)
		const read = (steps) => steps.map((step) => `${step.key} ${step.score}`)
		assert.deepEqual(read(aimed.trace.candidates), read(plain.trace.candidates), `${label} : mêmes candidats`)
		assert.equal(aimed.work, plain.work, `${label} : mêmes unités de travail`)
		assert.equal(aimed.result.best.score, plain.result.best.score)
		assert.deepEqual(variantsOf(world(setup)), [0], `${label} : aucune variante visée`)
		assert.equal(catalogFor(world(setup).me, world(setup).enemies).book.maxTp, catalogFor(world({ ...setup, chips: [] }).me).book.maxTp,
			`${label} : plafond du livre inchangé`)
	}
})

test("book ceiling (cost bound): a ready aimed boost raises it to the exact need (no rounding to 5), then it is kept", () => {
	// 10 PT : livre à 10. Deux ennemis qu'une zone X couvre : +2 PT possibles, livre reconstruit à 12 (pas 15), gardé ensuite comme un autre.
	const w = world({ foes: [[8, 4], [9, 5]] })
	assert.equal(catalogFor(w.me, []).book.maxTp, 10)
	const raised = catalogFor(w.me, w.enemies).book
	assert.equal(raised.maxTp, 12, "PT du tour + gain visé, sans arrondi")
	assert.equal(catalogFor(w.me, [w.enemies[0]]).book, raised, "un livre gardé ne redescend pas")
	// Puce en recharge : aucun lancer possible ce tour, rien ne relève le livre.
	const recharging = world({ foes: [[8, 4], [9, 5]], chips: [covetousness({ currentCooldown: 1 })] })
	assert.equal(catalogFor(recharging.me, recharging.enemies).book.maxTp, 10)
})

test("the caster is never counted: two enemies with me inside the zone give 2 TP, not 3; one enemy and me give nothing", async () => {
	const { aimedCastFrom } = await import("../dist/Classes/Plannification/BeamAimedBoost.js")
	// Moi en (7,3), ennemis en (8,4) et (9,5) : la zone X 2 visée en (8,4) couvre nous trois.
	const w = world({ foes: [[8, 4], [9, 5]], at: [7, 3] })
	const aimed = catalogFor(w.me).aimed[0]
	assert.equal(aimed.stat, "tp")
	const env = { cellAt: (x, y) => w.cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	assert.equal(aimedCastFrom(env, stateOf(w), aimed, w.me.cell, 7, 3).gain, 2)
	assert.deepEqual(variantsOf(w), [0], "gain 2 pour 2 PT : aucune variante (moi compté : gain 3, une variante)")
	const best = run(w).result
	assert.ok(best.beam.every((node) => node.steps.every((step) => step.boosts.every((boost) => boost.gain !== 3))))
	// Un seul ennemi en (8,4), moi en (7,3) dans sa zone : 1 PT, pas construit (moi compté : 2 PT, une option).
	const alone = world({ foes: [[8, 4]], at: [7, 3] })
	assert.equal(aimedCastFrom(env, stateOf(alone), catalogFor(alone.me).aimed[0], alone.me.cell, 7, 3), null)
	assert.ok(run(alone).trace.candidates.every((step) => !isAimed(step)))
})

test("aimed cast is exact: range from the shot cell, line of sight", async () => {
	const { aimedCastFrom } = await import("../dist/Classes/Plannification/BeamAimedBoost.js")
	const w = world({ foes: [[8, 4], [9, 5]] })
	const aimed = catalogFor(w.me).aimed[0]
	const state = stateOf(w)
	const env = { cellAt: (x, y) => w.cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const at = (x, y, sight = env) => aimedCastFrom(sight, state, aimed, w.cells.get(`${x},${y}`), x, y)
	assert.equal(at(2, 5).gain, 2, "(8,4) à 7 de (2,5) : les deux ennemis")
	assert.equal(at(0, 10), null, "(0,10) : aucune case visée utile à portée 8")
	assert.equal(at(0, 6), null, "(0,6) : la case (6,6) ne couvre que (8,4) (1 PT, pas construit) ; celles qui couvrent les deux sont à 10")
	// Vue coupée vers les cases qui touchent les deux ennemis ((7,3), (8,4), (9,5), (10,6)) : rien.
	const both = new Set(["7,3", "8,4", "9,5", "10,6"])
	assert.equal(at(2, 5, { ...env, lineOfSight: (from, to) => !both.has(`${to.x},${to.y}`) }), null)
})

test("gain at most the cost: no variant, the candidate loop pays nothing, one option per refined step with exact TP", () => {
	assert.deepEqual(variantsOf(world({ foes: [[8, 4], [9, 5]] })), [0], "gain 2 pour 2 PT : aucune variante")
	assert.deepEqual(variantsOf(world({ foes: [[8, 4], [9, 5], [10, 6]] })), [0, 3], "gain 3 pour 2 PT : sa seule variante")
	// Deux ennemis en X, 13 PT (plafond du livre 15 avec ou sans la puce), un seul tour lu : les mêmes étapes que sans la puce (clés, scores),
	// plus les options du raffinement, toutes à +2 PT.
	const foes = [[8, 4], [9, 5]]
	const plain = run(world({ foes, chips: [], tp: 13 }), { depth: 1 })
	const aimed = run(world({ foes, tp: 13 }), { depth: 1 })
	const options = aimed.trace.candidates.filter(isAimed)
	assert.ok(options.length > 0)
	const read = (steps) => steps.map((step) => `${step.key} ${step.score}`)
	assert.deepEqual(read(aimed.trace.candidates.filter((step) => !isAimed(step))), read(plain.trace.candidates))
	for (const step of options) {
		assert.ok(step.boosts[0].gain === 2 && step.plan.variant.aim === undefined, "option à +2 PT, pas variante")
		// 13 − 2 + 2 PT : le combo tient, l'option est l'étape de son groupe (mêmes cases, même score) plus le lancer.
		const base = plain.trace.candidates.find((other) => other.shotCell.id === step.shotCell.id && other.finalCell.id === step.finalCell.id &&
			other.score === step.score && other.tpUsed + 2 === step.tpUsed)
		assert.ok(base !== undefined, `étape de base de ${step.key} : mêmes actions, 2 PT de plus`)
		assert.match(step.key, /:B\d+$/, "groupe d'actions propre")
	}
})

test("aimed MP (precipitation): cast from my start cell on a cell whose zone holds the enemy, 1 MP with a single target", () => {
	// Arme portée 4 à 4 PT, ennemi immobile en (10,5), moi en (2,5) à 3 PM : (5,5) est à 5, pas de tir. Précipitation (3 PT) lancée de (2,5)
	// sur une case de sa portée dont la zone X 2 couvre l'ennemi : +1 PM, (6,5) à 4, un tir à 7 PT. Ses PM ne se comparent pas à son coût en PT :
	// aucune borne, une cible suffit, le score juge.
	const w = world({ foes: [[10, 5]], chips: [precipitation()], cost: 4, range: 4 })
	const best = run(w).result.best
	assert.deepEqual(cast(best.steps[0]), ["precipitation 1"])
	assert.ok(best.steps[0].outcome.damage > 0, "un tir dès ce tour")
	const plan = planWithBook(w.me, w.context, w.profile, {})
	assert.equal(plan.mpBoost.chip.name, "precipitation")
	assert.equal(plan.mpBoost.gain, 1)
	const cell = plan.mpBoost.cell
	assert.ok(cell !== undefined && inX2(cell, w.enemies[0]), `case visée (${cell?.x},${cell?.y}) : l'ennemi dans sa zone`)
	assert.ok(Math.abs(cell.x - 2) + Math.abs(cell.y - 5) <= 8, "à portée de ma case de départ")
})
