import assert from "node:assert/strict"
import test from "node:test"

// Vie max ôtée seule (`BeamBind.ts`, `BookItem.nova`) : Altération et Désintégration n'avaient aucune voie de lancer (`bookItemOf` null : aucun
// dégât). Elles deviennent un candidat à 0 dégât sur un ennemi, comme une entrave seule, noté par le soin adverse qu'elles plafonnent (`nextState`).
// Valeurs du catalogue du jeu (`scripts/compat/catalogue-du-jeu.json`) ; moteur `EffectNovaDamage` : (v1 + jet × v2) × (1 + science / 100), au plus
// les PV manquants de la cible.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
globalThis.Fight = { turn: 1 }
const { bookItemOf } = await import("../dist/Classes/Plannification/BookItem.js")
const { bookFor, resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { stayStill } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { buildThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")
const { steadyHeal } = await import("./helpers/enemy-heal.mjs")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, v1, v2, turns, modifiers, targets = 31) => ({ type, minValue: v1, maxValue: v1 + v2, turns, targets, modifiers })
const alteration = () => ({ id: 141, name: "alteration", cost: 3, minRange: 6, maxRange: 12, launchType: 7, area: 1, needsLos: true, maxUses: -1,
	cooldown: 1, currentCooldown: 0, features: [feature(30, 18, 2, 0, 0)] })
const desintegration = () => ({ id: 160, name: "desintegration", cost: 8, minRange: 1, maxRange: 6, launchType: 1, area: 11, needsLos: true, maxUses: -1,
	cooldown: 2, currentCooldown: 0, features: [feature(30, 70, 10, 0, 0)] })
/** Arme courte : 15 de dégâts pour 3 PT, portée 1 à 3. */
const pistol = () => ({ id: 37, name: "pistol", cost: 3, minRange: 1, maxRange: 3, launchType: 7, area: 1, needsLos: true, maxUses: 2,
	features: [feature(1, 15, 0, 0, 0)] })
/** Arme de l'ennemi : 100 de dégâts pour 10 PT, portée 1 à 12 (danger égal sur toutes mes cases). */
const gun = { id: 71, name: "gun", cost: 10, minRange: 1, maxRange: 12, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 100, 0, 0, 0)] }

/** Grille ouverte 25 x 11, moi en (3,5) (3 PM, 6 PT, science 300), un ennemi immobile en (12,5) à `life` / 1000 PV qui tire `gun`. */
function world(life) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapons = [pistol()]
	const me = { id: 1, name: "me", level: 200, life: 1000, maxLife: 1000, mp: 3, tp: 6, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 300, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: weapons[0], weapons, chips: [alteration()], effects: [], launchedEffects: [], cell: cells.get("3,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life, maxLife: 1000, mp: 0, tp: 10, strength: 0, magic: 0, weapon: gun, weapons: [gun], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get("12,5") }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = buildThreatMap(me, reachable, [{ id: 2, name: "enemy", strength: 0, tp: 10, weapon: gun, otherWeapons: [], chips: [], boosts: [],
		reachable: computeReachableCells(enemy, 0, 1, { ignoreEntityId: me.id }) }], 1)
	return { me, context: { reachable, threat }, profile: new LeekProfile() }
}

/** Items du tour joué (premier tour du meilleur plan, profondeur 2), contre un ennemi qui se soigne de `heal` à chaque phase (0 : jamais). */
const chosen = (life, heal) => {
	const w = world(life)
	const run = planBeam(w.me, w.context, w.profile, { depth: 2, mover: stayStill, ...(heal > 0 ? { healOf: () => steadyHeal(heal) } : {}) })
	return run.result.best.steps[0].combo.items.map((i) => run.catalog.book.items[i].ref.name)
}

test("max-life-only chips enter the book with their nova (× science) and are cast alone, without splash items", () => {
	const item = bookItemOf(alteration(), true, 300)
	assert.notEqual(item, null, "before: null (no damage)")
	assert.deepEqual([item.hits, item.nova], [[], 19 * 4])
	const me = { id: 9, name: "me", tp: 20, maxTP: 20, mp: 3, science: 0, weapons: [], chips: [alteration(), desintegration()], effects: [] }
	const book = bookFor(me)
	assert.equal(book.items.length, 2, "Désintégration (carré 1) : lancée sur sa cible seulement, sans item d'éclaboussure")
	assert.equal(book.bindLeek, 0b11)
	assert.equal(book.items[1].nova, 75)
})

test("alteration: cast on a wounded healer (it caps his heal before my next shots), not on a full-life enemy nor on one that does not heal", () => {
	// Tour joué : hors de portée de mon arme (9 cases, 3 PM, portée 3), Altération à portée (6 à 12). L'ennemi à 900 / 1000 se soigne de 60 : la vie
	// max ôtée (76, au plus 100 manquants) lui retire ce soin, que mes tirs du tour suivant auraient d'abord repris (`SimEnemy.regained`).
	assert.deepEqual(chosen(900, 60), ["alteration"])
	assert.deepEqual(chosen(1000, 60), [], "PV pleins : rien à ôter (moteur : au plus les PV manquants)")
	assert.deepEqual(chosen(900, 0), [], "aucun soin : rien n'est plafonné")
})
