import assert from "node:assert/strict"
import test from "node:test"
import { hasSearchRoom } from "../dist/Brain/StrengthBoost.js"
import { BookBudget, BookCut } from "../dist/Classes/Plannification/BookBudget.js"
import { searchGlobalCap, setSearchReserve, SEARCH_GLOBAL_FRACTION } from "../dist/Classes/Plannification/ExecutionBudget.js"
import { Budget, Unavailable } from "../dist/Classes/Plannification/TacticalTypes.js"
import { OPS_BUDGET } from "../dist/Toolbox/Budgets.js"
import { initLeekLogging, LogConfig } from "../dist/Toolbox/Logger.js"

// Réserve des plans d'alliés (`Team/AllyPlanReserve.ts`) : le plafond de recherche du chef est `SEARCH_GLOBAL_FRACTION` moins la réserve,
// lu par chaque garde. Les plans d'alliés, eux, passent leur propre plafond (`TEAM_PLANS`) à leur budget.

const MAX_OPS = 1_000_000
const quiet = new LogConfig()
quiet.setAll(false)
initLeekLogging(quiet)

function at(operations, run) {
	globalThis.System = { operations, maxOperations: MAX_OPS }
	try { return run() } finally { delete globalThis.System; setSearchReserve(0) }
}
const cuts = (action) => { try { action(); return false } catch (error) { return error instanceof BookCut || error instanceof Unavailable } }

test("search cap: 95 % without a reserve, 95 % minus the reserve with one, back to 95 % when it is lifted; a bad value counts as none", () => {
	assert.equal(searchGlobalCap(), SEARCH_GLOBAL_FRACTION)
	assert.equal(SEARCH_GLOBAL_FRACTION, OPS_BUDGET.SEARCH_GLOBAL)
	setSearchReserve(0.2)
	assert.ok(Math.abs(searchGlobalCap() - 0.75) < 1e-9)
	setSearchReserve(0)
	assert.equal(searchGlobalCap(), SEARCH_GLOBAL_FRACTION)
	for (const bad of [-0.1, Number.NaN, Number.POSITIVE_INFINITY]) {
		setSearchReserve(bad)
		assert.equal(searchGlobalCap(), SEARCH_GLOBAL_FRACTION, String(bad))
	}
})

// À 1 M, le livre s'arrête à 0,90 (marge absolue de 100 000 opérations, fiche 107) ; la recherche tactique et le boost de PM gardent
// 0,95 (décision de l'éleveur : la marge ne vaut que pour le livre).
test("search cap: the guards of the book, the tactical search and the PM boost stop at the leader's cap, not at 95 %", () => {
	for (const [reserve, bookAt, searchAt] of [[0, 900000, 950000], [0.2, 700000, 750000]]) {
		for (const [name, stopsAt, guard] of [["book", bookAt, () => cuts(() => new BookBudget().guard())],
			["tactical search", searchAt, () => cuts(() => new Budget().check())], ["PM boost", searchAt, () => !hasSearchRoom()]]) {
			for (const [ops, stops] of [[stopsAt - 1, false], [stopsAt, true], [OPS_BUDGET.SEARCH_GLOBAL * MAX_OPS + 1, true]]) {
				at(ops, () => {
					setSearchReserve(reserve)
					assert.equal(guard(), stops, `${name}, reserve ${reserve}, ops ${ops}`)
				})
			}
		}
	}
})

test("search cap: an ally plan budget (TEAM_PLANS) is not cut by the leader's reserve; the leader's budget reads the cap when it is created", () => {
	at(900000, () => {
		setSearchReserve(0.2)
		assert.equal(cuts(() => new BookBudget().guard()), true, "leader: cut at 90 %")
		assert.equal(cuts(() => new BookBudget(undefined, 0.95, OPS_BUDGET.TEAM_PLANS).guard()), false, "ally plan: 95 % cap")
		const ally = new BookBudget(undefined, 0.95, OPS_BUDGET.TEAM_PLANS)
		assert.equal(ally.remainingOps(), 0.95 * MAX_OPS - 900000)
		assert.equal(new BookBudget().remainingOps(), -200000, "leader's book: 0.90 - 0.2 at 1 M")
	})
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
	at(0, () => { setSearchReserve(0.2); assert.ok(Math.abs(bookSearchCap() - 0.70) < 1e-12, "the leader's reserve comes off the book cap") })
	// Livre d'un poireau à 1 M : coupé à 900 000, pas à 899 999 ; les autres recherches lisent toujours `searchGlobalCap()`, 0,95.
	at(899999, () => assert.equal(cuts(() => new BookBudget().guard()), false))
	at(900000, () => {
		assert.equal(cuts(() => new BookBudget().guard()), true)
		assert.equal(searchGlobalCap(), SEARCH_GLOBAL_FRACTION)
		assert.equal(new BookBudget().remainingOps(), 0)
	})
})
