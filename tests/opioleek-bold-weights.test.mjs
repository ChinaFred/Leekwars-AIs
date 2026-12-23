// Poids d'Opioleek : défense « légère » et survie « téméraire ». Avec une défense « normale » et une survie « importante », ce poireau de
// 525 PV jugeait presque toute case de tir trop chère et passait ses tours caché à se soigner (combat 56273051 contre TheCésar, tours 6 et
// 7 : un Bandage et 14 PT inutilisés).
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { DEFENSE, SURVIVAL } from "../dist/Classes/Plannification/WeightLevels.js"

test("Opioleek declares the light defense and bold survival weights", () => {
	assert.equal(DEFENSE.leger, 0.5)
	assert.equal(SURVIVAL.temeraire, 0.5)
	const source = readFileSync(new URL("../src/Main/Opioleek_Book.ts", import.meta.url), "utf8")
	assert.match(source, /\n\tdefense: DEFENSE\.leger,\n/)
	assert.match(source, /\n\tsurvival: SURVIVAL\.temeraire\n\}\)/)
})
