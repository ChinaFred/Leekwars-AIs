import assert from "node:assert/strict"
import test from "node:test"
import { installGlobals } from "./helpers/turn-world.mjs"

// Manche Éleveur du tournoi d'IA (23 décembre 2026, série de 20h) : dans 13 défaites sur 14, notre premier mort ouvrait la défaite, le mage
// (le moins de PV des quatre) 9 fois. Au tour 1, la lecture des deux camps désigne le plus fragile : il se garde, les autres le soignent et
// le protègent (soin d'allié au moins normal).
installGlobals()
const { readTeams, readingWeights, turnDamageOn } = await import("../dist/Team/TeamReading.js")

const gun = { cost: 4, maxUses: 3, features: [{ type: Effect.DAMAGE, minValue: 100, maxValue: 100 }] }
const toxin = { cost: 5, cooldown: 2, features: [{ type: Effect.POISON, minValue: 50, maxValue: 50 }] }
const leek = (id, life, extra = {}) => ({
	id, name: `leek ${id}`, life, maxLife: life, tp: 17, strength: 100, magic: 0, absoluteShield: 0, relativeShield: 0, summoned: false,
	weapons: [gun], chips: [toxin], ...extra
})
// Gabarits de la manche : frappeur 2 231 PV, tank 2 617, mage 2 017, soigneur 2 305.
const ours = [leek(1, 2231), leek(2, 2617), leek(3, 2017), leek(4, 2305)]
const theirs = [leek(11, 2231), leek(12, 2617), leek(13, 2017), leek(14, 2305)]

test("team reading: an enemy's turn damage fills its TP by damage per TP, shields deducted", () => {
	// 3 tirs à 200 (12 PT), puis la puce à recharge (5 PT) : 600 + 50.
	assert.equal(turnDamageOn(theirs[0], ours[0]), 650)
	assert.equal(turnDamageOn(theirs[0], leek(5, 2000, { absoluteShield: 50, relativeShield: 10 })), 3 * (200 * 0.9 - 50) + 50)
})

test("team reading: the mage is the fragile one; he guards himself, the others heal and protect allies", () => {
	const reading = readTeams(ours, theirs)
	assert.equal(reading.fragileId, 3)
	const hitter = { attack: 1, kill: 1, defense: 1, shield: 0, selfHeal: 0.5, allyHeal: 0, allyBoost: 0, progress: 1, survival: 1 }
	assert.deepEqual(readingWeights(hitter, 3, reading), { defense: 1.5, survival: 2 })
	assert.deepEqual(readingWeights(hitter, 1, reading), { allyHeal: 1 })
	assert.deepEqual(readingWeights({ ...hitter, allyHeal: 2 }, 4, reading), { allyHeal: 2 }, "a healer keeps his higher weight")
})

test("team reading: no fragile when lives are close, or with fewer than three of ours", () => {
	assert.equal(readTeams([leek(1, 2300), leek(2, 2400), leek(3, 2250)], theirs).fragileId, null)
	assert.equal(readTeams(ours.slice(2, 4), theirs).fragileId, null)
	assert.deepEqual(readingWeights({ allyHeal: 0 }, 1, { turns: new Map(), fragileId: null }), {})
})
