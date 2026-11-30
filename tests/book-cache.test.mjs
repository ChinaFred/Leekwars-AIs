import assert from "node:assert/strict"
import test from "node:test"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { bookFor, resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { SHAPE } = await import("../dist/Classes/Plannification/CombatBook.js")

// Livre de combat gardé par entité (`bookFor`) : un bulbe qui exécute mon module, ou un allié dont le chef calcule le plan, ne fait
// plus rebâtir mon livre ; changer d'arme en main non plus (l'arme tenue est un paramètre de lecture, `held`).

const feature = (min, max) => ({ type: 1, minValue: min, maxValue: max, turns: 0, targets: 31, modifiers: 0 })
const gun = (id, name, cost, damage, uses, maxRange = 8) =>
	({ id, name, cost, minRange: 1, maxRange, needsLos: false, launchType: 7, maxUses: uses, area: 1, features: [feature(damage, damage)] })
const spark = () => ({ id: 20, name: "spark", cost: 3, cooldown: 0, currentCooldown: 0, minRange: 0, maxRange: 10, needsLos: false, launchType: 7,
	maxUses: 3, area: 1, features: [feature(12, 12)] })
const entity = (id, weapons, chips, tp = 10) => ({ id, weapon: weapons[0] ?? null, weapons, chips, tp })
const STATS = { strength: 0, magic: 0 }

/** Combos lus sur toute la table pour l'arme en main `held` (une référence d'arme), décrits par les noms : indépendants de l'ordre des items. */
function combosOf(book, held) {
	const heldIdx = book.items.findIndex((item) => item.ref === held)
	const mask = book.maskOf(() => true)
	const rows = []
	for (let distance = 0; distance <= book.maxDistance; distance++) for (const los of [false, true]) for (const shape of [SHAPE.LINE, SHAPE.DIAGONAL, SHAPE.OTHER]) {
		for (let tp = 1; tp <= 10; tp++) {
			const combo = book.read(STATS, { distance, los, shape, tp, mask, held: heldIdx })
			rows.push(`${distance}:${los}:${shape}:${tp} ${combo.items.map((i) => book.items[i].ref.name).join("+")} ${combo.total} ${combo.tp}`)
		}
	}
	return rows
}

test("book kept per entity: another entity planned in between does not rebuild mine, its tables are kept", () => {
	resetBookCache()
	const magnum = gun(1, "magnum", 5, 30, 2)
	const me = entity(1, [magnum], [spark()])
	const ally = entity(9, [gun(2, "pistol", 3, 15, 4)], [])
	const mine = bookFor(me)
	mine.at(STATS)
	const tables = mine.tablesBuilt
	const theirs = bookFor(ally)
	assert.notEqual(theirs, mine, "the ally has its own book")
	assert.equal(bookFor(me), mine, "my book is the same object after the ally's")
	assert.equal(mine.tablesBuilt, tables, "with its tables")
	assert.equal(bookFor(ally), theirs, "the ally's book is kept too")
})

test("book kept per entity: a change of the held weapon keeps the book, and reads the same combos as a rebuilt book", () => {
	resetBookCache()
	const magnum = gun(1, "magnum", 5, 30, 2)
	const shotgun = gun(2, "shotgun", 4, 22, 2, 5)
	const me = entity(1, [magnum, shotgun], [spark()])
	const book = bookFor(me)
	book.at(STATS)
	const tables = book.tablesBuilt
	me.weapon = shotgun
	assert.equal(bookFor(me), book, "same book after the swap")
	assert.equal(book.tablesBuilt, tables)
	for (const held of [magnum, shotgun]) {
		const kept = combosOf(book, held)
		resetBookCache()
		me.weapon = held
		const rebuilt = combosOf(bookFor(me), held)
		assert.deepEqual(kept, rebuilt, `${held.name} in hand`)
	}
})

test("book kept per entity: rebuilt when the items change or when its TP ceiling is too low", () => {
	resetBookCache()
	const me = entity(1, [gun(1, "magnum", 5, 30, 2)], [spark()])
	const book = bookFor(me)
	assert.equal(bookFor(me, 0), book)
	assert.notEqual(bookFor(me, 6), book, "10 + 6 TP > ceiling 10: rebuilt")
	const wider = bookFor(me)
	assert.equal(bookFor(me), wider, "the wider book replaces the old one")
	me.chips = []
	assert.notEqual(bookFor(me), wider, "a chip less: rebuilt")
})
