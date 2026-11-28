import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
const kassbi = await import("../dist/Main/Kassbi_Book.js")
const subordinate = await import("../dist/Main/Kassbi_Subordinate.js")

// Sans chef, le subalterne joue comme Kassbi (même livre, même faisceau) : mêmes actions, même plan journalisé.
test("subordinate entry without orders plays the same turn as the Kassbi entry", () => {
	const planLines = (lines) => lines.filter((text) => text.startsWith("[Tactical] plan") || text.startsWith("[Book] chosen"))
	const playWith = (entry) => {
		const world = makeTurnWorld({ turnNumber: 4 })
		const lines = captureLines(entry.turn)
		return { actions: world.actions, plan: planLines(lines), ended: lines.some((text) => text.includes("=== KASSBI BOOK TURN END ===")) }
	}
	const solo = playWith(kassbi)
	const sub = playWith(subordinate)
	assert.ok(solo.actions.length > 0 && solo.ended)
	assert.deepEqual(sub.actions, solo.actions)
	assert.deepEqual(sub.plan, solo.plan)
	assert.ok(sub.ended)
})
