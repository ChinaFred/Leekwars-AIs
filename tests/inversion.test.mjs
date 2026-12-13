import assert from "node:assert/strict"
import test from "node:test"
import { captureLines } from "./helpers/turn-world.mjs"

// Inversion (`BookSwap.ts`, « version légère ») : son échange de places (moteur `State.invertEntities` : je prends la case X de la cible, elle la
// mienne C) est joué comme un saut sur X, seulement quand les tirs qui suivent, de X vers C, la tuent à coup sûr ; tirs, repli et danger de ma
// case finale partent de X. Avant (commit ade24cfb) : hors du livre ; avant encore, jouée pour sa vulnérabilité de 20 % sans l'échange (le plan
// me croyait resté sur C). Rempotage (même effet, cibles alliées et invocations seulement) n'est pas au livre. Valeurs du catalogue du jeu
// (`scripts/compat/catalogue-du-jeu.json`).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13, VULNERABILITY: 26 }
globalThis.Fight = { turn: 1 }
const { bookItemOf } = await import("../dist/Classes/Plannification/BookItem.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { planBeam, planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { stayStill } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { executeTacticalPlan } = await import("../dist/Classes/Plannification/TacticalExecution.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { buildThreatMap, ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const quiet = () => { const config = new LogConfig(); config.setAll(false); initLeekLogging(config) }
const planningLogs = () => { const config = new LogConfig(); config.setAll(false); config.setEnabled("planning", true); initLeekLogging(config) }
quiet()

const feature = (type, v1, v2, turns, modifiers, targets = 31) => ({ type, minValue: v1, maxValue: v1 + v2, turns, targets, modifiers })
const inversion = () => ({ id: 68, name: "inversion", cost: 4, minRange: 1, maxRange: 14, launchType: 1, area: 1, needsLos: true, maxUses: -1, cooldown: 4,
	currentCooldown: 0, features: [feature(11, 0, 0, 0, 0, 31), feature(2, 50, 0, 0, 0, 30), feature(26, 20, 0, 1, 1, 29)] })
const repotting = () => ({ id: 157, name: "repotting", cost: 4, minRange: 1, maxRange: 14, launchType: 7, area: 1, needsLos: false, maxUses: -1, cooldown: 2,
	currentCooldown: 0, features: [feature(11, 0, 0, 0, 0, 22), feature(1, 18, 2, 0, 0, 22)] })
/** Vulnérabilité seule, sans échange (forme de j_laser) : un item ordinaire du livre. */
const marker = () => ({ ...inversion(), id: 900, name: "marker", features: [feature(26, 20, 0, 1, 1, 29)] })
const pistol = (extra = {}) => ({ id: 37, name: "pistol", cost: 3, minRange: 1, maxRange: 6, launchType: 7, area: 1, needsLos: true, maxUses: 2,
	features: [feature(1, 15, 0, 0, 0)], ...extra })
const gun = { id: 71, name: "gun", cost: 10, minRange: 1, maxRange: 12, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 100, 0, 0, 0)] }

/** Grille ouverte 25 x 11, moi en `at` (0 PM, 11 PT), un ennemi immobile en `foe` qui tire `gun` (carte du jeu). */
function world({ at, foe, weapons = [], chips = [] }) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const me = { id: 1, name: "me", level: 200, life: 1000, maxLife: 1000, mp: 0, tp: 11, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: weapons[0] ?? null, weapons, chips, effects: [], launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: 3000, maxLife: 3000, mp: 0, tp: 10, strength: 0, magic: 0, weapon: gun, weapons: [gun], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${foe[0]},${foe[1]}`) }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = buildThreatMap(me, reachable, [{ id: 2, name: "enemy", strength: 0, tp: 10, weapon: gun, otherWeapons: [], chips: [], boosts: [],
		reachable: computeReachableCells(enemy, 0, 1, { ignoreEntityId: me.id }) }], 1)
	return { me, context: { reachable, threat }, profile: new LeekProfile() }
}

const chosen = (w) => {
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill })
	return { items: run.result.best.steps[0].combo.items.map((i) => run.catalog.book.items[i].ref.name), book: run.catalog.book.items.map((item) => item.ref.name) }
}

test("inversion: in the book as a swap item only against an enemy leek; a vulnerability without swap stays an ordinary item", () => {
	const item = bookItemOf(inversion(), true)
	assert.equal(item.swap, true, "before: null (out of the book)")
	assert.equal(item.poses.length, 1, "its 20 % vulnerability, read for the shots after the swap")
	assert.equal(bookItemOf(inversion(), true, 0, true), null, "against a summon: out")
	assert.equal(bookItemOf(inversion(), true, 0, false, true), null, "against an ally: out")
	assert.equal(bookItemOf(repotting(), true), null, "repotting: allies and summons only, out")
	assert.equal(bookItemOf(marker(), true).swap, undefined)
	assert.equal(bookItemOf(marker(), true).poses.length, 1, "a vulnerability alone stays a posing item")
})

test("inversion: never in an ordinary combo, even when its vulnerability would raise the shots", () => {
	// 11 PT : Inversion (4) + 2 pistolets (6) = 36 de dégâts (2 x 15 x 1,2) contre 30 sans elle ; la cible (3000 PV) survit : aucun échange.
	const plan = chosen(world({ at: [6, 5], foe: [10, 5], weapons: [pistol()], chips: [inversion()] }))
	assert.deepEqual(plan.items, ["pistol", "pistol"])
	assert.deepEqual(plan.book, ["pistol", "inversion"], "in the book, out of every default mask (`CombatBook.maskOf`)")
	// Même situation avec la vulnérabilité seule : elle est jouée.
	assert.deepEqual(chosen(world({ at: [6, 5], foe: [10, 5], weapons: [pistol()], chips: [marker()] })).items, ["marker", "pistol", "pistol"])
})

/** Carte faite à la main d'une zone : parts par ennemi de chaque case (`parts(cell)` : [[id, dégâts], …]). */
const handMap = (me, zone, parts) => new ThreatMap(me.id, 1, new Map([...zone.entries()].map(({ cell, cost }) => {
	const breakdown = parts(cell).filter(([, damage]) => damage > 0).map(([enemyId, damage]) => ({ enemyId, name: `#${enemyId}`, damage }))
	return [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: breakdown.reduce((sum, part) => sum + part.damage, 0), breakdown }]
})), { candidateCells: zone.size, truncated: false, inputsTruncated: false, enemyCount: 2, pairsEvaluated: 0, lineOfSightCalls: 0 })

/**
 * Moi (#1) en (6,5), `mp` PM, 11 PT, pistolet (15, 3 PT, 2 tirs) et Inversion ; A (#2, `life` PV) en (10,5) ; B (#3, 3000 PV) en (20,5). Danger
 * de chaque case, ma zone comme la zone d'échange (depuis la case de A, `TacticalContext.swapZone`) : A 200, B `fromB(cell)`. Exécution simulée :
 * `swaps` (l'échange déplace les deux entités), `result` (code rendu par l'échange), `events` (lancers, tirs, marche).
 */
function swapWorld({ mp = 0, life = 36, fromB = () => 10, sight = () => true, weapons = [pistol()], swaps = true, result = 1, foe = {} } = {}) {
	const parts = (cell) => [[2, 200], [3, fromB(cell)]]
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	const cellAt = (x, y) => cells.get(`${x},${y}`) ?? null
	globalThis.Field = { cellFromXY: cellAt, lineOfSight: sight }
	const events = []
	const reach = (item, from, to) => {
		const distance = Math.abs(from.x - to.x) + Math.abs(from.y - to.y)
		return distance >= item.minRange && distance <= item.maxRange && (item.launchType !== 1 || from.x === to.x || from.y === to.y) &&
			(!item.needsLos || sight(from, to))
	}
	const chip = inversion()
	const me = { id: 1, name: "me", level: 200, life: 1000, maxLife: 1000, mp, tp: 11, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: weapons[0], weapons, chips: [chip], effects: [], launchedEffects: [], cell: cellAt(6, 5),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) },
		canUseChip(c, target) { return target.life > 0 && reach(c, this.cell, target.cell) },
		useChip(c, target) {
			events.push(`${c.name}>#${target.id}`)
			if (result <= 0) return result
			this.tp -= c.cost
			c.currentCooldown = c.cooldown
			if (swaps) {
				const mine = this.cell
				const theirs = target.cell
				this.cell = theirs; theirs.entity = this
				target.cell = mine; mine.entity = target
			}
			return result
		},
		canUseWeapon(target, w = this.weapon) { return target.life > 0 && reach(w, this.cell, target.cell) },
		useWeapon(target) {
			this.tp -= this.weapon.cost
			// Vulnérabilité de l'Inversion posée : 15 x 1,2.
			target.life -= events.includes("inversion>#2") ? 18 : 15
			events.push(`${this.weapon.name}>#${target.id}`)
			return 1
		},
		setWeapon(w) { this.tp -= 1; this.weapon = w; return 1 },
		moveToward(cell, cost) { this.cell.entity = null; this.cell = cell; cell.entity = this; this.mp -= cost; events.push(`move ${cell.x},${cell.y}`); return cost }
	}
	me.cell.entity = me
	const a = { id: 2, name: "A", life, maxLife: Math.max(life, 400), mp: 0, tp: 10, strength: 0, magic: 0, weapon: gun, weapons: [gun], chips: [], absoluteShield: 0,
		relativeShield: 0, effects: [], launchedEffects: [], cell: cellAt(10, 5), ...foe }
	const b = { id: 3, name: "B", life: 3000, maxLife: 3000, mp: 0, tp: 10, strength: 0, magic: 0, weapon: gun, weapons: [gun], chips: [], absoluteShield: 0,
		relativeShield: 0, effects: [], launchedEffects: [], cell: cellAt(20, 5) }
	for (const enemy of [a, b]) enemy.cell.entity = enemy
	const foes = [a, b]
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => a, getEnemies: () => foes, getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const asked = []
	const swapZone = (enemy) => {
		asked.push(enemy.id)
		const zone = computeReachableCells({ id: me.id, cell: enemy.cell }, me.mp, 1)
		return { reachable: zone, threat: handMap(me, zone, parts) }
	}
	return { me, a, b, chip, events, asked, cellAt, profile: new LeekProfile(), context: { reachable, threat: handMap(me, reachable, parts), swapZone } }
}

const beam = (w) => planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill, everyCandidate: true })
const at = (cell) => [cell.x, cell.y]
const names = (run, combo) => combo.items.map((i) => run.catalog.book.items[i].ref.name).join("+")

test("inversion: chosen when its shots from the target's cell finish it (unkillable without it) and that cell is safe", () => {
	// A (36 PV) en (10,5), 4 cases en ligne : 2 pistolets seuls font 30 ; Inversion (4 PT) puis 2 pistolets sous sa vulnérabilité : 2 x 18 = 36,
	// jet minimal (pistolet fixe, vulnérabilité 20) : A meurt à coup sûr. Je finis en (10,5) : danger de B seul (10), au lieu de 210 sur ma case.
	const w = swapWorld()
	const run = beam(w)
	const best = run.result.best.steps[0]
	assert.deepEqual([best.plan.swap?.chip.name, at(best.plan.swap.from), at(best.plan.swap.to)], ["inversion", [6, 5], [10, 5]], "before: no swap")
	assert.deepEqual([names(run, best.combo), at(best.shotCell), at(best.finalCell), best.outcome.kills, best.danger], ["inversion+pistol+pistol", [6, 5], [10, 5], true, 10])
	assert.deepEqual(w.asked, [2], "the swap zone is read for the target the book kills only")
	// Plan : l'échange dans sa phase, hors des puces offensives ; tirs puis aucun déplacement (0 PM).
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 1, mover: stayStill })
	assert.deepEqual([plan.target.id, at(plan.swap.from), at(plan.swap.to), plan.chips.length, plan.weaponShots, at(plan.shotCell), at(plan.destination)],
		[2, [6, 5], [10, 5], 0, 2, [6, 5], [10, 5]])
	// Journal du plan choisi : ` swap:inversion@<case de lancer>><case de la cible>`, comme ` leap:`.
	const quietLines = swapWorld()
	planningLogs()
	try {
		const lines = captureLines(() => planWithBook(quietLines.me, quietLines.context, quietLines.profile, { depth: 1, mover: stayStill }))
		const line = lines.find((entry) => entry.startsWith("[Book] chosen: "))
		assert.ok(line?.includes(` swap:inversion@${5 * 25 + 6}>${5 * 25 + 10} `), line)
	} finally { quiet() }
})

test("inversion: with MP left, the retreat starts from the target's cell", () => {
	// 2 PM : danger de B 300, nul à y <= 3 ; A tué, (10,3), à 2 pas de (10,5), ne craint plus rien. Lancer depuis ma case (0 PM), puis 2 pas.
	const w = swapWorld({ mp: 2, fromB: (cell) => cell.y <= 3 ? 0 : 300 })
	const best = beam(w).result.best.steps[0]
	assert.deepEqual([at(best.plan.swap.to), at(best.shotCell), at(best.finalCell), best.beforeMp, best.afterMp, best.danger], [[10, 5], [6, 5], [10, 3], 0, 2, 0])
})

test("inversion: not a candidate when the target survives, nor against a summon, a static or a dense target", () => {
	const swapsIn = (w) => beam(w).trace.candidates.filter((step) => step.plan.swap !== undefined).length
	assert.equal(swapsIn(swapWorld()), 1, "control: the kill, staying on the target's cell (0 MP)")
	// 37 PV : jet minimal 36 ; la mise à mort n'est pas sûre (pas de « probable »).
	assert.equal(swapsIn(swapWorld({ life: 37 })), 0)
	assert.equal(swapsIn(swapWorld({ foe: { summoned: true } })), 0, "a summon")
	assert.equal(swapsIn(swapWorld({ foe: { isStatic: true } })), 0, "static (turret, chest): it would not move")
	assert.equal(swapsIn(swapWorld({ foe: { states: [6] } })), 0, "dense: the engine refuses")
	assert.equal(swapsIn(swapWorld({ foe: { states: [11] } })), 0, "static state")
	// Aucune zone d'échange demandée sans mise à mort sûre.
	const w = swapWorld({ life: 37 })
	beam(w)
	assert.deepEqual(w.asked, [])
})

test("inversion: not chosen when the target's cell is too dangerous because of the other enemies", () => {
	// Danger de B en (10,5) : 5000 (mortel, 1000 PV). L'échange reste candidat, le score le refuse : deux pistolets sur A depuis ma case.
	const run = beam(swapWorld({ fromB: (cell) => cell.x === 10 && cell.y === 5 ? 5000 : 10 }))
	const best = run.result.best.steps[0]
	assert.equal(best.plan.swap, undefined)
	const swap = run.trace.candidates.find((step) => step.plan.swap !== undefined)
	assert.deepEqual([swap?.danger, swap?.lethal], [5000, true], "the danger of the final cell is the swap map, the target's part removed")
	assert.ok(swap.score < best.score)
})

test("inversion: the shots after the swap are read from the target's cell toward mine (sight both ways, no area weapon)", () => {
	// Vue de (6,5) vers (10,5) mais pas de (10,5) vers (6,5) : après l'échange, mes tirs partent de (10,5) vers A en (6,5). Avant : candidat.
	const blind = (from, to) => !(from.x === 10 && from.y === 5 && to.x === 6 && to.y === 5)
	assert.equal(beam(swapWorld({ sight: blind })).trace.candidates.filter((step) => step.plan.swap !== undefined).length, 0)
	// Arme à zone autour de sa case visée (cercle 1) : visée sur A en (6,5), ma case de lancer, elle peut toucher autour ; hors combo d'échange.
	const area = pistol({ area: 3 })
	assert.equal(beam(swapWorld({ weapons: [area] })).trace.candidates.filter((step) => step.plan.swap !== undefined).length, 0)
})

test("inversion: execution chains from the target's cell after the swap, and stops when the swap did not happen", () => {
	const w = swapWorld({ mp: 2, fromB: (cell) => cell.y <= 3 ? 0 : 300 })
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 1, mover: stayStill })
	planningLogs()
	try {
		const lines = captureLines(() => executeTacticalPlan(w.me, plan))
		assert.deepEqual(w.events, ["inversion>#2", "pistol>#2", "pistol>#2", "move 10,3"], lines.join("\n"))
		assert.equal(w.a.life, 0, "A dead (2 x 18)")
		assert.deepEqual(at(w.me.cell), [10, 3], "final move from (10,5): A moved as planned does not stale the plan")
		assert.ok(lines.some((line) => line.includes("\"phase\":\"swap\"")))
	} finally { quiet() }
	// Cible statique (le moteur ne la déplace pas, la puce est consommée) ou dense (refus, -8) : plan arrêté après l'échange.
	for (const [failing, code] of [[{ swaps: false }, 1], [{ result: -8 }, -8]]) {
		const failed = swapWorld({ mp: 2, fromB: (cell) => cell.y <= 3 ? 0 : 300, ...failing })
		const planned = planWithBook(failed.me, failed.context, failed.profile, { depth: 1, mover: stayStill })
		planningLogs()
		try {
			const lines = captureLines(() => executeTacticalPlan(failed.me, planned))
			assert.deepEqual(failed.events, ["inversion>#2"], "no shot, no move")
			assert.ok(lines.some((line) => line.startsWith(`[Tactical] execution: swap failed: inversion, result ${code}`)), lines.join("\n"))
		} finally { quiet() }
	}
})
