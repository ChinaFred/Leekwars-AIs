// Cible désignée par le chef (`BookOptions.focus`, `BeamEnv.focus`) : l'état simulé contient tous les ennemis éligibles (victoire,
// danger, déplacement, soin, suite) ; tant que la cible désignée vit dans l'état, les tirs principaux, le candidat sans tir et le
// progrès ne portent que sur elle ; morte (tour réel ou simulé), le ciblage redevient libre.
import assert from "node:assert/strict"
import test from "node:test"
import { captureLines } from "./helpers/turn-world.mjs"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam, planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")
const { stayStill } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { expandTurn, selectTop } = await import("../dist/Classes/Plannification/BookBeam.js")
const { resetBookCache, catalogFor } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { BookBudget } = await import("../dist/Classes/Plannification/BookBudget.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const quiet = () => { const config = new LogConfig(); config.setAll(false); initLeekLogging(config) }
quiet()

const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const magnum = () =>
	({ id: 1, name: "magnum", cost: 5, minRange: 1, maxRange: 7, needsLos: false, launchType: 7, maxUses: 2, area: 1, features: [feature(1, 75, 75)] })
const chip = (id, name, cost, cooldown, damage) => ({
	id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 7, needsLos: false, launchType: 7, maxUses: -1, area: 1,
	features: [feature(1, damage, damage)]
})

/**
 * Moi en (6,5), 300 PV, 12 PT, `mp` PM ; magnum (5 PT, 75) en main, flame (4 PT, 55) et spark (3 PT, 40). Ennemis `[x, y, PV]` (#2, #3…).
 * `parts(cell)` : part de chaque ennemi dans le danger de la case (`ThreatMap.breakdownAt`), le danger est leur somme.
 */
function world({ mp = 1, enemies, parts = () => ({}) }) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = magnum()
	const me = {
		id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp, tp: 12, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips: [chip(10, "flame", 4, 2, 55), chip(11, "spark", 3, 1, 40)],
		effects: [], launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) }
	}
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: Math.max(hp, 400), mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn: 4, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 4)
	const threat = new ThreatMap(me.id, 4, new Map([...reachable.entries()].map(({ cell, cost }) => {
		const breakdown = Object.entries(parts(cell)).filter(([, damage]) => damage > 0).map(([id, damage]) => ({ enemyId: Number(id), name: `#${id}`, damage }))
		return [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: breakdown.reduce((sum, part) => sum + part.damage, 0), breakdown }]
	})), { candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, foes, cells, profile: new LeekProfile(), context: { reachable, threat } }
}

/**
 * Suiveur, cible désignée A (#2, 81 PV, achevable en 7 PT) ; B (#3, 400 PV). Cases atteignables (1 PM) et parts du danger (A, B) :
 * X (7,5) 0 + 320, Y (6,4) 400 + 0, (6,5) 200 + 400, (5,5) 300 + 350, (6,6) 250 + 330. Sur X, B seul tue (320 >= 300 PV) ; sur Y,
 * la mort de A retire tout le danger.
 */
const PARTS = { "7,5": [0, 320], "6,4": [400, 0], "6,5": [200, 400], "5,5": [300, 350], "6,6": [250, 330] }
const trap = () => world({ enemies: [[10, 5, 81], [10, 7, 400]], parts: (cell) => {
	const [a, b] = PARTS[`${cell.x},${cell.y}`] ?? [500, 500]
	return { 2: a, 3: b }
} })
const at = (cell) => `${cell.x},${cell.y}`
const byScore = (steps, keep) => steps.filter(keep).sort((a, b) => b.score - a.score)[0]

test("regression: killing the designated target while another enemy lives is not a win, the plan leaves B's lethal cell", () => {
	// Avant : état réduit à A, la mise à mort de A gagnait (exposition 0) ; à score égal (121,5), le moindre danger brut gardait X
	// (320 contre 400 sur Y), où B seul tue. Après : sur X, 320 restent exposés après la mort de A (létal, -1058,5 tout sur A) ; sur Y,
	// A tuée retire tout le danger, et la suite frappe B (A morte : ciblage libre) : 81 + 75 + 0,5 x 81 = 196,5.
	const w = trap()
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, focus: 2 })
	const chosen = run.result.best.steps[0]
	assert.deepEqual([chosen.target.enemy.id, at(chosen.finalCell), chosen.outcome.won, chosen.lethal, chosen.danger], [2, "6,4", false, false, 0],
		"A killed from Y, not a win (before: final cell 7,5, won, danger 320)")
	assert.deepEqual([chosen.follow?.target.enemy.id, chosen.outcome.damage, chosen.score], [3, 156, 196.5], "A dead: the follow-up hits B")
	const onX = byScore(run.trace.candidates, (step) => at(step.finalCell) === "7,5" && step.target?.enemy.id === 2 && step.follow === null)
	assert.deepEqual([onX.outcome.won, onX.lethal, onX.danger, onX.outcome.exposed, onX.score], [false, true, 320, 320, -1058.5], "the kill on X is lethal")
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 1, focus: 2 })
	assert.deepEqual([plan.target.id, at(plan.destination), plan.danger, plan.followUp?.target.id], [2, "6,4", 0, 3])
	assert.deepEqual(plan.state.enemies.map(({ enemy }) => enemy.id), [2, 3], "the plan's state holds every enemy (execution check)")
})

test("simulated turns: after the designated target dies on the real turn, turn 2 exists and targets B", () => {
	// Avant : sans ennemi vivant dans l'état, le tour 2 n'existait pas (« combat gagné »), un seul pas par enchaînement.
	const w = trap()
	const run = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, focus: 2 })
	assert.equal(run.result.depth, 2)
	assert.equal(run.result.best.steps.length, 2, "a second turn is simulated")
	assert.ok(run.result.beam.every((node) => node.steps.length === 2))
	assert.equal(run.result.best.steps[1].target?.enemy.id, 3, "turn 2 hits B")
	// B a avancé de ses 3 PM vers ma case finale Y (6,4) : (10,7) -> (8,6).
	assert.equal(at(run.result.best.steps[1].target.cell), "8,6", "B moves on the simulated enemy phase")
})

test("restricted targeting: while the designated target lives, no main shot on B and progress toward it only", () => {
	// A (#2, 1000 PV) hors de portée en (20,5) ; B (#3, 100 PV) à 3 cases. Sans ordre, le livre tue B ; avec l'ordre, aucun tir
	// principal sur B, et le progrès mesure l'approche de A (vers la droite).
	const w = world({ mp: 3, enemies: [[20, 5, 1000], [3, 5, 100]] })
	const free = planBeam(w.me, w.context, w.profile, { depth: 1 })
	assert.equal(free.result.best.steps[0].target?.enemy.id, 3, "control: without orders, B is shot")
	const run = planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true, focus: 2 })
	const toA = (cell) => Math.abs(cell.x - 20) + Math.abs(cell.y - 5)
	for (const step of run.trace.candidates) {
		assert.ok(step.target === null || step.target.enemy.id === 2, step.key)
		assert.equal(step.follow, null)
		assert.equal(step.outcome.progress, 14 - toA(step.finalCell), `progress toward A: ${step.key}`)
	}
	for (const node of run.result.beam) for (const step of node.steps) {
		assert.ok(step.target === null || step.target.enemy.id === 2, `no shot on B while A lives: ${node.key}`)
		assert.equal(step.follow, null)
	}
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 1, focus: 2 })
	assert.deepEqual([plan.target.id, at(plan.destination), plan.weaponShots], [2, "9,5", 0], "no-shot plan: target and approach toward A, not the nearest B")
	assert.deepEqual(plan.state.enemies.map(({ enemy }) => enemy.id), [2, 3])
})

test("journal: team focus while it lives, enemy heal over every enemy of the state", () => {
	const w = trap()
	const config = new LogConfig(); config.setAll(false); config.setEnabled("planning", true); initLeekLogging(config)
	try {
		const lines = captureLines(() => planBeam(w.me, w.context, w.profile, { depth: 1, focus: 2, healOf: () => 10 }))
		assert.ok(lines.includes("[Book] team focus enemy0 #2: other enemies not targeted while it lives"), lines.join("\n"))
		assert.ok(lines.includes("[Book] enemy heal per simulated turn: enemy0 #2 10.0, enemy1 #3 10.0"), lines.join("\n"))
	} finally { quiet() }
})

/** Ordre de `betterStep` (`BookBeam.ts`) : non létal d'abord, score, danger, PT, PM. */
const byRank = (a, b) => Number(a.lethal) - Number(b.lethal) || b.score - a.score || a.danger - b.danger || a.tpUsed - b.tpUsed ||
	a.beforeMp + a.afterMp - b.beforeMp - b.afterMp

test("simulated turn with a designated target: pruned scoring identical to the built steps (alive or dead, retreat, duel)", () => {
	const parts = (cell) => ({ 2: cell.y <= 5 ? 60 : 10, 3: cell.y >= 5 ? 100 : 30, 4: 40 })
	for (const aLife of [81, 1000, 0]) for (const allowRetreat of [true, false]) for (const duel of [null, { accept: 2, riskScale: 0.5, beyond: 1 }]) {
		const w = world({ enemies: [[10, 5, 81], [10, 7, 60], [12, 5, 500]] })
		const catalog = catalogFor(w.me)
		const toZone = (cells) => ({ cells, byKey: new Map(cells.map((entry, i) => [entry.cell.x * 4096 + entry.cell.y, i])) })
		const env = () => {
			const budget = new BookBudget()
			budget.link(catalog.book)
			return {
				me: w.me, catalog, objective: objectiveOf(w.profile.weights), budget, rootMpGain: 0, mover: stayStill, allowRetreat, summon: null, duel, focus: 2,
				meter: { candidates: 0, retreat: 0, support: 0, summon: 0, lineOfSight: 0 },
				zone: (state, k, mp) => toZone([...computeReachableCells({ id: w.me.id, cell: state.cell }, mp, 4 + k).entries()]),
				dangerAt: (cell) => Object.values(parts(cell)).reduce((sum, value) => sum + value, 0), partAt: (cell, id) => parts(cell)[id] ?? 0,
				lineOfSight: () => true, aim: () => 0, enemyHeal: () => 0, supportAllowed: () => ({ heal: true, shield: true })
			}
		}
		const state = {
			cell: w.me.cell, life: 150, tp: 12, mp: 3, cooldowns: catalog.chips.map(() => 0), buffs: [], shields: [], bulbs: [],
			enemies: w.foes.map((enemy, i) => ({ enemy, cell: enemy.cell, life: i === 0 ? aLife : enemy.life })),
			held: catalog.book.items.findIndex((item) => item.ref === w.me.weapon)
		}
		const full = []
		const pruned = []
		expandTurn(env(), state, 1, full)
		expandTurn(env(), state, 1, pruned, 5)
		const label = `A ${aLife}, retreat ${allowRetreat}, ${duel === null ? "no duel" : "duel"}`
		// A vivante : tirs principaux sur A seule (suite possible après sa mort) ; A morte : B et C ciblés.
		const targets = new Set(full.map((step) => step.target?.enemy.id ?? null))
		assert.deepEqual([...targets].filter((id) => id !== null).sort(), aLife > 0 ? [2] : [3, 4], `${label}: main targets`)
		if (aLife === 81) assert.ok(full.some((step) => step.follow !== null), `${label}: follow-up after the kill of A`)
		const top = (sink) => selectTop(sink, 5, byRank).map((step) => [step.key, step.score, step.danger, step.lethal, step.outcome.progress])
		assert.deepEqual(top(pruned), top(full), `${label}: pruned scoring = built steps`)
	}
})
