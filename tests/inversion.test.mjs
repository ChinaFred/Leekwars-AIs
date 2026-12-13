import assert from "node:assert/strict"
import test from "node:test"

// Inversion (`BookItem.bookItemOf`) : sa vulnérabilité (20 %, 1 tour) la mettait au livre d'attaque, mais son échange de places (moteur
// `State.invertEntities` : je prends la case de la cible, elle la mienne) n'est pas simulé : le plan me croyait resté sur ma case de tir (tirs
// suivants, repli et danger de la case finale lus de la mauvaise case). Elle sort du livre tant que l'échange n'est pas simulé. Rempotage (même
// effet, cibles alliées et invocations seulement) n'y était déjà pas. Valeurs du catalogue du jeu (`scripts/compat/catalogue-du-jeu.json`).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13, VULNERABILITY: 26 }
globalThis.Fight = { turn: 1 }
const { bookItemOf } = await import("../dist/Classes/Plannification/BookItem.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { stayStill } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { buildThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, v1, v2, turns, modifiers, targets = 31) => ({ type, minValue: v1, maxValue: v1 + v2, turns, targets, modifiers })
const inversion = () => ({ id: 68, name: "inversion", cost: 4, minRange: 1, maxRange: 14, launchType: 1, area: 1, needsLos: true, maxUses: -1, cooldown: 4,
	currentCooldown: 0, features: [feature(11, 0, 0, 0, 0, 31), feature(2, 50, 0, 0, 0, 30), feature(26, 20, 0, 1, 1, 29)] })
const repotting = () => ({ id: 157, name: "repotting", cost: 4, minRange: 1, maxRange: 14, launchType: 7, area: 1, needsLos: false, maxUses: -1, cooldown: 2,
	currentCooldown: 0, features: [feature(11, 0, 0, 0, 0, 22), feature(1, 18, 2, 0, 0, 22)] })
/** Vulnérabilité seule, sans échange (forme de j_laser) : reste au livre. */
const marker = () => ({ ...inversion(), id: 900, name: "marker", features: [feature(26, 20, 0, 1, 1, 29)] })
const pistol = () => ({ id: 37, name: "pistol", cost: 3, minRange: 1, maxRange: 6, launchType: 7, area: 1, needsLos: true, maxUses: 2,
	features: [feature(1, 15, 0, 0, 0)] })
const gun = { id: 71, name: "gun", cost: 10, minRange: 1, maxRange: 12, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 100, 0, 0, 0)] }

/** Grille ouverte 25 x 11, moi en `at` (0 PM, 11 PT), un ennemi immobile en `foe` qui tire `gun` (carte du jeu). */
function world({ at, foe, weapons = [], chips = [] }) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const me = { id: 1, name: "me", level: 200, life: 1000, maxLife: 1000, mp: 0, tp: 11, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: weapons[0] ?? null, weapons, chips, effects: [], launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: 3000, maxLife: 3000, mp: 0, tp: 10, strength: 0, magic: 0, weapon: gun, weapons: [gun], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${foe[0]},${foe[1]}`) }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = buildThreatMap(me, reachable, [{ id: 2, name: "enemy", strength: 0, tp: 10, weapon: gun, otherWeapons: [], chips: [], boosts: [],
		reachable: computeReachableCells(enemy, 0, 1, { ignoreEntityId: me.id }) }], 1)
	return { me, context: { reachable, threat }, profile: new LeekProfile() }
}

const chosen = (w) => {
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill })
	return { items: run.result.best.steps[0].combo.items.map((i) => run.catalog.book.items[i].ref.name), book: run.catalog.book.items.map((item) => item.ref.name) }
}

test("inversion: out of the attack book (its swap is not simulated); a vulnerability without swap stays in", () => {
	assert.equal(bookItemOf(inversion(), true), null, "before: in the book for its vulnerability")
	assert.equal(bookItemOf(inversion(), true, 0, true), null, "against a summon too")
	assert.equal(bookItemOf(repotting(), true), null, "repotting: allies and summons only, already out")
	assert.equal(bookItemOf(marker(), true).poses.length, 1, "a vulnerability alone stays a posing item")
})

test("inversion: never cast before shots, even when its vulnerability would raise them", () => {
	// 11 PT : Inversion (4) + 2 pistolets (6) = 36 de dégâts (2 x 15 x 1,2) contre 30 sans elle. Avant : Inversion lancée, moi téléporté en (10, 5).
	const plan = chosen(world({ at: [6, 5], foe: [10, 5], weapons: [pistol()], chips: [inversion()] }))
	assert.deepEqual(plan.items, ["pistol", "pistol"])
	assert.deepEqual(plan.book, ["pistol"], "inversion is not a candidate of the attack book")
	// Même situation avec la vulnérabilité seule : elle est jouée (le blocage ne vise que l'échange).
	assert.deepEqual(chosen(world({ at: [6, 5], foe: [10, 5], weapons: [pistol()], chips: [marker()] })).items, ["marker", "pistol", "pistol"])
})
