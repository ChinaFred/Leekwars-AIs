import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
globalThis.Bulb = class Bulb {}
const { turn } = await import("../dist/Main/Kassbi_Book.js")

// Le compteur de duel de `BookTurn.ts` n'est pas exporté : on joue 6 tours complets (un fichier = un processus, donc un compteur neuf).
// Le poireau ennemi passe de 500 à 280 PV sous mes tirs (2 tirs de 22 par tour), mes PV ne baissent pas ; deux bulbes de 100 PV qui
// n'ont jamais pu me toucher sont posés au 3e tour. Comptés dans la somme adverse, ils masquent la baisse (500 -> 480) : faux duel.
function playTurn(turnNumber, withBulbs) {
	const w = makeTurnWorld({ turnNumber, enemyLife: 500 - 44 * (turnNumber - 1) })
	const enemies = [w.enemy]
	if (withBulbs) {
		for (const [id, y] of [[3, 7], [4, 3]]) {
			const spot = w.cell(5, y)
			spot.entity = Object.setPrototypeOf({ ...w.enemy, id, name: `puny_bulb${id}`, life: 100, maxLife: 100, cell: spot }, Bulb.prototype)
			spot.empty = false
			enemies.push(spot.entity)
		}
		Object.assign(Fight, { getAliveEnemies: () => enemies.filter((e) => e.life > 0), getEnemies: () => enemies })
	}
	const lines = captureLines(turn)
	return { lines, world: w, profile: lines.find((line) => line.startsWith("[Book] profile")) }
}

test("the enemy leek loses 220 HP in 6 turns while 2 unhit bulbs are summoned: the duel stays inactive", () => {
	let last
	for (let turnNumber = 1; turnNumber <= 6; turnNumber++) {
		last = playTurn(turnNumber, turnNumber >= 3)
		assert.ok(last.profile !== undefined, `turn ${turnNumber}: a [Book] profile line\n${last.lines.join("\n")}`)
		assert.ok(!last.profile.includes("duel +"), `turn ${turnNumber}: ${last.profile}`)
	}
	assert.equal(last.world.me.life, 300, "my HP did not drop")
})
