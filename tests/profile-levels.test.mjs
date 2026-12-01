import assert from "node:assert/strict"
import test from "node:test"

import { BULB_WEIGHTS, DEFAULT_PLAN_WEIGHTS } from "../dist/Classes/Plannification/BookObjective.js"
import { declaredProfile, declaredWeights } from "./helpers/declared-profile.mjs"

// Fiche 310 : les poids des profils s'écrivent par des niveaux nommés (`WeightLevels.ts`), sans changer aucune valeur. Les valeurs
// ci-dessous sont celles d'avant la fiche, en dur : en changer une est un choix de stratégie, à faire dans un commit qui met ce test à jour.
const levels = await import("../dist/Classes/Plannification/WeightLevels.js").catch(() => ({}))
const LEVEL_NAMES = ["ATTACK", "KILL", "DEFENSE", "SHIELD", "SELF_HEAL", "ALLY_HEAL", "ALLY_BOOST", "PROGRESS", "SURVIVAL"]
const KASSBI = { attack: 1, kill: 0.5, defense: 1, shield: 0, selfHeal: 0.5, allyHeal: 0.5, allyBoost: 0.5, progress: 1.25, survival: 1 }
const POIREAUTECTEUR = { ...KASSBI, selfHeal: 2, allyHeal: 2 }
// Fiche 132 : survie des bulbes 0 -> 1 (`SURVIVAL.important`) : leur mort coûte ce qu'ils valent encore × le risque d'en mourir.
const BULB = { attack: 0.4, kill: 0.2, defense: 0, shield: 0, selfHeal: 0, allyHeal: 2, allyBoost: 1.5, progress: 1.25, survival: 1 }
const MAIN_PROFILES = [
	["src/Main/Kassbi_Book.ts", KASSBI], ["src/Main/Kassbi_Subordinate.ts", KASSBI], ["src/Main/Poireautecteur_Book.ts", POIREAUTECTEUR]
]

test("weight levels: one named set per weight, each level a finite number >= 0; the breeder's example kamikaze 0, important 1", () => {
	for (const name of LEVEL_NAMES) {
		const set = levels[name]
		assert.ok(set !== undefined && Object.keys(set).length > 0, `${name} : aucun niveau nommé`)
		for (const [level, value] of Object.entries(set)) {
			assert.ok(typeof value === "number" && Number.isFinite(value) && value >= 0, `${name}.${level} = ${value}`)
		}
	}
	assert.equal(levels.SURVIVAL?.kamikaze, 0)
	assert.equal(levels.SURVIVAL?.important, 1)
	// Chaque valeur employée par un profil du dépôt a son niveau nommé, dans le groupe de son poids.
	const keys = Object.keys(DEFAULT_PLAN_WEIGHTS)
	for (const profile of [KASSBI, POIREAUTECTEUR, BULB]) {
		for (const [key, value] of Object.entries(profile)) {
			const name = LEVEL_NAMES[keys.indexOf(key)]
			assert.ok(Object.values(levels[name] ?? {}).includes(value), `${key} ${value} : aucun niveau de ${name}`)
		}
	}
})

test("declared profiles keep their values: Kassbi, its subordinate, Poireautecteur, the default and the bulbs", () => {
	assert.deepEqual({ ...DEFAULT_PLAN_WEIGHTS }, KASSBI)
	assert.deepEqual({ ...BULB_WEIGHTS }, BULB)
	for (const [file, expected] of MAIN_PROFILES) assert.deepEqual(declaredWeights(file, levels), expected, file)
})

test("declared profiles write named levels only, one per weight, in the order of the default weights", () => {
	for (const [file] of MAIN_PROFILES) {
		const profile = declaredProfile(file)
		assert.deepEqual(Object.keys(profile), Object.keys(DEFAULT_PLAN_WEIGHTS), file)
		for (const [key, text] of Object.entries(profile)) {
			const expected = LEVEL_NAMES[Object.keys(DEFAULT_PLAN_WEIGHTS).indexOf(key)]
			assert.match(text, new RegExp(`^${expected}\\.\\w+$`), `${file} : ${key} s'écrit ${text}, pas un niveau de ${expected}`)
		}
	}
})
