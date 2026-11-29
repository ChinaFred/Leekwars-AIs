import assert from "node:assert/strict"
import test from "node:test"
import { passiveApproach, PASSIVE_APPROACH_TURNS } from "../dist/Classes/Plannification/PassiveApproach.js"
import { StagnationTracker } from "../dist/Classes/Context/StagnationTracker.js"
import { PASSIVE_DANGER_LIFE_FRACTION } from "../dist/Classes/Plannification/TacticalScore.js"
import { installGlobals } from "./helpers/turn-world.mjs"
import { cells, at, world, distance, KASSBI_STUCK, ENEMY_CORNER } from "./helpers/fight-54940819-world.mjs"

// Combat 55039476 : nul en 64 tours, l'ennemi tient sa distance (kite), cycle de 6 tours sans tir (0 à 3 PT utilisés, `passive`
// qui monte). Monde du combat 54940819 (carte et armes de ce test), ennemi qui alterne deux cases voisines (il « bouge » : la
// sortie de stagnation, réservée aux ennemis immobiles, ne s'applique pas). Après PASSIVE_APPROACH_TURNS tours passifs, le plan
// est une approche par la marche, jamais un boost ou « rien » ; les PV et le danger gardent la dernière parole.
installGlobals()
const quiet = (action) => { const original = console.log; try { console.log = () => {}; return action() } finally { console.log = original } }

/** Compteur après `idle` tours sans dégâts, Kassbi immobile en 187, ennemi alternant entre deux cases voisines. */
function passive(idle) {
	const tracker = new StagnationTracker()
	const e = (turn) => turn % 2 === 0 ? ENEMY_CORNER : OTHER
	tracker.observe(11, 60, 11)
	for (let turn = 12; turn < 12 + idle; turn++) {
		tracker.noteEnemyPositions(String(e(turn)))
		tracker.observe(turn, 60, 11, 0, 1)
	}
	return tracker
}
const east = at(cells[ENEMY_CORNER].x + 1, cells[ENEMY_CORNER].y)
const OTHER = east && !east.obstacle ? east.id : at(cells[ENEMY_CORNER].x, cells[ENEMY_CORNER].y + 1).id

test("threshold: below PASSIVE_APPROACH_TURNS the book plays, at the threshold the plan is a walking approach", () => {
	assert.equal(PASSIVE_APPROACH_TURNS, 3)
	const below = passive(PASSIVE_APPROACH_TURNS - 1)
	assert.equal(below.passiveTurns < PASSIVE_APPROACH_TURNS, true)
	assert.equal(below.active, false, "enemy moves: the stagnation escape alone would not act")
	let w = world({ turn: 14, e: OTHER, stagnation: below })
	assert.equal(quiet(() => passiveApproach(w.me, w.context)), null)
	const at3 = passive(PASSIVE_APPROACH_TURNS + 1)
	assert.ok(at3.passiveTurns >= PASSIVE_APPROACH_TURNS)
	assert.equal(at3.active, false)
	w = world({ turn: 16, e: OTHER, stagnation: at3 })
	const plan = quiet(() => passiveApproach(w.me, w.context))
	assert.ok(plan, "approach plan")
	assert.equal(plan.progressModel, "stagnation walk route")
	assert.ok(plan.afterMp > 0 && plan.afterMp <= w.me.mp)
	assert.equal(plan.weaponShots, 0)
	assert.equal(plan.boost, undefined)
	assert.ok(plan.stagnation.walkAfter < plan.stagnation.walkBefore)
	assert.ok(plan.danger < w.me.life * PASSIVE_DANGER_LIFE_FRACTION)
})

test("survival guard: every closer cell lethal -> no forced approach (the book plays)", () => {
	const tracker = passive(PASSIVE_APPROACH_TURNS + 1)
	const open = world({ turn: 16, e: OTHER, stagnation: tracker })
	const chosen = quiet(() => passiveApproach(open.me, open.context)).destination.id
	const w = world({ turn: 16, e: OTHER, stagnation: tracker, dangerOverride: (cell) => cell.id === KASSBI_STUCK ? null : 1e6 })
	assert.equal(quiet(() => passiveApproach(w.me, w.context)), null)
	const tolerated = world({ turn: 16, e: OTHER, stagnation: tracker,
		dangerOverride: (cell) => cell.id === chosen ? w.me.life * PASSIVE_DANGER_LIFE_FRACTION : null })
	const plan = quiet(() => passiveApproach(tolerated.me, tolerated.context))
	assert.ok(plan === null || plan.destination.id !== chosen, "a cell at danger >= 0.75 x life is never chosen")
})

test("exposure preference (fight 55085902): a safe cell wins although a closer cell is more exposed than mine", () => {
	const tracker = passive(PASSIVE_APPROACH_TURNS + 1)
	const open = world({ turn: 16, e: OTHER, stagnation: tracker })
	const control = quiet(() => passiveApproach(open.me, open.context))
	assert.ok(control && control.danger === 0 && control.stagnation.walkAfter > 0, "control: the safe approach, outside the firing zone")
	// Les cases que la borne de PV écartait (danger >= 0,75 x PV, plus proches à pied que `control`) passent à 100 : exposées, tolérées.
	const limit = open.me.life * PASSIVE_DANGER_LIFE_FRACTION
	const w = world({ turn: 16, e: OTHER, stagnation: tracker, dangerOverride: (cell, native) => native >= limit ? 100 : null })
	const plan = quiet(() => passiveApproach(w.me, w.context))
	assert.equal(plan?.destination.id, control.destination.id)
	assert.equal(plan.danger, 0)
})

test("exposure preference, accepted limit: no cell at danger <= mine is closer -> the walk still crosses the exposed band", () => {
	const tracker = passive(PASSIVE_APPROACH_TURNS + 1)
	const w = world({ turn: 16, e: OTHER, stagnation: tracker, dangerOverride: (cell) => cell.id === KASSBI_STUCK ? null : 100 })
	const plan = quiet(() => passiveApproach(w.me, w.context))
	assert.ok(plan, "historical behaviour kept: the passivity crosses the frontier")
	assert.equal(plan.danger, 100)
})

test("turn(): from the threshold on, an enemy that keeps moving no longer gets the book search, the turn approaches", async () => {
	const { turn } = await import("../dist/Main/Kassbi_Book.js")
	const { stagnation } = await import("../dist/Brain/TurnObservation.js")
	const turns = []
	for (let t = 11; t <= 18; t++) {
		const w = world({ turn: t, k: KASSBI_STUCK, e: t % 2 === 0 ? ENEMY_CORNER : OTHER, enemyLife: 60 })
		const lines = [], original = console.log
		try { console.log = (message) => lines.push(String(message)); turn() } finally { console.log = original }
		turns.push({ t, passive: stagnation.passiveTurns, events: [...w.me.events], lines })
	}
	const forced = turns.filter((m) => m.passive >= PASSIVE_APPROACH_TURNS)
	assert.ok(forced.length > 0, JSON.stringify(turns.map(({ t, passive, events }) => ({ t, passive, events }))))
	for (const m of forced) {
		const summary = JSON.stringify({ t: m.t, passive: m.passive, events: m.events })
		assert.ok(m.lines.some((line) => line.includes("[Tactical] passive approach:")), summary)
		assert.ok(!m.lines.some((line) => line.includes("[Book] profile")), `book search skipped: ${summary}`)
		assert.ok(m.events.some((event) => event.startsWith("move:")), summary)
	}
	for (const m of turns.filter((x) => x.passive < PASSIVE_APPROACH_TURNS)) {
		assert.ok(!m.lines.some((line) => line.includes("[Tactical] passive approach:")), `no forced approach below threshold (T${m.t})`)
	}
})
