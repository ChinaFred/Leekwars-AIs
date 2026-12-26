// Ennemis qui me visent (idée de l'éleveur du 17 décembre 2026, guerre nulle 55968057) : en équipe et en guerre, la carte de danger ne compte
// qu'un ennemi dont je suis l'une des deux cibles les plus proches de mon camp.
import assert from "node:assert/strict"
import test from "node:test"

import { AIMED_RANK, aimingAt } from "../dist/Classes/Context/ThreatTargets.js"

const at = (id, x, y, extra = {}) => ({ id, life: 100, cell: { x, y }, summoned: false, ...extra })

test("an enemy counts only if I am among its two nearest targets of my camp", () => {
	assert.equal(AIMED_RANK, 2)
	const me = at(1, 0, 0)
	const camp = [me, at(2, 10, 0), at(3, 11, 0), at(4, 0, 10)]
	const near = at(100, 1, 0)
	const far = at(101, 12, 0)
	const between = at(102, 5, 5)
	assert.deepEqual(aimingAt(me, [near, far, between], camp).map((enemy) => enemy.id), [100, 102])
})

test("ties count for me; dead allies and summons are not targets; too few targets: every enemy counts", () => {
	const me = at(1, 0, 0)
	const enemy = at(100, 6, 0)
	assert.deepEqual(aimingAt(me, [enemy], [me, at(2, 12, 0), at(3, 6, 6)]).map((e) => e.id), [100], "tie with the second nearest")
	assert.deepEqual(aimingAt(me, [enemy], [me, at(2, 6, 1), at(3, 6, 2)]).length, 0)
	assert.deepEqual(aimingAt(me, [enemy], [me, at(2, 6, 1), at(3, 6, 2, { life: 0 })]).length, 1, "a dead ally is no target")
	assert.deepEqual(aimingAt(me, [enemy], [me, at(2, 6, 1), at(3, 6, 2, { summoned: true })]).length, 1, "a summon is no target")
	assert.deepEqual(aimingAt(me, [enemy], [me, at(2, 6, 1)]).length, 1, "one ally only: fewer targets than the rank")
})

// Tournoi d'IA, manche Guerre du 18 décembre 2026 : lue depuis ma seule case de départ, la règle laissait un frappeur avancer vers des ennemis
// que la carte ne comptait pas (mort au tour 11 en moyenne, contre 21). La même règle, lue case par case.
test("per cell: an enemy aims at me on a cell only if it is no farther than its second nearest target of my camp", async () => {
	const { aimLimits, aimsAt, aimingWithin } = await import("../dist/Classes/Context/ThreatTargets.js")
	const me = at(1, 0, 0)
	const camp = [me, at(2, 10, 0), at(3, 12, 0)]
	const enemy = at(100, 16, 0)
	const limits = aimLimits(me, [enemy], camp)
	assert.deepEqual(limits.get(100), { x: 16, y: 0, limit: 6 }, "second nearest ally (10,0) is 6 cells away")
	assert.equal(aimsAt(limits, 100, 0, 0), false, "from my cell, 16 cells away: two allies are nearer")
	assert.equal(aimsAt(limits, 100, 10, 1), false, "7 cells")
	assert.equal(aimsAt(limits, 100, 10, 0), true, "a tie counts for me, like aimingAt")
	assert.equal(aimsAt(limits, 100, 13, 0), true)
	assert.equal(aimsAt(limits, 999, 0, 0), true, "an enemy without an entry counts everywhere")
	// Ennemis préparés : ceux qui me visent sur au moins une case à ma portée du tour.
	assert.equal(aimingWithin(me, [enemy], limits, 9).length, 0, "16 - 9 = 7 > 6")
	assert.equal(aimingWithin(me, [enemy], limits, 10).length, 1)
	assert.equal(aimLimits(me, [enemy], [me, at(2, 10, 0)]), null, "fewer targets than the rank: every enemy counts everywhere")
	// Même réponse que la règle lue depuis ma case.
	for (const [x, y] of [[0, 0], [9, 0], [10, 0], [11, 3], [15, 0]]) {
		const here = at(1, x, y)
		assert.equal(aimsAt(aimLimits(here, [enemy], [here, ...camp.slice(1)]), 100, x, y), aimingAt(here, [enemy], [here, ...camp.slice(1)]).length === 1, `${x},${y}`)
	}
})

// Ennemis comptés en proportion des cœurs (demande de l'éleveur du 19 décembre 2026) : Poireaujectile (1 cœur) laissait 22 % de son budget
// à la carte de danger en combat d'éleveur. Un ennemi par cœur, au moins un, les poireaux avant les invocations, puis les plus proches.
test("cores cap: one enemy per core, leeks before summons, then the nearest", async () => {
	const { ENEMIES_PER_CORE, enemiesForBudget, nearestCounted } = await import("../dist/Classes/Context/ThreatTargets.js")
	assert.equal(ENEMIES_PER_CORE, 1)
	assert.equal(enemiesForBudget(1_000_000), 1)
	assert.equal(enemiesForBudget(500_000), 1, "at least one")
	assert.equal(enemiesForBudget(4_000_000), 4)
	assert.equal(enemiesForBudget(7_000_000), 7)
	assert.equal(enemiesForBudget(Number.NaN), Number.POSITIVE_INFINITY)
	const me = at(1, 0, 0)
	const bulb = at(100, 1, 0, { summoned: true })
	const near = at(101, 3, 0)
	const far = at(102, 9, 0)
	const hidden = { id: 103, life: 100, cell: null, summoned: false }
	const ids = (list) => list.map((enemy) => enemy.id)
	assert.deepEqual(ids(nearestCounted(me, [far, bulb, near, hidden], 1)), [101], "1 core: the nearest leek, not the nearer bulb")
	assert.deepEqual(ids(nearestCounted(me, [far, bulb, near, hidden], 2)), [102, 101], "order of the list kept")
	assert.deepEqual(ids(nearestCounted(me, [far, bulb, near, hidden], 3)), [102, 101, 103], "a leek without a cell before a bulb")
	assert.deepEqual(ids(nearestCounted(me, [far, bulb, near], 6)), [102, 100, 101], "6 cores and more: a farmer fight is untouched")
})

// Le plus fragile (décision de l'éleveur du 20 décembre 2026) : un ennemi qui peut toucher plusieurs de nos poireaux vise souvent celui qui a le
// moins de vie. PsyKeDiLeek (684 PV) mourait sur des cases annoncées « danger 0 », tué par un ennemi qui avait deux alliés plus près de lui.
test("the frailest: an enemy aims at me anywhere in its reach when I have the least life of the leeks it can reach", async () => {
	const { aimLimits, aimsAt, strikeReach } = await import("../dist/Classes/Context/ThreatTargets.js")
	const gun = { maxRange: 7 }
	const enemy = at(100, 16, 0, { mp: 5, weapons: [gun], chips: [] })
	assert.equal(strikeReach(enemy), 12, "5 MP + range 7")
	assert.equal(strikeReach(at(101, 0, 0, { mp: 5, weapons: [], chips: [{ maxRange: 9, features: [{ type: 3 }] }] })), 0, "a buff chip does not strike")
	assert.equal(strikeReach(at(101, 0, 0, { mp: 5, weapons: [], chips: [{ maxRange: 9, features: [{ type: 1 }] }] })), 14)
	const frail = at(1, 0, 0, { life: 300 })
	const sturdy = [at(2, 10, 0, { life: 1200 }), at(3, 12, 0, { life: 1100 })]
	const limits = aimLimits(frail, [enemy], [frail, ...sturdy])
	assert.equal(limits.get(100).limit, 12, "I am the frailest: its reach, not its second nearest target (6)")
	assert.equal(aimsAt(limits, 100, 4, 0), true, "12 cells away")
	assert.equal(aimsAt(limits, 100, 3, 0), false, "13 cells: out of its reach")
	const weaker = [at(2, 10, 0, { life: 200 }), at(3, 12, 0, { life: 1100 })]
	assert.equal(aimLimits(frail, [enemy], [frail, ...weaker]).get(100).limit, 6, "a frailer ally in its reach: the two nearest rule")
	const farWeaker = [at(2, 10, 0, { life: 1200 }), at(3, 12, 0, { life: 1100 }), at(4, 40, 0, { life: 100 })]
	assert.equal(aimLimits(frail, [enemy], [frail, ...farWeaker]).get(100).limit, 12, "a frailer ally out of its reach does not count")
})

// Manche Battle royale du tournoi d'IA (26 décembre 2026, 123 combats à 10 poireaux, 15 000 coups) : la victime d'un coup est l'un des 2 poireaux
// les plus proches du tireur 85 fois sur 100. La carte comptait les 9 adversaires sur chaque case et atteignait son plafond 96 fois sur 100.
test("battle royale: an enemy aims at me on a cell only where I would be one of its two nearest leeks, whatever my life", async () => {
	const { meleeAimLimits, aimsAt } = await import("../dist/Classes/Context/ThreatTargets.js")
	const a = at(100, 10, 0)
	const b = at(101, 12, 0)
	const c = at(102, 20, 0)
	const limits = meleeAimLimits([a, b, c])
	assert.deepEqual([limits.get(100), limits.get(101), limits.get(102)],
		[{ x: 10, y: 0, limit: 10 }, { x: 12, y: 0, limit: 8 }, { x: 20, y: 0, limit: 10 }], "distance to the second nearest of the OTHER leeks")
	assert.equal(aimsAt(limits, 101, 4, 0), true, "8 cells from b: a tie with its second nearest counts for me")
	assert.equal(aimsAt(limits, 101, 3, 0), false, "9 cells from b: two leeks are nearer")
	// Le plus fragile à sa portée ne compte pas en battle royale : aucune vie n'est lue (avant : un coup reçu faisait de moi la cible de tous).
	const hurt = meleeAimLimits([a, b, c].map((enemy) => ({ ...enemy, life: 5000 })))
	assert.deepEqual([...hurt.values()], [...limits.values()])
	// Un mort et une invocation ne sont pas des cibles ; une invocation ne vise pas son invocateur ; moins de 2 autres cibles : il me vise partout.
	assert.equal(meleeAimLimits([a, b, at(102, 20, 0, { life: 0 })]).has(100), false, "a dead leek is no target: one target left, no entry")
	const bulb = at(103, 11, 0, { summoned: true, summoner: { id: 100 } })
	const withBulb = meleeAimLimits([a, b, c, bulb])
	assert.deepEqual(withBulb.get(100), { x: 10, y: 0, limit: 10 }, "a bulb is no target")
	assert.deepEqual(withBulb.get(103), { x: 11, y: 0, limit: 9 }, "the bulb: b at 1, c at 9, its summoner left out")
	assert.equal(aimsAt(meleeAimLimits([a, b]), 100, 30, 0), true)
})
