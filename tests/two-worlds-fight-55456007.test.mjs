import assert from "node:assert/strict"
import test from "node:test"
import { chosenOf, journalTurn } from "./helpers/journal-turn.mjs"

// Fiche 181, non-régression (deux mondes au tour simulé suivant, voir `two-worlds-fight-55452112`). Combat 55456007 (classé, version 33,
// 151eb40, GrosPoivreau en équipe), tour 3 : rockfall* après le saut (235 dégâts) reste joué, comme depuis la fiche 176 ; stalactite +
// rockfall (632 dégâts, tour joué mortel à 0,39) reste écarté : la garde létale du tour joué ne change pas.
test("fight 55456007, turn 3 of GrosPoivreau: the played turn keeps its choice, the lethal dive stays out (fiche 181, non-regression)", () => {
	const lines = journalTurn("55456007", "GrosPoivreau", 3)
	const chosen = chosenOf(lines)
	assert.match(chosen, /^\[Book\] chosen: \[27>7 rockfall\* leap:jump@43>27 dmg 235\.4 /, chosen)
	const unchosen = lines.find((line) => line.startsWith("[Book] unchosen")) ?? ""
	assert.match(unchosen, /\[45>27 stalactite\+rockfall dmg 632\.3 .* lethal 0\.39\] reason: .*; lethal, death chance/, unchosen)
})
