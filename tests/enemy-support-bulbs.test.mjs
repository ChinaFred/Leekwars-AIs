import assert from "node:assert/strict"
import test from "node:test"

// Fiche 160 : un bulbe ennemi qui n'a jamais pu me toucher mais qui a lancé un effet encore actif sur une cible (bouclier, boost) entre dans
// l'état du livre ; sa mort retire ses effets de leurs porteurs (moteur `Entity.die`). Ses PV retirés comptent, sans crédit propre. Un bulbe
// sans tel effet reste hors de l'état (garde-fou d'origine : 1 776 dégâts sur des bulbes inoffensifs avant le filtre).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
globalThis.Bulb = class Bulb {}
const { planBeam, planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { penalizeFleeNoShot } = await import("../dist/Classes/Plannification/BookBeam.js")
const { supportBulbsOf, supportLine } = await import("../dist/Classes/Plannification/BookSupportBulbs.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const gun = () => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
/** Puce à dégâts sans recharge : 90 dégâts, 5 PT, deux lancers par tour, portée 1 à 8. */
const blast = () => ({ id: 30, name: "blast", cost: 5, cooldown: 0, currentCooldown: 0, minRange: 1, maxRange: 8, needsLos: false, launchType: 7, maxUses: 2,
	area: 1, features: [feature(1, 90, 90)] })

/**
 * Grille ouverte 25 x 11, moi en (6,5) ; `leek` : le poireau ennemi `[x, y, PV]` (id 2) ; `bulbs` : ses bulbes `[x, y, PV]` (ids 3, 4...),
 * invoqués par lui (`summoner`), qui ne m'ont jamais touché (`hitMe` absent).
 */
function world({ tp = 10, mp = 0, chips = [blast()], leek = [12, 5, 1000], bulbs = [], threats = () => [] } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = gun()
	const me = { id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp, tp, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects: [], launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const entity = (id, name, [x, y, hp], extra = {}) => {
		const enemy = { id, name, life: hp, maxLife: hp, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [], absoluteShield: 0, relativeShield: 0,
			effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`), ...extra }
		enemy.cell.entity = enemy
		return enemy
	}
	const owner = entity(2, "leek", leek, { summoner: null })
	const summons = bulbs.map((at, i) => Object.setPrototypeOf(entity(3 + i, `bulb${i}`, at, { summoned: true, summoner: owner }), Bulb.prototype))
	const foes = [owner, ...summons]
	globalThis.Fight = { turn: 5, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 5)
	const threat = new ThreatMap(me.id, 5, new Map([...reachable.entries()].map(({ cell, cost }) => {
		const breakdown = threats(cell).map(([enemyId, damage]) => ({ enemyId, name: `#${enemyId}`, damage }))
		return [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: breakdown.reduce((sum, part) => sum + part.damage, 0), breakdown }]
	})),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, owner, bulbs: summons, profile: new LeekProfile(), context: { reachable, threat } }
}

/** Bouclier absolu `value` posé sur `carrier` par `caster` (objet, comme `getEffects`), `turns` tours restants. */
const shieldBy = (carrier, caster, value, item, turns = 5) => {
	carrier.effects.push({ type: Effect.ABSOLUTE_SHIELD, value, caster, turns, item, critical: false, target: carrier, modifiers: 0 })
	carrier.absoluteShield += value
}

test("support bulb (fight 55082504, Guirum): 17 of the leek's 73 absolute shield come from a bulb killable this turn, the book kills it", () => {
	const w = world({ bulbs: [[9, 5, 30]] })
	shieldBy(w.owner, w.owner, 56, 100)
	shieldBy(w.owner, w.bulbs[0], 17, 101)
	const run = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true })
	assert.deepEqual(run.targets.map((enemy) => enemy.id), [2, 3], "the support bulb enters the state")
	const first = run.result.best.steps[0]
	// Tour 1 : blast sur le bulbe (90 ≥ 30 PV), puis blast sur le poireau sous 56 au lieu de 73 (34 nets au lieu de 17).
	assert.equal(first.target.enemy.id, 3, "the bulb is killed this turn")
	assert.ok(first.outcome.kills)
	assert.equal(first.follow?.target.enemy.id, 2, "then the leek, without the bulb's shield")
	assert.ok(Math.abs(first.follow.net - 34) < 1e-9, `${first.follow.net}`)
	// Tour 2 : le bouclier du bulbe mort ne revient pas, deux blasts à 34.
	assert.ok(Math.abs(run.result.best.steps[1].outcome.damage - 68) < 1e-9, `${run.result.best.steps[1].outcome.damage}`)
	// Sa mort ne crédite pas ses PV : seules les PV retirées au poireau comptent en dégâts.
	assert.ok(Math.abs(first.outcome.damage - 34) < 1e-9, `${first.outcome.damage}`)
})

test("guardrail: a 30 HP bulb that cast nothing, killable, next to a 1000 HP leek stays out of the state; the target stays the leek", () => {
	const w = world({ bulbs: [[9, 5, 30]] })
	assert.deepEqual(planBeam(w.me, w.context, w.profile, { depth: 1 }).targets.map((enemy) => enemy.id), [2])
	assert.equal(planWithBook(w.me, w.context, w.profile, { depth: 1 }).target.id, 2)
	// Un effet sans valeur lue par le faisceau (poison sur moi, soin), ou expiré, ne fait pas un bulbe de soutien.
	const other = world({ bulbs: [[9, 5, 30]] })
	other.owner.effects.push({ type: Effect.HEAL, value: 40, caster: other.bulbs[0], turns: 2, item: 7 })
	other.owner.effects.push({ type: Effect.ABSOLUTE_SHIELD, value: 20, caster: other.bulbs[0], turns: 0, item: 8 })
	assert.deepEqual(planBeam(other.me, other.context, other.profile, { depth: 1 }).targets.map((enemy) => enemy.id), [2])
})

test("victory: the last leek killable with a support bulb alive in the state, the step wins (the bulb dies with its summoner)", () => {
	const w = world({ leek: [12, 5, 30], bulbs: [[9, 5, 30]] })
	shieldBy(w.owner, w.bulbs[0], 10, 101)
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	assert.deepEqual(run.targets.map((enemy) => enemy.id), [2, 3])
	const first = run.result.best.steps[0]
	assert.equal(first.target.enemy.id, 2)
	assert.equal(first.outcome.won, true)
})

test("cap: one leek and four bulbs that never hit me, one of them a support, the book plays; four supports, the cap drops some", () => {
	const at = [[9, 5, 30], [9, 3, 30], [9, 7, 30], [10, 2, 30]]
	const one = world({ bulbs: at })
	shieldBy(one.owner, one.bulbs[1], 17, 101)
	const run = planBeam(one.me, one.context, one.profile, { depth: 1 })
	assert.ok(run !== null, "a beam, no `enemies bound`")
	assert.deepEqual(run.targets.map((enemy) => enemy.id), [2, 4])
	const all = world({ bulbs: [...at, [10, 8, 30]] })
	for (const bulb of all.bulbs) shieldBy(all.owner, bulb, 5, 101)
	const capped = planBeam(all.me, all.context, all.profile, { depth: 1 })
	assert.ok(capped !== null, "a beam, no `enemies bound`")
	assert.equal(capped.targets.length, 4)
	assert.equal(capped.targets[0].id, 2, "the leek is kept")
})

test("support bulbs read: shields and danger boosts cast by an excluded bulb whose summoner is a target leek; journal line", () => {
	const w = world({ bulbs: [[9, 5, 30], [9, 3, 30], [9, 7, 30]] })
	shieldBy(w.owner, w.bulbs[0], 17, 101)
	w.owner.effects.push({ type: Effect.BUFF_STRENGTH, value: 60, caster: w.bulbs[1].id, turns: 2, item: 9 })
	w.owner.effects.push({ type: Effect.BUFF_AGILITY, value: 60, caster: w.bulbs[2], turns: 2, item: 10 })
	const supports = supportBulbsOf([w.owner, ...w.bulbs], [w.owner], (enemy) => enemy.effects)
	assert.deepEqual(supports.map((support) => support.bulb.id), [3, 4], "agility is not a danger stat: the third bulb stays out")
	assert.deepEqual(supports[0].carriers.map(({ id, absolute, relative, boosts }) => ({ id, absolute, relative, boosts: boosts.length })),
		[{ id: 2, absolute: 17, relative: 0, boosts: 0 }])
	assert.deepEqual(supports[1].carriers[0].boosts, [{ item: -1, stat: "strength", value: 60, turns: 2, stacks: true }])
	// Invocateur hors des cibles : sa mort n'est pas sûre avec la victoire, le bulbe reste hors de l'état.
	w.bulbs[0].summoner = null
	assert.deepEqual(supportBulbsOf([w.owner, ...w.bulbs], [w.owner], (enemy) => enemy.effects).map((support) => support.bulb.id), [4])
	w.bulbs[0].summoner = w.owner
	const line = supportLine([w.owner, ...w.bulbs], [w.owner], new Map(supports.map((support) => [support.bulb.id, support])),
		new Map([[2, [{ id: 3, heal: 32.06 }]]]))
	assert.equal(line, "[Book] enemy bulbs: support bulb0 #3 (death: leek #2 shield 17/0, heal 32.1), bulb1 #4 (death: leek #2 strength 60); not targeted bulb2 #5")
})

test("support bulb boosts: its death shackles the carrier's danger stat for the phases they still cover (fiche 152 path at 100 %)", () => {
	// Le poireau frappe ma case pour 100 ; son bulbe lui a donné 60 de force pour 2 phases. Le tuer retire la force à la phase qui suit.
	const w = world({ bulbs: [[9, 5, 30]], threats: () => [[2, 100]] })
	w.owner.strength = 100
	w.owner.effects.push({ type: Effect.BUFF_STRENGTH, value: 60, caster: w.bulbs[0], turns: 2, item: 9 })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, everyCandidate: true })
	const onBulb = run.trace.candidates.find((step) => step.target?.enemy.id === 3 && step.outcome.kills && step.follow === null)
	const onLeek = run.trace.candidates.find((step) => step.target?.enemy.id === 2)
	assert.ok(onBulb && onLeek)
	assert.equal(onLeek.outcome.exposed, 100)
	assert.ok(onBulb.outcome.exposed < 100, `${onBulb.outcome.exposed}`)
})

test("flee penalty: a step that kills a support bulb is an action, not a flee without shot", () => {
	const step = (damage, kills, retreat) => ({ score: 10, lethal: false, retreat, supports: [], allyAid: null, summon: null, outcome: { damage, kills } })
	const sink = [step(50, false, false), step(0, true, true), step(0, false, true)]
	penalizeFleeNoShot(sink)
	assert.deepEqual(sink.map((entry) => entry.score), [10, 10, -40])
})

test("progress toward the leek: with nothing in range, the plan without shot aims at the leek, not at the nearer support bulb", () => {
	const w = world({ mp: 2, chips: [], leek: [22, 5, 1000], bulbs: [[14, 5, 30]] })
	shieldBy(w.owner, w.bulbs[0], 17, 101)
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 1 })
	assert.equal(plan.target.id, 2)
})
