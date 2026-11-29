import assert from "node:assert/strict"
import test from "node:test"
import { engineLineOfSight } from "./helpers/engine-sight.mjs"

globalThis.Color = { rgb: () => 0 }
globalThis.Debug = { log() {}, pause() {} }
globalThis.Effect = { DAMAGE: 1, HEAL: 2, ABSOLUTE_SHIELD: 3, RELATIVE_SHIELD: 4, POISON: 5, BUFF_STRENGTH: 6 }
globalThis.Fight = { turn: 1 }

const { EnemyMemory } = await import("../dist/Classes/Context/EnemyMemory.js")

/**
 * Grille 21 × 21 sans obstacle ; `Field.lineOfSight` = algorithme du moteur (`helpers/engine-sight.mjs`) : une entité vivante bloque,
 * sauf aux cases de départ et d'arrivée et à celle de l'appelant (`Fight.me`).
 */
function makeWorld() {
	const cells = new Map()
	for (let x = 0; x < 21; x++) {
		for (let y = 0; y < 21; y++) cells.set(`${x},${y}`, { id: y * 21 + x, x, y, empty: true, obstacle: false, entity: null })
	}
	const cellAt = (x, y) => cells.get(`${x},${y}`) ?? null
	globalThis.Field = { cellFromXY: cellAt, lineOfSight: engineLineOfSight(cellAt, () => globalThis.Fight.me?.cell ?? null) }
	return {
		cell: cellAt,
		place(entity, x, y) {
			if (entity.cell) entity.cell.entity = null
			const cell = cellAt(x, y)
			cell.entity = entity
			entity.cell = cell
			return entity
		}
	}
}

const gun = { id: 40, name: "gun", cost: 3, minRange: 1, maxRange: 10, needsLos: true, features: [{ type: 1, minValue: 10, maxValue: 20 }] }

function makeEntity(id, mp, extra = {}) {
	return {
		id, name: `e${id}`, level: 10, life: 100, maxLife: 100, mp, tp: 10, cell: null, strength: 0,
		weapon: null, weapons: [], chips: [], effects: [], launchedEffects: [], ...extra
	}
}

/** Début du tour de `me` (appelant `Fight.me`) : observation de l'ennemi, cases atteignables, carte de danger (alliés du jeu, moi compris). */
function myTurn(memory, turn, me, allies, enemy) {
	globalThis.Fight = { turn, me }
	memory.identify(enemy, turn)
	memory.update(enemy, me, turn, 1)
	memory.updateReachable(me, allies, [enemy], turn)
	return memory.updateThreatMap(me, [enemy], turn, [], [me, ...allies])
}

// Tir de l'ennemi : 3 tirs de 15 (10 PT, coût 3).
const SHOTS = 45

test("sight cache: a pair blocked by an entity that has since moved or died is asked again", () => {
	const world = makeWorld()
	const memory = new EnemyMemory()
	const me = world.place(makeEntity(1, 0), 10, 5)
	const enemy = world.place(makeEntity(2, 0, { weapon: gun, weapons: [gun] }), 2, 5)
	const bulb = world.place(makeEntity(3, 0), 6, 5) // sur le segment (2,5) → (10,5)

	myTurn(memory, 1, me, [bulb], enemy)
	assert.equal(memory.getThreatMap().dangerAt(me.cell), 0, "le bulbe cache ma case")

	world.place(bulb, 6, 6)
	const moved = myTurn(memory, 2, me, [bulb], enemy)
	assert.equal(memory.getThreatMap().dangerAt(me.cell), SHOTS, "avant : réponse du tour 1 gardée en cache, danger 0")
	assert.equal(moved.lineOfSightCalls, 1)

	world.place(bulb, 6, 5)
	myTurn(memory, 3, me, [bulb], enemy)
	assert.equal(memory.getThreatMap().dangerAt(me.cell), 0)
	bulb.life = 0
	myTurn(memory, 4, me, [bulb], enemy)
	assert.equal(memory.getThreatMap().dangerAt(me.cell), SHOTS, "un bulbe mort ne cache plus ma case")
})

test("sight cache: an answer seen during a bulb's turn (my body on the segment) is not reused at my turn", () => {
	// Combat 55084891 tour 16 : paire 338 → 212 bloquée par Kassbi au tour d'un bulbe, visible au tour de Kassbi.
	const world = makeWorld()
	const memory = new EnemyMemory()
	const me = world.place(makeEntity(1, 2), 6, 5)
	const enemy = world.place(makeEntity(2, 0, { weapon: gun, weapons: [gun] }), 2, 5)
	const bulb = world.place(makeEntity(3, 1), 9, 5)
	const behindMe = world.cell(8, 5)

	globalThis.Fight = { turn: 1, me: bulb }
	const bulbView = memory.updateAllyContext(bulb, 1, [enemy], [], {}, [me, bulb])
	assert.equal(bulbView.threat.dangerAt(behindMe), 0, "au tour du bulbe, mon corps bloque la vue")

	myTurn(memory, 2, me, [bulb], enemy)
	const mine = memory.getThreatMap()
	assert.equal(mine.dangerAt(behindMe), SHOTS, "avant : réponse du tour du bulbe gardée, danger 0")

	// Même tour, même appelant, mêmes positions : la carte à PM + gain réutilise toutes les lignes de vue de la carte du tour.
	const again = memory.threatMapFor(me, memory.getReachable(me.id), 2)
	assert.equal(again.dangerAt(behindMe), SHOTS)
	assert.equal(again.lineOfSightCalls, 0)
})
