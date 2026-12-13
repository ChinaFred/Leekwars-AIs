import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { tablesFrom } from "../scripts/bench/items.mjs"

// Fiche 141 : un seul prédicat dit où un item se lance et quels effets atteignent quelle entité (moteur `Map.verifyRange`,
// `Attack.filterTarget`). Items de la table officielle du jeu (`chip/get-all`) : ceux du combat 55183452 (`data/items-55183452.json`) et
// quelques autres recopiés ci-dessous. Constantes d'effet officielles (`constant/get-all`).
globalThis.Effect = {
	DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, DEBUFF: 9,
	POISON: 13, SUMMON: 14, VULNERABILITY: 26, ABSOLUTE_VULNERABILITY: 27, LIFE_DAMAGE: 28, RAW_BUFF_MP: 31, RAW_BUFF_TP: 32,
	RAW_BUFF_STRENGTH: 38, RAW_BUFF_AGILITY: 41, RAW_BUFF_RESISTANCE: 42, RAW_BUFF_WISDOM: 44, RAW_BUFF_POWER: 52
}
globalThis.Fight = { turn: 3 }
const reach = await import("../dist/Classes/Context/ItemReach.js")
const { isCellInLaunchPattern } = await import("../dist/Classes/Context/LaunchPattern.js")
const { selfBoostOf } = await import("../dist/Classes/Context/ShotPlan.js")
const { healChipsOf } = await import("../dist/Classes/Context/HealModel.js")
const { boostItemsOf, catalogFor, resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { pickBoost } = await import("../dist/Brain/StrengthBoost.js")

const raw = JSON.parse(readFileSync(new URL("./data/items-55183452.json", import.meta.url), "utf8"))
// `chip/get-all` (table du 30 novembre 2026) : prisme (motif 4), sucre (portée 1-3), fouet (cibles 22), saut (agilité « sur le lanceur »).
Object.assign(raw.chips.chips, {
	276: { id: 276, name: "prism", level: 92, min_range: 0, max_range: 6, launch_type: 4, cost: 6, area: 1, cooldown: 6, los: true, max_uses: -1, template: 104,
		effects: [38, 44, 41, 42, 40, 39].map((id) => ({ id, value1: 60, value2: 0, turns: 2, targets: 31, modifiers: 0 })) },
	446: { id: 446, name: "sugar", level: 1, min_range: 1, max_range: 3, launch_type: 7, cost: 3, area: 1, cooldown: 0, los: false, max_uses: -1, template: 120,
		effects: [{ id: 2, value1: 20, value2: 6, turns: 0, targets: 31, modifiers: 0 }] },
	88: { id: 88, name: "whip", level: 119, min_range: 0, max_range: 6, launch_type: 7, cost: 4, area: 1, cooldown: 1, los: true, max_uses: -1, template: 51,
		effects: [{ id: 8, value1: 0.6, value2: 0.1, turns: 2, targets: 22, modifiers: 0 }] },
	144: { id: 144, name: "jump", level: 70, min_range: 1, max_range: 3, launch_type: 7, cost: 4, area: 1, cooldown: 3, los: false, max_uses: -1, template: 78,
		effects: [{ id: 10, value1: 0, value2: 0, turns: 0, targets: 31, modifiers: 0 }, { id: 41, value1: 100, value2: 0, turns: 2, targets: 31, modifiers: 4 }] },
	// Table du 8 décembre 2026 (fiche 198) : Convoitise (PT bruts) et Précipitation (PM bruts), 1 par cible de la zone X 2, sur le lanceur
	// (modificateurs 6 = multiplié par les cibles + sur le lanceur), cibles 29 (ennemis, lanceur, poireaux, invocations ; pas d'allié).
	120: { id: 120, name: "covetousness", level: 139, min_range: 0, max_range: 8, launch_type: 7, cost: 2, area: 9, cooldown: 2, los: true, max_uses: -1,
		template: 72, effects: [{ id: 32, value1: 1, value2: 0, turns: 2, targets: 29, modifiers: 6 }] },
	122: { id: 122, name: "precipitation", level: 192, min_range: 0, max_range: 8, launch_type: 7, cost: 3, area: 9, cooldown: 2, los: true, max_uses: -1,
		template: 74, effects: [{ id: 31, value1: 1, value2: 0, turns: 2, targets: 29, modifiers: 6 }] }
})
const tables = tablesFrom(raw)
/** Puce du jeu telle que l'IA la lit : champs de l'API TypeScript (`needsLos`), prête. */
const chipOf = (name) => {
	const def = [...tables.chipById.values()].find((chip) => chip.name === name)
	assert.ok(def !== undefined, name)
	return { ...def, needsLos: def.los, currentCooldown: 0 }
}
const magnum = { id: 45, name: "magnum", cost: 5, minRange: 1, maxRange: 8, launchType: 7, area: 1, needsLos: true, maxUses: 2,
	features: [{ type: 1, minValue: 25, maxValue: 40, turns: 0, targets: 31, modifiers: 0 }] }
/** GrosPoivreau au tour 3 de 55183452 (science 0, sagesse 30, résistance 30), ou un de ses bulbes (`summoned`). */
const meWith = (chips, extra = {}) => ({
	id: 0, name: "GrosPoivreau", life: 747, maxLife: 747, tp: 14, maxTP: 14, mp: 5, maxMP: 5, strength: 426, magic: 0, agility: 0, science: 0,
	wisdom: 30, resistance: 30, weapon: magnum, weapons: [magnum], chips, effects: [], ...extra
})

test("one predicate: target bits as the engine requires them, ON_CASTER for the caster alone, the caster's cell in every pattern", () => {
	assert.deepEqual([reach.selfBits(false), reach.selfBits(true), reach.allyBits(false), reach.allyBits(true)], [14, 22, 10, 18])
	assert.deepEqual([reach.targetBits(true, false, false), reach.targetBits(true, false, true)], [9, 17])
	const [ferocity] = chipOf("ferocity").features
	assert.equal(ferocity.targets, 22, "table : alliés, lanceur, invocations")
	assert.equal(reach.featureReaches(ferocity, reach.selfBits(false)), false, "ferocity never reaches its caster leek (no NON_SUMMONS bit)")
	assert.equal(reach.featureReaches(ferocity, reach.allyBits(false)), false, "nor an allied leek")
	assert.equal(reach.featureReaches(ferocity, reach.allyBits(true)), true, "an allied bulb only")
	const [, agility] = chipOf("jump").features
	assert.equal(reach.featureReaches(agility, reach.selfBits(false)), true, "ON_CASTER: the caster, wherever it aims")
	assert.equal(reach.featureReaches(agility, reach.allyBits(false)), false)
	assert.equal(reach.featureReaches(agility, reach.targetBits(true, false, false)), false)
	for (const type of [1, 2, 3, 4, 5, 6, 7]) assert.equal(isCellInLaunchPattern(type, 0, 0), true, `own cell, pattern ${type}`)
	const prism = chipOf("prism")
	assert.equal(reach.launchAllowed(prism, 0, 0), true, "prism (pattern 4, range 0-6) is cast on its caster")
	assert.equal(reach.launchAllowed(prism, 2, 0), false, "but not in line")
	assert.equal(reach.launchAllowed(prism, 2, 1), true)
	for (const name of ["ferocity", "rampart", "drip"]) assert.equal(reach.castsOnSelf(chipOf(name)), false, `${name}: min range > 0`)
})

test("ferocity {BUFF_STRENGTH, targets 22, range 1-8} is never offered on me; on my bulb it gives its strength", () => {
	resetBookCache()
	const ferocity = chipOf("ferocity")
	assert.deepEqual(boostItemsOf(ferocity, 0), [], "no boost on me")
	const catalog = catalogFor(meWith([ferocity, chipOf("protein")]))
	assert.deepEqual(catalog.boosts.map((boost) => boost.chip.name), ["protein"], "only protein is a boost on me")
	const aid = catalog.aids.find((entry) => entry.chip === ferocity)
	assert.deepEqual(aid.leek.boosts, [], "nothing on an allied leek")
	assert.deepEqual(aid.summon.boosts.map(({ stat, gain, turns }) => ({ stat, gain, turns })), [{ stat: "strength", gain: 55, turns: 2 }])
	assert.equal(pickBoost(meWith([ferocity]), 14), null, "the fallback picker does not cast it on me either")
	// Un bulbe qui la porterait ne se la lance pas non plus : sa portée min interdit sa propre case.
	assert.deepEqual(catalogFor(meWith([ferocity], { id: 2, summoned: true })).boosts, [])
})

test("rampart on me is worth 0; a self-castable version would count its targets-14 effect only, not the targets-22 one", () => {
	resetBookCache()
	const rampart = chipOf("rampart")
	assert.deepEqual(rampart.features.map((feature) => [feature.type, feature.targets]), [[5, 22], [5, 14]])
	assert.deepEqual(catalogFor(meWith([rampart])).supports, [], "not cast on my cell (range 2-7)")
	resetBookCache()
	const onSelf = { ...rampart, minRange: 0 }
	const [support] = catalogFor(meWith([onSelf])).supports
	assert.equal(support.relative, 4.5, "4 + 1/2 : the 9-10 % effect does not reach a leek")
	resetBookCache()
	assert.equal(catalogFor(meWith([onSelf], { id: 2, summoned: true })).supports[0].relative, 9.5, "a bulb: the targets-22 effect only")
})

test("drip is not cast on my cell: an aimed support, on a cell 2 away whose zone covers me (x 0.6); it stays an ally heal", () => {
	resetBookCache()
	const drip = chipOf("drip")
	const catalog = catalogFor(meWith([drip, chipOf("bandage")]))
	// Avant le 13 décembre 2026 : bandage seul (la Perfusion n'était jamais lancée sur moi).
	assert.deepEqual(catalog.supports.map((support) => [support.chip.name, support.aim?.factor ?? null]), [["drip", 0.6], ["bandage", null]])
	assert.ok(Math.abs(catalog.supports[0].heal - 42.5 * 0.6) < 1e-9)
	const aid = catalog.aids.find((entry) => entry.chip === drip)
	assert.equal(aid.leek.heal, 42.5, "an allied leek gets its heal")
})

test("a prism (pattern 4) is cast on me: its boosts are mine", () => {
	resetBookCache()
	const stats = catalogFor(meWith([chipOf("prism")])).boosts.map((boost) => `${boost.stat} ${boost.gain}`)
	assert.deepEqual(stats.sort(), ["agility 60", "resistance 60", "strength 60", "wisdom 60"])
})

test("enemies: no ferocity on itself, drip heals it from a cell 2 away (zone factor 0.6), sugar not at all", () => {
	assert.deepEqual(selfBoostOf(chipOf("ferocity"), 0, false), { strength: 0, tp: 0, mp: 0 })
	assert.deepEqual(selfBoostOf(chipOf("protein"), 0, false), { strength: 90, tp: 0, mp: 0 })
	assert.equal(selfBoostOf(chipOf("whip"), 50, false).tp, 0, "whip (targets 22) on a leek: nothing")
	assert.ok(Math.abs(selfBoostOf(chipOf("whip"), 50, true).tp - 0.65 * 1.5) < 1e-9, "on a bulb casting it on itself: 0.65 x 1.5 TP")
	assert.deepEqual(healChipsOf([chipOf("sugar")], 0), [], "range 1-3 without zone: never on itself")
	const drip = healChipsOf([chipOf("drip")], 0)[0].heal
	assert.ok(Math.abs(drip - 42.5 * 0.6) < 1e-9, `drip: ${drip}`)
	assert.equal(healChipsOf([chipOf("cure")], 0)[0].heal, 42, "cure: a whole packet (fiche 149; its cooldown 2 says when it comes back)")
})

test("whip (BUFF_TP 0.6-0.7, targets 22) gives my bulb 1 TP, rounded as the engine (`EffectBuffTP`), and nothing to a leek", () => {
	resetBookCache()
	const whip = chipOf("whip")
	assert.deepEqual(boostItemsOf(whip, 0, reach.allyBits(true)).map(({ stat, gain, turns }) => ({ stat, gain, turns })), [{ stat: "tp", gain: 1, turns: 2 }])
	assert.deepEqual(boostItemsOf(whip, 0, reach.allyBits(false)), [])
	assert.deepEqual(boostItemsOf(whip, 0), [], "nor on me")
})

// Fiche 198 (55586407 T6) : le moteur multiplie les PT et PM bruts par le nombre de cibles de la zone (`EffectRawBuffTP`, `EffectRawBuffMP` :
// × `targetCount`) et ne compte jamais le lanceur d'un effet « sur le lanceur » (`Attack.applyOnCell`). Convoitise lancée sur ma case, sans
// ennemi dans sa zone, ne donne aucun PT : le livre comptait 1 PT que le jeu n'a pas donné, et la stalactite du plan n'a pas été tirée.
test("covetousness and precipitation (raw TP/MP x targets, on the caster) give nothing cast on my own cell", () => {
	resetBookCache()
	const covetousness = chipOf("covetousness")
	const precipitation = chipOf("precipitation")
	assert.deepEqual(boostItemsOf(covetousness, 0), [], "covetousness on my cell: no TP (I am never counted)")
	assert.deepEqual(boostItemsOf(precipitation, 0), [], "precipitation on my cell: no MP")
	assert.deepEqual(selfBoostOf(covetousness, 0, false), { strength: 0, tp: 0, mp: 0 }, "nor for an enemy casting it on itself")
	assert.deepEqual(selfBoostOf(precipitation, 0, true), { strength: 0, tp: 0, mp: 0 }, "nor for an enemy bulb")
	const boosts = catalogFor(meWith([covetousness, chipOf("motivation")])).boosts.map((boost) => `${boost.chip.name} ${boost.stat} ${boost.gain}`)
	assert.deepEqual(boosts, ["motivation tp 2"], "motivation (raw TP, not multiplied) keeps its 2 TP")
	assert.equal(pickBoost(meWith([covetousness]), 14), null, "the fallback picker does not count its TP either")
})

test("a raw TP effect multiplied by targets but not on the caster counts its target: 1 x value on my cell", () => {
	resetBookCache()
	const covetousness = chipOf("covetousness")
	const onTarget = { ...covetousness, features: covetousness.features.map((feature) => ({ ...feature, targets: 31, modifiers: 2 })) }
	assert.deepEqual(boostItemsOf(onTarget, 0).map(({ stat, gain }) => `${stat} ${gain}`), ["tp 1"])
	// Un saut qui porterait aussi Convoitise sur son lanceur : sa case d'arrivée ne garantit aucune cible, seule l'agilité compte.
	const jump = chipOf("jump")
	const greedyJump = { ...jump, features: [...jump.features, ...covetousness.features] }
	const [leap] = catalogFor(meWith([greedyJump])).leaps
	assert.deepEqual(leap.buffs.map(({ stat, value }) => `${stat} ${value}`), ["agility 100"])
})
