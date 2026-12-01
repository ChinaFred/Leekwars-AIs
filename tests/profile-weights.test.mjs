import assert from "node:assert/strict"
import test from "node:test"

import { LeekProfile } from "../dist/Classes/LeekProfile.js"
import { DAMAGE_TAKEN_FRACTION, DEFAULT_PLAN_WEIGHTS, OBJECTIVES, objectiveOf } from "../dist/Classes/Plannification/BookObjective.js"
import { MIN_SAFE_DISTANCE, shouldHeal, shouldHealWithThreat, shouldHide, shouldShield } from "../dist/Classes/Plannification/TacticalScore.js"

test("profile: plan weights replace the aggression; missing, negative or non-finite weights take the default", () => {
	assert.deepEqual(new LeekProfile().weights, DEFAULT_PLAN_WEIGHTS)
	assert.deepEqual(DEFAULT_PLAN_WEIGHTS, { attack: 1, kill: 0.5, defense: 1, shield: 0, selfHeal: 0.5, allyHeal: 0.5, allyBoost: 0.5, progress: 1.25, survival: 1 })
	const custom = new LeekProfile({ attack: 2, selfHeal: 0, defense: -1, allyHeal: Number.NaN })
	assert.deepEqual(custom.weights, { ...DEFAULT_PLAN_WEIGHTS, attack: 2, selfHeal: 0 })
	assert.equal("aggression" in custom, false)
	const profile = new LeekProfile()
	assert.deepEqual([profile.allowHealing, profile.allowShielding, profile.allowHiding], [true, true, true])
})

test("frozen fallback: its own aggression setting, clamped to 0-100, default 50, never read by the book", () => {
	assert.equal(new LeekProfile().fallbackAggression, 50)
	assert.equal(new LeekProfile({}, 150).fallbackAggression, 100)
	assert.equal(new LeekProfile({}, -5).fallbackAggression, 0)
})

test("frozen fallback thresholds: heal, shield, hide as functions of the aggression", () => {
	assert.equal(shouldHeal(50, 0.32), true)
	assert.equal(shouldHeal(50, 0.33), false)
	assert.equal(shouldHealWithThreat(50, 0.50, 10), true)
	assert.equal(shouldHealWithThreat(50, 0.50, 11), false)
	assert.equal(shouldHeal(0, 0.40), true)
	assert.equal(shouldHeal(100, 0.26), false)
	assert.equal(shouldShield(50, 0.37, 6, 6), true)
	assert.equal(shouldShield(50, 0.37, 7, 6), false)
	assert.equal(shouldShield(50, 0.38, 6, 6), false)
	assert.equal(MIN_SAFE_DISTANCE, 2)
	assert.equal(shouldHide(50, 0.22, 1), true)
	assert.equal(shouldHide(50, 0.51, 1), false)
	assert.equal(shouldHide(50, 0.25, 10), true)
	assert.equal(shouldHide(50, 0.25, 11), false)
})

test("book objective: each outcome term is scaled by its weight; the default weights are the damage objective", () => {
	const turn = (change) => ({ damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0, ...change })
	const sample = [turn({ damage: 40, exposed: 30 }), turn({ heal: 40 }), turn({ allyHeal: 40 }), turn({ allyBoost: 40 }), turn({ shield: 40, exposed: 10 }),
		turn({ progress: 3 }), turn({ damage: 40, kills: true })]
	for (const outcome of sample) assert.equal(objectiveOf(DEFAULT_PLAN_WEIGHTS).score(outcome), OBJECTIVES.damage.score(outcome))
	const only = (key) => objectiveOf({ attack: 0, kill: 0, defense: 0, shield: 0, selfHeal: 0, allyHeal: 0, allyBoost: 0, progress: 0, survival: 1, [key]: 2 })
	assert.equal(only("attack").score(turn({ damage: 10, kills: true })), 20)
	assert.equal(only("kill").score(turn({ damage: 10, kills: true })), 20)
	// Défense : prix d'un PV que je m'attends à perdre (perte attendue = fraction × exposition, fiche 116).
	assert.equal(only("defense").score(turn({ exposed: 10 })), -2 * DAMAGE_TAKEN_FRACTION * 10)
	assert.equal(objectiveOf(DEFAULT_PLAN_WEIGHTS).expectedLoss(10), DAMAGE_TAKEN_FRACTION * 10)
	assert.equal(only("shield").score(turn({ shield: 10 })), 20)
	assert.equal(only("selfHeal").score(turn({ heal: 10, allyHeal: 7 })), 20)
	assert.equal(only("allyHeal").score(turn({ heal: 10, allyHeal: 7 })), 14)
	assert.equal(only("allyBoost").score(turn({ allyHeal: 10, allyBoost: 6 })), 12)
	assert.equal(only("progress").score(turn({ progress: 3 })), 6)
	assert.equal(only("progress").score(turn({ progress: 3, damage: 1 })), 0, "progress only counts without damage")
	assert.equal(objectiveOf({ ...DEFAULT_PLAN_WEIGHTS, survival: 0 }).survival, 0, "survival scales the lethal penalty in the beam")
})

test("bulbs: support weights, a hurt ally's heal beats a shot, an intact ally's team gets the shot", async () => {
	const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
	assert.ok(BULB_WEIGHTS.allyHeal > BULB_WEIGHTS.attack * 2 && BULB_WEIGHTS.allyBoost > BULB_WEIGHTS.attack)
	assert.ok(BULB_WEIGHTS.attack > 0 && BULB_WEIGHTS.attack < DEFAULT_PLAN_WEIGHTS.attack)
	assert.deepEqual([BULB_WEIGHTS.selfHeal, BULB_WEIGHTS.defense], [0, 0])
	// Fiche 132 : sa mort coûte ce qu'il vaut encore × le risque d'en mourir (`deathCost`, `LifeValue`), en entier (avant : 0, rien).
	assert.equal(BULB_WEIGHTS.survival, 1)
	const base = { damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }
	const objective = objectiveOf(BULB_WEIGHTS)
	const shot = objective.score({ ...base, damage: 20 })
	assert.ok(objective.score({ ...base, allyHeal: 20 }) > shot, "soigner un allié blessé passe avant un tir")
	assert.ok(shot > objective.score({ ...base, allyHeal: 0 }), "allié intact : le tir l'emporte")
	assert.ok(shot > 0, "il frappe quand il peut")
})
