import assert from "node:assert/strict"
import test from "node:test"
import { makeTurnWorld } from "./helpers/turn-world.mjs"

globalThis.Color = { rgb: () => 0 }
const debugLogs = []
globalThis.Debug = { log: (message) => debugLogs.push(message), pause() {} }
globalThis.Effect = {
	DAMAGE: 1,
	HEAL: 2,
	ABSOLUTE_SHIELD: 3,
	RELATIVE_SHIELD: 4,
	POISON: 5,
	BUFF_STRENGTH: 6
}

const { EnemyMemory } = await import("../dist/Classes/Context/EnemyMemory.js")
const { MAX_HIT_LOG, INFINITE_COOLDOWN } = await import("../dist/Classes/Context/EnemyProfile.js")

const pistol = { id: 37, name: "pistol", cost: 3, minRange: 1, maxRange: 7, features: [{ type: 1, minValue: 15, maxValue: 20 }] }
const laser = { id: 40, name: "laser", cost: 5, minRange: 2, maxRange: 9, features: [{ type: 1, minValue: 40, maxValue: 50 }] }
const shield = { id: 20, name: "shield", cost: 3, cooldown: 4, currentCooldown: 0, features: [{ type: 3, minValue: 10, maxValue: 10 }] }
const dart = { id: 21, name: "dart", cost: 2, cooldown: 3, currentCooldown: 0, features: [{ type: 1, minValue: 10, maxValue: 20 }] }
const spark = { id: 22, name: "spark", cost: 1, cooldown: 0, currentCooldown: 0, features: [{ type: 1, minValue: 10, maxValue: 20 }] }
const regen = { id: 23, name: "regeneration", cost: 4, cooldown: -1, currentCooldown: 0, features: [{ type: 2, minValue: 5, maxValue: 5 }] }

function makeEnemy(overrides = {}) {
	return {
		id: 2,
		name: "enemy",
		level: 50,
		life: 100,
		maxLife: 100,
		tp: 10,
		mp: 3,
		strength: 0,
		agility: 20,
		wisdom: 30,
		resistance: 40,
		science: 50,
		magic: 60,
		weapon: null,
		weapons: [pistol],
		chips: [shield, dart],
		effects: [],
		launchedEffects: [],
		...overrides
	}
}

function makeMe(life = 100, effects = []) {
	return { id: 1, name: "me", life, maxLife: 100, effects }
}

function effectOf(item, caster, target, turns = 2, type = 3) {
	return { type, value: 10, caster, turns, critical: false, item, target, modifiers: 0 }
}

test("identify stores the enemy snapshot once", () => {
	const memory = new EnemyMemory()
	const enemy = makeEnemy({ weapon: pistol })
	const profile = memory.identify(enemy, 1)

	assert.equal(profile.id, 2)
	assert.equal(profile.name, "enemy")
	assert.equal(profile.level, 50)
	assert.equal(profile.maxLife, 100)
	assert.deepEqual(profile.stats, { strength: 0, agility: 20, wisdom: 30, resistance: 40, science: 50, magic: 60 })
	assert.equal(profile.identifiedTurn, 1)
	assert.deepEqual(profile.knownWeapons, [pistol])
	assert.deepEqual(profile.knownChips, [shield, dart])
	assert.equal(profile.equippedWeapon, pistol)
	assert.equal(memory.identify(makeEnemy(), 5), profile)
	assert.equal(profile.identifiedTurn, 1)
	assert.equal(memory.has(2), true)
	assert.equal(memory.getProfile(99), null)
	assert.equal(memory.update(makeEnemy({ id: 99 }), makeMe(), 1), null)
})

test("read API returns neutral values for unknown enemies and aggregates known weapons", () => {
	const memory = new EnemyMemory()
	assert.deepEqual(memory.knownWeapons(7), [])
	assert.deepEqual(memory.observedWeapons(7), [])
	assert.deepEqual(memory.observedChips(7), [])
	assert.equal(memory.maxKnownWeaponRange(7), 0)
	assert.equal(memory.isChipReady(7, shield), true)
	assert.equal(memory.getCooldown(7, shield), 0)

	memory.identify(makeEnemy({ weapons: [pistol, laser] }), 1)
	assert.equal(memory.maxKnownWeaponRange(2), 9)
})

test("an equipped weapon is recorded as observed and added to the known list", () => {
	const memory = new EnemyMemory()
	const enemy = makeEnemy({ weapon: null, weapons: [pistol] })
	memory.identify(enemy, 1)

	let result = memory.update(enemy, makeMe(), 1)
	assert.deepEqual(result.newItems, [])
	assert.deepEqual(memory.observedWeapons(2), [])

	result = memory.update(makeEnemy({ weapon: laser, weapons: [pistol] }), makeMe(), 2)
	assert.deepEqual(result.newItems, ["laser"])
	assert.deepEqual(memory.observedWeapons(2), [laser])
	assert.deepEqual(memory.knownWeapons(2), [pistol, laser])
	assert.equal(memory.maxKnownWeaponRange(2), 9)

	result = memory.update(makeEnemy({ weapon: laser, weapons: [pistol] }), makeMe(), 3)
	assert.deepEqual(result.newItems, [])
	assert.equal(memory.getProfile(2).observedWeapons.get(40).count, 1)
	assert.equal(memory.getProfile(2).observedWeapons.get(40).lastTurn, 3)
})

test("a chip used through an effect is detected via caster and item, with objects or ids", () => {
	const memory = new EnemyMemory()
	const enemy = makeEnemy()
	memory.identify(enemy, 1)

	// launchedEffects, forme objet
	const withObjects = makeEnemy({ launchedEffects: [effectOf(shield, enemy, enemy)] })
	let result = memory.update(withObjects, makeMe(), 2)
	assert.deepEqual(result.newItems, ["shield"])
	assert.deepEqual(memory.observedChips(2), [shield])
	assert.equal(memory.getProfile(2).observedChips.get(20).firstTurn, 2)

	// me.effects dont le lanceur est l'ennemi, forme ids ; un effet d'un autre lanceur est ignoré
	const myEffects = [effectOf(21, 2, 1), effectOf(22, 99, 1)]
	result = memory.update(makeEnemy(), makeMe(100, myEffects), 3)
	assert.deepEqual(result.newItems, ["dart"])
	assert.deepEqual(memory.observedChips(2), [shield, dart])
})

test("an effect on me cast by another entity is ignored even when the item is one of the enemy's chips", () => {
	const memory = new EnemyMemory()
	memory.identify(makeEnemy(), 1)

	memory.update(makeEnemy(), makeMe(100, [effectOf(dart, 99, 1), effectOf(21, 99, 1)]), 2)
	assert.deepEqual(memory.observedChips(2), [])
	assert.equal(memory.getCooldown(2, dart), 0)
})

test("a multi-effect chip whose effects have different durations is counted once", () => {
	const memory = new EnemyMemory()
	const buff = { id: 24, name: "buff", cost: 3, cooldown: 6, currentCooldown: 0, features: [] }
	const enemy = (effects) => makeEnemy({ chips: [buff], launchedEffects: effects })
	memory.identify(enemy([]), 1)

	memory.update(enemy([effectOf(buff, 2, 2, 3), effectOf(buff, 2, 2, 1)]), makeMe(), 2)
	// Tour suivant : l'effet d'1 tour a expiré, l'autre est toujours actif (2 tours restants)
	memory.update(enemy([effectOf(buff, 2, 2, 2)]), makeMe(), 3)

	assert.equal(memory.getProfile(2).observedChips.get(24).count, 1)
	assert.equal(memory.getCooldown(2, buff), 5)
})

test("a multi-effect chip with different durations is counted again only when relaunched", () => {
	const memory = new EnemyMemory()
	const buff = { id: 24, name: "buff", cost: 3, cooldown: 6, currentCooldown: 0, features: [] }
	const enemy = (effects) => makeEnemy({ chips: [buff], launchedEffects: effects })
	memory.identify(enemy([]), 1)
	const count = () => memory.getProfile(2).observedChips.get(24).count

	memory.update(enemy([effectOf(buff, 2, 2, 1), effectOf(buff, 2, 2, 3)]), makeMe(), 2)
	memory.update(enemy([effectOf(buff, 2, 2, 2)]), makeMe(), 3)
	memory.update(enemy([effectOf(buff, 2, 2, 1)]), makeMe(), 4)
	assert.equal(count(), 1)
	memory.update(enemy([effectOf(buff, 2, 2, 3), effectOf(buff, 2, 2, 1)]), makeMe(), 8)
	assert.equal(count(), 2)
})

test("enemy heal follows a heal chip learned during the fight (memo keyed on the known chips), in recharge after its cast", async () => {
	const { packetAt } = await import("../dist/Classes/Context/EnemyMemory.js")
	const memory = new EnemyMemory()
	const cure = { id: 25, name: "cure", cost: 4, cooldown: 2, currentCooldown: 0, features: [{ type: 2, minValue: 30, maxValue: 50 }] }
	memory.identify(makeEnemy(), 1)
	assert.equal(memory.healOf(makeEnemy()), null, "shield et dart ne soignent pas")
	assert.equal(memory.healOf(makeEnemy()), null)
	memory.update(makeEnemy({ launchedEffects: [effectOf(cure, 2, 2, 1, 2)] }), makeMe(), 2)
	assert.deepEqual(memory.observedChips(2), [cure])
	// Critique espéré à son agilité 20 (fiche 142) : x (1 + 0,3 x 0,02). Fiche 149 : un paquet entier, pas la moitié par phase ; lancée à ce
	// tour (recharge 2 suivie par la mémoire, sans `currentCooldownOf`), elle n'est prête qu'à sa 2e phase.
	const heal = memory.healOf(makeEnemy())
	assert.ok(Math.abs(heal.chips[0].heal - 40 * 1.3 * 1.006) < 1e-9, "cure : 40 x (1 + 30/100) x 1,006")
	assert.deepEqual(heal.ready, [1])
	assert.deepEqual([0, 1].map((k) => packetAt(heal, heal.ready, k, true).heal), [0, heal.chips[0].heal])
})

// Fiche 211 : les lancers de soin d'une phase sont choisis sous ses PT, par soin par PT décroissant. Fiche 149 : à chaque phase, ses puces prêtes
// (`packetAt`), et les PT qu'elles prennent (`less`).
const healChip = (id, cost, cooldown, value, extra = {}) =>
	({ id, name: `heal${id}`, cost, cooldown, currentCooldown: 0, maxUses: -1, features: [{ type: 2, minValue: value, maxValue: value }], ...extra })

test("enemy heal is bounded by the enemy TP: casts chosen by heal per TP, the TP they cost from the same choice", async () => {
	const { healChipsOf, packetAt } = await import("../dist/Classes/Context/EnemyMemory.js")
	const packet = (chips, tp = Number.POSITIVE_INFINITY) => {
		const list = healChipsOf(chips, 0)
		const { heal, less } = packetAt({ chips: list, tp, ready: list.map(() => 0), fraction: 1 }, list.map(() => 0), 0, true)
		return { heal, less }
	}
	const two = [healChip(30, 6, 1, 30), healChip(31, 6, 1, 60)]
	// 10 PT, deux puces de 6 PT prêtes : une seule, la meilleure par PT (60 / 6) ; 12 PT : les deux (garde).
	assert.deepEqual(packet(two, 10), { heal: 60, less: 6 })
	assert.deepEqual(packet(two, 12), { heal: 90, less: 12 })
	// Sans recharge (cooldown 0, sucre) : relancée dans la phase tant qu'il a des PT (moteur `State.useChip`), au plus `maxUses` fois.
	assert.deepEqual(packet([healChip(32, 3, 0, 20)], 10), { heal: 60, less: 9 })
	assert.deepEqual(packet([healChip(32, 3, 0, 20, { maxUses: 2 })], 10), { heal: 40, less: 6 })
	// PT inconnus : chaque puce une fois, sans borne.
	assert.deepEqual(packet(two), { heal: 90, less: 12 })
})

test("expected heal reads the TP of the enemy's next turn from the last threat map; the memo follows them", async () => {
	const { packetAt } = await import("../dist/Classes/Context/EnemyMemory.js")
	const field = globalThis.Field
	globalThis.Field = { cellFromXY: () => null }
	try {
		const two = [healChip(30, 6, 1, 30), healChip(31, 6, 1, 60)]
		const me = { ...makeMe(100), mp: 0, cell: { id: 0, x: 0, y: 0 } }
		// Sans arme : il n'entre pas dans la carte, ses PT sont lus quand même. Sagesse et agilité 0 : soins bruts, sans critique (fiche 142).
		const enemy = (tp) => makeEnemy({ tp, wisdom: 0, agility: 0, chips: two, weapons: [], cell: { id: 9, x: 9, y: 0 } })
		const memory = new EnemyMemory()
		memory.identify(enemy(10), 1)
		const first = () => { const heal = memory.healOf(enemy(10)); return packetAt(heal, heal.ready, 0, true).heal }
		assert.equal(first(), 90, "PT pas encore lus : sans borne")
		const observe = (tp, turn) => {
			memory.updateReachable(me, [], [enemy(tp)], turn)
			memory.updateThreatMap(me, [enemy(tp)], turn)
		}
		observe(10, 1)
		assert.equal(first(), 60)
		observe(12, 2)
		assert.equal(first(), 90, "12 PT : les deux")
	} finally {
		if (field === undefined) delete globalThis.Field
		else globalThis.Field = field
	}
})

test("a numeric item id that matches both a weapon and a chip is not attributed", () => {
	const memory = new EnemyMemory()
	const clashingChip = { ...shield, id: 37 }
	const enemy = makeEnemy({ weapons: [pistol], chips: [clashingChip] })
	memory.identify(enemy, 1)

	memory.update(makeEnemy({ weapons: [pistol], chips: [clashingChip] }), makeMe(100, [effectOf(37, 2, 1)]), 2)
	assert.deepEqual(memory.observedChips(2), [])
	assert.deepEqual(memory.observedWeapons(2), [])
})

test("an already seen active effect is not counted again, a relaunch is", () => {
	const memory = new EnemyMemory()
	memory.identify(makeEnemy(), 1)
	const seen = (turn, turns) => makeEnemy({ launchedEffects: [effectOf(shield, 2, 2, turns)] })
	const count = () => memory.getProfile(2).observedChips.get(20).count

	memory.update(seen(2, 3), makeMe(), 2)
	assert.equal(count(), 1)
	memory.update(seen(3, 2), makeMe(), 3)
	memory.update(seen(4, 1), makeMe(), 4)
	assert.equal(count(), 1)
	memory.update(seen(5, 3), makeMe(), 5)
	assert.equal(count(), 2)
})

test("cooldown is set on detection, decremented per elapsed turn and becomes ready", () => {
	const memory = new EnemyMemory()
	memory.identify(makeEnemy(), 1)
	assert.equal(memory.isChipReady(2, shield), true)

	memory.update(makeEnemy({ launchedEffects: [effectOf(shield, 2, 2, 1)] }), makeMe(), 2)
	assert.equal(memory.getCooldown(2, shield), 4)
	assert.equal(memory.isChipReady(2, shield), false)

	// Même tour : pas de décrément
	memory.update(makeEnemy(), makeMe(), 2)
	assert.equal(memory.getCooldown(2, shield), 4)

	memory.update(makeEnemy(), makeMe(), 3)
	assert.equal(memory.getCooldown(2, shield), 3)
	memory.update(makeEnemy(), makeMe(), 4)
	memory.update(makeEnemy(), makeMe(), 5)
	assert.equal(memory.getCooldown(2, shield), 1)
	assert.equal(memory.isChipReady(2, shield), false)
	memory.update(makeEnemy(), makeMe(), 6)
	assert.equal(memory.getCooldown(2, shield), 0)
	assert.equal(memory.isChipReady(2, shield), true)
})

test("cooldown handles multi-turn jumps, chips without cooldown and infinite cooldown", () => {
	const memory = new EnemyMemory()
	const enemy = makeEnemy({ chips: [shield, spark, regen] })
	memory.identify(enemy, 1)
	const usage = makeEnemy({
		chips: [shield, spark, regen],
		launchedEffects: [effectOf(shield, 2, 2, 1), effectOf(spark, 2, 1, 1), effectOf(regen, 2, 2, -1)]
	})
	memory.update(usage, makeMe(), 2)
	assert.equal(memory.getCooldown(2, shield), 4)
	assert.equal(memory.isChipReady(2, spark), true)
	assert.equal(memory.getCooldown(2, regen), INFINITE_COOLDOWN)

	// Saut de 2 tours (tours 3-4 sans appel) : 4 - 2 = 2
	memory.update(makeEnemy({ chips: [shield, spark, regen] }), makeMe(), 4)
	assert.equal(memory.getCooldown(2, shield), 2)
	// Saut de 10 tours : prête ; l'infinie diminue seulement de 1 par tour
	memory.update(makeEnemy({ chips: [shield, spark, regen] }), makeMe(), 14)
	assert.equal(memory.isChipReady(2, shield), true)
	assert.equal(memory.getCooldown(2, regen), INFINITE_COOLDOWN - 12)
	assert.equal(memory.isChipReady(2, regen), false)
})

test("a unique compatible candidate is inferred as the source of a life loss", () => {
	const memory = new EnemyMemory()
	const enemy = makeEnemy({ weapon: pistol, tp: 3, chips: [shield] })
	memory.identify(enemy, 1)
	memory.update(enemy, makeMe(100), 1)
	memory.endMyTurn(makeMe(100), 1)

	// pistol 15-20 (1 usage : TP 3 / coût 3), x1.3 critique => plage [15, 26] ; shield n'a pas de dégâts
	const result = memory.update(makeEnemy({ weapon: pistol, tp: 3, chips: [shield] }), makeMe(82), 2)
	assert.deepEqual(result.hit, { turn: 2, amount: 18, item: pistol, source: "inferred" })
	assert.deepEqual(memory.getProfile(2).hits, [result.hit])
	assert.equal(memory.hasHitMe(2), true)
	// Une inférence ne marque pas d'usage observé ni de cooldown
	assert.deepEqual(memory.observedWeapons(2).length, 1) // seulement l'arme équipée vue
	assert.deepEqual(memory.observedChips(2), [])
})

test("strength scales the damage range", () => {
	const memory = new EnemyMemory()
	const enemy = makeEnemy({ weapon: pistol, tp: 3, strength: 100, chips: [] })
	memory.identify(enemy, 1)
	memory.update(enemy, makeMe(100), 1)
	memory.endMyTurn(makeMe(100), 1)

	// force 100 : plage [30, 52] ; 18 est trop bas, 35 est compatible
	let result = memory.update(enemy, makeMe(82), 2)
	assert.equal(result.hit.source, "ambiguous")
	memory.endMyTurn(makeMe(82), 2)
	result = memory.update(enemy, makeMe(47), 3)
	assert.equal(result.hit.source, "inferred")
	assert.equal(result.hit.amount, 35)
})

test("the compatible damage range includes its rounding tolerance and critical hit bounds", () => {
	// pistol 15-20, force 0, 1 usage : plage [15, 26] (20 x 1.3), tolérance de 1 PV de chaque côté
	const sourceOf = (loss) => {
		const memory = new EnemyMemory()
		const make = () => makeEnemy({ weapon: pistol, tp: 3, chips: [] })
		memory.identify(make(), 1)
		memory.update(make(), makeMe(100), 1)
		memory.endMyTurn(makeMe(100), 1)
		return memory.update(make(), makeMe(100 - loss), 2).hit.source
	}
	assert.equal(sourceOf(13), "ambiguous")
	assert.equal(sourceOf(14), "inferred")
	assert.equal(sourceOf(26), "inferred")
	assert.equal(sourceOf(27), "inferred")
	assert.equal(sourceOf(28), "ambiguous")
})

test("the maximum compatible damage grows with the number of elapsed turns", () => {
	const lossAfter = (secondTurn) => {
		const memory = new EnemyMemory()
		const make = () => makeEnemy({ weapon: pistol, tp: 3, chips: [] })
		memory.identify(make(), 1)
		memory.update(make(), makeMe(100), 1)
		memory.endMyTurn(makeMe(100), 1)
		return memory.update(make(), makeMe(60), secondTurn).hit.source // perte 40 > 27
	}
	assert.equal(lossAfter(2), "ambiguous")
	assert.equal(lossAfter(3), "inferred") // 2 tours écoulés : max 52
})

test("the damage bound reads the TP of the turn just played: no maximum from an earlier turn, its own expiring boost still counts", () => {
	// pistolet 15-20 (3 PT) : 1 tir [15, 26], 2 tirs [15, 52] ; une perte de 40 n'est compatible qu'avec 6 PT.
	const sourceOf = (secondTp, effects = []) => {
		const memory = new EnemyMemory()
		memory.identify(makeEnemy({ weapon: pistol, tp: 6, chips: [] }), 1)
		memory.update(makeEnemy({ weapon: pistol, tp: 6, chips: [] }), makeMe(100), 1)
		memory.endMyTurn(makeMe(100), 1)
		return memory.update(makeEnemy({ weapon: pistol, tp: secondTp, chips: [], effects }), makeMe(60), 2).hit.source
	}
	assert.equal(sourceOf(6), "inferred")
	assert.equal(sourceOf(3), "ambiguous") // 3 PT au tour qu'il vient de jouer : un tir au plus
	// Boost de PT qu'il s'est lancé (turns = 1) : il tombe au début de son PROCHAIN tour, il était actif pendant celui-ci.
	assert.equal(sourceOf(6, [{ type: 32, value: 3, caster: 2, turns: 1 }]), "inferred")
})

test("suspect: the reach uses the MP of the turn just played, not a maximum from an earlier turn; its own expiring boost still counts", () => {
	const pebble = { id: 19, name: "pebble", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 5, features: [{ type: 1, minValue: 2, maxValue: 34 }] }
	const field = globalThis.Field
	globalThis.Field = { cellFromXY: () => null } // zones réduites à la case de départ : seuls les PM comptent
	try {
		// Ennemi armé à 9 cases (portée 5) d'un autre ennemi inoffensif : suspect si PM + 5 ≥ 9.
		const suspectedWith = (mp, effects = []) => {
			const memory = new EnemyMemory()
			const me = (life) => ({ ...makeMe(life), mp: 0, cell: { id: 0, x: 0, y: 0 } })
			const other = makeEnemy({ chips: [], weapons: [], cell: { id: 20, x: 20, y: 0 } })
			const armed = (extra) => makeEnemy({ id: 3, chips: [pebble], weapons: [], cell: { id: 9, x: 9, y: 0 }, ...extra })
			for (const enemy of [other, armed({ mp: 6 })]) { memory.identify(enemy, 1); memory.update(enemy, me(100), 1, 2) }
			memory.updateReachable(me(100), [], [other, armed({ mp: 6 })], 1)
			memory.endMyTurn(me(100), 1, [other, armed({ mp: 6 })])
			return memory.update(armed({ mp, effects }), me(80), 2, 2).suspected
		}
		assert.equal(suspectedWith(4), true)
		assert.equal(suspectedWith(3), false) // 6 PM au tour 1 (boost), 3 au tour qu'il vient de jouer : hors d'atteinte
		assert.equal(suspectedWith(4, [{ type: 31, value: 1, caster: 3, turns: 1 }]), true) // boost actif pendant ce tour-là
	} finally {
		if (field === undefined) delete globalThis.Field
		else globalThis.Field = field
	}
})

test("several compatible candidates or none leave the hit ambiguous", () => {
	const memory = new EnemyMemory()
	const make = () => makeEnemy({ weapon: pistol, tp: 3, chips: [spark] })
	memory.identify(make(), 1)
	memory.update(make(), makeMe(100), 1)
	memory.endMyTurn(makeMe(100), 1)

	// pistol [15, 26] et spark [10, 26] acceptent 18
	let result = memory.update(make(), makeMe(82), 2)
	assert.deepEqual(result.hit, { turn: 2, amount: 18, item: null, source: "ambiguous" })

	// 200 PV perdus : aucun candidat compatible
	memory.endMyTurn(makeMe(300), 2)
	result = memory.update(make(), makeMe(100), 3)
	assert.deepEqual(result.hit, { turn: 3, amount: 200, item: null, source: "ambiguous" })
})

test("a chip with a tracked cooldown is not a candidate", () => {
	const memory = new EnemyMemory()
	const make = (extra = {}) => makeEnemy({ weapon: pistol, tp: 3, chips: [dart], ...extra })
	memory.identify(make(), 1)
	memory.update(make(), makeMe(100), 1)
	memory.endMyTurn(makeMe(100), 1)

	// dart (10-20) et pistol (15-20) sont tous deux compatibles avec 17
	let result = memory.update(make(), makeMe(83), 2)
	assert.equal(result.hit.source, "ambiguous")

	// dart détecté via un effet au tour 3 (cooldown 3) : exclu des candidats au tour 4 (cooldown 2)
	memory.update(make({ launchedEffects: [effectOf(dart, 2, 99, 1, 6)] }), makeMe(83), 3)
	assert.equal(memory.getCooldown(2, dart), 3)
	memory.endMyTurn(makeMe(83), 3)
	result = memory.update(make(), makeMe(66), 4)
	assert.deepEqual(result.hit, { turn: 4, amount: 17, item: pistol, source: "inferred" })
})

test("a damage-over-time effect from the enemy is journaled as an effect hit and subtracted", () => {
	const memory = new EnemyMemory()
	const make = () => makeEnemy({ weapon: pistol, tp: 3, chips: [dart] })
	memory.identify(make(), 1)
	memory.update(make(), makeMe(100), 1)
	memory.endMyTurn(makeMe(100), 1)

	const poison = { ...effectOf(dart, 2, 1, 3, 5), value: 7 }
	const result = memory.update(make(), makeMe(93, [poison]), 2)
	assert.deepEqual(result.hit, { turn: 2, amount: 7, item: dart, source: "effect" })
	assert.equal(memory.getProfile(2).hits.length, 1)
	assert.equal(memory.hasHitMe(2), true, "effet dont il est le lanceur : attribué")
})

test("with several living enemies a life loss is never attributed to one item", () => {
	const memory = new EnemyMemory()
	const make = () => makeEnemy({ weapon: pistol, tp: 3, chips: [] })
	memory.identify(make(), 1)
	memory.update(make(), makeMe(100), 1, 2)
	memory.endMyTurn(makeMe(100), 1)
	const result = memory.update(make(), makeMe(82), 2, 2)
	assert.deepEqual(result.hit, { turn: 2, amount: 18, item: null, source: "ambiguous" })
	assert.equal(memory.hasHitMe(2), false, "coup instantané avec plusieurs ennemis vivants : à personne (invocation comprise)")
	// Un poison dont il est le lanceur lui reste attribué, même avec plusieurs ennemis vivants.
	memory.endMyTurn(makeMe(82), 2)
	memory.update(makeEnemy({ weapon: pistol, tp: 3, chips: [dart] }), makeMe(75, [{ ...effectOf(dart, 2, 1, 3, 5), value: 7 }]), 3, 2)
	assert.equal(memory.hasHitMe(2), true)
})

test("summon hits (fight 55082494): an armed bulb in reach when I lose life without attribution may have hit me, and is a target again", async () => {
	const { targetEnemies } = await import("../dist/Classes/Context/Targets.js")
	globalThis.Bulb = class Bulb {}
	try {
		// puny_bulb : 3 PM, pebble 2-34 portée 0-5, bandage (soin) ; poireau ennemi loin de moi.
		const pebble = { id: 19, name: "pebble", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 5, features: [{ type: 1, minValue: 2, maxValue: 34 }] }
		const bandage = { id: 3, name: "bandage", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 6, features: [{ type: 2, minValue: 23, maxValue: 28 }] }
		const bulb = (id, x, chips) => Object.setPrototypeOf(makeEnemy({ id, name: `bulb${id}`, life: 91, maxLife: 91, mp: 3, tp: 4, weapons: [], chips,
			cell: { x, y: 0 } }), Bulb.prototype)
		const me = (life, effects = []) => ({ ...makeMe(life, effects), cell: { x: 0, y: 0 } })
		const round = (lifeAfter, effects = []) => {
			const all = [makeEnemy({ chips: [], cell: { x: 20, y: 0 } }), bulb(3, 8, [pebble, bandage]), bulb(4, 9, [pebble, bandage]), bulb(5, 2, [bandage])]
			const memory = new EnemyMemory()
			for (const enemy of all) { memory.identify(enemy, 1); memory.update(enemy, me(100), 1, all.length) }
			memory.endMyTurn(me(100), 1, all)
			const suspected = all.filter((enemy) => memory.update(enemy, me(lifeAfter, effects), 2, all.length).suspected).map((enemy) => enemy.id)
			return { memory, all, suspected }
		}
		const { memory, all, suspected } = round(80)
		// À 8 cases (3 PM + 5) : suspect ; à 9 : hors d'atteinte ; sans item offensif : inoffensif ; le poireau (pistolet 7, à 20) non plus.
		// L'attribution elle-même ne change pas.
		assert.deepEqual(suspected, [3])
		assert.deepEqual([3, 4, 5].map((id) => memory.hasHitMe(id)), [false, false, false])
		assert.deepEqual([3, 4, 5].map((id) => memory.mayHaveHitMe(id)), [true, false, false])
		assert.deepEqual(targetEnemies(all, (id) => memory.mayHaveHitMe(id)).map((enemy) => enemy.id), [2, 3])
		// Perte entièrement expliquée par un poison (lanceur : le poireau) : aucun suspect.
		const poison = { ...effectOf(dart, 2, 1, 3, 5), value: 20 }
		assert.deepEqual(round(80, [poison]).suspected, [])
	} finally {
		delete globalThis.Bulb
	}
})

// Fiche 157 (combat 55352224, tour 24) : WaffleWrath, magnum en main à 2 cases, touche Kassbi pour 248 ; ses 5 bulbes à portée devenaient
// suspects, donc cibles (6 > 4 : le livre rendait la main au plan B). L'arme tenue d'un ennemi (l'item observé de son tour) compatible avec la
// perte (`isCompatible`) et à portée l'explique : les autres ne deviennent pas suspects. Sinon, règle d'avant.
test("an observed weapon in reach that explains the loss keeps the other enemies from becoming suspects (fight 55352224, turn 24)", async () => {
	const { targetEnemies } = await import("../dist/Classes/Context/Targets.js")
	globalThis.Bulb = class Bulb {}
	try {
		const magnum = { id: 45, name: "magnum", cost: 5, minRange: 1, maxRange: 8, features: [{ type: 1, minValue: 25, maxValue: 40 }] }
		const pebble = { id: 19, name: "pebble", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 5, features: [{ type: 1, minValue: 2, maxValue: 34 }] }
		const me = (life) => ({ ...makeMe(life), maxLife: 600, cell: { x: 0, y: 0 } })
		// Poireau : force 190, 12 PT (2 tirs de magnum : 72,5 à 301,6 PV) ; bulbe à 4 cases, pebble portée 5.
		const leek = (weapon, x) => makeEnemy({ id: 2, name: "WaffleWrath", life: 545, maxLife: 545, strength: 190, tp: 12, mp: 6, weapon, weapons: [magnum],
			chips: [], cell: { x, y: 0 } })
		const bulb = () => Object.setPrototypeOf(makeEnemy({ id: 3, name: "puny_bulb", life: 113, maxLife: 113, mp: 3, tp: 4, weapons: [], chips: [pebble],
			cell: { x: 4, y: 0 } }), Bulb.prototype)
		const round = (lifeAfter, weapon = magnum, x = 2) => {
			const all = [leek(weapon, x), bulb()]
			const memory = new EnemyMemory()
			for (const enemy of all) { memory.identify(enemy, 1); memory.update(enemy, me(521), 1, all.length) }
			memory.endMyTurn(me(521), 1, all)
			const explained = memory.explainLoss(me(lifeAfter), 2, all)
			const suspected = all.filter((enemy) => memory.update(enemy, me(lifeAfter), 2, all.length).suspected).map((enemy) => enemy.id)
			return { memory, all, explained, suspected }
		}
		// 248 PV perdus, magnum en main à 2 cases : expliqués ; le bulbe n'est pas suspect, il n'est pas une cible.
		const hit = round(521 - 248)
		assert.equal(hit.explained?.enemy.id, 2)
		assert.equal(hit.explained?.weapon, magnum)
		assert.equal(hit.explained?.loss, 248)
		assert.equal(hit.memory.mayHaveHitMe(3), false, "avant : le bulbe à portée devenait suspect")
		assert.deepEqual(targetEnemies(hit.all, (id) => hit.memory.mayHaveHitMe(id)).map((enemy) => enemy.id), [2])
		// Gardes, règle d'avant : perte hors de la plage du magnum (20 < 72,5) ; poireau sans arme en main ; magnum hors de portée (6 PM + 8 < 20).
		assert.equal(round(521 - 20).explained, null)
		assert.deepEqual(round(521 - 20).suspected, [2, 3])
		assert.deepEqual(round(521 - 248, null).suspected, [2, 3])
		assert.equal(round(521 - 248, magnum, 20).explained, null)
		assert.deepEqual(round(521 - 248, magnum, 20).suspected, [3])
	} finally {
		delete globalThis.Bulb
	}
})

// Fiche 116, perte attendue apprise par ennemi : à la fin de mon tour, chaque ennemi annonce mon exposition à sa part de la carte de danger
// du tour sur ma case finale, sous mes boucliers de fin de tour ; au début du suivant, les PV perdus, sans les ticks de mes poisons d'avant,
// sont répartis entre les ennemis annoncés vivants au prorata de leur exposition. Sa fraction part de l'a priori de l'archive (0,503 seul)
// et se corrige par ce qu'il a fait. Fiche 221 (réécrit) : rapport en PV, (PV pris + 1 000 × a priori) / (exposition annoncée + 1 000), sur
// toutes ses phases annoncées (avant : part des phases où il touche × part du danger pris quand il touche, poids 4 phases et 10 tirs).
test("expected loss learned per enemy: announced exposure under my shields, loss of the phase shared among announced enemies, fraction from its prior", async () => {
	const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
	const { LOSS_FIRE_SHARE, LOSS_HIT_SHARE, LOSS_PRIOR_WEIGHT } = await import("../dist/Classes/Context/EnemyProfile.js")
	const memory = new EnemyMemory()
	// A priori mesuré (J3 à J5.1) : il tire 0,706 de ses phases, prend alors 0,713 du danger annoncé ; ses tirs se partagent entre mes poireaux.
	assert.deepEqual([LOSS_FIRE_SHARE, LOSS_HIT_SHARE], [0.706, 0.713])
	assert.ok(Math.abs(memory.lossFraction(99, 1) - 0.503378) < 1e-12)
	// Fiche 221 (réécrit) : à deux poireaux, 0,503 × 2^-0,4 (partage mesuré, test plus bas) ; avant, 0,503 / 2.
	assert.ok(Math.abs(memory.lossFraction(99, 2) - 0.503378 * 2 ** -0.4) < 1e-12)
	const cell = { id: 7, x: 3, y: 4 }
	const enemyA = makeEnemy({ id: 2, name: "A", cell: { x: 6, y: 4 } })
	const enemyB = makeEnemy({ id: 3, name: "B", cell: { x: 9, y: 4 } })
	const enemyC = makeEnemy({ id: 4, name: "C", cell: { x: 12, y: 4 } })
	const enemyD = makeEnemy({ id: 5, name: "D", cell: { x: 14, y: 4 } })
	for (const enemy of [enemyA, enemyB, enemyC, enemyD]) memory.identify(enemy, 1)
	// Carte du tour 1 (faite à la main) : A, deux coups de 50 protégeables ; B, 50 sans coups connus ; D, 30 ; C, aucune part.
	const breakdown = [
		{ enemyId: 2, name: "A", damage: 100, hits: [{ amount: 50, count: 2, shielded: true }] },
		{ enemyId: 3, name: "B", damage: 50 },
		{ enemyId: 5, name: "D", damage: 30 }
	]
	memory.threatMap = new ThreatMap(1, 1, new Map([[cell.x * 4096 + cell.y, { cell, mpCost: 0, danger: 180, breakdown }]]),
		{ candidateCells: 1, truncated: false, inputsTruncated: false, enemyCount: 4, pairsEvaluated: 0, lineOfSightCalls: 0 })
	// Mon bouclier absolu de 10 à la fin du tour : A, 2 × (50 - 10) = 80 ; B, 50 - 10 = 40 ; D, 30 - 10 = 20. Un poison de A posé avant.
	const oldPoison = { type: 5, value: 20, caster: 2, item: 21, turns: 2, critical: false, target: 1, modifiers: 0 }
	memory.endMyTurn({ ...makeMe(500, [oldPoison]), cell, absoluteShield: 10, relativeShield: 0 }, 1, [enemyA, enemyB, enemyC, enemyD])
	assert.deepEqual([2, 3, 4, 5].map((id) => memory.getProfile(id).announced), [80, 40, 0, 20])
	// Tour 2 : 500 → 360 PV, dont 20 du poison d'avant (encore sur moi) : 120 perdus pendant la phase ; D est mort, C n'était pas annoncé.
	const observation = memory.observeLosses({ ...makeMe(360, [oldPoison]), cell }, 2, [enemyA, enemyB, enemyC, { ...enemyD, life: 0 }])
	assert.equal(observation.lost, 120)
	assert.equal(observation.oldPoison, 20)
	assert.deepEqual(observation.enemies.map((enemy) => [enemy.id, enemy.announced, enemy.share]), [[2, 80, 80], [3, 40, 40]])
	const a = memory.getProfile(2)
	assert.deepEqual([a.lossTaken, a.lossAnnounced], [80, 80])
	assert.deepEqual([3, 4, 5].map((id) => memory.getProfile(id).lossAnnounced), [40, 0, 0])
	// A : il a pris toute son exposition (80 / 80) ; le poids de l'a priori (1 000 PV annoncés) retient la correction.
	const prior = LOSS_FIRE_SHARE * LOSS_HIT_SHARE
	assert.ok(Math.abs(memory.lossFraction(2, 1) - (80 + LOSS_PRIOR_WEIGHT * prior) / (80 + LOSS_PRIOR_WEIGHT)) < 1e-12)
	assert.ok(memory.lossFraction(2, 1) > memory.lossFraction(99, 1), "a hit at its full exposure raises the fraction above the prior")
	// Annonces consommées : sans nouvelle fin de tour, le tour suivant ne compte rien.
	assert.deepEqual(memory.observeLosses({ ...makeMe(300), cell }, 3, [enemyA, enemyB]), null)
	// Tour 3 annoncé, aucun PV perdu au tour 4 : son exposition annoncée compte sans perte, la fraction de A baisse.
	memory.threatMap = new ThreatMap(1, 3, new Map([[cell.x * 4096 + cell.y, { cell, mpCost: 0, danger: 100, breakdown: [breakdown[0]] }]]),
		{ candidateCells: 1, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 })
	memory.endMyTurn({ ...makeMe(300), cell, absoluteShield: 10, relativeShield: 0 }, 3, [enemyA])
	const before = memory.lossFraction(2, 1)
	assert.equal(memory.observeLosses({ ...makeMe(300), cell }, 4, [enemyA]).lost, 0)
	assert.deepEqual([a.lossTaken, a.lossAnnounced], [80, 160])
	assert.ok(memory.lossFraction(2, 1) < before)
})

// Fiche 221, piste 1 : la perte apprise est celle d'avant les soins que mon module lit, comptés ailleurs par le score (soin de mes bulbes, soin
// sur la durée) : mes PV au tour de mon dernier bulbe (`afterBulbTurn`, il joue juste après moi) et les ticks de mes soins sur la durée posés
// avant la fin de mon tour (rendus si mes PV ne sont pas pleins : à PV pleins, le tick a pu être plafonné). `lost` reste net (journal, aides).
test("expected loss learned before the heals my module reads: my bulbs' heal after my turn, my heal over time ticks (fiche 221)", async () => {
	const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
	const memory = new EnemyMemory()
	const cell = { id: 7, x: 3, y: 4 }
	const enemy = makeEnemy({ id: 2, name: "A", cell: { x: 6, y: 4 } })
	memory.identify(enemy, 1)
	const announce = (turn, me) => {
		memory.threatMap = new ThreatMap(1, turn, new Map([[cell.x * 4096 + cell.y, { cell, mpCost: 0, danger: 100, breakdown: [{ enemyId: 2, name: "A", damage: 100 }] }]]),
			{ candidateCells: 1, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 })
		memory.endMyTurn({ ...me, cell, absoluteShield: 0, relativeShield: 0 }, turn, [enemy])
	}
	const regen = { type: 2, value: 30, caster: 1, turns: 2, critical: false, item: 23, target: 1, modifiers: 0 }
	// Tour 1 : je finis à 300 / 500 sous un soin sur la durée de 30 ; mon bulbe me rend 40 (340) ; A me retire 100 (240) ; tick de 30 au début
	// du tour 2 (270). Net : 30 ; avant les soins lus : 100, toute l'exposition de A.
	announce(1, { ...makeMe(300, [regen]), maxLife: 500 })
	memory.afterBulbTurn({ id: 1, life: 340 }, 1)
	const first = memory.observeLosses({ ...makeMe(270, [regen]), maxLife: 500, cell }, 2, [enemy])
	assert.deepEqual([first.lost, first.healed], [30, 70])
	assert.deepEqual(first.enemies.map((entry) => [entry.id, entry.announced, entry.share]), [[2, 100, 100]])
	assert.equal(memory.getProfile(2).lossTaken, 100)
	// Tour 2 : mes PV sont pleins au début du tour 3 (le tick a pu être plafonné : pas rendu) ; un bulbe noté à une autre manche ne compte pas.
	announce(2, { ...makeMe(450, [regen]), maxLife: 500 })
	memory.afterBulbTurn({ id: 1, life: 490 }, 1)
	const second = memory.observeLosses({ ...makeMe(500, [regen]), maxLife: 500, cell }, 3, [enemy])
	assert.deepEqual([second.lost, second.healed, second.enemies[0].share], [0, 0, 0])
})

// Fiche 221, piste 2 : un ennemi ne partage pas ses tirs à parts égales entre mes poireaux. Sa part de tirs sur moi suit n^-a, a = 0,4
// appris par pli de version (de J9 à la version 15 : erreur quadratique par ennemi 95,1 -> 93,9 PV ; 1/n : a = 1). Seul : inchangé.
test("team share of an enemy's fire: prior x leeks^-0.4, not 1 / leeks (fiche 221)", async () => {
	const { LOSS_TEAM_EXPONENT, lossFraction } = await import("../dist/Classes/Context/EnemyProfile.js")
	assert.equal(LOSS_TEAM_EXPONENT, 0.4)
	const prior = 0.706 * 0.713
	assert.ok(Math.abs(lossFraction(null, 1) - prior) < 1e-12)
	assert.ok(Math.abs(lossFraction(null, 2) - prior * 2 ** -0.4) < 1e-12, `${lossFraction(null, 2)}`)
	assert.ok(Math.abs(lossFraction(null, 3) - prior * 3 ** -0.4) < 1e-12, `${lossFraction(null, 3)}`)
	// Apprise (forme de la piste 3) : l'a priori partagé pèse 1 000 PV annoncés.
	const record = { lossTaken: 50, lossAnnounced: 200 }
	const expected = (50 + 1000 * prior * 2 ** -0.4) / 1200
	assert.ok(Math.abs(lossFraction(record, 2) - expected) < 1e-12, `${lossFraction(record, 2)}`)
})

// Fiche 221, piste 3 : un ennemi s'apprend par un rapport en PV, PV qu'il m'a pris sur toutes ses phases annoncées / exposition annoncée,
// l'a priori pesant 1 000 PV annoncés (appris par pli de version : 1 000 dans les 11 plis ; erreur quadratique par ennemi 93,8 -> 92,2 PV).
// Avant, phases et tirs comptés : une phase où il touche peu d'une grosse exposition pesait autant qu'une petite exposition prise en entier.
test("learned loss: a ratio in HP over all announced phases, the prior weighing 1000 announced HP (fiche 221)", async () => {
	const { LOSS_PRIOR_WEIGHT, lossFraction } = await import("../dist/Classes/Context/EnemyProfile.js")
	assert.equal(LOSS_PRIOR_WEIGHT, 1000)
	const prior = 0.706 * 0.713
	// Deux ennemis aux mêmes phases comptées (2 phases, 1 tir) : A prend 100 de 400 annoncés (et 0 de 20), B 20 de 20 (et 0 de 400).
	const a = lossFraction({ lossTaken: 100, lossAnnounced: 420 }, 1)
	const b = lossFraction({ lossTaken: 20, lossAnnounced: 420 }, 1)
	assert.ok(Math.abs(a - (100 + 1000 * prior) / 1420) < 1e-12, `${a}`)
	assert.ok(Math.abs(b - (20 + 1000 * prior) / 1420) < 1e-12, `${b}`)
	assert.ok(a > b, "A took more HP of the same exposure")
	assert.ok(Math.abs(lossFraction({ lossTaken: 0, lossAnnounced: 0 }, 1) - prior) < 1e-12, "nothing announced yet: the prior")
})

test("the hit journal is bounded and keeps the most recent entries", () => {
	const memory = new EnemyMemory()
	const make = () => makeEnemy({ weapon: pistol, tp: 3, chips: [] })
	memory.identify(make(), 1)
	let life = 10_000
	memory.update(make(), makeMe(life), 1)
	memory.endMyTurn(makeMe(life), 1)
	for (let turn = 2; turn <= MAX_HIT_LOG + 11; turn++) {
		life -= 18
		memory.update(make(), makeMe(life), turn)
		memory.endMyTurn(makeMe(life), turn)
	}
	const hits = memory.getProfile(2).hits
	assert.equal(hits.length, MAX_HIT_LOG)
	assert.equal(hits[hits.length - 1].turn, MAX_HIT_LOG + 11)
	assert.equal(hits[0].turn, MAX_HIT_LOG + 11 - MAX_HIT_LOG + 1)
})

/** Monde jouable par le plan conjoint (`helpers/turn-world.mjs`) : ennemi à 4 cases, armé d'un « enemy gun » de portée 0 à 3. */
function makeCombatWorld(enemyId) {
	return makeTurnWorld({
		turnNumber: 1, enemyId, enemyAt: [9, 5], enemyMp: 2, enemyTp: 5,
		enemyWeapon: { id: 90, name: "enemy gun", cost: 3, minRange: 0, maxRange: 3, features: [] }
	})
}

/** Tirs effectués : le plan a joué (deux tirs à 4 PT sur 10 PT), quel que soit le plan retenu pour le reste. */
const shots = (actions) => actions.filter((action) => action === "shoot").length

test("turn() identifies the enemy and the plan still fires", async () => {
	const { turn, leekProfile } = await import("./helpers/joint-turn.mjs")
	const { enemyMemory } = await import("../dist/Brain/TurnObservation.js")
	// Scénario écrit pour les seuils BALANCED (soin, bouclier) ; le rôle par défaut réel est vérifié dans strength-boost-turn.test.mjs.
	const { actions } = makeCombatWorld(2)

	turn()

	assert.equal(shots(actions), 2)
	const profile = enemyMemory.getProfile(2)
	assert.equal(profile.name, "enemy")
	assert.equal(profile.identifiedTurn, 1)
	assert.deepEqual(enemyMemory.observedWeapons(2).map((weapon) => weapon.name), ["enemy gun"])
	assert.equal(enemyMemory.maxKnownWeaponRange(2), 3)
})

test("turn() still plays when the enemy memory fails, and reports the error", async () => {
	const { turn, leekProfile } = await import("./helpers/joint-turn.mjs")
	const { enemyMemory } = await import("../dist/Brain/TurnObservation.js")
	// Scénario écrit pour les seuils BALANCED (soin, bouclier) ; le rôle par défaut réel est vérifié dans strength-boost-turn.test.mjs.
	const { actions, enemy } = makeCombatWorld(3)
	Object.defineProperty(enemy, "launchedEffects", { get() { throw new Error("boom") } })
	debugLogs.length = 0

	turn()

	assert.equal(shots(actions), 2)
	assert.equal(enemyMemory.has(3), true)
	assert.equal(debugLogs.some((entry) => entry.includes("observeEnemies") && entry.includes("boom")), true)
})
