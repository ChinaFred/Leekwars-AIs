// Poids d'Opioleek : défense « légère » et survie « téméraire ». Avec une défense « normale » et une survie « importante », ce poireau de
// 525 PV jugeait presque toute case de tir trop chère et passait ses tours caché à se soigner (combat 56273051 contre TheCésar, tours 6 et
// 7 : un Bandage et 14 PT inutilisés).
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { ALLY_BOOST, ALLY_HEAL, DEFENSE, SURVIVAL } from "../dist/Classes/Plannification/WeightLevels.js"

test("Opioleek declares the light defense and bold survival weights", () => {
	assert.equal(DEFENSE.leger, 0.5)
	assert.equal(SURVIVAL.temeraire, 0.5)
	const source = readFileSync(new URL("../src/Main/Opioleek_Book.ts", import.meta.url), "utf8")
	assert.match(source, /\n\tdefense: DEFENSE\.leger,\n/)
	assert.match(source, /\n\tsurvival: SURVIVAL\.temeraire\n\}\)/)
})

// En équipe, Opioleek soutient ses alliés (demande de l'éleveur du 1er janvier 2027) : soin et boost d'allié « accessoire » dans la situation
// d'équipe, « indifférent » ailleurs. Rejeu des 30 combats d'équipe du 31 décembre au 1er janvier : tours avec un soutien d'allié 16 -> 134
// sur 198, tours sans puce ni tir 57 -> 11, dégâts prévus -2 %.
test("Opioleek supports his allies in team fights only (allyHeal and allyBoost accessoire)", async () => {
	assert.equal(ALLY_HEAL.accessoire, 0.5)
	assert.equal(ALLY_BOOST.accessoire, 0.5)
	const source = readFileSync(new URL("../src/Main/Opioleek_Book.ts", import.meta.url), "utf8")
	assert.match(source, /\n\tallyHeal: ALLY_HEAL\.indifferent,\n\tallyBoost: ALLY_BOOST\.indifferent,\n/)
	assert.match(source, /\.when\(SITUATION\.equipe, \{ survival: SURVIVAL\.temeraire, allyHeal: ALLY_HEAL\.accessoire, allyBoost: ALLY_BOOST\.accessoire \}\)/)
})
