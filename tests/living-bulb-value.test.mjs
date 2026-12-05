import assert from "node:assert/strict"
import test from "node:test"

// Fiche 172 : une seule lecture d'un bulbe vivant. Le prix d'un de ses PV dans mes coups de zone (`friendsOf`, fiche 128) et le coût de sa mort
// (`bulbLifeOf`, fiche 132, lu par une protection : `guardFactsOf`) passent par `bulbLifeValue` sur les mêmes faits : ceux de son invocateur,
// sans leurre ni perte attendue, sa protéine lancée une fois le bonus de force de son invocateur tombé (règle de la fiche 168) et sa puce prête.
// Avant : le prix lisait MES faits (PV manquants, force, dégâts, perte attendue de ma case, leurre), et les deux lectures comptaient sa protéine
// prête à son prochain tour. Poids : le bulbe d'un allié, soin et boost d'un allié (`lifeWeights`) dans les deux lectures ; le mien, mon soin et
// mes dégâts dans le prix (`valueWeights`, comme le faisceau crédite ses tours), `lifeWeights` dans sa mort (question laissée à l'éleveur).
globalThis.Effect = {
	DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13
}
const { friendsOf, guardFactsOf } = await import("../dist/Classes/Plannification/BookEntities.js")
const { bulbModelOfEntity, simBulbOf } = await import("../dist/Classes/Plannification/BookSummon.js")
const { BULB_BEHAVIOR, BULB_SURVIVAL, SUMMON_HORIZON, bulbWorthOf, effectiveBulbTurns, lifeWeights, valueWeights } =
	await import("../dist/Classes/Plannification/BookSummonValue.js")
const { DEFAULT_PLAN_WEIGHTS, objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const OBJECTIVE = objectiveOf(DEFAULT_PLAN_WEIGHTS)
/** Poids d'un bulbe d'allié (soin et boost d'un allié) et du mien (mon soin, mes dégâts : boost au poids de l'attaque). */
const ALLY = lifeWeights(OBJECTIVE)
const MINE = { attack: valueWeights(OBJECTIVE).attack, selfHeal: valueWeights(OBJECTIVE).selfHeal }
/** PV ennemis sans plafond : caillou et protéine ne sont pas réduits. */
const ENEMY_LIFE = 1e9
const ENEMIES = [{ id: 99, life: ENEMY_LIFE }]
const feature = (type, min, max, turns = 0, targets = 31) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers: 0 })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 8, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })

let cellId = 0
/** Bulbe chétif officiel (casque, caillou, bandage, protéine), recharge restante de sa protéine `left` (`currentCooldownOf`, lue hors de son tour). */
function bulb(id, summoner, left = 0) {
	const kit = [
		chip(21, "helmet", 3, 3, [feature(6, 15, 15, 2, 30)], { maxRange: 4 }), chip(19, "pebble", 2, 1, [feature(1, 2, 34)], { needsLos: true, maxRange: 5 }),
		chip(3, "bandage", 2, 1, [feature(2, 23, 28, 0, 30)], { needsLos: true, maxRange: 6 }),
		chip(8, "protein", 3, 3, [feature(38, 80, 100, 2, 30)], { maxRange: 4, currentCooldownOf: () => left })
	]
	return {
		id, name: "puny_bulb", summoned: true, summoner, life: 90, maxLife: 90, tp: 4, maxTP: 4, mp: 3, maxMP: 3, strength: 16, agility: 16, wisdom: 16,
		science: 16, magic: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, effects: [], cell: { id: cellId++, x: id, y: 0 }, chips: kit
	}
}
/** Poireau : une arme de 40 à 60 dégâts pour 4 PT, 12 PT (150 dégâts par tour × (1 + force / 100)), sans agilité. */
const leek = (id, { life, maxLife = 1000, strength, effects = [] }) => ({
	id, name: `leek${id}`, life, maxLife, tp: 12, maxTP: 12, mp: 4, maxMP: 4, strength, agility: 0, absoluteShield: 0, relativeShield: 0, effects,
	weapons: [{ id: 1, name: "gun", cost: 4, maxUses: -1, minRange: 1, maxRange: 7, features: [feature(1, 40, 60)] }], chips: [], cell: { id: cellId++, x: id, y: 1 }
})

/**
 * Valeur d'un bulbe chétif vivant écrite à la main (règle de `summonValue` sans autre bulbe, sans leurre ni perte attendue, PV ennemis sans
 * plafond, contact à mon prochain tour), aux poids `weights` : soin u_h × min(soin, manquants / N_eff), caillou au taux du modèle, protéine lancée
 * au premier de ses tours `start` = max(puce prête, bonus de force de l'invocateur tombé), S(start) × cover × u_b × D̂ × gain / (100 + force).
 */
function byHand(entity, weights, { missing, force, start }) {
	const worth = bulbWorthOf(bulbModelOfEntity(entity))
	const turns = effectiveBulbTurns()
	const damage = 150 * (1 + force / 100)
	const heal = weights.selfHeal * BULB_BEHAVIOR.heal * Math.min(worth.heal, missing / turns)
	const shot = BULB_BEHAVIOR.boost * damage * worth.boost / (100 + force)
	const lift = start < SUMMON_HORIZON ? BULB_SURVIVAL[start] * worth.cover * shot : 0
	const steady = heal + weights.attack * worth.pebbleUse * worth.pebble
	return turns * Math.max(((worth.cycle - 1) * steady + (weights.boost ?? weights.attack) * lift) / worth.cycle, steady)
}

/** Prix d'un PV du bulbe `id` dans mes coups de zone (`friendsOf`) et ce que vaut sa vie lu par une protection (`guardFactsOf`), mêmes alliés. */
function read(me, allies, id, rootBulbs = []) {
	globalThis.Fight = { getAllies: () => [me, ...allies] }
	const entity = allies.find((ally) => ally.id === id)
	const price = friendsOf(me, OBJECTIVE, rootBulbs, ENEMY_LIFE).find((body) => body.id === id).price
	const death = guardFactsOf(entity, me, OBJECTIVE, ENEMIES, rootBulbs).death().value
	return { price, death, life: entity.life }
}

const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9 * Math.max(1, Math.abs(expected)), `${message}: ${actual} vs ${expected}`)

test("(a) the puny bulb of an allied leek hit by my zone shot is priced on its summoner's facts, as its death", () => {
	const owner = leek(10, { life: 800, strength: 200 })
	const ally = bulb(20, owner)
	const value = byHand(ally, ALLY, { missing: 200, force: 200, start: 0 })
	// Mes faits (PV manquants, force, dégâts, danger) ne changent rien : le bulbe soigne et booste son invocateur.
	for (const me of [leek(1, { life: 100, strength: 0 }), leek(1, { life: 1000, strength: 400 })]) {
		const { price, death, life } = read(me, [owner, ally], 20)
		near(price, value / life, "price per PV on the summoner's facts")
		near(death, value, "its death, the same reading")
	}
})

test("(b) a bulb whose protein runs on its summoner: the protein counts only once its cooldown is over", () => {
	// Ma protéine posée par mon bulbe à la manche passée : +90 de force pour 2 tours, recharge 3 lue hors de son tour (prête à son 3e tour, t = 2).
	const protein = { type: 38, value: 90, turns: 2, caster: 30 }
	const me = leek(1, { life: 800, strength: 290, effects: [protein] })
	const mine = bulb(30, me, 3)
	const facts = { missing: 200, force: 290, start: 2 }
	for (const rootBulbs of [[], [simBulbOf(mine, bulbModelOfEntity(mine))]]) {
		const { price, death, life } = read(me, [mine], 30, rootBulbs)
		near(price, byHand(mine, MINE, facts) / life, "price: protein cast at its turn 2")
		near(death, byHand(mine, ALLY, facts), "death: protein cast at its turn 2")
	}
	const ready = { ...facts, start: 0 }
	assert.ok(byHand(mine, MINE, facts) < byHand(mine, MINE, ready), "less than a protein ready at its next turn (the reading before)")
	// Sa recharge seule (bonus retiré, par exemple par une réduction d'effets) : même tour de lancer.
	const bare = leek(1, { life: 800, strength: 290 })
	const cooling = bulb(30, bare, 3)
	near(read(bare, [cooling], 30).price, byHand(cooling, MINE, facts) / cooling.life, "its cooldown alone delays its protein")
	near(read(bare, [bulb(30, bare, 0)], 30).price, byHand(cooling, MINE, ready) / cooling.life, "ready: cast at its next turn")
})

test("(c) my strength bonus from my own chip, 2 turns left: the bulb's protein counts after it", () => {
	const boosted = leek(1, { life: 800, strength: 290, effects: [{ type: 3, value: 90, turns: 2, caster: 1 }] })
	const mine = bulb(30, boosted, 0)
	const facts = { missing: 200, force: 290, start: 2 }
	const { price, death, life } = read(boosted, [mine], 30)
	near(price, byHand(mine, MINE, facts) / life, "price: protein cast once my bonus is over")
	near(death, byHand(mine, ALLY, facts), "death: protein cast once my bonus is over")
	const plain = leek(1, { life: 800, strength: 290 })
	const unboosted = read(plain, [bulb(30, plain, 0)], 30).price
	assert.ok(price < unboosted, `same force, no bonus: protein at its next turn (${price} < ${unboosted})`)
})
