import assert from "node:assert/strict"
import test from "node:test"
import { chosenOf, journalTurn } from "./helpers/journal-turn.mjs"

// Fiche 181, non-régression (deux mondes au tour simulé suivant, voir `two-worlds-fight-55452112`). Combat 55456007 (classé, version 33,
// 151eb40, GrosPoivreau en équipe), tour 3 : rockfall* après le saut (235 dégâts) reste joué, comme depuis la fiche 176 ; stalactite +
// rockfall (632 dégâts, tour joué mortel) reste écarté : la garde létale du tour joué ne change pas. Courbe de mort recalée (18 décembre 2026) :
// les tours simulés suivants paient une chance plus basse ; le saut vers 45 et la stalactite (357 dégâts, danger 926, sans tour mortel) passent
// devant rockfall* (235).
test("fight 55456007, turn 3 of GrosPoivreau: the lethal dive stays out, the jump and stalactite are played (fiche 181, non-regression)", () => {
	const lines = journalTurn("55456007", "GrosPoivreau", 3)
	const chosen = chosenOf(lines)
	assert.match(chosen, /^\[Book\] chosen: \[45>10 stalactite leap:jump@61>45 dmg 356\.9 /, chosen)
	assert.doesNotMatch(chosen, / lethal /, chosen)
	const unchosen = lines.find((line) => line.startsWith("[Book] unchosen")) ?? ""
	assert.match(unchosen, /\[45>27 stalactite\+rockfall dmg 632\.3 .* lethal [0-9.]+\] reason: .*; lethal, death chance/, unchosen)
})
