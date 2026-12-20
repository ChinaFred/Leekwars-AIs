import test from "node:test"
import assert from "node:assert/strict"

const names = await import("../dist/Team/BulbNames.js")
const LISTS = Object.entries(names).filter(([key]) => key.startsWith("BULB_NAMES_"))

const withFight = (fight, run) => {
	const before = globalThis.Fight
	globalThis.Fight = fight
	names.resetBulbNames()
	try { return run() } finally { globalThis.Fight = before }
}
const leek = (name, life = 300) => ({ name, life, cell: { x: 2, y: 3 } })

test("bulb names: every list is non-empty, without duplicate, within the engine's 20 characters; no name sits in two lists", () => {
	assert.equal(LISTS.length, 9)
	const seen = new Map()
	for (const [key, list] of LISTS) {
		assert.ok(list.length >= 12, key)
		assert.equal(new Set(list).size, list.length, `${key}: duplicate`)
		for (const name of list) {
			assert.ok(name.length > 0 && name.length <= names.BULB_NAME_MAX, `${key}: ${name}`)
			assert.equal(seen.get(name), undefined, `${name} in ${key} and ${seen.get(name)}`)
			seen.set(name, key)
		}
	}
})

test("bulb names: list of the summoner by name (site spellings included), Kassbi's for an unknown name, the team's in a team fight", () => {
	assert.equal(names.bulbNamesOf("Kassbi", 0), names.BULB_NAMES_KASSBI)
	assert.equal(names.bulbNamesOf("AIcoleek", 1), names.BULB_NAMES_ALCOLEEK)
	assert.equal(names.bulbNamesOf("PsyKeDiLeek", 0), names.BULB_NAMES_PSYKEDELEEK)
	assert.equal(names.bulbNamesOf("GrosPoivreau", undefined), names.BULB_NAMES_GROSPOIVREAU)
	assert.equal(names.bulbNamesOf("constructor", 0), names.BULB_NAMES_KASSBI)
	assert.equal(names.bulbNamesOf("Opioleek", 2), names.BULB_NAMES_TEAM)
	assert.equal(names.bulbNamesOf("Poireaudige", 0), names.BULB_NAMES_POIREAUDIGE)
})

test("bulb names: each summon takes the next name, the whole list before any repeat, then the same order again", () => {
	withFight({ type: 0, turn: 4, getAllies: () => [] }, () => {
		const me = leek("Poireaujectile")
		const size = names.BULB_NAMES_POIREAUJECTILE.length
		const first = Array.from({ length: size }, () => names.nextBulbName(me))
		assert.deepEqual([...first].sort(), [...names.BULB_NAMES_POIREAUJECTILE].sort(), "every name once")
		const second = Array.from({ length: size }, () => names.nextBulbName(me))
		assert.deepEqual(second, first)
	})
})

test("bulb names: the opening name depends on the fight (life, cell, turn)", () => {
	const opening = (turn) => withFight({ type: 0, turn, getAllies: () => [] }, () => names.nextBulbName(leek("Kassbi")))
	assert.notEqual(opening(1), opening(2))
})

test("bulb names: team fight, a name borne by a living ally is skipped, a dead ally's name is free again", () => {
	const list = names.BULB_NAMES_TEAM
	const start = (300 + 14 + 39 + 1) % list.length
	const allies = [{ name: list[start], life: 40 }, { name: list[(start + 1) % list.length], life: 0 }]
	withFight({ type: 2, Type: { TEAM: 2 }, turn: 1, getAllies: () => allies }, () => {
		assert.equal(names.nextBulbName(leek("Kassbi")), list[(start + 1) % list.length])
	})
})
