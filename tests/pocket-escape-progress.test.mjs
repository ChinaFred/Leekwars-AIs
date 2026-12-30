import assert from "node:assert/strict"
import test from "node:test"

// Poche fermée par les obstacles (30 décembre 2026). Combat 56813828 : GrosPoivreau saute au tour 6 dans un coin que seuls des obstacles
// ferment, puis y reste 17 tours avec 17 PT et 6 PM, à 31 cases de TSerra. Cause : sa case n'a aucune route à pied vers la zone de tir,
// donc le progrès valait 0 pour toute case, sauter dehors compris, et rester gagnait à égalité. Une case qui a une route compte un pas.
const { progressOf, ESCAPE_STEPS } = await import("../dist/Classes/Plannification/BeamWalk.js")

/** Champ de marche factice : distance de chaque case (null : pas de route vers la zone). */
const field = (distances) => ({
	distanceOf: (cell) => distances.get(cell.id) ?? null,
	distanceAt: (id) => distances.get(id) ?? null
})
const cell = (id) => ({ id })

test("from a closed pocket, a cell with a route to the firing zone gains progress (single zone)", () => {
	const fire = field(new Map([[263, 20]]))
	const walk = { fields: [fire], starts: [null], names: ["fire>#1"] }
	assert.equal(progressOf(walk, cell(263)), ESCAPE_STEPS)
	assert.ok(progressOf(walk, cell(263)) > progressOf(walk, cell(315)), "leaving the pocket beats staying")
	assert.equal(progressOf(walk, cell(315)), 0, "staying in the pocket stays at 0")
})

test("from a closed pocket, a cell with a route counts its zone (several zones)", () => {
	const fire = field(new Map([[263, 20]]))
	const heal = field(new Map([[263, 6], [400, 2]]))
	const walk = { fields: [fire, heal], starts: [null, null], names: ["fire>#1", "heal"], values: [3, 1] }
	assert.ok(progressOf(walk, cell(263)) > 0)
	assert.equal(progressOf(walk, cell(315)), 0)
})

test("with a route from the start, progress is still the steps gained", () => {
	const fire = field(new Map([[100, 10], [101, 7]]))
	const walk = { fields: [fire], starts: [10], names: ["fire>#1"] }
	assert.equal(progressOf(walk, cell(101)), 3)
	assert.equal(progressOf(walk, cell(999)), 0, "a cell without a route still counts 0")
})
