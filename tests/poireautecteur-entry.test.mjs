import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
const poireautecteur = await import("../dist/Main/Poireautecteur_Book.js")
const kassbi = await import("../dist/Main/Kassbi_Book.js")
const { SPEECH_GREETINGS, SPEECH_LEEK_LIFE, SPEECH_POIREAUTECTEUR_LIFE } = await import("../dist/Toolbox/Speeches.js")

// Tour complet : 2 tirs de 4 PT sur 10, il reste 2 PT pour le récit (2 `say` au plus par tour).
const play = (entry, turnNumber) => {
	const said = []
	const world = makeTurnWorld({ turnNumber, say: (message) => { said.push(message) } })
	captureLines(entry.turn)
	return { said, actions: world.actions }
}

test("Poireautecteur tells his own story, in order across turns, and Kassbi keeps his own story and cursor", () => {
	// Premier tour du processus : salutation (état de module partagé), puis la première ligne de son récit.
	const first = play(poireautecteur, 1)
	assert.deepEqual(first.actions, ["shoot", "shoot"])
	assert.equal(first.said.length, 2)
	assert.ok(SPEECH_GREETINGS.includes(first.said[0]))
	assert.equal(first.said[1], SPEECH_POIREAUTECTEUR_LIFE[0])

	assert.deepEqual(play(poireautecteur, 2).said, SPEECH_POIREAUTECTEUR_LIFE.slice(1, 3))
	// Kassbi commence son propre récit : les tours de Poireautecteur n'ont pas avancé son curseur.
	assert.deepEqual(play(kassbi, 3).said, SPEECH_LEEK_LIFE.slice(0, 2))
	// Et le tour de Kassbi n'a pas avancé celui de Poireautecteur.
	assert.deepEqual(play(poireautecteur, 4).said, SPEECH_POIREAUTECTEUR_LIFE.slice(3, 5))
})
