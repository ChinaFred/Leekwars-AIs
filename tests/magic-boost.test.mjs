import assert from "node:assert/strict"
import test from "node:test"

// Boost de magie sur moi (Sorcellerie, `Catalog.magicBoosted`) : aucun boost de magie n'était lancé (magie lue au tour réel). Il devient une
// variante du faisceau, comme Protéines pour la force, seulement si un objet du livre lit ma magie (poison, entrave × magie) : la table relit le
// poison à magie boostée (`CombatBook.resolveBoost`). Valeurs du catalogue du jeu ; moteur `EffectRawBuffMagic` : round(v1 + jet × v2), 2 tours.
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
const wizardry = () => ({ id: 156, name: "wizardry", cost: 6, minRange: 0, maxRange: 6, launchType: 7, area: 1, needsLos: true, maxUses: -1, cooldown: 4, currentCooldown: 0, features: [feature(39, 150, 20, 2, 0)] })
const venom = () => ({ id: 98, name: "venom", cost: 4, minRange: 1, maxRange: 8, launchType: 7, area: 1, needsLos: true, maxUses: 2, cooldown: 0, currentCooldown: 0, features: [feature(13, 25, 5, 3, 0)] })
const pistol = () => ({ id: 37, name: "pistol", cost: 3, minRange: 1, maxRange: 8, launchType: 7, area: 1, needsLos: true, maxUses: 3, features: [feature(1, 25, 0, 0, 0)] })
const gun = { id: 71, name: "gun", cost: 10, minRange: 1, maxRange: 12, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 100, 0, 0, 0)] }
/** Grille ouverte 25 x 11, moi en (6,5) (0 PM, force 100), un ennemi immobile à 5 cases qui tire `gun`. */
function world({ tp, magic, weapons = [], chips = [] }) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const me = { id: 1, name: "me", level: 200, life: 1000, maxLife: 1000, mp: 0, tp, strength: 100, magic, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: weapons[0] ?? null, weapons, chips, effects: [], launchedEffects: [], cell: cells.get("6,5"),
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

const plan = (chips) => {
	const w = world({ tp: 14, magic: 0, weapons: [pistol()], chips })
	const run = planBeam(w.me, w.context, w.profile, { depth: 2, mover: stayStill })
	const first = run.result.best.steps[0]
	return { boosts: first.boosts.map((boost) => boost.chip.name), items: first.combo.items.map((i) => run.catalog.book.items[i].ref.name), catalog: run.catalog }
}

test("wizardry: cast before a poison (2.6 times its ticks at magic 0), never without an item that reads my magic", () => {
	const poisoner = plan([venom(), wizardry()])
	assert.deepEqual(poisoner.boosts, ["wizardry"], "before: no magic boost")
	assert.deepEqual(poisoner.items, ["pistol", "venom"], "6 PT of boost, then the poison and a shot")
	assert.equal(poisoner.catalog.magicBoosted, true)
	const plain = plan([wizardry()])
	assert.deepEqual([plain.boosts, plain.items], [[], ["pistol", "pistol", "pistol"]], "no poison: the boost is worth nothing, never tried")
	assert.equal(plain.catalog.magicBoosted, undefined)
	assert.deepEqual(plain.catalog.boosts, [], "not tried")
	assert.deepEqual(plain.catalog.magicBoosts.map((boost) => [boost.stat, boost.gain, boost.turns]), [["magic", 160, 2]], "read")
})
