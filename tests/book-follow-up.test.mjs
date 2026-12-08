// « Achever puis entamer » : un plan du livre qui tue sa cible A avec une partie de ses PT frappe un 2e ennemi B depuis la même case
// avec le reste (`BookBeam.ts` `FollowUp`, `TacticalPlan.followUp`), noté par le même score que les autres candidats.
import assert from "node:assert/strict"
import test from "node:test"
import { captureLines } from "./helpers/turn-world.mjs"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam, planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")
const { stayStill } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { expandTurn } = await import("../dist/Classes/Plannification/BeamExpand.js")
const { selectTop } = await import("../dist/Classes/Plannification/BeamRank.js")
const { KILL_CERTAINTY } = await import("../dist/Classes/Plannification/BeamKill.js")
const { resetBookCache, catalogFor } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { BookBudget } = await import("../dist/Classes/Plannification/BookBudget.js")
const { executeTacticalPlan } = await import("../dist/Classes/Plannification/TacticalExecution.js")
const { AREA_LASER_LINE } = await import("../dist/Classes/Context/LaserLine.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const quiet = () => { const config = new LogConfig(); config.setAll(false); initLeekLogging(config) }
const planningLogs = () => { const config = new LogConfig(); config.setAll(false); config.setEnabled("planning", true); initLeekLogging(config) }
quiet()

const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const magnum = (extra = {}) =>
	({ id: 1, name: "magnum", cost: 5, minRange: 1, maxRange: 7, needsLos: false, launchType: 7, maxUses: 2, area: 1, features: [feature(1, 75, 75)], ...extra })
const chip = (id, name, cost, cooldown, damage, extra = {}) => ({
	id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 7, needsLos: false, launchType: 7, maxUses: -1, area: 1,
	features: [feature(1, damage, damage)], ...extra
})
const flame = () => chip(10, "flame", 4, 2, 55)
const spark = () => chip(11, "spark", 3, 1, 40)
const range = (item, from, to) => {
	const distance = Math.abs(from.x - to.x) + Math.abs(from.y - to.y)
	return distance >= item.minRange && distance <= item.maxRange
}

/**
 * Tour 4 du 2 contre 2 analysé, réduit : moi en (6,5), 12 PT, sans PM ; magnum (5 PT, 75) en main, flame (4 PT, 55) et spark (3 PT, 40).
 * A (#2, 81 PV) en (10,5), B (#3, 400 PV) en (10,7). Danger de chaque case : A 60, B 100 (`ThreatMap.breakdownAt`). Exécution simulée :
 * `rolls` (dégâts réels par item), `events` (lancers et tirs), refus natifs par `refuse(item, target)`.
 */
function world({ weapon = magnum(), enemies = [[10, 5, 81], [10, 7, 400]], threats = () => [[2, 60], [3, 100]], rolls = {}, refuse = () => false } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const events = []
	const hit = (item, target) => { target.life -= rolls[item.name] ?? item.features[0].minValue }
	const me = {
		id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp: 0, tp: 12, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips: [flame(), spark()], effects: [], launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) },
		canUseChip(c, target) { return target.life > 0 && range(c, this.cell, target.cell) && !refuse(c, target) },
		useChip(c, target) { this.tp -= c.cost; hit(c, target); events.push(`${c.name}>#${target.id}`); return 1 },
		canUseWeapon(target, w = this.weapon) { return target.life > 0 && range(w, this.cell, target.cell) && !refuse(w, target) },
		useWeapon(target) { this.tp -= this.weapon.cost; hit(this.weapon, target); events.push(`${this.weapon.name}>#${target.id}`); return 1 },
		setWeapon(w) { this.tp -= 1; this.weapon = w; events.push(`equip ${w.name}`); return 1 }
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
		const breakdown = threats(cell).map(([enemyId, damage]) => ({ enemyId, name: `#${enemyId}`, damage }))
		return [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: breakdown.reduce((sum, part) => sum + part.damage, 0), breakdown }]
	})), { candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, foes, events, cells, profile: new LeekProfile(), context: { reachable, threat } }
}
const names = (run, combo) => combo.items.map((i) => run.catalog.book.items[i].ref.name).join("+")
const bestOf = (steps, keep) => steps.filter(keep).sort((a, b) => b.score - a.score)[0]

test("regression (2 v 2, turn 4): the beam finishes A with 7 TP and hits B with the 5 left, instead of spending everything on one enemy", () => {
	// Tout sur B : 170 - 0,5 x (60 + 100) = 90. Tout sur A : 81 + 0,5 x 445,4 (prime) - 0,5 x 100 = 253,7. Achever A (flame + spark, 7 PT,
	// jet minimal 95 >= 81) puis magnum sur B (5 PT, 75) : 81 + 75 + 0,5 x 445,4 (prime sur A seul) - 0,5 x 100 = 328,7. Avant : B retenu (90).
	// Fiche 193 : A est un poireau qui n'est pas le dernier ennemi, la base de sa prime est 434 + 0,19 x 60 (sa part sur ma case) = 445,4
	// (avant : ses 81 PV ; tout sur A 71,5, achever puis entamer 146,5).
	const w = world()
	// Fiche 139 : les concurrents sont lus parmi chaque candidat du tour joué : construction complète (`everyCandidate`).
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, everyCandidate: true })
	const chosen = run.result.best.steps[0]
	assert.deepEqual([chosen.target.enemy.id, chosen.follow?.target.enemy.id], [2, 3], "A finished, then B (before: B alone, [3, undefined])")
	assert.deepEqual([names(run, chosen.combo), names(run, chosen.follow.combo)], ["flame+spark", "magnum"])
	assert.deepEqual([chosen.outcome.damage, chosen.outcome.killed, chosen.danger, chosen.tpUsed, chosen.score], [156, 445.4, 100, 12, 328.7])
	const allOnB = bestOf(run.trace.candidates, (step) => step.target?.enemy.id === 3)
	const allOnA = bestOf(run.trace.candidates, (step) => step.target?.enemy.id === 2 && step.follow === null)
	assert.deepEqual([allOnB.score, allOnA.score], [90, 253.7], "competitors still in the beam")
	// Deux tours : le tour 1 reste « achever puis entamer ».
	const deep = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true }).result.best.steps[0]
	assert.equal(deep.follow?.target.enemy.id, 3)
	// Plan : actions sur A, puis la suite ; PT et dégâts utiles totalisent les deux parties.
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 1 })
	assert.deepEqual([plan.target.id, plan.chips.map((c) => c.name).join("+"), plan.weaponShots], [2, "flame+spark", 0])
	assert.deepEqual([plan.followUp.target.id, plan.followUp.chips.length, plan.followUp.weaponSegments.map((s) => `${s.weapon.name}x${s.shots}`).join()], [3, 0, "magnumx1"])
	assert.deepEqual([plan.tpUsed, plan.usefulDamage, plan.followUp.usefulDamage, plan.danger], [12, 156, 75, 100])
})

test("nothing to finish: no follow-up candidate, the beam is unchanged", () => {
	// A à 200 PV : 12 PT (170 x 1) ne l'achèvent pas à coup sûr (jet minimal 170) ; aucune suite n'est lue.
	const w = world({ enemies: [[10, 5, 200], [10, 7, 400]] })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, everyCandidate: true })
	assert.ok(run.trace.candidates.every((step) => step.follow === null))
})

test("journal: beam, chosen and plan before execution show the follow-up", () => {
	const w = world()
	planningLogs()
	try {
		const lines = captureLines(() => executeTacticalPlan(w.me, planWithBook(w.me, w.context, w.profile, { depth: 1 })))
		assert.ok(lines.some((line) => line.startsWith("[Book] chosen: [") && line.includes("flame+spark>#2 puis magnum>#3")), lines.join("\n"))
		assert.ok(lines.some((line) => line.startsWith("[Book] beam 328.7") && line.includes("flame+spark>#2 puis magnum>#3")))
		const before = lines.find((line) => line.startsWith("[Tactical] plan before execution"))
		const json = JSON.parse(before.slice(before.indexOf("{")))
		assert.deepEqual([json.order.includes("follow-up"), json.followUp.target.id, json.followUp.weaponSegments[0].name, json.tp.planned], [true, 3, "magnum", 12])
	} finally { quiet() }
})

test("execution: A dies, then the follow-up goes to B", () => {
	const w = world()
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 1 })
	planningLogs()
	try {
		const lines = captureLines(() => executeTacticalPlan(w.me, plan))
		assert.deepEqual(w.events, ["flame>#2", "spark>#2", "magnum>#3"], "magnum already held: no swap")
		assert.ok(lines.includes("[Tactical] follow-up: #2 dead, actions on #3"), lines.join("\n"))
	} finally { quiet() }
	assert.deepEqual([w.foes[0].life <= 0, w.foes[1].life, w.me.tp], [true, 325, 0])
})

test("execution: A survives a low roll, then the follow-up goes to A when the native check accepts", () => {
	const w = world({ rolls: { flame: 30, spark: 30 } })
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 1 })
	planningLogs()
	try {
		const lines = captureLines(() => executeTacticalPlan(w.me, plan))
		assert.deepEqual(w.events, ["flame>#2", "spark>#2", "magnum>#2"])
		assert.ok(lines.includes("[Tactical] follow-up: #2 alive (21 PV), actions on #2 when native checks accept, else skipped"), lines.join("\n"))
	} finally { quiet() }
	assert.deepEqual([w.foes[0].life <= 0, w.foes[1].life], [true, 400])
})

test("execution: A survives the planned shots but dies during the follow-up, the next follow-up items go to B", () => {
	const pebble = chip(12, "pebble", 2, 1, 25)
	const w = world({ rolls: { flame: 30, spark: 30 } })
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 1 })
	// Pebble ajoutée à la suite après la planification, avec ses 2 PT.
	w.me.chips.push(pebble)
	w.me.tp = 14
	executeTacticalPlan(w.me, { ...plan, followUp: { ...plan.followUp, chips: [pebble] } })
	assert.deepEqual(w.events, ["flame>#2", "spark>#2", "pebble>#2", "magnum>#3"], "pebble finishes A (21 PV), the magnum then goes to B")
})

test("execution: a follow-up item the native check refuses is skipped, without a swap, and the next item is still tried", () => {
	// A survit, et ni le magnum ni pebble ne peuvent la viser : les deux sont sautés, aucun PT n'est dépensé pour équiper.
	const pebble = chip(12, "pebble", 2, 1, 15)
	const w = world({ rolls: { flame: 30, spark: 30 }, refuse: (item, target) => target.id === 2 && (item.name === "magnum" || item.name === "pebble") })
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 1 })
	w.me.chips.push(pebble)
	const shotgun = { ...magnum(), id: 5, name: "shotgun", cost: 3, maxUses: 1 }
	w.me.weapons.push(shotgun)
	const refused = { ...plan, followUp: { ...plan.followUp, chips: [pebble], weaponSegments: [...plan.followUp.weaponSegments, { weapon: shotgun, shots: 1 }] } }
	planningLogs()
	try {
		const lines = captureLines(() => executeTacticalPlan(w.me, refused))
		assert.ok(lines.includes("[Tactical] execution: chip unavailable: pebble"), lines.join("\n"))
		assert.ok(lines.includes("[Tactical] execution: follow-up weapon skipped: magnum on #2"))
	} finally { quiet() }
	assert.deepEqual(w.events, ["flame>#2", "spark>#2", "equip shotgun", "shotgun>#2"], "pebble and magnum skipped, the shotgun is still tried")
})

test("laser: a follow-up firing a laser is refused, the next plan of the beam replaces it", () => {
	// Laser en ligne (5 PT, 75) : B en (6,9), sur la colonne de ma case. Le meilleur plan achève A puis tire au laser sur B : écarté.
	const laser = magnum({ name: "laser", area: AREA_LASER_LINE, launchType: 1 })
	const w = world({ weapon: laser, enemies: [[10, 5, 81], [6, 9, 400]] })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	const top = run.result.best.steps[0]
	assert.equal(top.follow?.target.enemy.id, 3, "the beam's best plan has a laser follow-up")
	planningLogs()
	try {
		let plan = null
		const lines = captureLines(() => { plan = planWithBook(w.me, w.context, w.profile, { depth: 1 }) })
		assert.ok(lines.includes("[Book] follow-up with a laser: fallback"), lines.join("\n"))
		assert.ok(plan !== null && plan.followUp === undefined, "a plan without a laser follow-up")
		assert.ok(lines.some((line) => line.startsWith("[Book] chosen (beam rank 2, laser plans refused before)")))
	} finally { quiet() }
})

/** Ordre de `betterStep` (`BookBeam.ts`) : non létal d'abord, score, danger, PT, PM. */
const byRank = (a, b) => Number(a.lethal) - Number(b.lethal) || b.score - a.score || a.danger - b.danger || a.tpUsed - b.tpUsed ||
	a.beforeMp + a.afterMp - b.beforeMp - b.afterMp

test("simulated turn with follow-up candidates: pruned scoring identical to the built steps (retreat, duel, kill of both, 3 enemies)", () => {
	// A (#2, 81 PV) achevable en 7 PT ; B (#3) à 60 PV : magnum (jet minimal 75 >= 60) le tue aussi (suites dans les deux sens), achever les deux
	// gagne si C est mort. Fiche 188 : au tour simulé, la mise à mort sûre de la cible de la suite vaut c_1 (`win`, dernier si C est mort) ;
	// l'étape est le monde raté (jamais gagnée, la part de B gardée) ; la cible achevée reste tuée.
	// C (#4) : mort dans l'état (part retirée) ou vivant (3 ennemis : jamais de victoire). Parts : A 60 au nord, B 100 au sud, C 40.
	const parts = (cell) => ({ 2: cell.y <= 5 ? 60 : 10, 3: cell.y >= 5 ? 100 : 30, 4: 40 })
	for (const allowRetreat of [true, false]) for (const duel of [null, { accept: 2, riskScale: 0.5, beyond: 1 }]) for (const cLife of [0, 500]) {
		const w = world({ enemies: [[10, 5, 81], [10, 7, 60], [12, 5, 500]] })
		const catalog = catalogFor(w.me)
		const toZone = (cells) => ({ cells, byKey: new Map(cells.map((entry, i) => [entry.cell.x * 4096 + entry.cell.y, i])) })
		const env = () => {
			const budget = new BookBudget()
			budget.link(catalog.book)
			return {
				me: w.me, catalog, objective: objectiveOf(w.profile.weights), budget, rootMpGain: 0, mover: stayStill, allowRetreat, summon: null, duel,
				meter: { candidates: 0, retreat: 0, support: 0, summon: 0, lineOfSight: 0 },
				zone: (state, k, mp) => toZone([...computeReachableCells({ id: w.me.id, cell: state.cell }, mp, 4 + k).entries()]),
				dangerAt: (cell) => Object.values(parts(cell)).reduce((sum, value) => sum + value, 0), partAt: (cell, id) => parts(cell)[id] ?? 0,
				lineOfSight: () => true, aim: () => 0, supportAllowed: () => ({ heal: true, shield: true })
			}
		}
		const state = {
			cell: w.me.cell, life: 150, tp: 12, mp: 3, cooldowns: catalog.chips.map(() => 0), buffs: [], shields: [], bulbs: [],
			enemies: w.foes.map((enemy, i) => ({ enemy, cell: enemy.cell, life: i === 2 ? cLife : enemy.life })),
			held: catalog.book.items.findIndex((item) => item.ref === w.me.weapon)
		}
		const full = []
		const pruned = []
		expandTurn(env(), state, 1, full)
		expandTurn(env(), state, 1, pruned, 5)
		const label = `retreat ${allowRetreat}, ${duel === null ? "no duel" : "duel"}, C ${cLife}`
		const follows = full.filter((step) => step.follow !== null)
		assert.ok(follows.length > 0, `${label}: follow-up candidates`)
		assert.ok(follows.every((step) => !step.outcome.won), `${label}: no won step on a simulated turn`)
		assert.equal(follows.some((step) => step.win?.last === true && step.win.chance === KILL_CERTAINTY[1]), cLife === 0,
			`${label}: killing A and B wins, at c_1, only when they are the last two`)
		for (const step of follows) {
			// Danger : sans la part de la cible achevée ; celle de la cible de la suite reste (monde raté, fiche 188 ; avant : retirée si le jet
			// minimal la tuait).
			const share = parts(step.finalCell)
			const all = share[2] + share[3] + (cLife > 0 ? share[4] : 0)
			const first = step.target.enemy.id
			const second = step.follow.target.enemy.id
			assert.equal(step.danger, all - share[first], `${label}: ${step.key}`)
			assert.ok(step.group.startsWith(`${first}:`) && step.group.includes(`>${second}:`), `group named after both targets: ${step.group}`)
		}
		const top = (sink) => selectTop(sink, 5, byRank).map((step) => [step.key, step.score, step.danger, step.lethal, step.follow?.target.enemy.id ?? null])
		assert.deepEqual(top(pruned), top(full), `${label}: pruned scoring = built steps`)
		assert.ok(top(full).some(([, , , , follow]) => follow !== null), `${label}: a follow-up reaches the top`)
	}
})

test("support with a follow-up: the follow-up is reduced first, then A alone when the cheapest kill no longer fits", () => {
	// 12 PT, cure (4 PT) : flame + spark (7) achève A, il reste 1 PT, rien sur B : la suite disparaît, A reste achevé.
	const cure = { ...chip(13, "cure", 4, 2, 0), features: [feature(2, 40, 40)] }
	const w = world()
	w.me.chips.push(cure)
	w.me.life = 200
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, everyCandidate: true })
	const healed = run.trace.candidates.filter((step) => step.supports.some((support) => support.chip.name === "cure") && step.target?.enemy.id === 2)
	assert.ok(healed.length > 0, "cure added to an A group")
	for (const step of healed) {
		assert.ok(step.tpUsed <= 12, step.key)
		if (step.follow !== null) assert.ok(step.combo.tp + step.follow.combo.tp + 4 <= 12, step.key)
	}
	assert.ok(healed.some((step) => step.follow === null && step.outcome.kills), "the follow-up dropped, A still finished")
})
