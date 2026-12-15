// Poids de défense de Kassbi (décision de l'éleveur du 15 décembre 2026) : « léger », un PV perdu vaut un demi-point de dégât.
// Rejeu de ses 49 combats du 15 décembre au soir : tours sans tir 52 % -> 47 %, dégâts prévus par tour 161 -> 171, autant de tours mortels.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { DEFENSE } from "../dist/Classes/Plannification/WeightLevels.js"

test("Kassbi book declares the light defense weight outside special modes", () => {
	const source = readFileSync(new URL("../src/Main/Kassbi_Book.ts", import.meta.url), "utf8")
	const profile = /const leekProfile = new LeekProfile\(\{([\s\S]*?)\}\)/.exec(source)
	assert.notEqual(profile, null)
	assert.match(profile[1], /\bdefense: DEFENSE\.leger,/)
	assert.equal(DEFENSE.leger, 0.5)
})
