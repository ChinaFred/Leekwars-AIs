import assert from "node:assert/strict"
import test from "node:test"
import { campPassiveScale, evenPassiveFactor, leadScale } from "../dist/Classes/Plannification/BookLead.js"
import { StagnationTracker } from "../dist/Classes/Context/StagnationTracker.js"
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

// Avance passive. Combat 55716182 (nul) : Poireaujectile, 209 PV sur 209, attend 55 tours à 9 cases de LeekBastion à moins du tiers de sa vie ;
// approcher coûtait 45,6 de perte attendue sans tir dans les trois tours simulés. En avance, ce prix fond avec les tours sans dégât infligé.
test("passive lead: ahead, the price melts with the turns without damage dealt; at equal shares or behind, nothing changes", () => {
	const me = { life: 209, maxLife: 209 }
	assert.equal(leadScale(me, [enemy(320, 1000)], 1), 0.32, "up to 2 passive turns: the lead alone")
	assert.equal(leadScale(me, [enemy(320, 1000)], 0.5), 0.16, "3rd passive turn: half")
	assert.equal(leadScale(me, [enemy(320, 1000)], 0), 0, "4th passive turn: the expected loss is free, a lethal turn keeps its cost")
	assert.equal(leadScale({ life: 100, maxLife: 209 }, [enemy(900, 1000)], 0), 1, "behind: passivity changes nothing")
	assert.equal(leadScale(me, [enemy(320, 1000)], Number.NaN), 0.32)
	const free = objectiveOf(DEFAULT_PLAN_WEIGHTS, undefined, undefined, undefined, 0)
	const outcome = { damage: 0, heal: 0, shield: 0, exposed: 89.25, rate: 0.5, progress: 3, kills: false, won: false, tpSpent: 0, boostsCast: 0 }
	assert.equal(free.score(outcome), DEFAULT_PLAN_WEIGHTS.progress * 3, "the walk is worth its progress")
	assert.ok(objectiveOf(DEFAULT_PLAN_WEIGHTS).score(outcome) < 0, "at full price the same walk loses")
})

// Égalité passive (16 décembre 2026). Combat 55936184 (nul) : Poireautecteur à 730 PV sur 757 contre Tottor à 646 sur 646, 0 dégât en 64 tours,
// 23 tours immobile à 8 cases. À vie à peu près égale, la passivité réduit aussi le prix de la perte attendue, mais à partir du 7e tour sans dégât
// (en avance : du 3e) ; au-delà de 1,25, rien ne change.
test("passive even life: at roughly equal life shares the price melts from the 7th passive turn; clearly behind, nothing changes", () => {
	assert.deepEqual([0, 3, 6, 7, 8, 20].map(evenPassiveFactor), [1, 1, 1, 0.5, 0, 0])
	assert.equal(evenPassiveFactor(Number.NaN), 1)
	const me = { life: 730, maxLife: 757 }
	const tottor = [enemy(646, 646)]
	assert.equal(leadScale(me, tottor, 0, 1), 1, "even life, up to 6 passive turns: full price, the lead's passivity does not apply")
	assert.equal(leadScale(me, tottor, 0, 0.5), 0.5, "7th passive turn: half")
	assert.equal(leadScale(me, tottor, 0, 0), 0, "8th passive turn: the expected loss is free")
	assert.equal(leadScale({ life: 800, maxLife: 1000 }, [enemy(1000, 1000)], 0, 0), 0, "1.25: still even")
	assert.equal(leadScale({ life: 790, maxLife: 1000 }, [enemy(1000, 1000)], 0, 0), 1, "beyond 1.25: behind, nothing changes")
	assert.equal(leadScale({ life: 209, maxLife: 209 }, [enemy(320, 1000)], 0.5, 1), 0.16, "ahead: the lead's passivity, not the even one")
})

// Camp passif. Guerre 55942558 : GrosPoivreau à 1 238 PV sur 1 238, son camp en tête, reste 8 tours sans un PT dépensé à 20 cases et plus des
// deux derniers ennemis ; avec des alliés vivants, ni l'avance ni l'égalité passive ne s'appliquaient.
test("passive camp: with living allies, the price melts after 3 dry turns when my camp is even or ahead; behind, nothing changes", () => {
	const camp = [{ life: 1238, maxLife: 1238 }, { life: 900, maxLife: 1500 }]
	const foes = [enemy(1832, 2143), enemy(1320, 1356)]
	assert.deepEqual([0, 3, 4, 5, 9].map((dry) => campPassiveScale(camp, foes, dry)), [1, 1, 0.5, 0, 0])
	assert.equal(campPassiveScale([{ life: 300, maxLife: 1238 }], [enemy(2000, 2143)], 9), 1, "my camp clearly behind: full price")
	assert.equal(campPassiveScale(camp, [{ ...enemy(500, 500), summoned: true, type: 2 }], 9), 1, "no living enemy leek")
	assert.equal(campPassiveScale(camp, foes, Number.NaN), 1)
})

test("dry turns: reset only by damage of my actions, never frozen by an approach or an enemy death", () => {
	const tracker = new StagnationTracker()
	tracker.observe(1, 5000, 20, 0, 4)
	tracker.observe(2, 4800, 18, 300, 4)
	assert.equal(tracker.dryTurns, 0)
	tracker.observe(3, 4800, 15, 0, 3)
	tracker.observe(4, 4800, 12, 0, 3)
	assert.equal(tracker.dryTurns, 2, "approach turns and an enemy death still count")
	assert.equal(tracker.passiveTurns, 0, "the passivity of the lead stays frozen")
	tracker.observe(5, 4800, 12, 0, 3, true)
	assert.equal(tracker.dryTurns, 0, "a healer who healed an ally is not dry")
})
