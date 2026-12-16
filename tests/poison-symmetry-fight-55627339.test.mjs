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
// Arme de zone tirée sur une case voisine (16 décembre 2026) : au tour simulé 3, deux grenades sur une case voisine de Prof2science (643 de
// dégâts sous Stéroïde) font passer la chaîne de l'antidote devant (528,5 contre 515,6), alors que la tentative de victoire reste la
// meilleure étape du tour (469,9 contre 401,5) et reste au faisceau. Le score seul tranche ; le combat réel avait gagné à ce tour.
test("fight 55627339, turn 4 of GrosPoivreau: the uncertain win is the best step of the turn and stays in the beam", () => {
	const lines = journalTurn("55627339", "GrosPoivreau", 4, { 1: "216>216 - summon:iced_bulb@182" })
	const chosen = chosenOf(lines)
	const attempt = lines.find((line) => /^\[Book\] beam [-\d.]+: \[[^\]]* win 0\.\d+/.test(line))
	assert.ok(attempt !== undefined, lines.join("\n"))
	const stepScore = (text) => Number(/ s (-?[\d.]+)(?: win| lethal| poison|\])/.exec(text)[1])
	assert.ok(stepScore(attempt) > stepScore(chosen), `${attempt}\n${chosen}`)
	assert.match(lines.find((line) => line.startsWith("[Book] beam ")), /grenade_launcher\*/, chosen)
})
