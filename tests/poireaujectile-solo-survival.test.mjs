// Survie de Poireaujectile en solo (décision de l'éleveur du 21 décembre 2026) : téméraire, pour tirer à la Mitrailleuse au lieu de rester
// à portée d'Étincelle contre un poireau de son niveau qui avance.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { SURVIVAL } from "../dist/Classes/Plannification/WeightLevels.js"

test("Poireaujectile book risks more in solo fights", () => {
	const source = readFileSync(new URL("../src/Main/Poireaujectile_Book.ts", import.meta.url), "utf8")
	assert.match(source, /\.when\(SITUATION\.solo, \{ survival: SURVIVAL\.temeraire \}\)/)
	assert.equal(SURVIVAL.temeraire, 0.5)
})
