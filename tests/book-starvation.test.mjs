import assert from "node:assert/strict"
import test from "node:test"

// Livre à court d'opérations (13 décembre 2026). Combats d'équipe 55786360 et 55786859 : Poireaujectile (1 000 000 d'opérations) n'emploie aucun
// PT en 21 tours ; le livre s'arrête à son plafond sans plan (`plan none`) et laisse 50 000 opérations au plan B (`hard operations reserve; no
// action`). Règle (`Brain/BookStarvation.ts`) : après un essai sans plan arrêté au plafond, le livre est sauté tant que sa place ne dépasse pas
// 1,25 × celle de cet essai et qu'il reste autant d'ennemis. Rejeu modélisé de 55786859 (`bench:ops`) : tours 2 à 5, le plan B joue
// (Motivation et marche, 60 à 76 % des opérations) au lieu de rien (93 à 99 %).
const { BOOK_RETRY_ROOM, BookStarvation } = await import("../dist/Brain/BookStarvation.js")

test("the book is skipped after a try that hit its cap without a plan, until it has more room or fewer enemies", () => {
	const starvation = new BookStarvation()
	assert.equal(starvation.skips(400000, 8), false, "no failed try yet: the book plays")
	// 55786859 T1 : 336 000 opérations de place, 7 ennemis, arrêt au plafond sans plan.
	starvation.record(336000, 7, false, true)
	assert.equal(starvation.lastRoom, 336000)
	assert.equal(starvation.skips(274000, 8), true, "T2: less room, more enemies")
	assert.equal(starvation.skips(336000 * BOOK_RETRY_ROOM, 7), true, "up to 1.25 x the room of the failed try")
	assert.equal(starvation.skips(336000 * BOOK_RETRY_ROOM + 1, 7), false, "more room: a new try")
	assert.equal(starvation.skips(274000, 6), false, "an enemy died: a new try")
})

test("a plan clears the memory; a null plan that did not hit the cap is not a starved try", () => {
	const starvation = new BookStarvation()
	starvation.record(400000, 7, false, false)
	assert.equal(starvation.skips(100000, 7), false, "the book refused for another reason (truncated map, no room to execute)")
	starvation.record(400000, 7, false, true)
	assert.equal(starvation.skips(100000, 7), true)
	starvation.record(650000, 5, true, false)
	assert.equal(starvation.lastRoom, null)
	assert.equal(starvation.skips(100000, 7), false)
	// Un nouvel essai manqué remplace l'ancien.
	starvation.record(300000, 4, false, true)
	assert.equal(starvation.skips(350000, 4), true)
	assert.equal(starvation.skips(350000, 3), false)
})
