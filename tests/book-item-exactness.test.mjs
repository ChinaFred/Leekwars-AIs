import assert from "node:assert/strict"
import test from "node:test"

// Fiche 121 : exactitude du livre pour tout item du jeu (poison pur, critique, plancher, vol de vie, mes boucliers coup par coup,
// livres de plus de 13 items). Règles du moteur : `EffectDamage`, `EffectPoison`, `Effect.createEffect`, `Entity.startTurn`.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, min, max, turns = 0, modifiers = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 8, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
const weapon = (id, name, cost, features, extra = {}) =>
	({ id, name, cost, minRange: 1, maxRange: 8, needsLos: false, launchType: 7, maxUses: 3, area: 1, features, ...extra })

/**
 * Grille ouverte 25 x 11. `danger(cell)` : danger de la carte du jeu ; `parts(cell, enemies)` : détail par ennemi (`breakdown`) ;
 * ennemis : `[x, y, life, extra]`.
 */
function world({
	me: at = [6, 5], tp = 10, mp = 3, life = 300, maxLife = 300, strength = 0, agility = 0, wisdom = 0, resistance = 0, weapons = [], chips = [],
	enemies = [[10, 5, 1000]], danger = () => 0, parts = null, effects = []
} = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const me = { id: 1, name: "me", level: 25, life, maxLife, mp, tp, strength, magic: 0, agility, wisdom, science: 0, resistance,
		absoluteShield: 0, relativeShield: 0, weapon: weapons[0] ?? null, weapons, chips, effects, launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp, extra = {}], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: hp, mp: 0, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`), ...extra }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: danger(cell), breakdown: parts === null ? [] : parts(cell, foes) }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, foes, profile: new LeekProfile(), context: { reachable, threat }, cells }
}

// Fiche 139 : ces tests lisent chaque candidat du tour joué (`trace.candidates`) : construction complète demandée (`everyCandidate`).
const run = (w, depth = 1) => planBeam(w.me, w.context, w.profile, { deepen: depth > 1, depth, everyCandidate: true })
/** Part de chaque ennemi dans le danger de la case (`breakdown`, `EnemyThreat`) : `damage` chacun, `hits` si donnés. */
const shares = (damage, hits) => (cell, foes) => foes.map((foe) => ({ enemyId: foe.id, name: foe.name, damage, shotCell: cell, weapon: null,
	weaponShots: 0, chips: [], swapTp: 0, boostTp: 0, strengthGain: 0, tpGain: 0, ...(hits === undefined ? {} : { hits }) }))

// --- Constat 1 : poison pur ---------------------------------------------------------------------------------------------

const venom = () => chip(30, "venom", 4, 5, [feature(13, 30, 30, 3)], { maxUses: 1 })

test("pure poison: Venom 30 x 3 turns on an 80 HP enemy, danger 200: neither a kill nor a win, exposed 200", () => {
	// Moteur (`EffectPoison`, `Entity.startTurn`) : rien n'est retiré au lancer ; un tick au début de chaque tour de la cible. L'ennemi
	// (80 PV) joue encore ses deux tours suivants et ne meurt qu'au début du troisième. Avant : le total (90) était lu comme des dégâts du
	// tour : « kills true, won true, exposé 0 ».
	const w = world({ chips: [venom()], enemies: [[10, 5, 80]], danger: () => 200 })
	const steps = run(w).trace.candidates.filter((step) => step.combo.items.length > 0)
	assert.ok(steps.length > 0, "the venom is a candidate")
	for (const step of steps) {
		assert.equal(step.outcome.won, false)
		assert.equal(step.outcome.kills, false)
		assert.equal(step.outcome.exposed, 200)
		assert.equal(step.outcome.damage, 80, "the poison stays in the useful damage (capped by the HP)")
	}
})

test("pure poison: the ticks fall one per enemy turn in the simulated states; the enemy dies before playing its 3rd turn", () => {
	// Tour 1 : venin. Phase adverse 1 : tick 30 (80 -> 50), il joue. Tour 2 : 50 PV, ticks [30, 30] à venir. Phase adverse 2 : tick
	// (50 -> 20), il joue. Tour 3 : 20 PV, tick 30 au début de son tour : il meurt avant de jouer, sa part du danger sort de ma case.
	// Moi à 8 cases (portée du venin), pas à 4 (fiche 307) : le progrès se mesure en marche vers la zone de tir ; à 4 cases, toute case
	// atteignable y est (progrès nul partout au tour 2), les 5 nœuds du niveau 2 ont le même tour 1 et le niveau 3 n'est pas ouvert.
	const w = world({ me: [2, 5], chips: [venom()], enemies: [[10, 5, 80]], danger: () => 200, parts: shares(200), mp: 1 })
	const node = run(w, 3).result.best
	assert.equal(node.steps.length, 3)
	assert.ok(node.steps[0].combo.items.length > 0, "turn 1 casts the venom")
	assert.equal(node.steps[1].plan.state.enemies[0].life, 50)
	assert.deepEqual([...node.steps[1].plan.state.enemies[0].poisoned], [30, 30])
	assert.equal(node.steps[2].plan.state.enemies[0].life, 20)
	assert.equal(node.steps[1].outcome.exposed, 200, "turn 2: it still plays")
	assert.equal(node.steps[2].outcome.exposed, 0, "turn 3: it dies at the start of its turn, before playing")
	assert.equal(node.steps[1].outcome.damage, 0, "the ticks are not credited twice")
})

test("poison already on the enemy at the real turn: a tick that kills it at the start of its turn removes its danger; shots on it earn nothing", () => {
	// Ennemi à 20 PV qui porte un poison de 30 (1 tour) : il meurt au début de son tour, avant de jouer. Avant : lu comme un ennemi qui joue.
	const gun = weapon(1, "gun", 4, [feature(1, 15, 15)])
	const poisoned = { effects: [{ type: 13, value: 30, turns: 1, caster: 1, item: 30, target: 2, critical: false, modifiers: 0 }] }
	const w = world({ weapons: [gun], enemies: [[10, 5, 20, poisoned]], danger: () => 150, parts: shares(150), mp: 0 })
	const steps = run(w).trace.candidates
	assert.ok(steps.length > 0)
	for (const step of steps) {
		assert.equal(step.outcome.exposed, 0, "it never plays its next turn")
		assert.equal(step.outcome.damage, 0, "its HP are already promised to the poison")
	}
})

// --- Constat 2 : critique avant bouclier, plancher exact, vol de vie --------------------------------------------------

const { CombatBook, SHAPE } = await import("../dist/Classes/Plannification/CombatBook.js")
const { bookItemOf } = await import("../dist/Classes/Plannification/BookItem.js")
const { floorMean } = await import("../dist/Classes/Plannification/BookDamage.js")
const readAt = (item, stats, shield) => {
	const book = new CombatBook([bookItemOf(item, true)], 10)
	return book.read(stats, { distance: 2, los: true, shape: SHAPE.LINE, tp: 10, held: -1, mask: book.maskOf(() => true) }, shield)
}

// --- Fiche 125 : le poison de mes items mixtes (dégâts et poison) -----------------------------------------------------

// double_gun (`weapon/get-all`, porté par Kassbi) : 4 PT, 3 tirs, portée 2 à 7 ; dégâts 18 à 25, poison 9 à 12 pendant 2 tours, cumulable.
const doubleGun = () => weapon(3, "double_gun", 4, [feature(1, 18, 25), feature(13, 9, 12, 2, 1)], { minRange: 2, maxRange: 7 })

test("mixed poison (double_gun): a shot is worth its damage and both poison ticks, which magic scales and shields do not reduce", () => {
	// Moteur (`EffectDamage` puis `EffectPoison`) : 21,5 de dégâts + 2 ticks de 10,5 (un au début de chacun des 2 tours suivants de la cible).
	// Avant : 21,5, poison ignoré.
	const book = new CombatBook([bookItemOf(doubleGun(), false)], 4)
	const query = { distance: 3, los: true, shape: SHAPE.LINE, tp: 4, held: 0, mask: book.maskOf(() => true) }
	const plain = book.read({ strength: 0, magic: 0 }, query)
	assert.equal(plain.total, 21.5 + 2 * 10.5)
	assert.deepEqual([...plain.poison], [10.5, 10.5])
	assert.equal(plain.raw.magic, 21)
	assert.equal(book.read({ strength: 100, magic: 0 }, query).total, 43 + 21, "strength: the damage only")
	assert.equal(book.read({ strength: 0, magic: 100 }, query).total, 21.5 + 42, "magic: the poison only")
	assert.equal(book.read({ strength: 0, magic: 0 }, query, { relative: 0, absolute: 10 }).total, 11.5 + 21, "the poison passes the shield")
	// Boost de force : les deux parts n'ont plus le même facteur, la table de l'état boosté est relue (pas 42,5 x 2).
	const boosted = book.readBoosted({ strength: 0, magic: 0 }, [{ stat: "strength", value: 100, turns: 1 }], query)
	assert.equal(boosted.rebuilt, true)
	assert.equal(boosted.net, 43 + 21)
})

test("mixed poison (double_gun) in the beam: 3 shots credit their poison, the enemy keeps 2 ticks of 31.5 and loses the first before playing", () => {
	const w = world({ tp: 12, mp: 0, weapons: [doubleGun()], enemies: [[10, 5, 1000]] })
	const node = run(w).result.best
	const first = node.steps[0]
	assert.equal(first.combo.weaponShots, 3)
	assert.equal(first.outcome.damage, 3 * 42.5, "before: 64.5")
	// État après le tour 1 (`nextState`).
	const enemy = node.state.enemies[0]
	assert.equal(enemy.life, 1000 - 3 * 21.5 - 31.5, "direct damage, then the first tick at the start of its turn")
	assert.deepEqual([...enemy.poisoned], [31.5])
})

test("mixed poison that does not stack (modifiers 0): a second cast of the same item replaces it, counted once", () => {
	// Poison de capsaicin (`chip/get-all` : 10 à 14 pendant 2 tours, modificateurs 0) sur une puce sans recharge lancée deux fois.
	const sting = chip(70, "sting", 3, 0, [feature(1, 10, 10), feature(13, 10, 14, 2, 0)], { maxUses: 2 })
	const combo = readAt(sting, { strength: 0, magic: 0 })
	assert.equal(combo.items.length, 2)
	assert.equal(combo.total, 2 * 10 + 2 * 12, "before: damage only (20); stacking would give 68")
	assert.deepEqual([...combo.poison], [12, 12])
})

test("floor: a 10-50 roll against an absolute shield of 30 is worth 5 per hit, not 0 (the floor is taken on the roll)", () => {
	// Moteur (`EffectDamage`) : max(0, jet − 30) pour un jet uniforme sur [10, 50] : (50 − 30)² / (2 × 40) = 5. Avant : max(0, 30 − 30) = 0,
	// item jamais proposé.
	assert.equal(floorMean(10, 50, 30), 5)
	assert.equal(floorMean(10, 50, 5), 25, "under the minimum: mean − shield")
	assert.equal(floorMean(10, 50, 60), 0, "above the maximum: 0")
	const combo = readAt(chip(40, "spark", 3, 0, [feature(1, 10, 50)], { maxUses: 1 }), { strength: 0, magic: 0 }, { relative: 0, absolute: 30 })
	assert.equal(combo.items.length, 1)
	assert.equal(combo.total, 5)
})

test("critical before the shield: a 40 hit on an absolute shield of 30 at 300 agility is worth 13.6, not 10.9", () => {
	// Moteur : d × 1,3 PUIS d −= absolu. 0,7 × (40 − 30) + 0,3 × (52 − 30) = 13,6. Avant : (40 − 30) × 1,09 = 10,9.
	const combo = readAt(chip(41, "rock", 5, 0, [feature(1, 40, 40)], { maxUses: 1 }), { strength: 0, magic: 0, critical: 0.3 }, { relative: 0, absolute: 30 })
	assert.ok(Math.abs(combo.total - 13.6) < 1e-9, `${combo.total}`)
	const w = world({ agility: 300, weapons: [weapon(1, "rifle", 6, [feature(1, 40, 40)], { maxUses: 1 })], enemies: [[10, 5, 1000, { absoluteShield: 30 }]] })
	const shots = run(w).trace.candidates.filter((step) => step.combo.items.length === 1)
	assert.ok(shots.length > 0)
	for (const step of shots) assert.ok(Math.abs(step.outcome.damage - 13.6) < 1e-9, `${step.outcome.damage}`)
})

test("life steal: wisdom 70, 50 HP missing, a 100 shot credits a heal of 7, at the played turn and at the simulated one", () => {
	// Moteur (`EffectDamage`) : le lanceur regagne round(dégâts × sagesse / 1000), plafonné à ses PV manquants. Avant : aucun soin.
	const rifle = () => weapon(1, "rifle", 6, [feature(1, 100, 100)], { maxUses: 1 })
	const w = world({ wisdom: 70, life: 250, mp: 1, weapons: [rifle()], enemies: [[10, 5, 5000]] })
	const result = run(w, 2)
	const shots = result.trace.candidates.filter((step) => step.combo.items.length === 1)
	assert.ok(shots.length > 0)
	for (const step of shots) assert.ok(Math.abs(step.outcome.heal - 7) < 1e-9, `${step.outcome.heal}`)
	const node = result.result.best
	assert.equal(node.steps.length, 2)
	assert.ok(Math.abs(node.steps[1].outcome.heal - 7) < 1e-9, `turn 2: ${node.steps[1].outcome.heal}`)
	const capped = world({ wisdom: 70, life: 297, weapons: [rifle()], enemies: [[10, 5, 5000]] })
	for (const step of run(capped).trace.candidates.filter((s) => s.combo.items.length === 1)) assert.equal(step.outcome.heal, 3, "capped at the missing HP")
})

// --- Constat 3 : mes boucliers retirés coup par coup ----------------------------------------------------------------

const hit = (amount, count, shielded = true) => ({ amount, count, shielded })

test("my shields hit by hit: a 132 danger made of 6 hits of 22 under an active absolute shield of 21 exposes 6, not 111", () => {
	// Moteur (`EffectDamage`) : le bouclier absolu est retiré de CHAQUE coup : 6 × max(0, 22 − 21) = 6. Avant : 132 − 21 = 111.
	const w = world({ effects: [{ type: 6, value: 21, turns: 2 }], enemies: [[22, 5, 5000]], danger: () => 132, parts: shares(132, [hit(22, 6)]) })
	const steps = run(w).trace.candidates
	assert.ok(steps.length > 0)
	for (const step of steps) {
		assert.equal(step.outcome.exposed, 6)
		assert.equal(step.outcome.shield, 126)
	}
})

test("my shields hit by hit: poison ticks pass the shield, the vulnerability the enemy posed before a hit is taken back", () => {
	// Tick de poison 10 (jamais réduit) ; 2 coups de 30 sous une vulnérabilité absolue de 5 posée avant eux : 2 × (30 − (21 − 5)) = 28.
	const w = world({ effects: [{ type: 6, value: 21, turns: 2 }], enemies: [[22, 5, 5000]], danger: () => 80,
		parts: shares(80, [hit(10, 1, false), { amount: 30, count: 2, shielded: true, absolute: 5 }]) })
	for (const step of run(w).trace.candidates) assert.equal(step.outcome.exposed, 38)
})

test("my shields hit by hit: spark and helmet ready against 6 x 22, turn 1 casts the helmet (it used to fire 3 sparks)", () => {
	// 3 étincelles : 36 dégâts, exposé 132 ; 2 étincelles + casque 21 : 24 dégâts, exposé 6. Avant : crédit 21 une fois, exposé 111,
	// le casque valait 10,5 de score contre 12 pour la 3e étincelle.
	const spark = chip(50, "spark", 3, 0, [feature(1, 12, 12)], { maxUses: -1 })
	const helmet = chip(51, "helmet", 3, 3, [feature(6, 21, 21, 3)], { maxUses: 1 })
	const w = world({ tp: 9, mp: 0, chips: [spark, helmet], enemies: [[10, 5, 5000]], danger: () => 132, parts: shares(132, [hit(22, 6)]) })
	const first = run(w).result.best.steps[0]
	assert.deepEqual(first.supports.map((support) => support.chip.name), ["helmet"])
	assert.equal(first.combo.items.length, 2)
	assert.equal(first.outcome.exposed, 6)
})

test("my shields hit by hit: lethality keeps the bound of one deduction (the enemy may switch to a plan of big hits)", () => {
	// Mitrailleuse 10 × 19 retenue par la carte (190), bouclier 35 : 0 coup par coup, mais le magnum (2 × 65) passerait 60. La létalité
	// lit la borne : 190 − 35 = 155 >= 59 PV, l'étape reste mortelle ; le score lit 0.
	const w = world({ life: 59, effects: [{ type: 6, value: 35, turns: 2 }], enemies: [[22, 5, 5000]], danger: () => 190, parts: shares(190, [hit(19, 10)]) })
	for (const step of run(w).trace.candidates) {
		assert.equal(step.outcome.exposed, 0)
		assert.equal(step.lethal, true, "the lethal bound does not go under 60")
	}
})

// --- Constat 4 : livres de plus de 13 items -------------------------------------------------------------------------

const { signatureOf } = await import("../dist/Classes/Plannification/BeamFacts.js")

test("signatures: two combos that differ only by item 0 get different group names in a 15-item book", () => {
	// Avant : somme de 16^indice en flottant, 16^14 + 1 === 16^14 et 2 × 16^13 + 1 === 2 × 16^13.
	assert.notEqual(signatureOf({ items: [14] }), signatureOf({ items: [0, 14] }))
	assert.notEqual(signatureOf({ items: [13, 13] }), signatureOf({ items: [13, 13, 0] }))
	assert.equal(signatureOf({ items: [1, 0, 1] }), signatureOf({ items: [0, 1, 1] }), "the order of the casts does not matter")
})

test("table rows: with 16 items, the row of 'item 1, weapon 15 in hand' is not the row of 'items 0 and 1, no weapon in hand'", () => {
	// Avant : clé ((utilisables × 16 + en main + 1) × 16) + option + 2 ; en main 15 avec les utilisables {1} = en main -1 avec {0, 1}.
	const items = Array.from({ length: 16 }, (_, i) => ({ isWeapon: true, hits: [i === 0 ? 90 : 10], cost: 3, minRange: 0, maxRange: 6, needsLos: false, uses: 1, stat: "strength" }))
	const book = new CombatBook(items, 6)
	const query = { distance: 2, los: true, shape: SHAPE.LINE, tp: 6 }
	assert.deepEqual([...book.read({ strength: 0, magic: 0 }, { ...query, mask: 0b11, held: -1 }).items], [0])
	assert.deepEqual([...book.read({ strength: 0, magic: 0 }, { ...query, mask: 0b10, held: 15 }).items], [1])
})

test("book items bound: beyond 31 items (32-bit masks), the book is not read and the fallback plays", () => {
	const chips = Array.from({ length: 32 }, (_, i) => chip(100 + i, `chip${i}`, 3, 1, [feature(1, 10, 10)], { maxUses: 1 }))
	assert.equal(run(world({ chips, enemies: [[10, 5, 1000]] })), null)
})

// --- Bouclier relancé pendant son effet (moteur `Effect.createEffect`, `Attack.applyOnCell`) ------------------------

test("shield recast while active: it replaces the effect of the same chip, adds up if stackable, is not posed if not replaceable", () => {
	// Rempart (recharge 1 < durée 3) déjà actif (30, 2 tours) et relancé : non cumulable, le moteur retire l'effet de la même puce
	// avant de poser le nouveau (30 pour 3 tours, crédit 30) ; avant, le livre additionnait (60). Cumulable : 60. Non remplaçable : rien posé.
	const credited = (modifiers) => {
		const rampart = chip(60, "rampart", 3, 1, [feature(6, 30, 30, 3, modifiers)], { maxUses: 1 })
		const effects = [{ type: 6, value: 30, turns: 2, caster: 1, item: rampart, target: 1, critical: false, modifiers }]
		const w = world({ chips: [rampart], effects, enemies: [[22, 5, 5000]], danger: () => 100, mp: 0 })
		const step = run(w).trace.candidates.find((s) => s.supports.some((support) => support.chip.name === "rampart"))
		return step === undefined ? null : { shield: step.outcome.shield, shields: step.shields.map((shield) => [shield.absolute, shield.turns]) }
	}
	assert.deepEqual(credited(0), { shield: 30, shields: [[30, 3]] }, "replaced")
	assert.deepEqual(credited(1), { shield: 60, shields: [[30, 2], [30, 3]] }, "stackable: added")
	assert.deepEqual(credited(8), { shield: 30, shields: [[30, 2]] }, "not replaceable: not posed")
})
