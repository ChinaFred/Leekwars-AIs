// Ennemis qui me visent (idée de l'éleveur du 17 décembre 2026, guerre nulle 55968057) : en équipe et en guerre, la carte de danger ne compte
// qu'un ennemi dont je suis l'une des deux cibles les plus proches de mon camp.
import assert from "node:assert/strict"
import test from "node:test"

import { AIMED_RANK, aimingAt } from "../dist/Classes/Context/ThreatTargets.js"

const at = (id, x, y, extra = {}) => ({ id, life: 100, cell: { x, y }, summoned: false, ...extra })

test("an enemy counts only if I am among its two nearest targets of my camp", () => {
	assert.equal(AIMED_RANK, 2)
	const me = at(1, 0, 0)
	const camp = [me, at(2, 10, 0), at(3, 11, 0), at(4, 0, 10)]
	const near = at(100, 1, 0)
	const far = at(101, 12, 0)
	const between = at(102, 5, 5)
	assert.deepEqual(aimingAt(me, [near, far, between], camp).map((enemy) => enemy.id), [100, 102])
})

test("ties count for me; dead allies and summons are not targets; too few targets: every enemy counts", () => {
	const me = at(1, 0, 0)
	const enemy = at(100, 6, 0)
	assert.deepEqual(aimingAt(me, [enemy], [me, at(2, 12, 0), at(3, 6, 6)]).map((e) => e.id), [100], "tie with the second nearest")
	assert.deepEqual(aimingAt(me, [enemy], [me, at(2, 6, 1), at(3, 6, 2)]).length, 0)
	assert.deepEqual(aimingAt(me, [enemy], [me, at(2, 6, 1), at(3, 6, 2, { life: 0 })]).length, 1, "a dead ally is no target")
	assert.deepEqual(aimingAt(me, [enemy], [me, at(2, 6, 1), at(3, 6, 2, { summoned: true })]).length, 1, "a summon is no target")
	assert.deepEqual(aimingAt(me, [enemy], [me, at(2, 6, 1)]).length, 1, "one ally only: fewer targets than the rank")
})
