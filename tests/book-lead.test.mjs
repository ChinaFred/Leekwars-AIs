import assert from "node:assert/strict"
import test from "node:test"
import { leadScale } from "../dist/Classes/Plannification/BookLead.js"
import { DEFAULT_PLAN_WEIGHTS, objectiveOf } from "../dist/Classes/Plannification/BookObjective.js"

// Avance (`BookLead.ts`). Combat 55743785, tour 8 : Kassbi à 1 043 PV sur 1 403, Carlson à 428 sur 1 060 ; le score payait la perte attendue
// au même prix qu'à égalité et Kassbi restait hors de portée quatre tours pendant que Carlson regagnait 190 PV.
const enemy = (life, maxLife) => ({ life, maxLife })

test("lead: my life costs the enemy leeks' share of life over mine, never more than 1", () => {
	assert.equal(leadScale({ life: 1043, maxLife: 1403 }, [enemy(428, 1060)]), 0.54)
	assert.equal(leadScale({ life: 1403, maxLife: 1403 }, [enemy(1060, 1060)]), 1, "equal shares: nothing changes")
	assert.equal(leadScale({ life: 400, maxLife: 1403 }, [enemy(900, 1060)]), 1, "behind: nothing changes")
	assert.equal(leadScale({ life: 1000, maxLife: 1000 }, [enemy(100, 1000), enemy(900, 1000)]), 0.5, "several enemy leeks: their lives are summed")
	assert.equal(leadScale({ life: 1000, maxLife: 1000 }, [enemy(0, 1000)]), 1, "no living enemy leek")
	assert.equal(leadScale({ life: 1000, maxLife: 1000 }, []), 1)
})

test("lead: only the expected loss is cheaper; a sure loss, heal and damage keep their price", () => {
	const outcome = { damage: 100, heal: 20, shield: 0, exposed: 400, rate: 0.5, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }
	const even = objectiveOf(DEFAULT_PLAN_WEIGHTS)
	const ahead = objectiveOf(DEFAULT_PLAN_WEIGHTS, undefined, undefined, undefined, 0.54)
	const defense = DEFAULT_PLAN_WEIGHTS.defense
	assert.ok(Math.abs(ahead.score(outcome) - even.score(outcome) - defense * 0.5 * 400 * (1 - 0.54)) < 1e-9, "the expected loss costs 0.54 of its price")
	assert.ok(Math.abs(ahead.score({ ...outcome, lossCap: 300 }) - even.score({ ...outcome, lossCap: 300 }) - defense * 300 * (1 - 0.54)) < 1e-9, "capped loss too")
	assert.equal(ahead.score({ ...outcome, exposed: 0 }), even.score({ ...outcome, exposed: 0 }), "no exposure: same score")
	assert.equal(ahead.sureLoss(100), even.sureLoss(100), "poison and my own shots on me keep the full price")
	assert.equal(ahead.expectedLoss(400, 0.5), even.expectedLoss(400, 0.5), "my simulated life does not change")
	assert.match(ahead.name, /, lead x0\.54$/)
	assert.doesNotMatch(even.name, /lead/)
	assert.equal(objectiveOf(DEFAULT_PLAN_WEIGHTS, undefined, undefined, undefined, 1.7).score(outcome), even.score(outcome), "out of bounds: 1")
})
