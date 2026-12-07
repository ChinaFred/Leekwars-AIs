import assert from "node:assert/strict"
import test from "node:test"

// Fiche 183 : contact d'un bulbe (`BulbContact.ts`), premier de ses tours (0 : le prochain) où il peut tirer. Forme mesurée sur l'archive
// (moindres carrés sur le poids du caillou, validation croisée par version) : 0 s'il tire ce tour (une case à ses PM, marche sans obstacle ni
// entité, d'où une puce à dégâts touche l'ennemi : portée, motif, vue, zone comprise) ; sinon 1 (retard mesuré, `BULB_CONTACT_DELAY`) +
// max(1, ⌈écart / (ses PM + PM de l'ennemi)⌉), écart = distance de Manhattan − portée − ses PM. Avant : ⌈écart / vitesse⌉ sans retard, 0 dès que
// la distance de Manhattan était sous sa portée et ses PM, même sans vue ni chemin.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { BULB_CONTACT_DELAY, contactTurn, livingContactOf } = await import("../dist/Classes/Plannification/BulbContact.js")
const { bulbModelOfEntity } = await import("../dist/Classes/Plannification/BookSummon.js")

const feature = (type, min, max) => ({ type, minValue: min, maxValue: max, turns: 0, targets: 31, modifiers: 0 })
/** Puce à dégâts du bulbe : portée 0 à 5, vue, tous motifs ; `area` : zone (3 : cercle de rayon 1). */
const shot = (area = 1) => ({
	id: 19, name: "pebble", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 5, needsLos: true, launchType: 7, maxUses: -1, area,
	features: [feature(1, 2, 34)]
})

/** Carte ouverte de -20 à 20 ; `walls` : cases obstacles ; `sight(from, to)` : ligne de vue (vraie par défaut). */
function field({ walls = [], sight = () => true } = {}) {
	const cells = new Map()
	const blocked = new Set(walls.map(([x, y]) => `${x},${y}`))
	const cellOf = (x, y) => {
		if (Math.abs(x) > 20 || Math.abs(y) > 20) return null
		const key = `${x},${y}`
		let cell = cells.get(key)
		if (cell === undefined) cells.set(key, cell = { id: (x + 20) * 41 + y + 20, x, y, obstacle: blocked.has(key), entity: null })
		return cell
	}
	globalThis.Field = { cellFromXY: cellOf, lineOfSight: (from, to) => sight(from, to) }
	return cellOf
}

/** Bulbe à 3 PM en (0, 0), une puce à dégâts `chip` ; ennemis à 3 PM (`mp`) aux cases données, vivants. */
function body(cellOf, chip = shot()) {
	const entity = { id: 2, name: "rocky_bulb", chips: [chip], maxLife: 200, maxTP: 6, maxMP: 3, strength: 0, agility: 0, magic: 0, wisdom: 0, science: 0 }
	return { id: 2, cell: cellOf(0, 0), model: bulbModelOfEntity(entity) }
}
const foes = (cellOf, cells, mp = 3) => cells.map(([x, y], i) => ({ id: 90 + i, life: 100, mp, cell: cellOf(x, y) }))

test("bulb contact (fiche 183): 0 when it can shoot this turn, else one turn of measured delay + the turns to close the gap", () => {
	assert.equal(BULB_CONTACT_DELAY, 1)
	const cellOf = field()
	const bulb = body(cellOf)
	assert.equal(livingContactOf(bulb, foes(cellOf, [[8, 0]])), 0, "a cell 3 MP away is 5 from the enemy: it shoots this turn")
	assert.equal(livingContactOf(bulb, foes(cellOf, [[9, 0]])), 2, "9 cells: no shot this turn; gap 1 closed in one turn, plus the delay")
	assert.equal(livingContactOf(bulb, foes(cellOf, [[14, 0]])), 2, "gap 14 - 5 - 3 = 6 at 3 + 3 MP: 1 turn, plus the delay")
	assert.equal(livingContactOf(bulb, foes(cellOf, [[20, 0]])), 3, "gap 12: 2 turns, plus the delay")
	assert.equal(livingContactOf(bulb, foes(cellOf, [[20, 0]], 0)), 1 + Math.ceil(12 / 3), "an enemy that does not move: its MP only")
	assert.equal(livingContactOf(bulb, foes(cellOf, [[20, 0], [-8, 0]])), 0, "the earliest of the enemies")
	// Ennemis morts ou hors du terrain : ignorés ; aucun : 0, la lecture d'avant.
	assert.equal(livingContactOf(bulb, [{ id: 90, life: 0, mp: 3, cell: cellOf(8, 0) }, { id: 91, life: 100, mp: 3, cell: cellOf(20, 0) }]), 3)
	assert.equal(livingContactOf(bulb, [{ id: 90, life: 100, mp: 3, cell: null }]), 0)
	assert.equal(livingContactOf(bulb, []), 0)
})

test("bulb contact (fiche 183): without sight or path, no shot this turn even within the Manhattan reach (before: 0)", () => {
	const blind = field({ sight: () => false })
	assert.equal(livingContactOf(body(blind), foes(blind, [[8, 0]])), 2, "no line of sight")
	const walled = field({ walls: [[1, 0], [-1, 0], [0, 1], [0, -1]] })
	assert.equal(livingContactOf(body(walled), foes(walled, [[7, 0]])), 2, "walled in: it cannot walk to a cell 5 from the enemy")
	assert.equal(livingContactOf(body(walled), foes(walled, [[5, 0]])), 0, "from its own cell: it shoots")
	// Un bulbe allié ou un poireau sur le chemin bloque la marche (case occupée), pas le bulbe lui-même.
	const crowded = field()
	for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) crowded(x, y).entity = { id: 50 + x + 3 * y }
	crowded(0, 0).entity = { id: 2 }
	assert.equal(livingContactOf(body(crowded), foes(crowded, [[7, 0]])), 2, "surrounded by entities")
})

test("bulb contact (fiche 183): an area chip shoots on a cell of its area next to the enemy, in sight; a direct chip does not", () => {
	// Vue sur toute case sauf celle de l'ennemi (12, 0) : la zone (cercle de rayon 1, facteur 0,8 à côté) le touche, visée sur une case voisine.
	const cellOf = field({ sight: (from, to) => !(to.x === 12 && to.y === 0) })
	const enemies = (cells) => foes(cellOf, cells)
	assert.equal(livingContactOf({ ...body(cellOf, shot(3)), cell: cellOf(4, 0) }, enemies([[12, 0]])), 0, "target (11, 0), 4 from (7, 0)")
	assert.equal(livingContactOf({ ...body(cellOf, shot(1)), cell: cellOf(4, 0) }, enemies([[12, 0]])), 2, "direct only: (7, 0) is in range, without sight")
})

test("bulb contact (fiche 183): unknown cell (a later summon from my cell): the summon range closes the gap, one turn of delay", () => {
	const cellOf = field()
	const { model } = body(cellOf)
	const at = (x, closer, mp = 3) => contactTurn(model, cellOf(0, 0), [{ cell: cellOf(x, 0), mp }], closer, null)
	assert.equal(at(11, 3), 1, "within 5 + 3 + 3: its first turn after the delay")
	assert.equal(at(17, 3), 2, "gap 6 at 3 + 3 MP")
	assert.equal(at(17, 3, 0), 3, "an enemy that does not move: gap 6 at 3 MP")
	assert.equal(contactTurn(model, cellOf(0, 0), [], 3, null), Number.POSITIVE_INFINITY, "no enemy: never")
})
