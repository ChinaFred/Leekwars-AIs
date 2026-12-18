import assert from "node:assert/strict"
import test from "node:test"

// Entrave ajoutée au plan (`BeamBind.boundSteps`) : au tour joué, chaque groupe raffiné reçoit ses puces d'entrave sans dégât, et le score
// tranche. Avant : une entrave sans dégât n'était candidate que seule (0,1 à 0,5 lancer par combat à la manche Guerre du tournoi d'IA du
// 18 décembre 2026, 3 à 6 au top 10). Valeurs des puces : catalogue du jeu (`scripts/compat/catalogue-du-jeu.json`) ; moteur `EffectShackleTP` :
// round((0,5 + jet × 0,1) × (1 + magie / 100)) : 1 PT à magie 0, 2 PT à magie 200.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
globalThis.Fight = { turn: 1 }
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
const pistol = () => ({ id: 37, name: "pistol", cost: 3, minRange: 1, maxRange: 6, launchType: 7, area: 1, needsLos: true, maxUses: 2,
	features: [feature(1, 15, 0, 0, 0)] })
/** Arme de l'ennemi : `damage` de dégâts pour 10 PT, portée 1 à `reach`. */
const gun = (damage, reach) => ({ id: 71, name: "gun", cost: 10, minRange: 1, maxRange: reach, needsLos: false, launchType: 7, maxUses: 1, area: 1,
	features: [feature(1, damage, 0, 0, 0)] })

/**
 * Grille ouverte 25 x 11, moi en (6,5) (0 PM, `tp` PT, pistolet en main, Tranquillisant), un ennemi immobile en (10,5) de 11 PT dont l'arme
 * (10 PT) inflige `damage` jusqu'à `reach` cases ; `ally` : case d'un allié. Carte de danger du jeu.
 */
function world({ tp = 11, magic = 200, damage = 100, reach = 12, ally = null, profile = new LeekProfile() } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = pistol()
	const me = { id: 1, name: "me", level: 200, life: 1000, maxLife: 1000, mp: 0, tp, strength: 0, magic, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips: [tranquilizer()], effects: [], launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const arm = gun(damage, reach)
	const enemy = { id: 2, name: "enemy", life: 3000, maxLife: 3000, mp: 0, tp: 11, strength: 0, magic: 0, weapon: arm, weapons: [arm], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get("10,5") }
	enemy.cell.entity = enemy
	const friends = [me]
	if (ally !== null) {
		const friend = { id: 3, name: "friend", life: 500, maxLife: 500, mp: 0, tp: 10, strength: 0, magic: 0, weapon: null, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], summoned: false, cell: cells.get(`${ally[0]},${ally[1]}`) }
		friend.cell.entity = friend
		friends.push(friend)
	}
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => friends }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = buildThreatMap(me, reachable, [{ id: 2, name: "enemy", strength: 0, tp: 11, weapon: arm, otherWeapons: [], chips: [], boosts: [],
		reachable: computeReachableCells(enemy, 0, 1, { ignoreEntityId: me.id }) }], 1)
	return { me, context: { reachable, threat }, profile }
}

const chosen = (w) => {
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill })
	return run.result.best.steps[0].combo.items.map((i) => run.catalog.book.items[i].ref.name)
}

test("a shackle is added to the shots when the score gains from it, with the TP the shots leave", () => {
	// 11 PT : 2 tirs (6 PT) en laissent 5. Magie 200 : 2 PT ôtés, l'ennemi (11 PT, arme à 10 PT) ne tire plus : 100 de danger évités.
	assert.deepEqual(chosen(world()), ["pistol", "pistol", "tranquilizer"], "before: the shackle alone, or the two shots alone")
})

test("TP left are not a reason: a shackle the score gives nothing for is not cast", () => {
	// Magie 0 : 1 PT ôté, l'ennemi tire encore ses 10 PT : même danger, même score ; le moins de PT l'emporte.
	assert.deepEqual(chosen(world({ magic: 0 })), ["pistol", "pistol"], "5 TP left, no cast")
	// L'ennemi ne m'atteint pas (arme de portée 3, à 4 cases) : sa part de mon danger est nulle, l'entraver ne me vaut rien.
	assert.deepEqual(chosen(world({ reach: 3 })), ["pistol", "pistol"], "an enemy that cannot hit me")
})

test("when the shots leave too few TP, the shackle is paid on the combo and the weights decide", () => {
	// 7 PT : 2 tirs (30 de dégâts) laissent 1 PT. Un tir de moins paie l'entrave : 15 de dégâts perdus contre 100 de danger évités.
	assert.deepEqual(chosen(world({ tp: 7 })), ["pistol", "tranquilizer"], "defense weighs the danger avoided above one shot")
	// Danger évité de 10 seulement : le tir perdu vaut plus.
	assert.deepEqual(chosen(world({ tp: 7, damage: 10 })), ["pistol", "pistol"], "a weak enemy shot: the second pistol shot stays")
	// Poids `defense` nul : le danger ne pèse rien dans le score, le tir n'est jamais échangé contre l'entrave. Avec des PT laissés, le score est
	// le même avec ou sans elle : la règle de rang du livre départage (`betterStep` : à score égal, la case de moindre danger).
	const reckless = () => new LeekProfile({ attack: 1, kill: 1, defense: 0, survival: 0 })
	assert.deepEqual(chosen(world({ tp: 7, profile: reckless() })), ["pistol", "pistol"], "defense 0: no shot given up for a shackle")
	assert.deepEqual(chosen(world({ profile: reckless() })), ["pistol", "pistol", "tranquilizer"], "defense 0, 5 TP left: equal score, lower danger")
})

test("a zone shackle that would touch a friend is not added", () => {
	// Tranquillisant : cercle 1 autour de la cible. Allié voisin de la cible : pas de lancer ; à 2 cases : lancé.
	assert.deepEqual(chosen(world({ ally: [10, 6] })), ["pistol", "pistol"])
	assert.deepEqual(chosen(world({ ally: [10, 7] })), ["pistol", "pistol", "tranquilizer"])
})
