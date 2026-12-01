import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { tablesFrom } from "../scripts/bench/items.mjs"

// Fiche 142 : un seul lecteur de soin, de vie et de protection, aux formules du moteur (leek-wars-generator : `EffectHeal`, `EffectVitality`,
// `EffectRelativeShield`, `EffectAbsoluteShield`). Items de la table officielle du jeu (`chip/get-all`) : ceux du combat 55183452
// (`data/items-55183452.json`) et Mur, Armure-vie (armoring) recopiés ci-dessous. Constantes d'effet officielles (`constant/get-all`).
globalThis.Effect = {
	DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, DEBUFF: 9,
	POISON: 13, SUMMON: 14, VULNERABILITY: 26, ABSOLUTE_VULNERABILITY: 27, LIFE_DAMAGE: 28, RAW_BUFF_MP: 31, RAW_BUFF_TP: 32,
	RAW_BUFF_STRENGTH: 38, RAW_BUFF_AGILITY: 41, RAW_BUFF_RESISTANCE: 42, RAW_BUFF_WISDOM: 44, RAW_BUFF_POWER: 52
}
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { healModelOf } = await import("../dist/Classes/Context/HealModel.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const raw = JSON.parse(readFileSync(new URL("./data/items-55183452.json", import.meta.url), "utf8"))
Object.assign(raw.chips.chips, {
	23: { id: 23, name: "wall", level: 18, min_range: 0, max_range: 3, launch_type: 7, cost: 3, area: 1, cooldown: 3, los: true, max_uses: -1, template: 21,
		effects: [{ id: 5, value1: 4, value2: 1, turns: 2, targets: 30, modifiers: 0 }] },
	67: { id: 67, name: "armoring", level: 68, min_range: 0, max_range: 3, launch_type: 7, cost: 5, area: 1, cooldown: 5, los: true, max_uses: -1, template: 38,
		effects: [{ id: 12, value1: 25, value2: 5, turns: 0, targets: 31, modifiers: 0 }] }
})
const tables = tablesFrom(raw)
/** Puce du jeu telle que l'IA la lit : champs de l'API TypeScript (`needsLos`), prête. */
const chipOf = (name) => {
	const def = [...tables.chipById.values()].find((chip) => chip.name === name)
	assert.ok(def !== undefined, name)
	return { ...def, needsLos: def.los, currentCooldown: 0 }
}
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} (expected ${expected})`)

/** Grille ouverte 25 x 11 ; moi en (6,5), arme de portée 1 à 6 (20 dégâts, 4 PT) ; `danger(cell)` : carte de danger ; ennemis `[x, y, PV]`. */
function world({ life = 300, tp = 10, mp = 3, chips = [], stats = {}, danger = () => 0, enemies = [[22, 5, 5000]] } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const gun = { id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1,
		features: [{ type: 1, minValue: 20, maxValue: 20, turns: 0, targets: 31, modifiers: 0 }] }
	const me = { id: 1, name: "me", level: 100, life, maxLife: 300, mp, tp, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: gun, weapons: [gun], chips, effects: [], launchedEffects: [], cell: cells.get("6,5"), ...stats,
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: hp, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: danger(cell), breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, profile: new LeekProfile(), context: { reachable, threat } }
}
const run = (w, depth = 1) => planBeam(w.me, w.context, w.profile, { deepen: depth > 1, depth, everyCandidate: true })
const names = (step) => step.supports.map((support) => support.chip.name)
/** Une étape du tour 1 qui lance la seule puce de soutien de `w` (le faisceau ne garde que le meilleur ensemble de soutiens d'un groupe). */
const supported = (w, name) => {
	const step = run(w).trace.candidates.find((candidate) => names(candidate).join("+") === name)
	assert.ok(step !== undefined, `a turn-1 step with ${name}`)
	return step
}

test("vaccine (HEAL, 3 turns): nothing at the cast, then one tick at the start of each of my 3 next turns, credited at the cast (EffectHeal)", () => {
	// Sagesse 30 : (38 + 42) / 2 x 1,3 = 52 par tick. Avant : 52 rendus au lancer comme un soin immédiat, rien ensuite (55183449 T10 : 0 puis 3 x 51).
	const best = run(world({ life: 100, chips: [chipOf("vaccine")], stats: { wisdom: 30 } }), 3).result.best
	const [first, second, third] = best.steps
	assert.deepEqual(names(first), ["vaccine"], best.key)
	near(first.restored, 0, "PV rendus au lancer")
	assert.deepEqual(first.ticks, [52, 52, 52], "trois ticks à la sagesse du lancer")
	near(first.outcome.heal, 156, "crédité au lancer, sous mes 200 PV manquants du tour réel")
	near(second.plan.state.life, 152, "1er tick au début de mon tour suivant")
	near(third.plan.state.life, 204, "2e tick")
	near(best.state.life, 204 + third.restored + 52, "3e tick (après le vol de vie de mes tirs du 3e tour, s'il y en a)")
	assert.equal(best.state.healing, undefined, "plus rien à venir")
	assert.deepEqual(names(second), [], "recharge 4 : pas relancé")
})

test("vaccine at full life: lasting heal, still offered (it heals what the next turns take)", () => {
	const run1 = run(world({ chips: [chipOf("vaccine")], stats: { wisdom: 30 } }), 1)
	assert.ok(run1.trace.candidates.some((step) => names(step).includes("vaccine")), "offered at 300/300")
})

test("wall: relative shield x (1 + resistance / 100), as EffectRelativeShield; the absolute one unchanged", () => {
	// Mur 4-5 %, résistance 30 : 4,5 x 1,3 = 5,85 % (avant : 4,5, sans la résistance).
	const walled = supported(world({ chips: [chipOf("wall")], stats: { resistance: 30 }, danger: () => 200 }), "wall")
	assert.deepEqual(walled.shields.map((shield) => [shield.relative, shield.turns]), [[4.5 * 1.3, 2]])
	const helmed = supported(world({ chips: [chipOf("helmet")], stats: { resistance: 30 }, danger: () => 200 }), "helmet")
	assert.deepEqual(helmed.shields.map((shield) => [shield.absolute, shield.turns]), [[15 * 1.3, 2]], "casque 15 x 1,3")
})

test("expected critical: agility / 1000 x 1.3 on my heals and shields (Effect.createEffect: criticalPower on the whole cast)", () => {
	// Agilité 100 : x (1 + 0,3 x 0,1) = 1,03. Soin (38 + 46) / 2 x 1,3 x 1,03 ; casque 15 x 1,03.
	const stats = { wisdom: 30, agility: 100 }
	near(supported(world({ life: 100, chips: [chipOf("cure")], stats, danger: () => 200 }), "cure").restored, 42 * 1.3 * 1.03, "cure")
	near(supported(world({ life: 100, chips: [chipOf("helmet")], stats, danger: () => 200 }), "helmet").shields[0].absolute, 15 * 1.03, "helmet")
})

test("armoring (BOOST_MAX_LIFE): its life keeps me alive where the shot does not, chosen over it at 5 TP (EffectVitality)", () => {
	// 100/300 PV, sagesse 100, immobile, danger 130 : tirer (4 PT) est mortel ; Armure-vie (5 PT) : (25 + 30) / 2 x 2 = 55 PV et vie max, 155 > 130.
	// Avant : l'effet 12 n'était pas lu, la puce n'était jamais proposée.
	const w = world({ life: 100, tp: 5, mp: 0, chips: [chipOf("armoring")], stats: { wisdom: 100 }, danger: () => 130, enemies: [[9, 5, 5000]] })
	const best = run(w, 2).result.best
	const [first] = best.steps
	assert.deepEqual(names(first), ["armoring"], best.key)
	assert.equal(first.combo.items.length, 0, "no shot")
	assert.equal(first.lethal, false)
	near(first.restored, 55, "PV gagnés")
	near(first.lifted, 55, "vie max gagnée")
	near(first.limit, 155, "limite létale : PV + gain")
	near(best.steps[1].plan.state.maxLife, 355, "vie max de l'état suivant")
})

test("guards: bandage and cure read as before (wisdom 30, agility 0), no lasting heal, no life gain", () => {
	const bandage = supported(world({ life: 200, chips: [chipOf("bandage")], stats: { wisdom: 30 }, danger: () => 50 }), "bandage")
	const cure = supported(world({ life: 200, chips: [chipOf("cure")], stats: { wisdom: 30 }, danger: () => 50 }), "cure")
	near(bandage.restored, 25.5 * 1.3, "bandage")
	near(cure.restored, 42 * 1.3, "cure")
	for (const step of [bandage, cure]) assert.equal(step.ticks ?? step.lifted ?? step.vitality, undefined)
})

test("enemy heal: a heal over time counts all its ticks, with the expected critical (healModelOf, ItemCare.healAt)", () => {
	// Vaccin (recharge 4) : 3 x 40 x (1 + 30 / 100) par lancer, un lancer tous les 4 tours ; avant : un seul tick (13 par tour).
	near(healModelOf([chipOf("vaccine")], 30).heal, 3 * 40 * 1.3 / 4, "vaccine")
	// Soin (recharge 2), agilité 200 : x 1,06.
	near(healModelOf([chipOf("cure")], 30, Number.POSITIVE_INFINITY, false, 200).heal, 42 * 1.3 * 1.06 / 2, "cure with criticals")
})
