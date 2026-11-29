import assert from "node:assert/strict"
import test from "node:test"

globalThis.Color = { rgb: () => 0 }
globalThis.Debug = { log() {}, pause() {} }
globalThis.Effect = { DAMAGE: 1, HEAL: 2, ABSOLUTE_SHIELD: 3, RELATIVE_SHIELD: 4, POISON: 5, BUFF_STRENGTH: 6 }
globalThis.Fight = { turn: 1 }

const { shieldedCredit } = await import("../dist/Classes/Context/ShieldedDanger.js")
const { featureHits, planShots, poisonCandidate, toCandidate } = await import("../dist/Classes/Context/ShotPlan.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { buildThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { lethal, riskCost, shieldCredit } = await import("../dist/Classes/Plannification/TacticalScore.js")

/**
 * Moteur (`EffectDamage`, leek-wars-generator) : par COUP `d -= d x relatif / 100 + absolu`, plancher 0 ; le bouclier absolu est un
 * retrait fixe par coup, jamais consommé. Combat de test 989e826, tour 26 : la mitrailleuse de Rex fait 6 coups de 22 ; un Casque de 21
 * en annule presque tous (1 PV par coup au lieu de 22). L'ancien modèle `min(danger, A + danger x R / 100)` traitait A comme une réserve.
 */
test("shieldedCredit: a fixed removal per hit, not a reserve", () => {
	const part = (hits, extra = {}) => [{ enemyId: 2, damage: hits.reduce((a, b) => a + b, 0) + (extra.unshielded ?? 0), hits, ...extra }]
	// Mitrailleuse : 6 coups de 22 sous un Casque de 21 : 6 x 21 retirés (ancien modèle : 21).
	assert.equal(shieldedCredit(132, part([22, 22, 22, 22, 22, 22]), 21, 0), 126)
	// Un seul gros coup : A est retiré une fois, comme avant.
	assert.equal(shieldedCredit(40, part([40]), 10, 0), 10)
	// Petits coups annulés en entier (d <= A), le gros passe : min(d, A) par coup.
	assert.equal(shieldedCredit(60, part([50, 5, 5]), 10, 0), 20)
	// Relatif puis absolu sur le MÊME coup : 40 x 50 % = 20 retirés, plus 10 = 30 (jamais plus que le coup).
	assert.equal(shieldedCredit(40, part([40]), 10, 50), 30)
	assert.equal(shieldedCredit(8, part([8]), 10, 50), 8)
	// Poison : aucune réduction (EffectPoison / removeLife ne lisent pas les boucliers).
	assert.equal(shieldedCredit(70, part([20, 20], { unshielded: 30 }), 10, 0), 20)
	assert.equal(shieldedCredit(30, part([], { unshielded: 30 }), 50, 100), 0)
})

test("shieldedCredit: no detail keeps the old single-block formula, exactly", () => {
	for (const [danger, absolute, relative] of [[132, 21, 0], [30.1, 40, 0], [400, 30, 25], [10, 25, 0], [0, 5, 5], [57.3, 11.7, 12.5]]) {
		const old = Math.min(danger, absolute + danger * relative / 100)
		assert.equal(shieldedCredit(danger, undefined, absolute, relative), old)
		assert.equal(shieldedCredit(danger, [], absolute, relative), old)
		assert.equal(shieldedCredit(danger, [{ enemyId: 2, damage: danger }], absolute, relative), old, "a part without hits is not detailed")
	}
})

test("shieldedCredit: excluded enemies, parts without hits and the remainder (chest) are handled apart", () => {
	const parts = [
		{ enemyId: 2, damage: 24, hits: [8, 8, 8] },
		{ enemyId: 3, damage: 100, hits: [100] },
		{ enemyId: 4, damage: 30 } // sans coups connus : reste en un bloc
	]
	// Ennemi 3 mort : `danger` est celui sans lui (24 + 30 + coffre 1000).
	assert.equal(shieldedCredit(24 + 30 + 1000, parts, 10, 0, [3]), 24 + 10 + 0, "3 x 8 absorbed, the 1030 rest as one block: 10")
	// Aucun exclu : l'ennemi 3 compte (un coup de 100, A une fois).
	assert.equal(shieldedCredit(24 + 100 + 30, parts, 10, 0), 24 + 10 + 10)
})

test("planShots: hits per feature of every shot and cast, poison apart; they add up to the damage", () => {
	const gun = { name: "gun", cost: 3, minRange: 1, maxRange: 8, maxUses: -1, features: [{ type: 1, minValue: 12, maxValue: 12 }] }
	const twin = { name: "twin", cost: 4, minRange: 1, maxRange: 8, maxUses: 1, cooldown: 1, currentCooldown: 0,
		features: [{ type: 1, minValue: 10, maxValue: 10 }, { type: 1, minValue: 20, maxValue: 20 }] }
	const venom = { name: "venom", cost: 3, minRange: 1, maxRange: 8, maxUses: 1, cooldown: 1, currentCooldown: 0,
		features: [{ type: 5, minValue: 15, maxValue: 15, turns: 3 }] }
	assert.deepEqual(featureHits(toCandidate(twin, true, 50)), [15, 30], "each DAMAGE feature scaled by strength 50 %")
	assert.equal(featureHits(poisonCandidate(venom, 0)), null, "pure poison: no hit a shield reduces")
	const plan = planShots(10, toCandidate(gun, false, 0), [toCandidate(twin, true, 0), poisonCandidate(venom, 100)])
	assert.equal(plan.hits.length + (plan.unshielded > 0 ? 1 : 0), plan.weaponShots + (plan.chips.includes(twin) ? 2 : 0) + (plan.chips.includes(venom) ? 1 : 0))
	assert.ok(Math.abs(plan.hits.reduce((a, b) => a + b, 0) + plan.unshielded - plan.damage) < 1e-9, "Σ hits + unshielded = damage")
	assert.ok(plan.chips.includes(venom) && plan.unshielded === 90, "venom 15 x 3 turns x (1 + magic 100 %) = 90, unshielded")
})

test("threat map: the breakdown carries the hits of the enemy's best plan", () => {
	const cells = new Map()
	for (let x = 0; x < 20; x++) for (let y = 0; y < 20; y++) cells.set(`${x},${y}`, { id: y * 20 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const entity = (id, x, y, extra = {}) => {
		const cell = cells.get(`${x},${y}`)
		const e = { id, name: `e${id}`, level: 10, life: 100, maxLife: 100, mp: 0, tp: 10, strength: 0, weapon: null, weapons: [], chips: [], effects: [],
			launchedEffects: [], cell, ...extra }
		cell.entity = e
		return e
	}
	const me = entity(1, 10, 10)
	const gun = { id: 1, name: "gun", cost: 3, minRange: 1, maxRange: 8, needsLos: false, features: [{ type: 1, minValue: 15, maxValue: 15 }] }
	const venom = { id: 10, name: "venom", cost: 4, cooldown: 1, currentCooldown: 0, minRange: 1, maxRange: 8, needsLos: false,
		features: [{ type: 5, minValue: 15, maxValue: 20, turns: 3 }] }
	const foe = entity(2, 7, 10, { weapon: gun })
	const map = buildThreatMap(me, computeReachableCells(me, 0, 1), [{ id: 2, name: "e2", strength: 0, tp: 10, weapon: gun, chips: [venom],
		reachable: computeReachableCells(foe, 0, 1, { ignoreEntityId: me.id }) }], 1)
	const [part] = map.breakdownAt(me.cell)
	// 10 PT : Venin (4 PT, 17,5 x 3 = 52,5 de poison) + 2 tirs de 15 = 82,5 (3 tirs seuls : 45).
	assert.equal(part.damage, 82.5)
	assert.deepEqual([...part.hits], [15, 15])
	assert.equal(part.unshielded, 52.5)
	assert.equal(map.dangerAt(me.cell), 82.5)
})

test("riskCost and lethal read the exposure after my protection hit by hit", () => {
	const me = { life: 40, maxLife: 100 }
	const protection = { chips: [], cost: 2, heal: 0, absolute: 10, relative: 0 }
	const small = [{ enemyId: 2, damage: 50, hits: [10, 10, 10, 10, 10] }]
	const big = [{ enemyId: 2, damage: 50, hits: [50] }]
	assert.equal(shieldCredit(protection, 50, small), 50)
	assert.equal(shieldCredit(protection, 50, big), 10)
	assert.equal(shieldCredit(protection, 50), 10, "no detail: the old single block")
	assert.equal(riskCost(me, 0.5, protection, 50, false, 1, small), 0, "everything absorbed: no risk")
	assert.equal(riskCost(me, 0.5, protection, 50, false, 1, big), 0.5 * 40 + 1000 + 0, "40 exposed reaches my 40 life: lethal")
	assert.equal(lethal(me, protection, 50, 1, small), false)
	assert.equal(lethal(me, protection, 50, 1, big), true)
	assert.equal(shieldCredit({ ...protection, absolute: 0 }, 50, small), 0, "no shield: nothing is read")
})
