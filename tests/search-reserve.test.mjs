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

// À 1 M, le livre s'arrête à 0,80 (marge absolue de 200 000 opérations) ; la recherche tactique et le boost de PM à 0,87 (marge absolue de
// 130 000, `searchGlobalCap()`). Manche Guerre du 24 décembre 2026 : à 0,90 et 0,95, le tank imposé à un cœur finissait ses tours au-delà du
// maximum et l'IA s'arrêtait dans 88 combats sur 95.
test("search cap: the guards of the book, the tactical search and the PM boost stop at their cap", () => {
	for (const [name, stopsAt, guard] of [["book", 800000, () => cuts(() => new BookBudget().guard())],
		["tactical search", 870000, () => cuts(() => new Budget().check())], ["PM boost", 870000, () => !hasSearchRoom()]]) {
		for (const [ops, stops] of [[stopsAt - 1, false], [stopsAt, true], [OPS_BUDGET.SEARCH_GLOBAL * MAX_OPS + 1, true]]) {
			at(ops, () => assert.equal(guard(), stops, `${name}, ops ${ops}`))
		}
	}
})

// Fiche 107 : le dépassement à la détection d'une coupure et la fin de tour coûtent un nombre d'opérations à peu près fixe, que 5 % ne couvrent
// pas à 1 M. Fiche 135 : à 3 M, une marge de 100 000 ne couvrait pas la fin d'un tour coupé ; la marge du livre est max(absolue ; maximum / 12).
// Manche Guerre du 24 décembre 2026 (tank imposé à un cœur) : avec 100 000 pour le livre et 0,95 pour le plan B, l'IA s'arrêtait dans 88 combats
// sur 95. Marges absolues : 200 000 pour le livre, 130 000 pour les autres recherches, à partir de 1 000 000.
test("end margins from 1 M: book max(200 000, maximum / 12) (0.80 at 1 M, 0.90 at 2 M, 0.9167 from 2.4 M); searches 130 000 (0.87 at 1 M, 0.95 from 2.6 M)", async () => {
	const { bookSearchCap } = await import("../dist/Classes/Plannification/ExecutionBudget.js")
	const capsAt = (maxOperations) => {
		globalThis.System = { operations: 0, maxOperations }
		try { return { book: bookSearchCap(), search: searchGlobalCap() } } finally { delete globalThis.System }
	}
	assert.equal(OPS_BUDGET.BOOK_END_MARGIN, 200000)
	assert.equal(OPS_BUDGET.SEARCH_END_MARGIN, 130000)
	assert.equal(OPS_BUDGET.BOOK_END_SHARE, 1 / 12)
	const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-12, `${label}: ${actual} != ${expected}`)
	near(capsAt(1000000).book, 0.80, "book 1 M")
	near(capsAt(1000000).search, 0.87, "search 1 M")
	near(capsAt(2000000).book, 0.90, "book 2 M")
	near(capsAt(2000000).search, 0.935, "search 2 M")
	for (const maximum of [2400000, 3000000, 4000000]) near(capsAt(maximum).book, 11 / 12, `book ${maximum}`)
	for (const maximum of [2600000, 3000000, 4000000, 20000000]) near(capsAt(maximum).search, SEARCH_GLOBAL_FRACTION, `search ${maximum}`)
	for (const small of [100, 1000, 999999, Number.POSITIVE_INFINITY, Number.NaN]) {
		assert.equal(capsAt(small).book, SEARCH_GLOBAL_FRACTION, `book ${small}`)
		assert.equal(capsAt(small).search, SEARCH_GLOBAL_FRACTION, `search ${small}`)
	}
	assert.equal(bookSearchCap(), SEARCH_GLOBAL_FRACTION, "out of the game")
	// Livre d'un poireau à 1 M : coupé à 800 000, pas à 799 999.
	at(799999, () => assert.equal(cuts(() => new BookBudget().guard()), false))
	at(800000, () => {
		assert.equal(cuts(() => new BookBudget().guard()), true)
		assert.equal(new BookBudget().remainingOps(), 0)
	})
})

// Fiche 135 : `tick` ne contrôlait le plafond que toutes les 64 unités (écart entre deux contrôles : médiane 63 122, maximum 327 280
// opérations modélisées sur 773 tours de J6 et J6.1). Il le contrôle à chaque appel, contre une limite calculée une fois à la création.
test("book budget: every tick checks the cap; a rise of 200 000 operations between two one-unit ticks cuts at the next one", () => {
	let operations = 0
	let reads = 0
	globalThis.System = { get operations() { return operations }, get maxOperations() { reads++; return 3000000 } }
	try {
		const budget = new BookBudget()
		const limit = budget.remainingOps()
		assert.ok(limit > 2000000 && limit < 3000000, `limit ${limit}`)
		operations = limit - 100000
		for (let i = 0; i < 10; i++) budget.tick()
		operations += 200000
		assert.throws(() => budget.tick(), (error) => error instanceof BookCut && error.message === "operations reserve (global cap)")
		// La limite est lue à la création : 1 000 contrôles ne relisent pas le maximum (avant : 3 lectures par contrôle).
		operations = 0
		const before = reads
		const fresh = new BookBudget()
		const created = reads - before
		for (let i = 0; i < 1000; i++) fresh.tick()
		assert.equal(reads - before, created, `maximum read ${reads - before - created} times by 1 000 ticks`)
	} finally { delete globalThis.System }
})
