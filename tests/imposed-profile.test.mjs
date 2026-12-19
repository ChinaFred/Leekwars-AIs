import assert from "node:assert/strict"
import test from "node:test"

import { LeekProfile } from "../dist/Classes/LeekProfile.js"
import * as levels from "../dist/Classes/Plannification/WeightLevels.js"
import { installGlobals } from "./helpers/turn-world.mjs"

// Décision de l'éleveur (14 décembre 2026) : en tournoi d'IA, le poireau est imposé ; une règle calcule son profil d'après ses
// caractéristiques et ses puces, à partir du profil de l'IA, et l'écrit au journal. Avant : tous les poireaux imposés, soigneur compris,
// jouaient le profil de l'IA inscrite (soin d'allié `accessoire`).
installGlobals()
const { fightProfile, imposedRole, imposedWeights, readImposed, resetFightProfiles } = await import("../dist/Classes/ImposedProfile.js")
const { ALLY_BOOST, ALLY_HEAL, ATTACK, KILL, SELF_HEAL } = levels

const chip = (type, targets) => ({ id: type, name: `chip${type}`, features: [{ type, targets, minValue: 1, maxValue: 1, turns: 0, modifiers: 0 }] })
const leek = (id, stats, chips) => ({ id, name: `Imposed${id}`, strength: 0, magic: 0, wisdom: 0, science: 0, ...stats, chips })
const kassbi = () => new LeekProfile({ attack: ATTACK.offensif, kill: KILL.fort, selfHeal: SELF_HEAL.accessoire, allyHeal: ALLY_HEAL.accessoire, allyBoost: ALLY_BOOST.indifferent })

test("imposed leek: role from stats and from the chips that reach an ally", () => {
	const heal = chip(Effect.HEAL, 2 | 4)
	const selfHeal = chip(Effect.HEAL, 4)
	const boost = chip(Effect.BUFF_STRENGTH, 2)
	const read = (stats, chips) => imposedRole(readImposed(leek(1, stats, chips)))
	assert.equal(read({ strength: 400, wisdom: 100 }, [heal, boost]), "frappeur", "a big hitter hits, whatever its chips")
	assert.equal(read({ wisdom: 456, strength: 50 }, [heal]), "soigneur")
	assert.equal(read({ wisdom: 456, strength: 50 }, [selfHeal]), "frappeur", "a heal on the caster only is not an ally heal")
	assert.equal(read({ science: 300, magic: 200 }, [boost]), "renfort")
	assert.equal(read({ science: 300, wisdom: 300, strength: 100 }, [heal, boost]), "soigneur-renfort")
	assert.equal(read({ magic: 500, wisdom: 300 }, [heal]), "frappeur", "magic counts as hitting power")
})

test("imposed leek: a healer's wisdom clearly outweighs its hitting power (AI tournament, breeder round, 19 December 2026)", () => {
	// Gabarits niveau 254 : les trois frappeurs ont autant de sagesse que de frappe ; avec « sagesse ≥ frappe », les quatre soignaient.
	const heal = chip(Effect.HEAL, 2 | 4)
	const read = (stats) => imposedRole(readImposed(leek(1, stats, [heal])))
	assert.equal(read({ strength: 240, magic: 240, wisdom: 362, science: 70 }), "frappeur", "tank")
	assert.equal(read({ strength: 236, magic: 240, wisdom: 334, science: 100 }), "frappeur", "agile")
	assert.equal(read({ strength: 264, magic: 349, wisdom: 396, science: 216 }), "frappeur", "mage")
	assert.equal(read({ strength: 80, magic: 80, wisdom: 654, science: 120 }), "soigneur", "healer of the breeder round")
	assert.equal(read({ strength: 166, magic: 0, wisdom: 293, science: 258 }), "soigneur", "healer of the war round (18 December)")
})

test("imposed leek: weights start from the AI profile; only ally heal, ally boost, self heal and attack move", () => {
	const base = kassbi().weights
	const hitter = imposedWeights({ ...base, allyHeal: ALLY_HEAL.prioritaire, allyBoost: ALLY_BOOST.prioritaire }, "frappeur")
	assert.equal(hitter.allyHeal, ALLY_HEAL.accessoire)
	assert.equal(hitter.allyBoost, ALLY_BOOST.accessoire)
	assert.equal(hitter.attack, ATTACK.offensif)
	const healer = imposedWeights(base, "soigneur")
	assert.deepEqual([healer.allyHeal, healer.selfHeal, healer.attack, healer.allyBoost], [ALLY_HEAL.prioritaire, SELF_HEAL.normal, ATTACK.principal, base.allyBoost])
	const booster = imposedWeights(base, "renfort")
	assert.deepEqual([booster.allyBoost, booster.attack, booster.allyHeal], [ALLY_BOOST.prioritaire, ATTACK.principal, base.allyHeal])
	for (const key of ["kill", "defense", "shield", "progress", "survival"]) assert.equal(healer[key], base[key], key)
})

test("imposed leek: applied in the AI tournament only, once per fight", () => {
	const healer = leek(7, { wisdom: 456 }, [chip(Effect.HEAL, 2)])
	const base = kassbi()
	const saved = { context: Fight.context, Context: Fight.Context }
	try {
		resetFightProfiles()
		Fight.context = 2
		Fight.Context = { GARDEN: 2, AI_TOURNAMENT: 4 }
		assert.equal(fightProfile(base, healer), base, "garden: the AI profile, untouched")
		resetFightProfiles()
		Fight.context = 4
		const played = fightProfile(base, healer)
		assert.equal(played.weights.allyHeal, ALLY_HEAL.prioritaire)
		assert.equal(fightProfile(base, healer), played, "kept for the whole fight")
		resetFightProfiles()
		delete Fight.Context
		assert.equal(fightProfile(base, healer).weights.allyHeal, ALLY_HEAL.prioritaire, "engine constant 4 when Fight.Context is missing")
	} finally {
		Fight.context = saved.context
		Fight.Context = saved.Context
		resetFightProfiles()
	}
})

test("imposed leek: a role profile declared by the entry is played as is (tournament entry)", () => {
	const healer = leek(8, { wisdom: 456, strength: 50 }, [chip(Effect.HEAL, 2)])
	const hitter = leek(9, { strength: 400, wisdom: 100 }, [chip(Effect.HEAL, 2)])
	const base = kassbi()
	const ownHealer = new LeekProfile({ ...base.weights, attack: ATTACK.minime, allyHeal: ALLY_HEAL.prioritaire })
	const saved = { context: Fight.context, Context: Fight.Context }
	try {
		resetFightProfiles()
		Fight.context = 4
		Fight.Context = { GARDEN: 2, AI_TOURNAMENT: 4 }
		assert.equal(fightProfile(base, healer, { soigneur: ownHealer }), ownHealer, "declared healer profile, no adjustment")
		assert.equal(fightProfile(base, hitter, { soigneur: ownHealer }).weights.attack, ATTACK.offensif, "undeclared role: the rule adjusts the AI profile")
		Fight.context = 2
		resetFightProfiles()
		assert.equal(fightProfile(base, healer, { soigneur: ownHealer }), base, "garden: the AI profile, untouched")
	} finally {
		Fight.context = saved.context
		Fight.Context = saved.Context
		resetFightProfiles()
	}
})
