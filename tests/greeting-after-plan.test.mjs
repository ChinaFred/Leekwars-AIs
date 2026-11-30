import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
const { turn } = await import("../dist/Main/Kassbi_Book.js")
const { SPEECH_GREETINGS } = await import("../dist/Toolbox/Speeches.js")

// Un fichier = un processus : la salutation (`greeted`) est un état du module, les scénarios s'enchaînent dans l'ordre.
// Le `say` du moteur retire 1 PT (`EntityClass.say` : `useTP(1)`) et rend faux sans PT : le monde de test le reproduit.
function playTurn(turnNumber, shotCost) {
	const shotsAtSay = []
	const said = []
	let world = null
	const say = function (message) {
		if (this.tp < 1) return false
		this.tp -= 1
		said.push(message)
		shotsAtSay.push(world.actions.filter((action) => action === "shoot").length)
		return true
	}
	world = makeTurnWorld({ turnNumber, say })
	world.me.weapon.cost = shotCost
	const lines = captureLines(turn)
	return { lines, said, shotsAtSay, world, history: lines.find((line) => line.startsWith("[History] ")) }
}

test("turn 1, the plan spends all 10 TP: it had its 10 TP, and no greeting is said", () => {
	const { said, world, history } = playTurn(1, 5)
	assert.match(history, /^\[History\] T\d+ TP 10\/10 /, history)
	assert.deepEqual(world.actions, ["shoot", "shoot"])
	assert.deepEqual(said, [], "no TP left after the plan: nothing said")
})

test("next turn with 2 TP left by the plan: the greeting comes after the plan, first, then one line of the story", () => {
	const { lines, said, shotsAtSay, world, history } = playTurn(2, 4)
	assert.match(history, /^\[History\] T\d+ TP 8\/10 /, history)
	assert.deepEqual(world.actions, ["shoot", "shoot"])
	// 10 PT - 2 tirs de 4 = 2 PT : la salutation en prend 1, puis 1 ligne du récit (2 `say` au plus par tour).
	assert.equal(said.length, 2)
	assert.ok(SPEECH_GREETINGS.includes(said[0]), "the greeting is said first")
	assert.ok(!SPEECH_GREETINGS.includes(said[1]))
	assert.deepEqual(shotsAtSay, [2, 2], "both says come after the two shots")
	const greeting = lines.findIndex((line) => line.startsWith("[Speech] Greeting:"))
	const end = lines.findIndex((line) => line.includes("=== KASSBI BOOK TURN END ==="))
	assert.ok(greeting >= 0 && greeting < end, lines.join("\n"))
})

test("the greeting is said once only, not again at the following turn", () => {
	const { said } = playTurn(3, 4)
	assert.equal(said.filter((message) => SPEECH_GREETINGS.includes(message)).length, 0)
})
