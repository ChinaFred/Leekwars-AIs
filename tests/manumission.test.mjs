import assert from "node:assert/strict"
import test from "node:test"

// Affranchissement (`BoostItem.frees`, `BeamVariants.freedOf`) : son gain de 2 PT était compté, pas le retrait de mes entraves (`REMOVE_SHACKLES`,
// moteur `EffectRemoveShackles` puis `EffectRawBuffTP`, `Entity.removeShackles` : toute entrave non `IRREDUCTIBLE`). Il rend maintenant au tour les PT
// (et PM, caractéristiques) qu'elles m'ôtent, et l'état suivant ne les porte plus. Valeurs du catalogue du jeu (`catalogue-du-jeu.json`).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
globalThis.Fight = { turn: 1 }
const D = "../dist/"
const { resetBookCache } = await import(D + "Classes/Plannification/BookCatalog.js")
const { planBeam } = await import(D + "Classes/Plannification/BookPlanner.js")
const { stayStill } = await import(D + "Classes/Plannification/BookEnemyModel.js")
const { computeReachableCells } = await import(D + "Classes/Context/ReachableCells.js")
const { buildThreatMap } = await import(D + "Classes/Context/ThreatMap.js")
const { LeekProfile } = await import(D + "Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import(D + "Toolbox/Logger.js")
const config = new LogConfig(); config.setAll(false); initLeekLogging(config)
const feature = (type, v1, v2, turns, modifiers, targets = 31) => ({ type, minValue: v1, maxValue: v1 + v2, turns, targets, modifiers })
const manumission = () => ({ id: 174, name: "manumission", cost: 6, minRange: 0, maxRange: 5, launchType: 1, area: 1, needsLos: true, maxUses: -1,
	cooldown: 5, currentCooldown: 0, features: [feature(49, 0, 0, 0, 0), feature(32, 2, 0, 1, 1)] })
const pistol = () => ({ id: 37, name: "pistol", cost: 3, minRange: 1, maxRange: 8, launchType: 7, area: 1, needsLos: true, maxUses: 4, features: [feature(1, 25, 0, 0, 0)] })
const gun = { id: 71, name: "gun", cost: 10, minRange: 1, maxRange: 12, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 100, 0, 0, 0)] }
/** Grille ouverte 25 x 11, moi en (6,5) (0 PM, force 100, effets `effects`), un ennemi immobile à 5 cases qui tire `gun`. */
function world({ tp, magic, weapons = [], chips = [], effects = [] }) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const me = { id: 1, name: "me", level: 200, life: 1000, maxLife: 1000, mp: 0, tp, maxTP: tp, strength: 100, magic, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: weapons[0] ?? null, weapons, chips, effects, launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: 3000, maxLife: 3000, mp: 0, tp: 10, strength: 0, magic: 0, weapon: gun, weapons: [gun], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get("11,5") }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = buildThreatMap(me, reachable, [{ id: 2, name: "enemy", strength: 0, tp: 10, weapon: gun, otherWeapons: [], chips: [], boosts: [],
		reachable: computeReachableCells(enemy, 0, 1, { ignoreEntityId: me.id }) }], 1)
	return { me, context: { reachable, threat }, profile: new LeekProfile() }
}


/** Premier tour du meilleur plan (profondeur `depth`), moi à 14 PT moins une entrave de PT de `value` (2 tours, `modifiers`), Affranchissement prêt. */
const plan = (value, depth, modifiers = 0) => {
	const effects = value > 0 ? [{ type: 18, value, turns: 2, modifiers, caster: 2, critical: false }] : []
	const w = world({ tp: 14 - value, magic: 0, weapons: [pistol()], chips: [manumission()], effects })
	const run = planBeam(w.me, w.context, w.profile, { depth, mover: stayStill })
	const steps = run.result.best.steps.map((step) => ({ boosts: step.boosts.map((boost) => boost.chip.name), shots: step.combo.items.length, tp: step.plan.variant.tp }))
	return { steps, catalog: run.catalog }
}

test("manumission: frees my TP shackle this turn (3 shots instead of 2) and the next ones; not cast when nothing is shackled", () => {
	// 8 PT ôtés : 6 PT, 2 tirs ; Affranchissement (6 PT) : 6 − 6 + 2 + 8 = 10 PT, 3 tirs. Avant : 6 − 6 + 2 = 2 PT, jamais lancé.
	const shackled = plan(8, 1)
	assert.deepEqual(shackled.steps, [{ boosts: ["manumission"], shots: 3, tp: 10 }])
	assert.deepEqual(shackled.catalog.buffs, [{ stat: "tp", value: -8, turns: 2 }])
	// 4 PT ôtés : 3 tirs avec ou sans ; le tour suivant à 14 PT (4 tirs) au lieu de 10 : lancé à la profondeur 2.
	assert.deepEqual(plan(4, 2).steps, [{ boosts: ["manumission"], shots: 3, tp: 10 }, { boosts: [], shots: 4, tp: 14 }])
	assert.deepEqual(plan(0, 2).steps.map((step) => step.boosts), [[], []], "nothing to free: its 2 TP do not pay its 6")
	assert.deepEqual(plan(8, 1, 16).steps.map((step) => step.boosts), [[]], "irreducible shackle: it stays (engine `removeShackles`)")
})
