import assert from "node:assert/strict"
import test from "node:test"

// Combat d'équipe 55786859 (13 décembre 2026), tour 8 : Poireautecteur lance sa Perfusion (`drip`, cercle 2, soin cibles 31 : tout ce que la
// zone couvre) sur GrosPoivreau, un ennemi à la case voisine reçoit 165 PV. Le soin de zone sur un allié n'est plus proposé quand sa zone
// couvre un ennemi vivant de l'état, et il est revérifié sur le terrain avant le lancer. Avant : proposé et lancé.
const { withoutEnemyHeals } = await import("../dist/Classes/Plannification/BeamAllyAids.js")
const { aidRefusal } = await import("../dist/Classes/Plannification/BeamAimedCare.js")

const cell = (x, y) => ({ id: y * 100 + x, x, y })
const drip = { id: 10, name: "drip", cost: 5, minRange: 2, maxRange: 6, launchType: 7, area: 4 }
const cure = { id: 3, name: "cure", cost: 4, minRange: 0, maxRange: 5, launchType: 7, area: 1 }
const ally = { entity: { id: 2 }, cell: cell(10, 10), missing: 300 }
const aid = (chip, kind = "heal") => ({ chip, cost: chip.cost, ally, kind, heal: 100, boost: 0 })
const enemy = (x, y, life = 500) => ({ enemy: { id: 9 }, cell: cell(x, y), life })

test("a zone heal on an ally is not offered when its zone covers a living enemy", () => {
	const aids = [aid(drip), aid(cure), aid(drip, "boost")]
	// Ennemi à la case voisine (55786859 T8), puis au bord du cercle 2.
	assert.deepEqual(withoutEnemyHeals(aids, { enemies: [enemy(11, 10)] }), [aids[1], aids[2]], "the single-cell heal and the boost stay")
	assert.deepEqual(withoutEnemyHeals(aids, { enemies: [enemy(11, 11)] }), [aids[1], aids[2]])
	// Hors de la zone, ou mort : rien ne change (même tableau).
	const far = { enemies: [enemy(13, 10)] }
	assert.equal(withoutEnemyHeals(aids, far), aids)
	const dead = { enemies: [enemy(11, 10, 0)] }
	assert.equal(withoutEnemyHeals(aids, dead), aids)
})

test("before the cast: the zone heal is refused with an enemy in its zone on the field", () => {
	const foe = { id: 9, life: 400 }
	const friend = { id: 4, life: 200 }
	const entities = new Map([["11,10", foe], ["10,11", friend]])
	globalThis.Field = { cellFromXY: (x, y) => ({ x, y, entity: entities.get(`${x},${y}`) ?? null }) }
	globalThis.Fight = { getAliveEnemies: () => [foe] }
	const me = { id: 1 }
	const target = { id: 2, cell: cell(10, 10) }
	assert.match(aidRefusal(me, drip, target), /^enemy #9 in the zone of drip on #2/)
	assert.equal(aidRefusal(me, cure, target), null, "no zone: nothing to check")
	entities.delete("11,10")
	assert.equal(aidRefusal(me, drip, target), null, "an ally in the zone is fine")
})
