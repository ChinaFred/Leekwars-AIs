import assert from "node:assert/strict"
import test from "node:test"

// Gant de boxe (`BookItem.bookItemOf`) : sa poussée le tenait hors du livre. Lancé sur la cible (`useChip` : la case de l'entité, moteur
// `ChipClass.useChip`), une zone « premier en ligne » sans case autour, il la pousse vers sa propre case : rien ne bouge (`Map.getPushLastAvailableCell`).
// Il devient une entrave de force seule (`BeamBind.ts`), notée par le danger de la phase relu à force réduite. Grappin : même attraction nulle, mais son
// entrave d'agilité n'est relue nulle part : toujours hors du livre. Valeurs du catalogue du jeu (`scripts/compat/catalogue-du-jeu.json`).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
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
const glove = () => ({ id: 163, name: "boxing_glove", cost: 3, minRange: 2, maxRange: 8, launchType: 1, area: 13, needsLos: true, maxUses: 4, cooldown: 0,
	currentCooldown: 0, features: [feature(51, 0, 0, 0, 0), feature(42, 30, 10, 1, 1, 30), feature(19, 10, 5, 1, 1, 29)] })
const grapple = () => ({ ...glove(), id: 162, name: "grapple", minRange: 1, features: [feature(46, 0, 0, 0, 0), feature(44, 30, 10, 1, 1, 30), feature(47, 15, 5, 1, 1, 29)] })
const pistol = () => ({ id: 37, name: "pistol", cost: 3, minRange: 1, maxRange: 6, launchType: 7, area: 1, needsLos: true, maxUses: 2,
	features: [feature(1, 15, 0, 0, 0)] })
/** Arme de l'ennemi : 100 de dégâts pour 10 PT, portée 1 à 12. */
const gun = { id: 71, name: "gun", cost: 10, minRange: 1, maxRange: 12, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 100, 0, 0, 0)] }

/** Grille ouverte 25 x 11, moi en `at` (0 PM), un ennemi immobile en `foe` de `tp` PT et force `strength` qui tire `gun` (carte du jeu). */
function world({ at, foe, tp, magic, strength = 0, weapons = [], chips = [] }) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const me = { id: 1, name: "me", level: 200, life: 1000, maxLife: 1000, mp: 0, tp: 11, strength: 0, magic, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: weapons[0] ?? null, weapons, chips, effects: [], launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: 3000, maxLife: 3000, mp: 0, tp, strength, magic: 0, weapon: gun, weapons: [gun], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${foe[0]},${foe[1]}`) }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = buildThreatMap(me, reachable, [{ id: 2, name: "enemy", strength, tp, weapon: gun, otherWeapons: [], chips: [], boosts: [],
		reachable: computeReachableCells(enemy, 0, 1, { ignoreEntityId: me.id }) }], 1)
	return { me, context: { reachable, threat }, profile: new LeekProfile() }
}

const chosen = (w) => {
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill })
	return run.result.best.steps[0].combo.items.map((i) => run.catalog.book.items[i].ref.name)
}


test("boxing glove: in the book as a strength shackle, its push cast on the target's own cell moves nobody; the grapple stays out", () => {
	assert.deepEqual(bookItemOf(glove(), true).shackles, [{ stat: "strength", min: 10, max: 15, scaled: true, turns: 1, stacks: true }], "before: null (push)")
	assert.equal(bookItemOf(grapple(), true), null, "agility shackle: not read")
	assert.equal(bookItemOf({ ...glove(), area: 3 }, true), null, "a push with a zone around its cell would move other entities: not modeled")
})

test("boxing glove: cast against a strong shooter when the strength it takes beats a shot, not against a weak one", () => {
	// Ennemi à force 200 (300 de dégâts), ma magie 300 : 12,5 x 4 = 50 de force ôtée par gant, cumulable (3 gants : 150 de force, 100 de dégâts évités).
	const setup = (strength) => world({ at: [6, 5], foe: [10, 5], tp: 10, magic: 300, strength, weapons: [pistol()], chips: [glove()] })
	assert.deepEqual(chosen(setup(200)), ["boxing_glove", "boxing_glove", "boxing_glove"], "strong shooter: 3 gloves (9 of my 11 TP)")
	assert.deepEqual(chosen(setup(0)), ["pistol", "pistol"], "strength 0: nothing to take, the shot stays")
})
