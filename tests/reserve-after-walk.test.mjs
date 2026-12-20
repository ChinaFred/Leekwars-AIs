import assert from "node:assert/strict"
import test from "node:test"
import { planAct } from "../dist/Brain/PlanActScenario.js"
import { EnemyMemory } from "../dist/Classes/Context/EnemyMemory.js"
import { engineLineOfSight } from "./helpers/engine-sight.mjs"
import { installGlobals } from "./helpers/turn-world.mjs"
import { cells, at, world, KASSBI_STUCK, ENEMY_CORNER } from "./helpers/fight-54940819-world.mjs"

// Combat 55085902 (tours 9, 15 et 20) : la marche d'impasse arrive en zone de tir avec des PM et des PT. Le plan B qui tire ensuite jouait
// sans carte de danger (`reachable: null, threat: null`, « danger unknown; geometric fallback ») : repli géométrique `moveAwayFrom`.
// Il reçoit désormais la carte de danger du DÉBUT du tour (`TacticalContext.startThreat`), valable après la marche : elle ne dépend pas de
// ma case et couvre mes cases atteignables d'après la marche. Les valeurs de danger de ces tests viennent du vrai `ThreatMap` du dépôt.
installGlobals()
const quiet = (action) => {
	const lines = [], original = console.log
	try { console.log = (message) => lines.push(String(message)); action() } finally { console.log = original }
	return lines
}

// --- 1. La carte du début du tour reste valable après une marche (domaine et indépendance de ma case) ------------------------------

/** Mur à x = 8 percé en (8, 5), allié en (7, 5) devant la brèche, ennemi à tir de portée 8 en (14, 5) : le danger varie selon la case. */
function sightWorld() {
	globalThis.Effect = { DAMAGE: 1, HEAL: 2, ABSOLUTE_SHIELD: 3, RELATIVE_SHIELD: 4, POISON: 5, BUFF_STRENGTH: 6 }
	const grid = new Map(), entities = new Map()
	for (let x = 0; x < 21; x++) for (let y = 0; y < 11; y++) grid.set(`${x},${y}`, { id: y * 21 + x, x, y, empty: true, obstacle: false, entity: null })
	const cellAt = (x, y) => grid.get(`${x},${y}`) ?? null
	for (let y = 0; y < 11; y++) if (y !== 5) cellAt(8, y).obstacle = true
	globalThis.Field = { cellFromXY: cellAt,
		lineOfSight: engineLineOfSight(cellAt, () => globalThis.Fight.me?.cell ?? null, (id) => entities.get(id)?.cell ?? null) }
	const place = (entity, x, y) => {
		if (entity.cell) entity.cell.entity = null
		const cell = cellAt(x, y)
		cell.entity = entity; entity.cell = cell; entities.set(entity.id, entity)
		return entity
	}
	const gun = { id: 40, name: "gun", cost: 3, minRange: 1, maxRange: 8, needsLos: true, features: [{ type: 1, minValue: 10, maxValue: 20 }] }
	const entity = (id, mp, extra = {}) => ({ id, name: `e${id}`, level: 10, life: 100, maxLife: 100, mp, tp: 10, cell: null, strength: 0,
		weapon: null, weapons: [], chips: [], effects: [], launchedEffects: [], ...extra })
	const me = place(entity(1, 4), 5, 5), ally = place(entity(3, 3), 7, 5), enemy = place(entity(2, 3, { weapon: gun }), 14, 5)
	/** Début du tour de `me` (appelant `Fight.me`) à sa case et ses PM du moment, dans une mémoire neuve. */
	const startOfTurn = () => {
		const memory = new EnemyMemory()
		globalThis.Fight = { turn: 1, me }
		memory.identify(enemy, 1); memory.update(enemy, me, 1, 1)
		memory.updateReachable(me, [ally], [enemy], 1)
		memory.updateThreatMap(me, [enemy], 1, [], [me, ally])
		return memory
	}
	return { me, startOfTurn, walkTo: (cell, cost) => { place(me, cell.x, cell.y); me.mp = 4 - cost }, home: me.cell }
}

test("after any walk, the map of the turn start covers every reachable cell and reads what a map rebuilt from there reads", () => {
	const w = sightWorld()
	const memory = w.startOfTurn()
	const start = memory.getThreatMap(), reachable = memory.getReachable(1)
	assert.equal(start.truncated || start.inputsTruncated, false)
	assert.equal(start.candidateCells, reachable.size)
	const seen = new Set()
	let compared = 0
	for (const { cell: destination, cost } of [...reachable.entries()].filter((entry) => entry.cost > 0)) {
		w.walkTo(destination, cost)
		const rebuilt = w.startOfTurn()
		for (const { cell } of rebuilt.getReachable(1).entries()) {
			assert.notEqual(start.dangerAt(cell), null, `cell (${cell.x},${cell.y}) after a walk to (${destination.x},${destination.y}) is in the map of the turn start`)
			assert.equal(rebuilt.getThreatMap().dangerAt(cell), start.dangerAt(cell), `danger of (${cell.x},${cell.y}) after a walk to (${destination.x},${destination.y})`)
			seen.add(start.dangerAt(cell)); compared++
		}
		w.walkTo(w.home, 0)
	}
	assert.ok(compared > 100 && seen.size >= 2, `not vacuous: ${compared} cells, dangers ${[...seen]}`)
})

// --- 2. Le plan B qui tire après la marche lit cette carte, ou rien --------------------------------------------------------------

/** Kassbi (4 PM) en 82, ennemi en coin ; marche de 2 PM jusqu'en 48 (zone de tir), puis `planAct` comme `BookTurn` : plan B avec la carte du tour. */
function afterWalk({ startThreat = true, tweak = () => {} } = {}) {
	const w = world({ turn: 16, k: 82, e: ENEMY_CORNER, enemyLife: 60 })
	w.me.moveAwayFrom = (target, limit) => { w.me.events.push(`away:${limit}`); return 0 }
	// Une puce lancée coûte ses PT, comme dans le jeu (la suite des tirs du plan B lit les PT restants).
	w.me.useChip = function (item) { this.tp -= item.cost; this.events.push(`chip:${item.name}`); return 1 }
	const state = { turn: 16, enemies: [{ enemy: w.enemy, cell: w.enemy.cell }] }
	w.me.moveToward(cells[48], 2)
	tweak(w, state)
	const lines = quiet(() => planAct(w.me, w.profile, { reachable: null, threat: null, ...(startThreat ? { startThreat: { threat: w.threat, state } } : {}) }))
	return { w, lines }
}
const started = (lines) => lines.find((line) => line.startsWith("[Reserve] start;"))

test("after a walk, the reserve plan models the danger of the turn start: shoots, then retreats to a strictly lower modeled danger", () => {
	const { w, lines } = afterWalk()
	assert.match(started(lines), /^\[Reserve\] start; danger modeled \(all enemies; map of the turn start, after the walk\); PM 2;/)
	assert.deepEqual(w.me.events, ["move:48", "chip:ice", "chip:ice", "move:82"])
	const retreat = lines.find((line) => line.includes('"phase":"retreat"'))
	assert.ok(retreat, lines.join("\n"))
	assert.ok(JSON.parse(retreat.slice(retreat.indexOf("{"))).destinationDanger < JSON.parse(retreat.slice(retreat.indexOf("{"))).originDanger)
	assert.ok(!lines.some((line) => line.includes("danger unknown") || line.includes("geometric retreat") || line.includes('"mode":"geometric"')))
})

const unusableMaps = {
	"no map of the turn start (control: before this change, always)": { startThreat: false },
	"another turn": { tweak: (w, state) => { state.turn = 15 } },
	"an enemy moved since the map": { tweak: (w, state) => { state.enemies = [{ enemy: w.enemy, cell: cells[ENEMY_CORNER - 1] }] } },
	"another enemy count": { tweak: (w, state) => { state.enemies = [] } },
	"truncated map": { tweak: (w) => { w.threat.truncated = true } },
	"truncated map inputs": { tweak: (w) => { w.threat.inputsTruncated = true } },
	"map of another leek": { tweak: (w) => { w.threat.entityId = 99 } },
	"map of another turn": { tweak: (w) => { w.threat.turn = 15 } },
	"map built on another number of enemies": { tweak: (w) => { w.threat.enemyCount = 2 } },
	"a reachable cell missing from the map": {
		tweak: (w) => { const read = w.threat.dangerAt.bind(w.threat); w.threat.dangerAt = (cell) => cell.id === 82 ? null : read(cell) }
	},
	"a non-finite danger": {
		tweak: (w) => { const read = w.threat.dangerAt.bind(w.threat); w.threat.dangerAt = (cell) => cell.id === 82 ? NaN : read(cell) }
	}
}
for (const [name, options] of Object.entries(unusableMaps)) {
	test(`after a walk, ${name}: unknown danger, geometric retreat, never a fictitious danger`, () => {
		const { w, lines } = afterWalk(options)
		assert.match(started(lines), /^\[Reserve\] start; danger unknown; geometric fallback;/)
		assert.ok(!lines.some((line) => line.includes("danger modeled")))
		assert.ok(!w.me.events.includes("move:82"), "no modeled retreat")
		assert.deepEqual(w.me.events, ["move:48", "chip:ice", "chip:ice", "away:2"], "the geometric retreat, with all the remaining PM")
	})
}

// Case voisine de ENEMY_CORNER où l'ennemi alterne (comme `passive-approach-fight-55039476.test.mjs`).
const east = at(cells[ENEMY_CORNER].x + 1, cells[ENEMY_CORNER].y)
const OTHER = east && !east.obstacle ? east.id : at(cells[ENEMY_CORNER].x, cells[ENEMY_CORNER].y + 1).id

// --- 3. Câblage : le tour joué par `turn()` après des tours passifs ---------------------------------------------------------------

// Fiche 307 : l'approche passive (marche sans PT, puis tir confié au plan B avec la carte du début du tour) est retirée. Au même tour
// (5 tours passifs, Kassbi en 82, à 2 pas de la zone de tir), le livre joue seul la marche ET le tir, sans plan B. Avant : marche en 48,
// deux glaces du plan B, recul en 82. `TacticalContext.startThreat` n'a plus d'appelant dans `src/` (repli gelé, sections 1 et 2).
test("turn(): after passive turns the book plays the walk and the shot in one plan, no reserve plan after a walk", async () => {
	const { turn } = await import("../dist/Main/Kassbi_Book.js")
	const { stagnation } = await import("../dist/Brain/TurnObservation.js")
	let last = null
	for (let t = 11; t <= 16; t++) {
		const w = world({ turn: t, k: t === 16 ? 82 : KASSBI_STUCK, e: t % 2 === 0 ? ENEMY_CORNER : OTHER, enemyLife: 60 })
		last = { w, lines: quiet(() => turn()) }
	}
	const { w, lines } = last
	assert.ok(stagnation.passiveTurns >= 3, `passive turns: ${stagnation.passiveTurns}`)
	assert.ok(!lines.some((line) => line.includes("passive approach") || line.startsWith("[Reserve]")), lines.join("\n"))
	const chosen = lines.find((line) => line.startsWith("[Book] chosen:")) ?? ""
	assert.match(chosen, /^\[Book\] chosen: \[\d+>\d+ [a-z_]+.* dmg [1-9]/, "the book's plan shoots")
	assert.ok(w.me.events[0].startsWith("move:") && w.me.events.slice(1).some((event) => event.startsWith("chip:")), w.me.events.join(","))
})
