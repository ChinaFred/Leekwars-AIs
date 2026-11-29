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

test("search cap: the guards of the book, the tactical search and the PM boost stop at the leader's cap, not at 95 %", () => {
	for (const [reserve, stopsAt] of [[0, 950000], [0.2, 750000]]) {
		for (const [ops, stops] of [[stopsAt - 1, false], [stopsAt, true], [OPS_BUDGET.SEARCH_GLOBAL * MAX_OPS + 1, true]]) {
			at(ops, () => {
				setSearchReserve(reserve)
				const label = `reserve ${reserve}, ops ${ops}`
				assert.equal(cuts(() => new BookBudget().guard()), stops, `book ${label}`)
				assert.equal(cuts(() => new Budget().check()), stops, `tactical search ${label}`)
				assert.equal(hasSearchRoom(), !stops, `PM boost ${label}`)
			})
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
		assert.equal(new BookBudget().remainingOps(), -150000)
	})
})
