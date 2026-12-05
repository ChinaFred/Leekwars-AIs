import assert from "node:assert/strict"
import test from "node:test"

// Fiche 166 : la carte de danger d'une zone élargie (zone à PM + gain du livre, `mpZoneFor` ; zone de saut, `leapZoneFor`) reprend les cases de la
// carte du tour ; à chaque case nouvelle, `buildThreatMap` contrôle le plafond de la carte (`OPS_BUDGET.THREAT_MAP`, 0,60 du maximum) et coupe la
// carte s'il est passé ; le livre jette une carte coupée (`BookPlanner.ts`, `BookLeap.ts`). Version 20 : Poireautecteur (1 M d'opérations) payait
// 83 000 à 258 000 opérations par tour (déduit du journal) pour 18 cartes coupées puis jetées, dont 10 après une carte du tour déjà coupée au
// plafond. Une zone qui a plus de cases que la carte du tour en a au moins une à évaluer : compteur déjà au plafond, la carte serait coupée à
// cette case. Elle n'est plus construite ; le livre décide pareil.
globalThis.Color = { rgb: () => 0 }
globalThis.Debug = { log() {}, pause() {} }
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
globalThis.Fight = { turn: 1 }
const { enemyMemory, leapZoneFor, mpZoneFor } = await import("../dist/Brain/TurnObservation.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { computeLeapCells, leapOf } = await import("../dist/Classes/Context/Movement.js")
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const MAX = 1000000
/** Compteur du jeu figé à `operations` (plafond de la carte : 600 000 ; recherche : 950 000). */
function counterAt(operations) {
	globalThis.System = { operations, maxOperations: MAX }
}

const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const gun = (id) => ({ id, name: `gun${id}`, cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
// Bottes : +2 PM sur 2 tours, 3 PT, délai 5. Saut (table du jeu, id 144) : 4 PT, portée 1 à 3, sans vue.
const boots = () => ({ id: 14, name: "leather_boots", cost: 3, cooldown: 5, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7,
	maxUses: -1, area: 1, features: [feature(7, 2, 2, 2)] })
const jump = () => ({ id: 144, name: "jump", cost: 4, cooldown: 3, currentCooldown: 0, minRange: 1, maxRange: 3, launchType: 7, needsLos: false, area: 1,
	maxUses: -1, features: [feature(10, 0, 0), { ...feature(41, 100, 100, 2), modifiers: 4 }] })

let turn = 0
/**
 * Grille ouverte 31 × 11, moi en (2,5) à 3 PM, un ennemi armé en (`enemyX`,5) ; `walls` : obstacles. Carte du tour faite au compteur `observedAt`
 * (absent : hors jeu, carte complète), sur un tour neuf (la mémoire du module garde les zones d'un même tour).
 */
function world({ chips = [boots()], enemyX = 12, walls = [], observedAt = null } = {}) {
	delete globalThis.System
	resetBookCache()
	turn++
	const cells = new Map()
	for (let x = 0; x < 31; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 31 + x, x, y, empty: true, obstacle: false, entity: null })
	for (const [x, y] of walls) cells.get(`${x},${y}`).obstacle = true
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const entity = (id, name, x, extra) => {
		const made = { id, name, level: 25, life: 300, maxLife: 300, mp: 3, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
			absoluteShield: 0, relativeShield: 0, weapon: null, weapons: [], chips: [], effects: [], launchedEffects: [], cell: cells.get(`${x},5`), ...extra,
			distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
		made.cell.entity = made
		return made
	}
	const mine = gun(1)
	const me = entity(1, "me", 2, { weapon: mine, weapons: [mine], chips })
	const theirs = gun(2)
	const enemy = entity(2, "enemy", enemyX, { weapon: theirs, weapons: [theirs] })
	globalThis.Fight = { turn, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	enemyMemory.identify(enemy, turn)
	enemyMemory.update(enemy, me, turn, 1)
	enemyMemory.updateReachable(me, [me], [enemy], turn)
	if (observedAt !== null) counterAt(observedAt)
	enemyMemory.updateThreatMap(me, [enemy], turn, [], [me])
	delete globalThis.System
	return { me, enemy }
}

/** Appels de `threatMapFor` (seule porte vers `buildThreatMap` d'une zone élargie) pendant `run`. */
function spied(run) {
	const original = enemyMemory.threatMapFor
	let calls = 0
	enemyMemory.threatMapFor = function (...args) { calls++; return original.apply(this, args) }
	try { return { result: run(), calls } } finally { enemyMemory.threatMapFor = original }
}

/** Ce que faisaient `mpZoneFor` et `leapZoneFor` avant la fiche : la carte toujours construite. */
const builtMpZone = (me) => (gain) => {
	const reachable = computeReachableCells(me, me.mp + gain, Fight.turn)
	const threat = enemyMemory.threatMapFor(me, reachable, Fight.turn)
	return threat === null ? null : { reachable, threat }
}
const builtLeapZone = (me) => (chip) => {
	const reachable = computeLeapCells(me, me.mp, Fight.turn, leapOf(chip))
	const threat = enemyMemory.threatMapFor(me, reachable, Fight.turn)
	return threat === null ? null : { reachable, threat }
}

/** Ce que le livre garde d'une zone élargie (`BookPlanner.ts`, `BookLeap.ts`) : rien si elle est absente ou coupée. */
const kept = (zone) => zone !== null && !zone.reachable.truncated && !zone.threat.truncated && !zone.threat.inputsTruncated

/** Décision du livre : meilleur enchaînement (cases, PT, boosts, sauts de chaque étape), score, profondeur. */
function decision(run) {
	const best = run.result.best
	return JSON.stringify({
		score: best.score, depth: run.result.depth,
		steps: best.steps.map((step) => ({ cell: step.plan.state.cell.id, tp: step.tpUsed, boosts: step.boosts.map((boost) => boost.chip.name), leap: step.plan.leap?.chip.name ?? null }))
	})
}

test("boosted zone over the danger map ceiling: no map built, the book decides the same as with the cut map it threw away", () => {
	const { me } = world()
	const known = enemyMemory.getThreatMap()
	assert.equal(known.truncated, false, "carte du tour complète (faite hors du jeu)")
	counterAt(700000)
	const skipped = spied(() => mpZoneFor(me)(2))
	assert.equal(skipped.result, null)
	assert.equal(skipped.calls, 0, "aucune carte construite pour la zone à PM + 2")
	const cut = builtMpZone(me)(2)
	assert.ok(cut.reachable.size > known.size, `${cut.reachable.size} cases > ${known.size}`)
	assert.equal(cut.threat.truncated, true, "construite, elle aurait été coupée à sa première case nouvelle")
	assert.equal(kept(cut), false, "et le livre l'aurait jetée")
	// Même livre : contexte avec la zone non construite, puis avec la carte coupée d'avant la fiche.
	const context = { reachable: enemyMemory.getReachable(me.id), threat: known }
	const now = planBeam(me, { ...context, mpZone: mpZoneFor(me) }, new LeekProfile())
	const before = planBeam(me, { ...context, mpZone: builtMpZone(me) }, new LeekProfile())
	assert.equal(decision(now), decision(before))
	// Témoin : sous le plafond, la carte est gardée et le livre lance les bottes (l'égalité ci-dessus n'est pas celle de deux livres aveugles).
	counterAt(0)
	const usable = planBeam(me, { ...context, mpZone: mpZoneFor(me) }, new LeekProfile())
	assert.deepEqual(usable.result.best.steps[0].boosts.map((boost) => boost.chip.name), ["leather_boots"])
	assert.notEqual(decision(usable), decision(now))
	delete globalThis.System
})

test("turn map already cut at the ceiling: neither the boosted zone nor the leap zone is built", () => {
	const { me } = world({ chips: [boots(), jump()], observedAt: 650000 })
	const known = enemyMemory.getThreatMap()
	assert.equal(known.truncated, true, "carte du tour coupée au plafond")
	counterAt(650000)
	const boosted = spied(() => mpZoneFor(me)(2))
	assert.equal(boosted.result, null)
	assert.equal(boosted.calls, 0)
	const leap = spied(() => leapZoneFor(me)(jump()))
	assert.equal(leap.result, null)
	assert.equal(leap.calls, 0)
	assert.equal(kept(builtMpZone(me)(2)), false, "construites, elles auraient été coupées")
	assert.equal(kept(builtLeapZone(me)(jump())), false)
	delete globalThis.System
})

test("leap zone over the ceiling after a complete turn map: not built", () => {
	const { me } = world({ chips: [jump()] })
	counterAt(600000)
	const leap = spied(() => leapZoneFor(me)(jump()))
	assert.equal(leap.result, null)
	assert.equal(leap.calls, 0)
	const cut = builtLeapZone(me)(jump())
	assert.equal(cut.threat.truncated, true)
	delete globalThis.System
})

test("counter-tests: a map the book would keep is still built", () => {
	// Sous le plafond : carte construite et complète.
	const { me } = world()
	counterAt(599999)
	const under = spied(() => mpZoneFor(me)(2))
	assert.equal(under.calls, 1)
	assert.equal(kept(under.result), true)
	const leaping = world({ chips: [jump()] })
	counterAt(599999)
	const leap = spied(() => leapZoneFor(leaping.me)(jump()))
	assert.equal(leap.calls, 1)
	assert.equal(kept(leap.result), true)
	// Au-delà du plafond, mais la zone élargie n'a pas plus de cases que la carte du tour (enclos de 3 cases) : toutes reprises, aucune case
	// contrôlée, carte complète gardée par le livre.
	const walled = world({ walls: [[1, 5], [2, 4], [2, 6], [3, 4], [3, 6], [4, 4], [4, 6], [5, 5]] })
	assert.equal(enemyMemory.getThreatMap().size, 3)
	counterAt(900000)
	const closed = spied(() => mpZoneFor(walled.me)(2))
	assert.equal(closed.calls, 1)
	assert.equal(kept(closed.result), true)
	delete globalThis.System
})
