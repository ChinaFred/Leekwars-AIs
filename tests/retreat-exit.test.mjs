import assert from "node:assert/strict"
import test from "node:test"

// Fiche 158 : repli à deux candidats (`BeamRetreatExit.ts`). Choix de la case de meilleure sortie, gardes : terrain ouvert (décision
// inchangée), budget (groupe sauté, COUPURE en clair).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
globalThis.Chest ??= class Chest {}
const { planBeam, planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { exitChoiceOf } = await import("../dist/Classes/Plannification/BeamRetreatExit.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { buildThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, getLogConfig, LogConfig, LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
const { captureLines } = await import("./helpers/turn-world.mjs")

const quiet = new LogConfig(); quiet.setAll(false); initLeekLogging(quiet)

const feature = (type, min, max) => ({ type, minValue: min, maxValue: max, turns: 0, targets: 31, modifiers: 0 })
const gun = () => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
const blaster = () => ({ id: 60, name: "blaster", cost: 10, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 100, 100)] })

/** Grille 25 x 11 sans mur, ligne de vue partout ; moi en `me` (10 PT, `mp` PM, pistolet de 20) ; un ennemi en `enemy` à `emp` PM (arme de 100 à 1-6). */
function world({ me: at, mp, enemy: from, emp }) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = gun()
	const me = { id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips: [], effects: [], launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: 1000, maxLife: 1000, mp: emp, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${from[0]},${from[1]}`) }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, mp, 1)
	const threat = buildThreatMap(me, reachable, [{ id: enemy.id, name: enemy.name, strength: 0, tp: 10, weapon: blaster(), otherWeapons: [], chips: [], boosts: [],
		reachable: computeReachableCells(enemy, emp, 1, { ignoreEntityId: me.id }) }], 1)
	return { me, cells, context: { reachable, threat }, profile: new LeekProfile() }
}
const at = (cell) => `${cell.x},${cell.y}`

/** Environnement minimal de `exitChoiceOf` : un PV perdu vaut un PV, aucun ennemi ; `ops` avance de 10 à chaque lecture d'opérations. */
function exitEnv({ danger, zoneOf, remaining = Infinity }) {
	let ops = 0
	return {
		objective: { sureLoss: (hp) => hp, expectedLoss: (hp) => hp }, budget: { ops: () => (ops += 10), remainingOps: () => remaining },
		catalog: { book: { shackling: 0 }, base: { mp: 3 } }, dangerAt: danger, zone: (state) => ({ cells: zoneOf(state.cell).map((cell) => ({ cell })) }),
		mover: (enemy) => enemy.cell, duel: null
	}
}
const cell = (id) => ({ id, x: id, y: 0 })
const stateAt = (id) => ({ cell: cell(id), life: 100, tp: 10, mp: 3, cooldowns: [], buffs: [], shields: [], enemies: [], held: 0, bulbs: [] })
const facts = { enemies: [], absolute: 0, relative: 0, alive: 0, dead: [], summons: null, duel: null, regaining: false }
const planOf = (state) => ({ variant: { buffs: [] }, target: null, state })

test("retreat exit (fiche 158): a group gets the cell of best exit when its retreat cell is a dead end, at equal danger now", () => {
	// Cases 0 (repli : moindre danger puis moindre coût) et 1, sans danger au tour joué. Au tour suivant, 0 reste à 100 de danger et sa zone
	// n'a qu'elle (impasse) ; 1 est sans danger. Valeur : perte de la case + 0,6 x perte de la meilleure sortie : 0 + 60 contre 0 + 0.
	const env = exitEnv({ danger: (c, k) => k === 1 && c.id === 0 ? 100 : 0, zoneOf: (c) => [c] })
	const state = stateAt(5)
	const zone = { cells: [{ cell: cell(0) }, { cell: cell(1) }] }
	const choice = exitChoiceOf(env, state, planOf(state), facts, zone, [0, 1], [0, 0], [])
	assert.equal(choice.at, 1)
	assert.deepEqual([choice.retreat.cell.id, choice.retreat.own, choice.retreat.exit], [0, 0, 100])
	assert.deepEqual([choice.best.cell.id, choice.best.own, choice.best.exit], [1, 0, 0])
	// Une case exposée maintenant (danger 80 : 80 PV) ne bat pas l'impasse (100 PV attendus au tour suivant, × 0,6) : sa sortie n'est pas lue.
	const read = []
	const danger = (c, k) => { if (k === 1) read.push(c.id); return k === 1 && c.id === 0 ? 100 : 0 }
	const exposed = exitChoiceOf(exitEnv({ danger, zoneOf: (c) => [c] }), state, planOf(state), facts, zone, [0, 1], [0, 80], [])
	assert.deepEqual([exposed.at, exposed.best.cell.id, read], [0, 0, [0]])
})

test("retreat exit (fiche 163): losses shared between the exits of a search, same choices as a search per group, each cell read once per enemy cells", () => {
	// Grille 9 x 9 sans mur ; deux ennemis (2 et 1 PM) qui avancent vers la case de repli lue, pas à pas (x d'abord) ; zone du tour suivant :
	// les cases à au plus 3 pas, par distance croissante. Danger au tour suivant : 60 - 12 x distance à chaque ennemi vivant.
	const grid = new Map()
	const cellOf = (x, y) => {
		const id = y * 9 + x
		if (!grid.has(id)) grid.set(id, { id, x, y })
		return grid.get(id)
	}
	const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
	const ball = (from, radius) => {
		const cells = []
		for (let x = 0; x < 9; x++) for (let y = 0; y < 9; y++) if (distance(from, { x, y }) <= radius) cells.push(cellOf(x, y))
		return cells.sort((a, b) => distance(from, a) - distance(from, b) || a.id - b.id)
	}
	const mover = ({ cell, mp }, me) => {
		let { x, y } = cell
		for (let step = 0; step < mp && Math.abs(x - me.x) + Math.abs(y - me.y) > 1; step++) {
			if (x !== me.x) x += Math.sign(me.x - x); else y += Math.sign(me.y - y)
		}
		return cellOf(x, y)
	}
	const envOf = (reads) => ({
		...exitEnv({ zoneOf: (c) => ball(c, 3), danger: (c, k, enemies) => {
			if (k !== 1) return 0
			reads.push(`${enemies.map((enemy) => enemy.life > 0 ? enemy.cell.id : -1).join(",")}@${c.id}`)
			return enemies.reduce((sum, enemy) => sum + (enemy.life > 0 ? Math.max(0, 60 - 12 * distance(c, enemy.cell)) : 0), 0)
		} }),
		mover
	})
	let seed = 7
	const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
	let sharedReads = 0
	let fresh = 0
	for (let search = 0; search < 8; search++) {
		// Une recherche : un environnement, ses lectures partagées entre groupes ; la référence relit tout pour chaque groupe.
		const shared = []
		const env = envOf(shared)
		const state = { ...stateAt(0), cell: cellOf(4, 4), enemies: [
			{ enemy: { id: 7, mp: 2 }, life: 100, cell: cellOf(Math.floor(random() * 9), 8) },
			{ enemy: { id: 8, mp: 1 }, life: 100, cell: cellOf(8, Math.floor(random() * 9)) }
		] }
		const zone = { cells: ball(state.cell, 3).map((cell) => ({ cell })) }
		for (let group = 0; group < 6; group++) {
			const candidates = [...new Set(Array.from({ length: 4 }, () => Math.floor(random() * zone.cells.length)))]
			const dangers = candidates.map(() => random() < 0.5 ? 0 : Math.round(random() * 20))
			const spared = random() < 0.3 ? [7] : []
			const alone = []
			const expected = exitChoiceOf(envOf(alone), state, planOf(state), facts, zone, candidates, dangers, spared)
			fresh += alone.length
			const choice = exitChoiceOf(env, state, planOf(state), facts, zone, candidates, dangers, spared)
			const view = (c) => c === null ? null : [c.at, c.best.cell.id, c.best.own, c.best.exit, c.retreat.exit]
			assert.deepEqual(view(choice), view(expected), `search ${search}, group ${group}: ${candidates}`)
		}
		assert.equal(new Set(shared).size, shared.length, `search ${search}: a cell under the same enemy cells is read once`)
		sharedReads += shared.length
	}
	assert.ok(sharedReads < fresh, `${sharedReads} reads shared, ${fresh} with one search per group`)
})

test("retreat exit (fiche 158), budget guard: a group whose reading the rest no longer covers gets no 2nd candidate, COUPURE in clear once", () => {
	const previous = getLogConfig()
	const errors = new LogConfig(); errors.setAll(false).setEnabled(LOG_CONTEXT.ERROR, true)
	const oldDebug = globalThis.Debug
	try {
		initLeekLogging(errors)
		// Chaque lecture d'opérations avance de 10 : la lecture du premier groupe coûte 10, il n'en reste que 5 pour les suivants.
		const env = exitEnv({ danger: (c, k) => k === 1 && c.id === 0 ? 100 : 0, zoneOf: (c) => [c], remaining: 5 })
		const state = stateAt(5)
		const zone = { cells: [{ cell: cell(0) }, { cell: cell(1) }] }
		let second, third
		const lines = captureLines(() => {
			assert.equal(exitChoiceOf(env, state, planOf(state), facts, zone, [0, 1], [0, 0], []).at, 1, "first group: read, the open cell")
			second = exitChoiceOf(env, state, planOf(state), facts, zone, [0, 1], [0, 0], [])
			third = exitChoiceOf(env, state, planOf(state), facts, zone, [0, 1], [0, 0], [])
		})
		assert.equal(second, null, "second group: skipped, its retreat cell only")
		assert.equal(third, null)
		const cuts = lines.filter((line) => line.startsWith("COUPURE"))
		assert.deepEqual(cuts, ["COUPURE [repli] : plus assez d'opérations pour lire la sortie d'une case de repli ; reste 5 < lecture 10 ; " +
			"2e case de repli sautée pour ce groupe et les suivants"])
	} finally {
		globalThis.Debug = oldDebug
		initLeekLogging(previous)
	}
})

test("retreat exit (fiche 158), guard: in open ground the retreat keeps its cell, decision and score do not move, no exit line", () => {
	// Moi en (8,5), 5 PM ; ennemi en (16,5), 2 PM. Je tire deux fois de (10,5) et recule en (7,5), hors de sa portée ; de là, ma sortie au tour
	// suivant est libre. Avant la fiche (même monde) : 7,5 puis 5,5, score 58,000.
	const previous = getLogConfig()
	const planning = new LogConfig(); planning.setAll(false).setEnabled(LOG_CONTEXT.PLANNING, true).setEnabled(LOG_CONTEXT.ERROR, true)
	const oldDebug = globalThis.Debug
	try {
		initLeekLogging(planning)
		const w = world({ me: [8, 5], mp: 5, enemy: [16, 5], emp: 2 })
		const { result } = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true })
		assert.equal(result.depth, 2)
		assert.deepEqual(result.best.steps.map((step) => at(step.finalCell)), ["7,5", "5,5"])
		assert.equal(result.best.score.toFixed(3), "58.000")
		const again = world({ me: [8, 5], mp: 5, enemy: [16, 5], emp: 2 })
		const lines = captureLines(() => planWithBook(again.me, again.context, again.profile, { depth: 2, deepen: true }))
		assert.ok(lines.some((line) => line.startsWith("[Book] chosen:")), lines.join("\n"))
		assert.deepEqual(lines.filter((line) => line.startsWith("[Book] retreat exit") || line.startsWith("COUPURE")), [])
	} finally {
		globalThis.Debug = oldDebug
		initLeekLogging(previous)
	}
})
