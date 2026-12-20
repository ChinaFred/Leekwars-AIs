// Ordre de lecture des cases du tour joué (demande de l'éleveur du 20 décembre 2026, colosse : GrosPoivreau, 18 PM, 235 cases, ennemis à 12
// cases et plus ; le livre coupé par la réserve n'avait lu que des cases sans tir). Les cases d'où le plus d'items portent d'abord.
import assert from "node:assert/strict"
import test from "node:test"
import { firingFirst } from "../dist/Classes/Plannification/BeamExpand.js"

const zoneOf = (xs) => ({ cells: xs.map((x) => ({ cell: { x, y: 0 } })) })

test("cells where more items reach a living target are read first; ties keep the zone order; no reach last", () => {
	// Items : bit 1 porte à 4..7, bit 2 à 6..7, bit 4 à 1 (corps à corps).
	const usable = (distance) => (distance >= 4 && distance <= 7 ? 1 : 0) | (distance >= 6 && distance <= 7 ? 2 : 0) | (distance === 1 ? 4 : 0)
	const enemy = { cell: { x: 10, y: 0 }, life: 50 }
	// Zone par coût croissant depuis x = 0 : distances 10, 9, 8, 7, 6, 5, 4, 9 (x = 1 de nouveau, autre case).
	const order = firingFirst(zoneOf([0, 1, 2, 3, 4, 5, 6, 1]), [enemy], usable)
	assert.deepEqual(order, [3, 4, 5, 6, 0, 1, 2, 7])
})

test("a dead enemy opens no cell; with every cell in reach the zone order is kept", () => {
	const usable = (distance) => (distance <= 3 ? 1 : 0)
	assert.deepEqual(firingFirst(zoneOf([0, 1, 2]), [{ cell: { x: 2, y: 0 }, life: 0 }, { cell: { x: 9, y: 0 }, life: 10 }], usable), [0, 1, 2])
	assert.deepEqual(firingFirst(zoneOf([5, 6, 7]), [{ cell: { x: 6, y: 0 }, life: 10 }], usable), [0, 1, 2])
})
