import assert from "node:assert/strict"
import test from "node:test"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, POISON: 13 }
const { CombatBook, SHAPE } = await import("../dist/Classes/Plannification/CombatBook.js")
const { bookItemOf } = await import("../dist/Classes/Plannification/BookItem.js")

const chip = (features, extra = {}) => ({
	id: 1, name: "venom", cost: 4, cooldown: 0, currentCooldown: 0, minRange: 1, maxRange: 10, needsLos: true, features, ...extra
})
// Fiche 125 : cibles 31 (tout le monde, comme Venin dans `chip/get-all`) ; avec 0, plus aucune feature n'atteint d'ennemi (`reachesTarget`).
const poison = (min, max, turns) => ({ type: 13, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const damage = (min, max) => ({ type: 1, minValue: min, maxValue: max, turns: 0, targets: 31, modifiers: 0 })

test("pure poison chip (Venom) becomes a magic-scaled book item worth mean x turns", () => {
	const item = bookItemOf(chip([poison(10, 20, 3)]), true)
	assert.notEqual(item, null, "avant : une puce sans feature DAMAGE était ignorée")
	assert.deepEqual([...item.hits], [45])
	assert.equal(item.stat, "magic")
	assert.equal(item.poison, true)
})

test("poison scales with magic, not strength, and ignores shields", () => {
	const item = bookItemOf(chip([poison(10, 20, 3)]), true)
	const book = new CombatBook([item], 4)
	const query = { distance: 3, los: true, shape: SHAPE.LINE, tp: 4, mask: book.maskOf(() => true), held: -1 }
	assert.equal(book.read({ strength: 200, magic: 0 }, query).total, 45)
	assert.equal(book.read({ strength: 0, magic: 100 }, query).total, 90)
	const shield = { relative: 50, absolute: 40 }
	assert.equal(book.read({ strength: 0, magic: 0 }, query, shield).total, 45, "le poison passe les boucliers")
	assert.equal(book.read({ strength: 0, magic: 0 }, query, shield).hitCount, 0)
})

// Fiche 125 (réécrit) : un item mixte garde ses dégâts dans `hits` et porte aussi son poison (`ticks`) ; avant : ses dégâts seuls.
test("mixed damage + poison items keep their damage in hits and their poison in ticks; items without effects stay excluded", () => {
	const mixed = bookItemOf(chip([damage(10, 20), poison(10, 20, 3)]), true)
	assert.deepEqual([...mixed.hits], [15])
	assert.equal(mixed.stat, "strength")
	assert.equal(mixed.poison, undefined)
	assert.deepEqual([...mixed.ticks], [15, 15, 15])
	assert.equal(bookItemOf(chip([{ type: 2, minValue: 5, maxValue: 5, turns: 0, targets: 0, modifiers: 0 }]), true), null)
})
