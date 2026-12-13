import assert from "node:assert/strict"
import test from "node:test"

// Duel (`BookStandoff.ts`) : le facteur du danger (`riskScale`, × 0 dès le 2e tour de duel) n'est offert qu'à une étape qui inflige des dégâts
// (`duelRiskOf`). Combats de Kassbi (version 69) au risque × 0 : 55778590 T26 (saut, 36,9 dégâts pour 618,6 de danger) et 55778659 T21 (saut
// et invocation, 0 dégât pour 651,5 de danger). Avant : tout le danger exposé de toute étape × `riskScale`, sans dégâts compris.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { duelRiskOf, DUEL_RISK_PROPORTIONAL } = await import("../dist/Classes/Plannification/BookStandoff.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const RISK_FREE_DUEL = { active: true, accept: 1.5, riskScale: 0, beyond: 2 }
const HALF_DUEL = { active: true, accept: 1.25, riskScale: 0.5, beyond: 0 }

/** Monde 25 x 11 sans obstacle : moi (300 PV, pistolet 20 dégâts, portée 1 à 6), un ennemi immobile ; `danger(cell)` de chaque case. */
function world({ me: at = [2, 5], mp = 3, enemy = [20, 5], danger = () => 0 } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = { id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1,
		features: [{ type: 1, minValue: 20, maxValue: 20, turns: 0, targets: 31, modifiers: 0 }] }
	const me = { id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips: [], effects: [], launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foe = { id: 2, name: "enemy", life: 1000, maxLife: 1000, mp: 0, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [], absoluteShield: 0,
		relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${enemy[0]},${enemy[1]}`) }
	foe.cell.entity = foe
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [foe], getNearestEnemy: () => foe, getEnemies: () => [foe], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: danger(cell), breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSight: 0, lineOfSightCalls: 0 })
	return { me, context: { reachable, threat }, profile: new LeekProfile() }
}

/** Candidats du tour 1, tous construits en étape (`everyCandidate`), par clé. */
function candidates(make, standoff, extra = {}) {
	const w = make()
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, everyCandidate: true, ...(standoff === null ? {} : { standoff }), ...extra })
	return { run, byKey: new Map(run.trace.candidates.map((step) => [step.key, step])) }
}

// Ennemi hors de portée (18 cases) : aucun tir possible ; danger 150 (la moitié de mes PV : non mortel) dès 3 pas vers lui.
const outOfReach = () => world({ danger: (cell) => cell.x >= 5 ? 150 : 0 })
// Ennemi à portée du pistolet (6 cases) depuis quelques cases dangereuses, danger 150 dès 2 pas vers lui : tirs et étapes sans tir sur ces cases.
const inReach = () => world({ me: [1, 5], mp: 4, enemy: [10, 5], danger: (cell) => cell.x >= 3 ? 150 : 0 })

test("duel risk rule: STRICT is the shipped variant; a step without damage keeps its whole danger, a step that hits takes the duel factor", () => {
	assert.equal(DUEL_RISK_PROPORTIONAL, false, "the shipped variant is STRICT")
	for (const scale of [0, 0.5]) {
		assert.equal(duelRiskOf(scale, 651.5, 0), 1, `55778659 T21 shape: 0 damage for 651.5 of danger, factor 1 at risk x${scale}`)
		assert.equal(duelRiskOf(scale, 618.6, 36.9), scale, `55778590 T26 shape: any damage takes the duel factor x${scale}`)
		assert.equal(duelRiskOf(scale, 100, 500), scale)
	}
})

test("duel risk rule, PROPORTIONAL variant: the danger the duel takes off never exceeds the step's damage, max(exposed x scale, exposed - damage)", () => {
	const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} vs ${expected}`)
	for (const [scale, exposed, damage] of [[0, 618.6, 36.9], [0, 651.5, 0], [0.5, 100, 80], [0.5, 100, 20], [0, 100, 100], [0, 100, 250], [0.5, 0, 10]]) {
		const judged = exposed * duelRiskOf(scale, exposed, damage, true)
		near(judged, Math.max(exposed * scale, exposed - damage), `x${scale}, exposed ${exposed}, damage ${damage}`)
		assert.ok(exposed - judged <= damage + 1e-9, "taken off at most the damage")
	}
	near(618.6 * duelRiskOf(0, 618.6, 36.9, true), 581.7, "55778590 T26: 36.9 damage take 36.9 of danger off, not 618.6")
	assert.equal(duelRiskOf(0, 651.5, 0, true), 1, "STRICT is the case damage = 0")
})

test("duel at risk x0: a turn without any shot pays its danger as out of duel (same scores, same decision: no free walk into 150 of danger)", () => {
	const plain = candidates(outOfReach, null)
	const duel = candidates(outOfReach, RISK_FREE_DUEL)
	assert.equal(plain.byKey.size, duel.byKey.size)
	let dangerous = 0
	for (const [key, step] of duel.byKey) {
		assert.equal(step.outcome.damage, 0, key)
		assert.equal(step.score, plain.byKey.get(key).score, `${key} (danger ${step.danger}): same score in duel and out of duel`)
		if (step.danger > 0) dangerous++
	}
	assert.ok(dangerous > 0, "some candidates end on the dangerous cells")
	const best = (run) => run.result.best.steps[0]
	assert.equal(best(duel.run).key, best(plain.run).key, "same decision in duel")
	assert.equal(best(duel.run).danger, 0, `the turn stays out of the danger (before: free walk into it, ${best(duel.run).key})`)
})

test("duel: a step that hits keeps the duel discount on its danger (x0: nothing; x0.5: half), a step without a shot does not", () => {
	const plain = candidates(inReach, null)
	for (const standoff of [RISK_FREE_DUEL, HALF_DUEL]) {
		const duel = candidates(inReach, standoff)
		let hits = 0
		let idle = 0
		for (const [key, step] of duel.byKey) {
			const out = plain.byKey.get(key)
			if (step.danger === 0 || step.lethal || out.lethal) continue
			if (step.outcome.damage > 0) {
				hits++
				assert.ok(step.score > out.score, `${key} x${standoff.riskScale}: hits, the duel discounts its danger (${step.score} > ${out.score})`)
			} else {
				idle++
				assert.equal(step.score, out.score, `${key} x${standoff.riskScale}: no damage, whole danger`)
			}
		}
		assert.ok(hits > 0 && idle > 0, `x${standoff.riskScale}: ${hits} shots and ${idle} steps without a shot on dangerous cells`)
	}
})

test("duel: the pruned scoring of the played turn reads the same rule as the built steps (same best, beam and work)", () => {
	for (const make of [outOfReach, inReach]) for (const standoff of [RISK_FREE_DUEL, HALF_DUEL]) {
		const full = candidates(make, standoff, { depth: 2, deepen: true }).run
		const w = make()
		const pruned = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, standoff })
		const sig = (run) => [run.result.depth, run.work, run.result.beam.map((node) => `${node.key}=${node.score}`)]
		assert.deepEqual(sig(pruned), sig(full), `x${standoff.riskScale}`)
	}
})
