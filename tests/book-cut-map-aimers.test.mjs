// Carte de danger coupée et règle « qui me vise » lue case par case (manche Battle royale du tournoi d'IA, 26 décembre 2026, 10 poireaux) : la
// carte ne lisait que les 50 cases les plus proches sur 142 et toutes les autres valaient le pire de l'anneau ; le livre ne voyait aucune raison
// de s'éloigner. Une case non lue vaut au plus la somme des plus fortes parts lues des ennemis qui la visent.
import assert from "node:assert/strict"
import test from "node:test"
import { cutMapLine, readCutMap } from "../dist/Classes/Plannification/BookCutMap.js"

const cell = (x) => ({ id: x, x, y: 0 })
const part = (enemyId, damage) => ({ enemyId, name: `#${enemyId}`, damage })
/** Cases lues (0,0) : 300 (ennemi 7 : 120, ennemi 8 : 180) et (1,0) : 200 (7 : 100, 9 : 100), seule case de l'anneau. */
const known = () => new Map([
	[0, { cell: cell(0), x: 0, y: 0, danger: 300, parts: [part(7, 120), part(8, 180)] }],
	[1, { cell: cell(1), x: 1, y: 0, danger: 200, parts: [part(7, 100), part(9, 100)] }]
])
const unread = [cell(2), cell(3), cell(4)]

test("cut map: an unread cell is read at the sum of its aimers' strongest read parts when that is below the ring", () => {
	// (2,0) : l'ennemi 7 seul la vise ; (3,0) : quatre ennemis, dont le 10 sans part lue ; (4,0) : personne.
	const aimers = (at) => at.x === 2 ? [7] : at.x === 3 ? [7, 8, 9, 10] : []
	const map = known()
	const reading = readCutMap(map, unread, aimers)
	assert.deepEqual([map.get(2).danger, map.get(2).parts], [120, [part(7, 120)]], "one aimer: its strongest read part (120 on the first cell)")
	assert.equal(map.get(3).danger, 200, "120 + 180 + 100 + 180 for the enemy without a read part: above the ring, the ring reading stays")
	assert.deepEqual([map.get(4).danger, map.get(4).parts], [0, []], "nobody aims at the cell: no danger")
	assert.deepEqual([reading.lowered, reading.ringDanger, reading.unread], [2, 200, 3])
	assert.equal(cutMapLine(reading), "[Book] cut threat map: 2/5 cells read; 3 unread read at the ring max 200.0 (1 ring cells), 2 of them at the sum of their aimers' strongest parts")
})

test("cut map: without the per-cell rule every unread cell keeps the ring reading", () => {
	for (const aimers of [undefined, () => null]) {
		const map = known()
		const reading = readCutMap(map, unread, aimers)
		assert.deepEqual(unread.map((at) => map.get(at.id).danger), [200, 200, 200])
		assert.equal(reading.lowered, 0)
		assert.equal(cutMapLine(reading), "[Book] cut threat map: 2/5 cells read; 3 unread read at the ring max 200.0 (1 ring cells)")
	}
})
