import assert from "node:assert/strict"
import test from "node:test"
import { chosenOf, journalTurn } from "./helpers/journal-turn.mjs"

// Fiche 181. Le tour simulé qui suit une phase adverse juge sa mort sur deux mondes : l'ennemi touche (chance : perte attendue / (0,713 ×
// exposition)) et me prend 0,713 × l'exposition, ou ne touche pas ; avant, sur la vie moyenne (perte attendue, fiche 176). Combat 55452112
// (classé, version 33, 151eb40, Kassbi et son allié Poireautecteur), tour 2 : le combat a joué la protéine sur l'allié. Sur la vie moyenne,
// Kassbi plongeait au contact (stalactite + flash*, 373 dégâts, danger 1 027 ; enchaînement 135,3) : son tour simulé 2 y était jugé sûr.
// Dans le monde où l'ennemi touche, ce tour est mortel ; pesé par la chance de ce monde, son coût de mort (≈ 379) fait repasser le plongeon
// derrière la protéine (enchaînement 7,7).
test("fight 55452112, turn 2 of Kassbi: the dive is lethal in the world where the enemy hits, the protein on the ally is played (fiche 181)", () => {
	const lines = journalTurn("55452112", "Kassbi", 2)
	const chosen = chosenOf(lines)
	assert.match(chosen, /^\[Book\] chosen: \[459>459 - ally boost:protein>#1 .* dmg 0\.0 /, chosen)
	const unchosen = lines.find((line) => line.startsWith("[Book] unchosen")) ?? ""
	assert.match(unchosen, /\[483>483 stalactite\+flash\* dmg 373\.1 .*not kept in the beam/, unchosen)
})
