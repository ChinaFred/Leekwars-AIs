import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { tablesFrom } from "../scripts/bench/items.mjs"

// Fiche 143, côté ennemi : ses entraves sur moi, sa réduction d'effets (libération) et son antidote attendus. Archive (882 combats, mesuré,
// `effects143.py`, `debuff143.py`) : hache ennemie sur moi 12 PM en 6 combats (55183447 T3 : GrosPoivreau 5 → 3 PM) ; libération prête et mon
// camp avec un effet réductible : 9 lancers sur mon camp en 310 tours (2,9 %) ; antidote prêt et empoisonné : 5 lancers en 14 tours (36 %).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
globalThis.Fight = { turn: 1 }
const { ANTIDOTE_CAST_CHANCE, DEBUFF_CAST_CHANCE, debuffKeepOf, effectChipsOf } = await import("../dist/Classes/Context/StatEffects.js")
const { enemyShacklesOn } = await import("../dist/Classes/Plannification/BeamShackle.js")
const { blowOf } = await import("../dist/Classes/Plannification/BeamFacts.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { stayStill } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap, buildThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} (expected ${expected})`)

const raw = JSON.parse(readFileSync(new URL("./data/items-55183452.json", import.meta.url), "utf8"))
const tables = tablesFrom(raw)
const axeDef = [...tables.weaponById.values()].find((weapon) => weapon.name === "axe")
const axe = { ...axeDef, needsLos: axeDef.los }
const gun = () => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1,
	features: [{ type: 1, minValue: 20, maxValue: 20, turns: 0, targets: 31, modifiers: 0 }] })
/** Libération (table du jeu : DEBUFF 40 %, cibles 31, recharge 5) et antidote (ANTIDOTE et soin, cibles 30, recharge 4). */
const liberation = { id: 34, name: "liberation", cost: 5, cooldown: 5, minRange: 0, maxRange: 6, features: [{ type: 9, minValue: 40, maxValue: 40, turns: 0, targets: 31, modifiers: 0 }] }
const antidote = { id: 110, name: "antidote", cost: 3, cooldown: 4, minRange: 0, maxRange: 4, features: [
	{ type: 23, minValue: 100, maxValue: 100, turns: 0, targets: 30, modifiers: 0 }, { type: 2, minValue: 25, maxValue: 35, turns: 0, targets: 30, modifiers: 0 }] }

test("enemy effect chips: antidote on itself, debuff on me, with the first phase each is ready (effectChipsOf)", () => {
	assert.deepEqual(effectChipsOf([liberation, antidote], (chip) => chip === liberation ? 2 : 0), { antidote: 0, debuff: { reduction: 0.4, ready: 2 } })
	assert.equal(effectChipsOf([gun()], () => 0, false, false, [gun()]), null, "guard: no such effect")
	assert.deepEqual(effectChipsOf([], () => 0, false, false, [axe]), { shackles: true }, "a weapon that shackles me")
	// Libération lancée : mon bouclier vaut 60 % ; en espérance, à la chance mesurée de la voir lancée (2,9 %).
	near(debuffKeepOf(0.4, 1), 0.6, "cast for sure")
	near(debuffKeepOf(0.4), 1 - 0.4 * DEBUFF_CAST_CHANCE, "measured chance")
	near(DEBUFF_CAST_CHANCE, 9 / 310, "archive")
	near(ANTIDOTE_CAST_CHANCE, 5 / 14, "archive")
})

test("enemy axe on my final cell: 2 hits, 1 MP each, x 0.8 if it fires: my next turn has 2 MP less (enemyShacklesOn)", () => {
	const part = { enemyId: 2, weapon: axe, weaponShots: 2, chips: [] }
	assert.deepEqual(enemyShacklesOn([part], [{ enemy: { id: 2, magic: 0 }, life: 100 }], [], false), [{ stat: "mp", value: -2, turns: 1 }])
	assert.deepEqual(enemyShacklesOn([{ ...part, weaponShots: 1 }], [{ enemy: { id: 2, magic: 0 }, life: 100 }], [], false), [{ stat: "mp", value: -1, turns: 1 }],
		"one hit: round(0.8)")
	assert.deepEqual(enemyShacklesOn([part], [{ enemy: { id: 2, magic: 0 }, life: 100 }], [2], false), [], "a dead enemy shackles nothing")
	assert.deepEqual(enemyShacklesOn([{ enemyId: 2, weapon: gun(), weaponShots: 3, chips: [] }], [], [], false), [], "guard: no shackle")
})

/** Grille ouverte 25 x 11 ; moi en `at` ; l'ennemi #2 `[x, y, life, extra]` ; carte du jeu (`weapon` ennemie) ou faite à la main (`danger`). */
function world({ at = [6, 5], mp = 3, tp = 10, effects = [], weapon = gun(), foe = [9, 5, 1000, {}], enemyWeapon = null, danger = () => 0, chips = [] } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const me = { id: 1, name: "me", level: 118, life: 1000, maxLife: 1000, mp, tp, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects, launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const [x, y, hp, extra] = foe
	const enemy = { id: 2, name: "enemy", life: hp, maxLife: hp, mp: 7, tp: 12, strength: 0, magic: 0, weapon: { maxRange: 6 }, weapons: [], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`), ...extra }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy].filter((e) => e.life > 0), getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = enemyWeapon !== null
		? buildThreatMap(me, reachable, [{ id: 2, name: "enemy", strength: 0, tp: 12, weapon: enemyWeapon, otherWeapons: [], chips: [], boosts: [],
			reachable: computeReachableCells(enemy, enemy.mp, 1, { ignoreEntityId: me.id }) }], 1)
		: new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) => [cell.x * 4096 + cell.y,
			{ cell, mpCost: cost, danger: danger(cell), breakdown: danger(cell) > 0 ? [{ enemyId: 2, name: "#2", damage: danger(cell) }] : [] }])),
		{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, enemy, cells, profile: new LeekProfile(), context: { reachable, threat } }
}

test("beam: an enemy with an axe that reaches my final cell takes 2 MP from my next simulated turn; the axe without shackle takes none", () => {
	// L'ennemi en (9,5), 7 PM, 12 PT : sa hache (2 tirs) atteint toutes mes cases. Mes 3 PM au tour simulé 2 : 3 − 2.
	const next = (weapon) => {
		const w = world({ enemyWeapon: weapon })
		const effectChips = (enemy, me) => effectChipsOf([], () => 0, false, me.summoned === true, [weapon])
		const steps = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, mover: stayStill, effectChipsOf: effectChips }).result.best.steps
		return { mp: steps[1].plan.state.mp, buffs: steps[1].plan.state.buffs }
	}
	const shackled = next(axe)
	assert.equal(shackled.mp, 1, "2 MP less (before the fiche: 3)")
	assert.deepEqual(shackled.buffs, [{ stat: "mp", value: -2, turns: 1 }])
	assert.deepEqual(next({ ...axe, features: axe.features.filter((feature) => feature.type === 1) }), { mp: 3, buffs: [] }, "guard")
})

test("beam: an enemy liberation ready lowers what my shield is worth during its phase; unready, or no such chip: unchanged", () => {
	// Bouclier absolu actif de 50 (le mien, 2 tours), danger 100 : exposition 50 ; libération prête : 100 − 50 × (1 − 0,4 × 2,9 %).
	const exposure = (effectChipsOf) => {
		const w = world({ mp: 0, danger: () => 100, effects: [{ type: 6, value: 50, turns: 2, caster: 1, item: 21, critical: false, target: 1, modifiers: 0 }] })
		return planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill, ...(effectChipsOf === undefined ? {} : { effectChipsOf }) })
			.result.best.steps[0].outcome.exposed
	}
	near(exposure(), 50, "no debuff")
	near(exposure(() => ({ debuff: { reduction: 0.4, ready: 0 } })), 100 - 50 * (1 - 0.4 * DEBUFF_CAST_CHANCE), "liberation ready")
	near(exposure(() => ({ debuff: { reduction: 0.4, ready: 1 } })), 50, "ready only at the next phase")
	near(exposure(() => null), 50, "guard: no effect chip")
})

test("antidote ready: the ticks of my poison after the first are credited at (1 - 36 %) (blowOf); the enemy state carries the chance", () => {
	const combo = { items: [0], total: 30, poison: [10, 10, 10], raw: { strength: 0, magic: 0, fixed: 0 }, hitCount: 0, tp: 5, weaponShots: 0 }
	const enemy = { enemy: { id: 2, maxLife: 1000 }, cell: { id: 0 }, life: 1000 }
	near(blowOf(enemy, combo, 30).damage, 30, "no antidote: 3 ticks")
	const cleansed = blowOf({ ...enemy, cleanse: ANTIDOTE_CAST_CHANCE }, combo, 30)
	near(cleansed.damage, 10 + 20 * (1 - 5 / 14), "first tick, then the others if it does not cast it")
	near(cleansed.before, 10, "the first tick falls before its turn")
	assert.deepEqual(cleansed.ticks.map((tick) => Math.round(tick * 1000) / 1000), [10, 6.429, 6.429])
	// Faisceau : l'ennemi dont l'antidote est prêt à sa prochaine phase porte la chance dès l'état de départ ; prêt plus tard : non.
	const rootCleanse = (ready) => {
		const w = world({ mp: 0, danger: () => 0 })
		return planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill, effectChipsOf: () => ({ antidote: ready }) }).result.best.steps[0].plan.state.enemies[0].cleanse
	}
	near(rootCleanse(0), ANTIDOTE_CAST_CHANCE, "ready at its next turn")
	assert.equal(rootCleanse(1), undefined)
})
