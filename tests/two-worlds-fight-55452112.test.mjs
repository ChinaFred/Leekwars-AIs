import assert from "node:assert/strict"
import test from "node:test"
import { chosenOf, journalTurn } from "./helpers/journal-turn.mjs"

// Fiche 181. Le tour simulé qui suit une phase adverse juge sa mort sur deux mondes : l'ennemi touche (chance : perte attendue / (0,713 ×
// exposition)) et me prend 0,713 × l'exposition, ou ne touche pas ; avant, sur la vie moyenne (perte attendue, fiche 176). Combat 55452112
// (classé, version 33, 151eb40, Kassbi et son allié Poireautecteur), tour 2 : le combat a joué la protéine sur l'allié. Sur la vie moyenne,
// Kassbi plongeait au contact (stalactite + flash*, 373 dégâts, danger 1 027 ; enchaînement 135,3) : son tour simulé 2 y était jugé sûr.
// Dans le monde où l'ennemi touche, ce tour est mortel ; pesé par la chance de ce monde, son coût de mort (≈ 379) fait repasser le plongeon
// derrière la protéine (enchaînement 7,7). Fiche 185 : au tour 1, la cible du plongeon du tour simulé 2 (flash + stalactite sur #3, qui
// n'est pas le dernier ennemi) n'est plus comptée tuée, l'étape vaut sa chance (P 0,31 ; 176,0 -> 57,3) : le tour 1 saute sans invoquer
// (enchaînement 59,8 ; le combat : saut + puny_bulb, 425,0 en la comptant tuée), l'invocation passe au tour simulé 2. Fiche 193 : la prime de
// #3, poireau qui n'est pas le dernier, prend la base mesurée (434 + 0,19 × sa part du danger de nos cases) ; le tour 1 rejoue le combat (saut
// + puny_bulb, enchaînement 229,1). Part devant (8 décembre 2026, `LossShare.ts`) : le plongeon du tour simulé 2, devant Poireautecteur, vaut
// −43,6 au lieu de +46,7 (perte attendue plus chère devant) et le tour 1 saute de nouveau sans invoquer (59,8) : choix attendu du tour 1
// (`changed`). Le tour 2 part de l'état du combat (bulbe invoqué au tour 1).
test("fight 55452112, turn 2 of Kassbi: the dive is lethal in the world where the enemy hits, the protein on the ally is played (fiche 181)", () => {
	const lines = journalTurn("55452112", "Kassbi", 2, { 1: "427>427 - leap:jump@355>409" })
	const chosen = chosenOf(lines)
	assert.match(chosen, /^\[Book\] chosen: \[459>459 - ally boost:protein>#1 .* dmg 0\.0 /, chosen)
	const unchosen = lines.find((line) => line.startsWith("[Book] unchosen")) ?? ""
	assert.match(unchosen, /\[483>483 stalactite\+flash\* dmg 373\.1 .*not kept in the beam/, unchosen)
})
