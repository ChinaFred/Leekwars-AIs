import assert from "node:assert/strict"
import test from "node:test"
import { hasSearchRoom } from "../dist/Brain/StrengthBoost.js"
import { BookBudget, BookCut } from "../dist/Classes/Plannification/BookBudget.js"
import { searchGlobalCap, SEARCH_GLOBAL_FRACTION } from "../dist/Classes/Plannification/ExecutionBudget.js"
import { Budget, Unavailable } from "../dist/Classes/Plannification/TacticalTypes.js"
import { OPS_BUDGET } from "../dist/Toolbox/Budgets.js"
import { initLeekLogging, LogConfig } from "../dist/Toolbox/Logger.js"

// Plafond de recherche lu par chaque garde : `searchGlobalCap()` = `SEARCH_GLOBAL_FRACTION`, `bookSearchCap()` pour le livre. Fiche 305 :
// la réserve des plans d'alliés qui s'en retirait est supprimée avec eux (ses tests aussi).

const MAX_OPS = 1_000_000
const quiet = new LogConfig()
quiet.setAll(false)
initLeekLogging(quiet)

function at(operations, run) {
	globalThis.System = { operations, maxOperations: MAX_OPS }
	try { return run() } finally { delete globalThis.System }
}
const cuts = (action) => { try { action(); return false } catch (error) { return error instanceof BookCut || error instanceof Unavailable } }

test("search cap: 95 %", () => {
	assert.equal(searchGlobalCap(), SEARCH_GLOBAL_FRACTION)
	assert.equal(SEARCH_GLOBAL_FRACTION, OPS_BUDGET.SEARCH_GLOBAL)
})

// À 1 M, le livre s'arrête à 0,90 (marge absolue de 100 000 opérations, fiche 107) ; la recherche tactique et le boost de PM gardent
// 0,95 (décision de l'éleveur : la marge ne vaut que pour le livre).
test("search cap: the guards of the book, the tactical search and the PM boost stop at their cap", () => {
	for (const [name, stopsAt, guard] of [["book", 900000, () => cuts(() => new BookBudget().guard())],
		["tactical search", 950000, () => cuts(() => new Budget().check())], ["PM boost", 950000, () => !hasSearchRoom()]]) {
		for (const [ops, stops] of [[stopsAt - 1, false], [stopsAt, true], [OPS_BUDGET.SEARCH_GLOBAL * MAX_OPS + 1, true]]) {
			at(ops, () => assert.equal(guard(), stops, `${name}, ops ${ops}`))
		}
	}
})

// Fiche 107 : le dépassement à la détection d'une coupure et la fin de tour coûtent un nombre d'opérations à peu près fixe (pire tour
// mesuré : 61 958), que 5 % ne couvrent pas à 1 M. Le livre garde 100 000 opérations sous le maximum, à partir de 1 000 000.
test("book cap: 100 000 operations below the maximum from 1 M (0.90 at 1 M, 0.95 at 2 M and 3 M); relative cap below 1 M or out of the game", async () => {
	const { bookSearchCap } = await import("../dist/Classes/Plannification/ExecutionBudget.js")
	const capAt = (maxOperations) => {
		globalThis.System = { operations: 0, maxOperations }
		try { return bookSearchCap() } finally { delete globalThis.System }
	}
	assert.equal(OPS_BUDGET.BOOK_END_MARGIN, 100000)
	assert.equal(capAt(1000000), 0.90)
	assert.equal(capAt(2000000), 0.95)
	assert.equal(capAt(3000000), 0.95)
	assert.ok(Math.abs(capAt(1500000) - (1 - 1 / 15)) < 1e-12)
	for (const small of [100, 1000, 999999, Number.POSITIVE_INFINITY, Number.NaN]) assert.equal(capAt(small), SEARCH_GLOBAL_FRACTION, String(small))
	assert.equal(bookSearchCap(), SEARCH_GLOBAL_FRACTION, "out of the game")
	// Livre d'un poireau à 1 M : coupé à 900 000, pas à 899 999 ; les autres recherches lisent toujours `searchGlobalCap()`, 0,95.
	at(899999, () => assert.equal(cuts(() => new BookBudget().guard()), false))
	at(900000, () => {
		assert.equal(cuts(() => new BookBudget().guard()), true)
		assert.equal(searchGlobalCap(), SEARCH_GLOBAL_FRACTION)
		assert.equal(new BookBudget().remainingOps(), 0)
	})
})
