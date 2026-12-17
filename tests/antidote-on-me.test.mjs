import assert from "node:assert/strict"
import test from "node:test"

// Fiche 201 : une puce dont un effet `ANTIDOTE` (23, moteur `EffectAntidote` : `Entity.clearPoisons`, tous les poisons de la cible, au lancer)
// m'atteint est un soutien lancé sur moi (`BookCatalog.supportOf`, `SupportItem.cleanses`), proposé quand un poison est sur moi. Son gain au score
// est la perte sûre qu'il évite, comptée comme la fiche 196 la lit (poison posé sur moi au tour réel, ticks de ses lanceurs vivants, au prix
// d'une perte sûre `sureLoss`) ; la limite létale et mes PV simulés ne portent plus ce poison. Le soin sur la durée déjà posé sur moi au tour
// réel est lu (`BookEntities.myHealingOf`) : il passe à mes PV simulés, et son tick couvre un poison qui le suit dans la liste des effets
// (moteur `Entity.startTurn` : ticks dans l'ordre de la liste). Combat 55583849 T2 : `antidote-fight-55583849.test.mjs`.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
const { poisonDueOf, purgedState } = await import("../dist/Classes/Plannification/BeamFacts.js")
const { myHealingOf, myPoisonOf } = await import("../dist/Classes/Plannification/BookEntities.js")
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { catalogFor, resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { supportSubsets } = await import("../dist/Classes/Plannification/BeamVariants.js")
const { DEFAULT_PLAN_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} (expected ${expected})`)

const feature = (type, min, max, turns = 0, targets = 31) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers: 0 })
const gun = () => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: true, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
const chip = (id, name, cost, cooldown, features) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: true, launchType: 7, maxUses: -1, area: 1, features })
// Antidote officiel (puce 110, `chip/get-all`) : ANTIDOTE 100 puis soin 25 + jet × 10, cibles 30 (alliés, lanceur, poireaux, invocations).
const antidote = () => chip(110, "antidote", 3, 4, [feature(23, 100, 100, 0, 30), feature(2, 25, 35, 0, 30)])
// Puce générique qui ne fait que retirer les poisons (aucun soin) : son gain est la seule perte sûre évitée.
const cleanser = () => chip(120, "cleanser", 2, 4, [feature(23, 100, 100, 0, 30)])
// Réduction d'effets (Libération, 40 %) : lancée sur moi, elle réduit mes poisons de 40 % (et mes boosts : proposée sans boost à perdre).
const liberation = () => chip(34, "liberation", 5, 5, [feature(9, 40, 40)])

function world({ life, enemies, effects, chips = [] }) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = gun()
	const me = { id: 1, name: "me", level: 25, life, maxLife: 400, mp: 3, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects, launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp], i) => {
		const foe = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: 1000, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }
		foe.cell.entity = foe
		return foe
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes,
		getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const flat = enemies.reduce((sum, enemy) => sum + enemy[3], 0)
	const parts = (cell) => foes.map((foe, i) => ({ enemyId: foe.id, name: foe.name, damage: enemies[i][3], shotCell: cell, weapon: null, weaponShots: 0,
		chips: [], swapTp: 0, boostTp: 0, strengthGain: 0, tpGain: 0 }))
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: flat, breakdown: parts(cell) }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSight: 0, lineOfSightCalls: 0 })
	return { me, context: { reachable, threat }, profile: new LeekProfile() }
}

const cleanses = (step) => step.supports.some((support) => support.chip.name === "antidote" || support.chip.name === "cleanser")

test("catalog: a chip whose ANTIDOTE effect reaches me is a support that cleanses; a reduction of effects reduces my poisons", () => {
	const w = world({ life: 200, enemies: [[10, 5, 1000, 0]], effects: [], chips: [antidote(), cleanser(), liberation()] })
	const all = catalogFor(w.me).supports
	assert.deepEqual(all.map((support) => [support.chip.name, support.cleanses, support.purges]),
		[["antidote", true, undefined], ["cleanser", true, undefined], ["liberation", false, 0.4]],
		"avant le 17 décembre 2026 : la Libération n'était pas un soutien lancé sur moi")
	const supports = all.filter((support) => support.purges === undefined)
	near(supports[0].heal, 30, "the antidote heal, read like any heal (25 + jet x 10)")
	assert.equal(supports[1].heal, 0)
	// Proposée seulement contre un poison posé au tour réel (perte sûre) : ni sans poison, ni contre celui du plan d'un ennemi à une phase simulée.
	const catalog = { supports, chipIndex: new Map(supports.map((support, i) => [support.chip, i])) }
	const env = { catalog, supportAllowed: () => ({ heal: true, shield: true, life: true }) }
	const offered = (poison) => supportSubsets(env, { cooldowns: [0, 0], ...(poison === undefined ? {} : { poison }) }, 10)
	assert.deepEqual(offered(undefined), [], "not a plain heal, even at missing PV (as before this change)")
	assert.deepEqual(offered([{ enemyId: 2, ticks: [40] }]), [])
	assert.deepEqual(offered([{ enemyId: 2, ticks: [40], posed: true }]).map((subset) => subset.map((support) => support.chip.name)),
		[["antidote"], ["cleanser"], ["antidote", "cleanser"]])
})

test("played turn: the antidote takes off the poison that makes every other step lethal; its turn 2 no longer carries it", () => {
	// 200 PV, danger 150 partout, 80 de poison posé (2 tours) : limite 120 ≤ 150 sans antidote ; l'antidote le retire, limite 200 + soin.
	const w = world({ life: 200, enemies: [[10, 5, 1000, 150]], effects: [{ type: 13, value: 80, turns: 2, caster: 2 }], chips: [antidote()] })
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, everyCandidate: true })
	const steps = run.trace.candidates
	assert.ok(steps.some(cleanses), "the antidote is a candidate of the played turn")
	for (const step of steps) {
		assert.equal(step.lethal, !cleanses(step), step.key)
		assert.equal(step.poison, cleanses(step) ? undefined : 80, step.key)
	}
	const best = run.result.best
	assert.ok(cleanses(best.steps[0]), `chosen: ${best.steps[0].key}`)
	assert.equal(best.steps[1].poison, undefined, "the poison removed by the antidote no longer falls before my turn 3")
})

test("gain: the sure loss the cleanse spares, each tick paid by the turn it falls in, priced like my own shots on me", () => {
	// 300 PV, danger 60 (jamais mortel), 40 de poison sur 2 tours : la puce sans soin épargne au tour joué le tick qui tombe avant mon tour 2 (40),
	// au prix d'une perte sûre ; même combo (2 tirs). Fiche 204 (avant : 40 + 40 crédités au lancer, fiche 201) : chaque tick est une perte sûre
	// du tour où il tombe ; le 2e est payé par le tour simulé 2 de l'enchaînement qui ne l'a pas retiré.
	const w = world({ life: 300, enemies: [[10, 5, 1000, 60]], effects: [{ type: 13, value: 40, turns: 2, caster: 2 }], chips: [cleanser()] })
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, everyCandidate: true })
	const steps = run.trace.candidates
	const cleansed = steps.filter(cleanses)
	assert.ok(cleansed.length > 0)
	let pairs = 0
	for (const step of cleansed) {
		const twin = steps.find((other) => other.supports.length === 0 && other.finalCell === step.finalCell && other.shotCell === step.shotCell &&
			other.combo.items.join() === step.combo.items.join())
		if (twin === undefined) continue
		pairs++
		near(step.score - twin.score, DEFAULT_PLAN_WEIGHTS.defense * 40, `${step.key} against ${twin.key}`)
	}
	assert.ok(pairs > 0, "a cleansed step and its twin without support")
	// Tour simulé 2 : le 2e tick tombe avant mon tour 3 ; il ne coûte rien si l'antidote a été lancé à l'un des deux tours.
	const chains = run.result.beam.filter((node) => node.steps.length > 1)
	assert.ok(chains.length > 0)
	for (const node of chains) {
		const [first, second] = node.steps
		assert.equal(second.poisonLoss, cleanses(first) || cleanses(second) ? undefined : 40, node.key)
	}
	// Mon poison posé tombe avec son lanceur : un poison d'un lanceur inconnu (-1) reste.
	assert.equal(poisonDueOf({ poison: [{ enemyId: 2, ticks: [40, 40], posed: true }] }, [2]), 0)
})

test("order of the ticks: a heal over time posed before a poison covers it at the start of my turn, one posed after does not", () => {
	const heal = { type: 2, value: 30, turns: 2, caster: 1 }
	const poison = { type: 13, value: 80, turns: 2, caster: 2 }
	// Moteur (`Entity.startTurn`) : chaque effet périodique tick dans l'ordre de `effects` ; un poison me tue si mes PV tombent à 0 à son tick.
	assert.deepEqual(myHealingOf([heal, poison, { type: 2, value: 50, turns: 0, caster: 1 }]), [30, 30])
	assert.equal(myHealingOf([poison]), undefined)
	assert.deepEqual(myPoisonOf([heal, poison], 0), [{ enemyId: 2, ticks: [80, 80], posed: true, cover: [30, 30] }])
	assert.deepEqual(myPoisonOf([poison, heal], 0), [{ enemyId: 2, ticks: [80, 80], posed: true }])
	assert.equal(poisonDueOf({ poison: myPoisonOf([heal, poison], 0) }, []), 50)
	assert.equal(poisonDueOf({ poison: myPoisonOf([poison, heal], 0) }, []), 80)
	// Deux poisons, le soin entre eux : 30 couvre le second seulement ; mortel dès le premier si mes PV ne passent pas 50.
	const two = myPoisonOf([{ type: 13, value: 50, turns: 1, caster: 3 }, heal, poison], 0)
	assert.equal(poisonDueOf({ poison: two }, []), 100, "max(50, 50 + 80 - 30)")
	assert.equal(poisonDueOf({ poison: two }, [3]), 50, "the first poison's caster dead: 80 - 30")
	// Faisceau : la limite létale du tour joué perd le poison net de ce que couvre le soin qui le précède.
	const limitOf = (effects) => {
		const w = world({ life: 300, enemies: [[10, 5, 1000, 60]], effects })
		return planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 }).result.best
	}
	const bare = limitOf([])
	const covered = limitOf([heal, poison])
	const uncovered = limitOf([poison, heal])
	assert.equal(covered.steps[0].poison, 50)
	assert.equal(uncovered.steps[0].poison, 80)
	near(bare.steps[0].limit - covered.steps[0].limit, 50, "turn 1 limit, heal first")
	near(bare.steps[0].limit - uncovered.steps[0].limit, 80, "turn 1 limit, poison first")
	// Soin sur la durée seul, posé au tour réel : il me rend 30 PV au début de mon tour 2 (avant : non lu), la limite du tour 2 les porte.
	const healed = limitOf([heal])
	assert.equal(healed.key, bare.key)
	near(healed.steps[1].limit - bare.steps[1].limit, 30, "turn 2 limit: the heal posed at the real turn")
})

test("liberation on me: offered against a posed poison only without a boost or shield to lose; it lets 60 % of the poison fall", () => {
	// Proposée (fiche du 17 décembre 2026) : poison posé sur moi au tour réel, ni boost positif (l'agilité du Saut reste permise), ni bouclier,
	// ni soin sur la durée ; sinon elle réduirait aussi ce que le modèle ne compte pas.
	const w = world({ life: 200, enemies: [[10, 5, 1000, 0]], effects: [], chips: [liberation()] })
	const supports = catalogFor(w.me).supports
	const catalog = { supports, chipIndex: new Map(supports.map((support, i) => [support.chip, i])) }
	const env = { catalog, supportAllowed: () => ({ heal: true, shield: true, life: true }) }
	const posed = [{ enemyId: 2, ticks: [40], posed: true }]
	const offered = (state) => supportSubsets(env, { cooldowns: [0], buffs: [], shields: [], ...state }, 10).length
	assert.equal(offered({}), 0, "no poison on me")
	assert.equal(offered({ poison: posed }), 1)
	assert.equal(offered({ poison: posed, buffs: [{ stat: "agility", value: 100, turns: 1 }] }), 1, "the agility of a jump")
	assert.equal(offered({ poison: posed, buffs: [{ stat: "strength", value: 150, turns: 2 }] }), 0, "a steroid on me")
	assert.equal(offered({ poison: posed, shields: [{ absolute: 20, relative: 0, turns: 2 }] }), 0, "a shield on me")
	assert.equal(offered({ poison: posed, healing: [30] }), 0, "a heal over time on me")
	assert.equal(purgedState({ poison: [{ enemyId: 2, ticks: [80, 50], posed: true }] }, supports).poison[0].ticks.join(), "48,30")
	// Faisceau : 200 PV, danger 150, 80 de poison posé (2 tours) : sans elle, la limite 120 ≤ 150 rend tout mortel ; avec elle, 48 tombent.
	const v = world({ life: 200, enemies: [[10, 5, 1000, 150]], effects: [{ type: 13, value: 80, turns: 2, caster: 2 }], chips: [liberation()] })
	const run = planBeam(v.me, v.context, v.profile, { deepen: true, depth: 2, everyCandidate: true })
	const purging = (step) => step.supports.some((support) => support.chip.name === "liberation")
	const steps = run.trace.candidates
	assert.ok(steps.some(purging), "the liberation on me is a candidate of the played turn")
	for (const step of steps) if (purging(step)) assert.equal(step.poison, 48, step.key)
	const best = run.result.best
	assert.ok(purging(best.steps[0]), `chosen: ${best.steps[0].key}`)
})
