import assert from "node:assert/strict"
import test from "node:test"
import { bestChain, chosenOf, journalTurn } from "./helpers/journal-turn.mjs"

// Fiche 181 (deux mondes au tour simulé suivant, voir `two-worlds-fight-55452112`). Combat 55452080 (classé, version 33, 151eb40, GrosPoivreau
// seul), tour 4 : le combat a joué destroyer + rockfall depuis la case 183 (enchaînement 1 003,3). Sur la vie moyenne, un nœud axe + axe
// gagnant au tour simulé 2 (714,6) gardait sa place au niveau 2 et rockfall + régénération était joué (953,9 ; fiche 180 : non corrigé).
// Son tour simulé 2, mortel dans le monde où l'ennemi touche, le fait reculer : la ligne de la case 183 est développée au niveau 3.
test("fight 55452080, turn 4 of GrosPoivreau: destroyer + rockfall from cell 183 is played again, its chain worth at least 993 (fiche 181)", () => {
	const lines = journalTurn("55452080", "GrosPoivreau", 4)
	const chosen = chosenOf(lines)
	assert.match(chosen, /^\[Book\] chosen: \[288>183 destroyer\+rockfall dmg 418\.7 /, chosen)
	// Fiche 183 : 1 003,3 → 993,7, seule la prochaine invocation au-delà de l'horizon change (39,9 → 30,2 : contact du bulbe à venir mesuré) ;
	// mêmes étapes, même faisceau, même choix.
	assert.ok(bestChain(lines) >= 993, `best chain ${bestChain(lines)}`)
})
