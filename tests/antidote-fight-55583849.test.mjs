import assert from "node:assert/strict"
import test from "node:test"
import { chosenOf, journalTurn } from "./helpers/journal-turn.mjs"

// Fiche 201. Combat 55583849 (version 41, GrosPoivreau seul contre PoirUwU et son bulbe), tour 2 : GrosPoivreau commence à 791 PV avec trois
// poisons de PoirUwU sur lui (334 au début de son tour 3, 216 au tour 4) et porte l'antidote (puce 110, prête : jamais lancée), que le livre ne
// proposait pas (`supportOf` refusait l'effet ANTIDOTE). Le combat : flash + iceberg sans marque létale, mort au tour 3 (477 de PoirUwU, 314 de
// poison). Fiche 196 : stalactite + soin depuis 497, encore sous le poison. L'antidote retire les 550 de poison posé (perte sûre évitée, créditée)
// et soigne : le tour le lance, sans marque létale, et plus aucun poison ne tombe avant son tour 3. Fiche 204 : l'antidote n'a plus de crédit à
// part (` cleanse 550.0` au journal) ; les étapes qui gardent le poison paient le tick qui tombe avant son tour 3 (334) et sont mortelles.
// Tour 1 : la version courante tire deux grenades sur une case voisine de PoirUwU (arme de zone visée à côté, 16 décembre 2026) au lieu
// d'Éboulement et Stéroïde ; le tour 2 part de l'état du combat.
test("fight 55583849, turn 2 of GrosPoivreau: the antidote is cast and takes off the 550 poison posed on him", () => {
	const lines = journalTurn("55583849", "GrosPoivreau", 2, { 1: "388>388 grenade_launcher*+grenade_launcher*" })
	const chosen = chosenOf(lines)
	assert.match(chosen, /^\[Book\] chosen: \[[^\]]* support:([a-z_]+\+)*antidote[ +\]]/, chosen)
	assert.doesNotMatch(chosen, / lethal | poison /, chosen)
})
