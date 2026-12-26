import assert from "node:assert/strict"
import test from "node:test"

// Soins proposés par le livre seulement quand quelqu'un est blessé (demande de Kassbi, 26 déc. 2026, chasse aux coffres de GrosPoivreau) :
// - la Régénération (puce d'une fois par combat, recharge -1) n'est proposée qu'à une blessure sérieuse (40 % de la vie max ou plus), sur moi
//   comme sur un allié ;
// - un soin sur la durée seul (Vaccin, Sérum) n'est plus proposé à mes PV pleins quand aucun allié poireau n'est blessé.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
const { catalogFor, resetBookCache, SERIOUS_WOUND } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { supportSubsets, allyAidsOf } = await import("../dist/Classes/Plannification/BeamVariants.js")

const feature = (type, min, max, turns = 0, targets = 31) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers: 0 })
const chip = (id, name, cost, cooldown, features) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 3, needsLos: true, launchType: 7, maxUses: -1, area: 1, features })
// Puces officielles (`chip/get-all`) : Régénération 500 PV une fois par combat, Vaccin 38 + jet × 4 pendant 3 tours, Soin 38 + jet × 8.
const regeneration = () => chip(35, "regeneration", 8, -1, [feature(2, 500, 500)])
const vaccine = () => chip(11, "vaccine", 6, 4, [feature(2, 38, 42, 3, 30)])
const cure = () => chip(4, "cure", 4, 2, [feature(2, 38, 46)])

const MAX = 1600
function supportsFor(chips) {
	delete globalThis.System
	resetBookCache()
	const me = { id: 1, life: MAX, maxLife: MAX, tp: 16, mp: 6, strength: 0, agility: 0, wisdom: 200, resistance: 0, magic: 0, science: 0,
		weapons: [], chips, effects: [], cell: { x: 0, y: 0 } }
	return catalogFor(me).supports
}
const offered = (supports, life, team = false) => {
	const catalog = { supports, chipIndex: new Map(supports.map((support, i) => [support.chip, i])) }
	const env = { catalog, me: { maxLife: MAX }, supportAllowed: (state) => ({ heal: state.life < MAX, shield: true, life: true, team }) }
	const state = { life, cooldowns: supports.map(() => 0), buffs: [], shields: [] }
	return [...new Set(supportSubsets(env, state, 16).flat().map((support) => support.chip.name))].sort()
}

test("regeneration: only at a serious wound (40 % of max life), unlike the plain heal", () => {
	const supports = supportsFor([regeneration(), cure()])
	assert.equal(supports.find((s) => s.chip.name === "regeneration")?.once, true)
	assert.equal(supports.find((s) => s.chip.name === "cure")?.once, undefined)
	assert.deepEqual(offered(supports, MAX), [], "full life: no heal at all")
	assert.deepEqual(offered(supports, MAX - 30), ["cure"], "a scratch: the plain heal, not the regeneration")
	assert.deepEqual(offered(supports, Math.ceil(MAX * (1 - SERIOUS_WOUND)) + 1), ["cure"], "just under 40 % missing")
	assert.deepEqual(offered(supports, MAX * (1 - SERIOUS_WOUND)), ["cure", "regeneration"], "40 % missing")
})

test("heal over time alone: not at full life when no ally is hurt", () => {
	const supports = supportsFor([vaccine()])
	assert.deepEqual(offered(supports, MAX), [], "nobody hurt")
	assert.deepEqual(offered(supports, MAX, true), ["vaccine"], "an ally is hurt")
	assert.deepEqual(offered(supports, MAX - 100), ["vaccine"], "I am hurt")
})

test("ally aid: the regeneration only on a seriously hurt ally", () => {
	const reach = { heal: 500, care: { heal: 500 }, boosts: [], guard: { heal: 0 }, relaunch: { stacks: false, locked: false } }
	const catalog = { aids: [{ chip: regeneration(), cost: 8, leek: reach, summon: reach }, { chip: cure(), cost: 4, leek: reach, summon: reach }] }
	const ally = (missing) => ({ entity: { id: 2, type: 0, maxLife: 1000, life: 1000 - missing }, cell: { x: 1, y: 0 }, missing })
	const names = (missing) => allyAidsOf(catalog, [ally(missing)], { bulb: false }, () => true, () => true)
		.filter((aid) => aid.kind === "heal").map((aid) => aid.chip.name).sort()
	assert.deepEqual(names(100), ["cure"])
	assert.deepEqual(names(400), ["cure", "regeneration"])
})
