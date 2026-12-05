import assert from "node:assert/strict"
import test from "node:test"

// Fiche 315 : prix des entités amies que mes coups de zone peuvent toucher (`friendsOf`, fiche 128), à résultat identique et à coût réduit.
// Avant : chaque bulbe refaisait le modèle (`bulbModelOfEntity`, une lecture de `chips`) de chacun des autres bulbes de son invocateur, n² modèles
// pour n bulbes (combat 55324901 : 348 000 opérations modélisées pour 8 bulbes, sur le million de Poireautecteur), et relisait mes faits du tour
// réel (`damageAt`) une fois par bulbe. Référence : la règle écrite telle quelle (fiche 133), chaque bulbe lu à chaque usage.
globalThis.Effect = {
	DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13
}
const { friendsOf } = await import("../dist/Classes/Plannification/BookEntities.js")
const { bulbModelOfEntity, simBulbOf } = await import("../dist/Classes/Plannification/BookSummon.js")
const { bulbWorthOf, livingBulbOf, summonValue, valueWeights } = await import("../dist/Classes/Plannification/BookSummonValue.js")
const { DEFAULT_PLAN_WEIGHTS, objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const OBJECTIVE = objectiveOf(DEFAULT_PLAN_WEIGHTS)
const CATALOG = { base: { strength: 120 }, buffs: [] }
const DANGER = 180
const RATE = 0.6
const ENEMY_LIFE = 2400
const feature = (type, min, max, turns = 0, modifiers = 0, targets = 31) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 8, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })

/** Recharge restante de la protéine de chaque bulbe (`currentCooldownOf`, lue hors de son tour), par identifiant. */
const proteinLeft = new Map()
/** Bulbe chétif officiel (casque, caillou, bandage, protéine ; `chip/get-all`), comme `book-own-shots`. */
const bulbKit = () => [
	chip(21, "helmet", 3, 3, [feature(6, 15, 15, 2, 0, 30)], { maxRange: 4 }), chip(19, "pebble", 2, 1, [feature(1, 2, 34)], { needsLos: true, maxRange: 5 }),
	chip(3, "bandage", 2, 1, [feature(2, 23, 28, 0, 0, 30)], { needsLos: true, maxRange: 6 }),
	chip(8, "protein", 3, 3, [feature(38, 80, 100, 2, 0, 30)], { maxRange: 4, currentCooldownOf: (entity) => { cooldownReads++; return proteinLeft.get(entity.id) ?? 0 } })
]

/** Lectures de `chips` d'un bulbe : une par modèle construit (`bulbModelOfEntity`) ; lectures de la recharge de sa protéine (30 opérations). */
let modelReads = 0
let cooldownReads = 0
let cellId = 0
function bulb(id, summoner, { life = 90, strength = 16, wisdom = 16, science = 16, left = 0 } = {}) {
	const kit = bulbKit()
	proteinLeft.set(id, left)
	return {
		id, name: "puny_bulb", summoned: true, summoner, life, maxLife: 90, tp: 4, maxTP: 4, mp: 3, maxMP: 3, strength, agility: 16, wisdom, science,
		magic: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, effects: [], cell: { id: cellId++, x: id, y: 0 },
		get chips() { modelReads++; return kit }
	}
}
const leek = (id, life = 400) => ({ id, name: `leek${id}`, life, maxLife: 500, absoluteShield: 0, relativeShield: 0, cell: { id: cellId++, x: id, y: 1 } })

const ME = { id: 1, name: "me", life: 300, maxLife: 420, cell: { id: 9999, x: 0, y: 0 } }

/** Prix de la règle (fiche 133), chaque bulbe lu à chaque usage : ce que `friendsOf` rendait avant la fiche 315. */
function reference(allies, rootBulbs, damageAt) {
	const friends = allies.filter((ally) => ally.id !== ME.id && ally.life > 0)
	const none = { damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }
	const allyPrice = Math.max(0, OBJECTIVE.score({ ...none, allyHeal: 1 }))
	const weights = valueWeights(OBJECTIVE)
	const force = CATALOG.base.strength
	const modelOf = (entity) => rootBulbs.find((own) => own.id === entity.id)?.model ?? bulbModelOfEntity(entity)
	const livingOf = (entity) => {
		const own = rootBulbs.find((root) => root.id === entity.id)
		if (own !== undefined) return livingBulbOf(bulbWorthOf(own.model), own.cooldowns)
		const worth = bulbWorthOf(bulbModelOfEntity(entity))
		const chip = worth.boostAid?.chip
		return { worth, ready: Math.max(0, (chip === undefined ? 0 : chip.currentCooldownOf(entity)) - 1) }
	}
	return friends.map((entity) => {
		let price = allyPrice
		if (entity.summoned === true) {
			const owner = entity.summoner?.id
			const others = owner === undefined ? [] : friends.filter((other) => other.summoned === true && other.id !== entity.id && other.summoner?.id === owner)
			const value = summonValue(bulbWorthOf(modelOf(entity)), weights, {
				missing: Math.max(0, ME.maxLife - ME.life), taken: Math.min(ME.life, OBJECTIVE.expectedLoss(DANGER, RATE)), force, boosted: false,
				damage: damageAt(force), ...(others.length > 0 ? { bulbs: others.map(livingOf) } : {}), enemyLife: ENEMY_LIFE
			})
			price = entity.life > 0 ? Math.max(0, value.total) / entity.life : 0
		}
		return { id: entity.id, cell: entity.cell, summoned: entity.summoned === true, life: entity.life,
			shield: { relative: entity.relativeShield || 0, absolute: entity.absoluteShield || 0 }, price }
	})
}

/** `friendsOf` sur ces alliés, avec ses lectures de modèle et de mes dégâts par tour (`damageAt`). */
function priced(allies, rootBulbs = [], catalog = CATALOG, damageAt = (force) => 30 + force / 4) {
	globalThis.Fight = { getAllies: () => [ME, ...allies] }
	let damages = 0
	modelReads = 0
	cooldownReads = 0
	const bodies = friendsOf(ME, OBJECTIVE, catalog, rootBulbs, DANGER, RATE, ENEMY_LIFE, (force) => { damages++; return damageAt(force) })
	return { bodies, models: modelReads, cooldowns: cooldownReads, damages }
}

test("seven bulbs of an allied leek: each one's model and cooldown read once (49 and 42 before), my facts once (7 before), same prices", () => {
	const owner = leek(10)
	// Deux bulbes boostés, un blessé, deux protéines en recharge : des prix qui diffèrent d'un bulbe à l'autre.
	const bulbs = [
		bulb(20, owner), bulb(21, owner), bulb(22, owner, { strength: 60, left: 3 }), bulb(23, owner, { life: 40 }), bulb(24, owner, { science: 70 }),
		bulb(25, owner, { left: 2 }), bulb(26, owner, { wisdom: 90 })
	]
	const allies = [owner, ...bulbs]
	const run = priced(allies)
	assert.equal(run.models, 7, "one model per bulb")
	assert.equal(run.cooldowns, 7, "one protein cooldown per bulb")
	assert.equal(run.damages, 1, "my damage per turn read once")
	assert.deepEqual(run.bodies, reference(allies, [], (force) => 30 + force / 4))
	const prices = new Set(run.bodies.filter((body) => body.summoned).map((body) => body.price))
	assert.ok(prices.size >= 3, `prices differ from one bulb to another (${[...prices].join(", ")})`)
	assert.ok([...prices].every((price) => price > 0), "every bulb is worth something")
})

test("bulbs of two summoners, one of mine in the state, one without summoner, a dead one: same prices, one model per bulb outside the state", () => {
	const owner = leek(10)
	const mine = bulb(30, ME, { left: 2 })
	const rootBulbs = [simBulbOf(mine, bulbModelOfEntity(mine))]
	const allies = [
		owner, bulb(20, owner), bulb(21, owner, { left: 3 }), mine, bulb(31, ME, { strength: 40 }), bulb(40, null), bulb(41, owner, { life: 0 }), leek(11, 250)
	]
	const run = priced(allies, rootBulbs)
	// 20, 21, 31 et 40 : un modèle chacun ; 30 garde celui de l'état ; 41 est mort. Recharges lues : 20, 21 et 31, chacun compté par un autre
	// bulbe de son invocateur (30, de l'état, garde ses recharges ; 40 n'a pas d'invocateur).
	assert.equal(run.models, 4)
	assert.equal(run.cooldowns, 3)
	assert.equal(run.damages, 1)
	assert.deepEqual(run.bodies, reference(allies, rootBulbs, (force) => 30 + force / 4))
})

test("guard: no allied body, nothing is read; a leek alone keeps the ally-heal price; a single bulb, one model and no cooldown as before", () => {
	assert.deepEqual(priced([]), { bodies: [], models: 0, cooldowns: 0, damages: 0 })
	const owner = leek(10)
	const alone = priced([owner])
	assert.equal(alone.models, 0)
	assert.equal(alone.damages, 0)
	assert.deepEqual(alone.bodies, reference([owner], [], () => 0))
	const single = [owner, bulb(20, owner)]
	const one = priced(single)
	assert.equal(one.models, 1)
	assert.equal(one.cooldowns, 0)
	assert.equal(one.damages, 1)
	assert.deepEqual(one.bodies, reference(single, [], (force) => 30 + force / 4))
})

// Fiche 170 : un bonus de force actif sur moi ne retire plus la protéine du prix d'un bulbe ami (lecture de la fiche 132, `bulbLifeValue` :
// `boosted` 0 ; V̄ en compte une par cycle de sa recharge, le bonus actif est celle du cycle en cours ou tombe avant la fin de l'horizon). Avant :
// `boosted` infini dès qu'un bonus de force était actif : la protéine sortait du prix sur tout l'horizon, même quand ce bonus était la sienne.
test("my strength boosted by a protein: an allied puny bulb costs per PV what it costs at the same force unboosted, protein kept", () => {
	const mine = bulb(30, ME)
	// Dégâts par tour élevés : la protéine du bulbe pèse dans V̄ (sinon la forme sans protéine l'emporte et les deux lectures se confondent).
	const damageAt = (force) => 400 + force
	const boosted = priced([mine], [], { base: { strength: 120 }, buffs: [{ stat: "strength", value: 90, turns: 2 }] }, damageAt).bodies[0].price
	const plain = priced([mine], [], { base: { strength: 210 }, buffs: [] }, damageAt).bodies[0].price
	assert.equal(boosted, plain, "same price at the same force, boosted or not")
	const facts = {
		missing: ME.maxLife - ME.life, taken: Math.min(ME.life, OBJECTIVE.expectedLoss(DANGER, RATE)), force: 210, damage: damageAt(210), enemyLife: ENEMY_LIFE
	}
	const before = summonValue(bulbWorthOf(bulbModelOfEntity(mine)), valueWeights(OBJECTIVE), { ...facts, boosted: Number.POSITIVE_INFINITY }).total / mine.life
	assert.ok(boosted > before, `protein kept in the price (${boosted} > ${before}, the reading before)`)
})
