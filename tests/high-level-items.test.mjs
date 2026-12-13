import assert from "node:assert/strict"
import test from "node:test"

// Objets de niveau 201 à 300 (valeurs du catalogue du jeu, `scripts/compat/catalogue-du-jeu.json` ; moteur officiel) :
// - Lance solaire (REPEL 53, `Attack.applyOnCell`) : la cible repoussée de 4 cases après les dégâts ; le livre ne simule pas ce déplacement, donc
//   aucun tir ne la suit dans le tour (2e arme d'un combo, aucune suite après elle). Avant : 1re ou 2e arme selon l'arme en main, suites permises.
// - Foudroyeur amélioré (RAW_HEAL 57 sur le lanceur, 100) et fusil quantique (STEAL_LIFE 61 : la vie max ôtée par l'effet précédent, `EffectStealLife`) :
//   soin rendu au lanceur à chaque tir, crédité comme mon vol de vie. Avant : non compté.
// - Dopage (AFTEREFFECT 25, `EffectAftereffect` : au lancer puis au début de chacun des 3 tours de la cible) : PV ôtés à l'allié boosté, retranchés
//   du gain de son boost. Avant : non compté.
// - Lavage de cerveau (SHACKLE_WISDOM 48, × magie) : sagesse ôtée relue au soin simulé de sa cible. Avant : hors du livre.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
globalThis.Fight = { turn: 1 }
const { bookItemOf } = await import("../dist/Classes/Plannification/BookItem.js")
const { CombatBook, SHAPE } = await import("../dist/Classes/Plannification/CombatBook.js")
const { boostItemsOf, resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { allyBits } = await import("../dist/Classes/Context/ItemReach.js")
const support = await import("../dist/Classes/Plannification/AllySupport.js")
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { stayStill } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap, buildThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")
const { steadyHeal } = await import("./helpers/enemy-heal.mjs")
const { contagionOf } = await import("../dist/Classes/Plannification/BookContagion.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, v1, v2, turns = 0, modifiers = 0, targets = 31) => ({ type, minValue: v1, maxValue: v1 + v2, turns, targets, modifiers })
const sunSpear = () => ({ id: 440, name: "sun_spear", cost: 7, minRange: 1, maxRange: 4, launchType: 1, area: 2, needsLos: true, maxUses: 1,
	features: [feature(1, 75, 15), feature(53, 4, 0)] })
const lightninger = () => ({ id: 225, name: "enhanced_lightninger", cost: 9, minRange: 6, maxRange: 10, launchType: 7, area: 11, needsLos: true, maxUses: 2,
	features: [feature(1, 89, 4), feature(57, 100, 0, 0, 4)] })
const quantum = () => ({ id: 428, name: "quantum_rifle", cost: 10, minRange: 5, maxRange: 10, launchType: 7, area: 9, needsLos: true, maxUses: 1,
	features: [feature(1, 68, 7), feature(30, 68, 7), feature(61, 0, 0, 0, 4)] })
const doping = () => ({ id: 26, name: "doping", cost: 5, minRange: 0, maxRange: 6, launchType: 7, area: 4, needsLos: true, maxUses: -1, cooldown: 1,
	currentCooldown: 0, features: [feature(3, 30, 5, 3, 0, 26), feature(25, 30, 5, 3, 0, 26)] })
const brainwashing = () => ({ id: 170, name: "brainwashing", cost: 6, minRange: 1, maxRange: 8, launchType: 3, area: 1, needsLos: true, maxUses: -1,
	cooldown: 1, currentCooldown: 0, features: [feature(48, 32, 7, 2, 1)] })

// --- Lance solaire : jamais suivie d'un tir -------------------------------------------------------------------------------------------------

const weaponItem = (hits, cost, uses, extra = {}) => ({ isWeapon: true, hits, lows: hits, cost, minRange: 1, maxRange: 8, needsLos: false, uses, stat: "strength", ...extra })
const read = (book, q) => book.read({ strength: 0, magic: 0 }, { distance: 4, los: true, shape: SHAPE.LINE, mask: book.maskOf(() => true), ...q })

test("sun spear: in the book for its damage, marked as repelling; a repelling chip is out of the book", () => {
	const item = bookItemOf(sunSpear(), false)
	assert.deepEqual([item.hits, item.repels], [[82.5], true])
	assert.equal(bookItemOf({ ...sunSpear(), cooldown: 0, currentCooldown: 0 }, true), null, "chips are cast before the weapons: never in the book")
	assert.equal(bookItemOf({ ...sunSpear(), features: [feature(1, 75, 15)] }, false).repels, undefined)
})

test("sun spear: always the 2nd weapon of a pair, even in hand (re-equip paid), never paired with another repelling weapon", () => {
	// Lance (7 PT, 82,5, 1 tir) en main et pistolet (3 PT, 30, 2 tirs), 15 PT : pistolet x2 (1 + 6) puis lance (1 + 7) = 15 PT, 142,5.
	// Avant : lance d'abord (arme en main, 7 PT) puis pistolet x2 (1 + 6) : la cible repoussée de 4 cases avant les tirs du pistolet.
	const book = new CombatBook([weaponItem([82.5], 7, 1, { repels: true }), weaponItem([30], 3, 2)], 15)
	const combo = read(book, { tp: 15, held: 0 })
	assert.deepEqual([...combo.items], [1, 1, 0], "the spear fires last")
	assert.deepEqual([combo.total, combo.tp], [142.5, 15], "two weapon swaps paid")
	assert.equal(read(book, { tp: 14, held: 0 }).items.at(-1), 0, "14 PT: the spear still last (a cheaper combo)")
	const plain = new CombatBook([weaponItem([82.5], 7, 1), weaponItem([30], 3, 2)], 15)
	assert.deepEqual([...read(plain, { tp: 15, held: 0 }).items], [0, 1, 1], "without the repel: the held weapon first, as before")
	const twin = new CombatBook([weaponItem([82.5], 7, 1, { repels: true }), weaponItem([82.5], 7, 1, { repels: true })], 16)
	assert.equal(read(twin, { tp: 16, held: 0 }).items.length, 1, "two repelling weapons: one alone")
})

/** Moi (#1) en (6,5), 12 PT, 0 PM, `spear` (5 PT, 90, 1 tir) en main et magnum (4 PT, 60, 1 tir) ; A (#2, 80 PV) en (8,5), B (#3, 400 PV) en (6,8). */
function followWorld(spear) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const magnum = { id: 2, name: "magnum", cost: 4, minRange: 1, maxRange: 7, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 60, 0)] }
	const me = { id: 1, name: "me", level: 250, life: 300, maxLife: 300, mp: 0, tp: 12, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: spear, weapons: [spear, magnum], chips: [], effects: [], launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = [[8, 5, 80], [6, 8, 400]].map(([x, y, hp], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: 400, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn: 4, me, getAliveEnemies: () => foes, getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me] }
	const reachable = computeReachableCells(me, 0, 4)
	const threat = new ThreatMap(me.id, 4, new Map([...reachable.entries()].map(({ cell, cost }) => {
		const breakdown = [{ enemyId: 2, name: "#2", damage: 60 }, { enemyId: 3, name: "#3", damage: 100 }]
		return [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: 160, breakdown }]
	})), { candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 2, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return planBeam(me, { reachable, threat }, new LeekProfile(), { depth: 1, everyCandidate: true })
}

test("sun spear: no follow-up after a combo that fires it (the other enemy may have been repelled along the line)", () => {
	const spear = (features) => ({ id: 1, name: "spear", cost: 5, minRange: 1, maxRange: 4, needsLos: false, launchType: 1, area: 1, maxUses: 1, features })
	// Sans répulsion : la lance achève A (90 >= 80), puis le magnum entame B des 7 PT restants (1 + 4).
	const plain = followWorld(spear([feature(1, 90, 0)]))
	const best = plain.result.best.steps[0]
	assert.deepEqual([best.target.enemy.id, best.follow?.target.enemy.id], [2, 3])
	// Avec : aucun candidat dont la suite vient après une lance.
	const run = followWorld(spear([feature(1, 90, 0), feature(53, 4, 0)]))
	const items = run.catalog.book.items
	assert.equal(items[0].repels, true)
	assert.ok(run.trace.candidates.every((step) => step.follow === null || !step.combo.items.some((i) => items[i].repels === true)),
		"before: the follow-up on B after the spear on A")
	assert.equal(run.result.best.steps[0].follow, null)
})

// --- Soin rendu au lanceur ---------------------------------------------------------------------------------------------------------------

test("enhanced lightninger and quantum rifle: the heal on their caster is read per shot", () => {
	assert.equal(bookItemOf(lightninger(), false).selfHeal, 100, "RAW_HEAL 100 on the caster")
	// Vol de vie = vie max ôtée par l'effet qui précède (NOVA_DAMAGE 68-75, × (1 + science / 100)).
	assert.equal(bookItemOf(quantum(), false, 100).selfHeal, 71.5 * 2)
	assert.equal(bookItemOf(quantum(), false, 100).nova, 71.5 * 2)
	assert.equal(bookItemOf(sunSpear(), false).selfHeal, undefined)
})

/** Moi (#1) en (3,5), 0 PM, 9 PT, à `life` / 1000 PV ; un ennemi immobile (3000 PV) en (11,5) qui tire `gun` (100, portée 12). */
function healWorld(weapons, life) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const gun = { id: 71, name: "gun", cost: 10, minRange: 1, maxRange: 12, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 100, 0)] }
	const me = { id: 1, name: "me", level: 250, life, maxLife: 1000, mp: 0, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: weapons[0], weapons, chips: [], effects: [], launchedEffects: [], cell: cells.get("3,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: 3000, maxLife: 3000, mp: 0, tp: 10, strength: 0, magic: 0, weapon: gun, weapons: [gun], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get("11,5") }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, 0, 1)
	const threat = buildThreatMap(me, reachable, [{ id: 2, name: "enemy", strength: 0, tp: 10, weapon: gun, otherWeapons: [], chips: [], boosts: [],
		reachable: computeReachableCells(enemy, 0, 1, { ignoreEntityId: me.id }) }], 1)
	const run = planBeam(me, { reachable, threat }, new LeekProfile(), { depth: 1, mover: stayStill })
	const step = run.result.best.steps[0]
	return { items: step.combo.items.map((i) => run.catalog.book.items[i].ref.name), heal: step.outcome.heal }
}

test("enhanced lightninger: wounded, its 100 PV per shot are credited to the turn (as my life steal); at full life, nothing", () => {
	// La table classe les combos par dégâts : le soin n'y entre pas, il est crédité au score du tour qui tire (et relève ma limite létale).
	const light = { ...lightninger(), area: 1, maxUses: 1 }
	const wounded = healWorld([light], 500)
	assert.deepEqual(wounded.items, ["enhanced_lightninger"])
	assert.equal(wounded.heal, 100, "before: 0 (heal not read)")
	assert.equal(healWorld([light], 950).heal, 50, "capped to my missing life")
	assert.equal(healWorld([light], 1000).heal, 0)
})

// --- Dopage : contrecoup sur l'allié ----------------------------------------------------------------------------------------------------

test("doping: the aftereffect on the boosted ally (cast, then each of its 3 turns, × science) is taken off the boost gain", () => {
	const boosts = boostItemsOf(doping(), 100, allyBits(false))
	assert.deepEqual(boosts.map((boost) => [boost.stat, boost.gain, boost.hurt]), [["strength", 65, 32.5 * 2 * 4]])
	assert.deepEqual(boostItemsOf(doping(), 100), [], "never on me (targets 26: no caster bit)")
	globalThis.Fight = { turn: 5, getAliveEnemies: () => [] }
	const gun = { id: 91, name: "gun", cost: 4, minRange: 1, maxRange: 7, needsLos: false, maxUses: -1, features: [{ type: 1, minValue: 30, maxValue: 30 }] }
	const ally = (life) => ({ id: 4, name: "Sub", life, maxLife: 1000, tp: 10, mp: 3, strength: 100, agility: 0, weapons: [gun], chips: [], effects: [],
		launchedEffects: [], cell: { id: 1, x: 5, y: 7 } })
	const planned = [{ damage: 900, strength: 100 }, { damage: 900, strength: 100 }, { damage: 900, strength: 100 }]
	const bare = [{ ...boosts[0], hurt: undefined }]
	const gain = support.allyBoostGain(ally(1000), bare, { bulb: false }, planned, true)
	assert.ok(gain > 260, `${gain}`)
	assert.ok(Math.abs(support.allyBoostGain(ally(1000), boosts, { bulb: false }, planned, true) - (gain - 260)) < 1e-9, "before: the full gain")
	assert.equal(support.allyBoostGain(ally(200), boosts, { bulb: false }, planned, true), 0, "an ally the aftereffect may kill: nothing")
})

// --- Lavage de cerveau : sagesse ôtée relue au soin de sa cible -----------------------------------------------------------------------------

/**
 * Moi (#1) en (3,5), 3 PM, 6 PT, magie 300, Lavage de cerveau et un pistolet (60, 3 PT, 2 tirs, portée 1 à 3) ; un ennemi immobile (sagesse 100,
 * 900 / 1000 PV) en (12,5), hors de portée du pistolet ce tour, à portée au suivant ; il tire `gun` et se soigne de `heal` à chaque phase.
 */
function washWorld(heal) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const gun = { id: 71, name: "gun", cost: 10, minRange: 1, maxRange: 12, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 100, 0)] }
	const pistol = { id: 37, name: "pistol", cost: 3, minRange: 1, maxRange: 3, launchType: 7, area: 1, needsLos: true, maxUses: 2, features: [feature(1, 60, 0)] }
	const me = { id: 1, name: "me", level: 270, life: 1000, maxLife: 1000, mp: 3, tp: 6, strength: 0, magic: 300, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: pistol, weapons: [pistol], chips: [brainwashing()], effects: [], launchedEffects: [], cell: cells.get("3,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: 900, maxLife: 1000, mp: 0, tp: 10, strength: 0, magic: 0, wisdom: 100, weapon: gun, weapons: [gun], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get("12,5") }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = buildThreatMap(me, reachable, [{ id: 2, name: "enemy", strength: 0, tp: 10, weapon: gun, otherWeapons: [], chips: [], boosts: [],
		reachable: computeReachableCells(enemy, 0, 1, { ignoreEntityId: me.id }) }], 1)
	const run = planBeam(me, { reachable, threat }, new LeekProfile(), { depth: 2, mover: stayStill, ...(heal > 0 ? { healOf: () => steadyHeal(heal) } : {}) })
	return { items: run.result.best.steps[0].combo.items.map((i) => run.catalog.book.items[i].ref.name), book: run.catalog.book }
}

test("brainwashing: cast alone on a healer (its wisdom shackle halves his heal), never on an enemy that does not heal", () => {
	const item = bookItemOf(brainwashing(), true)
	assert.deepEqual(item.shackles.map((step) => [step.stat, step.scaled, step.turns, step.stacks]), [["wisdom", true, 2, true]], "before: null (out of the book)")
	const healer = washWorld(100)
	assert.equal(healer.book.bindLeek, 0b10, "a bind-only item")
	// Sagesse 100 - 142 (32-39 x 4) : son soin de 100 x (1 + 0 / 100) / (1 + 100 / 100) = 50 ; mes 120 du tour suivant reprennent d'abord les PV
	// regagnés (`SimEnemy.regained`) : 70 crédités au lieu de 20.
	assert.deepEqual(healer.items, ["brainwashing"])
	assert.deepEqual(washWorld(0).items, [], "no heal: nothing to cut")
})

// --- Sabre luisant : la cible amputée ne tire plus d'arme à la phase adverse ------------------------------------------------------------------

// Moteur : `EffectAddState` (état 13 AMPUTATED : `setWeapon(null)`), `State.setWeapon` / `State.useWeapon` (refusés tant qu'il dure) ; effet
// non périodique, il perd un tour au début du tour de son lanceur (`Entity.startTurn`) : 1 tour couvre la phase adverse qui suit mon tir.
const saber = (features = [feature(1, 120, 20), feature(59, 13, 0, 1)]) => ({ id: 609, name: "glowing_saber", cost: 12, minRange: 1, maxRange: 1,
	launchType: 7, area: 1, needsLos: true, maxUses: 1, features })

/** Moi (#1) en (6,5), 1 PM, 12 PT, `weapon` ; l'ennemi (#2, 5000 PV, 0 PM) en (8,5) tient une massue (100, 10 PT, portée 1 à 10) et une étincelle (20, 5 PT, 2 lancers). */
function saberWorld(weapon) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const club = { id: 72, name: "club", cost: 10, minRange: 1, maxRange: 10, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 100, 0)] }
	const spark = { id: 18, name: "spark", cost: 5, minRange: 1, maxRange: 10, needsLos: false, launchType: 7, maxUses: 2, area: 1, cooldown: 0,
		currentCooldown: 0, features: [feature(1, 20, 0)] }
	const me = { id: 1, name: "me", level: 250, life: 1000, maxLife: 1000, mp: 1, tp: 12, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips: [], effects: [], launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: 5000, maxLife: 5000, mp: 0, tp: 10, strength: 0, magic: 0, weapon: club, weapons: [club], chips: [spark],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get("8,5") }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = buildThreatMap(me, reachable, [{ id: 2, name: "enemy", strength: 0, tp: 10, weapon: club, otherWeapons: [], chips: [spark], boosts: [],
		reachable: computeReachableCells(enemy, 0, 1, { ignoreEntityId: me.id }) }], 1)
	return { me, cells, context: { reachable, threat } }
}

test("glowing saber: its amputation is read as a 1-turn shackle on the target; other states are not", () => {
	assert.deepEqual(bookItemOf(saber(), false).shackles.map((step) => [step.stat, step.min, step.max, step.scaled, step.turns, step.stacks]),
		[["weapon", 1, 1, false, 1, false]], "before: no shackle (the state unread)")
	assert.equal(bookItemOf(saber([feature(1, 120, 20), feature(59, 2, 0, 1)]), false).shackles, undefined, "unhealable state: not an amputation")
})

test("glowing saber: the amputated enemy fires only its chips in the next enemy phase; the phase after reads its weapon again", () => {
	const w = saberWorld(saber())
	const contact = w.cells.get("7,5")
	assert.equal(w.context.threat.dangerAt(contact), 100, "map of the turn: the club (100) beats two sparks (40)")
	const run = planBeam(w.me, w.context, new LeekProfile(), { depth: 1, mover: stayStill, everyCandidate: true })
	const hit = run.trace.candidates.find((step) => step.finalCell === contact && step.combo.items.length === 1)
	assert.equal(hit.cellDanger, 40, "after the saber: two sparks only (before: 100)")
	const plain = saberWorld(saber([feature(1, 120, 20)]))
	const guard = planBeam(plain.me, plain.context, new LeekProfile(), { depth: 1, mover: stayStill, everyCandidate: true })
	const near = plain.cells.get("7,5")
	assert.equal(guard.trace.candidates.find((step) => step.finalCell === near && step.combo.items.length === 1).cellDanger, 100, "guard: no amputation")
	const deep = planBeam(w.me, w.context, new LeekProfile(), { depth: 2, deepen: true, mover: stayStill })
	const [first, second] = deep.result.best.steps
	assert.equal(first.cellDanger, 40)
	assert.equal(second.plan.state.enemies[0].shackled, undefined, "1 turn: gone after the enemy phase")
	assert.equal(second.cellDanger, second.combo.items.length === 1 ? 40 : 100)
})

// --- Covid : le poison se propage à la fin du tour de son porteur, moi compris -------------------------------------------------------------

// Moteur : `Attack.applyOnCell` (PROPAGATION 43 : distance des effets suivants), `Entity.endTurn` (à la fin du tour du porteur, copie du poison,
// durée et valeurs d'origine, sur toute entité à 2 cases ou moins, sauf celle qui a déjà un effet de l'item : `NOT_REPLACEABLE`).
const covid = (features = [feature(43, 2, 0, 0, 8), feature(13, 69, 10, 7, 8)]) => ({ id: 152, name: "covid", cost: 8, minRange: 0, maxRange: 2,
	launchType: 7, area: 1, needsLos: true, maxUses: -1, cooldown: 7, currentCooldown: 0, features })

/** Moi (#1) en (5,5), `mp` PM, 10 PT, `chips` et `weapons` ; un ennemi (#2, 3000 PV, 0 PM) en `at`, d'effets `effects` ; carte faite à la main, danger nul. */
function covidWorld({ chips = [], weapons = [], at = [7, 5], effects = [], myEffects = [], mp = 0 } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const me = { id: 1, name: "me", level: 250, life: 3000, maxLife: 3000, mp, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: weapons[0] ?? null, weapons, chips, effects: myEffects, launchedEffects: [], cell: cells.get("5,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: 3000, maxLife: 3000, mp: 0, tp: 10, strength: 0, magic: 0, weapon: null, weapons: [], chips: [],
		absoluteShield: 0, relativeShield: 0, effects, launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`) }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) => [cell.x * 4096 + cell.y,
		{ cell, mpCost: cost, danger: 0, breakdown: [] }])), { candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1,
		pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, cells, context: { reachable, threat } }
}

test("covid: read as a contagion (one tick x magic, radius 2) on its target; without propagation, a plain poison", () => {
	const item = bookItemOf(covid(), true)
	assert.deepEqual(item.shackles.map((step) => [step.stat, step.min, step.max, step.scaled, step.turns, step.radius]), [["contagion", 69, 79, true, 7, 2]],
		"before: no contagion (propagation unread)")
	assert.equal(bookItemOf(covid([feature(13, 69, 10, 7, 8)]), true).shackles, undefined)
})

test("covid cast at 2 cells: my final cell within 2 of its target catches it (1st tick in the danger, 6 later ticks on me); none without propagation", () => {
	const w = covidWorld({ chips: [covid()] })
	const run = planBeam(w.me, w.context, new LeekProfile(), { depth: 1, mover: stayStill, everyCandidate: true })
	const cast = run.trace.candidates.find((step) => step.combo.items.length === 1)
	assert.ok(cast !== undefined, "covid cast from (5,5)")
	assert.equal(cast.cellDanger, 74, "before: 0 (my own contagion ignored)")
	// Les 6 ticks suivants : poison à venir sur moi (`poisonAt`, `BeamNext.nextPoison`) ; au-delà de 2 cases, rien.
	const read = contagionOf(run.catalog.book, [], () => [], [])
	const bearer = (x) => [{ enemy: { id: 2 }, life: 3000, cell: { x, y: 5 }, shackled: [{ item: 0, stat: "contagion", value: 74, turns: 7, stacks: false, radius: 2 }] }]
	assert.deepEqual(read(w.cells.get("5,5"), 0, bearer(7)), { first: 74, later: [74, 74, 74, 74, 74, 74] })
	assert.equal(read(w.cells.get("5,5"), 0, bearer(8)), null, "3 cells away")
	const plain = covidWorld({ chips: [covid([feature(13, 69, 10, 7, 8)])] })
	const guard = planBeam(plain.me, plain.context, new LeekProfile(), { depth: 1, mover: stayStill, everyCandidate: true })
	assert.equal(guard.trace.candidates.find((step) => step.combo.items.length === 1).cellDanger, 0, "guard: no propagation")
	assert.equal(contagionOf(guard.catalog.book, [], () => [], []), null, "no contagious item, no bearer: nothing read")
})

test("covid on an enemy at the real turn: a cell within 2 of it costs its tick, one at 3 does not; nothing if I already carry it", () => {
	const chip = covid()
	const carried = [{ type: 13, value: 100, caster: 3, turns: 5, critical: false, item: chip, target: 2, modifiers: 8 }]
	const pistol = { id: 37, name: "pistol", cost: 3, minRange: 1, maxRange: 8, launchType: 7, area: 1, needsLos: true, maxUses: 2, features: [feature(1, 20, 0)] }
	const near = covidWorld({ weapons: [pistol], at: [7, 5], effects: carried, mp: 1 })
	const run = planBeam(near.me, near.context, new LeekProfile(), { depth: 1, mover: stayStill, everyCandidate: true })
	const at = (x, y) => run.trace.candidates.find((step) => step.finalCell === near.cells.get(`${x},${y}`))
	assert.equal(at(6, 5).cellDanger, 100, "1 cell away: before 0")
	assert.equal(at(5, 5).cellDanger, 100, "2 cells away")
	assert.equal(at(4, 5).cellDanger, 0, "3 cells away")
	const immune = covidWorld({ weapons: [pistol], at: [7, 5], effects: carried, mp: 1, myEffects: [{ ...carried[0], target: 1 }] })
	const read = planBeam(immune.me, immune.context, new LeekProfile(), { depth: 1, mover: stayStill, everyCandidate: true })
	assert.equal(read.trace.candidates.find((step) => step.finalCell === immune.cells.get("6,5")).cellDanger, 0, "already carried: not replaced")
	const ending = covidWorld({ weapons: [pistol], at: [7, 5], effects: [{ ...carried[0], turns: 1 }], mp: 1 })
	const last = planBeam(ending.me, ending.context, new LeekProfile(), { depth: 1, mover: stayStill, everyCandidate: true })
	assert.equal(last.trace.candidates.find((step) => step.finalCell === ending.cells.get("6,5")).cellDanger, 0, "its last tick: gone before its end of turn")
})
