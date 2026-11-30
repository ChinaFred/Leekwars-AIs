import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
const { turn } = await import("../dist/Main/Kassbi_Book.js")

class FakeChest {}
globalThis.Chest = FakeChest
const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

// Coffre intact à 3 cases de moi, 3 PM, un ennemi qui peut le frapper : la carte de danger porte déjà le forfait du coffre ; aucune
// règle ne déplace le poireau avant le plan, le livre décide (il voit la zone atteignable et la carte du tour).
test("an intact chest 3 cells away: no flee before the plan, the book plays and the History counts the MP spent", () => {
	const w = makeTurnWorld({ turnNumber: 2 })
	w.enemy.weapons = [w.enemy.weapon]
	w.enemy.distance = function (other) { return manhattan(this.cell, other.cell) }
	const chest = Object.assign(Object.create(FakeChest.prototype), {
		id: 20, name: "chest", life: 500, maxLife: 500, mp: 0, tp: 0, weapons: [], chips: [], effects: [], launchedEffects: [],
		strength: 0, agility: 0, wisdom: 0, resistance: 0, science: 0, magic: 0, weapon: null, level: 1
	})
	const spot = w.cell(5, 8)
	spot.entity = chest
	spot.empty = false
	chest.cell = spot
	chest.distance = function (other) { return manhattan(this.cell, other.cell) }
	const enemies = Fight.getAliveEnemies
	Fight.getAliveEnemies = () => [...enemies(), chest]
	// Un `moveAwayFrom` réel (une case par PM, vers le haut) : si la règle de fuite existait, elle dépenserait les 3 PM avant le plan.
	const fled = []
	w.me.moveAwayFrom = function (target, steps = this.mp) {
		fled.push(target.id)
		let moved = 0
		while (moved < steps && this.mp > 0) {
			const next = w.cell(this.cell.x, this.cell.y - 1)
			if (!next || next.entity) break
			this.cell.entity = null; this.cell.empty = true; next.entity = this; next.empty = false; this.cell = next; this.mp--; moved++
		}
		return moved
	}
	const lines = captureLines(turn)
	assert.deepEqual(fled, [], "moveAwayFrom is never called")
	assert.ok(lines.some((line) => line.startsWith("[Book] chosen")), lines.join("\n"))
	assert.equal(lines.some((line) => line.includes("stale/inconsistent data")), false, lines.join("\n"))
	assert.equal(lines.some((line) => line.includes("moved away")), false)
	const history = lines.find((line) => line.startsWith("[History] "))
	const spent = Number(/ MP (\d+)\/3 /.exec(history)?.[1])
	assert.equal(spent, 3 - w.me.mp, history)
	assert.ok(spent > 0, `the book walked and the History counts it: ${history}`)
})
