import assert from "node:assert/strict"
import test from "node:test"
import { BookBudget, READ_RESERVE } from "../dist/Classes/Plannification/BookBudget.js"

// Réserve du raffinement du tour joué (15 décembre 2026, tournoi d'IA en équipe : poireaux imposés à 5 cœurs, livre coupé avant la fin du
// niveau 1 à 284 tours sur 459, candidats gardés nus, sans soutien ni invocation). La lecture des candidats s'arrête d'elle-même quand il
// reste moins de `READ_RESERVE` × maximum avant la coupure du livre : `BeamExpand.expandTurn` lit `readRoom` à chaque case du tour joué.

test("read reserve: outside the game the read never stops", () => {
	assert.equal(typeof System, "undefined")
	assert.equal(new BookBudget().readRoom(), true)
})

test("read reserve: the read stops when less than READ_RESERVE of the maximum is left before the book cut", () => {
	const clock = { operations: 1000000, maxOperations: 5000000 }
	globalThis.System = clock
	try {
		const budget = new BookBudget()
		const left = budget.remainingOps()
		assert.ok(left > 0 && Number.isFinite(left))
		const reserve = READ_RESERVE * clock.maxOperations
		assert.equal(reserve, 450000)
		assert.equal(budget.readRoom(), true, "plenty left at the start")
		clock.operations += left - reserve
		assert.equal(budget.readRoom(), true, "exactly the reserve left: still room")
		clock.operations += 1
		assert.equal(budget.readRoom(), false, "one operation into the reserve: the read stops")
		assert.doesNotThrow(() => budget.guard(), "the book itself is not cut yet: the refinement runs on the reserve")
	} finally { delete globalThis.System }
})
