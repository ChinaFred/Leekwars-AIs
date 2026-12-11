import assert from "node:assert/strict"
import test from "node:test"
import { chosenOf, journalTurn } from "./helpers/journal-turn.mjs"

// Fiche 204. Combat 55627339 (version 43, GrosPoivreau et son bulbe contre Prof2science), tour 4 : GrosPoivreau commence à 737 PV sous trois
// poisons de Prof2science (402 au début de son tour 5, 271 au tour 6) ; le combat joue grenade_launcher + iceberg (victoire 0,48) et gagne à ce
// tour. Fiche 201 : iceberg + soin + antidote, crédité des 673 de poison à venir, passait devant la victoire, qui n'évitait ce poison sans
// crédit. Fiche 204 : le poison posé est une perte sûre de toute étape où il tombe (402 avant le tour 5, payés par le monde raté de la
// tentative : 0,52 × 402), l'antidote n'a plus de crédit à part ; la tentative de victoire passe devant. Tour 1 : la version courante ne lance
// plus Convoitise avant son bulbe (versions 44 et suivantes). Tour 3 (fiche 328) : son bulbe #2, qui lui retire 18 cases sur 59, n'est plus un
// mur à ses tours simulés : iceberg depuis 132 (fin en 60) au lieu de grenade_launcher en 62. Le reste du combat est rejoué.
test("fight 55627339, turn 4 of GrosPoivreau: the uncertain win passes before the antidote", () => {
	const lines = journalTurn("55627339", "GrosPoivreau", 4, { 1: "216>216 - summon:iced_bulb@182", 3: "132>60 iceberg* leap:jump@182>131" })
	const chosen = chosenOf(lines)
	assert.match(chosen, / win 0\.\d+/, chosen)
	assert.doesNotMatch(chosen, /antidote/, chosen)
})
