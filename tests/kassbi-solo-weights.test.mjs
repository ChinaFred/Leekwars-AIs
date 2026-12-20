// Poids de Kassbi en solo (décision de l'éleveur du 16 décembre 2026) : soin de soi accessoire et survie téméraire.
// Rejeu des 7 combats contre le tank soigneur Pomdeter : dégâts prévus par tour 141 -> 170 ; 12 solos gagnés : 301 -> 313.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { SELF_HEAL, SURVIVAL } from "../dist/Classes/Plannification/WeightLevels.js"

test("Kassbi book heals less and risks more in solo fights", () => {
	const source = readFileSync(new URL("../src/Main/Kassbi_Book.ts", import.meta.url), "utf8")
	assert.match(source, /\.when\(SITUATION\.solo, \{ selfHeal: SELF_HEAL\.accessoire, survival: SURVIVAL\.temeraire \}\)/)
	assert.equal(SELF_HEAL.accessoire, 0.5)
	assert.equal(SURVIVAL.temeraire, 0.5)
})

// Décision de l'éleveur (20 décembre 2026) : en solo, sous un gros bouclier ennemi, un PV perdu vaut de nouveau un point de dégât. Rejeu sous la
// limite d'opérations : contre LeekWaled, le saut au contact sous 204 de bouclier (280 dégâts, 938 de danger) devient une attente (danger 250).
test("Kassbi book prices danger normally in solo against a freshly shielded enemy", () => {
	const source = readFileSync(new URL("../src/Main/Kassbi_Book.ts", import.meta.url), "utf8")
	assert.match(source, /\.when\(\[SITUATION\.solo, SITUATION\.protege\], \{ defense: DEFENSE\.normal \}\)/)
})
