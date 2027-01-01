import assert from "node:assert/strict"
import test from "node:test"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam, planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { BULB_WEIGHTS, DAMAGE_TAKEN_FRACTION, OBJECTIVES, objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")
const { advanceTowardMe, stayStill, nearestKnownOf, shieldAt } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { shieldReadingOf } = await import("../dist/Classes/Plannification/BookShieldReading.js")
const { TURN_WEIGHTS, FLEE_NO_SHOT_WEIGHT } = await import("../dist/Classes/Plannification/BeamTypes.js")
const { LOSS_HIT_SHARE } = await import("../dist/Classes/Context/EnemyProfile.js")
const { penalizeFleeNoShot } = await import("../dist/Classes/Plannification/BookBeam.js")
const { expandTurn } = await import("../dist/Classes/Plannification/BeamExpand.js")
const { KILL_CERTAINTY, LEEK_KILL_BASE } = await import("../dist/Classes/Plannification/BeamKill.js")
const { nextPoison } = await import("../dist/Classes/Plannification/BeamNext.js")
const { selectTop, ceilingOf } = await import("../dist/Classes/Plannification/BeamRank.js")
const { bestReadyBoost } = await import("../dist/Classes/Plannification/BeamVariants.js")
const { resetBookCache, catalogFor } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { BookBudget } = await import("../dist/Classes/Plannification/BookBudget.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap, buildThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")
const { executeTacticalPlan } = await import("../dist/Classes/Plannification/TacticalExecution.js")
const { weaponSegmentsOf } = await import("../dist/Classes/Plannification/TacticalTypes.js")
const { engineLineOfSight } = await import("./helpers/engine-sight.mjs")
const { EnemyMemory } = await import("../dist/Classes/Context/EnemyMemory.js")
const { steadyHeal, probedHeal } = await import("./helpers/enemy-heal.mjs")
const { packetAt } = await import("../dist/Classes/Context/HealModel.js")
const { BULB_BEHAVIOR, BULB_PEBBLE_USE, BULB_SURVIVAL, FIGHT_ONGOING, effectiveBulbTurns, summonValue, valueWeights } = await import("../dist/Classes/Plannification/BookSummonValue.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const gun = () => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
const rock = (cooldown = 3) => chip(10, "rock", 5, cooldown, [feature(1, 40, 40)])
const protein = (turns) => chip(11, "protein", 3, 4, [feature(3, 60, 60, turns)])
const motivation = () => chip(12, "motivation", 2, 6, [feature(8, 4, 4, 3)])
const cure = (heal = 40) => chip(13, "cure", 4, 2, [feature(2, heal, heal)])

/**
 * Grille ouverte 25 x 11 ; `danger(cell)` : carte de danger du jeu ; ennemis : `[x, y, life, extra]` ; `threats(cell)` : parts par ennemi
 * `[[id, dégâts], ...]` (`ThreatMap.breakdownAt`), ajoutées au danger de la case.
 */
function world({ me: at = [6, 5], tp = 10, mp = 3, life = 300, maxLife = 300, strength = 0, agility = 0, chips = [], enemies = [[10, 5, 1000]], danger = () => 0,
	threats = () => [], turn = 1, effects = [], walls = [], width = 25, height = 11, chests = [] } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) cells.set(`${x},${y}`, { id: y * width + x, x, y, empty: true, obstacle: false, entity: null })
	for (const [x, y] of walls) cells.get(`${x},${y}`).obstacle = true
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = gun()
	const me = { id: 1, name: "me", level: 25, life, maxLife, mp, tp, strength, magic: 0, agility, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects, launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp, extra = {}], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: hp, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`), ...extra }
		enemy.cell.entity = enemy
		return enemy
	})
	// Coffres `[x, y, life]` (classe `Chest`, hors des ennemis : `Targets.ts`) : vivants dans `getAliveEnemies` comme dans le jeu.
	const irons = chests.map(([x, y, hp], i) => {
		const chest = Object.assign(Object.create(Chest.prototype), { id: 50 + i, name: "iron_chest", life: hp, maxLife: hp, mp: 0, tp: 0, weapons: [], chips: [],
			effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) })
		chest.cell.entity = chest
		return chest
	})
	globalThis.Fight = { turn, me, getAliveEnemies: () => [...foes, ...irons].filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, turn)
	const threat = new ThreatMap(me.id, turn, new Map([...reachable.entries()].map(({ cell, cost }) => {
		const breakdown = threats(cell).map(([enemyId, damage]) => ({ enemyId, name: `#${enemyId}`, damage }))
		return [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: breakdown.reduce((sum, part) => sum + part.damage, danger(cell)), breakdown }]
	})),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	const profile = new LeekProfile()
	return { me, foes, irons, profile, context: { reachable, threat }, cells }
}
const names = (run, step) => step.combo.items.map((i) => run.catalog.book.items[i].ref.name)

test("beam: five distinct plans, scores sorted, two turns", () => {
	const w = world({ chips: [rock(), cure()] })
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 })
	assert.equal(run.result.depth, 2)
	assert.equal(run.result.beam.length, 5)
	assert.equal(new Set(run.result.beam.map((node) => node.key)).size, 5, "clés distinctes")
	assert.deepEqual(run.result.beam.map((n) => n.score), [...run.result.beam.map((n) => n.score)].sort((a, b) => b - a))
	assert.ok(run.result.beam.every((node) => node.steps.length === 2))
	assert.ok(TURN_WEIGHTS[1] < TURN_WEIGHTS[0], "le tour 2 pèse moins que le tour 1")
	assert.ok(run.work > 0)
})

test("sliding horizon: only turn 1 of the best sequence is executed, the plan matches it", () => {
	const w = world({ chips: [rock()] })
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 })
	const plan = planWithBook(w.me, w.context, w.profile, { deepen: true, depth: 2 })
	const first = run.result.best.steps[0]
	assert.equal(run.result.best.steps.length, 2)
	assert.equal(plan.weaponShots, first.combo.weaponShots)
	assert.deepEqual(plan.chips.map((c) => c.name), names(run, first).filter((n) => n !== "gun"))
	assert.equal(plan.destination.id, first.finalCell.id)
	assert.match(plan.searchStatus, /depth 2/)
	assert.equal(plan.tpUsed, first.tpUsed)
})

test("cooldown is propagated: a chip of cooldown 3 cast on turn 1 is not available on turn 2", () => {
	const w = world({ chips: [rock(3)] })
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 })
	let castFirst = 0
	for (const node of run.result.beam) {
		const [one, two] = node.steps.map((step) => names(run, step))
		if (one.includes("rock")) { castFirst++; assert.ok(!two.includes("rock"), "rock indisponible au tour 2") }
	}
	assert.ok(castFirst > 0, "au moins un enchaînement lance rock au tour 1")
	// Cooldown de base 1 : la puce est de nouveau prête au tour suivant.
	const again = planBeam(...(() => { const x = world({ chips: [rock(1)] }); return [x.me, x.context, x.profile, { deepen: true, depth: 2 }] })())
	assert.ok(again.result.beam.some((node) => node.steps.every((step) => names(again, step).includes("rock"))), "rock (cooldown 1) relancé au tour 2")
})

// Fiche 125 : une puce « une fois par combat » (recharge de base négative ; moteur `Entity.addCooldown` : -1 devient MAX_TURNS + 2) lancée
// au tour 1 ne revient pas. Avant : max(0, -1 - 1) = 0, prête dès le tour 2.
test("cooldown: a chip usable once per fight (cooldown -1) cast on turn 1 is never available again in the simulated turns", () => {
	const w = world({ chips: [rock(-1)] })
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3 })
	let castFirst = 0
	for (const node of run.result.beam) {
		const casts = node.steps.map((step) => names(run, step).includes("rock"))
		assert.ok(casts.filter(Boolean).length <= 1, `rock cast once at most: ${node.key}`)
		if (casts[0]) { castFirst++; assert.equal(node.state.cooldowns[0], Infinity, "still unavailable after the chain") }
	}
	assert.ok(castFirst > 0, "a sequence casts rock on turn 1")
})

test("boost on the horizon: worth it with two turns of profit, not with one", () => {
	// 10 PT, arme 4 PT x 20 : sans boost 2 tirs = 40 ; boost 3 PT (force +60) : 1 tir à 32 ce tour, mais 2 tirs à 32 = 64 ensuite.
	const first = (turns, depth) => {
		const w = world({ chips: [protein(turns)] })
		return planBeam(w.me, w.context, w.profile, { depth, deepen: true }).result.best.steps[0].boosts.map((b) => b.chip.name)
	}
	assert.deepEqual(first(2, 1), [], "un seul tour simulé : le boost ne rapporte rien de plus")
	assert.deepEqual(first(1, 2), [], "effet d'un seul tour : jamais rentable")
	assert.deepEqual(first(2, 2), ["protein"], "deux tours de profit : booster d'abord")
	assert.deepEqual(first(3, 3), ["protein"])
})

test("boost on the horizon: the PT boost pays at once and its PT are spent", () => {
	const w = world({ chips: [motivation()] })
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 })
	const step = run.result.best.steps[0]
	assert.deepEqual(step.boosts.map((b) => b.chip.name), ["motivation"])
	assert.equal(step.tpGain, 4)
	assert.equal(step.combo.weaponShots, 3, "10 - 2 + 4 = 12 PT : trois tirs")
	assert.equal(planWithBook(w.me, w.context, w.profile, { deepen: true, depth: 2 }).boost.tpGain, 4)
	assert.equal(step.tpUsed, 14, "boost 2 + 3 tirs de 4")
})

// --- fiche 123 : un boost est crédité sur tous les tours qu'il couvre, même au-delà de l'horizon -------------------------------------
// Motivation de l'API (`chip/get-all`) : 4 PT, +2 PT pendant 3 tours (le tour du lancer compris), recharge 6. Caillou de 2 PT : chaque
// paire de PT vaut 10 dégâts (arme de 4 PT x 20 comprise). PM 3 de chaque côté, portée 6 : depuis 18 cases, premier tir au tour 3.
const apiMotivation = () => chip(12, "motivation", 4, 6, [feature(8, 2, 2, 3)])
const pebbleChip = () => chip(14, "pebble", 2, 0, [feature(1, 10, 10)], { minRange: 1, maxRange: 6 })
const boostsByTurn = (distance) => {
	const w = world({ me: [2, 5], enemies: [[2 + distance, 5, 1000]], chips: [apiMotivation(), pebbleChip()] })
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3 })
	assert.equal(run.result.depth, 3)
	const castsOf = (node) => node.steps.map((step) => step.boosts.map((b) => b.chip.name).join("+"))
	const scoreOf = (casts) => run.result.beam.find((node) => castsOf(node).join("/") === casts.join("/"))?.score ?? Number.NEGATIVE_INFINITY
	return { run, casts: castsOf(run.result.best), scoreOf }
}

test("boost beyond the horizon (fiche 123): enemy at 18, contact on turn 3: Motivation is cast on turn 2, not on turn 1", () => {
	// Lancée au tour 1, ses +2 PT ne servent qu'au tour 3 ; lancée au tour 2, au tour 3 et au tour 4, au-delà de l'horizon : ce tour 4
	// est crédité au gain lu au tour 3 (10 dégâts) et au poids du tour 3 (0,4). Sans ce crédit, les deux enchaînements valaient autant
	// (un seul tour utile chacun) : l'ordre du tri tranchait.
	const { run, casts, scoreOf } = boostsByTurn(18)
	assert.deepEqual(casts, ["", "motivation", ""], "best chain: wait, Motivation the day before contact, then shoot")
	assert.ok(run.result.best.steps[2].outcome.damage > 0, "contact on turn 3")
	const late = scoreOf(["", "motivation", ""])
	const early = scoreOf(["motivation", "", ""])
	assert.ok(late > early + 1, `Motivation on turn 2 (${late}) beats Motivation on turn 1 (${early}) by its turn 4`)
	assert.ok(Math.abs(run.result.best.beyond - TURN_WEIGHTS[2] * 10) < 1e-9, `credit beyond the horizon ${run.result.best.beyond}`)
})

test("boost beyond the horizon (fiche 123), journal: the credit closes the beam line of a chain that keeps a bonus, none otherwise", async () => {
	const { getLogConfig, LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
	const { captureLines } = await import("./helpers/turn-world.mjs")
	const oldDebug = globalThis.Debug, previous = getLogConfig()
	const planning = new LogConfig(); planning.setAll(false).setEnabled(LOG_CONTEXT.PLANNING, true)
	try {
		initLeekLogging(planning)
		const w = world({ me: [2, 5], enemies: [[20, 5, 1000]], chips: [apiMotivation(), pebbleChip()] })
		const beam = captureLines(() => planWithBook(w.me, w.context, w.profile, { deepen: true, depth: 3 })).filter((line) => line.startsWith("[Book] beam "))
		assert.match(beam[0], /^\[Book\] beam 34\.0: .* boost:motivation .*\] beyond 4\.0$/, beam.join("\n"))
		assert.ok(beam.some((line) => line.endsWith("]")), "a chain without a bonus beyond its last turn has no credit")
	} finally {
		globalThis.Debug = oldDebug
		initLeekLogging(previous)
	}
})

test("boost beyond the horizon (fiche 123): contact on turn 2: Motivation on turn 1 is kept", () => {
	const { run, casts, scoreOf } = boostsByTurn(12)
	assert.deepEqual(casts, ["motivation", "", ""], "the day before contact: its +2 PT serve turns 2 and 3")
	assert.ok(scoreOf(["motivation", "", ""]) > scoreOf(["", "motivation", ""]), "cast on contact, it costs 2 PT of the shot")
	assert.ok(run.result.best.steps[1].outcome.damage > 0, "contact on turn 2")
	assert.equal(run.result.best.beyond ?? 0, 0, "the effect ends with turn 3: nothing beyond")
})

test("objectives: unit scores and different choices on the same state", () => {
	const hurt = { damage: 0, heal: 30, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }
	const hit = { ...hurt, heal: 0, damage: 30 }
	const exposed = { ...hit, exposed: 20 }
	assert.ok(OBJECTIVES.damage.score(hit) > OBJECTIVES.damage.score(hurt))
	assert.ok(OBJECTIVES.heal.score(hurt) > OBJECTIVES.heal.score(hit))
	assert.ok(OBJECTIVES.survival.score(exposed) < OBJECTIVES.damage.score(exposed), "la survie pèse plus le danger")
	assert.deepEqual(Object.keys(OBJECTIVES).sort(), ["damage", "heal", "support", "survival"])
	// Ennemi à 1000 PV (avant : 30 PV, tuable ce tour) : face à un dernier ennemi tuable, le rang de victoire donne le même tour 1 à tous
	// les objectifs (fiche 102) ; ce test garde son intention, des objectifs qui choisissent différemment sur un même état.
	const pick = (objective) => {
		const w = world({ life: 100, chips: [cure(20)], enemies: [[9, 5, 1000]], danger: () => 20 })
		return planBeam(w.me, w.context, w.profile, { depth: 1, objective }).result.best.steps[0]
	}
	assert.equal(pick(OBJECTIVES.damage).supports.length, 0, "dégâts : tirer sans soigner")
	assert.equal(pick(OBJECTIVES.heal).supports.length, 1, "soin : cure d'abord")
})

test("survival is a hard rule: a lethal cell is avoided whatever the profile", () => {
	for (const objective of [OBJECTIVES.damage, OBJECTIVES.heal, OBJECTIVES.support, OBJECTIVES.survival]) {
		const w = world({ me: [6, 5], life: 300, chips: [rock()], enemies: [[9, 5, 1000]], danger: (cell) => cell.x <= 3 ? 0 : 400 })
		const step = planBeam(w.me, w.context, w.profile, { depth: 1, objective }).result.best.steps[0]
		assert.equal(step.lethal, false, objective.name)
		assert.equal(step.danger, 0, `${objective.name} : fin sur une case sûre`)
	}
})

// Fiche 116 : une seule fonction de perte attendue (`BookObjective.expectedLoss`, fraction × exposition), lue par le terme de défense ;
// depuis la fiche 176, mes PV du tour simulé suivant retranchent cette même perte attendue (avant : la perte « s'il tire », 0,8 × exposition,
// quelle que soit la fraction) ; la garde létale garde l'exposition entière. Pierre courte (portée 3, 40) + pistolet (20) : 60 à
// distance 3 sous un danger de 100 ; deux tirs (40) à distance 4 à 6 sous 40. 60 − 100 f contre 40 − 40 f : la pierre à f = 0,2, pas à 0,8
// (ennemi immobile : au tour 2, la pierre, en recharge après le tour 1, n'a pas d'autre case que sous 100).
const lossWorld = ({ life = 300, near = 100 } = {}) => {
	const w = world({ life, mp: 3, chips: [chip(10, "rock", 5, 3, [feature(1, 40, 40)], { maxRange: 3 })], enemies: [[10, 5, 1000]],
		danger: (cell) => { const d = Math.abs(cell.x - 10) + Math.abs(cell.y - 5); return d <= 3 ? near : d <= 6 ? 40 : 0 } })
	w.profile.allowHiding = false
	return w
}
// Fiche 139 : les tests de perte attendue lisent chaque candidat du tour joué : construction complète (`everyCandidate`).
const lossRun = (w, fraction) =>
	planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, mover: stayStill, objective: objectiveOf(w.profile.weights, undefined, fraction), everyCandidate: true })

test("expected loss: the fraction moves the plan, the defense term and the next simulated HP", () => {
	const firstOf = (fraction) => { const run = lossRun(lossWorld(), fraction); return names(run, run.result.best.steps[0]).sort() }
	assert.deepEqual([firstOf(0.2), firstOf(0.8)], [["gun", "rock"], ["gun", "gun"]], "f = 0,2 : la pierre sous 100 ; f = 0,8 : deux tirs sous 40")
	for (const fraction of [0.2, 0.8]) {
		const w = lossWorld()
		const objective = objectiveOf(w.profile.weights, undefined, fraction)
		const run = lossRun(w, fraction)
		assert.equal(objective.expectedLoss(50), fraction * 50)
		for (const node of run.result.beam) {
			const [one, two] = node.steps
			assert.ok(Math.abs(two.plan.state.life - (300 + one.outcome.heal - fraction * one.outcome.exposed)) < 1e-9, `${fraction} ${node.key}: PV du tour 2`)
			const defense = objective.score(one.outcome) - objective.score({ ...one.outcome, exposed: 0 })
			assert.ok(Math.abs(defense + w.profile.weights.defense * fraction * one.outcome.exposed) < 1e-9, `${fraction} ${node.key}: terme de défense`)
		}
	}
})

test("expected loss: a plan whose exposure reaches my HP stays after every plan that is not lethal, whatever the fraction", () => {
	for (const fraction of [0.2, 0.8]) {
		const run = lossRun(lossWorld({ life: 100, near: 120 }), fraction)
		assert.ok(run.trace.candidates.some((step) => step.lethal && step.outcome.damage > 0), `${fraction}: un tir mortel existe`)
		const lethal = run.result.beam.map((node) => node.steps[0].lethal)
		assert.equal(lethal[0], false, `${fraction}: le meilleur n'est pas mortel`)
		assert.deepEqual(lethal, [...lethal].sort((a, b) => Number(a) - Number(b)), `${fraction}: les mortels en dernier`)
	}
})

// Fiche 176. Mes PV du tour simulé suivant retranchent la perte attendue du score (fraction de la case × exposition, `expectedLoss`), pas la
// perte « s'il tire » (0,8 × exposition, fiche 116) : la courbe de mort (`LEEK_DEATH`, fiche 150) a été mesurée sur mes PV réels de fin de tour,
// elle compte déjà les phases où l'ennemi ne tire pas ; une vie simulée « s'il tire » comptait son coup deux fois. Mesuré (fiche 176, versions 20
// à 33, 1 811 tours exposés à 100 ou plus, survivants ; perte réelle de la phase adverse) : erreur quadratique 169 PV (0,8, biais −98) contre 130
// (fraction apprise, biais +5) ; une échelle apprise (1,1) n'est pas confirmée par la validation croisée par version. Combat 55109796, tour 3 :
// 682 PV, case finale à 500,24 ; le tour 2 part de 682 − f × 500,24 (avant : 682 − 0,8 × 500,24 ≈ 282 quelle que soit f ; Kassbi en a gardé 181).
test("next simulated HP: the expected loss of the score (fight 55109796, turn 3: 682 HP under 500.24, turn 2 from 682 - f x 500.24)", () => {
	for (const fraction of [0.2, 0.5]) {
		const w = world({ life: 682, chips: [rock()], enemies: [[10, 5, 1000]], danger: () => 500.24 })
		w.me.maxLife = 682
		const run = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, objective: objectiveOf(w.profile.weights, undefined, fraction) })
		assert.equal(run.result.depth, 2, `${run.result.skipped} ${run.result.cut} ${run.result.beam.map((n) => n.key).join(" | ")}`)
		for (const node of run.result.beam) {
			const [one, two] = node.steps
			assert.equal(one.outcome.exposed, 500.24)
			assert.ok(Math.abs(two.plan.state.life - (682 - fraction * 500.24)) < 1e-9, `${fraction} ${node.key}: ${two.plan.state.life}`)
		}
	}
})

// Fiche 176, même monde, fraction apprise de l'ennemi (`lossRateOf`, fiche 221) : la perte retranchée suit la fraction de la case finale
// (`TurnOutcome.rate`), pas la fraction de l'objectif (0,5) ni 0,8 ; un ennemi qui touche peu (0,3) laisse 682 − 0,3 × 500,24 = 531,928 PV au
// tour 2, un ennemi qui touche beaucoup (0,7) 331,832.
test("next simulated HP: the learned fraction of the final cell (0.3: 531.928 HP at turn 2; 0.7: 331.832)", () => {
	for (const rate of [0.3, 0.7]) {
		const w = world({ life: 682, chips: [rock()], enemies: [[10, 5, 1000]], threats: () => [[2, 500.24]] })
		w.me.maxLife = 682
		const run = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, lossRateOf: () => rate })
		assert.equal(run.result.depth, 2)
		for (const node of run.result.beam) {
			const [one, two] = node.steps
			assert.deepEqual([one.outcome.exposed, one.outcome.rate], [500.24, rate])
			assert.ok(Math.abs(two.plan.state.life - (682 - rate * 500.24)) < 1e-9, `${rate} ${node.key}: ${two.plan.state.life}`)
		}
	}
})

// Fiche 179. Je suis un bulbe (`summoned`) : ma perte attendue suit la fraction mesurée sur nos bulbes (`BULB_LOSS_FRACTION`, 0,051 : moindres
// carrés sur 4 399 tours de bulbe exposés, v15 à v36), pas la fraction 0,5 de l'objectif : l'ennemi vise rarement un bulbe. Elle est celle de
// l'objectif de son livre (collatéral de ses amis, vols de vie) et de ses PV simulés. Danger 400 partout sur 300 PV : le tour 2 part de
// 300 − 0,051 × 400 = 279,6 PV (avant : 300 − 0,5 × 400 = 100). Un poireau garde 0,5.
test("a bulb's expected loss follows the fraction measured on our bulbs (0.051): its objective, and turn 2 from 300 - 0.051 x 400 (fiche 179)", async () => {
	const { BULB_LOSS_FRACTION } = await import("../dist/Classes/Plannification/BookObjective.js")
	assert.equal(BULB_LOSS_FRACTION, 0.051)
	const run = (bulb) => {
		const w = world({ mp: 1, life: 300, chips: [rock()], danger: () => 400 })
		if (bulb) {
			Object.assign(w.me, { summoned: true, summoner: { id: 9, name: "Kassbi", life: 500, maxLife: 800, strength: 100, agility: 0, tp: 10, maxTP: 10, weapons: [gun()], chips: [], effects: [] } })
			w.profile = new LeekProfile(BULB_WEIGHTS)
		}
		return planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, mover: stayStill })
	}
	for (const [bulb, fraction] of [[true, BULB_LOSS_FRACTION], [false, DAMAGE_TAKEN_FRACTION]]) {
		const beam = run(bulb)
		assert.ok(Math.abs(beam.objective.expectedLoss(400) - fraction * 400) < 1e-9, `${bulb ? "bulb" : "leek"}: ${beam.objective.expectedLoss(400)}`)
		assert.ok(beam.result.depth === 2 && beam.result.beam.length > 0, `${bulb ? "bulb" : "leek"}: two simulated turns (${beam.result.depth}, ${beam.result.beam.length}, ${beam.result.skipped}, ${beam.result.cut})`)
		for (const node of beam.result.beam) {
			const [one, two] = node.steps
			assert.equal(one.outcome.exposed, 400)
			assert.ok(Math.abs(two.plan.state.life - (300 + one.outcome.heal - fraction * 400)) < 1e-9, `${bulb ? "bulb" : "leek"} ${node.key}: ${two.plan.state.life}`)
		}
	}
})

// Fiche 116, passe 2 : la fraction de la perte attendue s'apprend par ennemi (`BookOptions.lossRateOf`, `EnemyMemory.lossFraction`). Celle
// d'une case est la moyenne des fractions des ennemis vivants qui la menacent, pondérée par leur part (`TurnOutcome.rate`). Deux ennemis à
// 1 000 PV, même danger de 60 : A (#2) sur les cases y ≤ 5, B (#3) sur les cases y ≥ 6 ; le même pistolet les touche de partout. La case
// finale va du côté de l'ennemi qui me touche le moins ; avant, une seule fraction : le même côté quelles que soient les fractions.
test("expected loss learned per enemy: the plan ends where the enemy whose fraction is lower threatens", () => {
	const sideOf = (rates) => {
		const w = world({ enemies: [[10, 5, 1000], [10, 6, 1000]], threats: (cell) => cell.y <= 5 ? [[2, 60]] : [[3, 60]] })
		const run = planBeam(w.me, w.context, w.profile, { depth: 1, lossRateOf: (id) => rates[id] })
		const step = run.result.best.steps[0]
		assert.ok(step.outcome.damage > 0, "it shoots")
		assert.ok(Math.abs(step.outcome.rate - rates[step.finalCell.y <= 5 ? 2 : 3]) < 1e-12, `the rate of its final cell: ${step.outcome.rate}`)
		return step.finalCell.y <= 5 ? "A" : "B"
	}
	assert.deepEqual([sideOf({ 2: 0.8, 3: 0.1 }), sideOf({ 2: 0.1, 3: 0.8 })], ["B", "A"])
})

// Même règle : sur une case menacée par les deux (60 chacun), la fraction est (60 × 0,8 + 60 × 0,1) / 120 = 0,45 ; une étape qui tue A (30 PV,
// deux tirs de 20) le retire, sa part et sa fraction avec : 0,1 sur l'exposition de B seul. Le terme de défense vaut defense × fraction × exposé.
test("expected loss learned per enemy: the fraction of a cell is the part-weighted mean of the living enemies, a target killed by the step leaves it", () => {
	const rates = { 2: 0.8, 3: 0.1 }
	const w = world({ enemies: [[10, 5, 30], [10, 6, 1000]], threats: () => [[2, 60], [3, 60]] })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, lossRateOf: (id) => rates[id], everyCandidate: true })
	const objective = objectiveOf(w.profile.weights)
	const kills = run.trace.candidates.filter((step) => step.target?.enemy.id === 2 && step.outcome.kills)
	const spares = run.trace.candidates.filter((step) => step.outcome.damage > 0 && !step.outcome.kills && step.outcome.exposed === 120)
	assert.ok(kills.length > 0 && spares.length > 0, `${kills.length} ${spares.length}`)
	for (const step of kills) {
		assert.equal(step.outcome.exposed, 60)
		assert.ok(Math.abs(step.outcome.rate - 0.1) < 1e-12, `${step.key} ${step.outcome.rate}`)
	}
	for (const step of spares) {
		assert.ok(Math.abs(step.outcome.rate - 0.45) < 1e-12, `${step.key} ${step.outcome.rate}`)
		const defense = objective.score(step.outcome) - objective.score({ ...step.outcome, exposed: 0 })
		assert.ok(Math.abs(defense + w.profile.weights.defense * 0.45 * 120) < 1e-9, `${step.key}: ${defense}`)
		assert.ok(Math.abs(objective.expectedLoss(step.outcome.exposed, step.outcome.rate) - 54) < 1e-9)
	}
	// Sans fraction apprise : la fraction de l'objectif.
	const plain = planBeam(w.me, w.context, w.profile, { depth: 1, everyCandidate: true })
	assert.ok(plain.trace.candidates.every((step) => step.outcome.rate === undefined))
})

// Le danger forfaitaire d'un coffre (`chestDangerOf` : max(1 000, 3 × mes PV max) à 7 cases ou moins) garde la fraction de l'objectif (0,5) dans
// la fraction de la case ; l'ennemi (60 partout) garde la sienne (0,1) : (60 × 0,1 + 1 000 × 0,5) / 1 060 près du coffre, 0,1 ailleurs.
test("expected loss learned per enemy: the flat danger of a chest keeps the fraction of the objective", () => {
	globalThis.Chest = class Chest {}
	try {
		const chest = [0, 5]
		const near = (cell) => Math.abs(cell.x - chest[0]) + Math.abs(cell.y - chest[1]) <= 7
		// La carte du jeu compte le coffre (le livre l'en retire, puis l'ajoute à toute case) ; la part de l'ennemi n'en compte pas.
		const w = world({ chests: [[...chest, 500]], enemies: [[14, 5, 1000]], threats: () => [[2, 60]], danger: (cell) => near(cell) ? 1000 : 0 })
		const run = planBeam(w.me, w.context, w.profile, { depth: 1, lossRateOf: () => 0.1, everyCandidate: true })
		const steps = run.trace.candidates.filter((step) => !step.outcome.won)
		assert.ok(steps.some((step) => near(step.finalCell)) && steps.some((step) => !near(step.finalCell)), "cells on both sides of the chest zone")
		for (const step of steps) {
			const expected = near(step.finalCell) ? (60 * 0.1 + 1000 * 0.5) / 1060 : 0.1
			assert.equal(step.outcome.exposed, near(step.finalCell) ? 1060 : 60, step.key)
			assert.ok(Math.abs(step.outcome.rate - expected) < 1e-12, `${step.key}: ${step.outcome.rate}`)
		}
	} finally {
		delete globalThis.Chest
	}
})

// Tours simulés : la notation élaguée (`expandTurn` avec `keep`, sans construire d'étape) lit la même fraction de case que `stepOf`, sans la
// part d'un mort de l'état (C), sans celle de la cible tuée (A, 20 PV : un tir), ni, dans une suite (« achever A puis entamer B »), sans
// celle de la cible de la suite tuée à coup sûr. Fractions par ennemi : A 0,9, B 0,2, C 0,6. Fiche 188 : au tour simulé, la mise à mort sûre
// de A vaut c_1 (`win`) ; l'étape est le monde raté (lecture prudente), sa fraction garde A et B (avant : B seul) ; le monde tué la lit sans A.
test("simulated turn, learned fractions: pruned scoring identical to the built steps, with a dead enemy, a kill and a follow-up", () => {
	const rates = { 2: 0.9, 3: 0.2, 4: 0.6 }
	const parts = (cell) => ({ 2: cell.y >= 6 ? 0 : 100, 3: cell.y <= 3 ? 10 : cell.y >= 6 ? 30 : 20, 4: 80 })
	for (const allowRetreat of [true, false]) for (const duel of [null, { accept: 2, riskScale: 0.5, beyond: 1 }]) for (const learned of [true, false]) {
		const w = world({ life: 150, tp: 12, chips: [cure()], enemies: [[10, 5, 20], [10, 7, 25], [12, 5, 1000]] })
		const catalog = catalogFor(w.me)
		const toZone = (cells) => ({ cells, byKey: new Map(cells.map((entry, i) => [entry.cell.x * 4096 + entry.cell.y, i])) })
		const env = () => {
			const budget = new BookBudget()
			budget.link(catalog.book)
			return {
				me: w.me, catalog, objective: objectiveOf(w.profile.weights), budget, rootMpGain: 0, mover: stayStill, allowRetreat, summon: null, duel,
				meter: { candidates: 0, retreat: 0, support: 0, summon: 0, lineOfSight: 0 },
				zone: (state, k, mp) => toZone([...computeReachableCells({ id: w.me.id, cell: state.cell }, mp, 1 + k).entries()]),
				dangerAt: (cell) => Object.values(parts(cell)).reduce((sum, value) => sum + value, 0), partAt: (cell, id) => parts(cell)[id] ?? 0,
				...(learned ? {
					lossRateAt: (cell, k, enemies, removed) => {
						let total = 0
						let weighted = 0
						for (const [id, damage] of Object.entries(parts(cell))) {
							if (damage <= 0 || removed.includes(Number(id))) continue
							total += damage
							weighted += damage * rates[id]
						}
						return total > 0 ? weighted / total : undefined
					}
				} : {}),
				lineOfSight: () => true, aim: () => 0, supportAllowed: () => ({ heal: true, shield: true })
			}
		}
		const state = {
			cell: w.me.cell, life: 150, tp: 12, mp: 3, cooldowns: catalog.chips.map(() => 0), buffs: [], shields: [], bulbs: [],
			enemies: w.foes.map((enemy, i) => ({ enemy, cell: enemy.cell, life: i === 2 ? 0 : enemy.life })),
			held: catalog.book.items.findIndex((item) => item.ref === w.me.weapon)
		}
		const full = []
		const pruned = []
		expandTurn(env(), state, 1, full)
		expandTurn(env(), state, 1, pruned, 5)
		const label = `retreat ${allowRetreat}, ${duel === null ? "no duel" : "duel"}, ${learned ? "learned" : "objective"}`
		assert.ok(full.some((step) => step.plan.follow !== undefined && step.outcome.kills), `${label}: a follow-up after killing A`)
		if (learned) {
			// Cible A tuée à c_1 : monde raté, A et B pondérés par leur part (C est mort), comme une case sans tir.
			const killsA = full.find((step) => step.target?.enemy.id === 2 && step.win !== undefined && step.plan.follow === undefined && parts(step.finalCell)[3] > 0)
			const killed = killsA === undefined ? null : parts(killsA.finalCell)
			assert.ok(killsA !== undefined && killsA.win.chance === KILL_CERTAINTY[1] && !killsA.outcome.kills &&
				Math.abs(killsA.outcome.rate - (killed[2] * 0.9 + killed[3] * 0.2) / (killed[2] + killed[3])) < 1e-12, `${label}: ${killsA?.outcome.rate}`)
			const idle = full.find((step) => step.combo.items.length === 0 && parts(step.finalCell)[2] > 0)
			const share = parts(idle.finalCell)
			assert.ok(Math.abs(idle.outcome.rate - (share[2] * 0.9 + share[3] * 0.2) / (share[2] + share[3])) < 1e-12, `${label}: ${idle.outcome.rate}`)
		} else assert.ok(full.every((step) => step.outcome.rate === undefined), label)
		const top = (sink) => selectTop(sink, 5, byRank).map((step) => [step.key, step.score, step.danger, step.lethal])
		assert.deepEqual(top(pruned), top(full), `${label}: pruned scoring = built steps`)
	}
})

// Fiche 139 : le tour joué est noté sans étape lui aussi ; la pénalité de fuite y lit les dégâts du meilleur candidat non létal, construit
// ou non (`flee.lost`, plancher de `penalizeFleeNoShot`) : le même maximum que le puits complet, et le même tour 1 retenu, pénalité comprise.
test("played turn pruned (fiche 139): the flee penalty reads the best non-lethal damage of every candidate, built or not", async () => {
	const { betterPlayedStep } = await import("../dist/Classes/Plannification/BeamRank.js")
	const parts = (cell) => ({ 2: cell.y >= 6 ? 0 : 100, 3: cell.y <= 3 ? 10 : cell.y >= 6 ? 30 : 20, 4: 80 })
	for (const life of [120, 260]) for (const allowRetreat of [true, false]) {
		const w = world({ life, tp: 12, chips: [cure()], enemies: [[10, 5, 20], [10, 7, 25], [12, 5, 1000]] })
		const catalog = catalogFor(w.me)
		const toZone = (cells) => ({ cells, byKey: new Map(cells.map((entry, i) => [entry.cell.x * 4096 + entry.cell.y, i])) })
		const env = () => {
			const budget = new BookBudget()
			budget.link(catalog.book)
			return {
				me: w.me, catalog, objective: objectiveOf(w.profile.weights), budget, rootMpGain: 0, mover: stayStill, allowRetreat, summon: null, duel: null,
				meter: { candidates: 0, retreat: 0, support: 0, summon: 0, lineOfSight: 0 },
				zone: (state, k, mp) => toZone([...computeReachableCells({ id: w.me.id, cell: state.cell }, mp, 1 + k).entries()]),
				dangerAt: (cell) => Object.values(parts(cell)).reduce((sum, value) => sum + value, 0), partAt: (cell, id) => parts(cell)[id] ?? 0,
				lineOfSight: () => true, aim: () => 0, supportAllowed: () => ({ heal: true, shield: true })
			}
		}
		const state = {
			cell: w.me.cell, life, tp: 12, mp: 3, cooldowns: catalog.chips.map(() => 0), buffs: [], shields: [], bulbs: [],
			enemies: w.foes.map((enemy) => ({ enemy, cell: enemy.cell, life: enemy.life })), held: catalog.book.items.findIndex((item) => item.ref === w.me.weapon)
		}
		const full = []
		const pruned = []
		const flee = { lost: 0 }
		expandTurn(env(), state, 0, full)
		expandTurn(env(), state, 0, pruned, 5, flee)
		const label = `life ${life}, retreat ${allowRetreat}`
		const best = (sink) => sink.reduce((most, step) => !step.lethal && step.outcome.damage > most ? step.outcome.damage : most, 0)
		assert.ok(pruned.length < full.length, `${label}: ${pruned.length} steps built, ${full.length} with every candidate`)
		assert.ok(flee.lost > 0, `${label}: the best non-lethal damage read`)
		assert.equal(Math.max(flee.lost, best(pruned)), best(full), label)
		penalizeFleeNoShot(full)
		penalizeFleeNoShot(pruned, flee.lost)
		const top = (sink) => selectTop(sink, 5, betterPlayedStep).map((step) => [step.key, step.score, step.fleePenalty])
		assert.deepEqual(top(pruned), top(full), label)
	}
})

// Fiche 131 : ma perte attendue ne dépasse pas mes PV à la fin de mon tour (`TurnOutcome.lossCap`) ; au-delà, c'est la mort, que `deathCost`
// paie sur l'excès de l'exposition. Exposition 300 à la fraction 0,6 sur 148,6 PV : 148,6 PV attendus, pas 180.
test("expected loss capped at my HP: the defense term reads my HP when fraction x exposure exceeds them", () => {
	const w = world()
	const objective = objectiveOf(w.profile.weights)
	const none = { damage: 0, heal: 0, shield: 0, exposed: 300, rate: 0.6, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }
	assert.ok(Math.abs(objective.score(none) + w.profile.weights.defense * 180) < 1e-9, "sans plafond : 0,6 x 300")
	assert.ok(Math.abs(objective.score({ ...none, lossCap: 148.6 }) + w.profile.weights.defense * 148.6) < 1e-9, "plafond : mes PV")
})

// Tours simulés, même monde que la notation élaguée ci-dessus mais à 60 PV : l'exposition (110 à 130, fractions apprises A 0,9, B 0,2)
// dépasse mes PV, la perte attendue s'arrête à mes PV ; la notation élaguée donne les mêmes étapes que leur construction, en duel aussi
// (exposé jugé et plafond au facteur de risque 0,5).
test("simulated turn, expected loss capped at my HP: pruned scoring identical to the built steps, defense term at my HP (fiche 131)", () => {
	const rates = { 2: 0.9, 3: 0.2, 4: 0.6 }
	const parts = (cell) => ({ 2: cell.y >= 6 ? 0 : 100, 3: cell.y <= 3 ? 10 : cell.y >= 6 ? 30 : 20, 4: 80 })
	for (const duel of [null, { accept: 2, riskScale: 0.5, beyond: 1 }]) {
		const w = world({ life: 60, tp: 12, chips: [cure()], enemies: [[10, 5, 20], [10, 7, 25], [12, 5, 1000]] })
		const catalog = catalogFor(w.me)
		const objective = objectiveOf(w.profile.weights)
		const toZone = (cells) => ({ cells, byKey: new Map(cells.map((entry, i) => [entry.cell.x * 4096 + entry.cell.y, i])) })
		const env = () => {
			const budget = new BookBudget()
			budget.link(catalog.book)
			return {
				me: w.me, catalog, objective, budget, rootMpGain: 0, mover: stayStill, allowRetreat: true, summon: null, duel,
				meter: { candidates: 0, retreat: 0, support: 0, summon: 0, lineOfSight: 0 },
				zone: (state, k, mp) => toZone([...computeReachableCells({ id: w.me.id, cell: state.cell }, mp, 1 + k).entries()]),
				dangerAt: (cell) => Object.values(parts(cell)).reduce((sum, value) => sum + value, 0), partAt: (cell, id) => parts(cell)[id] ?? 0,
				lossRateAt: (cell, k, enemies, removed) => {
					let total = 0
					let weighted = 0
					for (const [id, damage] of Object.entries(parts(cell))) {
						if (damage <= 0 || removed.includes(Number(id))) continue
						total += damage
						weighted += damage * rates[id]
					}
					return total > 0 ? weighted / total : undefined
				},
				lineOfSight: () => true, aim: () => 0, supportAllowed: () => ({ heal: true, shield: true })
			}
		}
		const state = {
			cell: w.me.cell, life: 60, tp: 12, mp: 3, cooldowns: catalog.chips.map(() => 0), buffs: [], shields: [], bulbs: [],
			enemies: w.foes.map((enemy, i) => ({ enemy, cell: enemy.cell, life: i === 2 ? 0 : enemy.life })),
			held: catalog.book.items.findIndex((item) => item.ref === w.me.weapon)
		}
		const full = []
		const pruned = []
		expandTurn(env(), state, 1, full)
		expandTurn(env(), state, 1, pruned, 5)
		const label = duel === null ? "no duel" : "duel"
		const capped = full.filter((step) => step.outcome.lossCap !== undefined)
		assert.ok(capped.length > 0 && capped.some((step) => step.outcome.damage > 0), `${label}: firing steps whose expected loss reaches my HP`)
		for (const step of full) {
			const standing = Math.max(0, 60 + step.restored - (step.outcome.self ?? 0))
			const loss = objective.expectedLoss(step.outcome.exposed, step.outcome.rate)
			assert.equal(step.outcome.lossCap, loss > standing ? standing : undefined, `${label} ${step.key}: plafond = mes PV`)
			const bare = { ...step.outcome, exposed: 0 }
			delete bare.lossCap
			const defense = objective.score(step.outcome) - objective.score(bare)
			assert.ok(Math.abs(defense + w.profile.weights.defense * Math.min(loss, standing)) < 1e-9, `${label} ${step.key}: ${defense}`)
			// Le plafond d'un groupe (`ceilingOf`, danger nul) ne lit pas de perte attendue.
			assert.equal(ceilingOf(env(), step), ceilingOf(env(), { ...step, outcome: bare }), `${label} ${step.key}: plafond du groupe`)
		}
		const top = (sink) => selectTop(sink, 5, byRank).map((step) => [step.key, step.score, step.danger, step.lethal])
		assert.deepEqual(top(pruned), top(full), `${label}: pruned scoring = built steps`)
	}
})

test("several enemies: the target is the one that maximizes the score", () => {
	const w = world({ enemies: [[12, 5, 1000], [9, 5, 30]] })
	const step = planBeam(w.me, w.context, w.profile, { depth: 1 }).result.best.steps[0]
	assert.equal(step.target.enemy.id, 3, "l'ennemi à 30 PV, tuable")
	assert.ok(step.outcome.kills)
})

test("enemy summons: a bulb that never hit me is not a target while a leek lives (fights 55080661, 55080673), one that hit me is", () => {
	globalThis.Bulb = class Bulb {}
	try {
		// Même monde que ci-dessus : le bulbe (30 PV, tuable sans danger) était la cible du meilleur plan.
		const target = (hitMe, enemies = [[12, 5, 1000], [9, 5, 30]]) => {
			const w = world({ enemies })
			Object.setPrototypeOf(w.foes.at(-1), Bulb.prototype)
			return planWithBook(w.me, { ...w.context, hitMe }, w.profile, { depth: 1 }).target.id
		}
		assert.equal(target(undefined), 2, "le poireau, pas le bulbe qui ne m'a jamais touché")
		assert.equal(target((id) => id === 3), 3, "un bulbe qui m'a touché reste une cible")
		assert.equal(target(undefined, [[9, 5, 30]]), 2, "sans ennemi non invoqué vivant, le bulbe est une cible")
	} finally {
		delete globalThis.Bulb
	}
})

// Éclair : cercle 1 (area 3), lancer en ligne, targets 31 avec le bit du lanceur ; Boule de feu : cercle 1, lancer en cercle, portée 2-6.
const flash = () => chip(20, "flash", 3, 1, [feature(1, 32, 35)], { minRange: 1, maxRange: 10, launchType: 1, area: 3, needsLos: true })
const fireball = () => chip(21, "fire_ball", 6, 1, [feature(1, 80, 90)], { minRange: 2, maxRange: 6, launchType: 7, area: 3, needsLos: true })
/** Ligne de vue du moteur (`Map.verifyLoS` : une entité sur la ligne bloque, hors départ et arrivée) à la place de la vue toujours dégagée. */
const engineSight = (w) => { globalThis.Field.lineOfSight = engineLineOfSight((x, y) => w.cells.get(`${x},${y}`) ?? null, () => w.me.cell) }
const aimOf = (plan, name) => {
	const i = plan.chips.findIndex((c) => c.name === name)
	return i < 0 ? undefined : plan.chipAims?.[i] ?? null
}
const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

test("area chip (a), adjacent target (fight 55080670 turn 9): aimed at a cell next to the enemy, never mine nor one putting me in its zone", () => {
	// 0 PM, moi en (6,5), arme de 4 PT x 20 en main ; l'ennemi en (7,5) est collé à moi : je serais dans la zone d'un tir direct.
	const plan = (chips, x, sight) => {
		const w = world({ mp: 0, chips, enemies: [[x, 5, 1000]] })
		if (sight) engineSight(w)
		return { w, plan: planWithBook(w.me, w.context, w.profile, { depth: 1 }) }
	}
	for (const sight of [false, true]) {
		// Lancer en cercle : la voisine (7,4), en diagonale de moi, est visible et hors de ma zone (pas ma case (6,5), ni (8,5) cachée par l'ennemi).
		const round = plan([fireball()], 7, sight)
		const aim = aimOf(round.plan, "fire_ball")
		assert.ok(aim, `sight ${sight}: lancée sur une case, pas sur l'ennemi`)
		assert.deepEqual([aim.x, aim.y], [7, 4])
		assert.ok(manhattan(aim, round.w.me.cell) > 1 && manhattan(aim, round.w.foes[0].cell) <= 1)
		// Éclair (lancer en ligne) : la seule voisine alignée avec moi est derrière l'ennemi, qui la cache (moteur `Map.verifyLoS`) : pas d'Éclair.
		const line = plan([flash()], 7, sight)
		assert.equal(aimOf(line.plan, "flash"), undefined)
		assert.ok(line.plan.weaponShots > 0, "l'arme tire toujours au contact")
		// À 2 cases : tir direct sur l'ennemi, sans case visée.
		assert.equal(aimOf(plan([flash()], 8, sight).plan, "flash"), null)
	}
})

test("area chip (b), hidden target: aimed at a visible cell next to the enemy, refused when a chest is in its zone; execution casts on that cell", () => {
	globalThis.Bulb = class Bulb {}
	globalThis.Chest = class Chest {}
	try {
		// Ennemi en (10,5) caché par son bulbe en (9,5) (une entité bloque la vue) : l'Éclair vise la case du bulbe, visible (arrivée).
		const hidden = (extra = () => {}) => {
			const w = world({ mp: 0, tp: 13, chips: [flash()], enemies: [[10, 5, 1000], [9, 5, 30]] })
			Object.setPrototypeOf(w.foes[1], Bulb.prototype)
			engineSight(w)
			extra(w)
			return { w, plan: planWithBook(w.me, w.context, w.profile, { depth: 1 }) }
		}
		// Exécution (chaque `world` remplace les globaux du jeu : exécuter juste après son plan) : lancer sur la case (useChipOnCell),
		// après revérification de la zone ; un allié arrivé dans la zone l'annule.
		const execute = (w, plan) => {
			const calls = []
			Object.assign(w.me, {
				canUseChip: () => true, useChip: (c, t) => { calls.push(`chip ${c.name} #${t.id}`); w.me.tp -= c.cost; return 1 },
				canUseChipOnCell: () => true, useChipOnCell: (c, cell) => { calls.push(`cell ${c.name} ${cell.x},${cell.y}`); w.me.tp -= c.cost; return 1 },
				canUseWeapon: () => true, useWeapon: (t) => { calls.push(`weapon #${t.id}`); w.me.tp -= 4; return 1 }, setWeapon: () => true
			})
			executeTacticalPlan(w.me, plan)
			return calls
		}
		const behind = hidden()
		assert.equal(behind.plan.target.id, 2)
		const aim = aimOf(behind.plan, "flash")
		assert.deepEqual([aim.x, aim.y], [9, 5])
		assert.ok(execute(behind.w, behind.plan).includes("cell flash 9,5"))
		const late = hidden()
		late.w.cells.get("9,6").entity = { id: 8, name: "ally", life: 100, maxLife: 100 }
		assert.ok(!execute(late.w, late.plan).some((call) => call.includes("flash")))
		// Un coffre dans la zone de la case visée : refusée (le blesser le réveille), aucune autre voisine ne convient.
		const chested = hidden((w) => {
			const box = Object.setPrototypeOf({ id: 9, name: "chest", life: 500, maxLife: 500 }, Chest.prototype)
			w.cells.get("9,4").entity = box
		})
		assert.equal(aimOf(chested.plan, "flash"), undefined)
		// Derrière un mur, lancer en cercle : la voisine (10,4) est visible depuis (6,5).
		const walled = world({ mp: 0, chips: [fireball()], enemies: [[10, 5, 1000]], walls: [[9, 5]] })
		engineSight(walled)
		const round = planWithBook(walled.me, walled.context, walled.profile, { depth: 1 })
		assert.deepEqual([aimOf(round, "fire_ball").x, aimOf(round, "fire_ball").y], [10, 4])
	} finally {
		delete globalThis.Bulb
		delete globalThis.Chest
	}
})

// Demi-finale 55945343 (16 déc. 2026) : l'adversaire tirait au Lance-grenades sur la case libre devant l'obstacle, et la zone (cercle 2) touchait
// GrosPoivreau caché derrière. Le livre ne visait une case voisine qu'avec une puce : une arme de zone ne tirait que sur un ennemi visible.
test("area weapon, hidden target (fight 55945343): the grenade launcher aims at a visible cell next to the enemy behind a wall and fires on it", () => {
	globalThis.Bulb = class Bulb {}
	globalThis.Chest = class Chest {}
	try {
		const grenade = () => ({ id: 43, name: "grenade_launcher", cost: 6, minRange: 4, maxRange: 7, needsLos: true, launchType: 7, maxUses: 2, area: 4,
			features: [feature(1, 55, 63)] })
		const setUp = (walls) => {
			const w = world({ mp: 0, tp: 13, enemies: [[11, 5, 1000]], walls })
			const weapon = grenade()
			w.me.weapon = weapon
			w.me.weapons = [weapon]
			engineSight(w)
			return { w, plan: planWithBook(w.me, w.context, w.profile, { depth: 1 }) }
		}
		// Mur en (10,5) : l'ennemi en (11,5) est caché depuis (6,5). Les deux tirs partent sur une case libre, visible, à 2 cases de lui au plus.
		const { w, plan } = setUp([[10, 5]])
		assert.ok(!Field.lineOfSight(w.me.cell, w.foes[0].cell))
		const segments = plan.weaponSegments ?? []
		assert.equal(segments.length, 1, JSON.stringify(plan.searchStatus))
		const [segment] = segments
		assert.equal(segment.weapon.name, "grenade_launcher")
		assert.equal(segment.shots, 2)
		assert.ok(segment.cell !== undefined)
		assert.ok(!segment.cell.obstacle)
		assert.ok(manhattan(segment.cell, w.foes[0].cell) <= 2)
		assert.ok(Field.lineOfSight(w.me.cell, segment.cell))
		const calls = []
		Object.assign(w.me, {
			canUseWeapon: () => false, useWeapon: (t) => { calls.push(`weapon #${t.id}`); return 1 },
			canUseWeaponOnCell: () => true, useWeaponOnCell: (cell) => { calls.push(`weapon cell ${cell.x},${cell.y}`); w.me.tp -= 6; return 1 }, setWeapon: () => true
		})
		executeTacticalPlan(w.me, plan)
		assert.deepEqual(calls, [`weapon cell ${segment.cell.x},${segment.cell.y}`, `weapon cell ${segment.cell.x},${segment.cell.y}`])
		// Ennemi visible : tir direct, aucune case visée.
		const open = setUp([])
		assert.ok(weaponSegmentsOf(open.plan).every((entry) => entry.cell === undefined))
		assert.equal(open.plan.weaponShots, 2)
	} finally {
		delete globalThis.Bulb
		delete globalThis.Chest
	}
})

// Combat 55080673 tour 3 (défaite) : corps à corps à 372,8 de danger retenu pour une mise à mort simulée plus tard, l'ennemi (507 PV)
// simulé sans soin ; il s'est soigné de 70 puis 54. Ici : moi 513 PV en (9,5), 3 PM ; ennemi immobile en (12,5), 507 PV ; danger 372,8 à
// 4 cases de lui ou moins. Corps à corps : 2 x 135 en moyenne (125 à 145, 10 PT) ; à distance : 3 x 38 (9 PT), sans danger. Fiche 119 : la
// mise à mort du tour 2 est sûre si le jet minimal (250) tue : 237 PV sans soin ; avec le soin simulé (264,7 PV), elle ne l'est plus et vaut
// sa chance P (deux jets de 125 à 145 : 73,7 % exacts, 74,8 % par `BeamKill.oddsOf`) : P × monde gagné + (1 − P) × monde raté. Le pari reste
// pris contre ce soigneur (aucun seuil sur P, décision du 30 novembre), pour une note plus basse que sans soin. Soin plus fort (90 : 327 PV au tour 2, jet maximal 290) : P = 0, tir à distance. Avant (jet
// minimal seul) : pari refusé, la mise à mort du tour 2 ne gagnait pas et payait tout son danger. Fiche 188 : au tour simulé 2, une mise à
// mort vaut c_1 × P (sûre : c_1 = 0,79, mesuré) ; sans soin le pari reste pris (210,4 contre 182,4) ; contre le soigneur, 0,79 × 74,8 %
// = 59,1 %. Courbe de mort recalée (`LEEK_DEATH`, 18 décembre 2026) : le tour simulé 2, mortel (372,8 sur ~327 PV), paie 0,18 au lieu de
// 0,41 de chance d'y mourir ; le pari (169,7) repasse devant les étincelles sans danger, le score seul tranche.
test("enemy heals in simulated turns (fight 55080673 turn 3): against a healer the later kill of the melee bet is worth its roll's chance", () => {
	const blade = () => chip(30, "broadsword", 5, 0, [feature(1, 125, 145)], { minRange: 1, maxRange: 1, maxUses: 2 })
	const spark = () => chip(31, "spark", 3, 0, [feature(1, 38, 38)], { minRange: 0, maxRange: 10 })
	const cure = (low, high) => ({ id: 40, name: "cure", cost: 4, cooldown: 1, minRange: 0, maxRange: 5, features: [feature(2, low, high)] })
	const first = (enemyChips) => {
		const w = world({ me: [9, 5], life: 513, mp: 3, chips: [blade(), spark()], enemies: [[12, 5, 507, { mp: 0, chips: enemyChips, wisdom: 20 }]],
			danger: (cell) => Math.abs(cell.x - 12) + Math.abs(cell.y - 5) <= 4 ? 372.8 : 0 })
		w.me.maxLife = 513
		const memory = new EnemyMemory()
		memory.identify(w.foes[0], 1)
		const run = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, healOf: (enemy) => memory.healOf(enemy) })
		const heal = memory.healOf(w.foes[0])
		const [turn1, turn2] = run.result.best.steps
		// Le pari : deux coups d'épée au tour joué, deux au tour simulé 2.
		const bet = run.result.beam.find((node) => node.steps.length === 2 && node.steps.every((step) => names(run, step).join() === "broadsword,broadsword"))
		return { heal: heal === null ? 0 : packetAt(heal, heal.ready, 0, true).heal, names: names(run, turn1), danger: turn1.danger, turn2, score: run.result.best.score, bet }
	}
	const plain = first([])
	assert.equal(plain.heal, 0)
	assert.deepEqual(plain.names, ["broadsword", "broadsword"], "sans puce de soin : corps à corps, mise à mort au tour simulé suivant")
	assert.equal(plain.danger, 372.8)
	assert.deepEqual([plain.turn2.outcome.won, plain.turn2.win?.chance, plain.turn2.win?.last], [false, KILL_CERTAINTY[1], true], "jet minimal 250 >= 237 : sûre, c_1 au tour 2")
	const healer = first([cure(38, 46)])
	assert.ok(Math.abs(healer.heal - 42 * 1.2) < 1e-9, "cure : 42 x (1 + 20/100), cooldown 1 : prête à chaque phase")
	const turn2 = healer.bet?.steps[1]
	assert.ok(turn2?.win !== undefined && !turn2.outcome.won, "tour 2 du pari : mise à mort incertaine, pas de victoire")
	assert.ok(Math.abs(turn2.win.chance - KILL_CERTAINTY[1] * 0.737) < 0.03, `c_1 × P ${turn2.win.chance} près de 0,79 × 73,7 %`)
	assert.ok(healer.bet.score < plain.bet.score, `le soin baisse la note du pari : ${healer.bet.score} < ${plain.bet.score}`)
	assert.deepEqual(healer.names, ["broadsword", "broadsword"], `soigneur : le pari reste devant les étincelles (${healer.score}, pari ${healer.bet.score})`)
	assert.ok(Math.abs(healer.score - healer.bet.score) < 1e-9, "the bet is the chain played")
	const strong = first([cure(70, 80)])
	assert.ok(strong.names.every((name) => name === "spark"), `soin 90 : jet maximal sous les PV, tir à distance (${strong.names})`)
	assert.equal(strong.danger, 0)
})

// Fiche 202 : le soin de l'ennemi est lu à chaque état simulé, pour chaque ennemi blessé ; ses puces ne changent pas tant que la liste des
// puces connues ne grandit pas. Accesseur `features` compté (natif facturé à chaque accès en combat). Fiche 149 : puces de soin lues une fois
// par recherche (`EnemyMemory.healOf`), le paquet de chaque phase se calcule sur elles.
test("enemy heal chips are memoized per enemy: a depth-3 beam reads each heal chip's features at most once, same value", async () => {
	const { healChipsOf } = await import("../dist/Classes/Context/EnemyMemory.js")
	const reads = new Map()
	const counted = (id, heal, cooldown) => {
		const features = [feature(2, heal, heal)]
		return { id, name: `cure${id}`, cost: 4, cooldown, minRange: 0, maxRange: 5,
			get features() { reads.set(id, (reads.get(id) ?? 0) + 1); return features } }
	}
	const chips = [counted(40, 40, 2), counted(41, 30, 3)]
	const w = world({ chips: [rock()], enemies: [[10, 5, 1000, { mp: 0, chips, wisdom: 20 }]] })
	const memory = new EnemyMemory()
	memory.identify(w.foes[0], 1)
	const run = planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true, healOf: (enemy) => memory.healOf(enemy) })
	assert.equal(run.result.depth, 3)
	for (const chip of chips) assert.ok((reads.get(chip.id) ?? 0) <= 1, `${chip.name} : ${reads.get(chip.id)} lectures de features`)
	reads.clear()
	const expected = healChipsOf(chips, 20).map((entry) => entry.heal)
	assert.ok(expected.every((heal) => heal > 0))
	assert.deepEqual(memory.healOf(w.foes[0]).chips.map((entry) => entry.heal), expected, "même valeur qu'un calcul direct")
	assert.deepEqual(memory.healOf(w.foes[0]).chips.map((entry) => entry.heal), expected, "et aux appels suivants")
})

// Fiche 149 (étape 4) : le danger d'un soigneur n'est réduit qu'une fois. Fiches 209 et 211 (retirées) : aux tours simulés, la part d'un
// soigneur blessé était celle de son plan à PT réduits par son soin, puis la fraction de perte apprise (fiche 116), mesurée sur l'exposition à
// pleins PT et qui compte déjà ses tours de soin, la réduisait encore (danger réel / prévu au tour 2 : 1,40 avec un soigneur, 1,01 sans).
// Moi en (6,5) avec 1 PM (plusieurs tours 1 : le niveau 2 s'ouvre), arme 2 x 20 ; soigneur immobile, pistolet 3 PT x 20 (portée 1-10), 10 PT,
// cure 4 PT. Carte du jeu (`buildThreatMap`) : 60 sur chacune de mes cases à 10 PT, 40 à 6 PT. `rate` : sa fraction de perte apprise. Modèle
// des ennemis de la production (`enemyModelOptions`, mémoire du module), comme au tour joué ; un identifiant neuf par monde.
let healerIds = 1490
async function mapHealerWorld({ life = 1000, maxLife = 1100, chips = [], at = [10, 5], features = [feature(1, 20, 20)], effects = [], tp = 10, rate } = {}) {
	const { enemyMemory, enemyModelOptions } = await import("../dist/Brain/TurnObservation.js")
	const w = world({ mp: 1, enemies: [[at[0], at[1], life, { id: healerIds++, mp: 0, maxLife, chips, wisdom: 0, tp }]], effects })
	const enemy = w.foes[0]
	const pistol = { id: 50, name: "pistol", cost: 3, minRange: 1, maxRange: 10, needsLos: false, launchType: 7, maxUses: 4, area: 1, features }
	const mapAt = (tp) => buildThreatMap(w.me, w.context.reachable, [{
		id: enemy.id, name: enemy.name, strength: 0, tp, weapon: pistol, otherWeapons: [], chips: [], boosts: [],
		reachable: computeReachableCells(enemy, 0, 1, { ignoreEntityId: w.me.id })
	}], 1)
	w.context.threat = mapAt(tp)
	enemyMemory.identify(enemy, 1)
	const best = () => planBeam(w.me, w.context, w.profile, {
		depth: 2, deepen: true, ...enemyModelOptions(), mover: stayStill, ...(rate === undefined ? {} : { lossRateOf: () => rate })
	}).result.best
	return { w, mapAt, steps: () => best().steps, best }
}
const cureOf = (cooldown, heal = 30) => chip(40, "cure", 4, cooldown, [feature(2, heal, heal)])

test("healer danger reduced once (fiche 149): a hurt healer threatens on simulated turn 2 with its map part, the loss at its learned fraction", async () => {
	const healer = await mapHealerWorld({ chips: [cureOf(1)], rate: 0.5 })
	for (const entry of healer.w.context.reachable.entries()) {
		assert.deepEqual([10, 6].map((tp) => healer.mapAt(tp).dangerAt(entry.cell)), [60, 40])
	}
	const [real, simulated] = healer.steps()
	assert.equal(real.cellDanger, 60, "tour réel : la carte du tour")
	assert.deepEqual([simulated.cellDanger, simulated.danger, simulated.outcome.exposed], [60, 60, 60], "tour simulé 2 : sa part de la carte (avant : 40)")
	assert.equal(simulated.outcome.rate, 0.5, "sa perte attendue : 60 x 0,5, la fraction apprise seule")
	// Garde : sans puce de soin, la même part et la même fraction.
	const plain = (await mapHealerWorld({ rate: 0.5 })).steps()[1]
	assert.deepEqual([plain.cellDanger, plain.danger, plain.outcome.exposed, plain.outcome.rate], [60, 60, 60, 0.5])
})

// Son poison : pistolet de poison cumulable (10 par tick, 3 tours), 3 tirs à 10 PT. Les ticks à venir après le tour simulé 2 sont ceux de son
// plan de la carte, comme sa part (avant : ceux du plan à PT réduits, 20, 20).
test("healer danger reduced once (fiche 149): on simulated turn 2 the poison still to come from a healer is the one of its map plan", async () => {
	globalThis.Effect.POISON = 13
	try {
		const healer = await mapHealerWorld({ chips: [cureOf(1)], features: [{ ...feature(13, 10, 10, 3), modifiers: 1 }] })
		assert.equal(healer.mapAt(10).dangerAt(healer.w.me.cell), 30, "1er tick dans le danger")
		const ticks = healer.best().state.poison.map((entry) => entry.ticks)
		assert.deepEqual(ticks, [[30], [30, 30]], "tour réel : 30, 30 ; tour simulé 2 : 30, 30 (avant : 20, 20)")
	} finally {
		delete globalThis.Effect.POISON
	}
})

// Fusion des fiches 149 et 121 : un soigneur que mon tir blesse, sous mon bouclier absolu de 15 (121, coup par coup) : danger et coups de la
// carte (3 coups de 20 : 3 x 5), plus de plan à PT réduits (avant : danger 40, 2 x 5).
test("healer danger reduced once (fiche 149) under my absolute shield: map danger, exposure hit by hit on the map plan", async () => {
	const [real, hit] = (await mapHealerWorld({ life: 1100, chips: [cureOf(1, 100)], effects: [{ type: Effect.ABSOLUTE_SHIELD, value: 15, turns: 3 }] })).steps()
	assert.deepEqual([real.danger, real.outcome.exposed], [60, 15], "tour réel : toute la carte, 3 coups de 20 sous le bouclier : 3 x 5")
	assert.ok(hit.outcome.damage > 0)
	assert.deepEqual([hit.danger, hit.outcome.exposed, hit.outcome.shield], [60, 15, 45])
})

// Fiche 114, commit 2 : aux tours simulés, le danger de ma case suit la case SIMULÉE de l'ennemi. Un ennemi que l'état a déplacé menace par
// sa capacité par distance (`ThreatMap.reachOf` : tous ses items à portée touchent depuis une case à ses PM de sa case simulée), un ennemi
// resté sur sa case garde sa part de la carte ; le tour 1 lit la carte. Sonde `frozen.mjs` : moi en (2,5), 10 PT, 3 PM, pistolet et rock
// (portée 6) ; ennemi en (18,5), 1 000 PV, 5 PM, une arme de 100 à 1-6 cases ; au tour 1 il ne peut atteindre aucune de mes cases
// (13 cases au moins > 5 + 6) : carte toute à 0. Avant : danger 0 à tous les tours simulés, même au contact de l'ennemi simulé.
const blaster = () => ({ id: 60, name: "blaster", cost: 10, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 100, 100)] })
function frozenWorld() {
	const w = world({ me: [2, 5], tp: 10, mp: 3, chips: [rock(1)], enemies: [[18, 5, 1000, { mp: 5 }]] })
	const enemy = w.foes[0]
	w.context.threat = buildThreatMap(w.me, w.context.reachable, [{
		id: enemy.id, name: enemy.name, strength: 0, tp: 10, weapon: blaster(), otherWeapons: [], chips: [], boosts: [],
		reachable: computeReachableCells(enemy, 5, 1, { ignoreEntityId: w.me.id })
	}], 1)
	return w
}
/** Distance de la case finale d'une étape à la case de l'ennemi dans l'état de cette étape (sa case simulée). */
const simulatedGap = (step) => {
	const cell = step.plan.state.enemies[0].cell
	return Math.abs(cell.x - step.finalCell.x) + Math.abs(cell.y - step.finalCell.y)
}

test("simulated danger follows the enemy (fiche 114): all-zero map, the enemy advances 5 MP, its weapon threatens on turns 2 and 3", () => {
	const w = frozenWorld()
	assert.equal(w.context.threat.maxDanger, 0, "tour 1 : hors de portée, carte toute à 0")
	const run = planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true })
	assert.equal(run.result.depth, 3)
	let near = 0
	for (const node of run.result.beam) {
		assert.equal(node.steps[0].danger, 0, "tour 1 : la carte du jeu")
		for (const step of node.steps.slice(1)) {
			const gap = simulatedGap(step)
			assert.notEqual(step.plan.state.enemies[0].cell.id, w.foes[0].cell.id, "l'ennemi a avancé")
			// À 6 cases ou moins de sa case simulée, il tire sans bouger ; jusqu'à 5 + 6 il s'approche de ses PM puis tire.
			if (gap <= 6) near++
			assert.equal(step.danger, gap <= 5 + 6 ? 100 : 0, `tour simulé ${step.plan.k + 1}, à ${gap} cases de l'ennemi simulé`)
		}
	}
	assert.ok(near > 0, "une étape d'un tour simulé finit à 6 cases ou moins de l'ennemi simulé")
})

test("simulated danger follows the enemy (fiche 114): an enemy that stays on its cell keeps the danger of the map, even within its reach", () => {
	const w = frozenWorld()
	const run = planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true, advanceOf: () => 0 })
	assert.equal(run.result.depth, 3)
	let reachable = 0
	for (const node of run.result.beam) {
		for (const step of node.steps) {
			assert.equal(step.plan.state.enemies[0].cell.id, w.foes[0].cell.id, "il reste sur sa case")
			if (simulatedGap(step) <= 5 + 6) reachable++
			assert.equal(step.danger, 0, `tour ${step.plan.k + 1} : la carte (case connue la plus proche), pas sa capacité`)
		}
	}
	assert.ok(reachable > 0, "une étape finit à sa portée : seule la carte la dit sans danger")
})

test("enemy capacity by distance (fiche 114): ThreatMap.reachOf, from a cell within its MP of where it starts, null for a hand-made map", () => {
	const w = frozenWorld()
	const reach = w.context.threat.reachOf(w.foes[0].id)
	assert.ok(reach !== null)
	assert.deepEqual([0, 1, 6, 7, 11, 12, 20].map((distance) => reach(distance)?.damage ?? 0), [100, 100, 100, 100, 100, 0, 0])
	const part = reach(9)
	assert.deepEqual([part.enemyId, part.hits.map((hit) => [hit.amount, hit.count])], [w.foes[0].id, [[100, 1]]])
	assert.ok(part.hit !== undefined, "items qui touchent : relecture à PT réduits possible")
	assert.equal(w.context.threat.withFewerTp(part, 1).damage, 0, "à 9 PT, plus de tir de 10 PT")
	assert.equal(w.context.threat.reachOf(99), null, "ennemi absent de la carte")
	assert.equal(world().context.threat.reachOf(2), null, "carte faite à la main")
})

// Fiche 114 : une seule lecture du danger par tour simulé. Un soigneur blessé qui avance (3 PM) : au tour simulé 2, sa part est sa capacité
// depuis sa case simulée (pistolet 3 x 20 = 60), comme une part de la carte ; fiche 149 : à pleins PT, sa fraction de perte réduit seule la perte.
test("simulated danger follows the enemy (fiche 114): a moving healer's capacity is read at full TP (fiche 149)", async () => {
	const { enemyMemory, enemyModelOptions } = await import("../dist/Brain/TurnObservation.js")
	const w = world({ mp: 1, enemies: [[16, 5, 1000, { id: healerIds++, mp: 3, maxLife: 1100, chips: [cureOf(1)], wisdom: 0, tp: 10 }]] })
	const enemy = w.foes[0]
	const pistol = { id: 50, name: "pistol", cost: 3, minRange: 1, maxRange: 10, needsLos: false, launchType: 7, maxUses: 4, area: 1, features: [feature(1, 20, 20)] }
	w.context.threat = buildThreatMap(w.me, w.context.reachable, [{
		id: enemy.id, name: enemy.name, strength: 0, tp: 10, weapon: pistol, otherWeapons: [], chips: [], boosts: [],
		reachable: computeReachableCells(enemy, 3, 1, { ignoreEntityId: w.me.id })
	}], 1)
	enemyMemory.identify(enemy, 1)
	const [real, simulated] = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, ...enemyModelOptions() }).result.best.steps
	assert.equal(real.cellDanger, 60, "tour réel : la carte")
	assert.notEqual(simulated.plan.state.enemies[0].cell.id, enemy.cell.id, "il a avancé")
	assert.ok(simulatedGap(simulated) <= 3 + 10)
	assert.equal(simulated.cellDanger, 60, "sa capacité à pleins PT (fiche 149 ; avant : relue à 10 - 4 PT, 40)")
})

test("enemy hypotheses are replaceable functions", () => {
	const w = world({ enemies: [[10, 5, 100]] })
	const enemy = { cell: w.foes[0].cell, mp: 3 }
	assert.equal(advanceTowardMe(enemy, w.me.cell).x, 7)
	assert.equal(stayStill(enemy, w.me.cell).x, 10)
	const nearest = nearestKnownOf(new Map([[26, { cell: { id: 26, x: 1, y: 1 }, x: 1, y: 1, danger: 7 }], [234, { cell: { id: 234, x: 9, y: 9 }, x: 9, y: 9, danger: 3 }]]))
	assert.equal(nearest({ id: 208, x: 8, y: 8 }).danger, 3, "case la plus proche")
	const run = (mover) => planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, mover }).result.best.steps.length
	assert.equal(run(stayStill), 2)
})

// Case connue d'une case (`nearestKnownOf`) : table par identifiant de case, coordonnées des cases connues rangées dans l'entrée. Les
// coordonnées d'une case sont des accesseurs facturés à chaque lecture dans le jeu : le test les compte.
test("nearest known cell: keyed by cell id, same entry as a reference search, coordinates read only once for an unknown cell", () => {
	let seed = 11
	const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
	const reads = { count: 0 }
	const grid = []
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) {
		grid.push({ x, y, cell: { id: y * 25 + x, get x() { reads.count++; return x }, get y() { reads.count++; return y } } })
	}
	for (const size of [1, 3, 17, 60]) {
		const chosen = [...grid].sort(() => random() - 0.5).slice(0, size)
		const known = new Map(chosen.map(({ x, y, cell }) => [cell.id, { cell, x, y, danger: Math.round(random() * 100) }]))
		// Référence : la plus petite distance de Manhattan, la première insérée à égalité.
		const reference = (x, y) => {
			let best = null
			let bestDistance = Infinity
			for (const entry of known.values()) {
				const distance = Math.abs(entry.x - x) + Math.abs(entry.y - y)
				if (distance < bestDistance) { bestDistance = distance; best = entry }
			}
			return best
		}
		const nearest = nearestKnownOf(known)
		for (const { x, y, cell } of grid) {
			reads.count = 0
			const found = nearest(cell)
			const first = reads.count
			reads.count = 0
			assert.equal(nearest(cell), found, `${size} known, (${x},${y}): same entry at the second call`)
			assert.equal(reads.count, 0, `${size} known, (${x},${y}): no coordinate read at the second call`)
			assert.equal(found, reference(x, y), `${size} known, (${x},${y})`)
			assert.equal(first, known.has(cell.id) ? 0 : 2, `${size} known, (${x},${y}): coordinate reads at the first call`)
		}
	}
})

// Fiche 163 : case connue la plus proche par anneaux autour de la case. Cases connues : un losange troué autour de (12,5) (ma zone), rangé par
// distance ; toute case de la grille, puis une case connue ajoutée après les premières lectures : même entrée que la recherche de référence.
// L'index bâti, une case inconnue ne relit les coordonnées d'aucune case connue (avant : toutes, à chaque case inconnue).
test("nearest known cell (fiche 163): the ring search gives the reference entry, known coordinates are read once per index", () => {
	const reads = { count: 0 }
	const coords = []
	const entryOf = (x, y) => {
		coords.push([x, y])
		return { cell: { id: y * 25 + x, x, y }, get x() { reads.count++; return x }, get y() { reads.count++; return y }, danger: x + 2 * y }
	}
	const known = new Map()
	for (let d = 0; d <= 4; d++) {
		for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) {
			if (Math.abs(x - 12) + Math.abs(y - 5) === d && (x * 3 + y) % 7 !== 0) { const entry = entryOf(x, y); known.set(entry.cell.id, entry) }
		}
	}
	// Référence : la plus petite distance de Manhattan, la première insérée à égalité (coordonnées gardées à part, sans lecture comptée).
	const reference = (x, y) => {
		let best = -1
		let bestDistance = Infinity
		coords.forEach(([kx, ky], rank) => { const distance = Math.abs(kx - x) + Math.abs(ky - y); if (distance < bestDistance) { bestDistance = distance; best = rank } })
		return [...known.values()][best]
	}
	const nearest = nearestKnownOf(known)
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) {
		const cell = { id: y * 25 + x, x, y }
		const before = reads.count
		assert.equal(nearest(cell), reference(x, y), `(${x},${y})`)
		if (!known.has(cell.id) && before > 0) assert.equal(reads.count, before, `(${x},${y}): no known coordinate read`)
	}
	assert.equal(reads.count, 2 * known.size, "each known cell's coordinates read once, by the index")
	// Une case connue de plus après les lectures : l'index est refait ; les cases déjà lues gardent leur entrée (mémo, comme avant).
	const late = entryOf(24, 10)
	known.set(late.cell.id, late)
	assert.equal(nearest({ id: 11 * 25 + 24, x: 24, y: 11 }), late, "a cell read after the new known cell sees it")
})

// Fiche 159 : une carte de danger coupée avec des cases lues ne refuse plus le livre (avant : null, plan B) ; données de la carte coupées (zone
// d'un ennemi, zone d'un item) ou carte coupée avant sa première case : toujours null.
test("fallback: no beam on stale data, cut map inputs or a map cut before its first cell, so planAct plays; a cut map with read cells plays", () => {
	const w = world({ chips: [rock()] })
	const complete = planWithBook(w.me, w.context, w.profile, { depth: 1 })
	assert.ok(complete !== null)
	const copy = (extra) => ({ ...w.context, threat: Object.assign(Object.create(Object.getPrototypeOf(w.context.threat)), w.context.threat, extra) })
	const cut = planWithBook(w.me, copy({ truncated: true }), w.profile, { depth: 1 })
	assert.ok(cut !== null, "cut map, every cell read: the book plays")
	assert.deepEqual([cut.destination.id, cut.tpUsed, cut.weaponShots], [complete.destination.id, complete.tpUsed, complete.weaponShots], "the same plan")
	assert.equal(planWithBook(w.me, copy({ inputsTruncated: true }), w.profile), null)
	assert.equal(planWithBook(w.me, copy({ truncated: true, byKey: new Map() }), w.profile), null, "cut before its first cell")
	assert.equal(planWithBook(w.me, { reachable: null, threat: null }, w.profile), null)
	const dead = world({ enemies: [[10, 5, 0]] })
	assert.equal(planWithBook(dead.me, dead.context, dead.profile), null, "aucun ennemi vivant")
})

// Fiche 159 : carte coupée après les cases à 1 PM au plus (moi en (6,5), 4 PM, mur en (6,6)). Lues : moi 500, (7,5) 100, (6,4) 20, (5,5) 10 ;
// anneau (lues voisines d'une non lue) : (7,5), (6,4), (5,5), max 100 ; ma case n'en est pas (ses voisines sont lues ou le mur). Avant la fiche,
// le livre refusait la carte ; une case simulée hors carte lisait sa case lue la plus proche.
test("cut threat map: an unread cell reads the most dangerous ring cell, or its nearest read cell if more dangerous; one journal line", async () => {
	const { LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
	const read = { "6,5": 500, "7,5": 100, "6,4": 20, "5,5": 10 }
	const w = world({ mp: 4, walls: [[6, 6]], threats: (cell) => [[2, read[`${cell.x},${cell.y}`] ?? 1000]] })
	const threat = w.context.threat
	const kept = new Map([...threat.byKey].filter(([, entry]) => entry.mpCost <= 1))
	assert.equal(kept.size, 4)
	const cut = { ...w.context, threat: Object.assign(Object.create(Object.getPrototypeOf(threat)), threat, { truncated: true, byKey: kept }) }
	const lines = [], oldLog = console.log
	const planning = new LogConfig(); planning.setAll(false).setEnabled(LOG_CONTEXT.PLANNING, true)
	console.log = (...args) => { lines.push(args.join(" ")) }
	let run, whole
	try {
		initLeekLogging(planning)
		run = planBeam(w.me, cut, w.profile, { depth: 1 })
		lines.push("--")
		whole = planBeam(w.me, w.context, w.profile, { depth: 1 })
	} finally {
		console.log = oldLog
		initLeekLogging(config)
	}
	assert.ok(run !== null && whole !== null)
	const size = w.context.reachable.size
	const at = (x, y) => run.partsAt(w.cells.get(`${x},${y}`)).map((part) => part.damage)
	assert.deepEqual(at(8, 5), [100], "(8,5): ring max, also its nearest read cell")
	assert.deepEqual(at(4, 5), [100], "(4,5): ring max 100, not its nearest read cell (5,5) at 10")
	assert.deepEqual(at(6, 7), [500], "(6,7), 4 MP around the wall: its nearest read cell is mine, 500, off the ring")
	assert.deepEqual(at(1, 5), [100], "(1,5), beyond the zone: the nearest cell is the unread (2,5), at 100, not (5,5) at 10")
	const cutLines = lines.filter((line) => line.startsWith("[Book] cut threat map"))
	assert.deepEqual(cutLines, [`[Book] cut threat map: 4/${size} cells read; ${size - 4} unread read at the ring max 100.0 (3 ring cells), ` +
		"1 of them at their nearest read cell (up to 500.0)"], "one line, for the cut map only")
	assert.deepEqual(whole.partsAt(w.cells.get("4,5")).map((part) => part.damage), [1000], "complete map: the cell's own reading")
})

test("budget cut: the best COMPLETE plan is kept, never half a plan", () => {
	const w = world({ chips: [rock(), protein(2)] })
	const one = planBeam(w.me, w.context, w.profile, { depth: 1 })
	const two = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 })
	assert.ok(two.work > one.work)
	// Coupé pendant le tour 2 : le niveau 2 est abandonné, le tour 1 complet reste.
	const cut = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, workLimit: one.work + 1 })
	assert.equal(cut.result.cut, "work limit")
	assert.equal(cut.result.depth, 1)
	assert.equal(cut.result.best.steps.length, 1)
	assert.equal(cut.result.best.steps[0].key, one.result.best.steps[0].key, "même meilleur tour 1")
	const plan = planWithBook(w.me, w.context, w.profile, { deepen: true, depth: 2, workLimit: one.work + 1 })
	assert.match(plan.searchStatus, /cut: work limit/)
	// Coupé pendant le tour 1 : seules des étapes déjà complètes restent ; avant la première, aucun plan (repli planAct).
	const early = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, workLimit: 30 })
	if (early.result.best !== null) assert.ok(early.result.best.steps.every((step) => step.combo !== undefined && step.finalCell !== undefined))
	assert.equal(planWithBook(w.me, w.context, w.profile, { workLimit: 1 }), null)
})

test("work units of the beam by width and depth (counted iterations, not game operations)", (t) => {
	const lines = []
	for (const [label, chips] of [["gun + rock + protein + cure", [rock(), protein(2), cure()]], ["gun only", []]]) {
		for (const width of [1, 3, 5]) for (const depth of [1, 2, 3]) {
			const w = world({ chips, enemies: [[12, 5, 1000]], danger: (cell) => Math.abs(cell.x - 12) * 5 })
			const run = planBeam(w.me, w.context, w.profile, { width, depth, deepen: true })
			lines.push(`${label} width ${width} depth ${depth}: ${run.work} beam units + ${run.catalog.book.work} table units, ${run.catalog.book.tablesBuilt} tables, reached depth ${run.result.depth}`)
		}
	}
	t.diagnostic(lines.join("\n"))
	const w = world({ chips: [rock(), protein(2), cure()] })
	assert.ok(planBeam(w.me, w.context, w.profile, { width: 5, deepen: true, depth: 3 }).work < 500000)
})

// --- boost de force posé sans tir (faille B) -------------------------------------------------------------------------------------
const sparkChip = () => chip(20, "spark", 3, 0, [feature(1, 12, 12)], { maxRange: 10 })

test("idle boost: far from the enemy (17), a strength boost is cast when it covers the first expected shot", () => {
	// Distance 17, spark portée 10, mes PM 5, ceux de l'ennemi 3 : premier tir au tour 1 (17 - 5 - 3 - 5 = 4 <= 10) ; protein dure 2 tours
	// (le tour du lancer compte pour 1) : il couvre ce tir. Fiche 167 : part mesurée, recharge 4 de la puce de test, 0,280 - 0,168 - 0,108 > 0.
	const w = world({ me: [2, 5], mp: 5, enemies: [[19, 5, 1000]], chips: [protein(2), sparkChip()] })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	const step = run.result.best.steps[0]
	assert.deepEqual(step.boosts.map((b) => b.chip.name), ["protein"], "the boost is cast although nothing can be shot this turn")
	assert.equal(step.combo.items.length, 0)
	assert.ok(step.idleCredit > 0)
	assert.equal(run.result.depth, 1)
})

test("idle boost: no credit when the effect ends before the first shot, or when the contact is too far", () => {
	for (const [label, turns, enemy] of [["effect of one turn", 1, [19, 5, 1000]], ["contact too late", 2, [24, 10, 1000]]]) {
		const w = world({ me: [0, 0], mp: 5, enemies: [enemy], chips: [protein(turns), sparkChip()] })
		const step = planBeam(w.me, w.context, w.profile, { depth: 1 }).result.best.steps[0]
		assert.deepEqual(step.boosts, [], label)
		assert.equal(step.idleCredit, 0, label)
	}
})

test("idle boost: with the next turn simulated (depth 2) the credit is not added a second time", () => {
	// Fiche 167 : recharge 3 ou 4, la protéine ne revient pas dans les 2 tours simulés (même suite), mais son crédit sans tir diffère
	// (0,280 - 0,168 ou 0,280 - 0,168 - 0,108 x gain) : au niveau 1 il compte, au niveau 2 le score ne le lit pas.
	const run = (cooldown, depth) => {
		const w = world({ me: [2, 5], mp: 5, enemies: [[19, 5, 1000]], chips: [chip(11, "protein", 3, cooldown, [feature(3, 60, 60, 2)]), sparkChip()] })
		return planBeam(w.me, w.context, w.profile, depth === 1 ? { depth: 1 } : { depth: 2, deepen: true }).result
	}
	assert.notEqual(run(3, 1).best.score, run(4, 1).best.score, "depth 1: the estimate counts")
	const [three, four] = [run(3, 2), run(4, 2)]
	assert.equal(three.depth, 2)
	assert.equal(three.best.score, four.best.score, "level-2 scores are real simulated damage, not the sum of the estimate")
})

test("idle boost: no credit when a non-lethal shot exists this turn, even a bad one (a boost alone never beats a shot, 55005891 turn 2)", () => {
	// Distance 15, spark portée 10, PM 5 : seul tirer depuis la case 7 est possible, dans une zone de danger 100 (non létal, score -11,6).
	// Sans la garde « aucun tir », le plan « protein seul » reçoit son crédit sans tir (> 0) et passe devant le repos ; avec elle, aucun score n'est majoré.
	const w = world({ me: [2, 5], mp: 5, enemies: [[17, 5, 1000]], chips: [protein(2), sparkChip()], danger: (c) => (Math.abs(c.x - 17) + Math.abs(c.y - 5) <= 10 ? 100 : 0) })
	const { beam, depth } = planBeam(w.me, w.context, w.profile, { depth: 1 }).result
	assert.equal(depth, 1)
	assert.ok(beam.some((node) => node.steps[0].outcome.damage > 0 && !node.steps[0].lethal), "a non-lethal shot is in the beam")
	assert.ok(beam.some((node) => node.steps[0].idleCredit > 0), "the credit exists but is not applied")
	// Le crédit au-delà de l'horizon d'un boost qui tire (fiche 123, `beyond`) est à part : il n'est pas le crédit sans tir.
	for (const node of beam) assert.equal(node.score, node.steps[0].score + (node.beyond ?? 0), "no idle credit added")
})

// --- crédit d'un boost posé sans tir mesuré (fiche 167) ------------------------------------------------------------------------------
// Protéine réelle : 2 tours (le lancer compris), recharge 3. Tour 1, mes PM 7, ceux de l'ennemi 4 (non observé : tous ses PM), faisceau
// arrêté au niveau 1. Étincelle portée 10 : contact du modèle au tour suivant à 18 comme à 25 cases (25 - 7 - 10 = 8 <= 7 + 4).
const realProtein = () => chip(11, "protein", 3, 3, [feature(3, 60, 60, 2)])
const facing = (distance, extra = {}) =>
	world({ me: [2, 5], mp: 7, width: 40, enemies: [[2 + distance, 5, 1000, { mp: 4 }]], chips: [realProtein(), sparkChip()], ...extra })

test("idle boost (fiche 167): the protein is worth the measured first shots it covers less those that fall in its recharge, not 0.75 x gain", async () => {
	const { FIRST_SHOT_CHANCE } = await import("../dist/Classes/Plannification/BeamVariants.js")
	// Part = P(1er tir à mon tour suivant) - P(1er tir au tour d'après, protéine expirée et en recharge) = 0,280 - 0,168 ; gain : arme et
	// 2 étincelles à force +60, 26,4. Avant : 0,75 x (2 - 1) x 26,4 = 19,8.
	for (const distance of [18, 25]) {
		const w = facing(distance)
		const { result } = planBeam(w.me, w.context, w.profile, { depth: 1 })
		const step = result.best.steps[0]
		assert.equal(result.depth, 1)
		assert.deepEqual(step.boosts.map((b) => b.chip.name), ["protein"], `${distance} cells: still cast when nothing else is worth more`)
		assert.ok(Math.abs(step.idleCredit - (FIRST_SHOT_CHANCE[0][0] - FIRST_SHOT_CHANCE[0][1]) * 26.4) < 1e-9, `${distance} cells: ${step.idleCredit}`)
	}
})

test("idle boost (fiche 167): with TP for only one of them, a small heal now beats the protein cast without a shot (before: 0.75 x gain won)", () => {
	// 6 PT : protéine (3) ou soin (4). Soin de 6 PV à 200/300 : + 3 au score ; protéine : 0,112 x 14,4 (2 étincelles) = 1,6 ; avant : 10,8.
	for (const distance of [18, 25]) {
		const w = facing(distance, { tp: 6, life: 200, chips: [realProtein(), sparkChip(), cure(6)] })
		const step = planBeam(w.me, w.context, w.profile, { depth: 1 }).result.best.steps[0]
		assert.deepEqual(step.boosts, [], `${distance} cells`)
		assert.deepEqual(step.supports.map((s) => s.chip.name), ["cure"], `${distance} cells`)
	}
})

test("idle boost (fiche 167): beyond the next-turn contact the protein costs the first shot that falls in its recharge: negative credit, not cast", async () => {
	const { FIRST_SHOT_CHANCE } = await import("../dist/Classes/Plannification/BeamVariants.js")
	// 32 cases : contact du modèle au tour 2 (32 - 7 - 10 = 15 > 11) ; part = P(1) - P(2) sur cette ligne = 0,083 - 0,222 < 0. Avant : 0.
	const w = facing(32)
	const { result } = planBeam(w.me, w.context, w.profile, { depth: 1 })
	assert.deepEqual(result.best.steps[0].boosts, [])
	const boosted = result.beam.find((node) => node.steps[0].boosts.length > 0)
	const expected = (FIRST_SHOT_CHANCE[1][0] - FIRST_SHOT_CHANCE[1][1]) * 26.4
	assert.ok(boosted !== undefined && Math.abs(boosted.steps[0].idleCredit - expected) < 1e-9, `${boosted?.steps[0].idleCredit} != ${expected}`)
})

test("idle shot share (fiche 167): duration, recharge and once-per-fight chips read the measured first-shot chances", async () => {
	const { idleShotShare, FIRST_SHOT_CHANCE: [one, two, three] } = await import("../dist/Classes/Plannification/BeamVariants.js")
	const close = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-12, `${label}: ${actual} != ${expected}`)
	close(idleShotShare(1, 2, 3), one[0] - one[1], "protein")
	close(idleShotShare(1, 3, 5), one[0] + (one[0] + one[1]) - one[2] - one[3], "3 turns, recharge 5")
	close(idleShotShare(1, 1, 3), -(one[0] + one[1]), "effect of the cast turn only")
	close(idleShotShare(1, 2, -1), one[0] - one.slice(1).reduce((sum, chance) => sum + chance, 0), "once per fight: never back")
	close(idleShotShare(1, 2, 1), one[0], "back before it expires")
	close(idleShotShare(2, 2, 3), two[0] - two[1], "contact at turn 2")
	close(idleShotShare(5, 2, 3), three[0] - three[1], "contact at turn 3 or later")
	assert.equal(idleShotShare(Infinity, 2, 3), 0, "nobody advances")
})

test("boost durations in the archived fight 55005067: protein lasts 2 turns, motivation 3, removed at the start of my turn that follows", async () => {
	const { readFileSync } = await import("node:fs")
	const f = JSON.parse(readFileSync(new URL("./data/fight-55005067.json", import.meta.url), "utf8"))
	const added = new Map(), removed = []
	let turn = 0, entity = null
	for (const a of f.data.actions) {
		if (a[0] === 6) turn = a[1]
		else if (a[0] === 7) entity = a[1]
		else if (a[0] === 302 && entity === 0 && (a[5] === 38 || a[5] === 32) && a[3] === 0) added.set(a[2], { type: a[5], turns: a[7], turn })
		else if (a[0] === 303 && added.has(a[1])) removed.push({ ...added.get(a[1]), removedTurn: turn, removedBy: entity })
	}
	const protein = removed.filter((r) => r.type === 38)
	assert.ok(protein.length >= 2)
	for (const r of protein) { assert.equal(r.turns, 2); assert.equal(r.removedTurn - r.turn, 2); assert.equal(r.removedBy, 0, "removed in my own turn section") }
})

test("profile weights pick the scenario: a profile that values healing heals first, one that values attack strikes", () => {
	const first = (weights) => {
		const w = world({ life: 60, chips: [cure(40)], enemies: [[9, 5, 1000]], danger: () => 20 })
		w.profile = new LeekProfile(weights)
		return planBeam(w.me, w.context, w.profile, { depth: 1 }).result.best.steps[0]
	}
	const cautious = first({ attack: 0.8, kill: 0.3, defense: 2.4, shield: 0.4, selfHeal: 1, progress: 0.4 })
	const bold = first({ attack: 1.2, kill: 0.7, defense: 0.4, shield: 0, selfHeal: 0.1, progress: 2.5 })
	assert.equal(cautious.supports.length, 1, "peu agressif : se soigne")
	assert.equal(bold.supports.length, 0, "très agressif : garde ses PT pour frapper")
	assert.ok(bold.outcome.damage >= cautious.outcome.damage)
})

// Fiche 150 : la chance de mourir sur une case mortelle, MESURÉE (J6 à J9.2, 128 tours mortels de nos poireaux, 70 morts), est une logistique de
// x = borne / PV : P = u / (1 + u), u = (x / 1,6)^1,14 ; la fraction de perte apprise de l'ennemi ne la prédit pas mieux hors échantillon.
const leekDeath = (x) => { const u = Math.pow(x / 2.82, 1.64); return u / (1 + u) }

// Fiche 129 (décision de l'éleveur : le profil décide). Avant : un tour mortel n'était jamais choisi s'il existait un autre plan, quel que
// soit le poids de survie (rang « non mortel d'abord »). Maintenant, aucun rang : son coût de mort (`deathCost`, survie × (1 000 + excès))
// est retranché du score. Même monde : kamikaze (survie 0, défense 0), le tir depuis la case mortelle l'emporte ; survie 1, le plan sûr.
test("a lethal turn pays its death in the score, weighed by survival: kamikaze strikes from the lethal cell, survival 1 keeps the safe plan", () => {
	const reach = (cell) => Math.abs(cell.x - 10) + Math.abs(cell.y - 5) <= 6
	const best = (weights) => {
		const w = world({ me: [3, 5], danger: (cell) => reach(cell) ? 1000 : 0 })
		w.profile = new LeekProfile(weights)
		w.profile.allowHiding = false
		const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
		assert.ok(run.result.beam.some((node) => node.steps[0].lethal && node.steps[0].outcome.damage > 0), "a lethal shot exists")
		return run.result.best.steps[0]
	}
	const kamikaze = best({ defense: 0, survival: 0 })
	assert.ok(kamikaze.lethal && kamikaze.outcome.damage > 0, "kamikaze: the lethal shot")
	const careful = best({ defense: 0, survival: 1 })
	assert.ok(!careful.lethal && careful.outcome.damage === 0, "survival 1: the safe plan, no shot")
})

// Fiche 129, garde de Kassbi (survie 1, ses poids) : à 100 PV, un tir mortel meilleur qu'un tir sûr (pierre courte de 100 + pistolet, 120,
// sous un danger de 100 : 120 − 0,5 × 100 = 70, contre deux tirs de pistolet, 40, à danger nul) reste derrière lui, à profondeur 2 : son coût
// de mort passe l'écart, comme le rang d'avant. Le score de l'étape mortelle est celui de l'objectif moins ce coût : depuis la fiche 150, sa
// chance mesurée d'y mourir × (1 000 + excès) (x = 1 : 0,37 × 1 000 ; avant : 1 000 + excès).
test("Kassbi (survival 1): a lethal shot a little better than a safe one stays behind it, its death cost in its score", () => {
	const shortRock = chip(10, "rock", 5, 3, [feature(1, 100, 100)], { maxRange: 3 })
	const w = world({ life: 100, mp: 3, chips: [shortRock], enemies: [[10, 5, 1000]],
		danger: (cell) => Math.abs(cell.x - 10) + Math.abs(cell.y - 5) <= 3 ? 100 : 0 })
	w.profile.allowHiding = false
	const run = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, mover: stayStill })
	const objective = objectiveOf(w.profile.weights)
	const lethal = run.trace.candidates.filter((step) => step.lethal && step.outcome.damage > 0)
	const safe = run.trace.candidates.filter((step) => !step.lethal && step.outcome.damage > 0)
	assert.ok(lethal.length > 0 && safe.length > 0, "a lethal shot and a safe shot exist")
	const raw = (step) => objective.score(step.outcome)
	assert.ok(Math.max(...lethal.map(raw)) > Math.max(...safe.map(raw)), "before its death cost, the lethal shot scores more")
	for (const step of lethal) {
		const cost = leekDeath(step.outcome.exposed / step.limit) * (1000 + step.outcome.exposed - step.limit)
		assert.ok(Math.abs(step.score - (raw(step) - cost)) < 1e-9, step.key)
	}
	const first = run.result.best.steps[0]
	assert.ok(!first.lethal && first.outcome.damage > 0, "the safe shot is played")
})

// Fiche 150 (a) : une case juste au-dessus de mes PV (danger 105 sur 100 PV, x = 1,05) ne coûte plus 1 000 + excès mais sa chance d'y mourir
// (0,17 avec la courbe recalée du 18 décembre 2026) × (1 000 + excès), que l'ennemi ait une fraction de perte apprise basse (0,1) ou haute
// (1). Échouait avant : 1 005 retranchés.
test("a lethal turn just above my HP pays its measured chance of dying x (1 000 + excess), not 1 000, whatever the learned fraction (fiche 150)", () => {
	for (const rate of [0.1, 1]) {
		const w = world({ life: 100, threats: () => [[2, 105]] })
		w.profile.allowHiding = false
		const run = planBeam(w.me, w.context, w.profile, { depth: 1, lossRateOf: () => rate, everyCandidate: true })
		const objective = objectiveOf(w.profile.weights)
		const lethal = run.trace.candidates.filter((step) => step.lethal && step.outcome.heal === 0)
		assert.ok(lethal.length > 0, "lethal candidates")
		for (const step of lethal) {
			const x = step.outcome.exposed / step.limit
			assert.ok(Math.abs(x - 1.05) < 1e-9, `x = ${x}`)
			const cost = leekDeath(x) * (1000 + step.outcome.exposed - step.limit)
			assert.ok(cost > 150 && cost < 180, `${cost}: about 0.17 x 1 005`)
			assert.ok(Math.abs(step.score - (objective.score(step.outcome) - cost)) < 1e-9, `fraction ${rate}, ${step.key}: ${step.score}`)
		}
	}
})

// Fiche 150 (b), garde : loin au-dessus de mes PV (danger 1 000 sur 100 PV, x = 10), la chance d'y mourir est 0,89 : le coût reste proche de
// celui d'avant (1 000 + excès), un tir mortel ne passe pas devant le plan sûr.
test("far above my HP (x = 10) the death cost stays close to 1 000 + excess, the safe plan is kept (fiche 150 guard)", () => {
	const w = world({ life: 100, mp: 3, chips: [rock()], danger: (cell) => Math.abs(cell.x - 10) + Math.abs(cell.y - 5) <= 6 ? 1000 : 0 })
	w.profile.allowHiding = false
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, everyCandidate: true })
	const objective = objectiveOf(w.profile.weights)
	const lethal = run.trace.candidates.filter((step) => step.lethal && step.outcome.damage > 0)
	assert.ok(lethal.length > 0, "a lethal shot exists")
	for (const step of lethal) {
		const cost = objective.score(step.outcome) - step.score
		assert.ok(cost >= 0.88 * (1000 + step.outcome.exposed - step.limit), `${step.key}: ${cost}`)
		assert.ok(Math.abs(step.death - leekDeath(10)) < 1e-9 && step.death > 0.88, `${step.death}`)
	}
	assert.ok(!run.result.best.steps[0].lethal, "the safe plan is played")
})

// Combat d'équipe : un poireau seul en pointe meurt plus que la courbe d'équipe ne l'annonce (combats de HQ du 17 décembre 2026 au 1er janvier
// 2027 : 30 morts pour 19,6 annoncées à 10 cases ou plus de tout allié). Sa case finale sans poireau allié vivant à moins de 10 cases (ni bulbe
// ni tourelle) prend la courbe isolée (`LEEK_DEATH_ISOLATED`) ; avec un allié près d'elle, la courbe d'équipe ; hors équipe, la courbe solo.
test("team fight: a lethal final cell with no ally leek within 10 cells takes the isolated death curve, near an ally the team curve", async () => {
	const { LEEK_DEATH, LEEK_DEATH_ISOLATED, LEEK_DEATH_TEAM, ISOLATION_DISTANCE, deathChance } = await import("../dist/Classes/Plannification/BookObjective.js")
	assert.deepEqual(LEEK_DEATH_ISOLATED, { half: 3.9, slope: 1.58 })
	assert.equal(ISOLATION_DISTANCE, 10)
	for (const x of [1.02, 1.5, 3, 6]) {
		assert.ok(deathChance(x, LEEK_DEATH_TEAM) < deathChance(x, LEEK_DEATH_ISOLATED), `isolated above team at ${x}`)
		assert.ok(deathChance(x, LEEK_DEATH_ISOLATED) < deathChance(x, LEEK_DEATH), `isolated below solo at ${x}`)
	}
	const chances = (friends, type = 2) => {
		const w = world({ life: 500, chips: [rock()], danger: (cell) => Math.abs(cell.x - 10) + Math.abs(cell.y - 5) <= 6 ? 750 : 0 })
		w.profile.allowHiding = false
		const allies = friends.map(([x, y, extra = {}], i) => ({ id: 20 + i, name: `ally${i}`, life: 400, maxLife: 400, cell: w.cells.get(`${x},${y}`), ...extra }))
		Object.assign(globalThis.Fight, { type, getAllies: () => [w.me, ...allies] })
		const run = planBeam(w.me, w.context, w.profile, { depth: 1, everyCandidate: true })
		delete globalThis.Fight.type
		const lethal = run.trace.candidates.filter((step) => step.lethal)
		assert.ok(lethal.length > 0, "a lethal cell exists")
		return lethal.map((step) => ({ step, near: allies.filter((a) => a.life > 0 && !a.summoned)
			.some((a) => Math.abs(a.cell.x - step.finalCell.x) + Math.abs(a.cell.y - step.finalCell.y) < 10) }))
	}
	const x = (step) => step.outcome.exposed / step.limit
	// Allié vivant à 13 cases ou plus de toutes mes cases, et un allié mort à côté de moi : toutes mes cases mortelles sont isolées.
	for (const { step, near } of chances([[22, 10], [7, 5, { life: 0 }]])) {
		assert.equal(near, false, step.key)
		assert.ok(Math.abs(step.death - deathChance(x(step), LEEK_DEATH_ISOLATED)) < 1e-9, `isolated ${step.key}: ${step.death}`)
	}
	// Allié juste derrière moi, et un bulbe ou une tourelle ne comptent pas comme allié.
	let sawNear = false
	for (const { step, near } of chances([[6, 6], [9, 5, { summoned: true }]])) {
		sawNear ||= near
		assert.ok(Math.abs(step.death - deathChance(x(step), near ? LEEK_DEATH_TEAM : LEEK_DEATH_ISOLATED)) < 1e-9, `${near} ${step.key}: ${step.death}`)
	}
	assert.ok(sawNear, "some lethal cell is near the ally")
	// Hors équipe : la courbe solo, allié ou pas.
	for (const { step } of chances([[6, 6]], 0)) assert.ok(Math.abs(step.death - deathChance(x(step), LEEK_DEATH)) < 1e-9, `solo ${step.key}`)
})

// Fiche 150, étalonnage du bulbe : sur ses tours mortels de l'archive (rapport x de 20 quantiles), sa courbe redonne la part des morts mesurée
// (270 sur 1 866 : 0,145). Courbes du poireau recalées sur les combats du 15 au 18 décembre 2026 (`LEEK_DEATH`, `LEEK_DEATH_TEAM`) : logit de la
// nouvelle chance = −0,93 + 1,44 × logit de l'ancienne (demi 1,6, pente 1,14) hors équipe, −2,03 + 1,38 × logit en équipe et en guerre.
test("the death curves: the bulb's gives back its archived rate, the leek's are the recalibration of the old curve (fiche 150)", async () => {
	const { BULB_DEATH, LEEK_DEATH, LEEK_DEATH_TEAM, deathChance } = await import("../dist/Classes/Plannification/BookObjective.js")
	assert.deepEqual(LEEK_DEATH, { half: 2.82, slope: 1.64 })
	assert.deepEqual(LEEK_DEATH_TEAM, { half: 5.8, slope: 1.58 })
	const bulbs = [1.06, 1.2, 1.3, 1.43, 1.53, 1.62, 1.71, 1.86, 2.03, 2.23, 2.44, 2.7, 2.92, 3.24, 3.59, 3.89, 4.29, 4.86, 6.93, 18.58]
	const mean = (xs, curve) => xs.reduce((sum, x) => sum + deathChance(x, curve), 0) / xs.length
	assert.ok(Math.abs(mean(bulbs, BULB_DEATH) - 0.145) < 0.01, `${mean(bulbs, BULB_DEATH)}`)
	const logit = (p) => Math.log(p / (1 - p))
	const old = { half: 1.6, slope: 1.14 }
	for (const x of [1, 1.25, 1.6, 2, 3, 5, 10]) {
		const before = logit(deathChance(x, old))
		assert.ok(Math.abs(logit(deathChance(x, LEEK_DEATH)) - (-0.93 + 1.44 * before)) < 0.03, `solo at ${x}`)
		assert.ok(Math.abs(logit(deathChance(x, LEEK_DEATH_TEAM)) - (-2.03 + 1.38 * before)) < 0.05, `team at ${x}`)
		assert.ok(deathChance(x, LEEK_DEATH_TEAM) < deathChance(x, LEEK_DEATH), `team below solo at ${x}`)
	}
	// Sous mes PV, aucune chance ; mes tirs qui me tuent : sûre.
	assert.equal(deathChance(0.99, LEEK_DEATH), 0)
	assert.equal(deathChance(Number.POSITIVE_INFINITY, LEEK_DEATH), 1)
	assert.ok(Math.abs(deathChance(2.82, LEEK_DEATH) - 0.5) < 1e-12, "one chance in two at 2.82 x my HP")
})

// Fiche 132. Je suis un bulbe (`summoned`) : ma vie a un prix, ce que je vaux encore pour mon invocateur (`bulbLifeValue`, ses PV manquants
// et sa force, avec les poids de MON objectif) × la chance mesurée d'en mourir (fiche 150, `BULB_DEATH` : à 10 fois ses PV, 0,33 ; avant :
// 0,24 partout). Tout est mortel (danger 1 000, 0 PM) : chaque tour mortel paie cette perte attendue à sa propre chance, et le tour suivant
// compte à la chance d'être encore en vie (1 − chance du tour 1), son coût de mort compris (fiche 178 : survie multipliée, comme un poireau ;
// avant, règle « une fois » de la fiche 132 : le tour 2 ne payait plus sa mort). Avant la fiche 132 : survie 0, la mort ne coûtait rien ; à
// survie 1, elle coûtait 1 000 + excès à chaque tour.
test("a bulb's death costs what it is still worth x its chance of dying, on each lethal turn; the next turn weighs the chance of being alive (fiches 132, 178)", async () => {
	const { bulbLifeValue, bulbWorthOf, lifeWeights } = await import("../dist/Classes/Plannification/BookSummonValue.js")
	const { BULB_DEATH } = await import("../dist/Classes/Plannification/BookObjective.js")
	const { bulbModelOfEntity } = await import("../dist/Classes/Plannification/BookSummon.js")
	const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
	const w = world({ mp: 0, life: 100, chips: [rock(), cure()], danger: () => 1000 })
	const summoner = { id: 9, name: "Kassbi", life: 500, maxLife: 800, strength: 100, agility: 0, tp: 10, maxTP: 10, weapons: [gun()], chips: [], effects: [] }
	Object.assign(w.me, { summoned: true, summoner })
	w.profile = new LeekProfile(BULB_WEIGHTS)
	const run = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, mover: stayStill })
	const objective = objectiveOf(w.profile.weights)
	const value = bulbLifeValue(bulbWorthOf(bulbModelOfEntity(w.me)), lifeWeights(objective), {
		missing: 300, force: 100, damage: 2 * 20 * 2, hasBulb: false, enemyLife: 1000
	})
	assert.ok(value > 0, `what the bulb is still worth: ${value}`)
	// Sans bouclier : x = 1 000 / (100 PV + mon soin du tour) ; sans soin, 10 fois mes PV : 0,33.
	const chanceOf = (step) => { const odds = Math.pow(step.outcome.exposed / step.limit / BULB_DEATH.half, BULB_DEATH.slope); return odds / (1 + odds) }
	assert.ok(Math.abs(chanceOf({ outcome: { exposed: 1000 }, limit: 100 }) - 0.33) < 0.01)
	assert.ok(run.result.depth === 2 && run.result.beam.length > 0, "two simulated turns")
	for (const node of run.result.beam) {
		const [one, two] = node.steps
		const chance = chanceOf(one)
		const cost = chance * value
		assert.ok(one.lethal && two.lethal, "every turn is lethal")
		assert.ok(Math.abs(one.death - chance) < 1e-9, `its chance is journaled: ${one.death}`)
		assert.ok(Math.abs(one.score - (objective.score(one.outcome) - cost)) < 1e-9, `turn 1 pays its death: ${one.score}`)
		assert.ok(Math.abs(two.death - chanceOf(two)) < 1e-9 && two.death > 0, `turn 2 has its own chance: ${two.death}`)
		assert.ok(Math.abs(two.score - (objective.score(two.outcome) - two.death * value)) < 1e-9, `turn 2 pays its death too: ${two.score}`)
		const expected = TURN_WEIGHTS[0] * one.score + TURN_WEIGHTS[1] * (1 - chance) * two.score
		assert.ok(Math.abs(node.score - expected) < 1e-9, `turn 2 at the chance of being alive: ${node.score} vs ${expected}`)
	}
})

// Fiche 178. Je suis un poireau : chaque tour mortel paie son coût de mort (chance × (1 000 + excès)), et chaque tour simulé compte à ma
// chance d'y arriver vivant, produit des (1 − P) des tours mortels d'avant (`SimState.alive`). Tout est mortel (danger 400 sur 300 PV, 0 PM) :
// tour 1 à P1 (x = 1,33 : 0,45). Fiche 181 : les tours 2 et 3 se jugent dans les deux mondes de la phase adverse d'avant (l'ennemi touche à
// p = 0,5 / 0,713 et prend 0,713 × 400, ou ne touche pas) : leur chance et leur coût sont la moyenne pesée des deux mondes (avant, sur la vie
// moyenne 300 − 0,5 × 400 = 100 : x = 4, 0,74 ; test réécrit, même intention). Avant la fiche 178 : chaque tour comptait en entier ; la règle
// « une fois » (fiche 132) ne pèserait le tour 3 qu'à 1 − P1, sans son coût de mort. Deux ennemis à la même distance : le 3e tour s'ouvre.
test("a leek's simulated turns weigh its chance of still being alive, the product of 1 − P over the lethal turns before; each pays its death (fiche 178)", () => {
	const w = world({ mp: 0, life: 300, chips: [rock()], enemies: [[10, 5, 1000], [2, 5, 1000]], danger: () => 400 })
	const run = planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true, mover: stayStill })
	const objective = objectiveOf(w.profile.weights)
	const hits = DAMAGE_TAKEN_FRACTION / LOSS_HIT_SHARE
	// Un monde à `life` PV : chance de mort et coût (1 000 + excès) de l'exposition.
	const fate = (exposed, life) => { const chance = leekDeath(exposed / life); return { chance, cost: chance * (1000 + exposed - life) } }
	assert.ok(run.result.depth === 3 && run.result.beam.length > 0, "three simulated turns")
	for (const node of run.result.beam) {
		const steps = node.steps
		assert.ok(steps.every((step) => step.lethal), "every turn is lethal")
		// Vie moyenne au début de chaque tour (fiche 176) : celle du tour d'avant moins 0,5 × l'exposition.
		const lives = [300]
		for (const step of steps) lives.push(Math.max(1, lives.at(-1) - DAMAGE_TAKEN_FRACTION * step.outcome.exposed))
		steps.forEach((step, k) => {
			const exposed = step.outcome.exposed
			const before = k === 0 ? null : lives[k - 1] - LOSS_HIT_SHARE * steps[k - 1].outcome.exposed
			const hit = k === 0 ? fate(exposed, 300) : fate(exposed, Math.max(1, before))
			const miss = k === 0 ? hit : fate(exposed, lives[k - 1])
			const weight = k === 0 ? 1 : hits
			assert.ok(Math.abs(step.death - (weight * hit.chance + (1 - weight) * miss.chance)) < 1e-9, `${step.key}: ${step.death}`)
			assert.ok(Math.abs(step.deathCost - (weight * hit.cost + (1 - weight) * miss.cost)) < 1e-9, `${step.key}: ${step.deathCost}`)
			assert.ok(Math.abs(step.score - (objective.score(step.outcome) - step.deathCost)) < 1e-9, `each lethal turn pays its death: ${step.key}`)
		})
		const [one, two, three] = steps
		assert.ok(one.death > 0.2 && one.death < 0.25 && two.death > 0.7, `${one.death}, ${two.death}`)
		const expected = TURN_WEIGHTS[0] * one.score + TURN_WEIGHTS[1] * (1 - one.death) * two.score +
			TURN_WEIGHTS[2] * (1 - one.death) * (1 - two.death) * three.score
		assert.ok(Math.abs(node.score - expected) < 1e-9, `turn k at the chance of being alive at its start: ${node.score} vs ${expected}`)
	}
})

// Fiche 181. Le tour simulé suivant se juge sur deux mondes au lieu de la vie moyenne : la phase adverse me touche à p (perte attendue / perte
// s'il touche : 0,5 / 0,713) et me prend 0,713 × l'exposition, ou ne me touche pas. Danger 190 sur 300 PV, 0 PM : tour 1 sûr (190 < 300) ;
// tour 2, vie moyenne 300 − 0,5 × 190 = 205, sûre (avant : non mortel, aucun coût) ; touché, 300 − 0,713 × 190 = 164,5 < 190 : mortel dans ce
// monde, à la chance mesurée × p, coût (1 000 + excès) × p ; manqué, 300 PV, sûr. Mes PV portés par l'état restent la moyenne (fiche 176).
test("the next simulated turn is judged on two worlds: hit at p for 0.713 x exposure, or missed; its death cost is weighed by p (fiche 181)", () => {
	const w = world({ mp: 0, life: 300, chips: [rock()], enemies: [[10, 5, 1000], [2, 5, 1000]], danger: () => 190 })
	const run = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, mover: stayStill })
	const objective = objectiveOf(w.profile.weights)
	const p = DAMAGE_TAKEN_FRACTION / LOSS_HIT_SHARE
	const hit = 300 - LOSS_HIT_SHARE * 190
	const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, `${message ?? ""} ${actual} != ${expected}`)
	assert.ok(run.result.depth === 2 && run.result.beam.length > 0, "two simulated turns")
	for (const node of run.result.beam) {
		const [one, two] = node.steps
		assert.equal(one.outcome.exposed, 190)
		assert.ok(!one.lethal && one.death === undefined && one.deathCost === 0, "turn 1 is safe")
		assert.equal(two.outcome.exposed, 190)
		assert.ok(two.lethal, "turn 2 is lethal in the world where the enemy hits")
		near(two.limit, hit, "lethal limit: my HP in the world where it hits")
		near(two.death, p * leekDeath(190 / hit), "death chance: p x that of the hit world")
		near(two.deathCost, p * leekDeath(190 / hit) * (1000 + 190 - hit), "death cost: p x (1 000 + excess)")
		near(two.score, objective.score(two.outcome) - two.deathCost, "turn 2 pays its death")
		near(node.score, TURN_WEIGHTS[0] * one.score + TURN_WEIGHTS[1] * two.score, "turn 2 counts in full: turn 1 is safe")
		near(node.state.life, 300 - 2 * DAMAGE_TAKEN_FRACTION * 190, "the state carries the mean HP")
		near(node.state.worlds.chance, p)
		near(node.state.worlds.hit, 205 - LOSS_HIT_SHARE * 190)
		near(node.state.worlds.miss, 205)
	}
})

// Tous les tours mortels : le poids de survie départage. Kamikaze : le tir ; survie 1 : le bouclier qui expose le moins.
test("every turn lethal: survival 0 strikes, survival 1 takes the shield that exposes least", () => {
	const wall = chip(14, "wall", 10, 3, [feature(6, 600, 600)])
	const first = (weights) => {
		const w = world({ mp: 0, chips: [wall], danger: () => 1000 })
		w.profile = new LeekProfile(weights)
		return planBeam(w.me, w.context, w.profile, { depth: 1 }).result.best.steps[0]
	}
	const kamikaze = first({ defense: 0, survival: 0 })
	assert.ok(kamikaze.lethal && kamikaze.outcome.damage > 0 && kamikaze.supports.length === 0, "kamikaze strikes")
	const careful = first({ survival: 1 })
	assert.ok(careful.lethal && careful.supports.length === 1 && careful.outcome.damage === 0, "survival 1 shields")
})

test("search cut: the book is refused by the enemy bound or truncated data with one red line each; within the bounds, none", async () => {
	const { getLogConfig, LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
	const lines = [], oldDebug = globalThis.Debug, oldColor = globalThis.Color, previous = getLogConfig()
	globalThis.Debug = { log: (text) => lines.push(String(text)), pause() {} }
	globalThis.Color = { rgb: () => 0xff0000 }
	const errors = new LogConfig(); errors.setAll(false).setEnabled(LOG_CONTEXT.ERROR, true)
	// Deux lignes rouges par coupure (demande de l'éleveur, 3 décembre) : la ligne en clair `COUPURE`, puis la ligne technique, vérifiée ici.
	const cuts = (w) => { lines.length = 0; const run = planBeam(w.me, w.context, w.profile)
		return { run, lines: lines.filter((text) => !text.startsWith("COUPURE ")), clear: lines.filter((text) => text.startsWith("COUPURE ")) } }
	try {
		initLeekLogging(errors)
		const four = cuts(world({ enemies: [[10, 5, 100], [11, 5, 100], [12, 5, 100], [13, 5, 100]] }))
		assert.ok(four.run !== null)
		assert.deepEqual(four.lines, [], "4 enemies: at the bound")
		const five = cuts(world({ enemies: [[10, 5, 100], [11, 5, 100], [12, 5, 100], [13, 5, 100], [14, 5, 100]] }))
		// Cinq poireaux (tournoi d'IA, équipe à 6) : le livre garde les 4 premiers au rang (distance) au lieu de rendre la main, sans ligne rouge.
		assert.ok(five.run !== null)
		assert.deepEqual(five.lines, [], "5 leeks: the book keeps 4 targets, no cut")
		assert.ok(five.run.trace.candidates.every((step) => !step.outcome.won), "a leek outside the state: no winning step")
		// Fiche 159 : carte coupée avec des cases lues, le livre joue sans ligne rouge ; données de la carte coupées, ou carte coupée avant sa
		// première case : refus, une ligne rouge (avant la fiche, toute carte coupée était refusée).
		const truncated = world()
		truncated.context.threat.truncated = true
		const played = cuts(truncated)
		assert.ok(played.run !== null)
		assert.deepEqual(played.lines, [], "cut map with read cells: no red line")
		const inputs = world()
		inputs.context.threat.inputsTruncated = true
		const result = cuts(inputs)
		assert.equal(result.run, null)
		assert.equal(result.lines.length, 1, result.lines.join("\n"))
		assert.match(result.lines[0], /^SEARCH CUT \[livre\] cause=truncated data \(données de la carte de danger\) ops=\?\/\? repli=plan conjoint puis plan B$/)
		const empty = world()
		empty.context.threat.truncated = true
		empty.context.threat.byKey.clear()
		const none = cuts(empty)
		assert.equal(none.run, null)
		assert.equal(none.lines.length, 1, none.lines.join("\n"))
		assert.match(none.lines[0], /^SEARCH CUT \[livre\] cause=truncated data \(carte de danger\) ops=\?\/\? repli=plan conjoint puis plan B$/)
	} finally {
		globalThis.Debug = oldDebug
		globalThis.Color = oldColor
		initLeekLogging(previous)
	}
})

test("planBeam refuses stale or unusable data with one [Book] line that names the cause, and still returns null", async () => {
	const { getLogConfig, LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
	const lines = [], oldLog = console.log, previous = getLogConfig()
	console.log = (...args) => { lines.push(args.join(" ")) }
	const planning = new LogConfig(); planning.setAll(false).setEnabled(LOG_CONTEXT.PLANNING, true)
	const refuse = (w) => { lines.length = 0; const run = planBeam(w.me, w.context, w.profile); return { run, book: lines.filter((line) => line.startsWith("[Book] no beam")) } }
	try {
		initLeekLogging(planning)
		assert.deepEqual(refuse(world()).book, [], "usable data: no refusal line")
		const moved = world(); moved.me.mp = 2 // la zone atteignable a été calculée avec 3 PM
		const stale = refuse(moved)
		assert.equal(stale.run, null)
		assert.equal(stale.book.length, 1, stale.book.join("\n"))
		assert.match(stale.book[0], /^\[Book\] no beam: reachable zone out of date/)
		const turnAfter = world(); turnAfter.context.threat.turn = 9
		assert.match(refuse(turnAfter).book[0], /^\[Book\] no beam: threat map of another turn/)
		const otherLeek = world(); otherLeek.context.threat.entityId = 77
		assert.match(refuse(otherLeek).book[0], /^\[Book\] no beam: threat map of another entity/)
		const missing = world(); missing.context.threat = null
		assert.match(refuse(missing).book[0], /^\[Book\] no beam: threat map missing/)
		const negative = refuse(world({ danger: () => -5 }))
		assert.equal(negative.run, null)
		assert.match(negative.book[0], /^\[Book\] no beam: danger of a cell unknown, not finite or negative \(-5\)/)
	} finally {
		console.log = oldLog
		initLeekLogging(previous)
	}
})

// Fuite sans tir (combat 55028419, tour 8) : sans repli après tir, tirer depuis x >= 4 expose à `danger`, fuir en x = 3 (hors portée) ne coûte que le recul.
test("flee without a shot loses against a non-lethal shot, wins when every shot is lethal", () => {
	const pick = (danger) => {
		const w = world({ chips: [], enemies: [[10, 5, 1000]], danger: (cell) => cell.x <= 3 ? 0 : danger })
		w.profile.allowHiding = false
		return planBeam(w.me, w.context, w.profile, { depth: 1 }).result.best.steps[0]
	}
	const shot = pick(100) // tir 40 dégâts, danger exposé 50 : score -10 contre fuite -3,75 sans la pénalité
	assert.ok(shot.outcome.damage > 0 && !shot.lethal, "le tir non létal l'emporte sur la fuite")
	const flee = pick(400) // tout tir est létal (400 >= 300 PV) : la fuite reste choisie
	assert.equal(flee.outcome.damage, 0)
	assert.ok(flee.outcome.progress < 0 && flee.fleePenalty === 0, "fuite justifiée : aucune pénalité")
})

// L'exemption vaut pour une ACTION lancée ce tour (soin, bouclier, soutien d'allié, invocation) que le score de l'étape crédite (fiche 175),
// pas pour un reste de bouclier déjà actif (`outcome.shield` crédite tous les boucliers actifs ; le bouclier lancé se lit sur `castShield`).
// Fiche 307 : le recul est `TurnStep.retreat` (plus loin à vol d'oiseau de l'ennemi visé), plus le signe du progrès, qui se mesure en
// marche vers la zone de tir : quitter une case de tir pour une case plus proche de l'ennemi (progrès -3, sans recul) n'est pas une fuite.
test("flee penalty: only a retreat without damage or protective action at turn 1", () => {
	const step = (o, extra = {}) => ({ outcome: { damage: 0, heal: 0, shield: 0, progress: 0, ...o }, retreat: false, lethal: false, score: 10,
		fleePenalty: 0, supports: [], allyAid: null, summon: null, ...extra })
	const back = (extra = {}) => ({ retreat: true, ...extra })
	const shooter = step({ damage: 40 }, { score: 5 })
	const sink = [step({ progress: -3 }, back()), step({ progress: 2 }), step({ progress: 0 }),
		step({ progress: -3, heal: 20 }, back({ supports: [{}] })), step({ progress: -3, shield: 8 }, back({ supports: [{}], castShield: 8 })),
		step({ progress: -3, allyHeal: 12 }, back({ allyAid: {} })), step({ progress: -3 }, back({ summon: { value: { total: 21.1 } } })),
		step({ progress: -3, shield: 8 }, back()),
		step({ progress: -3, damage: 5 }, back()), shooter, step({ progress: -3 }, back({ lethal: true })), step({ progress: -3 })]
	penalizeFleeNoShot(sink)
	assert.deepEqual(sink.map((s) => s.fleePenalty), [40, 0, 0, 0, 0, 0, 0, 40, 0, 0, 40, 0],
		"un reste de bouclier sans action lancée n'exempte plus ; un soin, un bouclier, un soutien d'allié ou une invocation lancés exemptent ; " +
		"s'éloigner de la zone de tir sans reculer n'est pas une fuite")
	assert.equal(sink[0].score, 10 - 40 * FLEE_NO_SHOT_WEIGHT)
	const lethalOnly = [step({ progress: -3 }, back()), step({ damage: 40 }, { lethal: true })]
	penalizeFleeNoShot(lethalOnly)
	assert.deepEqual(lethalOnly.map((s) => s.fleePenalty), [0, 0], "aucun tir non létal : pas de pénalité")
})

// Fiche 162 (combat 55375825, tour 3) : la fuite ne paie le tempo perdu que si le meilleur tir non létal vaut, au score d'étape, au moins la
// meilleure étape sans tir qui ne recule pas (rester ou avancer, avec ou sans action) : sinon ni la fuite ni cette étape ne tirent, le score
// seul les départage. Plancher seul (aucun tir non létal construit, score inconnu) ou aucune étape sans tir qui ne recule pas : pénalité due.
test("flee penalty (fiche 162): due only when the best non-lethal shot is worth at least the best step that stays without shooting", () => {
	const step = (score, damage, extra = {}) => ({ outcome: { damage, heal: 0, shield: 0, progress: 0 }, retreat: false, lethal: false, score,
		fleePenalty: 0, supports: [], allyAid: null, summon: null, ...extra })
	const penalties = (sink, floor) => { penalizeFleeNoShot(sink, floor); return sink.map((s) => s.fleePenalty) }
	// 55375825 T3 : tir 81,1 dégâts à −114,0, approche sans tir à −70,1, recul à l'abri à −8,0.
	const fight = [step(-114, 81.1), step(-70.1, 0), step(-8, 0, { retreat: true })]
	assert.deepEqual(penalties(fight), [0, 0, 0], "le tir vaut moins que l'approche sans tir : le recul n'est pas pénalisé")
	assert.equal(fight[2].score, -8)
	assert.deepEqual(penalties([step(-70.1, 81.1), step(-70.1, 0), step(-8, 0, { retreat: true })]), [0, 0, 81.1], "tir au moins égal : pénalité due")
	// Le meilleur tir au score, pas le plus riche en dégâts ; le montant reste les dégâts du plus riche.
	assert.deepEqual(penalties([step(-114, 81.1), step(-60, 20), step(-70.1, 0), step(-8, 0, { retreat: true })]), [0, 0, 0, 81.1])
	// Une étape qui ne recule pas avec une action (soin) compte ; un recul avec action, exempté, ne compte pas.
	assert.deepEqual(penalties([step(-114, 81.1), step(-50, 0, { supports: [{}] }), step(-8, 0, { retreat: true })]), [0, 0, 0])
	const healing = { retreat: true, supports: [{}], outcome: { damage: 0, heal: 5, shield: 0, progress: 0 } }
	assert.deepEqual(penalties([step(-114, 81.1), step(50, 0, healing), step(-8, 0, { retreat: true })]), [0, 0, 81.1],
		"aucune étape sans tir qui ne recule pas : pénalité due")
	// Un tir létal n'est pas le tir de référence.
	assert.deepEqual(penalties([step(-114, 81.1), step(-20, 90, { lethal: true }), step(-70.1, 0), step(-8, 0, { retreat: true })]), [0, 0, 0, 0])
	// Plancher seul (fiche 139 : candidat non létal non construit) : la règle d'avant, pénalité due.
	assert.deepEqual(penalties([step(-70.1, 0), step(-8, 0, { retreat: true })], 50), [0, 50])
})

// Fiche 175 (combat 55449964, tour 5 : recul + vaccine à PV pleins, soin crédité 0, joué à −12,0 contre −543,6 pour le recul seul) : un
// soutien n'exempte la fuite que si l'étape le crédite. Soin crédité (`outcome.heal`), danger évité par un bouclier LANCÉ (`castShield`, pas
// `outcome.shield`), soutien d'allié crédité (`allyHeal`, `allyBoost`, `allyGuard`), invocation de valeur (`summon.value.total`). Aucun seuil.
test("flee penalty (fiche 175): a support exempts the retreat only when the step's score credits it", () => {
	const step = (o, extra = {}) => ({ outcome: { damage: 0, heal: 0, shield: 0, progress: 0, ...o }, retreat: true, lethal: false, score: 10,
		fleePenalty: 0, supports: [], allyAid: null, summon: null, ...extra })
	const sink = [step({ damage: 40 }, { retreat: false, score: 50 }), step({}),
		step({}, { supports: [{}] }), step({ heal: 12 }, { supports: [{}] }),
		step({ shield: 8 }, { supports: [{}] }), step({ shield: 8 }, { supports: [{}], castShield: 3 }),
		step({}, { allyAid: {} }), step({ allyHeal: 5 }, { allyAid: {} }), step({ allyBoost: 5 }, { allyAid: {} }), step({ allyGuard: 5 }, { allyAid: {} }),
		step({}, { summon: { value: { total: 0 } } }), step({}, { summon: { value: { total: 21.1 } } })]
	penalizeFleeNoShot(sink)
	assert.deepEqual(sink.map((s) => s.fleePenalty), [0, 40, 40, 0, 40, 0, 40, 0, 0, 0, 40, 0],
		"soutien crédité 0 (soin, bouclier sur un reste actif, aide d'allié, invocation sans valeur) : pénalité entière ; crédité > 0 : exempté")
	assert.equal(sink[2].score, sink[1].score, "recul + soutien crédité 0 : même score que le recul pur")
})

// Fiche 175 : le danger qu'évite le bouclier LANCÉ (`castShield`) est `outcome.shield` moins le crédit des seuls boucliers actifs sur la même
// case (`stepReaderOf`) : celui de la même étape sans lui.
// Reste de bouclier actif 5 ; case de recul à danger 4 : le reste couvre tout, le casque lancé n'évite rien de plus et le recul paie ; à danger
// 10 : le casque évite 5 de plus, le recul est exempté.
test("flee penalty (fiche 175): a shield cast exempts only for the danger it avoids beyond the shields already on me", () => {
	const helmet = () => chip(21, "helmet", 3, 3, [feature(6, 15, 15, 2)])
	const retreats = (low) => {
		const w = world({ me: [4, 5], chips: [helmet()], enemies: [[10, 5, 1000]], danger: (cell) => cell.x <= 3 ? low : 150,
			effects: [{ type: Effect.ABSOLUTE_SHIELD, value: 5, turns: 2 }] })
		w.profile.allowHiding = false
		const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
		const flee = run.trace.candidates.filter((step) => step.outcome.damage === 0 && step.retreat && step.allyAid === null && step.summon === null)
		const cast = flee.find((step) => step.supports.some((support) => support.chip.name === "helmet"))
		const plain = flee.find((step) => step.supports.length === 0 && step.finalCell === cast?.finalCell)
		assert.ok(plain !== undefined && cast !== undefined, `retreats with and without the helmet on the same cell (${flee.length})`)
		return { plain, cast }
	}
	const covered = retreats(4)
	assert.equal(covered.cast.outcome.shield, 4, "the shield left on me already covers the danger")
	assert.equal(covered.cast.castShield ?? 0, 0)
	assert.ok(covered.plain.fleePenalty > 0)
	assert.equal(covered.cast.fleePenalty, covered.plain.fleePenalty, "the helmet avoids nothing more: same penalty as the plain retreat")
	const useful = retreats(10)
	assert.equal(useful.cast.castShield, useful.cast.outcome.shield - useful.plain.outcome.shield)
	assert.equal(useful.cast.castShield, 5)
	assert.equal(useful.cast.fleePenalty, 0, "the helmet avoids 5 more danger: exempted")
})

// Reste de bouclier actif : il ne lève pas la pénalité de fuite, le tir reste retenu comme sans bouclier (aux profondeurs 1 et 3).
test("flee penalty: an active shield left on me does not lift it, the shot is still chosen", () => {
	for (const depth of [1, 3]) {
		const pick = (effects) => {
			const w = world({ me: [4, 5], chips: [], enemies: [[10, 5, 1000]], danger: (cell) => cell.x <= 3 ? 10 : 150, effects })
			w.profile.allowHiding = false
			return planBeam(w.me, w.context, w.profile, { deepen: depth > 1, depth }).result.best.steps[0]
		}
		const bare = pick([])
		assert.ok(bare.outcome.damage > 0 && bare.finalCell.x === 4, `depth ${depth}: without shield the shot from (4,5) wins`)
		const shielded = pick([{ type: Effect.ABSOLUTE_SHIELD, value: 5, turns: 2 }])
		assert.ok(shielded.outcome.damage > 0 && shielded.finalCell.x === 4, `depth ${depth}: the shield left on me does not make the flight win`)
		assert.equal(shielded.fleePenalty, 0)
	}
})

// Une étape qui recule en soignant un allié lance une action : pas de pénalité (`allyHeal` n'était pas lu). Recul : celui que lit la pénalité
// (`TurnStep.retreat`, à vol d'oiseau de l'ennemi) ; depuis la fiche 126, une case près de l'allié blessé est dans la zone de soutien (progrès
// 0, non plus négatif) : le test ne lit plus le progrès.
test("flee penalty: a retreat that heals an ally is not penalized, a plain retreat is", () => {
	const w = world({ me: [4, 5], chips: [cure()], enemies: [[10, 5, 1000]], danger: (cell) => cell.x <= 3 ? 10 : 150 })
	w.profile.allowHiding = false
	const ally = { id: 7, name: "ally", life: 100, maxLife: 300, effects: [], launchedEffects: [], cell: w.cells.get("2,7") }
	ally.cell.entity = ally
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, allies: [ally] })
	const retreats = run.trace.candidates.filter((step) => step.outcome.damage === 0 && step.retreat)
	const healing = retreats.filter((step) => step.allyAid !== null)
	assert.ok(healing.length > 0, "a retreat heals the ally")
	assert.ok(healing.every((step) => step.fleePenalty === 0), healing.map((step) => step.fleePenalty).join(","))
	assert.ok(retreats.some((step) => step.allyAid === null && step.supports.length === 0 && step.summon === null && step.fleePenalty > 0),
		"a plain retreat is penalized")
})

// Fiche 214 : plus de recul simulé. Sur l'archive, un ennemi `defensive` qui vient de fuir s'approche au tour suivant 40 fois sur 100 ;
// simuler son recul de tous ses PM se trompait de 4,7 cases en moyenne sur sa distance, contre 2,1 pour son avance nette (304 tours).
test("an enemy that fled (negative net advance) holds its cell at the simulated turns; partial advance rounded, capped by its MP (fiche 214)", async () => {
	const { moverByAdvance, advanceSteps } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
	const w = world({ enemies: [[10, 5, 1000]] })
	const enemy = { cell: w.foes[0].cell, mp: 3, id: 2 }
	assert.equal(moverByAdvance(() => -3)(enemy, w.me.cell).x, 10, "il a fui : il reste, ne recule pas")
	assert.equal(moverByAdvance(() => 1.5)(enemy, w.me.cell).x, 8, "avance nette 1,5 : 2 pas")
	assert.equal(moverByAdvance(() => 1.4)(enemy, w.me.cell).x, 9, "avance nette 1,4 : 1 pas")
	assert.equal(moverByAdvance(() => 6)(enemy, w.me.cell).x, 7, "jamais plus que ses PM")
	assert.equal(moverByAdvance(() => null)(enemy, w.me.cell).x, 7, "sans tour observé : tous ses PM")
	assert.deepEqual([advanceSteps(null, 4), advanceSteps(-2, 4), advanceSteps(2.5, 4), advanceSteps(9, 4)], [4, 0, 3, 4])
	const second = (advance) => {
		const w2 = world({ enemies: [[10, 5, 1000]] })
		const run = planBeam(w2.me, w2.context, w2.profile, { deepen: true, depth: 2, advanceOf: () => advance })
		return run.result.best.steps[1].plan.state.enemies[0].cell.x
	}
	assert.equal(second(-3), 10, "tour simulé 2 : sur sa case")
	assert.ok(second(3) < 10, "il s'approchait : il avance")
})

test("a defensive enemy that did not flee (healer holding its cell) is simulated in place, not retreating (fight 55082502, turn 14)", async () => {
	const { moverByAdvance } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
	const { assessStance } = await import("../dist/Classes/Context/EnemyBehavior.js")
	const w = world({ enemies: [[10, 5, 1000]] })
	const enemy = { cell: w.foes[0].cell, mp: 3, id: 2 }
	assert.equal(moverByAdvance(() => 0)(enemy, w.me.cell).x, 10, "soigneur immobile : reste en place")
	assert.equal(moverByAdvance(() => null)(enemy, w.me.cell).x, 7, "sans observation : avance, ne recule pas")
	const record = (delta, healed = false) => ({ turn: 1, distanceDelta: delta, fled: delta >= 1, approached: delta <= -1, damage: 0, attacked: false,
		healedLife: healed ? 30 : 0, healed, shielded: false })
	const healer = assessStance([record(0, true), record(0, true), record(0, true)])
	assert.deepEqual([healer.stance, healer.advance], ["defensive", 0])
	assert.equal(assessStance([]).advance, null)
	assert.equal(assessStance([record(0), record(2)]).advance, -1, "il s'est éloigné : avance négative, simulé sur sa case")
	// Cible immobile à 6 cases (arme portée 6, spark portée 10), cases plus proches létales. En recul imaginé, la cible sort de la portée
	// de l'arme au tour simulé : spark x3 (36). En place : arme + 2 sparks (44), comme au tour réel.
	const spark = chip(14, "spark", 3, 0, [feature(1, 12, 12)], { maxRange: 10 })
	const w2 = world({ me: [6, 5], chips: [spark], enemies: [[12, 5, 1000]], danger: (c) => (c.x >= 7 ? 400 : 0) })
	const run = planBeam(w2.me, w2.context, w2.profile, { deepen: true, depth: 2, advanceOf: () => 0, healOf: () => steadyHeal(30) })
	const [first, second] = run.result.best.steps
	assert.equal(first.outcome.damage, 44)
	assert.equal(second.plan.state.enemies[0].cell.x, 12, "la cible reste à 6 cases au tour simulé")
	assert.ok(second.outcome.damage > 3 * 12, `tour simulé : ${second.outcome.damage} > spark x3`)
})

test("laser: a best plan whose line hits a chest is dropped and the NEXT beam plan is played, not a fallback", () => {
	globalThis.Chest = class {}
	try {
		const w = world({ me: [6, 5], mp: 1, chips: [rock()], enemies: [[10, 5, 1000]], danger: (c) => (c.y === 5 ? 0 : 30) }) // la rangée du coffre est la moins dangereuse : ses plans passent en premier
		const chest = Object.assign(new globalThis.Chest(), { id: 50, name: "chest", life: 100, maxLife: 100, mp: 0, tp: 0, effects: [], cell: w.cells.get("8,5") })
		chest.cell.entity = chest
		w.foes.push(chest)
		w.me.weapon.area = 2 // laser : la ligne (6,5) -> (10,5) traverse le coffre (8,5)
		resetBookCache()
		const best = planBeam(w.me, w.context, w.profile, { depth: 1 }).result.best.steps[0]
		const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
		assert.ok(best.combo.weaponShots > 0 && best.shotCell.y === 5, "the best beam plan shoots the laser along the chest row")
		const plan = planWithBook(w.me, w.context, w.profile, { depth: 1 })
		assert.ok(plan !== null, "no fallback: the next beam plan is played")
		assert.notEqual(plan.shotCell.y, 5, "the plans aligned with the chest are dropped; the next one (off the row) is played")
	} finally {
		delete globalThis.Chest
	}
})

test("wait then shoot: a best sequence that does nothing this turn is returned as an empty plan, not left to planAct (fight 55085117, turn 4)", () => {
	// Ennemi qui approche à 12 cases, cases proches dangereuses, aucun boost : le meilleur enchaînement attend sur place et tire au tour 2.
	const w = world({ me: [4, 5], mp: 3, enemies: [[16, 5, 1000]], danger: (c) => (c.x >= 5 ? 60 : 0) })
	const options = { deepen: true, depth: 2, advanceOf: () => 3 }
	const [first, second] = planBeam(w.me, w.context, w.profile, options).result.best.steps
	assert.equal(first.combo.items.length, 0, "tour 1 : aucun tir ni puce")
	assert.equal(first.finalCell, w.me.cell, "tour 1 : sur place")
	assert.ok(second.outcome.damage > 0, "tour 2 : le tir promis")
	const plan = planWithBook(w.me, w.context, w.profile, options)
	assert.ok(plan !== null, "le plan vide est rendu, le repli gelé ne joue pas")
	assert.equal(plan.tpUsed, 0)
	assert.equal(plan.weaponShots, 0)
	assert.deepEqual(plan.chips, [])
	assert.equal(plan.boost, undefined)
	assert.equal(plan.destination, w.me.cell)
	assert.equal(plan.target, w.foes[0], "cible d'un plan sans tir : l'ennemi le plus proche")
	assert.ok(plan.later.weapon !== null, "les tours simulés tirent")
})

test("level 2 always opened: a lone best plan (no boost, no duel, nothing better) is still simulated two turns (fight 55029810, turn 2)", () => {
	const w = world({ chips: [rock()] })
	const open = planBeam(w.me, w.context, w.profile, { depth: 2 })
	assert.equal(open.result.depth, 2)
	assert.equal(open.result.skipped, null)
	const w2 = world({ chips: [rock()] })
	const off = planBeam(w2.me, w2.context, w2.profile, { depth: 2, deepen: false })
	assert.equal(off.result.depth, 1)
	assert.match(off.result.skipped, /level 2/)
})

test("an enemy that did not close in last turn is simulated holding: the beam stops waiting for it (fight 55039476, turns 9-64)", async () => {
	const { moverByAdvance } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
	const { assessStance } = await import("../dist/Classes/Context/EnemyBehavior.js")
	// Ennemi à 12 cases, cases proches dangereuses : s'il avance, boost sur place puis tir promis au tour 2 ; s'il tient sa distance, rien
	// n'est promis : pas de boost dépensé pour un tir qui ne vient pas. Le plan vide est le verdict du score, il est rendu tel quel.
	const plan = (advance) => {
		const w = world({ me: [4, 5], mp: 3, chips: [protein(2)], enemies: [[16, 5, 1000]], danger: (c) => (c.x >= 5 ? 60 : 0) })
		return planWithBook(w.me, w.context, w.profile, { deepen: true, depth: 2, advanceOf: () => advance })
	}
	assert.ok(plan(3)?.boost !== undefined, "il avance : boost maintenant, tir au tour suivant")
	const holding = plan(0)
	assert.ok(holding !== null, "il tient sa distance : le plan du livre est rendu, pas de repli")
	assert.equal(holding.boost, undefined, "il tient sa distance : pas de boost reporté")
	assert.equal(holding.tpUsed, 0)
	const w = world({ enemies: [[10, 5, 1000]] })
	const enemy = { cell: w.foes[0].cell, mp: 3, id: 2 }
	assert.equal(moverByAdvance(() => 0)(enemy, w.me.cell).x, 10)
	const record = (approached) => ({ turn: 1, distanceDelta: approached ? -3 : 0, fled: false, approached, damage: 0, attacked: false, healedLife: 0, healed: false, shielded: false })
	assert.equal(assessStance([]).advance, null)
	assert.equal(assessStance([record(false), record(false), record(false)]).advance, 0, "il tient sa distance depuis deux tours : 0")
	assert.equal(assessStance([record(true), record(false)]).advance, 1.5, "moyenne des deux derniers tours, pas le dernier seul")
	assert.equal(assessStance([record(true), record(false), record(true)]).advance, 1.5)
})

// Fiche 214 : l'ennemi simulé avance selon ses approches observées. Historique écrit dans la mémoire du module (`enemyMemory`) et lu par
// les options du livre de la production (`enemyModelOptions`), comme au tour joué. `xs` : cases x de l'ennemi à la fin de mes tours
// successifs (ma case : la mienne, fixe) ; un tour adverse par paire.
async function observedOptions(w, id, xs) {
	const { enemyMemory, enemyModelOptions } = await import("../dist/Brain/TurnObservation.js")
	const enemy = (x) => ({ ...w.foes[0], id, cell: { x, y: w.foes[0].cell.y }, effects: [], launchedEffects: [] })
	enemyMemory.identify(enemy(xs[0]), 1)
	for (let i = 1; i < xs.length; i++) {
		enemyMemory.endMyTurn(w.me, i, [enemy(xs[i - 1])])
		enemyMemory.update(enemy(xs[i]), w.me, i + 1, 1)
	}
	return enemyModelOptions()
}
// Ennemi à 16 cases (3 PM), cases à x >= 5 dangereuses, étincelle de portée 10 : s'il marchait vers moi de ses 3 PM à chaque tour, il
// serait à 10 cases au tour 3 et l'étincelle le toucherait de ma case (attente sur place, tir promis au tour 3).
const sparkTen = () => chip(14, "spark", 3, 0, [feature(1, 12, 12)], { maxRange: 10 })
const alternatingWorld = (id) => world({ me: [4, 5], mp: 3, chips: [sparkTen()], enemies: [[20, 5, 1000, { id }]], danger: (c) => (c.x >= 5 ? 60 : 0) })

test("an enemy that alternates approach and retreat (last turn: approach) is simulated at its net advance: no shot at turn 3 from my cell (fiche 214)", async () => {
	const w = alternatingWorld(40)
	// Approche, recul, approche : avance nette des deux derniers tours (+3 puis -3) nulle.
	const options = await observedOptions(w, 40, [23, 20, 23, 20])
	const best = planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true, ...options }).result.best
	assert.equal(best.steps.length, 3)
	assert.equal(best.steps[1].plan.state.enemies[0].cell.x, 20, "tour simulé 2 : il tient sa distance (avant : 17, 3 PM vers moi)")
	const third = best.steps[2]
	assert.ok(!(third.outcome.damage > 0 && third.shotCell.id === w.me.cell.id), `tour 3 : pas de tir promis depuis ma case (${best.key})`)
})

test("an enemy that closes in at each turn stays anticipated: the shot at contact is planned (fiche 214, guard)", async () => {
	const w = alternatingWorld(41)
	const options = await observedOptions(w, 41, [26, 23, 20])
	const best = planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true, ...options }).result.best
	assert.deepEqual(best.steps.slice(1).map((step) => step.plan.state.enemies[0].cell.x), [17, 14], "3 PM vers moi à chaque tour simulé")
	assert.equal(best.steps[0].finalCell.id, w.me.cell.id, "tour 1 : il vient, j'attends hors du danger")
	assert.ok(best.steps.some((step) => step.plan.k > 0 && step.outcome.damage > 0), "tir prévu au contact")
})

test("levels: each level tried reports its nodes and its ops (measure for NODE_COST_MARGIN); a cut level is flagged", async () => {
	const { BookBudget } = await import("../dist/Classes/Plannification/BookBudget.js")
	const budgetOf = (workLimit) => new class extends BookBudget {
		ops() { return this.work * 250 }
		guard() {}
	}(workLimit)
	let w = world({ chips: [rock(), cure()] })
	const full = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, budget: budgetOf(Infinity) })
	assert.deepEqual(full.result.levels.map((level) => level.nodes), [1, 5])
	assert.ok(full.result.levels.every((level) => !level.cut && level.ops > 0))
	assert.equal(full.result.levels[0].ops + full.result.levels[1].ops, full.ops.beam, "levels add up to the beam ops")
	w = world({ chips: [rock(), cure()] })
	const level1 = planBeam(w.me, w.context, w.profile, { depth: 1, budget: budgetOf(Infinity) }).work
	w = world({ chips: [rock(), cure()] })
	const cut = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, budget: budgetOf(level1 + 5) })
	assert.equal(cut.result.depth, 1, "the cut level is dropped, level 1 stays")
	assert.deepEqual(cut.result.levels.map((level) => level.cut), [false, true])
})

test("levels: each level reports the ops of its candidate loop, grouping + retreat and support, and its real line-of-sight calls", async () => {
	const { BookBudget } = await import("../dist/Classes/Plannification/BookBudget.js")
	const budget = new class extends BookBudget {
		ops() { return this.work * 250 }
		guard() {}
	}()
	const spark = chip(14, "spark", 3, 0, [feature(1, 12, 12)], { needsLos: true, maxRange: 8 })
	const w = world({ life: 200, chips: [rock(), cure(), spark], danger: (c) => (c.x >= 8 ? 40 : 0) })
	let calls = 0
	const sight = globalThis.Field.lineOfSight
	globalThis.Field.lineOfSight = (from, to) => { calls++; return sight(from, to) }
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, budget })
	assert.equal(run.result.levels.length, 2)
	for (const level of run.result.levels) {
		assert.ok(level.candidates > 0 && level.retreat > 0 && level.support >= 0)
		assert.ok(level.candidates + level.retreat + level.support <= level.ops, "the sub-phases are parts of the level")
	}
	assert.ok(run.result.levels.some((level) => level.support > 0), "wounded: a heal is tried")
	assert.ok(calls > 0)
	assert.equal(run.result.levels.reduce((sum, level) => sum + level.lineOfSight, 0), calls, "real calls only: cached sight is not counted")
})

// Fiche 02 : la mise en place d'un nœud (`expandTurn` avant la boucle des candidats) et le passage au niveau suivant (`runBeam` après
// `expandTurn`) n'avaient pas de compteur. Leur somme est le reste du niveau (`rest`), sans lecture du compteur par nœud.
test("levels: each level reports its rest (node setup + next-level step), and its parts add up to the level ops", async () => {
	const { BookBudget } = await import("../dist/Classes/Plannification/BookBudget.js")
	const budget = new class extends BookBudget {
		ops() { return this.work * 250 }
		guard() {}
	}()
	const spark = chip(14, "spark", 3, 0, [feature(1, 12, 12)], { needsLos: true, maxRange: 8 })
	const w = world({ life: 200, chips: [rock(), cure(), spark], danger: (c) => (c.x >= 8 ? 40 : 0) })
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, budget })
	assert.equal(run.result.levels.length, 2)
	for (const level of run.result.levels) {
		assert.ok(Number.isFinite(level.rest) && level.rest >= 0, `rest ${level.rest}`)
		assert.equal(level.candidates + level.retreat + level.support + level.summon + level.rest, level.ops, "the parts cover the level")
	}
	assert.ok(run.result.levels.some((level) => level.rest > 0), "the setup or the next-level step ticks the test budget")
})

// Fiche 107 : garde par parent et niveau partiel gardé. Bornes des parents relevées sur un faisceau sans plafond : chaque enfant passe à
// l'état suivant juste après le développement de son parent (`nextState` lit le soin attendu de l'ennemi, sans compter de travail), donc
// le travail à ces lectures, dédoublonné, donne la fin de chaque parent (la première lecture précède le faisceau). Monde neuf à chaque
// faisceau : le livre en cache ne referait pas ses tables.
const levelWorld = () => world({ chips: [rock(), cure()] })
function parentEnds() {
	const w = levelWorld()
	const budget = new BookBudget()
	const reads = []
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3, budget, healOf: () => { reads.push(budget.work); return probedHeal(() => reads.push(budget.work)) } })
	const ends = []
	for (const work of reads) if (ends[ends.length - 1] !== work) ends.push(work)
	assert.deepEqual(run.result.levels.map((level) => level.nodes), [1, 5, 5])
	assert.equal(ends.length, 1 + 1 + 5 + 5, "one read before the beam, then one group per parent")
	const w2 = levelWorld()
	const two = planBeam(w2.me, w2.context, w2.profile, { deepen: true, depth: 2 })
	assert.equal(two.work, ends[6], "a depth-2 beam stops at the end of the 5th parent of level 2")
	return { level3: ends.slice(7), level2End: ends[6], two: two.result.beam.map((node) => node.key) }
}
// `ops` : opérations simulées à `work` unités ; `cap` : plafond, franchi au contrôle du budget (toutes les 64 unités) ; `remaining` :
// ce que le faisceau croit avoir (défaut : le vrai reste).
const cappedBudget = async (cap, ops, remaining = (spent) => cap - spent) => {
	const { BookCut } = await import("../dist/Classes/Plannification/BookBudget.js")
	return new class extends BookBudget {
		ops() { return ops(this.work) }
		remainingOps() { return remaining(this.ops()) }
		guard() { if (this.ops() >= cap) throw new BookCut("operations reserve (global cap)") }
	}()
}
const fromParents = (beam, parents) => beam.every((node) => parents.some((key) => node.key.startsWith(`${key}/`)))
const errorLines = async (action) => {
	const { getLogConfig, LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
	const lines = [], oldDebug = globalThis.Debug, oldColor = globalThis.Color, previous = getLogConfig()
	globalThis.Debug = { log: (text) => lines.push(String(text)), pause() {} }
	globalThis.Color = { rgb: () => 0xff0000 }
	const errors = new LogConfig(); errors.setAll(false).setEnabled(LOG_CONTEXT.ERROR, true)
	initLeekLogging(errors)
	try { return { value: action(), lines } } finally { globalThis.Debug = oldDebug; globalThis.Color = oldColor; initLeekLogging(previous) }
}

test("levels: a level cut during its 3rd parent is kept on the children of its 2 complete parents (depth 3, not 2)", async () => {
	const { level3, two } = parentEnds()
	// Le reste annoncé est large (la garde laisse partir chaque parent) ; les opérations franchissent le plafond pendant le 3e parent.
	const cap = (level3[1] + 10) * 250
	const budget = await cappedBudget(cap, (work) => work * 250, () => Infinity)
	const w = levelWorld()
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3, budget })
	assert.equal(run.result.cut, "operations reserve (global cap)")
	assert.deepEqual(run.result.levels.map((level) => [level.nodes, level.cut]), [[1, false], [5, false], [3, true]])
	assert.equal(run.result.depth, 3)
	assert.ok(run.result.beam.length > 0 && run.result.beam.every((node) => node.steps.length === 3))
	assert.ok(fromParents(run.result.beam, two.slice(0, 2)), "built on the children of the 2 best nodes of level 2 only")
	assert.equal(run.result.best, run.result.beam[0])
})

test("levels: a dearer level stops before the parent the rest no longer covers, without a cut, and keeps its complete parents", async () => {
	const { level3, level2End, two } = parentEnds()
	// Coût du travail doublé au niveau 3 : le coût d'un nœud du niveau 2 sous-estime ses parents. Reste au début du niveau 3 : ses
	// 3 premiers parents plus la moitié du plus cher, donc la garde arrête le niveau avant le 4e.
	const ops = (work) => work <= level2End ? work * 250 : level2End * 250 + (work - level2End) * 500
	const costs = level3.map((end, i) => ops(end) - ops(i === 0 ? level2End : level3[i - 1]))
	const dearest = Math.max(...costs.slice(0, 3))
	const rest = costs[0] + costs[1] + costs[2] + dearest / 2
	assert.ok(rest - costs[0] - costs[1] >= Math.max(costs[0], costs[1]), "precondition: the 3rd parent passes the guard")
	const budget = await cappedBudget(ops(level2End) + rest, ops)
	const { value: run, lines } = await errorLines(() => { const w = levelWorld(); return planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3, budget }) })
	assert.deepEqual(lines.filter((line) => line.includes("operations reserve")), [], "no cut")
	assert.equal(run.result.cut, null)
	assert.deepEqual(run.result.levels.map((level) => [level.nodes, level.cut]), [[1, false], [5, false], [3, false]])
	assert.equal(lines.filter((line) => /cause=beam nodes bound \(5 > 3\) .* profondeur=3 niveau_atteint=2$/.test(line)).length, 1, lines.join("\n"))
	assert.equal(run.result.depth, 3)
	assert.ok(fromParents(run.result.beam, two.slice(0, 3)), "built on the 3 parents developed")
})

// Fiche 189 : la garde par parent ne s'arrête plus au plus cher déjà développé quand le suivant est moins cher (`covers`). Monde à 1 PM : le
// 1er parent du niveau 2 (5 cases, une variante) paie aussi ce que les suivants relisent (108 unités de travail), le 2e (4 cases) en coûte 45 et
// en est estimé à 108 × (4/5)^0,445 / e^0,345 = 69. Début de chaque parent relevé sur un faisceau sans plafond (la garde lit le reste à
// l'ouverture du niveau, puis avant chaque parent après le 1er) ; reste avant le 2e : le coût du 1er moins 1. Avant : niveau 2 arrêté sur un
// seul parent, donc jeté (profondeur 1).
test("levels: the per-parent guard develops a cheaper parent the rest covers, though not the dearest one (fiche 189)", async () => {
	const still = () => world({ mp: 1, me: [8, 5], chips: [rock(), cure(), protein(2), motivation()] })
	const starts = []
	const free = new class extends BookBudget {
		ops() { return this.work * 250 }
		remainingOps() { starts.push(this.ops()); return Infinity }
	}()
	const w0 = still()
	planBeam(w0.me, w0.context, w0.profile, { deepen: true, depth: 2, budget: free })
	// Les 5 dernières lectures : ouverture du niveau 2, puis avant ses parents 2 à 5 (le tour 1 lit aussi le reste pour ses cases de sortie).
	const level = starts.slice(-5)
	const costs = level.slice(1).map((start, i) => start - level[i])
	assert.ok(costs[1] < costs[0], `precondition: the 2nd parent costs less than the 1st (${costs})`)
	const budget = await cappedBudget(level[1] + costs[0] - 1, (work) => work * 250)
	const { value: run, lines } = await errorLines(() => { const w = still(); return planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, budget }) })
	assert.deepEqual(lines.filter((line) => line.includes("operations reserve")), [], "no cut")
	assert.deepEqual(run.result.levels.map((level) => [level.nodes, level.cut]), [[1, false], [2, false]], "the 2nd parent developed, the 3rd not")
	assert.equal(lines.filter((line) => /cause=beam nodes bound \(5 > 2\) .* profondeur=2 niveau_atteint=1$/.test(line)).length, 1, lines.join("\n"))
	assert.equal(run.result.depth, 2, "level 2 kept on its 2 complete parents")
})

// Fiche 194 : la garde lit la moyenne en log des coûts que les parents développés prédisent au suivant, et non plus la plus grande. Même
// monde : parents du niveau 2 à 108, 45, 61 et 57 unités (relevé). Reste avant le 4e : le coût du 1er moins une opération (la garde du plus
// cher ne passe pas). Prédictions pour le 4e (relevé) : 110,6 depuis le 1er, 71,9 depuis le 2e, 61 depuis le 3e ; la plus grande dépasse le
// reste (avant : niveau arrêté à 3 parents), leur moyenne en log (78,6) y tient et le 4e se développe, sans coupure.
test("levels: the per-parent guard reads the mean of the costs the developed parents predict, not the largest (fiche 194)", async () => {
	const still = () => world({ mp: 1, me: [8, 5], chips: [rock(), cure(), protein(2), motivation()] })
	const starts = []
	const free = new class extends BookBudget {
		ops() { return this.work * 250 }
		remainingOps() { starts.push(this.ops()); return Infinity }
	}()
	const w0 = still()
	planBeam(w0.me, w0.context, w0.profile, { deepen: true, depth: 2, budget: free })
	const level = starts.slice(-5)
	const costs = level.slice(1).map((start, i) => start - level[i])
	assert.deepEqual(costs.map((cost) => cost / 250), [108, 45, 61, 57], "precondition: parent costs of level 2")
	const budget = await cappedBudget(level[3] + costs[0] - 1, (work) => work * 250)
	const { value: run, lines } = await errorLines(() => { const w = still(); return planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, budget }) })
	assert.deepEqual(lines.filter((line) => line.includes("operations reserve")), [], "no cut")
	assert.deepEqual(run.result.levels.map((level) => [level.nodes, level.cut]), [[1, false], [4, false]], "the 4th parent developed")
	assert.equal(lines.filter((line) => /cause=beam nodes bound \(5 > 4\) .* profondeur=2 niveau_atteint=1$/.test(line)).length, 1, lines.join("\n"))
})

// Fiche 107 : la règle des 30 % (`BOOK_DEEPEN_FRACTION`, `deepenOk`) refusait le 3e tour simulé dès 30 % du total dépensés par le
// livre, préparation comprise, même quand le reste le payait. Compteur du jeu simulé : 250 opérations par unité de travail du livre.
test("levels: the 3rd simulated turn opens at 45 % spent when the rest covers its 5 parents (no 30 % rule)", () => {
	const { level2End } = parentEnds()
	const w = levelWorld()
	let budget
	globalThis.System = { get operations() { return budget === undefined ? 0 : budget.work * 250 }, maxOperations: Math.round(level2End * 250 / 0.45) }
	try {
		budget = new BookBudget()
		const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3, budget })
		assert.equal(run.result.cut, null)
		assert.equal(run.result.skipped, null)
		assert.deepEqual(run.result.levels.map((level) => level.nodes), [1, 5, 5], "the rest (0.95 - 0.45 of the total) covers the 5 parents of level 3")
		assert.equal(run.result.depth, 3)
	} finally { delete globalThis.System }
})

// Fiche 107 : seul le tour 1 du meilleur enchaînement est joué, et les nœuds d'un niveau descendent tous du faisceau précédent. Quand
// tous ceux à développer ont le même tour 1, un niveau de plus ne peut pas changer le tour joué : il n'est pas ouvert. Monde unanime :
// une seule case sans danger à portée d'un PM. Tour 1 relevé avant le changement, profondeur 3 ouverte : `131:131:2:17:0:0` (signature en chaîne depuis la fiche 121 : `0+1`).
test("levels: a level whose nodes all share turn 1 is not opened (unanimous turn 1); the turn played is the one depth 3 chose", () => {
	let w = world({ mp: 1, chips: [rock()], danger: (c) => (c.x === 6 && c.y === 5 ? 0 : 120) })
	const unanimous = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3 })
	assert.deepEqual(unanimous.result.levels.map((level) => level.nodes), [1, 5])
	assert.equal(new Set(unanimous.result.beam.map((node) => node.steps[0].key)).size, 1, "the 5 nodes after level 2 share turn 1")
	assert.equal(unanimous.result.depth, 2)
	assert.equal(unanimous.result.skipped, "level 3: unanimous turn 1")
	// Signature en chaîne (fiche 121) : « 17 » (16 + 1) s'écrit « 0+1 ».
	assert.equal(unanimous.result.best.steps[0].key, "131:131:2:0+1:0:0")
	// Un seul nœud au tour 1 (aucun PM à ce tour) : le niveau 2 non plus n'est pas ouvert.
	w = world({ mp: 0, chips: [rock()] })
	w.me.maxMP = 3
	const lone = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3 })
	assert.equal(lone.result.depth, 1)
	assert.equal(lone.result.skipped, "level 2: unanimous turn 1")
	assert.equal(lone.result.best.steps[0].key, "131:131:2:0+1:0:0")
	// Monde non unanime : les trois niveaux, comme avant.
	w = levelWorld()
	const open = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3 })
	assert.equal(open.result.depth, 3)
	assert.equal(open.result.skipped, null)
})

test("levels: a single complete parent at the cut keeps level 2 (a level opened on one parent never changes turn 1)", async () => {
	const { level3, two } = parentEnds()
	const budget = await cappedBudget((level3[0] + 10) * 250, (work) => work * 250, () => Infinity)
	const w = levelWorld()
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3, budget })
	assert.equal(run.result.cut, "operations reserve (global cap)")
	assert.deepEqual(run.result.levels.map((level) => level.cut), [false, false, true])
	assert.equal(run.result.depth, 2)
	assert.deepEqual(run.result.beam.map((node) => node.key), two)
})

// Fiche 135 : le passage du tour 1 à l'état suivant (`childOf`, tour simulé de mes bulbes) compte une unité par bulbe : le budget peut y
// couper. Le `catch` du niveau 1 refaisait alors la pénalité de fuite (retranchée deux fois) et la sélection, et gardait les enfants déjà
// construits à côté des mêmes étapes sans état suivant : le même tour 1 deux fois au faisceau. Coupure simulée à la 3e lecture du soin
// attendu de l'ennemi (une avant le faisceau, puis une par enfant : coupure au 2e enfant du niveau 1).
test("levels: a cut while turn 1 passes to the next state keeps each turn-1 step once, with the scores of a depth-1 search", async () => {
	const { BookCut } = await import("../dist/Classes/Plannification/BookBudget.js")
	let reads = 0
	const read = () => { if (++reads === 3) throw new BookCut("operations reserve (global cap)") }
	const healOf = () => { read(); return probedHeal(read) }
	let w = levelWorld()
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, healOf })
	assert.ok(reads >= 3)
	assert.equal(run.result.cut, "operations reserve (global cap)")
	assert.deepEqual(run.result.levels.map((level) => [level.nodes, level.cut]), [[1, true]])
	assert.equal(run.result.depth, 1)
	const firsts = run.result.beam.map((node) => node.steps[0].key)
	assert.equal(new Set(firsts).size, firsts.length, `each turn-1 step once: ${firsts.join(", ")}`)
	w = levelWorld()
	const one = planBeam(w.me, w.context, w.profile, { depth: 1 })
	assert.deepEqual(run.result.beam.map((node) => [node.steps[0].key, node.score]), one.result.beam.map((node) => [node.steps[0].key, node.score]))
})

// Invocation dans le faisceau : bulbe chétif officiel (puny_bulb, modèle 1 : casque, caillou 2-34, bandage 23-28, protéine 80-100
// force brute 2 tours), Kassbi niveau 49 et force 160 (combat 55084891). Le bulbe invoqué n'est pas joué : sa valeur est la moyenne
// N_eff x V̄ (`BookSummonValue.ts`) ; un bulbe déjà sur le terrain joue son tour simulé avec SES poids (profil des bulbes). Arme : 2 tirs
// de 4 PT sur 10 ; l'invocation (6 PT) coûte un tir au tour 1.
const bulbKit = () => [
	chip(21, "helmet", 3, 3, [feature(6, 15, 15, 2)], { maxRange: 4 }), chip(19, "pebble", 2, 1, [feature(1, 2, 34)], { needsLos: true, maxRange: 5 }),
	chip(3, "bandage", 2, 1, [feature(2, 23, 28)], { needsLos: true, maxRange: 6 }), chip(8, "protein", 3, 3, [feature(38, 80, 100, 2)], { maxRange: 4 })
]
const punyBulb = (kit) => chip(73, "puny_bulb", 6, 4, [feature(14, 1, 1)], {
	minRange: 1, maxRange: 3, needsLos: true, bulbChips: kit, bulbStats: { 0: [50, 300], 1: [4, 7], 2: [3, 5], 3: [0, 100], 4: [0, 100], 6: [0, 100], 12: [0, 100], 13: [0, 0] }
})
const bulbProfile = new LeekProfile({ attack: 1, kill: 0.5, defense: 0, shield: 0, selfHeal: 0, allyHeal: 1, allyBoost: 1, progress: 1.25, survival: 0 })
/** Bulbe chétif vivant de `w.me` (invocateur niveau 49 : 90 PV, force, agilité, sagesse, science 16, 4 PT, 3 PM) sur la case (x, y). */
const bulbOnField = (w, id, [x, y], life = 90) => {
	const entity = { id, name: "puny_bulb", summoned: true, summoner: w.me, life, maxLife: 90, tp: 4, maxTP: 4, mp: 3, maxMP: 3, strength: 16, agility: 16,
		wisdom: 16, science: 16, magic: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], weapons: [],
		chips: bulbKit(), cell: w.cells.get(`${x},${y}`) }
	entity.cell.entity = entity
	return entity
}
const summonBeam = (damage, { kit = bulbKit(), life = 300, depth = 3, bulbs = [], danger, chips = [punyBulb(kit)], enemies, me, width, mover, extra = {}, spread = 0 } = {}) => {
	const w = world({ chips, strength: 160, life, ...(danger === undefined ? {} : { danger }), ...(enemies === undefined ? {} : { enemies }), ...(me === undefined ? {} : { me }) })
	w.me.level = 49
	w.me.summon = () => 1
	w.me.weapon = { ...gun(), features: [feature(1, damage - spread, damage + spread)] }
	w.me.weapons = [w.me.weapon]
	const field = bulbs.map(([id, at, hp]) => bulbOnField(w, id, at, hp))
	if (field.length > 0) Fight.getAllies = () => [w.me, ...field]
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth, bulbProfile, ...(width === undefined ? {} : { width }), ...(mover === undefined ? {} : { mover }), ...extra })
	const bestWith = (summons) => run.result.beam.find((node) => (node.steps[0].summon !== null) === summons) ?? null
	return { run, best: run.result.best, withSummon: bestWith(true), without: bestWith(false) }
}
/** Meilleure invocation candidate du tour 1 (score de l'étape). */
const topSummon = (run) => run.trace.candidates.filter((step) => step.summon !== null).sort((a, b) => b.score - a.score)[0]
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, `${message ?? ""} ${actual} != ${expected}`)

test("summon in the beam: a clearly better combo in range is kept, the summon candidate loses on the score", () => {
	const { run, best, withSummon } = summonBeam(30)
	assert.equal(best.steps[0].summon, null)
	assert.equal(best.steps[0].combo.weaponShots, 2)
	const candidates = run.trace.candidates.filter((step) => step.summon !== null)
	assert.ok(candidates.length > 0, "the summon was a candidate of turn 1")
	const top = topSummon(run)
	assert.equal(top.combo.weaponShots, 1, "the summon takes the TP of one shot")
	near(top.score, 78 + top.summon.value.total, "1 shot (30 x 2.6 = 78) + the average value of the bulb")
	assert.ok(top.score < 156, "against 2 shots (156)")
	// Fiche 124 : le score de l'enchaînement compte en plus sa prochaine invocation au-delà de l'horizon (`nextSummon`).
	assert.equal((best.score - (best.nextSummon ?? 0)).toFixed(2), "312.00")
	assert.ok(withSummon.score < best.score)
})

// Tour 1 coupé par le budget avec un bulbe à moi vivant : les étapes déjà construites sont gardées sans jouer le tour du bulbe
// (`nextState` compterait encore du budget et lèverait `BookCut` une seconde fois, hors du `try`).
test("cut at turn 1 with a bulb of mine alive: no exception, the steps already built are kept", () => {
	const cutWith = (workLimit) => {
		const w = world({ chips: [punyBulb(bulbKit())], strength: 160 })
		w.me.level = 49
		w.me.summon = () => 1
		const field = [bulbOnField(w, 7, [4, 5])]
		Fight.getAllies = () => [w.me, ...field]
		return planBeam(w.me, w.context, w.profile, { deepen: true, depth: 1, workLimit, bulbProfile })
	}
	const run = cutWith(30)
	assert.equal(run.result.cut, "work limit")
	assert.equal(run.result.depth, 1)
	assert.ok(run.result.beam.length >= 1, "the cut turn 1 keeps its steps")
	for (const workLimit of [2, 60, 120, 256]) assert.doesNotThrow(() => cutWith(workLimit), `work limit ${workLimit}`)
})

// Un groupe « tir + soutien d'allié » porte un seul nom au tour 1, sur place comme en repli : `selectTop` garde le meilleur de chaque
// groupe, et deux noms pour le même groupe y occuperaient deux places du faisceau.
test("ally support group: the retreat step of a shot + ally heal keeps the name of its group", () => {
	const w = world({ chips: [cure()], danger: (c) => (Math.abs(c.x - 10) + Math.abs(c.y - 5) <= 4 ? 60 : 0) })
	w.me.weapon = { ...gun(), minRange: 1, maxRange: 3 }
	w.me.weapons = [w.me.weapon]
	const ally = { id: 7, name: "ally", life: 100, maxLife: 300, effects: [], launchedEffects: [], cell: w.cells.get("6,7") }
	ally.cell.entity = ally
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 1, allies: [ally] })
	const aided = run.trace.candidates.filter((step) => step.allyAid !== null && step.combo.items.length > 0 && step.supports.length === 0 &&
		step.summon === null && step.shields.length === 0)
	assert.ok(aided.some((step) => step.finalCell === step.shotCell), "a candidate shoots and heals in place")
	assert.ok(aided.some((step) => step.finalCell !== step.shotCell), "a candidate shoots, heals and retreats")
	assert.equal(new Set(aided.map((step) => step.group)).size, 1, [...new Set(aided.map((step) => step.group))].join(" "))
	const group = aided[0].group
	assert.equal(run.result.beam.filter((node) => node.steps[0].group === group).length, 1, "one step of this group in the beam")
})

// (a) Avant, le tour du bulbe invoqué était joué à chaque tour simulé (`bulbsRound`) : sa valeur croissait avec la profondeur (1 tour à
// profondeur 1, 2 à 2, 3 à 3, souvent 1 quand la recherche était coupée). Maintenant : la même valeur au tour 1, rien d'autre dans le
// score de l'enchaînement, à toute profondeur, qu'elle-même corrigée de sa protéine relue sur mes tours suivants (fiche 124 : `node.score` =
// somme pondérée des scores d'étapes + écart de la valeur corrigée au poids du tour 1 ; avant la fiche 124, la somme seule) : aucun tour
// de bulbe simulé.
test("summon value: the same at depth 1, 2 and 3, and the only trace of the bulb in a sequence (no simulated bulb turn)", () => {
	const valuesAt = (depth) => new Map(summonBeam(15, { depth }).run.trace.candidates.filter((step) => step.summon !== null)
		.map((step) => [step.key, step.summon.value.total]))
	const [one, two, three] = [1, 2, 3].map(valuesAt)
	assert.ok(one.size > 0)
	assert.deepEqual([...two], [...one])
	assert.deepEqual([...three], [...one])
	for (const depth of [1, 2, 3]) {
		const { run } = summonBeam(15, { depth })
		const nodes = run.result.beam.filter((node) => node.steps[0].summon !== null)
		assert.ok(nodes.length > 0, `depth ${depth}: a sequence summons now`)
		for (const node of nodes) {
			const corrected = node.summoned === undefined ? 0 : TURN_WEIGHTS[node.summoned.at] * (node.summoned.value.total - node.steps[node.summoned.at].summon.value.total)
			if (depth === 1) assert.equal(node.summoned?.planned.length ?? 0, 0, "one turn: nothing read yet, the provisional value")
			// Et la prochaine invocation au-delà de l'horizon (fiche 124, `nextSummon`), qui ne joue pas le bulbe non plus.
			near(node.score, node.steps.reduce((sum, step, k) => sum + TURN_WEIGHTS[k] * step.score, 0) + corrected + (node.nextSummon ?? 0), `depth ${depth}: ${node.key}`)
			assert.ok(node.state.bulbs.length === 1 && node.state.bulbs[0].id < 0, "the summoned bulb is kept in the state, valued, never played")
		}
	}
})

// (f) Seule la valeur change : même monde, même arme. Un bulbe vaut plus quand je suis blessé (soin) : le score de l'invocation monte, et
// l'enchaînement qui invoque passe devant les tirs à partir d'une faiblesse des tirs qui dépend de cette valeur, jamais d'un numéro de tour.
test("summon in the beam: its score rises with the average value and decides against shots, without any turn rule", () => {
	const at = (life, damage) => {
		const { run, best } = summonBeam(damage, { life })
		return { value: topSummon(run).summon.value.total, score: topSummon(run).score, summoned: best.steps[0].summon !== null }
	}
	const lives = [300, 270, 240, 200]
	const values = lives.map((life) => at(life, 15).value)
	for (let i = 1; i < values.length; i++) assert.ok(values[i] > values[i - 1], `life ${lives[i]}: more value than life ${lives[i - 1]}`)
	const scores = lives.map((life) => at(life, 15).score)
	for (let i = 1; i < scores.length; i++) assert.ok(scores[i] > scores[i - 1], "the score of the candidate follows its value")
	// Plus mes tirs sont faibles, plus l'invocation passe devant ; blessé, elle passe devant plus tôt. Aucune autre règle.
	const firstSummon = (life) => { for (let damage = 40; damage >= 1; damage--) if (at(life, damage).summoned) return damage; return 0 }
	const healthy = firstSummon(300)
	const wounded = firstSummon(200)
	assert.ok(healthy > 0 && wounded > healthy, `summon beats shots up to ${healthy} per shot healthy, ${wounded} wounded`)
	assert.ok(wounded < 40, "two shots of 40 beat the bulb however wounded I am")
	assert.equal(at(300, healthy).summoned && !at(300, healthy + 1).summoned, true, "one threshold, no hole")
})

// (c) Soin : jamais au-delà de mes PV manquants (plus les dégâts que j'encaisse). Intact et sans exposition : 0. Bandage du bulbe : 29,58 × 1,0048
// de critique espéré à son agilité 16 (fiche 142).
const BULB_BANDAGE = 29.58 * 1.0048
// Taux d'usage du caillou du bulbe chétif (fiche 171, `BULB_PEBBLE_USE` : celui de son modèle).
const PUNY_PEBBLE_USE = BULB_PEBBLE_USE.get("puny_bulb")
test("summon value: intact, no heal value; wounded, the heal follows what I miss; exposed, the damage to come counts", () => {
	const turns = effectiveBulbTurns()
	const heal = (options) => topSummon(summonBeam(15, options).run).summon.value.heal
	assert.equal(heal({}), 0, "intact and nothing exposed")
	near(heal({ life: 270 }), 0.5 * BULB_BEHAVIOR.heal * 30 / turns, "30 missing, shared over the turns of the bulb")
	near(heal({ life: 100 }), 0.5 * BULB_BEHAVIOR.heal * BULB_BANDAGE, "a wound over the bandage: one bandage per turn at most")
	// Intact mais exposé (danger 100 sur chaque case, rien de bloqué) : le faisceau compte 50 % du danger exposé comme dégâts du tour.
	near(heal({ danger: () => 100 }), 0.5 * BULB_BEHAVIOR.heal * BULB_BANDAGE, "intact, 50 damage taken per turn: a bandage is useful")
})

// Fiche 108 : le caillou et la protéine du bulbe ne font pas perdre aux ennemis plus de PV qu'il ne leur en reste après mon tour. Dernier
// ennemi hors de portée (x = 20) : la meilleure invocation vaut moins contre 5 PV que contre 600. Avant : la même valeur.
test("summon value: capped by the HP the living enemies have left after my turn (last enemy out of range, 600 then 5 HP)", () => {
	const valueAt = (hp) => topSummon(summonBeam(15, { enemies: [[20, 5, hp, { maxLife: 600 }]] }).run).summon.value
	const [full, low] = [valueAt(600), valueAt(5)]
	assert.ok(full.total > 5, `600 HP: ${full.total}`)
	assert.ok(low.total < full.total, `5 HP: ${low.total} < ${full.total}`)
	assert.ok(low.total <= 5 + 1e-9, "intact: the whole value is damage, at most the 5 HP left (attack weight 1)")
	near(valueAt(1000).total, full.total, "600 HP or more: no cap")
})

// Fiche 108 : mon tir achève le dernier ennemi SANS certitude (52 de dégâts moyens pour 50 PV ; fiche 119 : arme de 15 à 25, jet minimal 39 :
// pas de victoire), puis j'invoque. Fiche 119 : la mise à mort vaut sa chance P ; le bulbe ne compte que dans le monde raté, où l'ennemi garde
// 50 moins les dégâts de ce monde (`TurnOutcome.damage`) : ses termes de dégâts sont plafonnés par ce reste. Avant : 0 (ennemi tenu pour mort).
test("summon value: after a kill without certainty of the last enemy, the damage terms of the bulb are capped by the HP of the failed world", () => {
	const { run } = summonBeam(20, { depth: 1, spread: 5, enemies: [[10, 5, 50, { maxLife: 300 }]] })
	const steps = run.trace.candidates.filter((step) => step.summon !== null && step.win !== undefined)
	assert.ok(steps.length > 0, "a kill without certainty followed by a summon is a candidate")
	for (const step of steps) {
		assert.equal(step.outcome.won, false, step.key)
		assert.ok(step.win.chance > 0 && step.win.chance < 1 && step.outcome.damage < 50, `${step.key}: P ${step.win.chance}, failed world ${step.outcome.damage}`)
		const left = 50 - step.outcome.damage
		assert.ok(step.summon.value.pebble + step.summon.value.boost <= left + 1e-9 && step.summon.value.total <= left + 1e-9,
			`${step.key}: intact, at most the ${left} HP left in the failed world (${JSON.stringify(step.summon.value)})`)
	}
})

// Fiche 124, commit 1 : la protéine du bulbe invoqué vaut les dégâts que je prévois sur les tours qu'elle couvre. Ennemi à 25 cases (PM 3 et
// 3, portée 6 : premier tir à mon 3e ou 4e tour suivant), aucun tir aux tours 2 et 3 de l'enchaînement : le bulbe ne la lance qu'au contact,
// au plus tard à son 4e tour (survie 0,63), mes tours au-delà de l'enchaînement à 0,4 : 0,63 × 0,8 × 0,33 × 78 × 90 / 260 = 4,49. Avant :
// 0,33 × 2 × D̂ × 90 / (100 + 160), D̂ = 2 tirs de 15 × 2,6 = 78, soit 17,8 quelle que soit la distance (combat 55102847, tour 1 : 39,0 sur 46,6).
test("summon far from the enemy (fiche 124): 25 cells, no shot before 3 turns: the protein is worth 4.49, not 17.8", () => {
	const { run } = summonBeam(15, { me: [0, 0], enemies: [[24, 1, 1000]] })
	const late = BULB_SURVIVAL[3] * 0.8 * BULB_BEHAVIOR.boost * 78 * 90 / 260
	const top = topSummon(run)
	assert.ok(top !== undefined, "the summon is a candidate of turn 1")
	near(top.summon.value.boost, late, "protein of the summon candidate")
	const nodes = run.result.beam.filter((node) => node.steps[0].summon !== null)
	assert.ok(nodes.length > 0, "a chain summons on turn 1")
	for (const node of nodes) {
		assert.deepEqual(node.summoned.planned, [0, 0], `${node.key}: no shot on turns 2 and 3`)
		near(node.summoned.value.boost, late, `${node.key}: read on the chain, the same late cast`)
	}
})

// Fiche 168 : même monde, ma protéine (durée 2) lancée avec l'invocation. Elle me booste à ce tour et au suivant (`facts.boosted` = 2, ses
// tours à compter de celui-ci ; 0 sans boost) puis tombe, avant le contact : le bulbe lance la sienne au même tour que sans elle, à la force
// de l'étape. Avant : `facts.boosted` vrai, protéine du bulbe 0 sur tout l'horizon (banc de la fiche 167 : bulbe seul, 3 PT laissés).
test("summon with my protein cast the same turn, far from the enemy (fiche 168): the bulb's protein counts the turns after mine", () => {
	const { run } = summonBeam(15, { me: [0, 0], enemies: [[24, 1, 1000]], chips: [punyBulb(bulbKit()), protein(2)] })
	const summons = run.trace.candidates.filter((step) => step.summon !== null)
	const both = summons.filter((step) => step.boosts.some((boost) => boost.chip.name === "protein"))
	assert.ok(both.length > 0, "protein + summon is a candidate of turn 1")
	const weights = valueWeights(objectiveOf(new LeekProfile().weights))
	for (const step of both) {
		assert.equal(step.summon.facts.boosted, 2, `${step.key}: my protein covers this turn and the next`)
		assert.ok(step.summon.value.boost > 0, `${step.key}: the protein of the bulb is worth something`)
		near(step.summon.value.boost, summonValue(step.plan.summon.option.worth, weights, { ...step.summon.facts, boosted: 0 }).boost,
			`${step.key}: the same as without my protein, at the force of the step`)
	}
	assert.ok(summons.some((step) => step.boosts.length === 0), "summon alone is a candidate too")
	for (const step of summons) if (step.boosts.length === 0) assert.equal(step.summon.facts.boosted, 0, `${step.key}: no boost of mine`)
})

// Au contact (ennemi à 4 cases), la chaîne qui invoque au tour 1 tire 2 fois au pistolet aux tours 2 et 3 : la protéine y vaut ce que ces
// tirs gagnent à +90 de force, relus sur l'étape (2 × 15 × (3,5 − 2,6) = 27 par tour), aux poids du faisceau (0,6 et 0,4 relatifs au tour
// 1) ; le score de l'enchaînement remplace la valeur provisoire du tour 1 (modèle de contact : 0,33 × 78 × 90 / 260 par tour) par celle-là.
test("summon in contact (fiche 124): the protein reads the shots the chain plans on the 2 turns it covers", () => {
	const { run } = summonBeam(15)
	const node = run.result.beam.find((candidate) => candidate.steps.length === 3 && candidate.steps[0].summon !== null &&
		candidate.steps.slice(1).every((step) => step.combo.weaponShots === 2 && step.boosts.length === 0))
	assert.ok(node !== undefined, run.result.beam.map((candidate) => candidate.key).join(" | "))
	const credit = node.summoned
	assert.ok(credit !== undefined, "the chain keeps the corrected value of its bulb")
	assert.equal(credit.at, 0)
	assert.deepEqual(credit.planned.map((gain) => gain.toFixed(6)), ["27.000000", "27.000000"])
	near(credit.value.boost, 27, "0.6 x 27 + 0.4 x 27 relative to turn 1")
	near(node.steps[0].summon.value.boost, BULB_BEHAVIOR.boost * 78 * 90 / 260, "provisional: contact model, 0.6 + 0.4 of a turn")
	near(node.score, node.steps.reduce((sum, step, k) => sum + TURN_WEIGHTS[k] * step.score, 0) +
		TURN_WEIGHTS[0] * (credit.value.total - node.steps[0].summon.value.total) + (node.nextSummon ?? 0), "the chain counts the corrected value")
})

// Fiche 178 : les crédits d'invocation suivent ma survie. Au contact, tout est mortel (danger 400 jusqu'à la colonne 6, 330 au-delà, 300 PV,
// ennemi immobile) : l'écart de la valeur du bulbe que relit le tour k (sa protéine sur ce tour) est pesé par ma chance d'être en vie au début de
// ce tour, comme son étape ; la prochaine invocation, par ma chance d'être en vie après le dernier tour, comme le crédit au-delà. Avant : l'un et
// l'autre comptaient en entier, même après un tour mortel.
test("summon credits weigh my chance of being alive: the protein read on turn k at its start, the next summon after the chain (fiche 178)", () => {
	const { run } = summonBeam(15, { danger: (cell) => cell.x <= 6 ? 400 : 330, mover: stayStill })
	const weights = valueWeights(objectiveOf(new LeekProfile().weights))
	const nodes = run.result.beam.filter((node) => node.steps.length === 3)
	assert.ok(nodes.length > 0 && nodes.every((node) => node.steps.every((step) => step.lethal)), "three lethal simulated turns")
	const next = new Map()
	let read = 0
	for (const node of nodes) {
		const alive = [1]
		for (const step of node.steps) alive.push(alive.at(-1) * (1 - step.death))
		let delta = 0
		const credit = node.summoned
		if (credit !== undefined) {
			const origin = node.steps[credit.at]
			let before = origin.summon.value.total
			credit.planned.forEach((_, j) => {
				const value = summonValue(origin.plan.summon.option.worth, weights, { ...origin.summon.facts, planned: credit.planned.slice(0, j + 1) }).total
				delta += TURN_WEIGHTS[credit.at] * alive[credit.at + 1 + j] * (value - before)
				before = value
			})
			if (credit.planned.length > 0 && Math.abs(credit.value.total - origin.summon.value.total) > 1e-6) read++
		}
		near(node.score, node.steps.reduce((sum, step, k) => sum + TURN_WEIGHTS[k] * alive[k] * step.score, 0) + delta + (node.beyond ?? 0) +
			(node.nextSummon ?? 0), node.key)
		// Prochaine invocation : même valeur future pour les enchaînements qui invoquent au même tour, pesée par ma survie après le tour 3.
		const at = node.steps.findIndex((step) => step.summon !== null)
		next.set(at, [...(next.get(at) ?? []), { alive: alive[3], credit: node.nextSummon ?? 0 }])
	}
	assert.ok(read > 0, "a chain reads the protein of its bulb on a later turn")
	let varied = 0
	for (const [at, chains] of next) {
		assert.ok(chains.every((chain) => chain.credit > 0), `summon at ${at}: the next summon is credited`)
		for (const chain of chains) near(chain.credit / chain.alive, chains[0].credit / chains[0].alive, `summon at ${at}`)
		if (chains.some((chain) => Math.abs(chain.alive - chains[0].alive) > 1e-6)) varied++
	}
	assert.ok(varied > 0, "chains summoning on the same turn survive with different chances")
})

// Fiche 124, commit 2 : au contact, danger de ma case 200 (perte attendue 0,5 × 200 = 100 par tour) : le bulbe en détourne 5,8 % par tour
// de bulbe, au prix d'un PV perdu (`defense` 1), au plus le danger de ma case sur tout l'horizon. Avant : le leurre n'était pas compté.
test("summon in contact, danger 200 on my cell (fiche 124): the decoy adds a value bounded by 200", () => {
	const { run } = summonBeam(15, { danger: () => 200 })
	const top = topSummon(run)
	near(top.summon.value.decoy, 0.058 * 100, "per bulb turn")
	assert.ok(top.summon.value.decoy * top.summon.value.turns <= 200, `over the horizon: ${top.summon.value.decoy * top.summon.value.turns}`)
	near(top.summon.value.total, top.summon.value.turns * top.summon.value.perTurn)
	assert.equal(topSummon(summonBeam(15).run).summon.value.decoy, 0, "nothing exposed: no decoy")
})

// Fiche 124, commit 3 (garde) : deux enchaînements sur le même état, puce prête (recharge 4) ; l'un invoque au tour 1, l'autre au tour 2. Le
// premier valait déjà plus (poids du tour 1) ; il vaut maintenant aussi sa prochaine invocation plus tôt : prête au tour 5 au lieu du tour 6,
// au poids du 3e tour (0,4) × la probabilité mesurée que le combat dure encore 4 tours (0,76) plutôt que 5 (0,71). Un enchaînement qui
// n'invoque pas garde sa puce prête au tour 4 (0,82). Même valeur d'invocation future pour tous (état du tour réel).
test("resummon (fiche 124): summoning on turn 1 is worth more than on turn 2, also by its next summon, earlier", () => {
	const { run } = summonBeam(15, { me: [0, 0], enemies: [[24, 1, 1000]], width: 30, mover: stayStill })
	const firstSummon = (node) => node.steps.findIndex((step) => step.summon !== null)
	const [early, late, none] = [0, 1, -1].map((at) => run.result.beam.find((node) => node.steps.length === 3 && firstSummon(node) === at))
	assert.ok(early !== undefined && late !== undefined && none !== undefined, run.result.beam.map((node) => node.key).join(" | "))
	assert.ok(early.score > late.score, `summon on turn 1 (${early.score}) > on turn 2 (${late.score})`)
	const value = early.nextSummon / (TURN_WEIGHTS[2] * FIGHT_ONGOING[4])
	assert.ok(value > 0, "the next summon is credited")
	near(late.nextSummon, TURN_WEIGHTS[2] * FIGHT_ONGOING[5] * value, "summoned on turn 2: ready one turn later")
	near(none.nextSummon, TURN_WEIGHTS[2] * FIGHT_ONGOING[3] * value, "no summon: ready on the first turn after the chain")
	assert.ok(early.nextSummon > late.nextSummon)
})

// Fiche 125 : une puce d'invocation « une fois par combat » déjà lancée au tour réel (recharge courante 65, moteur : MAX_TURNS + 2 moins
// les tours écoulés) ne revient pas avant la fin du combat : aucun crédit de prochaine invocation. Avant : prête au tour 65 + 3, créditée au
// poids du 3e tour × la dernière probabilité de durée (0,4 × 0,29). Lancée dans l'enchaînement : aucun crédit non plus.
test("resummon (fiche 125): a once-per-fight summon chip already used, or used in the chain, gets no next-summon credit", () => {
	const used = summonBeam(15, { chips: [{ ...punyBulb(bulbKit()), cooldown: -1, currentCooldown: 65 }], me: [0, 0], enemies: [[24, 1, 1000]], mover: stayStill })
	assert.ok(used.run.result.beam.length > 0)
	for (const node of used.run.result.beam) assert.equal(node.nextSummon ?? 0, 0, node.key)
	const fresh = summonBeam(15, { chips: [{ ...punyBulb(bulbKit()), cooldown: -1 }], me: [0, 0], enemies: [[24, 1, 1000]], width: 30, mover: stayStill })
	const summoned = fresh.run.result.beam.filter((node) => node.steps.some((step) => step.summon !== null))
	assert.ok(summoned.length > 0, "a sequence summons")
	for (const node of summoned) assert.equal(node.nextSummon ?? 0, 0, node.key)
	assert.ok(fresh.run.result.beam.some((node) => (node.nextSummon ?? 0) > 0), "a sequence that keeps the chip is credited")
})

// (d) Rendements décroissants (fiche 133, réécrit : avant, un 2e bulbe ne comptait ni soin ni protéine, il restait le caillou ; J4 à J6, 55
// bulbes suivants prévus à 7,7 points ont soigné Kassbi de 83 PV en moyenne) : son soin vaut le besoin que le bulbe vivant laisse, sa
// protéine les tours que la sienne ne couvre pas.
test("summon value (fiche 133): with a bulb already alive, the second candidate heals what it leaves; its protein waits for a free turn", () => {
	const first = topSummon(summonBeam(15, { life: 200 }).run).summon.value
	const top = topSummon(summonBeam(15, { life: 200, bulbs: [[20, [5, 4]]] }).run)
	const second = top.summon.value
	assert.ok(first.heal > 0 && first.boost > 0, "alone, the bulb heals and boosts")
	// 100 PV manquants : besoin 100 / N_eff = 31,8 par tour de bulbe ; le bulbe vivant en prend 0,48 × 29,72 = 14,3, il en reste 17,5.
	near(second.heal, 0.5 * BULB_BEHAVIOR.heal * (100 / effectiveBulbTurns() - BULB_BEHAVIOR.heal * BULB_BANDAGE))
	assert.ok(second.heal > 0 && second.heal < first.heal)
	assert.equal(top.summon.facts.bulbs.length, 1)
	assert.equal(second.boost, 0, "its protein is ready (cooldown read 0): it casts it on the same turn, then every 3 turns")
	near(second.pebble, PUNY_PEBBLE_USE * 18 * 1.16 * 1.0048, "no shield: the raw pebble, 18 x 1.16 x 1.0048")
	assert.ok(second.total < first.total)
	// Dans l'enchaînement : la puce d'invocation ne revient pas avant 4 tours, une seconde puce d'un autre bulbe voit le premier (invoqué
	// au tour 1, valorisé, non joué, lu prêt) : son soin vaut ce qui reste, sa protéine rien.
	const twice = summonBeam(1, { life: 200, depth: 2, chips: [punyBulb(bulbKit()), { ...punyBulb(bulbKit()), id: 74, name: "puny_bulb_2" }] })
	const chained = twice.run.result.beam.find((node) => node.steps.length === 2 && node.steps[0].summon !== null && node.steps[1].summon !== null)
	assert.ok(chained !== undefined, "a sequence summons twice")
	const [one, two] = chained.steps.map((step) => step.summon.value)
	assert.ok(one.heal > 0 && one.boost > 0)
	assert.ok(two.heal > 0 && two.heal < one.heal, `${two.heal} < ${one.heal}`)
	assert.equal(two.boost, 0)
	assert.equal(chained.state.bulbs.length, 2)
})

// Fiche 133, étape 4 : je perds environ 100 PV par tour (danger 200, perte attendue 0,5 × 200), un bulbe vivant : le bulbe suivant a un terme
// de soin, un bandage entier (100 − 14,2 = 85,8 restent). Avant : 0, le caillou seul (8,6 sur l'horizon).
test("summon value (fiche 133): I lose about 100 HP a turn with a bulb alive: the next bulb's heal term is a whole bandage", () => {
	const value = topSummon(summonBeam(15, { danger: () => 200, bulbs: [[20, [5, 4]]] }).run).summon.value
	near(value.heal, 0.5 * BULB_BEHAVIOR.heal * BULB_BANDAGE)
	assert.equal(value.decoy, 0, "the living bulb is already the decoy")
	assert.ok(value.total > effectiveBulbTurns() * PUNY_PEBBLE_USE * 18 * 1.16 * 1.0048, `${value.total}: more than its pebble`)
})

// Fiche 133, étape 4 : le caillou est net du bouclier de sa cible à chacun de ses tours (`pebblesOf`, boucliers du tour, fiche 118 ; un
// bouclier lu sans effet qui l'explique reste) : sous un bouclier absolu de 59, 0 (avant : 0,13 × 20,98 = 2,73 par tour de bulbe).
test("summon value (fiche 133): the pebble is net of its target's shield; under an absolute shield of 59 it is worth 0", () => {
	const shielded = [[10, 5, 1000, { absoluteShield: 59 }]]
	for (const bulbs of [[], [[20, [5, 4]]]]) {
		const top = topSummon(summonBeam(15, { life: 200, enemies: shielded, bulbs }).run)
		assert.equal(top.summon.value.pebble, 0, `${bulbs.length} bulb(s) alive`)
		assert.deepEqual(top.summon.facts.pebbles, [0, 0, 0, 0], "each of its 4 turns")
	}
	const plain = topSummon(summonBeam(15, { life: 200 }).run).summon.value
	const first = topSummon(summonBeam(15, { life: 200, enemies: shielded }).run).summon.value
	near(plain.pebble, PUNY_PEBBLE_USE * 18 * 1.16 * 1.0048, "no shield: unchanged")
	assert.deepEqual([first.heal, first.boost, first.decoy], [plain.heal, plain.boost, plain.decoy], "the other terms do not read the shield")
})

// Fiche 133 : la protéine d'un bulbe suivant lit la recharge de celle du bulbe vivant (`SimBulb.cooldowns`). Lancée récemment (recharge lue 3 :
// prête à son 3e tour, mes tours 3 et 4), la sienne couvre mes 2 prochains tours ; prête, rien. La prochaine invocation au-delà de l'horizon
// (`laterSummonValues`) a lieu à un tour où ces recharges ne sont pas connues : bulbe vivant lu prêt, la même quelle que soit la recharge lue.
test("summon value (fiche 133): the next bulb's protein reads the living bulb's cooldown; the next summon credit does not", () => {
	const at = (left) => {
		const w = world({ chips: [punyBulb(bulbKit())], strength: 160, life: 200 })
		w.me.level = 49
		w.me.summon = () => 1
		w.me.weapon = { ...gun(), features: [feature(1, 15, 15)] }
		w.me.weapons = [w.me.weapon]
		const bulb = bulbOnField(w, 20, [5, 4])
		for (const item of bulb.chips) if (item.name === "protein") item.currentCooldownOf = () => left
		Fight.getAllies = () => [w.me, bulb]
		return planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3, bulbProfile })
	}
	const [ready, cooling] = [0, 3].map(at)
	assert.equal(topSummon(ready).summon.value.boost, 0, "its protein is ready: it casts it on the same turn")
	assert.ok(topSummon(cooling).summon.value.boost > 0, "cast recently: mine covers my next 2 turns")
	assert.deepEqual(topSummon(cooling).summon.facts.bulbs.map((bulb) => bulb.ready), [2], "read 3 on my turn: ready on its 3rd turn")
	const credit = (result) => result.result.beam.filter((node) => node.steps.every((step) => step.summon === null)).map((node) => node.nextSummon ?? 0)
	assert.ok(credit(ready).length > 0 && credit(cooling).length > 0, "chains that keep the chip")
	near(Math.max(...credit(cooling)), Math.max(...credit(ready)), "the next summon reads the living bulb as ready")
})

// Fiche 133, garde : premier bulbe (aucun autre vivant), valeurs et enchaînement retenu relevés avant la fiche (build 3f53290) ; fiche 142 :
// soin du bulbe × 1,0048 de critique espéré, valeurs relevées de nouveau, enchaînement inchangé. Fiche 150 : sous un danger de 200, chaque tour
// mortel paie sa chance d'y mourir × (1 000 + excès) au lieu de 1 000 + excès : total relevé de nouveau (−1 074,4 → −733,9), valeur et
// enchaînement inchangés. Fiche 171 : caillou du bulbe chétif à 0,04 au lieu de 0,13, puis soin 0,75 au lieu de 0,48 : valeur et score relevés
// de nouveau, enchaînement inchangé. Fiche 176 : sous un danger de 200, mes PV des tours simulés 2 et 3 perdent 0,5 × 200 (perte attendue) au
// lieu de 0,8 × 200 : leurs tours mortels le sont moins ; total relevé de nouveau (−728,1 → −461,9), valeur et enchaînement inchangés. Fiche 178 :
// le tour 3, la correction de protéine qu'il relit et la prochaine invocation sont pesés par ma chance d'être en vie après le tour 2 mortel ;
// total relevé de nouveau (−461,9 → −383,6), valeur et enchaînement inchangés. Fiche 181 : les tours 2 et 3 jugent leur mort dans les deux
// mondes de la phase adverse d'avant : total relevé de nouveau (−383,6 → −385,1), valeur et enchaînement inchangés. Fiche 183 : la prochaine
// invocation au-delà de l'horizon (case inconnue) compte son caillou un tour plus tard (retard mesuré, `BULB_CONTACT_DELAY`) : total relevé de
// nouveau (183,65 → 183,48 ; −385,09 → −385,14), valeur et enchaînement inchangés. Courbe de mort recalée (18 décembre 2026) : sous un danger
// de 200, chaque tour mortel paie une chance plus basse ; total relevé de nouveau (−385,14 → −271,47), valeur et enchaînement inchangés.
test("summon value (fiche 133, guard): the first bulb keeps its value, the chain chosen is unchanged", () => {
	const at = (options) => {
		const { run, best } = summonBeam(15, options)
		return [topSummon(run).summon.value.total.toFixed(6), best.key, best.score.toFixed(6)]
	}
	assert.deepEqual(at({ life: 200 }), ["37.632752", "/131:131:2:0:0:0:S0@134/131:131:2:0x2:0:0/131:131:2:0x2:0:0", "183.475413"])
	assert.deepEqual(at({ danger: () => 200 }), ["55.844752", "/131:131:2:0:0:0:S0@134/131:131:2:0x2:0:0/131:131:2:0x2:0:0", "-271.474410"])
})

// Fiche 309 : un bulbe déjà vivant, ennemi immobile (0 PM) à 24 cases : la case d'invocation la plus proche en est à 21, le bulbe (3 PM,
// caillou à 5) ne l'atteint qu'à son 5e tour, au-delà de l'horizon : le candidat « invoquer » vaut 0 (avant : 3,1 × 2,73 = 8,6, combat
// 55129193 : un 8e bulbe à 15 cases valait 8,8, plus que rester). Au contact (monde par défaut, ennemi à 4 cases) : test (d), inchangé.
// Fiche 183 : hors de tir à l'invocation, le contact a un tour de retard mesuré (`BULB_CONTACT_DELAY`) : 1 + ⌈écart / vitesse⌉ (avant : sans).
test("summon value (fiche 309): with a bulb alive and the enemy out of the bulb's reach over the horizon, the candidate is worth 0", () => {
	const { run } = summonBeam(15, { me: [0, 0], enemies: [[24, 0, 1000, { mp: 0 }]], bulbs: [[20, [0, 1]]], depth: 1 })
	const top = topSummon(run)
	assert.ok(top !== undefined, "the summon is a candidate of turn 1")
	assert.deepEqual([top.summon.value.heal, top.summon.value.boost, top.summon.value.pebble, top.summon.value.total], [0, 0, 0, 0])
	const gap = (step) => Math.abs(24 - step.summon.cell.x) + Math.abs(0 - step.summon.cell.y) - 5 - 3
	assert.equal(top.summon.facts.bulbContact, 1 + Math.ceil(gap(top) / 3), `gap ${gap(top)} at 3 MP a turn, one turn of delay`)
	assert.ok(top.summon.facts.bulbContact >= 4, "beyond the horizon of 4 bulb turns")
	// Ennemi qui avance de 3 PM : l'écart se ferme de 6 par tour, le caillou compte à partir de ce tour (survies S(k) au-delà).
	const closer = topSummon(summonBeam(15, { me: [0, 0], enemies: [[24, 0, 1000]], bulbs: [[20, [0, 1]]], depth: 1 }).run)
	const contact = 1 + Math.ceil(gap(closer) / 6)
	assert.equal(closer.summon.facts.bulbContact, contact, `gap ${gap(closer)} at 3 + 3 MP a turn`)
	assert.ok(contact > 0 && contact < 4, `${contact}`)
	near(closer.summon.value.total, BULB_SURVIVAL.slice(contact, 4).reduce((sum, s) => sum + s, 0) * PUNY_PEBBLE_USE * 18 * 1.16 * 1.0048)
})

// (b) Protéine d'un bulbe sur moi : elle couvre 2 de mes tours (le moteur la fait tomber au début du tour du bulbe T + 2 : mes tours T + 1
// et T + 2 ; combats 55084891, 55084979). Avant : durée − 1 = 1 tour. Un bulbe mort ou absent ne donne rien.
// Fiche 109 : mes tirs de 40 (au lieu de 15) pour que le bulbe simulé choisisse encore la protéine : sur moi, pendant ma propre recherche,
// elle vaut le modèle de contact (0,33 × (0,88 + 0,63) × mon gain d'un tour) : 13,5 à 15 de dégâts par tir, 35,9 à 40, contre 21 pour
// son caillou (avant : le gain d'un tour, 27 à 15).
test("a bulb on the field: its protein on me lasts 2 of my turns (not 1); a dead bulb, or none, gives nothing", () => {
	const boostsAfterTurn = (bulbs) => summonBeam(40, { depth: 1, bulbs }).run.result.beam.map((node) => node.state.buffs.filter((buff) => buff.stat === "strength"))
	const alive = boostsAfterTurn([[20, [5, 4]]])
	assert.ok(alive.every((buffs) => buffs.length === 1 && buffs[0].value === 90 && buffs[0].turns === 2), JSON.stringify(alive))
	assert.deepEqual(boostsAfterTurn([[20, [5, 4], 0]]).flat(), [], "dead bulb")
	assert.deepEqual(boostsAfterTurn([]).flat(), [], "no bulb: the summon is valued, no boost is simulated")
	// Deux bulbes sur le terrain : une seule protéine (elle ne s'empile pas).
	assert.ok(boostsAfterTurn([[20, [5, 4]], [21, [5, 6]]]).every((buffs) => buffs.length === 1))
})

// --- un mort ne frappe plus : parts du danger par ennemi (`ThreatMap.breakdownAt`, `BeamEnv.partAt`) ---------------------------------
// Analyse d'un 2 contre 2 (tour 4 : Hachess blessé et achevable, Domingo à pleine vie) : le livre gardait sur ma case finale la part du
// danger d'un ennemi qu'il venait de tuer, et un ennemi mort (0 PV) menaçait encore aux tours simulés.
const finishable = (extra = {}) => world({ tp: 12, enemies: [[10, 5, 30], [10, 7, 1000]], threats: () => [[2, 100], [3, 50]], ...extra })
const bestOn = (steps, id) => steps.filter((step) => step.target?.enemy.id === id).sort((a, b) => b.score - a.score)[0]

test("kill without winning: the finished enemy's share of the danger leaves my final cell, so the beam finishes A instead of hitting B", () => {
	// A (#2, 30 PV, 3 tirs = 60 >= 1,1 x 30) menace chaque case de 100, B (#3, 1000 PV) de 50. Tuer A : 30 + 15 (prime) - 0,5 x 50 = 20 ;
	// frapper B : 60 - 0,5 x 150 = -15. Avant : A gardait sa part (45 - 75 = -30) et B l'emportait. Depuis la fiche 110, deux tirs
	// achèvent A (40 >= 33) et le 3e va sur B (suite au même pistolet) : 30 + 15 + 20 - 25 = 40 ; avant, la suite interdisait le
	// pistolet et le plan tirait 3 fois sur A (20). Fiche 193 : la prime de A (poireau qui n'est pas le dernier) prend la base mesurée,
	// 434 + 0,19 x 100 (sa part sur ma case) = 453 : 30 + 0,5 x 453 + 20 - 25 = 251,5 ; la part de A quitte toujours ma case finale.
	const w = finishable()
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	const chosen = run.result.best.steps[0]
	const rival = bestOn(run.trace.candidates, 3)
	assert.equal(chosen.target.enemy.id, 2, "A achevé")
	assert.ok(chosen.outcome.kills && !chosen.outcome.won)
	assert.deepEqual([chosen.danger, chosen.outcome.exposed], [50, 50], "seule la part de B reste sur la case finale")
	assert.deepEqual([names(run, chosen), chosen.follow?.target.enemy.id, chosen.follow?.combo.items.length], [["gun", "gun"], 3, 1])
	assert.deepEqual([chosen.score, rival.score], [251.5, -15])
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 1 })
	assert.deepEqual([plan.target.id, plan.danger], [2, 50], "danger du plan : celui retenu après la mise à mort")
})

test("simulated turns: an enemy at 0 PV no longer threatens, and the kill turn costs me only the survivor's share", () => {
	// B hors de portée au tour 1 (distance 16) : A est achevé au tour 1 dans tous les cas. Tour 2 : A mort ne compte plus (danger 50, pas 150) ;
	// limite du tour 2 = 300 - 0,713 x 50, mes PV dans le monde où B touche (fiche 181 ; avant : 300 - 0,5 x 50, perte attendue, fiche 176 ;
	// avant : 300 - 0,8 x 50, fiche 116 ; avant : 300 - 0,5 x 150). Test réécrit : même intention, seule la part du survivant compte.
	const w = finishable({ enemies: [[10, 5, 30], [22, 5, 1000]] })
	const [one, two] = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true }).result.best.steps
	assert.equal(one.target.enemy.id, 2)
	assert.equal(one.danger, 50)
	assert.equal(two.danger, 50, "A, mort au tour 1, ne menace plus au tour 2")
	assert.ok(Math.abs(two.limit - (300 - LOSS_HIT_SHARE * 50)) < 1e-9, `${two.limit}`)
})

/** Ordre de `betterStep` (`BookBeam.ts`) : non létal d'abord, score, danger, PT, PM. */
const byRank = (a, b) => Number(a.lethal) - Number(b.lethal) || b.score - a.score || a.danger - b.danger || a.tpUsed - b.tpUsed ||
	a.beforeMp + a.afterMp - b.beforeMp - b.afterMp

test("simulated turn with a dead enemy and a finishing shot: dangers without the dead, pruned scoring identical to the built steps", () => {
	// A (#2, 30 PV) menace les lignes y <= 5 (100) ; B (#3) 0 sur (3,5) et (4,4) (hors de portée de A), 10 en y <= 3, 30 en y >= 6, 20 ailleurs ;
	// C (#4) est mort dans l'état (0 PV) et menacerait partout de 80. 10 PT : 2 tirs (40) tuent A ; cure (4 PT) laisse 1 tir (20) qui ne le
	// tue plus : son danger reste celui d'avant la mise à mort. Achever A : (6,3) (danger 10) sur place, (3,5) ou (4,4) (danger 0) en repli ;
	// avec la part de A, le meilleur serait au sud (y >= 6, danger 30).
	const parts = (cell) => ({
		2: cell.y >= 6 ? 0 : 100, 3: (cell.x === 3 && cell.y === 5) || (cell.x === 4 && cell.y === 4) ? 0 : cell.y <= 3 ? 10 : cell.y >= 6 ? 30 : 20, 4: 80
	})
	for (const allowRetreat of [true, false]) for (const duel of [null, { accept: 2, riskScale: 0.5, beyond: 1 }]) {
		const w = world({ life: 150, chips: [cure()], enemies: [[10, 5, 30], [10, 7, 1000], [12, 5, 1000]] })
		const catalog = catalogFor(w.me)
		const toZone = (cells) => ({ cells, byKey: new Map(cells.map((entry, i) => [entry.cell.x * 4096 + entry.cell.y, i])) })
		const env = () => {
			const budget = new BookBudget()
			budget.link(catalog.book)
			return {
				me: w.me, catalog, objective: objectiveOf(w.profile.weights), budget, rootMpGain: 0, mover: stayStill, allowRetreat, summon: null, duel,
				meter: { candidates: 0, retreat: 0, support: 0, summon: 0, lineOfSight: 0 },
				zone: (state, k, mp) => toZone([...computeReachableCells({ id: w.me.id, cell: state.cell }, mp, 1 + k).entries()]),
				dangerAt: (cell) => Object.values(parts(cell)).reduce((sum, value) => sum + value, 0), partAt: (cell, id) => parts(cell)[id] ?? 0,
				lineOfSight: () => true, aim: () => 0, supportAllowed: () => ({ heal: true, shield: true })
			}
		}
		const state = {
			cell: w.me.cell, life: 150, tp: 10, mp: 3, cooldowns: catalog.chips.map(() => 0), buffs: [], shields: [], bulbs: [],
			enemies: w.foes.map((enemy, i) => ({ enemy, cell: enemy.cell, life: i === 2 ? 0 : enemy.life })),
			held: catalog.book.items.findIndex((item) => item.ref === w.me.weapon)
		}
		const full = []
		const pruned = []
		expandTurn(env(), state, 1, full)
		expandTurn(env(), state, 1, pruned, 5)
		const label = `retreat ${allowRetreat}, ${duel === null ? "no duel" : "duel"}`
		for (const step of full) {
			const share = parts(step.finalCell)
			const finished = step.target?.enemy.id === 2 && step.outcome.kills
			assert.equal(step.danger, (finished ? 0 : share[2]) + share[3], `${label}: ${step.key}`)
		}
		assert.ok(full.some((step) => step.target?.enemy.id === 2 && !step.outcome.kills && step.supports.length > 0), `${label}: cure + 1 shot on A`)
		// Groupe qui achève A. Fiche 188 : au tour simulé, sa mise à mort sûre vaut c_1 (`win`) ; rang et repli se lisent dans le monde raté
		// (lecture prudente), avec la part de A : il tire du sud (y >= 6, danger 30), où A ne menace pas. Avant (mort sûre), sans la part de A :
		// (6,3) (danger 10), ou (3,5) et (4,4) (danger 0) en repli, à 100 de A.
		const finisher = full.filter((step) => step.target?.enemy.id === 2 && step.win !== undefined).sort(byRank)[0]
		assert.deepEqual([finisher.win.chance, finisher.danger, parts(finisher.finalCell)[2]], [KILL_CERTAINTY[1], 30, 0], label)
		const top = (sink) => selectTop(sink, 5, byRank).map((step) => [step.key, step.score, step.danger, step.lethal])
		assert.deepEqual(top(pruned), top(full), `${label}: pruned scoring = built steps`)
	}
})

// Fusion des fiches 149 et 121, avec un reste de danger sans coups connus (coffre) : le soigneur que mon tir blesse garde sa part et ses coups
// de la carte ; le reste garde sa borne. Notation sans étape = étapes construites.
test("healer hit under my absolute shield (fusion 149 + 121): its map part keeps its own hits, the rest keeps its bound; pruned = built", () => {
	// Case : soigneur #2 (1000 / 1000 PV) 60 = 3 coups de 20 ; 30 sans coups (coffre) ; bouclier absolu 15. Mon tir (2 x 20) le blesse : danger
	// 90 ; exposé 3 x 5 + borne du reste (30 - 15) = 30 (avant, fiche 209 : 70 et 25, sa part à PT réduits).
	const w = world({ enemies: [[10, 5, 1000]] })
	const catalog = catalogFor(w.me)
	for (const allowRetreat of [true, false]) {
		const env = () => {
			const budget = new BookBudget()
			budget.link(catalog.book)
			return {
				me: w.me, catalog, objective: objectiveOf(w.profile.weights), budget, rootMpGain: 0, mover: stayStill, allowRetreat, summon: null, duel: null,
				meter: { candidates: 0, retreat: 0, support: 0, summon: 0, lineOfSight: 0 },
				zone: (state, k, mp) => {
					const cells = [...computeReachableCells({ id: w.me.id, cell: state.cell }, mp, 1 + k).entries()]
					return { cells, byKey: new Map(cells.map((entry, i) => [entry.cell.x * 4096 + entry.cell.y, i])) }
				},
				dangerAt: () => 90, partAt: (cell, id) => id === 2 ? 60 : 0, partsAt: () => [{ enemyId: 2, damage: 60, hits: [{ amount: 20, count: 3, shielded: true }] }],
				heals: new Map([[2, steadyHeal(30)]]), lineOfSight: () => true, aim: () => 0, supportAllowed: () => ({ heal: true, shield: true })
			}
		}
		const state = {
			cell: w.me.cell, life: 300, tp: 10, mp: 3, cooldowns: catalog.chips.map(() => 0), buffs: [], shields: [{ absolute: 15, relative: 0, turns: 2 }],
			bulbs: [], enemies: w.foes.map((enemy) => ({ enemy, cell: enemy.cell, life: enemy.life })),
			held: catalog.book.items.findIndex((item) => item.ref === w.me.weapon)
		}
		const full = []
		const pruned = []
		expandTurn(env(), state, 1, full)
		expandTurn(env(), state, 1, pruned, 5)
		const label = `retreat ${allowRetreat}`
		const shots = full.filter((step) => step.combo.items.length > 0)
		assert.ok(shots.length > 0, label)
		for (const step of shots) {
			assert.deepEqual([step.cellDanger, step.danger, step.outcome.exposed, step.outcome.shield], [90, 90, 30, 60], `${label}: ${step.key}`)
		}
		for (const step of full.filter((step) => step.combo.items.length === 0)) assert.deepEqual([step.danger, step.outcome.exposed], [90, 30], `${label}: ${step.key}`)
		const top = (sink) => selectTop(sink, 5, byRank).map((step) => [step.key, step.score, step.danger, step.lethal])
		assert.deepEqual(top(pruned), top(full), `${label}: pruned scoring = built steps`)
	}
})

// Repli (`bestRetreat`) : le danger de chaque case de la zone est celui que la boucle des candidats vient de calculer. Un appel à
// `dangerAt` par case de la zone, plus un par étape de repli construite (`stepOf` relit sa case finale) ; avant, chaque groupe raffiné
// le relisait pour chaque case atteinte. Fiche 158 : au tour joué, la lecture de la meilleure sortie lit le tour SUIVANT (k + 1 : sa zone et son danger), hors de
// ce compte ; un groupe peut verser deux étapes de repli (sa case de repli et sa case de meilleure sortie) : le compte est celui des étapes.
test("retreat: the danger of a zone cell is read once per expandTurn, not once per refined group", () => {
	// A (#2) menace de 100 et B (#3) de 20 ou 30 les cases de x >= 7 : un groupe tire de x >= 8 et recule vers x <= 6 (danger y).
	const parts = (cell) => ({ 2: cell.x >= 7 ? 100 : 0, 3: cell.x >= 7 ? (cell.y >= 6 ? 30 : 20) : cell.y })
	for (const keep of [undefined, 5]) for (const k of [0, 1]) {
		const w = world({ life: 150, mp: 8, chips: [cure(), { ...rock(0), maxRange: 3 }], enemies: [[11, 5, 30], [11, 7, 1000]] })
		w.me.weapon = { ...gun(), maxRange: 3 }
		w.me.weapons = [w.me.weapon]
		const catalog = catalogFor(w.me)
		const budget = new BookBudget()
		budget.link(catalog.book)
		let calls = 0
		let zoneSize = 0
		const env = {
			me: w.me, catalog, objective: objectiveOf(w.profile.weights), budget, rootMpGain: 0, mover: stayStill, allowRetreat: true, summon: null, duel: null,
			meter: { candidates: 0, retreat: 0, support: 0, summon: 0, lineOfSight: 0 },
			zone: (state, at, mp) => {
				const cells = [...computeReachableCells({ id: w.me.id, cell: state.cell }, mp, 1 + at).entries()]
				if (at === k) zoneSize = cells.length
				return { cells, byKey: new Map(cells.map((entry, i) => [entry.cell.x * 4096 + entry.cell.y, i])) }
			},
			dangerAt: (cell, at) => { if (at === k) calls++; return Object.values(parts(cell)).reduce((sum, value) => sum + value, 0) },
			partAt: (cell, id) => parts(cell)[id] ?? 0,
			lineOfSight: () => true, aim: () => 0, supportAllowed: () => ({ heal: true, shield: true })
		}
		const state = {
			cell: w.me.cell, life: 150, tp: 10, mp: 8, cooldowns: catalog.chips.map(() => 0), buffs: [], shields: [], bulbs: [],
			enemies: w.foes.map((enemy) => ({ enemy, cell: enemy.cell, life: enemy.life })), held: catalog.book.items.findIndex((item) => item.ref === w.me.weapon)
		}
		const sink = []
		expandTurn(env, state, k, sink, keep)
		// Étapes de repli : deux par groupe raffiné au plus (fiche 158), la seule source d'étapes qui quittent la case de tir sans soutien.
		const moved = sink.filter((step) => step.finalCell !== step.shotCell && step.supports.length === 0)
		const groups = new Set(moved.map((step) => step.group)).size
		const retreats = moved.length
		const label = `k ${k}, keep ${keep}`
		assert.ok(groups > 1, `${label}: several refined groups retreat (${groups})`)
		assert.ok(calls <= zoneSize + retreats, `${label}: ${calls} calls for ${zoneSize} zone cells and ${retreats} retreat steps`)
	}
})

test("summoned bulb after a kill: the enemy I just killed no longer makes its cells lethal", () => {
	// 14 PT : invocation (6) + 2 tirs (40 >= 1,1 x 30) achèvent A, qui menacerait chaque case de x >= 7 de 500 (plus que les PV du bulbe) ;
	// B : 10. A mort, ces cases ne sont plus mortelles : le bulbe se pose sur la case valide la plus proche de B.
	const w = world({ tp: 14, chips: [punyBulb(bulbKit())], enemies: [[10, 5, 30], [10, 7, 1000]], threats: (cell) => [[2, cell.x >= 7 ? 500 : 0], [3, 10]] })
	w.me.level = 49
	w.me.summon = () => 1
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, bulbProfile })
	const summoned = run.trace.candidates.filter((step) => step.summon !== null && step.target?.enemy.id === 2 && step.outcome.kills)
	assert.ok(summoned.length > 0, "A achevé avec une invocation")
	const reach = (cell) => Math.abs(cell.x - 10) + Math.abs(cell.y - 7)
	for (const step of summoned) {
		assert.equal(step.danger, 10, step.key)
		const from = step.finalCell
		const nearest = Math.min(...[...w.cells.values()].filter((cell) => {
			const d = Math.abs(cell.x - from.x) + Math.abs(cell.y - from.y)
			return d >= 1 && d <= 3 && cell.entity === null && cell.id !== from.id
		}).map(reach))
		assert.equal(reach(step.summon.cell), nearest, `${step.key}: the safe cell nearest to B`)
	}
})

test("summon with a follow-up (finish A, then hit B): the follow-up gives up its TP first, then disappears; A stays finished", () => {
	// A (#2, 30 PV) : rock (5 PT, 40 >= 1,1 x 30) l'achève ; suite : gun (4 PT, 20) sur B (#3). Invocation : 6 PT, prise d'abord à la suite.
	const summonsOn = (tp) => {
		const w = world({ tp, chips: [punyBulb(bulbKit()), rock()], enemies: [[10, 5, 30], [10, 7, 1000]], threats: () => [[2, 50], [3, 10]] })
		w.me.level = 49
		w.me.summon = () => 1
		const run = planBeam(w.me, w.context, w.profile, { depth: 1, bulbProfile })
		return { run, steps: run.trace.candidates.filter((step) => step.summon !== null && step.target?.enemy.id === 2 && step.outcome.kills) }
	}
	const rich = summonsOn(19)
	const followed = rich.steps.filter((step) => step.follow !== null)
	assert.ok(followed.length > 0, "summon kept with a follow-up")
	for (const step of followed) {
		assert.deepEqual([names(rich.run, step), names(rich.run, { combo: step.follow.combo }), step.tpUsed], [["rock"], ["gun", "gun"], 19], step.key)
	}
	// 11 PT : rock (5) + invocation (6), plus rien pour B : la suite disparaît, A reste achevé.
	const poor = summonsOn(11)
	assert.ok(poor.steps.length > 0 && poor.steps.every((step) => step.follow === null && step.tpUsed === 11))
})

// Cases d'invocation et pas d'un bulbe (`cellAt` du livre, par coordonnées) près du coin (0,0) : dans cette grille la case (x,0) a
// l'identifiant x, donc une table des cases connues par identifiant lue par `x * 4096 + y` rendrait (y,0) pour (0,y). Valeurs relevées
// avant la table par identifiant (fiche 104) : elles ne doivent pas changer. Fiche 307 (progrès en marche vers la zone de tir) : les deux
// derniers nœuds perdent 3 (tour 2 sans tir sur (0,6), la case simulée de l'ennemi, qui n'est pas une case de tir : progrès +3 → -1, × 1,25
// × 0,6) ; cases et ordre inchangés. Fiche 171 (caillou du bulbe chétif à 0,04 au lieu de 0,13) : valeurs relevées de nouveau, rangs 2 et 3,
// 4 et 5 échangés ; cases inchangées.
test("summon near the corner (1,1): the summon cells and the steps of my bulb are the cells read by coordinates", () => {
	const w = world({ me: [1, 1], chips: [punyBulb(bulbKit())], strength: 160, enemies: [[0, 9, 1000]] })
	w.me.level = 49
	w.me.summon = () => 1
	const field = [bulbOnField(w, 20, [0, 0])]
	Fight.getAllies = () => [w.me, ...field]
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, bulbProfile })
	const at = (cell) => `${cell.x},${cell.y}`
	const summons = [...new Set(run.trace.candidates.filter((step) => step.summon !== null).map((step) => `${at(step.finalCell)}>${at(step.summon.cell)}`))]
	// Fiche 124 : score sans le crédit de la prochaine invocation (`nextSummon`, nouveau terme) : les valeurs relevées restent celles d'avant.
	const beam = run.result.beam.map((node) => `${node.key} ${(node.score - (node.nextSummon ?? 0)).toFixed(3)} bulbs ${node.state.bulbs.map((bulb) => at(bulb.cell)).join(" ")}`)
	assert.deepEqual(summons, ["0,3>0,6", "0,2>0,5"], "final cell > summon cell")
	// Clés à signature en chaîne (fiche 121) : « 2 » (deux lancers de l'item 0) s'écrit « 0x2 », le combo vide « ».
	// Fiche 123 : la protéine que mon bulbe me pose après mon tour 2 couvre encore mon tour 3, au-delà de l'horizon : + 0,4 x 36 (+90 de
	// force sur mes deux tirs du tour 2) quand ce tour tire deux fois, + 0,4 x 18 avec un seul tir (invocation) ; rangs 2 à 5 relevés de nouveau.
	assert.deepEqual(beam, [
		"/75:75:2:0x2:0:0/75:75:2:0x2:0:0 214.988 bulbs 0,3",
		"/75:75:2:0x2:0:0/75:75:2:0:0:0:S0@125 167.369 bulbs 0,5 0,3",
		"/75:75:2:0:0:0:S0@150/75:75:2:0x2:0:0 165.623 bulbs 0,6 0,3",
		"/75:75:2:0x2:0:0/150:150:-::0:0:S0@125 117.419 bulbs 0,5 0,3",
		"/50:50:-::0:0:S0@125/50:50:2:0x2:0:0 116.123 bulbs 0,5 0,3"
	], "my bulb walks from (0,0) to (0,3) along x = 0")
})

// Rang de victoire (fiche 102). Le combat s'arrête dès qu'une seule équipe vit : une étape du tour joué qui tue le dernier ennemi à coup
// sûr (`outcome.won`) passe devant toute autre étape non mortelle, quel que soit le score. Avant, son nœud cessait d'accumuler pendant que
// les autres ajoutaient leurs tours 2 et 3 (cas a), ou un soin, une invocation ou un progrès du même tour valait plus qu'elle (cas b).

// (a) Conditions du combat 55084979, tour 12, dans un monde simplifié : dernier ennemi à 13 PV (200 max), soigneur immobile (soin simulé
// 31,5). Seule la puce de portée 10 l'atteint, en avançant de 2 cases dans un danger de 108. Avant : « avancer sans tirer, puis tuer
// 44,5 PV au tour 2 » valait 41,3 contre 19,5 (le soin simulé grossit la mise à mort promise).
const winSpark = () => chip(31, "spark", 3, 0, [feature(1, 20, 20)], { minRange: 0, maxRange: 10 })
const healerWorld = () => world({ me: [2, 5], chips: [winSpark()], enemies: [[14, 5, 13, { maxLife: 200 }]],
	danger: (cell) => Math.abs(cell.x - 14) + Math.abs(cell.y - 5) <= 10 ? 108 : 0 })
const healerOptions = { depth: 3, deepen: true, healOf: () => steadyHeal(31.5), advanceOf: () => 0 }

test("victory rank (a), enemy healer: the sure kill of the last enemy is played now, not delayed for a bigger kill at a simulated turn", () => {
	let w = healerWorld()
	const best = planBeam(w.me, w.context, w.profile, healerOptions).result.best
	assert.equal(best.steps[0].outcome.won, true)
	assert.equal(best.steps[0].lethal, false, "a winning turn exposes nothing, whatever the danger of its cell")
	w = healerWorld()
	const plan = planWithBook(w.me, w.context, w.profile, healerOptions)
	assert.equal(plan.usefulDamage, 13)
	assert.deepEqual(plan.chips.map((c) => c.name).slice(0, 1), ["spark"])
})

// (b) Invocation : dernier ennemi à 5 PV à 4 cases, 8 PT, bulbe prêt. Avant : « invoquer sans tirer » valait 30,6 contre 7,5, dès la profondeur 1.
// Depuis la fiche 108, intact, l'invocation ne vaut plus que les 5 PV restants (sous 7,5) ; blessé (100 / 300), son soin la remet devant la
// mise à mort par le score : le rang seul fait gagner le tir.
test("victory rank (b), summon ready: the winning shot is played, without the summon", () => {
	const summonWorld = (life = 100) => {
		const w = world({ tp: 8, life, chips: [punyBulb(bulbKit())], strength: 160, enemies: [[10, 5, 5, { maxLife: 300 }]] })
		w.me.level = 49
		w.me.summon = () => 1
		return w
	}
	let w = summonWorld(300)
	assert.ok(topSummon(planBeam(w.me, w.context, w.profile, { depth: 1, bulbProfile })).score <= 5 + 1e-9, "intact: the summon is worth the 5 HP left at most")
	w = summonWorld()
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, bulbProfile })
	const top = topSummon(run)
	assert.ok(top !== undefined && top.score > 7.5, "wounded, the summon without a shot is a candidate worth more than the kill (5 x 1.5)")
	const first = run.result.best.steps[0]
	assert.equal(first.outcome.won, true)
	assert.equal(first.summon, null)
	w = summonWorld()
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 1, bulbProfile })
	assert.deepEqual([plan.usefulDamage, plan.summon], [5, undefined])
})

// (b) Soin : poids de Poireautecteur (`selfHeal` 2), blessé à 120 / 218, bandage prêt, ennemi à 10 PV à portée, danger nul. Avant : trois
// tours de bandage passaient devant (102,0 contre 66,0 pour « bandage + tir gagnant » qui s'arrêtait au tour 1).
test("victory rank (b), heal valued 2: the turn played wins instead of healing for three turns", () => {
	const bandage = () => chip(3, "bandage", 2, 1, [feature(2, 23, 28)], { maxRange: 6 })
	const healWorld = () => {
		const w = world({ life: 120, chips: [bandage()], enemies: [[10, 5, 10, { maxLife: 300 }]] })
		w.me.maxLife = 218
		w.profile = new LeekProfile({ attack: 1, kill: 0.5, defense: 1, shield: 0, selfHeal: 2, allyHeal: 2, allyBoost: 0.5, progress: 1.25, survival: 1 })
		return w
	}
	let w = healWorld()
	const run = planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true })
	assert.equal(run.result.best.steps[0].outcome.won, true)
	w = healWorld()
	assert.equal(planWithBook(w.me, w.context, w.profile, { depth: 3, deepen: true }).usefulDamage, 10)
})

// Bulbes ennemis (fiche 122). Le moteur tue les invocations d'une entité qui meurt (`Entity.die`, « Kill summons ») : tuer le dernier
// poireau ennemi gagne, même si un de ses bulbes est une cible vivante de l'état. Monde du soin valorisé à 2 (ci-dessus) : poireau à 13 PV
// (un tir de 20 >= 1,1 x 13), bulbe de 90 PV à côté de lui. Avant : `won` voulait la mort de TOUS les vivants de l'état, bulbe compris.
const bulbWorld = (summonerOf) => {
	const bandage = () => chip(3, "bandage", 2, 1, [feature(2, 23, 28)], { maxRange: 6 })
	const w = world({ life: 120, chips: [bandage()], enemies: [[10, 5, 13, { maxLife: 300 }], [11, 5, 90, { maxLife: 90, summoned: true }]] })
	w.me.maxLife = 218
	w.profile = new LeekProfile({ attack: 1, kill: 0.5, defense: 1, shield: 0, selfHeal: 2, allyHeal: 2, allyBoost: 0.5, progress: 1.25, survival: 1 })
	w.foes[1].summoner = summonerOf(w.foes[0])
	// Invocation factice (`summoned: true`, pas un `Bulb`) : cible comme un bulbe qui m'a touché (`Targets.isSummon` lit `summoned`).
	w.context.hitMe = () => true
	return w
}

test("enemy bulbs: killing the last enemy leek wins, its bulb dies with it; the shot is played", () => {
	let w = bulbWorld((leek) => leek)
	const run = planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true })
	const first = run.result.best.steps[0]
	assert.equal(first.outcome.won, true)
	assert.equal(first.target.enemy.id, 2)
	assert.equal(run.result.skipped, "level 2: turn 1 wins the fight")
	w = bulbWorld((leek) => leek)
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 3, deepen: true })
	assert.deepEqual([plan.target.id, plan.usefulDamage], [2, 13])
})

test("enemy bulbs, guard: a bulb of another living summoner, or of an unknown one, keeps the fight going", () => {
	const other = { id: 9, name: "other", life: 500, summoned: false }
	for (const [label, summonerOf] of [["another summoner", () => other], ["unknown summoner", () => null], ["no summoner field", () => undefined]]) {
		const w = bulbWorld(summonerOf)
		const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
		assert.ok(run.trace.candidates.some((step) => step.target?.enemy.id === 2 && step.outcome.kills), `${label}: the leek can be killed`)
		assert.ok(run.trace.candidates.every((step) => !step.outcome.won), `${label}: no winning step`)
	}
})

test("enemy bulbs: the bulb of a leek killed without winning leaves the danger of the cell and the next simulated state", () => {
	// A (#2, 13 PV) et son bulbe (#3, 90 PV, part 50 sur toute case), B (#4, 1000 PV, part 10). Tuer A sans gagner retire aussi la part de
	// son bulbe ; au tour simulé suivant, le bulbe est mort. Suites (arme sur A, rock sur l'autre) : aucune ne vise le bulbe d'A après sa mort.
	const w = world({ tp: 12, chips: [rock()], enemies: [[10, 5, 13, { maxLife: 300 }], [11, 5, 90, { maxLife: 90, summoned: true }], [10, 7, 1000]],
		threats: () => [[2, 30], [3, 50], [4, 10]] })
	w.foes[1].summoner = w.foes[0]
	w.context.hitMe = () => true
	const run = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true })
	const killsA = run.trace.candidates.filter((step) => step.target?.enemy.id === 2 && step.outcome.kills && step.follow === null)
	assert.ok(killsA.length > 0)
	for (const step of killsA) assert.equal(step.danger, 10, step.key)
	assert.ok(run.trace.candidates.some((step) => step.target?.enemy.id === 2 && step.follow?.target.enemy.id === 4), "A then B is a candidate")
	assert.ok(run.trace.candidates.every((step) => !(step.target?.enemy.id === 2 && step.follow?.target.enemy.id === 3)), "no follow-up on A's bulb")
	const node = run.result.beam.find((n) => n.steps[0].target?.enemy.id === 2 && n.steps[0].outcome.kills)
	assert.ok(node !== undefined)
	assert.deepEqual(node.state.enemies.map((enemy) => [enemy.enemy.id, enemy.life > 0]), [[2, false], [3, false], [4, true]])
})

// Prudence : le rang lit `won` (mise à mort sûre : jet minimal, fiche 119), jamais une chance. Ennemi à 61 PV pour 61 de dégâts moyens (3 tirs
// de 15 à 25 et une puce de 1, portée 3 ; jet minimal 46) : mise à mort SANS certitude, à la chance P = 53,7 % (3 tirs seuls : 46,3 % ;
// `killprob.mjs`). Elle reste jugée par le score seul (P × 91,5 + (1 − P) × monde raté) : retenue quand elle est le meilleur plan, écartée
// quand sa case expose trop (danger 250 à 4 cases ou moins, sans repli après tir) pour les trois tirs à l'abri, qui tuent moins souvent.
// Avant (jet minimal seul) : la tentative valait 91,5 sur la moyenne, les trois tirs 60 sans chance de tuer.
test("victory rank, caution: a kill without certainty is not promoted, the score alone decides", () => {
	const one = () => chip(40, "one", 1, 5, [feature(1, 1, 1)], { maxRange: 3 })
	const first = (danger, depth) => {
		const w = world({ tp: 13, chips: [one()], enemies: [[10, 5, 61, { maxLife: 300 }]],
			danger: (cell) => Math.abs(cell.x - 10) + Math.abs(cell.y - 5) <= 4 ? danger : 0 })
		w.me.weapon.features = [feature(1, 15, 25)]
		w.profile.allowHiding = false
		const run = planBeam(w.me, w.context, w.profile, { depth, deepen: depth > 1 })
		assert.ok(run.trace.candidates.some((step) => step.win !== undefined && step.combo.items.length === 4 && step.danger === danger),
			"the kill with the chip is a candidate")
		assert.ok(run.trace.candidates.every((step) => !step.outcome.won), "no winning step")
		return run.result.best.steps[0]
	}
	const chanceNear = (step, expected, message) => assert.ok(Math.abs(step.win.chance - expected) < 0.03, `${message}: P ${step.win.chance} near ${expected}`)
	for (const depth of [1, 3]) {
		const safe = first(0, depth)
		assert.deepEqual([safe.combo.items.length, safe.outcome.won, safe.danger, safe.win?.score], [4, false, 0, 91.5], `depth ${depth}`)
		chanceNear(safe, 0.537, `depth ${depth}`)
		const exposed = first(250, depth)
		assert.deepEqual([exposed.combo.items.length, exposed.outcome.won, exposed.danger, exposed.win?.score], [3, false, 0, 91.5], `depth ${depth}`)
		chanceNear(exposed, 0.463, `depth ${depth}`)
	}
})

// Les deux tris des étapes du tour joué (niveau 1 complet, niveau 1 coupé par le budget) portent le rang. Ennemi à 4 PV à 13 cases, 7 PM :
// « avancer de 6 cases sans tirer » vaut 7,5, « avancer de 7 et gagner » 6. Largeur 1 : une seule étape passe le tri, celle qui gagne.
test("victory rank: both sorts of the played turn carry it (complete level 1, level 1 cut by the budget)", () => {
	const farWorld = () => world({ me: [3, 5], mp: 7, enemies: [[16, 5, 4, { maxLife: 300 }]] })
	let w = farWorld()
	const full = planBeam(w.me, w.context, w.profile, { depth: 1, width: 1 })
	assert.ok(full.trace.candidates.some((step) => step.outcome.damage === 0 && step.score > 6), "advancing without a shot is worth more than the kill (4 x 1.5)")
	assert.equal(full.result.cut, null)
	assert.equal(full.result.best.steps[0].outcome.won, true)
	w = farWorld()
	const cut = planBeam(w.me, w.context, w.profile, { depth: 1, width: 1, workLimit: full.work - 1 })
	assert.equal(cut.result.cut, "work limit")
	assert.equal(cut.result.best.steps[0].outcome.won, true, "cut level 1: the winning step already built is kept first")
})

// Avec le rang, un tour 1 gagnant en tête du niveau 1 ne peut plus être délogé par les niveaux suivants : ils ne sont pas ouverts.
test("victory rank: a winning turn 1 stops the search after level 1, with the reason; without one, the levels are opened as before", () => {
	let w = healerWorld()
	const won = planBeam(w.me, w.context, w.profile, healerOptions)
	assert.equal(won.result.depth, 1)
	assert.equal(won.result.levels.length, 1)
	assert.equal(won.result.skipped, "level 2: turn 1 wins the fight")
	assert.equal(won.result.best.steps.length, 1)
	// Même monde, ennemi à 100 PV (3 x 20 ne le tuent pas) : aucune étape gagnante, les trois niveaux sont ouverts.
	w = world({ me: [2, 5], chips: [winSpark()], enemies: [[14, 5, 100, { maxLife: 200 }]] })
	const open = planBeam(w.me, w.context, w.profile, healerOptions)
	assert.equal(open.result.depth, 3)
	assert.equal(open.result.skipped, null)
	assert.ok(open.work > won.work, "the stop saves the work of levels 2 and 3")
})

test("victory rank, journal: a winning step is marked `won` in the beam and chosen lines, the other steps are unchanged", async () => {
	const { getLogConfig, LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
	const { captureLines } = await import("./helpers/turn-world.mjs")
	const oldDebug = globalThis.Debug, previous = getLogConfig()
	const planning = new LogConfig(); planning.setAll(false).setEnabled(LOG_CONTEXT.PLANNING, true)
	try {
		initLeekLogging(planning)
		let w = healerWorld()
		const lines = captureLines(() => planWithBook(w.me, w.context, w.profile, healerOptions))
		const beam = lines.filter((line) => line.startsWith("[Book] beam "))
		assert.match(beam[0], /^\[Book\] beam 19\.5: \[\d+>\d+ spark\+spark\+spark dmg 13\.0 heal 0\.0 danger 0 s 19\.5 won\]$/, lines.join("\n"))
		assert.ok(beam.slice(1).some((line) => !line.includes(" won]")), "a step that does not win has no marker")
		assert.match(lines.find((line) => line.startsWith("[Book] chosen")), /^\[Book\] chosen: \[.* s 19\.5 won\]$/)
		assert.ok(lines.some((line) => line.startsWith("[Book] profile") && line.endsWith("skipped level 2: turn 1 wins the fight")), lines.join("\n"))
		w = world({ chips: [rock()] })
		const plain = captureLines(() => planWithBook(w.me, w.context, w.profile, { depth: 1 }))
		assert.ok(plain.some((line) => line.startsWith("[Book] chosen: [")))
		assert.ok(plain.every((line) => !line.includes(" won]")), "no winning step against 1000 PV")
	} finally {
		globalThis.Debug = oldDebug
		initLeekLogging(previous)
	}
})

// Repris de tests/book-focus.test.mjs (retiré avec l'option `focus`, fiche 302) : la ligne du soin ennemi simulé nomme chaque ennemi de l'état.
test("journal: enemy heal per simulated turn names every enemy of the state", async () => {
	const { getLogConfig, LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
	const { captureLines } = await import("./helpers/turn-world.mjs")
	const oldDebug = globalThis.Debug, previous = getLogConfig()
	const planning = new LogConfig(); planning.setAll(false).setEnabled(LOG_CONTEXT.PLANNING, true)
	try {
		initLeekLogging(planning)
		const w = world({ enemies: [[10, 5, 81], [10, 7, 400]] })
		const lines = captureLines(() => planBeam(w.me, w.context, w.profile, { depth: 1, healOf: () => steadyHeal(10) }))
		assert.ok(lines.includes("[Book] enemy heal per simulated turn: enemy0 #2 10.0 x1.00 (0 phases), enemy1 #3 10.0 x1.00 (0 phases)"), lines.join("\n"))
	} finally {
		globalThis.Debug = oldDebug
		initLeekLogging(previous)
	}
})

// Fiche 116 : après « [Book] chosen », la part du danger de chaque ennemi sur la case finale du plan retenu (poireau ou invocation,
// `Entity.summoned`), puis le danger retenu, l'exposition et (passe 2) la perte attendue, ici à la fraction de l'objectif (0,5 × 75,25) : relevé
// de la perte prévue contre la perte subie. « [Book] chosen » ne change pas.
test("journal: the danger of each enemy on the chosen final cell, leek or summon, sums to its danger; the chosen line is unchanged", async () => {
	const { getLogConfig, LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
	const { captureLines } = await import("./helpers/turn-world.mjs")
	const oldDebug = globalThis.Debug, previous = getLogConfig()
	const planning = new LogConfig(); planning.setAll(false).setEnabled(LOG_CONTEXT.PLANNING, true)
	try {
		initLeekLogging(planning)
		const w = world({ mp: 0, chips: [rock()], enemies: [[10, 5, 1000], [12, 5, 900, { summoned: true }]], threats: () => [[2, 60.25], [3, 15]] })
		const lines = captureLines(() => planWithBook(w.me, w.context, w.profile, { depth: 1 }))
		const chosen = lines.findIndex((line) => line.startsWith("[Book] chosen"))
		assert.match(lines[chosen], /^\[Book\] chosen: \[131>131 [a-z+]+ dmg [\d.]+ heal 0\.0 danger 75\.25 s [-\d.]+\]$/, lines.join("\n"))
		assert.equal(lines[chosen + 1], "[Book] danger by enemy at 131: enemy0 #2 leek 60.3, enemy1 #3 summon 15.0; danger 75.3, exposed 75.3, loss 37.6")
		assert.equal(lines.filter((line) => line.startsWith("[Book] chosen")).length, 1, "a single chosen line")
	} finally {
		globalThis.Debug = oldDebug
		initLeekLogging(previous)
	}
})

// Fiche 114, commit 1 : au tour suivant du même poireau, le danger que le faisceau prévoyait pour la case finale du tour 2 simulé de
// l'enchaînement retenu est relu sur la carte du tour (même case) : une ligne, aucune au premier tour, aucune pour un plan qu'un chef
// calcule pour un allié (l'entité qui joue n'est pas celle du plan), « inconnu » si la case n'est pas sur la carte.
test("journal: the turn-2 danger forecast of the chosen chain is read again at the next turn of the same leek, never for an ally plan", async () => {
	const { getLogConfig, LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
	const { captureLines } = await import("./helpers/turn-world.mjs")
	const oldDebug = globalThis.Debug, previous = getLogConfig()
	const planning = new LogConfig(); planning.setAll(false).setEnabled(LOG_CONTEXT.PLANNING, true)
	const options = { depth: 2, deepen: true }
	const forecastLines = (lines) => lines.filter((line) => line.startsWith("[Book] turn-2 forecast"))
	try {
		initLeekLogging(planning)
		// Plan qu'un chef calcule pour un allié : un autre poireau joue (`Fight.me`), rien n'est relu ni gardé.
		let w = world({ turn: 10, chips: [rock()], danger: (cell) => cell.x })
		globalThis.Fight.me = { id: 99 }
		assert.deepEqual(forecastLines(captureLines(() => planWithBook(w.me, w.context, w.profile, options))), [])
		// Tour 11 de ce poireau : aucune prévision du tour 10 (le plan était celui d'un allié).
		w = world({ turn: 11, chips: [rock()], danger: (cell) => cell.x })
		const run = planBeam(w.me, w.context, w.profile, options)
		const [first, second] = run.result.best.steps
		assert.ok(second !== undefined, "a chain of two turns")
		w = world({ turn: 11, chips: [rock()], danger: (cell) => cell.x })
		assert.deepEqual(forecastLines(captureLines(() => planWithBook(w.me, w.context, w.profile, options))), [])
		// Tour 12 : j'ai joué le tour 1 du plan ; la case finale de son tour 2 est relue sur la carte du tour 12.
		w = world({ turn: 12, me: [first.finalCell.x, first.finalCell.y], chips: [rock()], danger: (cell) => 7 + cell.x })
		const actual = w.context.threat.dangerAt(second.finalCell)
		assert.ok(actual !== null, "the turn-2 cell is on the map of turn 12")
		const error = actual - second.danger
		const lines = captureLines(() => planWithBook(w.me, w.context, w.profile, options))
		assert.deepEqual(forecastLines(lines), [`[Book] turn-2 forecast of turn 11 at cell ${second.finalCell.id}: predicted ${second.danger.toFixed(1)}, ` +
			`actual ${actual.toFixed(1)}, error ${error >= 0 ? "+" : ""}${error.toFixed(1)} (chests in both; enemies the chain kills by then: none)`], lines.join("\n"))
		// Tour 13, loin de la case prévue au tour 12 : elle n'est pas sur la carte, aucune valeur inventée.
		w = world({ turn: 13, me: [20, 5], chips: [rock()], enemies: [[10, 5, 1000]] })
		assert.match(forecastLines(captureLines(() => planWithBook(w.me, w.context, w.profile, options)))[0] ?? "",
			/^\[Book\] turn-2 forecast of turn 12 at cell \d+: predicted [\d.]+, actual unknown \(cell not on this turn's map\) /)
		// Tour 15 : la prévision du tour 13 n'est pas celle du tour précédent, elle n'est pas relue.
		w = world({ turn: 15, chips: [rock()] })
		assert.deepEqual(forecastLines(captureLines(() => planWithBook(w.me, w.context, w.profile, options))), [])
	} finally {
		globalThis.Debug = oldDebug
		initLeekLogging(previous)
	}
})

// Départage des étapes gagnantes (fiche 103) : celle dont le jet MINIMAL tue passe devant (puis le moindre danger, la plus grande marge
// moyenne, le moins de PM). Avant : le moins de PT. Fiche 119 : une étape ne gagne plus que si son jet minimal tue (la marge 1,1 x PV sur la
// moyenne ne vaut qu'à défaut d'un jet minimal connu : poison, soin rendu à la cible) ; une mise à mort en moyenne seulement ne gagne plus.
// Rejeu du combat 55082496, tour 12 : Kassbi à 327 PV, force 160, 10 PT ; magnum (5 PT, 25 à 40, 2 tirs, portée 1 à 8) ; protéine prête
// (3 PT, +80 à 100 de force) ; flash en recharge ; dernier ennemi à 100 PV à 6 cases ; danger 273,79 partout. « magnum + protéine »
// (8 PT, jet minimal 25 x 3,5 = 87,5, soit 88) était retenu devant « magnum + magnum » (10 PT, jet minimal 2 x 25 x 2,6 = 130), à la même
// note 150 ; l'ennemi a survécu à 10 PV. Avant la fiche 119, les deux gagnaient (113,75 >= 110) ; depuis, seule « magnum + magnum », et
// « magnum + protéine » vaut sa chance de tuer (77 %).
const magnum = () => ({ id: 47, name: "magnum", cost: 5, minRange: 1, maxRange: 8, needsLos: false, launchType: 7, maxUses: 2, area: 1, features: [feature(1, 25, 40)] })
const replayWorld = (chips = []) => {
	const w = world({ life: 327, strength: 160, tp: 10, enemies: [[12, 5, 100, { maxLife: 300 }]], danger: () => 273.79,
		chips: [chip(11, "protein", 3, 4, [feature(3, 80, 100, 2)]), chip(20, "flash", 3, 1, [feature(1, 32, 35)], { currentCooldown: 1 }), ...chips] })
	const weapon = magnum()
	w.me.weapon = weapon
	w.me.weapons = [weapon]
	w.me.maxLife = 327
	return w
}
const firstOf = (run) => {
	const step = run.result.best.steps[0]
	return { names: names(run, step), boosts: step.boosts.map((b) => b.chip.name), supports: step.supports.map((s) => s.chip.name), won: step.outcome.won }
}

test("winning steps tie-break, replay of 55082496 T12: the combo whose minimal roll kills (magnum + magnum) is kept", () => {
	let w = replayWorld()
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	const boosted = run.trace.candidates.find((step) => step.win !== undefined && step.boosts.length === 1 && step.combo.items.length === 1)
	assert.ok(boosted !== undefined && boosted.tpUsed === 8, "magnum + protein kills on average, 8 PT")
	assert.deepEqual([boosted.outcome.won, boosted.certain], [false, false], "minimal roll 88 < 100 PV: not a win (fiche 119)")
	assert.ok(Math.abs(boosted.win.chance - 0.7715) < 0.03, `its chance: ${boosted.win.chance} near 77,15 % (killprob.mjs)`)
	assert.deepEqual(firstOf(run), { names: ["magnum", "magnum"], boosts: [], supports: [], won: true })
	assert.deepEqual([run.result.best.steps[0].certain, run.result.best.steps[0].score], [true, 150], "minimal roll 130 >= 100 PV, same note")
	w = replayWorld()
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 3, deepen: true })
	assert.deepEqual([plan.weaponShots, plan.boost?.chips?.length ?? 0], [2, 0], "two shots, no boost")
})

// Fiche 204 (ajout du 30 novembre) : la carte ne compte d'un poison que le tick qui tombe avant mon prochain tour ; ses ticks suivants
// (`EnemyThreat.later`) sont retirés de mes PV simulés au tour où ils tombent, comme le danger exposé : à la fraction de la perte attendue
// (fiche 176, ici celle de l'objectif, `DAMAGE_TAKEN_FRACTION` ; avant : × 0,8, perte s'il tire, fiche 116).
test("poison ticks after the first one are taken from my simulated life at the turn they fall", () => {
	const lifeAfter = (later) => {
		const w = world({ enemies: [[10, 5, 1000]], threats: () => [[2, 40]] })
		if (later !== null) for (const entry of w.context.threat.entries()) for (const part of entry.breakdown) part.later = later
		return planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true }).result.best.state.life
	}
	const hit = (value) => DAMAGE_TAKEN_FRACTION * value
	assert.equal(lifeAfter(null), 300 - hit(40) - hit(40), "deux phases adverses à 0,5 × 40")
	assert.equal(lifeAfter([30]), 300 - hit(40) - hit(40) - hit(30), "2e tick du poison de la 1re phase, au début de mon 3e tour : 0,5 × 30")
	assert.equal(lifeAfter([30, 30]), 300 - hit(40) - hit(40) - hit(30), "3e tick : au-delà des tours simulés")
})

test("nextPoison: one tick per turn; the poison of a dead caster, or of one killed by my turn, stops (engine Entity.die)", () => {
	const fresh = [{ enemyId: 2, later: [30, 20] }, { enemyId: 3, later: [5] }]
	const first = nextPoison([], fresh, [])
	assert.deepEqual(first, { due: 0, pending: [{ enemyId: 2, ticks: [30, 20] }, { enemyId: 3, ticks: [5] }] }, "1er tick déjà dans le danger")
	assert.deepEqual(nextPoison(first.pending, [], []), { due: 35, pending: [{ enemyId: 2, ticks: [20] }] })
	assert.deepEqual(nextPoison(first.pending, [], [2]), { due: 5, pending: [] }, "lanceur #2 tué par mon tour : son poison est retiré")
	assert.deepEqual(nextPoison([], fresh, [3]), { due: 0, pending: [{ enemyId: 2, ticks: [30, 20] }] }, "#3 tué avant sa phase : il ne frappe pas")
})

// Même monde, cible vulnérable (bouclier absolu −25, fiche 204) : le jet minimal de « magnum + protéine » gagne 25 par coup,
// 25 x 3,5 + 25 = 112,5, soit 113 >= 100 PV : certain. Avant : bouclier négatif ramené à 0, jet minimal 88, non certain.
test("minimal roll reads a negative shield of the target: each hit gains it", () => {
	const w = replayWorld()
	w.foes[0].absoluteShield = -25
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	const boosted = run.trace.candidates.find((step) => step.outcome.won && step.boosts.length === 1 && step.combo.items.length === 1)
	assert.ok(boosted !== undefined, "magnum + protein wins on average")
	assert.equal(boosted.certain, true, "minimal roll 113 >= 100 PV")
})

// Même monde, puce de soin à 2 PT et 27 PV manquants : « magnum + protéine + soin » (10 PT) tue aussi en moyenne ; avant la fiche 119, elle
// gagnait à une note plus haute (160 contre 150, crédit du soin). Elle ne gagne plus (jet minimal 88) ; magnum + magnum reste retenu, au tri
// des étapes comme au classement des nœuds (`selectNodes`).
test("winning steps tie-break, with a heal: magnum + magnum stays ahead of magnum + protein + heal", () => {
	const heal = () => chip(13, "cure", 2, 2, [feature(2, 20, 20)])
	for (const depth of [1, 3]) {
		const w = replayWorld([heal()])
		w.me.life = 300
		const run = planBeam(w.me, w.context, w.profile, { depth, deepen: depth > 1 })
		const healed = run.trace.candidates.find((step) => step.win !== undefined && step.boosts.length === 1 && step.supports.length === 1)
		assert.ok(healed !== undefined && !healed.outcome.won, `depth ${depth}: magnum + protein + heal kills on average, not a win (fiche 119)`)
		assert.deepEqual(firstOf(run), { names: ["magnum", "magnum"], boosts: [], supports: [], won: true }, `depth ${depth}`)
	}
})

// Fiche 119 : une mise à mort est sûre quand le jet minimal du combo tue (`BeamKill.sureKill`, seul endroit de la règle). La marge sur la
// moyenne (`KILL_MARGIN`, 1,1 x PV) ne sert plus qu'à défaut d'un jet minimal connu (poison, soin rendu à la cible).
// (1) Moi à 100 PV sur 567, force 160, agilité 10, 3 PT, 2 PM ; flash (3 PT, 32 à 35, 1 à 10 cases en ligne). Dernier ennemi à 80 PV,
// aligné à 12 cases ; danger 150 à 10 cases ou moins de lui. Jet minimal 32 x 2,6 = 83,2, soit 83 >= 80 ; moyenne 87,4 < 1,1 x 80 = 88.
// Avant : « avancer de 2 et tuer » ne gagnait pas et payait sa case mortelle (−1 005 contre 1,3 pour rester loin) ; elle gagne.
const lineFlash = () => chip(6, "flash", 3, 1, [feature(1, 32, 35)], { minRange: 1, maxRange: 10, needsLos: true, launchType: 1 })
const flashWorld = () => world({ me: [2, 5], tp: 3, mp: 2, life: 100, maxLife: 567, strength: 160, agility: 10, chips: [lineFlash()],
	enemies: [[14, 5, 80, { maxLife: 300 }]], danger: (cell) => Math.abs(cell.x - 14) + Math.abs(cell.y - 5) <= 10 ? 150 : 0 })

test("sure kill (fiche 119): the minimal roll kills the last enemy under the 10 % margin, the step wins and exposes nothing", () => {
	let w = flashWorld()
	const run = planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true })
	const first = run.result.best.steps[0]
	assert.deepEqual([names(run, first), first.finalCell.x, first.outcome.won, first.certain, first.lethal], [["flash"], 4, true, true, false])
	w = flashWorld()
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 3, deepen: true })
	assert.deepEqual([plan.chips.map((c) => c.name), plan.usefulDamage], [["flash"], 80])
})

// (2) Force 160, trois étincelles (3 PT, 8 à 16) : moyenne 3 x 12 x 2,6 = 93,6 >= 1,1 x 85 = 93,5, jet minimal 3 x 21 = 63 < 85. Dernier
// ennemi à 85 PV, seul à menacer (100 sur toute case). Avant : l'étape gagnait sur la moyenne et n'exposait rien ; elle ne gagne plus, la
// part de la cible reste dans le danger de sa case (commit 2 : dans le monde où elle survit, `TurnStep.win`).
const threeSparks = (life, agility = 0) => {
	const spark = () => chip(18, "spark", 3, 0, [feature(1, 8, 16)], { maxRange: 10 })
	const w = world({ tp: 9, strength: 160, agility, chips: [spark()], enemies: [[10, 5, life, { maxLife: 300 }]], threats: () => [[2, 100]] })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	return run.trace.candidates.filter((step) => step.combo.items.length === 3 && names(run, step).every((n) => n === "spark"))
}

test("sure kill (fiche 119): a kill on average whose minimal roll does not kill is not a win, its exposure is counted", () => {
	const sparks = threeSparks(85)
	assert.ok(sparks.length > 0, "three sparks are a candidate")
	for (const step of sparks) {
		assert.deepEqual([step.win !== undefined, step.outcome.won, step.certain, step.lethal, step.outcome.exposed], [true, false, false, false, 100], step.key)
	}
})

// (3) Commit 2 : même monde, agilité 10 (critique à 1 %). La mise à mort vaut sa chance P (`BeamKill.oddsOf` : un jet uniforme par tir,
// critique x 1,3, arrondi) ; référence exacte (`refactoring/sondes/victoire/killprob.mjs`) : 80,4 %, tolérance 3 points (erreur de la
// méthode mesurée sur 4 491 combos : 0,09 point en moyenne, 5,1 au pire). Note = P x note gagnée (127,5 : les 85 PV et leur prime, sans
// exposition) + (1 − P) x note exposée (dégâts du monde raté, perte DAMAGE_TAKEN_FRACTION x 100). P = 1 dans le monde du test 1 (aucune
// chance portée) ; P = 0 quand le jet maximal, critique compris, ne tue pas (3 x round(16 x 2,6 x 1,3) = 162 : 163 PV).
test("kill chance (fiche 119): the step is worth P x the won world + (1 − P) x the exposed one; P = 1 if the minimal roll kills, 0 if the maximal does not", () => {
	const sparks = threeSparks(85, 10)
	assert.ok(sparks.length > 0, "three sparks are a candidate")
	for (const step of sparks) {
		assert.ok(step.win !== undefined && Math.abs(step.win.chance - 0.804) < 0.03, `${step.key}: P ${step.win?.chance} near 80,4 %`)
		assert.deepEqual([step.outcome.won, step.certain, step.outcome.exposed, step.win.score], [false, false, 100, 127.5], step.key)
		const exposed = step.outcome.damage - DAMAGE_TAKEN_FRACTION * step.outcome.exposed
		const mixed = step.win.chance * step.win.score + (1 - step.win.chance) * exposed
		assert.ok(Math.abs(step.score - mixed) < 1e-9, `${step.key}: ${step.score} = P x ${step.win.score} + (1 − P) x ${exposed}`)
	}
	const w = flashWorld()
	const sure = planBeam(w.me, w.context, w.profile, { depth: 1 }).result.best.steps[0]
	assert.deepEqual([sure.outcome.won, sure.certain, sure.win], [true, true, undefined], "test 1: P = 1")
	assert.ok(threeSparks(163, 10).every((step) => step.win === undefined && !step.outcome.kills), "163 PV: P = 0")
	assert.ok(threeSparks(162, 10).some((step) => step.win !== undefined), "162 PV: three critical maximal rolls kill")
})

// (4) Fiche 185 (décision de l'éleveur du 8 décembre) : même tir, mais la cible n'est plus le dernier ennemi (un second à 1 000 PV, loin).
// Parts du danger de chaque case : 100 pour la cible (#2), 50 pour l'autre (#3). Avant : l'étape comptait la mise à mort pour sûre dès que la
// moyenne tuait (prime entière, `kills`), sans ôter la part de la cible du danger de sa case : 85 + 42,5 − 0,5 × 150 = 52,5. Après : P × monde
// tué (85 PV et leur prime, seule la part de #3 exposée : 127,5 − 25) + (1 − P) × monde raté (dégâts du raté, sans prime, 150 exposés) ; rang
// et létalité du monde raté (danger 150). Fiche 193 : la prime du monde tué prend la base mesurée de #2, poireau qui n'est pas le dernier
// (434 + 0,19 × 100, sa part sur ma case = 453) : 85 + 0,5 × 453 = 311,5 au lieu de 127,5.
test("kill chance (fiche 185): an uncertain kill of an enemy that is not the last is worth P x the killed world + (1 − P) x the missed one", () => {
	const spark = () => chip(18, "spark", 3, 0, [feature(1, 8, 16)], { maxRange: 10 })
	const w = world({ tp: 9, strength: 160, agility: 10, chips: [spark()], enemies: [[10, 5, 85, { maxLife: 300 }], [24, 10, 1000]],
		threats: () => [[2, 100], [3, 50]] })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	const sparks = run.trace.candidates.filter((step) => step.target?.enemy.id === 2 && step.combo.items.length === 3 && names(run, step).every((n) => n === "spark"))
	assert.ok(sparks.length > 0, "three sparks on #2 are a candidate")
	for (const step of sparks) {
		assert.ok(step.win !== undefined && Math.abs(step.win.chance - 0.804) < 0.03, `${step.key}: P ${step.win?.chance} near 80,4 %`)
		assert.deepEqual([step.win.last, step.outcome.won, step.outcome.kills, step.outcome.exposed, step.danger, step.lethal, step.win.score],
			[false, false, false, 150, 150, false, 311.5], step.key)
		const killed = 311.5 - DAMAGE_TAKEN_FRACTION * 50
		const missed = step.outcome.damage - DAMAGE_TAKEN_FRACTION * step.outcome.exposed
		const mixed = step.win.chance * killed + (1 - step.win.chance) * missed
		assert.ok(Math.abs(step.score - mixed) < 1e-9, `${step.key}: ${step.score} = P x ${killed} + (1 − P) x ${missed}`)
	}
})

// (5) Fiche 185, P = 1 à l'arrondi près sans mort sûre (combat 55489064, tour 4 d'AIcoleek : laser + flash sur #5, `kill 1.00`) : le jet
// minimal ne tue pas, chaque point de la grille du jet (`BeamKill.oddsOf`, le plus bas à 1/16) tue ; le monde raté n'a aucun poids et
// `oddsFrom` réduit ses dégâts à leur part constante, 0. Avant : l'étape et son plan valaient 0 dégât (`dmg 0.0`), la vérification du laser
// (`BookToPlan.laserChecked`) écartait le plan pour un bilan nul et le tour passait au repli. Après : ses PV, comme l'état suivant
// (`missedLoss`). Ici deux étincelles (force 160, sans critique) sur 43 PV : jet minimal 2 x 21 = 42 ; grille : 22,1 + 20,8 >= 42,5.
test("kill chance (fiche 185): at P = 1 to the rounding, the missed world of an enemy that is not the last loses its HP, as the next state; the plan's useful damage reads them", () => {
	const spark = () => chip(18, "spark", 3, 0, [feature(1, 8, 16)], { maxRange: 10 })
	const sparkWorld = () => world({ tp: 6, strength: 160, chips: [spark()], enemies: [[10, 5, 43, { maxLife: 300 }], [24, 10, 1000]] })
	let w = sparkWorld()
	const run = planBeam(w.me, w.context, w.profile, { depth: 2 })
	const sparks = run.trace.candidates.filter((step) => step.target?.enemy.id === 2 && step.combo.items.length === 2 && names(run, step).every((n) => n === "spark"))
	assert.ok(sparks.length > 0, "two sparks on #2 are a candidate")
	for (const step of sparks) {
		assert.deepEqual([step.win?.chance, step.win?.last, step.win?.missed, step.outcome.damage, step.outcome.kills], [1, false, 43, 43, false], step.key)
	}
	w = sparkWorld()
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 2 })
	assert.deepEqual([plan.target.id, plan.chips.map((c) => c.name), plan.usefulDamage], [2, ["spark", "spark"], 43])
})

// (6) Fiche 187, borne exacte de la chance de tuer (remplace le seuil de la 186, `KILL_ODDS_FLOOR` : P non lue sous 0,5 × PV de dégâts
// moyens). Une puce de 0 à 100 dégâts sur un ennemi sous 45 de bouclier absolu : moyenne de la table 15,1, jet maximal 100 − 45 = 55 (× 1,3
// avec une chance de critique : 85). P se lit dès que le jet maximal tue, même sous la moitié des PV (40 PV : jet ≥ 84,5, 15,5 % ; avant :
// aucune) ; jamais quand il ne peut pas tuer (56 PV ; 86 avec le critique). La borne (`Combo.peak`) est le jet maximal lui-même : 55 et 85 PV
// se lisent encore.
test("kill chance (fiche 187): the chance is read whenever the highest roll kills, even under half the HP; never when it cannot kill", () => {
	const wide = () => chip(19, "wide", 3, 0, [feature(1, 0, 100)], { maxRange: 10 })
	const wideSteps = (life, agility = 0) => {
		const w = world({ tp: 3, agility, chips: [wide()], enemies: [[10, 5, life, { maxLife: 300, absoluteShield: 45 }]] })
		const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
		const steps = run.trace.candidates.filter((step) => step.target?.enemy.id === 2 && names(run, step).join() === "wide")
		assert.ok(steps.length > 0, `${life} HP: the wide chip on #2 is a candidate`)
		return steps
	}
	for (const step of wideSteps(40)) {
		assert.ok(step.outcome.damage < 0.5 * 40, `${step.key}: mean ${step.outcome.damage} under half of 40 HP`)
		assert.ok(Math.abs(step.win?.chance - 0.155) < 0.005, `${step.key}: chance ${step.win?.chance}`)
	}
	for (const [life, agility] of [[55, 0], [85, 100]]) {
		for (const step of wideSteps(life, agility)) assert.ok(step.win !== undefined && step.win.chance > 0, `${life} HP, agility ${agility}: ${step.key}`)
	}
	for (const [life, agility] of [[56, 0], [86, 100]]) {
		for (const step of wideSteps(life, agility)) assert.deepEqual([step.win, step.outcome.kills], [undefined, false], `${life} HP, agility ${agility}: ${step.key}`)
	}
})

// (7) Fiche 186, même tir sur le DERNIER ennemi (combat 55528886, tour 6 de Kassbi : laser + flash sur #2 à 125 PV, P = 1 à l'arrondi près
// sans mort sûre). Avant : la règle du (5) excluait le dernier ennemi, son monde raté gardait la part constante des dégâts (0) : l'étape et son
// plan valaient 0 dégât, la vérification du laser écartait le plan et le tour sautait pour invoquer. Après : ses PV, comme pour un autre
// ennemi ; l'état suivant le tient pour mort (enchaînement fini).
test("kill chance (fiche 186): at P = 1 to the rounding, the missed world of the last enemy loses its HP too; the plan's useful damage reads them", () => {
	const spark = () => chip(18, "spark", 3, 0, [feature(1, 8, 16)], { maxRange: 10 })
	const sparkWorld = () => world({ tp: 6, strength: 160, chips: [spark()], enemies: [[10, 5, 43, { maxLife: 300 }]] })
	let w = sparkWorld()
	const run = planBeam(w.me, w.context, w.profile, { depth: 2 })
	const sparks = run.trace.candidates.filter((step) => step.target?.enemy.id === 2 && step.combo.items.length === 2 && names(run, step).every((n) => n === "spark"))
	assert.ok(sparks.length > 0, "two sparks on #2 are a candidate")
	for (const step of sparks) {
		assert.deepEqual([step.win?.chance, step.win?.last, step.win?.missed, step.outcome.damage, step.outcome.won], [1, true, 43, 43, false], step.key)
	}
	w = sparkWorld()
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 2 })
	assert.deepEqual([plan.target.id, plan.chips.map((c) => c.name), plan.usefulDamage], [2, ["spark", "spark"], 43])
})

// (8) Fiche 188 : une mise à mort prévue au tour simulé k compte à c_k × P (sûre : c_k), c_k mesuré sur l'archive v15 à v39 (0,79 au 2e
// tour, 0,49 au 3e). Trois étincelles (force 160, agilité 10) sur #2 (un second ennemi à 1 000 PV, loin), le même état développé aux tours
// 0, 1 et 2 : 60 PV, jet minimal 63 (sûre) ; 85 PV, P = 80,4 % (incertaine). Monde de l'étape : le raté (ses PV perdus pour une sûre, comme
// l'état suivant). À mon dernier tour du combat (`env.end`), une sûre le reste (`endScore` lit l'issue).
test("kill certainty (fiche 188): at simulated turn k a kill is worth c_k x P, a sure kill c_k; sure on the played turn and on my last fight turn", () => {
	assert.deepEqual(KILL_CERTAINTY, [1, 0.79, 0.49])
	const spark = () => chip(18, "spark", 3, 0, [feature(1, 8, 16)], { maxRange: 10 })
	const sparksAt = (life, k, end) => {
		const w = world({ tp: 9, strength: 160, agility: 10, chips: [spark()], enemies: [[10, 5, life, { maxLife: 300 }], [24, 10, 1000]] })
		const catalog = catalogFor(w.me)
		const budget = new BookBudget()
		budget.link(catalog.book)
		const env = {
			me: w.me, catalog, objective: objectiveOf(w.profile.weights), budget, rootMpGain: 0, mover: stayStill, allowRetreat: false, summon: null, duel: null,
			meter: { candidates: 0, retreat: 0, support: 0, summon: 0, lineOfSight: 0 },
			zone: (state, at, mp) => {
				const cells = [...computeReachableCells({ id: w.me.id, cell: state.cell }, mp, 1 + at).entries()]
				return { cells, byKey: new Map(cells.map((entry, i) => [entry.cell.x * 4096 + entry.cell.y, i])) }
			},
			dangerAt: () => 0, partAt: () => 0, lineOfSight: () => true, aim: () => 0, supportAllowed: () => ({ heal: true, shield: true }),
			...(end === undefined ? {} : { end })
		}
		const state = {
			cell: w.me.cell, life: 300, tp: 9, mp: 3, cooldowns: catalog.chips.map(() => 0), buffs: [], shields: [], bulbs: [],
			enemies: w.foes.map((enemy) => ({ enemy, cell: enemy.cell, life: enemy.life })), held: catalog.book.items.findIndex((item) => item.ref === w.me.weapon)
		}
		const sink = []
		expandTurn(env, state, k, sink)
		const steps = sink.filter((step) => step.target?.enemy.id === 2 && step.follow === null && names({ catalog }, step).join() === "spark,spark,spark")
		assert.ok(steps.length > 0, `${life} HP, turn ${k}: three sparks on #2`)
		return steps
	}
	for (const step of sparksAt(60, 0)) assert.deepEqual([step.win, step.outcome.kills], [undefined, true], `played turn, sure: ${step.key}`)
	const [odds] = sparksAt(85, 0).map((step) => step.win.chance)
	assert.ok(Math.abs(odds - 0.804) < 0.03, `played turn: P ${odds}`)
	for (const k of [1, 2]) {
		for (const step of sparksAt(60, k)) {
			assert.deepEqual([step.win?.chance, step.win?.missed, step.win?.last, step.outcome.kills, step.outcome.damage], [KILL_CERTAINTY[k], 60, false, false, 60], `turn ${k}, sure: ${step.key}`)
		}
		for (const step of sparksAt(85, k)) assert.ok(Math.abs(step.win.chance - KILL_CERTAINTY[k] * odds) < 1e-12, `turn ${k}: ${step.win.chance} = c_k x ${odds}`)
	}
	for (const step of sparksAt(60, 1, { last: 1, before: new Set() })) assert.deepEqual([step.win, step.outcome.kills], [undefined, true], `my last turn: ${step.key}`)
})

// Fiche 185, crédit d'équipe (`BeamTeam.ts`) : une mise à mort vaut aussi ce que l'ennemi tué n'ôtera plus à mes poireaux alliés, au prix d'un
// de leurs PV (`allyHeal`, 0,5 au profil par défaut) × min(leurs PV, 0,123 × la part de l'ennemi sur leur case) à chacun de ses 3 tours
// suivants, pesés 1 + 0,6 + 0,4 (`laterWeight`) : 0,5 × 0,123 × 60 × 2 = 7,38 pour une part de 60. Deux invocations de 40 PV d'un poireau
// ennemi lointain (#2), à égale distance de moi : deux tirs d'arme (20) tuent chacune à coup sûr. Un poireau allié en (2, 5) : la case
// connue la plus proche de la sienne (3, 5 ; `nearestKnownOf`) porte la part 60 de l'invocation #3, aucune de #4 ; ma case n'a aucun danger.
const TEAM_CREDIT = 0.5 * 0.123 * 60 * (1 + 0.6 + 0.4)
const teamWorld = (ally) => {
	const w = world({ tp: 8, enemies: [[20, 5, 1000], [8, 4, 40, { maxLife: 40, summoned: true }], [8, 6, 40, { maxLife: 40, summoned: true }]],
		threats: (cell) => cell.x <= 4 ? [[3, 60]] : [] })
	for (const bulb of w.foes.slice(1)) bulb.summoner = w.foes[0]
	if (ally) {
		const mate = { id: 20, name: "ally", life: 500, maxLife: 500, cell: w.cells.get("2,5"), summoned: false }
		mate.cell.entity = mate
		Fight.getAllies = () => [w.me, mate]
	}
	w.context.hitMe = () => true
	return w
}
/** Meilleure mise à mort sûre de l'invocation `id` depuis ma case, deux tirs d'arme, sans suite. */
const killOf = (run, id) => run.trace.candidates
	.filter((step) => step.target?.enemy.id === id && step.follow === null && step.outcome.kills && step.finalCell.x === 6 && step.finalCell.y === 5)
	.reduce((best, step) => best === null || step.score > best.score ? step : best, null)

test("team credit (fiche 185): an invocation that threatens an ally is worth more to kill than one that threatens nobody", () => {
	let w = teamWorld(true)
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	const [threatening, idle] = [killOf(run, 3), killOf(run, 4)]
	assert.ok(threatening !== null && idle !== null, "both kills are candidates")
	assert.ok(Math.abs((threatening.outcome.spared ?? 0) - TEAM_CREDIT) < 1e-9, `${threatening.key}: spared ${threatening.outcome.spared} = ${TEAM_CREDIT}`)
	assert.ok(Math.abs(threatening.score - idle.score - TEAM_CREDIT) < 1e-9, `${threatening.score} = ${idle.score} + ${TEAM_CREDIT}`)
	w = teamWorld(false)
	const alone = killOf(planBeam(w.me, w.context, w.profile, { depth: 1 }), 3)
	assert.ok(Math.abs(threatening.score - alone.score - TEAM_CREDIT) < 1e-9, `without the ally: ${alone.score}`)
})

test("team credit (fiche 185): no effect when the killed enemy has no part on the ally's cell, nor without an ally", () => {
	let w = teamWorld(true)
	const idle = killOf(planBeam(w.me, w.context, w.profile, { depth: 1 }), 4)
	w = teamWorld(false)
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	const alone = killOf(run, 4)
	assert.deepEqual([idle.outcome.spared, alone.outcome.spared, killOf(run, 3).outcome.spared], [undefined, undefined, undefined])
	assert.equal(idle.score, alone.score)
	assert.equal(killOf(run, 3).score, alone.score, "without an ally, both kills are worth the same")
})

// Fiche 105 : les tours simulés partent des PT et PM du tour (`maxTP`, `maxMP`, boosts actifs retranchés), pas de ce qu'il reste au plan
// (un PT dépensé avant le plan : piège du coffre, salutation). L'état racine garde le reste.
const big = () => chip(14, "big", 6, 0, [feature(1, 60, 60)])
const fullTurnWorld = (extra = {}, set = (me) => { me.tp = 9; me.maxTP = 10 }) => {
	const w = world({ chips: [big()], enemies: [[9, 5, 1000]], ...extra })
	set(w.me)
	return w
}

test("simulated turns start from the full TP: 1 TP spent before the plan, turn 2 still reads a 10 TP combo", () => {
	const w = fullTurnWorld()
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 })
	assert.equal(run.result.best.steps[0].tpUsed <= 9, true, "le tour joué ne dépasse pas ce qu'il reste")
	assert.equal(run.result.best.steps[1].plan.state.tp, 10, "départ du tour 2 : le total")
	assert.equal(run.result.best.steps[1].tpUsed, 10, "arme 4 PT + puce 6 PT, impossible à 9 PT")
})

test("simulated turns start from the full TP: a TP boost cast on turn 1 adds its gain to the total, not to the rest", () => {
	const w = fullTurnWorld({ chips: [big(), motivation()] })
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 })
	// Fiche 123 : le meilleur enchaînement la lance au tour 2, où ses +4 PT valent un « big » de plus sur ses trois tours (ses deux derniers
	// au-delà de l'horizon), et non au tour 1 à 9 PT (+20). Le décompte se lit sur l'enchaînement qui la lance au tour 1.
	const cast = run.result.beam.find((node) => node.steps[0].boosts.some((b) => b.chip.name === "motivation"))
	assert.ok(cast !== undefined, "a chain of the beam casts Motivation on turn 1")
	assert.equal(cast.steps[1].plan.state.tp, 14, "10 + 4, pas 9 + 4")
})

test("simulated turns start from the full TP: an active TP boost is subtracted once from the total", () => {
	const w = fullTurnWorld({ effects: [{ type: Effect.BUFF_TP, value: 4, turns: 2 }] }, (me) => { me.tp = 12; me.maxTP = 14 })
	assert.equal(catalogFor(w.me).base.tp, 10, "14 - 4")
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 })
	assert.equal(run.result.best.steps[1].plan.state.tp, 14, "base 10 + boost encore actif au tour 2")
})

test("simulated turns start from the full MP; the root state keeps the MP left", () => {
	const w = fullTurnWorld({ mp: 2 }, (me) => { me.maxMP = 3 })
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 })
	assert.equal(run.result.best.steps[1].plan.state.mp, 3)
	assert.equal(catalogFor(w.me).base.mp, 3)
	assert.equal(w.me.mp, 2, "le monde garde les PM restants : le tour joué part de 2")
})

test("the book is sized on the full TP, not on the TP left", () => {
	const w = fullTurnWorld({}, (me) => { me.tp = 5; me.maxTP = 10 })
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 })
	assert.ok(run.catalog.book.maxTp >= 10, `maxTp ${run.catalog.book.maxTp}`)
	assert.equal(run.result.best.steps[1].tpUsed, 10, "le tour 2 lit un combo de 10 PT")
})

test("without maxTP / maxMP the simulated turns fall back on the TP and MP left", () => {
	const w = fullTurnWorld({}, (me) => { me.tp = 9 })
	const catalog = catalogFor(w.me)
	assert.deepEqual([catalog.base.tp, catalog.base.mp], [9, 3])
})

// Fiche 113 : soin ennemi simulé. Les PV que l'ennemi regagne aux phases adverses simulées sont gardés à part (`SimEnemy.regained`) :
// les dégâts suivants les retirent d'abord, sans crédit ni prime de mise à mort (`TurnOutcome.regained`, `killed`). Avant : ils étaient
// crédités comme les autres ; plus l'ennemi se soignait, plus attendre valait.
const holding = { advanceOf: () => 0 }

// (a) Mise à mort sans certitude face à un soigneur : ennemi à 60 PV (300 max), soin simulé 111, deux étincelles de 31 en moyenne (26 à 36 :
// 62 tuent, jet minimal 52 non, fiche 119), protéine prête, 8 PT. Avant : « protéine + étincelle (49,6), puis deux étincelles boostées (99,2) », crédité sur
// 171 puis 182,8 PV soignés, valait 133,9 (148,8 avec une protéine de 3 tours) contre 90 pour la tentative. Après : 49,6. Fiche 119, commit 2 :
// la tentative vaut sa chance (71,8 % ; 71,75 % exacts) : 0,72 x 90 + 0,28 x monde raté, toujours devant.
test("enemy heal (fiche 113): the kill without certainty is tried now, not traded for boosted shots on healed HP", () => {
	const spark = chip(31, "spark", 3, 0, [feature(1, 26, 36)], { maxRange: 10 })
	for (const turns of [2, 3]) {
		const w = world({ tp: 8, chips: [spark, protein(turns)], enemies: [[10, 5, 60, { maxLife: 300 }]] })
		const run = planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true, healOf: () => steadyHeal(111), ...holding })
		const first = run.result.best.steps[0]
		assert.deepEqual([names(run, first), first.boosts.length, first.win !== undefined, first.outcome.won], [["spark", "spark"], 0, true, false], `protein ${turns} turns`)
		const boosted = run.result.beam.find((node) => node.steps[0].boosts.length > 0)
		assert.ok(boosted !== undefined && boosted.score < run.result.best.score, "the protein sequence is kept below the kill")
		for (const step of boosted.steps.slice(1)) {
			assert.deepEqual([step.outcome.regained, step.score], [step.outcome.damage, 0], "its later shots only remove HP the enemy regained")
		}
	}
})

// (b) Soigneur à PV pleins (447, soin 79). Pique sans ligne de vue depuis une case sûre (portée 10 seulement, 94), salve de 257 (portée 1
// à 6) au tour suivant après un pas ; cases à 7 de lui ou moins : danger 160, sans repli. Avant : trois piques (188) contre 179,5 pour
// « placement sûr, puis deux salves exposées » (la 2e salve créditée sur les 79 PV regagnés). Après : 109 contre 147,9. Fiche 307 (progrès
// en marche vers la zone de tir, pique ou salve) : le placement quitte l'anneau de la pique, un pas (x = 5, progrès -1) plutôt que deux
// (x = 6, progrès -2 ; avant, +2 à vol d'oiseau), sans pénalité de fuite (il ne recule pas) : 109 contre 144,15.
const pokeWorld = () => {
	const pique = chip(40, "pique", 10, 0, [feature(1, 94, 94)], { minRange: 10, maxRange: 10 })
	const salvo = chip(41, "salvo", 10, 0, [feature(1, 257, 257)], { minRange: 1, maxRange: 6 })
	const w = world({ me: [4, 5], chips: [pique, salvo], enemies: [[14, 5, 447]], danger: (c) => Math.abs(c.x - 14) + Math.abs(c.y - 5) <= 7 ? 160 : 0 })
	w.profile.allowHiding = false
	return w
}
test("enemy heal (fiche 113): against a full-life healer the repeated poke is worth 15 HP a turn; placement then salvo is played", () => {
	const w = pokeWorld()
	const run = planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true, healOf: () => steadyHeal(79), ...holding })
	const [first, second, third] = run.result.best.steps
	assert.deepEqual([names(run, first), first.finalCell.x, first.danger, first.fleePenalty], [[], 5, 0, 0], "turn 1: one step toward it, out of the danger, no shot")
	assert.deepEqual([names(run, second), second.outcome.regained ?? 0], [["salvo"], 0], "turn 2: the salvo, on HP of the played turn")
	assert.deepEqual([names(run, third), third.outcome.regained], [["salvo"], 79], "turn 3: its first 79 HP remove the HP regained")
	const pokes = run.result.beam.find((node) => node.steps.every((step) => names(run, step).join() === "pique"))
	assert.deepEqual(pokes.steps.map((step) => [step.outcome.damage, step.outcome.regained ?? 0, step.score]), [[94, 0, 94], [94, 79, 15], [94, 79, 15]])
})

// Journal `[Book] unchosen with more damage` : le choix se fait sur le total de l'enchaînement, pas sur le score d'étape (avant : « lower
// score (94.0 < 2.5) », inégalité fausse). Plan écarté qui ouvre un nœud du faisceau : son total ; sinon, son score d'étape.
test("enemy heal (fiche 113): the unchosen line compares chain totals, or says the plan was not kept in the beam", async () => {
	const { unchosen } = await import("../dist/Classes/Plannification/BookJournal.js")
	const w = pokeWorld()
	const run = planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true, healOf: () => steadyHeal(79), ...holding })
	const line = (beam) => unchosen(run.result.best, beam, run.trace, run.catalog.book.items, w.me.mp)
	// Fiche 307 : totaux 128,7 et 147,9, score d'étape du placement 2,5 avant le progrès en marche (voir le test précédent).
	assert.match(line(run.result.beam), /\[129>129 pique dmg 94\.0 .* s 94\.0\] reason: chain total 126\.5 < 144\.2$/)
	// Même tour, faisceau réduit au nœud choisi : la pique n'y ouvre aucun nœud.
	assert.match(line([run.result.best]), /reason: not kept in the beam \(step score 94\.0; chosen: step score -1\.3, chain total 144\.2\)$/)
})

// (c) La prime de mise à mort ne porte que sur les PV du tour réel : ennemi à 30 PV (300 max) hors de portée, soin 50 ; tour 1 : avancer
// (il regagne 50), tour 2 : le tuer à 80 PV. Crédit 80 − 50, prime sur 30 (avant : 80 et 40). Fiche 188 : la mise à mort sûre du tour
// simulé 2 vaut c_1 : monde gagné (30 + 15 de prime) × 0,79 + monde raté (crédit 30, sans prime) × 0,21.
test("enemy heal (fiche 113): a kill at a simulated turn credits and rewards only the HP of the played turn", () => {
	const blast = chip(42, "blast", 10, 0, [feature(1, 100, 100)], { minRange: 1, maxRange: 6 })
	const w = world({ me: [2, 5], chips: [blast], enemies: [[14, 5, 30, { maxLife: 300 }]] })
	const [first, second] = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, healOf: () => steadyHeal(50), ...holding }).result.best.steps
	assert.equal(first.combo.items.length, 0, "turn 1: no shot")
	assert.equal(second.plan.state.enemies[0].regained, 50, "the simulated state says which HP come from the simulated heal")
	assert.deepEqual([second.outcome.damage, second.outcome.regained, second.outcome.kills, second.win?.chance, second.win?.score], [80, 50, false, KILL_CERTAINTY[1], 45])
	assert.ok(Math.abs(second.score - (KILL_CERTAINTY[1] * 45 + (1 - KILL_CERTAINTY[1]) * 30)) < 1e-9, `${second.score}`)
})

test("enemy heal (fiche 113): objective terms, the progress test reads the useful damage, not the credited part", () => {
	const none = { damage: 0, heal: 0, shield: 0, exposed: 0, progress: 4, kills: false, won: false, tpSpent: 0, boostsCast: 0 }
	assert.equal(OBJECTIVES.damage.score({ ...none, damage: 50, regained: 50 }), 0, "a shot that only removes regained HP: no attack, no progress")
	assert.equal(OBJECTIVES.damage.score({ ...none, damage: 80, regained: 50, kills: true, killed: 30 }), 30 + 15)
})

// Mes bulbes suivent la même règle (`bulbValue`) : au tour simulé 2, le caillou (20,98) d'un bulbe du terrain ne retire que des PV regagnés
// par un ennemi blessé (300 / 500, soin 1000) que je ne touche pas. Part des bulbes du faisceau : 20,98 + 0,6 × 20,98 avant, 20,98 après.
test("enemy heal (fiche 113): at a simulated turn the pebble of my bulb on the field removes regained HP first, without credit", () => {
	const alliesOf = (heal) => {
		const w = world({ me: [2, 5], chips: [punyBulb(bulbKit())], strength: 160, enemies: [[16, 5, 300, { maxLife: 500 }]] })
		w.me.level = 49
		w.me.summon = () => 1
		const field = [bulbOnField(w, 7, [13, 5])]
		Fight.getAllies = () => [w.me, ...field]
		const node = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, bulbProfile, healOf: () => steadyHeal(heal), ...holding }).result.best
		assert.ok(node.steps.every((step) => step.outcome.damage === 0), "out of my range")
		// Fiche 124 : hors du crédit de la prochaine invocation au-delà de l'horizon (`nextSummon`).
		return node.score - (node.nextSummon ?? 0) - TURN_WEIGHTS[0] * node.steps[0].score - TURN_WEIGHTS[1] * node.steps[1].score
	}
	assert.ok(Math.abs(alliesOf(0) - 1.6 * 20.98) < 0.01, "no heal: two pebbles")
	assert.ok(Math.abs(alliesOf(1000) - 20.98) < 0.01, "heal 1000: the second pebble removes regained HP only")
})

// Fiche 124, ajout du 30 novembre : la part « dégâts » de la valeur du bulbe invoqué est nette du soin ennemi, comme le tir (fiche 113, lecture
// (a)) : ses dégâts retirent d'abord les PV que sa cible a regagnés. (a) Caillou : invocation au tour 2, ennemi hors de portée qui a regagné
// 200 PV (300 / 500, soin 1000) : mon tour n'en retire rien, le caillou (20,98) non plus, à chacun de ses tours (même part) ; sans soin, 0,13
// × 20,98. Avant : 0,13 × 20,98 dans les deux cas.
test("summon net of the enemy heal (fiche 124): the pebble of the summoned bulb removes the regained HP first, without credit", () => {
	const pebbleAt = (heal) => {
		const w = world({ me: [2, 5], chips: [punyBulb(bulbKit())], strength: 160, enemies: [[16, 5, 300, { maxLife: 500 }]] })
		w.me.level = 49
		w.me.summon = () => 1
		const run = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, width: 30, bulbProfile, healOf: () => steadyHeal(heal), ...holding })
		const node = run.result.beam.find((candidate) => candidate.steps.length === 2 && candidate.steps[0].summon === null && candidate.steps[1].summon !== null)
		assert.ok(node !== undefined, run.result.beam.map((candidate) => candidate.key).join(" | "))
		assert.equal(node.steps[1].outcome.damage, 0, "out of my range on turn 2")
		return node.steps[1].summon.value.pebble
	}
	near(pebbleAt(0), PUNY_PEBBLE_USE * 18 * 1.16 * 1.0048, "no heal: the pebble of every bulb turn")
	assert.equal(pebbleAt(1000), 0, "200 regained HP left after my turn: the pebble only removes them")
})

// (b) Protéine : au contact, l'ennemi (1000 / 2000) regagne 1000 PV après mon tour 1 ; mes 2 tirs des tours 2 et 3 (78) ne retirent que des PV
// regagnés, avec ou sans +90 de force (105) : la protéine n'y gagne rien de net. Avant : 27 et 27 (gain brut).
test("summon net of the enemy heal (fiche 124): the planned protein gain is net of the regained HP, like the shot", () => {
	const { run } = summonBeam(15, { enemies: [[10, 5, 1000, { maxLife: 2000 }]], width: 30, extra: { healOf: () => steadyHeal(1000), ...holding } })
	const node = run.result.beam.find((candidate) => candidate.steps.length === 3 && candidate.steps[0].summon !== null &&
		candidate.steps.slice(1).every((step) => step.combo.weaponShots === 2 && step.boosts.length === 0))
	assert.ok(node !== undefined, run.result.beam.map((candidate) => candidate.key).join(" | "))
	assert.ok(node.steps.slice(1).every((step) => step.outcome.regained === step.outcome.damage), "my shots of turns 2 and 3 only remove regained HP")
	assert.deepEqual(node.summoned.planned, [0, 0])
})

// Les deux notations d'un tour simulé (étapes construites, notation élaguée) donnent le même classement avec des PV regagnés
// (`SimEnemy.regained`) : cible achevable, son invocation, suite, cible non achevable. Sans le changement, seule la prime sur 10 PV échoue :
// l'égalité des classements tient aussi quand la notation élaguée oublie les PV regagnés (le classement final relit les étapes construites).
test("enemy heal (fiche 113): pruned scoring of a simulated turn identical to the built steps, with regained HP", () => {
	const byRank = (a, b) => Number(a.lethal) - Number(b.lethal) || b.score - a.score || a.danger - b.danger || a.tpUsed - b.tpUsed ||
		a.beforeMp + a.afterMp - b.beforeMp - b.afterMp
	for (const [aLife, regained] of [[50, [0, 0, 0]], [50, [40, 30, 200]], [400, [120, 0, 500]]]) for (const allowRetreat of [true, false]) {
		const spark = chip(14, "spark", 3, 0, [feature(1, 12, 12)], { maxRange: 10 })
		const w = world({ tp: 14, chips: [rock(), cure(), spark], enemies: [[10, 5, 50], [10, 7, 60], [12, 5, 500]] })
		w.foes[1].summoner = w.foes[0]
		const catalog = catalogFor(w.me)
		const toZone = (cells) => ({ cells, byKey: new Map(cells.map((entry, i) => [entry.cell.x * 4096 + entry.cell.y, i])) })
		const env = () => {
			const budget = new BookBudget()
			budget.link(catalog.book)
			return {
				me: w.me, catalog, objective: objectiveOf(w.profile.weights), budget, rootMpGain: 0, mover: stayStill, allowRetreat, summon: null, duel: null,
				meter: { candidates: 0, retreat: 0, support: 0, summon: 0, lineOfSight: 0 }, summoners: new Map([[3, 2]]),
				zone: (state, k, mp) => toZone([...computeReachableCells({ id: w.me.id, cell: state.cell }, mp, 4 + k).entries()]),
				dangerAt: () => 90, partAt: (cell, id) => ({ 2: 30, 3: 20, 4: 40 })[id] ?? 0,
				lineOfSight: () => true, aim: () => 0, supportAllowed: () => ({ heal: true, shield: true })
			}
		}
		const state = {
			cell: w.me.cell, life: 150, tp: 14, mp: 3, cooldowns: catalog.chips.map(() => 0), buffs: [], shields: [], bulbs: [],
			enemies: w.foes.map((enemy, i) => ({ enemy, cell: enemy.cell, life: i === 0 ? aLife : enemy.life, ...(regained[i] > 0 ? { regained: regained[i] } : {}) })),
			held: catalog.book.items.findIndex((item) => item.ref === w.me.weapon)
		}
		const full = []
		const pruned = []
		expandTurn(env(), state, 1, full)
		expandTurn(env(), state, 1, pruned, 5)
		const label = `A ${aLife}, regained ${regained}, retreat ${allowRetreat}`
		if (aLife === 50) assert.ok(full.some((step) => step.follow !== null), `${label}: follow-up after the kill of A`)
		if (regained[0] === 40) {
			// Fiche 188 : la mise à mort sûre de A vaut c_1. Fiche 193 : A, poireau qui n'est pas le dernier, a la base mesurée (sans part sur nos
			// cases : 434), pas ses PV ; ses PV regagnés n'y entrent pas (avant : ses 10 PV du tour joué ; le dernier ennemi garde cette règle).
			const objective = objectiveOf(w.profile.weights)
			assert.ok(full.some((step) => step.target?.enemy.id === 2 && step.follow === null && step.win?.chance === KILL_CERTAINTY[1] &&
				Math.abs(step.win.score - objective.score({ ...step.outcome, exposed: 0, shield: 0, lossCap: undefined, kills: true, killed: LEEK_KILL_BASE })) < 1e-9),
			`${label}: the kill bonus of A is the measured base of an enemy leek that is not the last`)
		}
		const top = (sink) => selectTop(sink, 5, byRank).map((step) => [step.key, step.score, step.danger, step.lethal, step.outcome.regained ?? 0, step.outcome.killed])
		assert.deepEqual(top(pruned), top(full), `${label}: pruned scoring = built steps`)
	}
})

// --- boosts sous 50 % de PV (fiche 111) : le score les juge, plus un seuil de PV ----------------------------------------------------
const lowSpark = () => chip(22, "spark", 3, 0, [feature(1, 12, 12)], { maxRange: 10 })

test("under 50 % of max life a strength boost with a shot is a candidate: protein + gun beats two gun shots on a shield of 15", () => {
	// Arme 4 PT x 20, bouclier absolu 15 : deux tirs sans boost = 2 x 5 = 10 ; protéine (3 PT, force +60) puis un tir = 32 - 15 = 17.
	for (const life of [120, 150]) {
		const w = world({ life, chips: [protein(2)], enemies: [[10, 5, 1000, { absoluteShield: 15 }]] })
		const step = planBeam(w.me, w.context, w.profile, { depth: 1 }).result.best.steps[0]
		assert.deepEqual(step.boosts.map((b) => b.chip.name), ["protein"], `life ${life}/300`)
		assert.ok(step.outcome.damage > 10, `life ${life}/300: ${step.outcome.damage} > 10 without the boost`)
	}
})

test("under 50 % of max life the protein gives the kill: protein + flash + spark kill a 65 HP enemy out of gun range", () => {
	// 0 PM, ennemi à 9 cases (arme hors de portée) : sans boost, flash + 2 étincelles = 32 + 24 = 56 au plus bas ; avec la protéine,
	// flash + étincelle = (32 + 12) x 1,6 = 70,4.
	for (const life of [120, 150]) {
		const w = world({ life, mp: 0, me: [6, 5], chips: [protein(2), flash(), lowSpark()], enemies: [[15, 5, 65]] })
		const step = planBeam(w.me, w.context, w.profile, { depth: 1 }).result.best.steps[0]
		assert.deepEqual(step.boosts.map((b) => b.chip.name), ["protein"], `life ${life}/300`)
		assert.ok(step.outcome.kills, `life ${life}/300: the enemy dies this turn`)
	}
})

test("under 50 % of max life a boost without a shot is a candidate when the next simulated turn shoots", () => {
	// Distance 17, PM 5 : aucun tir ce tour ; la protéine (2 tours) couvre le tir du tour suivant (même monde que « idle boost »).
	const best = (life, chips) => {
		const w = world({ life, me: [2, 5], mp: 5, enemies: [[19, 5, 1000]], chips })
		return planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true }).result.best
	}
	for (const life of [120, 150]) {
		const boosted = best(life, [protein(2), lowSpark()])
		assert.deepEqual(boosted.steps[0].boosts.map((b) => b.chip.name), ["protein"], `life ${life}/300`)
		assert.ok(boosted.score > best(life, [lowSpark()]).score, `life ${life}/300: better than the same world without the protein`)
	}
})

// --- suite d'une mise à mort (fiche 110) : un item tiré sur A reste permis sur B tant qu'il lui reste des lancers ------------------
/** Lancers par famille (puce et ses items d'éclaboussure) du combo de l'étape et de sa suite : chacun au plus `uses` de l'item. */
function assertWithinUses(run, steps, label) {
	const items = run.catalog.book.items
	for (const step of steps) {
		const casts = new Map()
		for (const index of [...step.combo.items, ...(step.follow?.combo.items ?? [])]) {
			const root = items[index].splash?.of ?? index
			casts.set(root, (casts.get(root) ?? 0) + 1)
		}
		for (const [root, count] of casts) assert.ok(count <= items[root].uses, `${label} ${step.key}: ${items[root].ref.name} x${count} > ${items[root].uses}`)
	}
}
const followNames = (run, step) => step.follow === null ? [] : names(run, { combo: step.follow.combo })

test("follow-up with the same weapon: one gun shot finishes A, the two shots left go to B", () => {
	// Pistolet 4 PT x 20, 3 tirs ; A (#2, 15 PV) et B (#3, 500 PV) ; 12 PT. Avant : la suite interdit le pistolet, trois tirs sur B.
	const w = world({ tp: 12, enemies: [[9, 5, 15], [9, 7, 500]] })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	const best = run.result.best.steps[0]
	assert.deepEqual([best.target?.enemy.id, names(run, best), best.follow?.target.enemy.id, followNames(run, best)], [2, ["gun"], 3, ["gun", "gun"]])
	assertWithinUses(run, run.trace.candidates, "gun")
})

test("follow-up with the same chip: a spark finishes the weak enemy, two sparks go to the leek", () => {
	// Étincelle 3 PT x 12, sans recharge, portée 10 ; 0 PM, deux ennemis à 9 cases (arme hors de portée). Faible (#2, 10 PV, part 30),
	// poireau (#3, 500 PV, part 60). Avant : la suite interdit l'étincelle, trois étincelles sur le poireau.
	const w = world({ me: [2, 5], tp: 10, mp: 0, chips: [sparkChip()], enemies: [[11, 5, 10], [10, 6, 500]], threats: () => [[2, 30], [3, 60]] })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	const best = run.result.best.steps[0]
	assert.deepEqual([best.target?.enemy.id, names(run, best), best.follow?.target.enemy.id, followNames(run, best)], [2, ["spark"], 3, ["spark", "spark"]])
	assertWithinUses(run, run.trace.candidates, "spark")
})

test("follow-up, illegal wide read: one shot on A then three on B would be 4 gun shots for 3, no candidate goes over", () => {
	const w = world({ tp: 16, enemies: [[9, 5, 15], [9, 7, 500]] })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	assert.ok(run.trace.candidates.length > 0)
	assertWithinUses(run, run.trace.candidates, "16 TP")
})

test("follow-up reread at reduced TP: the wide read is kept only while each item stays within its uses", () => {
	// Pistolet 4 PT x 30, 2 tirs ; rock (6 PT, 50, recharge 3) ; soin à 2 PT ; 14 PT. Un tir achève A (15 PV) ; suite à 10 PT : rock + un
	// tir (80, pistolet 2/2). Soin lancé : suite relue à 8 PT, où la lecture large donnerait deux tirs (60, pistolet 3/2) : relue sans
	// le pistolet, rock seul.
	const w = world({ tp: 14, life: 200, chips: [chip(10, "rock", 6, 3, [feature(1, 50, 50)]), chip(13, "cure", 2, 2, [feature(2, 40, 40)])],
		enemies: [[9, 5, 15], [9, 7, 500]] })
	Object.assign(w.me.weapon, { maxUses: 2, features: [feature(1, 30, 30)] })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	const followed = run.trace.candidates.filter((step) => step.follow !== null && step.target?.enemy.id === 2)
	assert.ok(followed.some((step) => step.supports.length === 0 && [...followNames(run, step)].sort().join("+") === "gun+rock"), "wide follow-up: rock and a gun shot")
	const healed = followed.filter((step) => step.supports.some((support) => support.chip.name === "cure"))
	assert.ok(healed.length > 0, "a heal with a follow-up is a candidate")
	for (const step of healed) assert.deepEqual(followNames(run, step), ["rock"], step.key)
	assertWithinUses(run, run.trace.candidates, "reread")
})

// --- bonus de force sur le lanceur (épée large : effet 38, +40, 2 tours, cumulable, posé sur le lanceur à chaque tir) ----------------
// Moteur : l'effet est posé après les dégâts du tir (`Attack.applyOnCell`) et perd un tour au début de mon tour suivant : deux tirs au
// tour T donnent +80 pendant le reste du tour T et tout le tour T + 1 (combat 55005601, tour 4).
const swordBonus = { type: 38, minValue: 40, maxValue: 40, turns: 2, targets: 31, modifiers: 5 }
const swordOf = (w) => Object.assign(w.me.weapon, { name: "broadsword", maxUses: 2, features: [feature(1, 20, 20), swordBonus] })
const swordShots = (run, step) => names(run, step).filter((name) => name === "broadsword").length
const weaponBonus = (state) => state.buffs.filter((buff) => buff.item !== undefined).map((buff) => [buff.stat, buff.value, buff.turns])

test("broadsword: two shots give +80 strength for the next simulated turn only; protein stays a candidate", () => {
	// Protéine en recharge au tour réel (1) : prête au tour 2, quand le bonus de l'épée est actif.
	const w = world({ chips: [{ ...protein(2), currentCooldown: 1 }] })
	swordOf(w)
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3 })
	assert.equal(run.result.depth, 3)
	const [one, two, three] = run.result.best.steps
	assert.equal(swordShots(run, one), 2)
	assert.deepEqual(weaponBonus(two.plan.state), [["strength", 80, 1]], "+80 pour le tour 2 ; avant : rien")
	assert.equal(two.plan.state.buffs.reduce((sum, buff) => sum + (buff.stat === "strength" ? buff.value : 0), 0), 80)
	assert.deepEqual(weaponBonus(three.plan.state), swordShots(run, two) > 0 ? [["strength", 40 * swordShots(run, two), 1]] : [],
		"le bonus du tour 1 est tombé ; seuls les tirs du tour 2 en posent un")
	// Un bonus d'arme n'est pas une puce de boost déjà lancée : la protéine reste candidate (le moteur cumule les deux effets).
	assert.equal(bestReadyBoost({ me: w.me, catalog: run.catalog }, two.plan.state, "strength")?.chip.name, "protein")
})

test("broadsword follow-up: after killing A, the shot on B reads the +40 of the shot on A", () => {
	// Épée 20, 2 tirs, 10 PT : un tir achève A (15 PV) ; la suite tire sur B (500 PV) après lui : 20 × 1,4 = 28 ; avant : 20.
	const w = world({ enemies: [[9, 5, 15], [9, 7, 500]] })
	swordOf(w)
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	const followed = run.trace.candidates.filter((step) => step.follow !== null && step.target?.enemy.id === 2 && swordShots(run, step) === 1)
	assert.ok(followed.length > 0)
	for (const step of followed) assert.deepEqual([followNames(run, step), step.follow.net, step.follow.damage], [["broadsword"], 28, 28], step.key)
})

test("broadsword minimal roll: the 2nd shot's minimum reads the minimal bonus of the 1st (a certain kill)", () => {
	// Jet minimal 20 + 20 × 1,4 = 48 ≥ 43 PV : mise à mort certaine ; sans le bonus du 1er tir, 40 < 43.
	const w = world({ enemies: [[9, 5, 43]] })
	swordOf(w)
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	const best = run.result.best.steps[0]
	assert.deepEqual([swordShots(run, best), best.outcome.won, best.certain], [2, true, true])
})

// --- éclaireur d'approche (fiche 115) : au tour 1, l'étape sans tir de plus grand progrès entre au faisceau en plus des 5 gardées ---------
// Ennemi immobile à 12 cases (1 000 PV), sa part du danger vaut 40 à 10 cases ou moins de lui ; 10 PT, 3 PM ; rock (portée 6) et pistolet
// (portée 6). Relevé avant le changement (73006e9) : les 5 étapes gardées du tour 1 sont des cases sûres à 1 case de progrès au plus,
// total 1,25, aucun tir en 3 tours ; (5,5), à 3 cases de progrès dans le danger, n'était jamais développée.
const approachWorld = () => world({ me: [2, 5], chips: [rock()], enemies: [[14, 5, 1000]], threats: (c) => manhattan(c, { x: 14, y: 5 }) <= 10 ? [[2, 40]] : [] })
const approachOptions = { deepen: true, depth: 3, advanceOf: () => 0 }

test("scout (fiche 115): no shot this turn, the approach through the danger is kept at turn 1 and shoots at turn 2", () => {
	const w = approachWorld()
	const run = planBeam(w.me, w.context, w.profile, approachOptions)
	const [first, second] = run.result.best.steps
	assert.equal(run.result.depth, 3)
	assert.deepEqual([first.finalCell.x, first.finalCell.y, first.combo.items.length, first.boosts.length, first.danger], [5, 5, 0, 0, 40],
		"turn 1: 3 cells closer, into the danger, no shot")
	assert.ok(second.outcome.damage > 0, "turn 2: the shot the approach opens")
	assert.ok(run.result.best.score > 1.25, `total ${run.result.best.score} (1.25 without the scout)`)
})

// Fiche 149 : journal de l'éclaireur (`[Book] scout`), contexte PLANNING ; aucune décision ne le lit. Ici l'éclaireur est l'approche retenue :
// son total est celui du choix, son tour 2 tire depuis sa case. Le même faisceau sans journal donne le même plan.
test("journal (fiche 149): the scout line names its cell, progress, exposure, chain total and best turn-2 shot; no decision changes", async () => {
	const { getLogConfig, LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
	const { captureLines } = await import("./helpers/turn-world.mjs")
	const oldDebug = globalThis.Debug, previous = getLogConfig()
	const planning = new LogConfig(); planning.setAll(false).setEnabled(LOG_CONTEXT.PLANNING, true)
	try {
		initLeekLogging(planning)
		let run = null
		const lines = captureLines(() => { const w = approachWorld(); run = planBeam(w.me, w.context, w.profile, approachOptions) })
		const scout = lines.filter((line) => line.startsWith("[Book] scout: "))
		assert.equal(scout.length, 1, lines.join("\n"))
		assert.match(scout[0], /^\[Book\] scout: \[\d+>\d+ - dmg 0\.0 heal 0\.0 danger 40 s -?[\d.]+\] progress [\d.]+ exposed 40\.0; chain total [\d.]+ \(chosen [\d.]+\); turn-2 shot \[\d+>\d+ \S+ dmg [1-9][\d.]* .* healed 0\.0 exposed [\d.]+$/, scout[0])
		assert.equal(Number(/chain total ([\d.]+)/.exec(scout[0])[1]), Number(run.result.best.score.toFixed(1)), "the scout's chain is the chosen one")
		initLeekLogging(config)
		const w = approachWorld()
		const quiet = planBeam(w.me, w.context, w.profile, approachOptions)
		assert.deepEqual(quiet.result.beam.map((node) => [node.key, node.score]), run.result.beam.map((node) => [node.key, node.score]))
	} finally {
		globalThis.Debug = oldDebug
		initLeekLogging(previous)
	}
})

test("scout (fiche 115): an opening with protein and motivation ready keeps its boosts at turn 1, total not lower", () => {
	// Ennemi à 14 cases qui avance de 4 PM, aucun danger, aucun tir au tour 1. Relevé avant le changement (73006e9) : protéine au tour 1,
	// total 99,75. Garde contre « un groupe sans tir par case » (variante écartée : à note égale, `betterStep` garde la variante sans boost).
	const w = world({ me: [2, 5], chips: [protein(3), motivation()], enemies: [[16, 5, 1000, { mp: 4 }]] })
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3 })
	const first = run.result.best.steps[0]
	assert.equal(first.combo.items.length, 0, "no shot at turn 1")
	assert.ok(first.boosts.some((boost) => boost.chip.name === "protein"), `turn 1 boosts: ${first.boosts.map((boost) => boost.chip.name)}`)
	assert.ok(run.result.best.score >= 99.75 - 1e-9, `total ${run.result.best.score}`)
})

test("scout (fiche 115): six parents at level 2, then five chains kept; with no turn 2 to judge it, the beam drops it", () => {
	let w = approachWorld()
	const run = planBeam(w.me, w.context, w.profile, approachOptions)
	assert.deepEqual(run.result.levels.map((level) => level.nodes), [1, 6, 5])
	assert.equal(run.result.beam.length, 5)
	w = approachWorld()
	const one = planBeam(w.me, w.context, w.profile, { ...approachOptions, depth: 1 })
	assert.equal(one.result.beam.length, 5)
	assert.ok(one.result.beam.every((node) => node.steps[0].finalCell.x < 5), "depth 1: the five steps kept, not the scout")
	near(one.result.best.score, 1.25)
})

test("scout (fiche 115): the last parent developed at level 2, so the first one the per-parent guard drops", async () => {
	// Fin de chaque parent du niveau 2 relevée sur un faisceau sans plafond (lecture du soin attendu à chaque état suivant, comme
	// `parentEnds`) ; le reste couvre les 5 premiers, pas le 6e : la garde arrête le niveau avant l'éclaireur, les 5 parents d'avant restent.
	const free = new BookBudget()
	const reads = []
	const w0 = approachWorld()
	planBeam(w0.me, w0.context, w0.profile, { ...approachOptions, depth: 2, budget: free, healOf: () => { reads.push(free.work); return probedHeal(() => reads.push(free.work)) } })
	const ends = []
	for (const work of reads) if (ends[ends.length - 1] !== work) ends.push(work)
	assert.equal(ends.length, 1 + 1 + 6, "one read before the beam, one for level 1, then one per parent of level 2")
	const parents = ends.slice(2)
	const costs = parents.map((end, i) => (end - (i === 0 ? ends[1] : parents[i - 1])) * 250)
	const budget = await cappedBudget(parents[4] * 250 + Math.max(...costs.slice(0, 5)) - 1, (work) => work * 250)
	const { value: run, lines } = await errorLines(() => { const w = approachWorld(); return planBeam(w.me, w.context, w.profile, { ...approachOptions, depth: 2, budget }) })
	assert.deepEqual(run.result.levels.map((level) => [level.nodes, level.cut]), [[1, false], [5, false]])
	assert.equal(lines.filter((line) => line.includes("cause=beam nodes bound (6 > 5)")).length, 1, lines.join("\n"))
	assert.equal(run.result.depth, 2)
	assert.ok(run.result.beam.every((node) => node.steps[0].finalCell.x < 5), "the five parents kept before the scout")
	near(run.result.best.score, 1.25)
})

// --- boucliers de la cible aux tours simulés (fiche 118) ----------------------------------------------------------------------------
// Avant : `targetOf` lisait `absoluteShield` sur l'entité à chaque tour simulé, la même valeur aux tours 2 et 3. Maintenant : les effets
// lus expirent (un effet de `turns` tours restants vaut encore à mon tour k si turns > k) et les puces de bouclier déjà employées (effet sur
// la cible, ou recharge lue > 0) sont relancées dès qu'elles sont prêtes (`BookEnemyModel.shieldAt`, lecture une fois par recherche :
// `shieldReadingOf`).
const shieldFeature = (type, min, max, turns, targets = 31, modifiers = 0) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers })
const shieldSpark = () => chip(20, "spark", 3, 0, [feature(1, 12, 12)], { maxRange: 10 })
/** Cible à 1 000 PV en (10,5) : bouclier absolu 73 porté par un effet de `turns` tours restants, posé par la puce `item`, puces `chips`. */
const shieldedFoe = ({ turns = 1, chips = [], item = 99 } = {}) =>
	[10, 5, 1000, { absoluteShield: 73, chips, effects: [{ type: 6, value: 73, turns, caster: null, item: { id: item }, critical: false, target: null, modifiers: 0 }] }]
/** `world` recopie l'ennemi : son effet désigne ensuite l'entité du monde (lanceur et cible). */
const shieldWorld = (foe, options = {}) => {
	const w = world({ chips: [shieldSpark()], enemies: [foe], ...options })
	w.foes[0].effects = w.foes[0].effects.map((effect) => ({ ...effect, caster: w.foes[0], target: w.foes[0] }))
	return w
}
const armor = (value, cooldownLeft) => chip(40, "armor", 4, 3, [shieldFeature(6, value, value, 2)],
	cooldownLeft === undefined ? {} : { currentCooldownOf: () => cooldownLeft })

test("enemy shield (fiche 118), expiry: a shield of 73 with 1 turn left is gone at simulated turn 2, my sparks deal damage", () => {
	const w = shieldWorld(shieldedFoe())
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 })
	assert.ok(run.trace.candidates.every((step) => step.outcome.damage === 0), "turn 1: every hit (20 and 12) is absorbed by 73")
	// Tour simulé 2 : bouclier 0, 10 PT : arme (4 PT, 20) + 2 étincelles (3 PT, 12) = 44. Avant : 73 lu de nouveau, 0.
	assert.equal(run.result.best.steps[1].outcome.damage, 44)
	assert.ok(names(run, run.result.best.steps[1]).includes("spark"))
})

test("enemy shield (fiche 118), relaunch: a shield chip ready on its next turn keeps a shield at simulated turn 2, its own value", () => {
	const turn2 = (foe) => {
		const w = shieldWorld(foe)
		return planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 }).result.best.steps[1].outcome.damage
	}
	// Le 73 vient de l'armure (puce #40) : prête à son prochain tour (recharge lue 0 ou 1, ou illisible), elle est relancée et remplace
	// son effet : bouclier 10 (pas 73 figé, pas 0). 2 tirs d'arme de 10 (20) battent arme + 2 étincelles de 2 (14).
	for (const left of [0, 1, undefined]) assert.equal(turn2(shieldedFoe({ item: 40, chips: [armor(10, left)] })), 20, `cooldown read ${left}`)
	// Le 73 vient d'une autre puce : l'armure, lancée récemment (recharge lue 1), est relancée ; jamais employée (recharge 0, aucun effet
	// d'elle), elle ne l'est pas : le 73 tombe, 44.
	assert.equal(turn2(shieldedFoe({ chips: [armor(10, 1)] })), 20, "used recently")
	assert.equal(turn2(shieldedFoe({ chips: [armor(10, 0)] })), 44, "never used: not relaunched")
	// Recharge lue 2 : prête au tour adverse d'après, le tour simulé 2 n'a plus de bouclier (44) ; le 3e l'aurait (test de `shieldAt`).
	assert.equal(turn2(shieldedFoe({ chips: [armor(10, 2)] })), 44, "ready one turn later")
})

test("enemy shield (fiche 118), turn 1 unchanged: the played turn reads 73, the same candidates as a shield without readable effect", () => {
	const scores = (foe) => {
		const w = shieldWorld(foe)
		const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 })
		return run.trace.candidates.map((step) => [step.key, step.score, step.outcome.damage])
	}
	const frozen = scores([10, 5, 1000, { absoluteShield: 73 }])
	assert.ok(frozen.length > 0 && frozen.every(([, , damage]) => damage === 0))
	assert.deepEqual(scores(shieldedFoe()), frozen, "expiring shield")
	assert.deepEqual(scores(shieldedFoe({ chips: [armor(10, 1)] })), frozen, "relaunched shield")
	// Un bouclier que la lecture des effets n'explique pas reste compté (comme avant) : 73 aux tours simulés.
	const w = shieldWorld([10, 5, 1000, { absoluteShield: 73 }])
	assert.equal(planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 }).result.best.steps[1].outcome.damage, 0)
})

test("enemy shield (fiche 118), my bulb on the field: its simulated turn 2 reads the same shield as mine (0 after expiry)", () => {
	const dealtByBulb = (foe) => {
		const w = shieldWorld(foe, { chips: [shieldSpark(), punyBulb(bulbKit())] })
		w.me.level = 49
		w.me.summon = () => 1
		const bulb = bulbOnField(w, 20, [8, 4])
		bulb.chips = [bulbKit()[1]]
		Fight.getAllies = () => [w.me, bulb]
		const best = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2, bulbProfile }).result.best
		// PV perdus par la cible au-delà de mes dégâts : le caillou de mon bulbe (18 x 1,16 x 1,0048 = 20,98 sans bouclier ; 0 sous 73).
		return 1000 - best.state.enemies[0].life - best.steps.reduce((sum, step) => sum + step.outcome.damage, 0)
	}
	near(dealtByBulb(shieldedFoe()), 18 * 1.16 * 1.0048, "pebble at simulated turn 2")
	assert.equal(dealtByBulb([10, 5, 1000, { absoluteShield: 73 }]), 0, "shield without readable effect: still 73 for the bulb")
})

test("shieldAt (fiche 118): effects expire at their turns, unexplained shield stays, vulnerabilities expire too", () => {
	const effect = (type, value, turns, item = 99) => ({ type, relative: type === 5 || type === 54 || type === 26 ? value : 0,
		absolute: type === 6 || type === 37 || type === 27 ? value : 0, turns, item })
	const at = (reading, depth = 4) => Array.from({ length: depth }, (_, k) => { const s = shieldAt(reading, k); return [s.absolute, s.relative] })
	assert.deepEqual(at({ relative: 0, absolute: 73, effects: [effect(6, 73, 1)], casts: [] }), [[73, 0], [0, 0], [0, 0], [0, 0]])
	assert.deepEqual(at({ relative: 0, absolute: 73, effects: [effect(6, 73, 2)], casts: [] }), [[73, 0], [73, 0], [0, 0], [0, 0]])
	assert.deepEqual(at({ relative: 0, absolute: 73, effects: [effect(6, 73, -1)], casts: [] }), [[73, 0], [73, 0], [73, 0], [73, 0]], "permanent")
	assert.deepEqual(at({ relative: 0, absolute: 90, effects: [effect(6, 73, 1)], casts: [] }), [[90, 0], [17, 0], [17, 0], [17, 0]], "17 unexplained")
	assert.deepEqual(at({ relative: 20, absolute: -25, effects: [effect(27, -25, 1), effect(5, 20, 2)], casts: [] }),
		[[-25, 20], [0, 20], [0, 0], [0, 0]], "absolute vulnerability expires, relative shield after 2 turns")
	assert.deepEqual(at({ relative: 0, absolute: 15, effects: [effect(37, 15, 1)], casts: [] }, 2), [[15, 0], [0, 0]], "raw shield")
})

test("shieldAt (fiche 118): relaunch as soon as ready, every base cooldown; same chip replaces, stackable adds, not replaceable waits", () => {
	const part = (absolute, turns, stacks = false) => ({ type: 6, relative: 0, absolute, turns, stacks })
	const at = (reading, depth) => Array.from({ length: depth }, (_, k) => shieldAt(reading, k).absolute)
	// Prête au 2e tour adverse (recharge lue 2), recharge de base 3, durée 2 : lancée avant mes tours 2 et 5, elle couvre 2-3 et 5-6.
	assert.deepEqual(at({ relative: 0, absolute: 0, effects: [], casts: [{ item: 40, ready: 2, every: 3, locked: false, parts: [part(20, 2)] }] }, 7),
		[0, 0, 20, 20, 0, 20, 20])
	// Une fois par combat : une seule relance.
	assert.deepEqual(at({ relative: 0, absolute: 0, effects: [], casts: [{ item: 40, ready: 1, every: Infinity, locked: false, parts: [part(20, 1)] }] }, 4),
		[0, 20, 0, 0])
	const posed = { type: 6, relative: 0, absolute: 25, turns: 3, item: 40 }
	assert.deepEqual(at({ relative: 0, absolute: 25, effects: [posed], casts: [{ item: 40, ready: 1, every: 4, locked: false, parts: [part(20, 3)] }] }, 3),
		[25, 20, 20], "the same chip replaces its effect (Effect.createEffect)")
	assert.deepEqual(at({ relative: 0, absolute: 25, effects: [posed], casts: [{ item: 40, ready: 1, every: 4, locked: false, parts: [part(20, 3, true)] }] }, 3),
		[25, 45, 45], "stackable: added")
	assert.deepEqual(at({ relative: 0, absolute: 25, effects: [{ ...posed, item: 41 }], casts: [{ item: 40, ready: 1, every: 4, locked: false, parts: [part(20, 3)] }] }, 4),
		[25, 45, 45, 20], "another chip: added, each falls at its own turn")
	assert.deepEqual(at({ relative: 0, absolute: 25, effects: [{ ...posed, turns: 2 }], casts: [{ item: 40, ready: 1, every: 1, locked: true, parts: [part(20, 2)] }] }, 4),
		[25, 25, 20, 20], "not replaceable: posed once its effect is gone")
})

test("shieldReadingOf (fiche 118): shield effects and the shield chips that reach their caster, with resistance and expected critical", () => {
	const enemy = (chips, extra = {}) => ({ id: 2, life: 100, tp: 10, resistance: 10, agility: 100, summoned: false, absoluteShield: 0, relativeShield: 0, chips, ...extra })
	const foes = new Set([2, 5])
	// Armure 10 (lanceur, résistance 10, critique 10 %) : 0,9 x round(11) + 0,1 x round(14,3) = 11,3 ; recharge lue 2 : prête au 2e tour.
	const own = shieldReadingOf(enemy([armor(10, 2)]), [], foes)
	assert.deepEqual(own.casts.map((cast) => [cast.item, cast.ready, cast.every, cast.locked]), [[40, 2, 3, false]])
	near(own.casts[0].parts[0].absolute, 0.9 * 11 + 0.1 * 14)
	assert.equal(own.casts[0].parts[0].turns, 2)
	// Mur 4 à 5 % x 1,1, sans critique : jet uniforme de 4,4 à 5,5, arrondi du moteur 4 sur 0,1, 5 sur 1,0.
	const used = { currentCooldownOf: () => 1 }
	const wall = shieldReadingOf(enemy([chip(41, "wall", 3, 3, [shieldFeature(5, 4, 5, 2)], used)], { agility: 0 }), [], foes)
	near(wall.casts[0].parts[0].relative, (4 * 0.1 + 5 * 1.0) / 1.1, "expected engine rounding over the roll")
	// Puces qui ne protègent pas leur lanceur : portée min 2 sans zone (rempart), cibles sans le lanceur (dôme), PT insuffisants.
	const none = [
		chip(42, "rampart", 4, 2, [shieldFeature(5, 9, 10, 3, 30)], { minRange: 2, ...used }),
		chip(43, "dome", 4, 8, [shieldFeature(5, 11, 13, 3, 26)], { area: 5, ...used }),
		chip(44, "costly", 11, 3, [shieldFeature(6, 30, 30, 2)], used)
	]
	assert.deepEqual(shieldReadingOf(enemy(none), [], foes).casts, [])
	// Rempart à portée min 1 avec une zone cercle 1 : lancé sur une case voisine, il couvre son lanceur à 0,8.
	const near1 = shieldReadingOf(enemy([chip(45, "ring", 4, 2, [shieldFeature(6, 10, 10, 3)], { minRange: 1, area: 3, ...used })], { agility: 0, resistance: 0 }), [], foes)
	assert.deepEqual(near1.casts.map((cast) => cast.parts[0].absolute), [8])
	// Jamais employée (recharge lue 0 ou illisible, aucun effet d'elle sur lui) : pas de relance ; son effet sur lui : relancée.
	assert.deepEqual(shieldReadingOf(enemy([armor(10, 0), { ...armor(10), id: 46 }]), [], foes).casts, [])
	assert.deepEqual(shieldReadingOf(enemy([armor(10, 0)]), [{ type: 6, value: 11, turns: 1, caster: { id: 2 }, item: { id: 40 } }], foes).casts.map((cast) => cast.item), [40])
	// Effets lus : boucliers et vulnérabilités (signés), pas le reste ; puce une fois par combat : `every` infini.
	const target = enemy([{ ...armor(10, 1), cooldown: -1 }], { absoluteShield: 48, relativeShield: 5 })
	const bulb = { id: 5, tp: 4, resistance: 13, agility: 0, summoned: true }
	const helmet = chip(21, "helmet", 3, 3, [shieldFeature(6, 15, 15, 2, 30)], { currentCooldownOf: (entity) => entity === bulb ? 2 : 0 })
	const effects = [
		{ type: 6, value: 17, turns: 1, caster: bulb, item: helmet }, { type: 27, value: 25, turns: 2, caster: { id: 1 }, item: 77 },
		{ type: 5, value: 5, turns: 2, caster: target, item: { id: 41 } }, { type: 13, value: 30, turns: 2, caster: { id: 1 }, item: 78 }
	]
	const read = shieldReadingOf(target, effects, foes)
	assert.deepEqual([read.absolute, read.relative], [48, 5])
	assert.deepEqual(read.effects.map((e) => [e.type, e.absolute, e.relative, e.turns, e.item]), [[6, 17, 0, 1, 21], [27, -25, 0, 2, 77], [5, 0, 5, 2, 41]])
	assert.deepEqual(read.casts.map((cast) => [cast.item, cast.ready, cast.every]), [[40, 1, Infinity], [21, 2, 3]],
		"its own chip, then the helmet of its bulb (caster of a shield on it, an enemy of mine)")
	near(read.casts[1].parts[0].absolute, Math.round(15 * 1.13), "the bulb's resistance, its critical chance 0")
	// Lanceur hors des ennemis (moi, un allié) : pas de relance.
	assert.equal(shieldReadingOf(target, effects, new Set([2])).casts.length, 1)
})

// Fiche 126 : la marche d'un profil qui note le soin d'allié vise aussi la zone de soutien, cases d'où une puce de soin se lance sur un allié
// blessé (portée, motif, ligne de vue, cibles de ses effets). Fiche 137 : chaque zone compte les pas gagnés vers elle, pesés par ce que son
// action rapporte. Grille ouverte 25 x 11, moi en (6,5) à 3 PM, cure (portée 0 à 6), ennemi en (24,5) : la zone de tir (arme portée 1 à 6) est
// à 12 pas, celle de cure sur l'allié en (0,0) à 5.
const supportWorld = ({ allyLife = 100, chips = [cure()], walls = [], enemy = [24, 5] } = {}) => {
	const w = world({ chips, enemies: [[...enemy, 1000]], walls })
	const ally = { id: 7, name: "ally", life: allyLife, maxLife: 300, effects: [], launchedEffects: [], summoned: false, cell: w.cells.get("0,0") }
	ally.cell.entity = ally
	return { ...w, ally }
}
const crow = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
/** Pas de marche de chaque case de la grille (cases libres, hors `closed`) à l'ensemble `goals` : parcours en largeur indépendant du livre. */
const walkFrom = (w, goals, closed = () => false) => {
	const blocked = (cell) => cell.obstacle || (cell.entity !== null && cell.entity !== w.me) || closed(cell)
	const dist = new Map()
	const queue = []
	for (const cell of goals) if (!blocked(cell) && !dist.has(cell.id)) { dist.set(cell.id, 0); queue.push(cell) }
	for (let head = 0; head < queue.length; head++) {
		const cell = queue[head]
		for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
			const next = w.cells.get(`${cell.x + dx},${cell.y + dy}`)
			if (next === undefined || blocked(next) || dist.has(next.id)) continue
			dist.set(next.id, dist.get(cell.id) + 1)
			queue.push(next)
		}
	}
	return dist
}
const zoneOf = (w, center, from, to, pattern = () => true) =>
	[...w.cells.values()].filter((cell) => cell !== center && crow(cell, center) >= from && crow(cell, center) <= to && pattern(cell))
const noShot = (run) => run.trace.candidates.filter((step) => step.target === null && step.boosts.length === 0 && step.supports.length === 0 && step.allyAid === null)

// Fiche 126, réécrit par la fiche 137 (elle change ce qu'il attendait). Deux tirs du pistolet du monde valent 40 (2 x 20), la cure de l'allié
// blessé 40 PV au poids `allyHeal`. Fiche 126 : la zone la plus proche seule (cure, 5 pas), quel que soit le profil : 3 pas vers l'allié. Fiche
// 137 : poids de Kassbi (soin d'allié 0,5 : la cure vaut 20 < 40), la marche va vers la zone de tir ; soigneur (2 : 80 > 40), vers la cure.
// Progrès de chaque candidat sans tir : (40 x pas gagnés vers le tir + valeur de la cure x pas gagnés vers la cure) / (40 + valeur de la cure).
test("walk by zone (fiches 126 and 137): a striker walks to the firing zone, worth more; a healer to the cure range, worth more", () => {
	const healer = new LeekProfile({ selfHeal: 2, allyHeal: 2 })
	for (const [profile, care, east] of [[null, 20, true], [healer, 80, false]]) {
		const w = supportWorld()
		const run = planBeam(w.me, w.context, profile ?? w.profile, { depth: 1, allies: [w.ally] })
		const fire = walkFrom(w, zoneOf(w, w.foes[0].cell, 1, 6))
		const heal = walkFrom(w, zoneOf(w, w.ally.cell, 0, 6))
		assert.deepEqual([fire.get(w.me.cell.id), heal.get(w.me.cell.id)], [12, 5])
		for (const step of noShot(run)) {
			near(step.outcome.progress, (40 * (12 - fire.get(step.finalCell.id)) + care * (5 - heal.get(step.finalCell.id))) / (40 + care), step.key)
		}
		const first = run.result.best.steps[0]
		assert.equal(first.outcome.damage, 0)
		near(first.outcome.progress, 1, first.key)
		assert.equal(first.finalCell.x > w.me.cell.x, east, `${east ? "east, toward the firing zone" : "west, toward the ally"}: ${first.key}`)
	}
})

// Fiche 137 (combats 55154153 et 55154146 : Poireautecteur s'éloignait de Kassbi blessé, la zone de tir de la soigneuse protégée, qui ne valait
// rien, était la plus proche). Ennemi en (16,5) : la zone de tir est à 4 pas, plus proche que la cure (5 pas). Avant : la zone la plus proche
// seule, un soigneur allait à l'est (progrès 3). Après : la cure (80) vaut plus que les tirs (40), il va vers l'allié ; le journal donne chaque
// zone, sa valeur et ses pas. Seul, sans allié : une seule zone, aucune valeur lue, aucune ligne.
test("walk by zone (fiche 137): the firing zone nearer, a healer walks toward the wounded ally, whose cure is worth more", async () => {
	const { getLogConfig, LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
	const { captureLines } = await import("./helpers/turn-world.mjs")
	const healer = new LeekProfile({ selfHeal: 2, allyHeal: 2 })
	const previous = getLogConfig()
	const planning = new LogConfig(); planning.setAll(false).setEnabled(LOG_CONTEXT.PLANNING, true)
	try {
		initLeekLogging(planning)
		let w = supportWorld({ enemy: [16, 5] })
		let run
		let lines = captureLines(() => { run = planBeam(w.me, w.context, healer, { depth: 1, allies: [w.ally] }) })
		const fire = walkFrom(w, zoneOf(w, w.foes[0].cell, 1, 6))
		const heal = walkFrom(w, zoneOf(w, w.ally.cell, 0, 6))
		assert.deepEqual([fire.get(w.me.cell.id), heal.get(w.me.cell.id)], [4, 5])
		const first = run.result.best.steps[0]
		assert.equal(first.outcome.damage, 0)
		assert.ok(crow(first.finalCell, w.ally.cell) < crow(w.me.cell, w.ally.cell), `toward the ally (before: east, the nearest zone): ${first.key}`)
		near(first.outcome.progress, (40 * (4 - fire.get(first.finalCell.id)) + 80 * (5 - heal.get(first.finalCell.id))) / 120, first.key)
		assert.ok(lines.includes("[Book] walk zones: fire>#2 40.0 at 4, heal:cure>#7 80.0 at 5"), lines.join("\n"))
		w = supportWorld({ enemy: [16, 5] })
		lines = captureLines(() => { run = planBeam(w.me, w.context, healer, { depth: 1 }) })
		const alone = run.result.best.steps[0]
		assert.ok(alone.finalCell.x > w.me.cell.x && alone.outcome.progress === 3, `alone: the steps toward the firing zone, ${alone.key}`)
		assert.ok(!lines.some((line) => line.startsWith("[Book] walk zones")), lines.join("\n"))
	} finally {
		initLeekLogging(previous)
	}
})

test("support walk (fiche 126), guards: alone, an unhurt ally out of danger, or a profile that does not value ally heal: the walk is unchanged", () => {
	const progressByCell = (run) => new Map(noShot(run).map((step) => [step.finalCell.id, step.outcome.progress]))
	let w = supportWorld()
	const alone = planBeam(w.me, w.context, w.profile, { depth: 1 })
	const east = alone.result.best.steps[0]
	assert.ok(east.finalCell.x > w.me.cell.x && east.outcome.progress === 3, `alone: toward the firing zone, ${east.key}`)
	const reference = progressByCell(alone)
	w = supportWorld({ allyLife: 300 })
	const unhurt = planBeam(w.me, w.context, w.profile, { depth: 1, allies: [w.ally] })
	assert.deepEqual(progressByCell(unhurt), reference, "unhurt ally, no danger on its cell (hand-made map: no reach)")
	assert.equal(unhurt.result.best.steps[0].key, east.key)
	w = supportWorld()
	const striker = new LeekProfile({ allyHeal: 0 })
	assert.deepEqual(progressByCell(planBeam(w.me, w.context, striker, { depth: 1, allies: [w.ally] })), reference, "allyHeal 0: no support zone")
	// Puce de soin dont les effets n'atteignent pas un allié (cibles : lanceur, non-invocations, invocations ; moteur `Attack.filterTarget`).
	w = supportWorld({ chips: [chip(13, "self cure", 4, 2, [{ ...feature(2, 40, 40), targets: 28 }])] })
	assert.deepEqual(progressByCell(planBeam(w.me, w.context, w.profile, { depth: 1, allies: [w.ally] })), reference, "a heal of the caster only")
})

// Fiche 130 (réécrit ; fiche 126 : un allié indemne qu'un ennemi peut atteindre entrait dans la zone, la marche allait vers lui). Le tour 1 ne
// sait rien lui lancer (pas de soin sans PV manquants, aucun bouclier d'allié) : la zone ne garde que l'aide notée, il n'y entre plus, la marche
// va vers la zone de tir. J5.1 : 63 tours de Poireautecteur sur 131 avec Kassbi « exposed » seulement, 55133602 immobile 20 tours. Allié blessé :
// depuis la fiche 137, un profil de soigneur (sa cure vaut 80, plus que les tirs, 40) ; aux poids de Kassbi, la zone de tir vaut plus.
test("support walk (fiche 130): an unhurt ally that an enemy can reach is not in the zone, nothing turn 1 notes aids it", async () => {
	const { getLogConfig, LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
	const healer = new LeekProfile({ selfHeal: 2, allyHeal: 2 })
	const reached = (limit, allyLife = 300) => {
		const w = supportWorld({ allyLife })
		const known = w.context.threat
		const threat = new ThreatMap(w.me.id, 1, new Map([...known.entries()].map((entry) => [entry.cell.x * 4096 + entry.cell.y, entry])),
			{ candidateCells: known.candidateCells, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 },
			undefined, undefined, (enemyId) => (distance) => distance <= limit ? { enemyId, name: "enemy0", damage: 40 } : null)
		const lines = [], original = console.log, previous = getLogConfig()
		console.log = (...args) => { lines.push(args.join(" ")) }
		const planning = new LogConfig(); planning.setAll(false).setEnabled(LOG_CONTEXT.PLANNING, true)
		initLeekLogging(planning)
		try { return { step: planBeam(w.me, { ...w.context, threat }, healer, { depth: 1, allies: [w.ally] }).result.best.steps[0], lines } }
		finally { console.log = original; initLeekLogging(previous) }
	}
	// L'ennemi en (24,5) est à 29 de l'allié en (0,0) : il peut l'atteindre.
	const exposed = reached(29)
	assert.ok(exposed.step.finalCell.x > 6 && exposed.step.outcome.progress === 3, `toward the firing zone (before: toward the ally), ${exposed.step.key}`)
	assert.ok(!exposed.lines.some((line) => line.startsWith("[Book] support walk")), exposed.lines.join("\n"))
	const wounded = reached(29, 100)
	assert.ok(crow(wounded.step.finalCell, { x: 0, y: 0 }) === 8, `wounded: toward the cure range, ${wounded.step.key}`)
	assert.ok(wounded.lines.includes("[Book] support walk: ally #7 missing 200"), wounded.lines.join("\n"))
})

// Fiche 130 : seule l'aide que le tour 1 sait lancer trace la zone. Un casque (bouclier, cibles alliées) n'est jamais lancé sur un allié au
// tour 1 : avec lui seul, un allié blessé n'ouvre aucune zone (avant : ses cases traçaient la zone sans qu'aucune action n'y rapporte).
test("support walk (fiche 130): a shield chip alone traces no support zone, even for a wounded ally", () => {
	const progressByCell = (run) => new Map(noShot(run).map((step) => [step.finalCell.id, step.outcome.progress]))
	let w = supportWorld()
	const reference = progressByCell(planBeam(w.me, w.context, w.profile, { depth: 1 }))
	w = supportWorld({ chips: [chip(21, "helmet", 3, 3, [shieldFeature(6, 15, 15, 2, 30)])] })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, allies: [w.ally] })
	assert.deepEqual(progressByCell(run), reference, "the walk of a leek alone")
	assert.ok(run.result.best.steps[0].finalCell.x > w.me.cell.x, run.result.best.steps[0].key)
})

// Fiche 130. Entrer dans un danger D coûte defense x 0,5 x D ; l'état simulé suivant perd 0,5 x D PV (fiche 176). Le soin de soi y était
// crédité sur cette perte (selfHeal 2 : 2 PV de score par PV soigné), d'où la boucle « entrer dans le danger, puis se soigner » (55133604 tour 10 ;
// J5.1 : 25 tours de Poireautecteur rejoués). Depuis, sur tout l'enchaînement, le soin crédité ne dépasse pas les PV manquants au tour réel ;
// l'état regagne toujours ce que le soin rend (`TurnStep.restored`). Danger 150 à l'est (x >= 7), cure de 100, ennemi hors de portée.
test("self heal (fiche 130): over a chain, the heal credited never exceeds the HP missing at the real turn; the state still regains it", () => {
	const healer = new LeekProfile({ selfHeal: 2, allyHeal: 2 })
	for (const life of [300, 250]) {
		const w = world({ life, chips: [cure(100)], enemies: [[24, 5, 1000]], danger: (cell) => cell.x >= 7 ? 150 : 0 })
		const run = planBeam(w.me, w.context, healer, { depth: 3, deepen: true })
		for (const node of run.result.beam) {
			let left = 300 - life
			for (const step of node.steps) {
				assert.ok(step.outcome.heal <= left + 1e-9, `life ${life}: ${node.steps.map((s) => `${s.key} heal ${s.outcome.heal}`).join(" > ")}`)
				left -= step.outcome.heal
			}
		}
		if (life === 300) assert.equal(run.result.best.steps[0].danger, 0, `full HP: no step into the danger to heal it back, ${run.result.best.steps[0].key}`)
		const steps = run.result.beam.flatMap((node) => node.steps)
		assert.ok(steps.every((step) => step.restored >= step.outcome.heal - 1e-9), "the state regains at least the heal credited")
	}
})

test("support walk (fiche 126): the zone follows the launch pattern and the line of sight of the chip", () => {
	// Puce en ligne seulement (motif 1), vue exigée ; un mur en (0,3) cache la colonne x = 0 au-delà (y >= 3).
	const line = chip(13, "line cure", 4, 2, [feature(2, 40, 40)], { launchType: 1, needsLos: true })
	const w = supportWorld({ chips: [line], walls: [[0, 3]] })
	const sees = (from, to) => {
		if (from.x !== to.x && from.y !== to.y) return true
		for (const cell of w.cells.values()) {
			const between = from.x === to.x ? cell.x === from.x && cell.y > Math.min(from.y, to.y) && cell.y < Math.max(from.y, to.y)
				: cell.y === from.y && cell.x > Math.min(from.x, to.x) && cell.x < Math.max(from.x, to.x)
			if (between && cell.obstacle) return false
		}
		return true
	}
	Field.lineOfSight = sees
	const support = zoneOf(w, w.ally.cell, 0, 6, (cell) => !cell.obstacle && (cell.x === 0 || cell.y === 0) && sees(cell, w.ally.cell))
	assert.deepEqual(support.map((cell) => `${cell.x},${cell.y}`).sort(), ["0,1", "0,2", "1,0", "2,0", "3,0", "4,0", "5,0", "6,0"])
	// Fiche 137 (réécrit : le progrès était les pas vers la zone la plus proche) : chaque zone pèse ce qu'elle rapporte, les tirs 40, la cure 20
	// (poids de Kassbi) ; le progrès de chaque candidat lit les pas vers cette zone de soutien.
	const fire = walkFrom(w, zoneOf(w, w.foes[0].cell, 1, 6))
	const walk = walkFrom(w, support)
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, allies: [w.ally] })
	assert.deepEqual([fire.get(w.me.cell.id), walk.get(w.me.cell.id)], [12, 5], "(6,5) to (6,0)")
	for (const step of noShot(run)) {
		near(step.outcome.progress, (40 * (12 - fire.get(step.finalCell.id)) + 20 * (5 - walk.get(step.finalCell.id))) / 60, step.key)
	}
	near(run.result.best.steps[0].outcome.progress, 1)
})

// Fiche 127 : la route du progrès (marche vers la zone de tir ou de soutien) ne traverse aucune case sous le danger forfaitaire d'un coffre
// vivant (`chestDangerOf`, portée `CHEST_REACH` = 7), et la zone n'en garde aucune. Monde inspiré du tour 14 du combat 55129193 (grille ouverte
// 34 x 21) : moi en (13,10) à 5 PM, coffre en (20,9), à 8 cases (juste hors de sa portée), ennemi en (28,10). Chaque pas qui rapproche de la
// zone de tir entre dans celle du coffre ; le détour par le sud la contourne. Avant : la route passait par le coffre, chaque pas du détour
// avait un progrès nul ou négatif, et le meilleur tour restait sur (13,10) (note 0, aux profondeurs 1 et 3).
const CHEST_STEPS = 7
/** Plan du livre (profondeur 1) dans le monde du coffre ; `chest` null : sans coffre. La classe `Chest` du jeu n'existe que pendant le plan. */
const chestRun = ({ chest = [20, 9], enemy = [28, 10] } = {}) => {
	globalThis.Chest = class Chest {}
	try {
		const w = world({ me: [13, 10], mp: 5, enemies: [[...enemy, 1000]], width: 34, height: 21, chests: chest === null ? [] : [[...chest, 4848]] })
		return { w, run: planBeam(w.me, w.context, w.profile, { depth: 1 }) }
	} finally {
		delete globalThis.Chest
	}
}
const underChest = (w) => (cell) => w.irons.some((chest) => crow(cell, chest.cell) <= CHEST_STEPS)
/** Progrès attendu de chaque case : pas de marche (hors `closed`) de ma case à la zone de tir (arme, portée 1 à 6) moins ceux de la case ; 0 sans route. */
const walkProgress = (w, closed) => {
	const walk = walkFrom(w, zoneOf(w, w.foes[0].cell, 1, 6), closed)
	const start = walk.get(w.me.cell.id)
	return { start, expected: (cell) => start === undefined || !walk.has(cell.id) ? 0 : start - walk.get(cell.id) }
}

test("chest walk (fiche 127): the walk toward the firing zone goes around the zone of a living chest; the chosen step has a positive progress", () => {
	const { w, run } = chestRun()
	assert.equal(crow(w.me.cell, w.irons[0].cell), 8, "just out of the chest reach")
	const { start, expected } = walkProgress(w, underChest(w))
	assert.equal(start, 23, "detour of 23 steps (straight: 9)")
	for (const step of noShot(run)) assert.equal(step.outcome.progress, expected(step.finalCell), step.key)
	const first = run.result.best.steps[0]
	assert.equal(first.outcome.damage, 0)
	assert.ok(first.outcome.progress > 0, `the chosen step walks the detour (before: it stays on its cell): ${first.key}`)
	assert.ok(!underChest(w)(first.finalCell), `out of the chest reach: ${first.key}`)
})

test("chest walk (fiche 127), guard: without a chest the walk is unchanged (straight route, all cells open)", () => {
	const { w, run } = chestRun({ chest: null })
	const { start, expected } = walkProgress(w)
	assert.equal(start, 9)
	for (const step of noShot(run)) assert.equal(step.outcome.progress, expected(step.finalCell), step.key)
	assert.equal(run.result.best.steps[0].outcome.progress, 5, "five steps east, straight")
})

test("chest walk (fiche 127): a firing zone entirely under the chest leaves no route, every progress is 0", () => {
	// Coffre contre l'ennemi : toute case à 6 au plus de l'ennemi est à 7 au plus du coffre.
	const { w, run } = chestRun({ chest: [27, 10] })
	assert.ok(zoneOf(w, w.foes[0].cell, 1, 6).every(underChest(w)), "the whole firing zone is under the chest")
	assert.ok(noShot(run).length > 0)
	for (const step of noShot(run)) assert.equal(step.outcome.progress, 0, step.key)
})

// Fiche 138 : le progrès compte aussi sur une étape qui tire, depuis sa case de tir (`TurnOutcome.shotProgress`) : un repli après le tir paie
// les pas qu'il perd vers la zone de tir, l'approche reste payée par les dégâts. Combat 55176457 (nul contre un soigneur) : Kassbi avance de
// 3 cases, tire 3 étincelles et revient sur sa case de départ, à danger 0 ; en duel au risque × 0 le danger ne coûte rien, la case de tir et
// le repli ont le même score et le départage par le danger rendait le repli. Monde : soigneur immobile à 13 cases, hors de vue, que seule
// l'étincelle (portée 10, sans ligne de vue) atteint, après 3 pas ; danger 120 à 11 cases de lui ou moins.
const toHealer = (cell) => Math.abs(cell.x - 15) + Math.abs(cell.y - 5)
const outOfSightHealer = () => {
	const w = world({ me: [2, 5], mp: 6, chips: [sparkChip()], enemies: [[15, 5, 2000, { mp: 0, chips: [cure()] }]], danger: (cell) => toHealer(cell) <= 11 ? 120 : 0 })
	globalThis.Field.lineOfSight = () => false
	return w
}
const RISK_FREE_DUEL = { active: true, accept: 1.5, riskScale: 0, beyond: 2 }

test("progress after a shot (fiche 138): duel at risk x0, healer out of sight, only the spark in range: the turn ends on the firing cell, not back on the safe start", () => {
	for (const depth of [1, 3]) {
		const w = outOfSightHealer()
		const run = planBeam(w.me, w.context, w.profile, { depth, deepen: true, standoff: RISK_FREE_DUEL })
		const first = run.result.best.steps[0]
		assert.ok(first.outcome.damage > 0, `depth ${depth}: the spark is fired (${first.key})`)
		assert.ok(toHealer(first.finalCell) <= 10, `depth ${depth}: ends in spark range of the healer, at ${toHealer(first.finalCell)} (before: back out of reach, danger 0) (${first.key})`)
		// Le repli candidat (moindre danger) paie les pas perdus depuis sa case de tir : 3 pas de ma case à la zone de tir, aucun depuis la case de tir.
		const retreat = run.trace.candidates.find((step) => step.outcome.damage > 0 && step.finalCell !== step.shotCell && step.danger === 0)
		assert.ok(retreat !== undefined, `depth ${depth}: a retreat after the shot is a candidate`)
		assert.equal(retreat.outcome.shotProgress, 3, "the firing cell is 3 steps closer to the firing zone than my cell")
		assert.ok(retreat.outcome.progress < 3 && retreat.score < first.score, `the retreat pays the steps it loses: ${retreat.key} ${retreat.score} < ${first.score}`)
	}
})

test("progress after a shot (fiche 138), guard: out of duel the retreat that avoids a real danger is kept (0 instead of 120)", () => {
	for (const depth of [1, 3]) {
		const w = outOfSightHealer()
		const first = planBeam(w.me, w.context, w.profile, { depth, deepen: true }).result.best.steps[0]
		assert.ok(first.outcome.damage > 0, `depth ${depth}: the spark is fired (${first.key})`)
		assert.ok(first.finalCell !== first.shotCell && toHealer(first.finalCell) > 11, `depth ${depth}: retreat out of the danger (${first.key})`)
		assert.equal(first.danger, 0)
	}
})

test("progress after a shot (fiche 138), objective: a step that shoots counts the steps won or lost from its firing cell, for every profile", () => {
	const shot = { damage: 40, heal: 0, shield: 0, exposed: 0, progress: 3, kills: false, won: false, tpSpent: 9, boostsCast: 0 }
	for (const objective of [OBJECTIVES.damage, objectiveOf(BULB_WEIGHTS)]) {
		const attack = objective.score({ ...shot, progress: 0 })
		assert.equal(objective.score(shot), attack, `${objective.name}: ends on its firing cell, the approach is paid by the damage`)
		assert.equal(objective.score({ ...shot, progress: 0, shotProgress: 3 }), attack - 1.25 * 3, `${objective.name}: a retreat after the shot pays the 3 steps it loses`)
		assert.equal(objective.score({ ...shot, progress: 4, shotProgress: 3 }), attack + 1.25, `${objective.name}: a step forward after the shot counts`)
		assert.equal(objective.score({ ...shot, damage: 0 }), 1.25 * 3, `${objective.name}: no shot, the whole progress`)
	}
})

// Fiche 140 : une zone de tir par ennemi visé, pesée par le meilleur tir sur lui (`walkOf`). Combat 55176457 (nul contre Evoleektion) : la
// zone de tir était unique pour tous les visés ; le bulbe #5 (9 PV), à portée d'étincelle de la case de repli, y mettait cette case, et le repli
// après le tir ne payait rien (fiche 138 sans effet). Monde de la fiche 138 (soigneur à 13 cases, hors de vue, seule l'étincelle à portée
// après 3 pas, duel au risque × 0) et un ennemi faible (3 PV) en (2,0), à 5 cases de ma case : toute case de repli à danger 0 reste à sa
// portée. Avant : zone unique, le repli finit dans la zone, progrès 0 à la case de tir comme à la case finale ; le départage par le danger
// rendait le repli. Après : sa zone ne vaut que son tir (3 PV et la prime : 4,5), celle du soigneur 44 (pistolet et 2 étincelles) ; le repli
// paie les pas perdus vers le soigneur, pesés par leur valeur. Fiche 193 : l'ennemi faible est une invocation ; poireau non dernier, sa mort
// vaudrait la base mesurée (434 et plus) et le tour le tuerait.
const weakNearRetreat = () => {
	const w = world({ me: [2, 5], mp: 6, chips: [sparkChip()], enemies: [[15, 5, 2000, { mp: 0, chips: [cure()] }], [2, 0, 3, { mp: 0, summoned: true }]],
		danger: (cell) => toHealer(cell) <= 11 ? 120 : 0 })
	globalThis.Field.lineOfSight = () => false
	w.context.hitMe = () => true
	return w
}

test("fire zone per target (fiche 140): a weak enemy near the retreat no longer hides the steps lost toward the strong one, the turn ends on the firing cell", async () => {
	const { getLogConfig, LOG_CONTEXT } = await import("../dist/Toolbox/Logger.js")
	const { captureLines } = await import("./helpers/turn-world.mjs")
	const previous = getLogConfig()
	const planning = new LogConfig(); planning.setAll(false).setEnabled(LOG_CONTEXT.PLANNING, true)
	try {
		initLeekLogging(planning)
		for (const depth of [1, 3]) {
			const w = weakNearRetreat()
			let run
			const lines = captureLines(() => { run = planBeam(w.me, w.context, w.profile, { depth, deepen: true, standoff: RISK_FREE_DUEL }) })
			const first = run.result.best.steps[0]
			assert.ok(first.outcome.damage > 0 && first.target?.enemy === w.foes[0], `depth ${depth}: the sparks are fired at the healer (${first.key})`)
			assert.ok(toHealer(first.finalCell) <= 10, `depth ${depth}: ends in spark range of the healer, at ${toHealer(first.finalCell)} (before: back out of reach, danger 0) (${first.key})`)
			// Le repli candidat (moindre danger) : pas perdus de sa case de tir à sa case finale vers chaque zone, pesés par sa valeur (parcours
			// indépendant du livre ; zone : cases d'où l'étincelle, portée 0 à 10 sans vue, touche l'ennemi, hors des cases des ennemis).
			assert.ok(lines.includes("[Book] walk zones: fire>#2 44.0 at 3, fire>#3 4.5 at 0"), lines.filter((line) => line.startsWith("[Book]")).join("\n"))
			const enemyCell = (cell) => w.foes.some((foe) => foe.cell === cell)
			const healer = walkFrom(w, zoneOf(w, w.foes[0].cell, 0, 10, (cell) => !enemyCell(cell)))
			const weak = walkFrom(w, zoneOf(w, w.foes[1].cell, 0, 10, (cell) => !enemyCell(cell)))
			const retreat = run.trace.candidates.find((step) => step.outcome.damage > 0 && step.target?.enemy === w.foes[0] && step.finalCell !== step.shotCell && step.danger === 0)
			assert.ok(retreat !== undefined, `depth ${depth}: a retreat after the shot is a candidate`)
			const lost = (zone) => zone.get(retreat.shotCell.id) - zone.get(retreat.finalCell.id)
			assert.ok(lost(healer) < 0 && lost(weak) === 0, `${retreat.key}: the retreat leaves the healer's zone, stays in the weak enemy's`)
			near(retreat.outcome.progress - retreat.outcome.shotProgress, (44 * lost(healer) + 4.5 * lost(weak)) / 48.5, retreat.key)
			assert.ok(retreat.score < first.score, `the retreat pays the steps it loses: ${retreat.key} ${retreat.score} < ${first.score}`)
		}
	} finally {
		initLeekLogging(previous)
	}
})

// Fiche 140, garde : un seul ennemi visé, une seule zone de tir (la même qu'avant) : décision, unités de travail et progrès de chaque candidat
// inchangés (valeurs relevées avant la fiche, sur le monde de la fiche 138). Duel : une étape sans dégâts garde son danger entier (`duelRiskOf`) :
// profondeur 3, travail 7 945 → 8 586 (les tours simulés sans tir paient le danger, d'autres nœuds développés) ; décision et profondeur 1 inchangées.
test("fire zone per target (fiche 140), guard: a single target, decision, work units and progress of every candidate unchanged", () => {
	const frozen = { 1: ["130:130:2:1x3:0:0", 324], 3: ["130:130:2:1x3:0:0", 8586] }
	for (const depth of [1, 3]) {
		const w = outOfSightHealer()
		const run = planBeam(w.me, w.context, w.profile, { depth, deepen: true, standoff: RISK_FREE_DUEL })
		const zone = walkFrom(w, zoneOf(w, w.foes[0].cell, 0, 10))
		for (const step of run.trace.candidates) assert.equal(step.outcome.progress, zone.get(w.me.cell.id) - zone.get(step.finalCell.id), step.key)
		assert.deepEqual([run.result.best.steps[0].key, run.work], frozen[depth], `depth ${depth}`)
	}
})

// Manche Battle royale du tournoi d'IA (26 décembre 2026, 10 poireaux) : coupée par la réserve, la lecture du tour joué ne gardait que des cases
// de tir (4 sur 142) et le livre ne pouvait pas s'écarter. La case la moins dangereuse de la zone est lue en deuxième (`shelterSecond`).
test("played turn: the least dangerous cell of the zone is read second, right after the first firing cell", () => {
	// Moi en (6,5), 3 PM ; l'ennemi en (13,5). Le danger croît vers lui : la seule case sans danger est (3,5), la plus loin de lui.
	const w = world({ enemies: [[13, 5, 1000]], threats: (cell) => [[2, 100 * Math.max(0, cell.x - 3) + 10 * Math.abs(cell.y - 5)]] })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, everyCandidate: true })
	const order = []
	for (const step of run.trace.candidates) {
		const key = `${step.shotCell.x},${step.shotCell.y}`
		if (!order.includes(key)) order.push(key)
	}
	assert.equal(order[1], "3,5", order.join(" "))
	assert.notEqual(order[0], "3,5")
})

// Cohésion (demande de Kassbi, 1er janvier 2027) : en équipe et en combat d'éleveur, la marche mène aussi vers les cases à 6 cases au plus du
// poireau allié le plus proche de niveau au moins égal au mien ; hors de ces combats, pas de zone de groupe.
test("team and farmer fights: the walk also leads within 6 cells of the nearest ally leek of my level or more (cohesion)", async () => {
	const { COHESION_RADIUS, COHESION_SHARE } = await import("../dist/Classes/Plannification/BookObjective.js")
	assert.equal(COHESION_RADIUS, 6)
	assert.equal(COHESION_SHARE, 0.5)
	const progress = (type, friends) => {
		const w = world({ enemies: [[22, 5, 1000]] })
		const allies = friends.map(([x, y, level], i) => ({ id: 20 + i, name: `ally${i}`, level, life: 400, maxLife: 400, cell: w.cells.get(`${x},${y}`) }))
		for (const ally of allies) ally.cell.entity = ally
		Object.assign(globalThis.Fight, { type, getAllies: () => [w.me, ...allies] })
		const run = planBeam(w.me, w.context, w.profile, { depth: 1, everyCandidate: true })
		delete globalThis.Fight.type
		const at = (x, y) => run.trace.candidates.find((step) => step.finalCell.x === x && step.finalCell.y === y && step.outcome.damage === 0)?.outcome.progress
		return { toward: at(6, 8), away: at(6, 2) }
	}
	const solo = progress(0, [[2, 10, 30]])
	assert.equal(solo.toward, solo.away, `solo: no group zone ${JSON.stringify(solo)}`)
	for (const type of [1, 2]) {
		const team = progress(type, [[2, 10, 30]])
		assert.ok(team.toward > team.away, `type ${type}: toward the ally is worth more ${JSON.stringify(team)}`)
	}
	// Un allié plus faible plus proche ne l'emporte pas sur le plus fort : la zone reste vers le poireau de niveau au moins égal.
	const weak = progress(2, [[2, 10, 30], [6, 0, 10]])
	assert.ok(weak.toward > weak.away, `the stronger ally leads ${JSON.stringify(weak)}`)
})
