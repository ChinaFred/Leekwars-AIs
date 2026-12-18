import assert from "node:assert/strict"
import test from "node:test"
import { bestChain, chosenOf, journalTurn } from "./helpers/journal-turn.mjs"

// Fiche 181 (deux mondes au tour simulé suivant, voir `two-worlds-fight-55452112`). Combat 55452080 (classé, version 33, 151eb40, GrosPoivreau
// seul), tour 4 : le combat a joué destroyer + rockfall depuis la case 183 (enchaînement 1 003,3). Sur la vie moyenne, un nœud axe + axe
// gagnant au tour simulé 2 (714,6) gardait sa place au niveau 2 et rockfall + régénération était joué (953,9 ; fiche 180 : non corrigé).
// Son tour simulé 2, mortel dans le monde où l'ennemi touche, le fait reculer : la ligne de la case 183 est développée au niveau 3.
// Fiche 188 : cette ligne (993,7) devait sa tête à la victoire sûre prévue au tour simulé 3 (904,4) ; elle n'y compte plus qu'à c_2 = 0,49
// (part réalisée mesurée) et sort du faisceau. Les mêmes tirs restent joués depuis 288, finis sur la case 184 sans danger (étape 548,6
// contre 436,4 sur 183, danger 203,2 ; enchaînement 835,8). Courbe de mort recalée (18 décembre 2026) : le tour simulé 2 mortel de la ligne
// de 183 paie une chance plus basse ; les mêmes tirs finissent sur 183 (danger 203,2) au lieu de 184.
test("fight 55452080, turn 4 of GrosPoivreau: destroyer + rockfall is played again, ending on cell 183 (fiche 181, fiche 188)", () => {
	const lines = journalTurn("55452080", "GrosPoivreau", 4)
	const chosen = chosenOf(lines)
	assert.match(chosen, /^\[Book\] chosen: \[288>183 destroyer\+rockfall dmg 418\.7 heal 12\.6 danger 203\.17/, chosen)
	// Fiche 183 : 1 003,3 → 993,7, seule la prochaine invocation au-delà de l'horizon change (39,9 → 30,2 : contact du bulbe à venir mesuré).
	assert.ok(bestChain(lines) >= 835, `best chain ${bestChain(lines)}`)
})
