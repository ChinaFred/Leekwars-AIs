import assert from "node:assert/strict"
import test from "node:test"

globalThis.Color = { rgb: () => 0 }
globalThis.Debug = { log() {}, pause() {} }

// Paroles de `Kassbi_Book` : salutation au premier tour, récit avec les PT restants.
const { greetOnce, startTurnSpeech, tellLeekLife } = await import("../dist/Brain/TurnSpeech.js")
const { LeekStory, SPEECH_LEEK_LIFE } = await import("../dist/Toolbox/Speeches.js")

const makeMe = (tp) => ({ tp, said: [], say(message) { this.said.push(message) } })

test("greets once, then tells one line of the leek life per turn with an unused TP", () => {
	const story = new LeekStory(SPEECH_LEEK_LIFE)
	startTurnSpeech()
	// Sans PT, `say` échoue : la salutation est reportée, pas perdue.
	const broke = makeMe(0)
	assert.equal(greetOnce(broke), false)
	assert.deepEqual(broke.said, [])
	const first = makeMe(5)
	assert.equal(greetOnce(first), true)
	tellLeekLife(first, story)
	assert.equal(first.said.length, 2, "greeting + 1 line")

	startTurnSpeech()
	const second = makeMe(5)
	assert.equal(greetOnce(second), false)
	tellLeekLife(second, story)
	assert.equal(second.said.length, 1, "one line of the story per turn, even with TP left")
	assert.deepEqual([first.said[1], ...second.said], SPEECH_LEEK_LIFE.slice(0, 2))

	startTurnSpeech()
	const noTp = makeMe(0)
	tellLeekLife(noTp, story)
	assert.equal(noTp.said.length, 0, "no TP left: nothing said")
})

test("a leek story loops after its last line; an empty story says nothing and never throws", () => {
	const story = new LeekStory(["a", "b", "c"])
	assert.deepEqual(story.take(2), ["a", "b"])
	assert.deepEqual(story.take(2), ["c", "a"])
	assert.deepEqual(story.take(0), [])

	const empty = new LeekStory([])
	assert.deepEqual(empty.take(2), [])
	startTurnSpeech()
	const me = makeMe(5)
	tellLeekLife(me, empty)
	assert.deepEqual(me.said, [])
})
