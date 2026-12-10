import assert from "node:assert/strict"
import test from "node:test"

// Fiche 204 : le poison déjà posé sur moi au tour réel (fiche 196) est une perte sûre de toute étape où il tombe avant mon prochain tour
// (`TurnStep.poisonLoss`, ticks bruts des lanceurs vivants, au plus mes PV de fin de tour, au prix `sureLoss`), comme mes tirs sur moi. Les trois
// façons de l'éviter sont comptées pareil, sans crédit à part : gagner (le combat s'arrête), tuer son lanceur (le moteur retire les effets d'un
// mort, `Entity.die`), lancer l'antidote (`Entity.clearPoisons`). Chaque tour simulé paie le tick qui tombe avant son prochain tour : chaque tick
// une fois. Avant : seul l'antidote était crédité, de tous les ticks à venir (fiche 201), et rien d'autre ne payait ce poison au score.
// Combat 55627339 T4 : `poison-symmetry-fight-55627339.test.mjs`.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { DEFAULT_PLAN_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} (expected ${expected})`)
const defense = DEFAULT_PLAN_WEIGHTS.defense

const feature = (type, min, max, turns = 0, targets = 31) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers: 0 })
// Arme de 15 à 25 dégâts (un jet par tir), 4 PT : deux tirs avec 10 PT.
const gun = () => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: true, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 15, 25)] })
// Puce générique qui ne fait que retirer les poisons (effet ANTIDOTE, cibles 30) : 2 PT, avec deux tirs.
const cleanser = () => ({ id: 120, name: "cleanser", cost: 2, cooldown: 4, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: true, launchType: 7, maxUses: -1,
	area: 1, features: [feature(23, 100, 100, 0, 30)] })

// Moi en (6, 5), 300 PV sur 400 ; ennemis `[x, y, PV, part du danger]`, danger uniforme (somme des parts) ; `effects` : mes effets.
function world({ enemies, effects, chips = [] }) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = gun()
	const me = { id: 1, name: "me", level: 25, life: 300, maxLife: 400, mp: 3, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects, launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp], i) => {
		const foe = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: 1000, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }
		foe.cell.entity = foe
		return foe
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes,
		getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const flat = enemies.reduce((sum, enemy) => sum + enemy[3], 0)
	const parts = (cell) => foes.map((foe, i) => ({ enemyId: foe.id, name: foe.name, damage: enemies[i][3], shotCell: cell, weapon: null, weaponShots: 0,
		chips: [], swapTp: 0, boostTp: 0, strengthGain: 0, tpGain: 0 }))
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: flat, breakdown: parts(cell) }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSight: 0, lineOfSightCalls: 0 })
	return { me, context: { reachable, threat }, profile: new LeekProfile() }
}

const poison = (caster) => ({ type: 13, value: 40, turns: 2, caster })
const cleanses = (step) => step.supports.some((support) => support.cleanses)
/** Étapes du tour joué, chacune construite (`everyCandidate`), par clé ; tour simulé 2 compris. */
function candidates(setup) {
	const w = world(setup)
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, everyCandidate: true })
	return { run, steps: run.trace.candidates, byKey: new Map(run.trace.candidates.map((step) => [step.key, step])) }
}

test("symmetry: killing the poison's caster and the antidote each spare the same tick, once; nothing else does", () => {
	// L'empoisonneur (9 PV, tué à coup sûr par un tir, part 0) et un autre ennemi (1000 PV, part 60) ; 40 de poison sur 2 tours : posé par
	// l'empoisonneur (A), ou par l'autre (B). Même monde sinon : la même étape ne diffère que par la perte sûre que le poison lui coûte.
	const enemies = [[10, 5, 9, 0], [12, 5, 1000, 60]]
	const a = candidates({ enemies, effects: [poison(2)], chips: [cleanser()] })
	const b = candidates({ enemies, effects: [poison(3)], chips: [cleanser()] })
	let kills = 0, others = 0, cleansed = 0, both = 0
	for (const step of a.steps) {
		const twin = b.byKey.get(step.key)
		if (twin === undefined || step.outcome.won) continue
		const killsCaster = step.target?.enemy.id === 2 && step.outcome.kills
		if (killsCaster && !cleanses(step)) {
			// A : le tir tue le lanceur, son poison ne tombe pas ; B : son lanceur vit, il tombe (40 avant mon prochain tour).
			kills++
			assert.equal(step.poisonLoss, undefined, step.key)
			assert.equal(twin.poisonLoss, 40, twin.key)
			near(step.score - twin.score, defense * 40, `${step.key}: the kill spares the tick (avant : 0)`)
		} else if (!killsCaster && !cleanses(step)) {
			// Ni mise à mort de l'empoisonneur ni antidote : le poison tombe dans les deux mondes, la même perte sûre.
			others++
			assert.equal(step.poisonLoss, 40, step.key)
			near(step.score, twin.score, step.key)
		}
	}
	assert.ok(kills > 0 && others > 0, `kills ${kills}, others ${others}`)
	// Antidote : face à la même étape sans lui, il épargne le tick qui tombe avant mon prochain tour (B), rien de plus (avant : les deux ticks,
	// 80) ; lancé avec la mise à mort du lanceur (A), il n'épargne rien de plus que la mise à mort (pas de double compte).
	for (const [run, caster] of [[a, 2], [b, 3]]) {
		for (const step of run.steps.filter(cleanses)) {
			const twin = run.steps.find((other) => other.supports.length === 0 && other.finalCell === step.finalCell && other.shotCell === step.shotCell &&
				other.target === step.target && other.combo.items.join() === step.combo.items.join() && other.follow === null && step.follow === null)
			if (twin === undefined || step.outcome.won) continue
			assert.equal(step.poisonLoss, undefined, step.key)
			const spared = caster === 2 && step.target?.enemy.id === 2 && step.outcome.kills
			near(step.score - twin.score, spared ? 0 : defense * 40, `${step.key} against ${twin.key}`)
			if (spared) both++
			else cleansed++
		}
	}
	assert.ok(cleansed > 0 && both > 0, `cleansed ${cleansed}, kill and cleanse ${both}`)
	// Tour simulé 2 (B sans antidote : son lanceur ne meurt jamais) : le 2e tick tombe avant mon tour 3, ce tour le paie ; le 1er, payé au tour 1,
	// ne l'est pas deux fois.
	const second = candidates({ enemies, effects: [poison(3)] }).run.result.beam.map((node) => node.steps).filter((steps) => steps.length > 1)
	assert.ok(second.length > 0)
	for (const steps of second) {
		assert.equal(steps[0].poisonLoss, 40, steps[0].key)
		assert.equal(steps[1].poisonLoss, 40, steps[1].key)
	}
})

test("symmetry: a win spares the poison; an uncertain win pays it in its missed world only", () => {
	// Un seul ennemi, 40 PV (part 60) : deux tirs (30 à 50) le tuent au jet, un seul (25 au plus) jamais ; son poison, 40 sur 2 tours.
	const { steps } = candidates({ enemies: [[10, 5, 40, 60]], effects: [poison(2)] })
	let wins = 0, plain = 0
	for (const step of steps) {
		if (step.win !== undefined && step.win.last) {
			wins++
			near(step.poisonLoss, (1 - step.win.chance) * 40, `${step.key}: win ${step.win.chance}`)
		} else if (!step.outcome.won) {
			plain++
			assert.equal(step.poisonLoss, 40, step.key)
		}
	}
	assert.ok(wins > 0 && plain > 0, `uncertain wins ${wins}, others ${plain}`)
	// À 25 PV, deux tirs le tuent à coup sûr : le combat s'arrête, rien ne tombe.
	const sure = candidates({ enemies: [[10, 5, 25, 60]], effects: [poison(2)] }).steps.filter((step) => step.outcome.won)
	assert.ok(sure.length > 0)
	for (const step of sure) assert.equal(step.poisonLoss, undefined, step.key)
})

test("pruned scoring (`expandTurn`, follow-ups and kill worlds) charges the poison like built steps (`stepOf`)", () => {
	// Mondes des deux tests ci-dessus : mise à mort sûre du lanceur et suites (« achever puis entamer »), victoire au jet ; même faisceau.
	for (const setup of [
		{ enemies: [[10, 5, 9, 0], [12, 5, 1000, 60]], effects: [poison(2)], chips: [cleanser()] },
		{ enemies: [[10, 5, 9, 0], [12, 5, 1000, 60]], effects: [poison(3)] },
		{ enemies: [[10, 5, 40, 60]], effects: [poison(2)] }
	]) {
		const w1 = world(setup)
		const full = planBeam(w1.me, w1.context, w1.profile, { deepen: true, depth: 3, everyCandidate: true })
		const w2 = world(setup)
		const pruned = planBeam(w2.me, w2.context, w2.profile, { deepen: true, depth: 3 })
		assert.ok(full.result.beam.length > 0)
		assert.deepEqual(pruned.result.beam.map((node) => [node.key, node.score]), full.result.beam.map((node) => [node.key, node.score]),
			JSON.stringify(setup.effects))
	}
})
