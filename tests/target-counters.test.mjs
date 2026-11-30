import assert from "node:assert/strict"
import test from "node:test"
import { installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
globalThis.Bulb = class Bulb {}
const { observeTurn, stagnation } = await import("../dist/Brain/TurnObservation.js")

// Passivité : le compteur lit les cibles (règle commune `livingTargets`), pas les invocations qui n'ont jamais pu me toucher.
// Un bulbe non ciblé collé à 2 cases fixait le minimum `closest` : chaque approche du poireau ennemi comptait comme un tour passif.
function playTurn(turnNumber, enemyX) {
	const w = makeTurnWorld({ turnNumber, enemyAt: [enemyX, 5] })
	const spot = w.cell(5, 7)
	const bulb = Object.setPrototypeOf({ ...w.enemy, id: 3, name: "puny_bulb", life: 100, maxLife: 100, cell: spot }, Bulb.prototype)
	spot.entity = bulb
	spot.empty = false
	const enemies = [w.enemy, bulb]
	Object.assign(Fight, { getAliveEnemies: () => enemies.filter((e) => e.life > 0), getEnemies: () => enemies, getNearestEnemy: () => bulb })
	observeTurn(w.me)
	return w
}

test("the enemy leek approaches (15, 11, 7, 3 cells) and a never-hitting bulb stays at 2 cells, no damage dealt: no passive turn", () => {
	const seen = []
	for (const [turnNumber, x] of [[1, 20], [2, 16], [3, 12], [4, 8]]) {
		playTurn(turnNumber, x)
		seen.push(stagnation.passiveTurns)
	}
	assert.deepEqual(seen, [0, 0, 0, 0])
})
