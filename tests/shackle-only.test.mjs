import assert from "node:assert/strict"
import test from "node:test"

// Entrave seule (`BeamBind.ts`) : Tranquillisant, Bazooka au plutonium… n'avaient aucune voie de lancer (`bookItemOf` null : aucun dégât).
// Ils deviennent un combo à 0 dégât sur un ennemi, noté par le crédit de toute entrave (fiche 143 : danger de la phase relu à PT réduits).
// Valeurs du catalogue du jeu (`scripts/compat/catalogue-du-jeu.json`) ; moteur `EffectShackleTP` : round((v1 + jet × v2) × (1 + magie / 100)).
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
const tranquilizer = () => ({ id: 94, name: "tranquilizer", cost: 3, minRange: 1, maxRange: 8, launchType: 7, area: 3, needsLos: true, maxUses: 4,
	cooldown: 0, currentCooldown: 0, features: [feature(18, 0.5, 0.1, 1, 0)] })
const bazooka = () => ({ id: 506, name: "plutonium_bazooka", cost: 11, minRange: 8, maxRange: 12, launchType: 2, area: 5, needsLos: true, maxUses: 1,
	features: [feature(18, 1, 0.3, 2, 1)], passiveFeatures: [feature(63, 5, 0, -1, 1)] })
const pistol = () => ({ id: 37, name: "pistol", cost: 3, minRange: 1, maxRange: 6, launchType: 7, area: 1, needsLos: true, maxUses: 2,
	features: [feature(1, 15, 0, 0, 0)] })
/** Arme de l'ennemi : 100 de dégâts pour 10 PT, portée 1 à 12. */
const gun = { id: 71, name: "gun", cost: 10, minRange: 1, maxRange: 12, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 100, 0, 0, 0)] }

/** Grille ouverte 25 x 11, moi en `at` (0 PM), un ennemi immobile en `foe` de `tp` PT qui tire `gun` (carte du jeu). */
function world({ at, foe, tp, magic, weapons = [], chips = [], myTp = 11 }) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const me = { id: 1, name: "me", level: 200, life: 1000, maxLife: 1000, mp: 0, tp: myTp, strength: 0, magic, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: weapons[0] ?? null, weapons, chips, effects: [], launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: 3000, maxLife: 3000, mp: 0, tp, strength: 0, magic: 0, weapon: gun, weapons: [gun], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${foe[0]},${foe[1]}`) }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = buildThreatMap(me, reachable, [{ id: 2, name: "enemy", strength: 0, tp, weapon: gun, otherWeapons: [], chips: [], boosts: [],
		reachable: computeReachableCells(enemy, 0, 1, { ignoreEntityId: me.id }) }], 1)
	return { me, context: { reachable, threat }, profile: new LeekProfile() }
}

const chosen = (w) => {
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill })
	return run.result.best.steps[0].combo.items.map((i) => run.catalog.book.items[i].ref.name)
}

test("shackle-only items enter the book with their shackle; an unread effect (push) or an unread stat (agility) keeps them out", () => {
	const item = bookItemOf(tranquilizer(), true)
	assert.notEqual(item, null, "before: null (no damage)")
	assert.deepEqual([item.hits, item.shackles], [[], [{ stat: "tp", min: 0.5, max: 0.6, scaled: true, turns: 1, stacks: false }]])
	assert.deepEqual(bookItemOf(bazooka(), false).shackles, [{ stat: "tp", min: 1, max: 1.3, scaled: true, turns: 2, stacks: true }])
	const glove = { ...tranquilizer(), features: [feature(51, 0, 0, 0, 0), feature(42, 30, 10, 1, 1, 30), feature(19, 10, 5, 1, 1, 29)] }
	assert.equal(bookItemOf(glove, true), null, "boxing glove: its push is not modeled")
	assert.equal(bookItemOf({ ...tranquilizer(), features: [feature(47, 45, 4, 2, 1)] }, true), null, "crushing: agility is not read")
})

test("tranquilizer: cast when its shackle stops the enemy's shot (magic 200: 2 TP), not at magic 0 (1 TP)", () => {
	// Ennemi à 11 PT, arme à 10 PT : 1 PT ôté (magie 0 : round(0,5 à 0,6)) le laisse tirer, 2 PT (magie 200 : round(1,5 à 1,8)) l'en empêchent.
	const setup = (magic, chips = [tranquilizer()]) => world({ at: [6, 5], foe: [10, 5], tp: 11, magic, weapons: [pistol()], chips })
	// Avec les PT que les deux tirs laissent, l'entrave s'ajoute au plan (`BeamBind.boundSteps`, `tests/bound-shackle.test.mjs`).
	assert.deepEqual(chosen(setup(200)), ["pistol", "pistol", "tranquilizer"], "magic 200: 100 of danger avoided, and the 2 pistol shots")
	assert.deepEqual(chosen(setup(0)), ["pistol", "pistol"], "magic 0: the shackle changes nothing, the shots stay alone")
	// Entrave à 9 PT : elle ne laisse pas de quoi tirer (2 PT), le combo d'entrave seule bat les 30 de dégâts des deux tirs.
	const heavy = { ...tranquilizer(), cost: 9 }
	assert.deepEqual(chosen(setup(200, [heavy])), ["tranquilizer"], "a 9-TP shackle alone: 100 of danger avoided beats 2 pistol shots")
})

test("plutonium bazooka: fired (diagonal, range 8 to 12) when its TP shackle stops the enemy's shot", () => {
	// Diagonale de 10 cases ; 1 à 1,3 PT à magie 0 : 1 PT, l'ennemi à 10 PT ne tire plus ses 10 PT.
	assert.deepEqual(chosen(world({ at: [6, 0], foe: [11, 5], tp: 10, magic: 0, weapons: [bazooka()] })), ["plutonium_bazooka"])
})

test("plutonium bazooka: added to the shots of a plan, held first, or after the held weapon for 1 TP more", () => {
	// Magie 200 : 3 PT ôtés (round(3 à 3,9)), l'ennemi à 12 PT ne tire plus ses 10 PT. 20 PT : avant, l'arme d'entrave n'était lancée que seule.
	const at = [6, 0], foe = [11, 5]
	const spark = { id: 18, name: "spark", cost: 3, minRange: 0, maxRange: 12, launchType: 7, area: 1, needsLos: false, maxUses: 3, cooldown: 0,
		currentCooldown: 0, features: [feature(1, 20, 0, 0, 0)] }
	assert.deepEqual(chosen(world({ at, foe, tp: 12, magic: 200, myTp: 20, weapons: [bazooka()], chips: [spark] })),
		["plutonium_bazooka", "spark", "spark", "spark"], "in hand: 11 + 9 PT")
	const rifle = { ...pistol(), name: "rifle", maxRange: 12 }
	assert.deepEqual(chosen(world({ at, foe, tp: 12, magic: 200, myTp: 20, weapons: [rifle, bazooka()] })),
		["rifle", "rifle", "plutonium_bazooka"], "after the rifle in hand: 6 + 1 + 11 PT")
	assert.deepEqual(chosen(world({ at, foe, tp: 12, magic: 200, myTp: 17, weapons: [rifle, bazooka()] })),
		["rifle", "plutonium_bazooka"], "17 PT: one rifle shot less pays for the shackle (3 + 1 + 11 PT)")
})
