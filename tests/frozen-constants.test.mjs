import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

// Valeurs figées en dur (jamais lues dans le code) : changer l'une d'elles est un choix de stratégie, à faire dans un commit qui
// met aussi ce test à jour. Fiche 07 du plan de refactoring.

installGlobals()
const kassbi = await import("../dist/Main/Kassbi_Book.js")
const subordinate = await import("../dist/Main/Kassbi_Subordinate.js")
const poireautecteur = await import("../dist/Main/Poireautecteur_Book.js")
const { BULB_SURVIVAL, DECOY_SHARE, FIGHT_ONGOING, SUMMON_HORIZON, summonValue } = await import("../dist/Classes/Plannification/BookSummonValue.js")
const { assessStance } = await import("../dist/Classes/Context/EnemyBehavior.js")
const { electLeader } = await import("../dist/Team/TeamRoles.js")
const { allyTurnDamage } = await import("../dist/Classes/Plannification/AllySupport.js")
const { OPS_BUDGET } = await import("../dist/Toolbox/Budgets.js")

const profileLine = (entry) => {
	makeTurnWorld({ turnNumber: 4 })
	const lines = captureLines(entry.turn)
	// La ligne porte ensuite « : depth …, work units … » (variable) : on ne compare que les poids.
	return lines.find((text) => text.startsWith("[Book] profile weights"))?.split(": ")[0]
}
const KASSBI_PROFILE = "[Book] profile weights attack 1, kill 0.5, defense 1, shield 0, selfHeal 0.5, allyHeal 0.5, allyBoost 0.5, progress 1.25, survival 1"

// Profils de référence des tests (`helpers/reference-profiles.mjs`), pas ceux que règle l'éleveur : le journal porte bien les poids chargés.
test("profile weights (test reference): Kassbi and its subordinate play the fighter profile", () => {
	assert.equal(profileLine(kassbi), KASSBI_PROFILE)
	assert.equal(profileLine(subordinate), KASSBI_PROFILE)
})

test("profile weights (test reference): Poireautecteur heals at 2, the rest as Kassbi", () => {
	assert.equal(profileLine(poireautecteur), KASSBI_PROFILE.replace("selfHeal 0.5, allyHeal 0.5", "selfHeal 2, allyHeal 2"))
})

// Fiche 171 : soin 0,48 → 0,75 (mesuré, `BookSummonValue.ts`) ; caillou 0,13 pour un modèle sans taux mesuré (`BULB_PEBBLE_USE`).
test("summon value: bulb behaviour rates heal 0.75, boost 0.33, pebble 0.13", () => {
	const value = summonValue(
		{ heal: 30, boost: 100, cover: 2, cycle: 3, pebble: 20 }, { attack: 1, selfHeal: 1 },
		{ missing: 1000, taken: 0, force: 0, boosted: false, damage: 100, hasBulb: false }
	)
	assert.ok(Math.abs(value.heal - 22.5) < 1e-9, `heal ${value.heal}`)
	assert.ok(Math.abs(value.boost - 66) < 1e-9, `boost ${value.boost}`)
	assert.ok(Math.abs(value.pebble - 2.6) < 1e-9, `pebble ${value.pebble}`)
})

// Fiche 124 : constantes de la valeur de l'invocation, groupées dans `BookSummonValue.ts` avec leur source.
test("summon value: bulb survival 1, 0.88, 0.63 x 4, 0.54; decoy share 0.058; horizon 4", () => {
	assert.deepEqual([...BULB_SURVIVAL], [1, 0.88, 0.63, 0.63, 0.63, 0.63, 0.54])
	assert.equal(DECOY_SHARE, 0.058)
	assert.equal(SUMMON_HORIZON, 4)
})

test("next summon: the fight goes on r turns later with 1, 0.94, 0.88, ... 0.29 (20 turns)", () => {
	assert.deepEqual([...FIGHT_ONGOING], [1, 0.94, 0.88, 0.82, 0.76, 0.71, 0.67, 0.62, 0.58, 0.54, 0.5, 0.47, 0.44, 0.42, 0.4, 0.38, 0.36, 0.34, 0.32, 0.31, 0.29])
})

const turnRecord = (turn, over = {}) => ({
	turn, distanceDelta: 0, fled: false, approached: false, damage: 0, attacked: false, healedLife: 0, healed: false, shielded: false, ...over
})

test("stance margin: a gap of 1/3 stays mixed, a gap of 3/7 is aggressive", () => {
	const third = assessStance([turnRecord(1, { attacked: true }), turnRecord(2, { attacked: true }), turnRecord(3, { fled: true })])
	assert.equal(third.stance, "mixed")
	assert.ok(Math.abs(third.score - 1 / 3) < 1e-9)
	const both = { attacked: true, approached: true }
	const more = assessStance([turnRecord(1, both), turnRecord(2, both), turnRecord(3, { attacked: true }), turnRecord(4, { fled: true }), turnRecord(5, { healed: true })])
	assert.ok(Math.abs(more.score - 3 / 7) < 1e-9)
	assert.equal(more.stance, "aggressive")
})

test("stance window: only the 5 last of 7 recorded turns count", () => {
	const records = Array.from({ length: 7 }, (_, index) => turnRecord(index + 1, { attacked: true }))
	assert.equal(assessStance(records).turns, 5)
})

test("leader election: Kassbi wins by name even with a larger id than another leek", () => {
	const members = [
		{ id: 3, name: "Poireautecteur", alive: true, summon: false, ours: true },
		{ id: 8, name: "Kassbi", alive: true, summon: false, ours: true }
	]
	assert.equal(electLeader(members), 8)
})

test("ally critical factor: 500 agility adds 15 % to a 200 damage turn", () => {
	const gun = { id: 91, name: "gun", cost: 5, minRange: 1, maxRange: 7, needsLos: false, maxUses: -1, features: [{ type: 1, minValue: 40, maxValue: 60 }] }
	const ally = { id: 4, name: "Sub", weapons: [gun], chips: [] }
	// 2 tirs de 50, force 100 : 200 ; critique : 1 + 0,3 x 500 / 1000 = 1,15.
	assert.ok(Math.abs(allyTurnDamage(ally, 100, 10, 500) - 230) < 1e-9)
})

// Décision de l'éleveur (30 novembre 2026) : un test ne fait pas évoluer le repli gelé.
test("next turn budget: the share of the next-turn computation is 0.05", () => {
	assert.equal(OPS_BUDGET.NEXT_TURN, 0.05)
})
