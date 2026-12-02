import assert from "node:assert/strict"
import test from "node:test"

// Fiche 125 : exactitude de mes propres tirs dans le livre (effets sur le lanceur, cibles des effets, vulnérabilité que je pose). Items
// réels de la table officielle (`weapon/get-all`, `chip/get-all`) ; règles du moteur : `Attack.applyOnCell`, `EffectDamage`,
// `EffectLifeDamage`, `EffectVulnerability`, `EffectAbsoluteVulnerability`.
globalThis.Effect = {
	DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13,
	VULNERABILITY: 26, ABSOLUTE_VULNERABILITY: 27, LIFE_DAMAGE: 28
}
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { CombatBook, SHAPE } = await import("../dist/Classes/Plannification/CombatBook.js")
const { bookItemOf } = await import("../dist/Classes/Plannification/BookItem.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")
const { bulbModelOfEntity } = await import("../dist/Classes/Plannification/BookSummon.js")
const { bulbWorthOf, summonValue, valueWeights } = await import("../dist/Classes/Plannification/BookSummonValue.js")
const { objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")
const { allyTurnDamage } = await import("../dist/Classes/Plannification/AllySupport.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, min, max, turns = 0, modifiers = 0, targets = 31) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers })
const weapon = (id, name, cost, features, extra = {}) =>
	({ id, name, cost, minRange: 1, maxRange: 8, needsLos: false, launchType: 7, maxUses: 3, area: 1, features, ...extra })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 8, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
const near = (actual, expected, message = "") => assert.ok(Math.abs(actual - expected) < 1e-9, `${message} ${actual} != ${expected}`)

/** Grille ouverte 25 x 11 (comme `book-item-exactness`) ; ennemis `[x, y, life, extra]` ; `parts(cell, foes)` : détail du danger par ennemi. */
function world({
	me: at = [6, 5], tp = 10, mp = 0, life = 300, maxLife = 300, strength = 0, weapons = [], chips = [], enemies = [[7, 5, 1000]],
	danger = () => 0, parts = null, effects = [], allies = []
} = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const me = { id: 1, name: "me", level: 25, life, maxLife, mp, tp, strength, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: weapons[0] ?? null, weapons, chips, effects, launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp, extra = {}], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: hp, mp: 0, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`), ...extra }
		enemy.cell.entity = enemy
		return enemy
	})
	// Alliés `[x, y, life, extra]` (fiche 128) : entités de mon camp, au jeu (`Fight.getAllies`).
	const friends = allies.map(([x, y, hp, extra = {}], i) => {
		const ally = { id: 50 + i, name: `ally${i}`, life: hp, maxLife: hp, mp: 3, tp: 10, weapons: [], chips: [], absoluteShield: 0, relativeShield: 0,
			effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`), ...extra }
		ally.cell.entity = ally
		return ally
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes,
		getAllies: () => [me, ...friends] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: danger(cell), breakdown: parts === null ? [] : parts(cell, foes) }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, foes, friends, profile: new LeekProfile(), context: { reachable, threat }, cells }
}
// Fiche 139 : ces tests lisent chaque candidat du tour joué (`trace.candidates`) : construction complète demandée (`everyCandidate`).
const run = (w, depth = 1) => planBeam(w.me, w.context, w.profile, { deepen: depth > 1, depth, everyCandidate: true })
const shares = (damage, hits) => (cell, foes) => foes.map((foe) => ({ enemyId: foe.id, name: foe.name, damage, shotCell: cell, weapon: null,
	weaponShots: 0, chips: [], swapTp: 0, boostTp: 0, strengthGain: 0, tpGain: 0, ...(hits === undefined ? {} : { hits }) }))
const shotsOf = (steps, shots) => steps.filter((step) => step.combo.weaponShots === shots && step.supports.length === 0)

// --- Point 2 : effets sur le lanceur ----------------------------------------------------------------------------------

// dark_katana (`weapon/get-all`) : 7 PT, 2 tirs, portée 1 ; 99 sur la cible, puis sur le LANCEUR une vulnérabilité de 15 % (1 tour,
// cumulable : modificateurs 5) et 44 dégâts (modificateurs 4).
const darkKatana = () => weapon(32, "dark_katana", 7, [feature(1, 99, 99), feature(26, 15, 15, 1, 5), feature(1, 44, 44, 0, 4)],
	{ minRange: 1, maxRange: 1, maxUses: 2, needsLos: true })

test("on the caster (dark_katana): the 44 damage it deals to me are not credited on the target", () => {
	// Avant : 99 + 44 = 143 par tir sur la cible.
	const book = new CombatBook([bookItemOf(darkKatana(), false)], 14)
	const combo = book.read({ strength: 0, magic: 0 }, { distance: 1, los: true, shape: SHAPE.LINE, tp: 14, held: 0, mask: book.maskOf(() => true) })
	assert.equal(combo.weaponShots, 2)
	assert.equal(combo.total, 2 * 99)
})

test("on the caster (dark_katana): my own vulnerability raises the damage I deal myself; my HP, score and lethality count it", () => {
	// Tir 1 : vulnérabilité 15 % sur moi, puis 44 × 1,15 = 50,6 ; tir 2 : 30 %, 44 × 1,3 = 57,2. Force 100 : × 2 (moteur : la force du
	// lanceur amplifie aussi le coup sur lui). Avant : rien sur moi.
	const w = world({ tp: 14, strength: 100, weapons: [darkKatana()] })
	const step = shotsOf(run(w).trace.candidates, 2)[0]
	assert.ok(step !== undefined, "two shots are a candidate")
	near(step.outcome.self, 2 * (50.6 + 57.2), "self damage")
	near(step.outcome.damage, 2 * 2 * 99)
	near(step.score, 2 * 2 * 99 - 2 * (50.6 + 57.2), "a sure loss at the price of defense (1)")
	const after = run(world({ tp: 14, strength: 100, weapons: [darkKatana()] })).result.beam.find((node) => node.steps[0].combo.weaponShots === 2)
	near(after.state.life, 300 - 2 * (50.6 + 57.2), "my simulated HP lose it")
	// 100 PV : deux tirs me tueraient (215,6), un seul aussi (101,2) : tout tir est mortel, aucun n'est joué.
	const weak = run(world({ tp: 14, strength: 100, life: 100, weapons: [darkKatana()] }))
	for (const candidate of weak.trace.candidates.filter((s) => s.combo.weaponShots > 0)) assert.equal(candidate.lethal, true, candidate.key)
	assert.equal(weak.result.best.steps[0].combo.weaponShots, 0, "never a shot that kills me")
})

test("on the caster (dark_katana): my shields reduce the damage I deal myself, my vulnerability raises the enemy's hits on me", () => {
	// Bouclier absolu 10 (2 tours) : 50,6 − 10 et 57,2 − 10. Danger : 2 coups de 30 de l'ennemi pendant sa phase, sous ma vulnérabilité de
	// 30 % (1 tour : elle tombe au début de mon tour suivant) et mon bouclier : 2 × (30 × 1,3 − 10) = 58 ; avant : 2 × (30 − 10) = 40.
	const w = world({ tp: 14, weapons: [darkKatana()], effects: [{ type: 6, value: 10, turns: 2 }], danger: () => 60,
		parts: shares(60, [{ amount: 30, count: 2, shielded: true }]) })
	const step = shotsOf(run(w).trace.candidates, 2)[0]
	near(step.outcome.self, 40.6 + 47.2)
	near(step.outcome.exposed, 58)
	const idle = run(w).trace.candidates.find((s) => s.combo.items.length === 0)
	near(idle.outcome.exposed, 40, "without the shots, no vulnerability")
	assert.equal(idle.outcome.self ?? 0, 0)
})

test("on the caster: the simulated turns note a self-hurting shot like the played turn (same score as its step)", () => {
	// Tours simulés (`expandTurn`, notation élaguée) : le meilleur enchaînement garde ses scores d'étape, recalculés par `stepOf`.
	const w = world({ tp: 14, mp: 1, weapons: [darkKatana()], enemies: [[7, 5, 5000]] })
	const result = run(w, 2).result
	assert.equal(result.depth, 2)
	let checked = 0
	for (const node of result.beam) {
		const second = node.steps[1]
		if (second.combo.weaponShots === 0) continue
		checked++
		assert.ok(second.outcome.self > 0, "the second turn hurts me too")
		near(second.score, second.outcome.damage - second.outcome.self - 0.5 * second.outcome.exposed, node.key)
	}
	assert.ok(checked > 0, "a sequence shoots on turn 2")
})

// --- Point 3 : cibles des effets (moteur `Attack.filterTarget`), dégâts selon mes PV, multipliés par le nombre de cibles ----------------

// burning (`chip/get-all`) : dégâts 78 à 87 et poison 78 à 87 (1 tour) sur les ennemis INVOCATIONS seulement (cibles 17) ; portée 4 à 6.
const burning = () => chip(105, "burning", 5, 2, [feature(1, 78, 87, 0, 0, 17), feature(13, 78, 87, 1, 1, 17), feature(16, 0, 0, 0, 0, 22)],
	{ minRange: 4, maxRange: 6, area: 5, needsLos: true })
// repotting (`chip/get-all`) : 18 à 20 de dégâts sur les alliés, le lanceur et les invocations (cibles 22), jamais sur un ennemi.
const repotting = () => chip(157, "repotting", 4, 2, [feature(11, 0, 0, 0, 0, 22), feature(1, 18, 20, 0, 0, 22)], { minRange: 1, maxRange: 14 })

test("targets: burning hurts enemy summons only, repotting no enemy at all; neither is credited on a leek", () => {
	// Avant : 82,5 de dégâts (et son poison) crédités sur un poireau ; repotting : 19 sur tout ennemi.
	const leek = run(world({ tp: 9, chips: [burning(), repotting()], enemies: [[11, 5, 1000]] }))
	for (const step of leek.trace.candidates) assert.equal(step.combo.items.length, 0, step.key)
	const bulb = run(world({ tp: 9, chips: [burning(), repotting()], enemies: [[11, 5, 1000, { summoned: true }]] }))
	const shot = bulb.trace.candidates.find((step) => step.combo.items.length > 0)
	assert.ok(shot !== undefined, "burning is cast on a summon")
	assert.deepEqual(shot.combo.items.map((i) => bulb.catalog.book.items[i].ref.name), ["burning"])
	near(shot.outcome.damage, 82.5 + 82.5, "damage and poison on the summon")
})

// punishment (`chip/get-all`) : 25 % de mes PV sur la cible, puis 75 % de mes PV sur moi (`LIFE_DAMAGE`, modificateurs 4) ; portée 1.
const punishment = () => chip(114, "punishment", 5, 3, [feature(28, 25, 25), feature(28, 75, 75, 0, 4)], { minRange: 1, maxRange: 1, needsLos: true })

test("life damage (punishment): 25 % of my HP on the target, 75 % of what I keep on me; my strength plays no part", () => {
	// Moteur (`EffectLifeDamage`) : (valeur / 100) × PV du lanceur, ni force ni nombre de cibles. 300 PV : 75 sur la cible, 225 sur moi
	// (mes PV après le 1er effet). Avant : aucun dégât (pas de feature `DAMAGE`), puce ignorée.
	const w = world({ tp: 5, strength: 200, chips: [punishment()] })
	const step = run(w).trace.candidates.find((s) => s.combo.items.length > 0)
	assert.ok(step !== undefined, "punishment is a candidate")
	near(step.outcome.damage, 75)
	near(step.outcome.self, 225)
	const book = new CombatBook([bookItemOf(punishment(), true)], 5)
	const query = { distance: 1, los: true, shape: SHAPE.LINE, tp: 5, held: -1, mask: book.maskOf(() => true) }
	near(book.read({ strength: 0, magic: 0, life: 120 }, query).total, 30, "a fifth of the HP: a fifth of the damage")
})

// plasma (`chip/get-all`) : 37 à 39 de dégâts multipliés par le nombre de cibles de sa zone (en plus de 2, cibles 31 : tout le monde) ;
// portée 0 à 6.
const plasma = () => chip(143, "plasma", 9, 3, [feature(1, 37, 39, 0, 2)], { minRange: 0, maxRange: 6, area: 6, needsLos: true })

test("multiplied by targets (plasma): cast on an enemy with another one in its zone, each hit counts both", () => {
	// Moteur (`Attack.applyOnCell`, `EffectDamage`) : targetCount = entités de la zone que ses cibles retiennent, la cible comprise. Avant : 38.
	const alone = run(world({ tp: 9, chips: [plasma()], enemies: [[10, 5, 1000]] })).trace.candidates.find((s) => s.combo.items.length > 0)
	near(alone.outcome.damage, 38)
	const pair = run(world({ tp: 9, chips: [plasma()], enemies: [[10, 5, 1000], [11, 5, 1000]] }))
	const onFirst = pair.trace.candidates.find((s) => s.combo.items.length > 0 && s.target.enemy.id === 2)
	// Fiche 145 : le second ennemi, à 1 case, reçoit aussi le coup multiplié à 0,8 (somme de zone) ; la cible garde 2 × 38.
	near(onFirst.outcome.damage - onFirst.zone[1], 2 * 38, "the second enemy is in the plus zone of the first")
	near(onFirst.zone[1], 0.8 * 2 * 38, "the second enemy receives the multiplied hit at 0.8")
	const apart = run(world({ tp: 9, chips: [plasma()], enemies: [[10, 5, 1000], [12, 6, 1000]] }))
	const single = apart.trace.candidates.find((s) => s.combo.items.length > 0 && s.target.enemy.id === 2)
	near(single.outcome.damage, 38, "(12, 6) is outside the plus zone of (10, 5)")
})

// --- Point 4 : la vulnérabilité que je pose (moteur : bouclier négatif, `EffectVulnerability`, `EffectAbsoluteVulnerability`) ----------

// shotgun (`weapon/get-all`) : 5 PT, 2 tirs, portée 1 à 5 en ligne ; 33 à 43 de dégâts, puis vulnérabilité absolue 25 (1 tour, cumulable).
const shotgun = () => weapon(4, "shotgun", 5, [feature(1, 33, 43), feature(27, 25, 25, 1, 1)], { minRange: 1, maxRange: 5, maxUses: 2, launchType: 1, needsLos: true })
// shuriken (`chip/get-all`) : 6 PT, recharge 1, portée 1 à 10 en ligne ; 50 à 60, puis vulnérabilité 30 % (2 tours, NON cumulable).
const shuriken = () => chip(411, "shuriken", 6, 1, [feature(1, 50, 60), feature(26, 30, 30, 2, 0)], { minRange: 1, maxRange: 10, launchType: 1, needsLos: true })
// pistol (`weapon/get-all`) : 3 PT, 4 tirs, portée 1 à 7 ; 15 à 20.
const pistol = () => weapon(1, "pistol", 3, [feature(1, 15, 20)], { minRange: 1, maxRange: 7, maxUses: 4, needsLos: true })
// neutrino (`weapon/get-all`) : 4 PT, 3 tirs, portée 2 à 6 en diagonale ; 25 à 30, puis vulnérabilité 8 % (2 tours, cumulable).
const neutrino = () => weapon(27, "neutrino", 4, [feature(1, 25, 30), feature(26, 8, 8, 2, 1)], { minRange: 2, maxRange: 6, maxUses: 3, launchType: 2, needsLos: true })
const tableOf = (items) => new CombatBook(items, 14)

test("vulnerability I pose (shotgun): the second shot gains the absolute vulnerability of the first, under the target's shield too", () => {
	// Tir 1 : 38 ; tir 2 : 38 + 25 = 63. Bouclier absolu 10 : 28, puis 38 − (10 − 25) = 53. Avant : 76 et 56.
	const book = tableOf([bookItemOf(shotgun(), false)])
	const query = { distance: 3, los: true, shape: SHAPE.LINE, tp: 10, held: 0, mask: book.maskOf(() => true) }
	near(book.read({ strength: 0, magic: 0 }, query).total, 38 + 63)
	near(book.read({ strength: 0, magic: 0 }, query, { relative: 0, absolute: 10 }).total, 28 + 53)
})

test("vulnerability I pose (shuriken): a chip cast before the weapon shots raises them by 30 %, and it is cast first", () => {
	// Puces avant les tirs (`TacticalExecution.ts`) : 55 + 2 × 17,5 × 1,3 = 100,5 ; avant : 90.
	const book = tableOf([bookItemOf(pistol(), false), bookItemOf(shuriken(), true)])
	const combo = book.read({ strength: 0, magic: 0 }, { distance: 3, los: true, shape: SHAPE.LINE, tp: 12, held: 0, mask: book.maskOf(() => true) })
	assert.deepEqual([...combo.items].sort(), [0, 0, 1])
	near(combo.total, 55 + 2 * 17.5 * 1.3)
})

test("vulnerability I pose (neutrino): three shots stack 8 % each, and the 24 % still on the target raise my next turn", () => {
	// Tour 1 : 27,5 × (1 + 1,08 + 1,16) = 89,1 ; la vulnérabilité (2 tours) couvre mon tour suivant : 24 %, puis 32 %, 40 % avec les
	// nouveaux tirs : 27,5 × (1,24 + 1,32 + 1,40) = 108,9. Avant : 82,5 à chaque tour.
	const w = world({ me: [6, 5], tp: 12, mp: 1, weapons: [neutrino()], enemies: [[9, 8, 5000]] })
	const node = run(w, 2).result.best
	assert.equal(node.steps.length, 2)
	assert.equal(node.steps[0].combo.weaponShots, 3)
	near(node.steps[0].outcome.damage, 27.5 * (1 + 1.08 + 1.16))
	assert.equal(node.steps[1].combo.weaponShots, 3)
	near(node.steps[1].outcome.damage, 27.5 * (1.24 + 1.32 + 1.4))
})

// --- Fiche 128 : mes coups de zone sur mes entités amies (moteur `Attack.applyOnCell` : toute entité vivante de la zone que les cibles de
// l'effet retiennent, à 1 − 0,2 × distance de la case visée) ------------------------------------------------------------------------------

// flash (`chip/get-all`, Éclair) : 3 PT, recharge 1, portée 1 à 10 en ligne, vue ; 32 à 35 (moyenne 33,5), zone cercle 1 (`area` 3), cibles 31
// (alliés compris). spark : 3 PT, portée 0 à 10 sans vue, case seule ; ici 25 (valeur choisie sous celle de l'éclair).
const flash = () => chip(6, "flash", 3, 1, [feature(1, 32, 35)], { minRange: 1, maxRange: 10, launchType: 1, area: 3, needsLos: true })
const spark = () => chip(18, "spark", 3, 0, [feature(1, 25, 25)], { minRange: 0, maxRange: 10 })
const flashOn = (run, id = 2) => run.trace.candidates.find((s) => s.combo.items.length === 1 && s.target?.enemy.id === id &&
	run.catalog.book.items[s.combo.items[0]].ref.name === "flash" && !run.catalog.book.items[s.combo.items[0]].splash)

test("zone (flash) on an enemy next to an allied leek: the shot loses the ally's HP at the ally-heal weight of the profile", () => {
	// Allié en (9, 6), voisin de la cible (9, 5) : 33,5 × 0,8 = 26,8 PV, au prix de 0,5 (`allyHeal` de Kassbi) : 13,4. Avant : 33,5.
	const step = flashOn(run(world({ tp: 3, chips: [flash()], enemies: [[9, 5, 1000]], allies: [[9, 6, 500]] })))
	assert.ok(step !== undefined, "flash on the enemy is a candidate")
	near(step.outcome.damage, 33.5)
	near(step.outcome.allyHurt, 33.5 * 0.8, "HP lost by the ally")
	near(step.outcome.allyLoss, 0.5 * 33.5 * 0.8)
	near(step.score, 33.5 - 0.5 * 33.5 * 0.8, "a sure loss")
})

test("zone (flash), guard: no friendly entity in the zone, the value of the shot is unchanged", () => {
	// Allié à deux cases de la cible (9, 7) : hors du cercle 1.
	for (const allies of [[], [[9, 7, 500]]]) {
		const step = flashOn(run(world({ tp: 3, chips: [flash()], enemies: [[9, 5, 1000]], allies })))
		near(step.score, 33.5, JSON.stringify(allies))
		assert.equal(step.outcome.allyHurt, undefined)
	}
})

test("zone (flash): when its cost on the ally outweighs the gain, the book shoots the spark on the same enemy instead", () => {
	// Tir de rechange sans l'item qui touche l'ami (`alternativesOf`) : étincelle 25 > éclair 33,5 − 13,4 = 20,1. Avant : éclair (la table
	// ne rend que le meilleur combo, l'étincelle n'était jamais lue). Sans allié voisin, l'éclair reste.
	const names = (w) => { const r = run(w); return r.result.best.steps[0].combo.items.map((i) => r.catalog.book.items[i].ref.name) }
	assert.deepEqual(names(world({ tp: 3, chips: [flash(), spark()], enemies: [[9, 5, 1000]], allies: [[9, 6, 500]] })), ["spark"])
	assert.deepEqual(names(world({ tp: 3, chips: [flash(), spark()], enemies: [[9, 5, 1000]] })), ["flash"])
})

// Bulbe chétif officiel (puny_bulb : casque, caillou, bandage, protéine ; `chip/get-all`, `summon/get-all`), comme `combat-book-beam`.
const bulbKit = () => [
	chip(21, "helmet", 3, 3, [feature(6, 15, 15, 2, 0, 30)], { maxRange: 4 }), chip(19, "pebble", 2, 1, [feature(1, 2, 34)], { needsLos: true, maxRange: 5 }),
	chip(3, "bandage", 2, 1, [feature(2, 23, 28, 0, 0, 30)], { needsLos: true, maxRange: 6 }), chip(8, "protein", 3, 3, [feature(38, 80, 100, 2, 0, 30)], { maxRange: 4 })
]
const punyBulb = () => chip(73, "puny_bulb", 6, 4, [feature(14, 1, 1)], {
	minRange: 1, maxRange: 3, needsLos: true, bulbChips: bulbKit(), bulbStats: { 0: [50, 300], 1: [4, 7], 2: [3, 5], 3: [0, 100], 4: [0, 100], 6: [0, 100], 12: [0, 100], 13: [0, 0] }
})

test("zone (flash) on an enemy next to my bulb: the shot loses the bulb's HP at the bulb's value per HP", () => {
	// Mon bulbe (90 PV) en (9, 6) : 26,8 PV, au prix de sa valeur moyenne avec mes poids (`summonValue`, faits du tour réel) / 90 PV.
	const bulb = { summoned: true, maxLife: 90, tp: 4, maxTP: 4, mp: 3, maxMP: 3, strength: 16, agility: 16, wisdom: 16, science: 16, magic: 0,
		resistance: 0, name: "puny_bulb", chips: bulbKit() }
	const w = world({ tp: 3, chips: [flash(), punyBulb()], enemies: [[9, 5, 1000]], allies: [[9, 6, 90, bulb]] })
	w.me.level = 49
	w.me.summon = () => 1
	w.friends[0].summoner = w.me
	const step = flashOn(run(w))
	const value = summonValue(bulbWorthOf(bulbModelOfEntity(w.friends[0])), valueWeights(objectiveOf(w.profile.weights)), {
		missing: 0, taken: 0, force: 0, boosted: false, damage: allyTurnDamage(w.me, 0, 3, 0), hasBulb: false, enemyLife: 1000
	}).total
	assert.ok(value > 0, "the bulb is worth something")
	near(step.outcome.allyHurt, 33.5 * 0.8)
	near(step.outcome.allyLoss, 33.5 * 0.8 * value / 90, "the bulb's value per HP")
	near(step.score, 33.5 - 33.5 * 0.8 * value / 90)
})

// laser (`weapon/get-all`) : 6 PT, portée 2 à 9 en ligne, vue ; 43 à 59 ; zone « ligne » (`area` 2) : aucune case autour de la cible.
const laser = () => weapon(6, "laser", 6, [feature(1, 43, 59)], { minRange: 2, maxRange: 9, maxUses: 2, launchType: 1, needsLos: true, area: 2 })

test("laser: its line is not a zone of the book (no HP counted on the ally); `laserChecked` keeps judging it, unchanged", () => {
	// L'allié (10, 5) est sur la ligne derrière la cible (9, 5) : le faisceau ne simule pas la ligne (`BookPlanner.laserChecked`, `laserAllies`).
	const step = run(world({ tp: 6, weapons: [laser()], enemies: [[9, 5, 1000]], allies: [[10, 5, 500]] })).trace.candidates
		.find((s) => s.combo.weaponShots === 1)
	assert.ok(step !== undefined)
	assert.equal(step.outcome.allyHurt, undefined)
	near(step.score, 51)
})
