import assert from "node:assert/strict"
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import { instrumentSource } from "../scripts/bench/instrument.mjs"

// Fiche 144 : sauts (TELEPORT, effet 10) et attractions (ATTRACT, effet 46), ceux de l'ennemi et les miens. Archive (882 combats, mesuré,
// scratchpad f144b/measure.mjs) : 52 sauts ennemis (12 combats, surtout KrazyKlick), 14 tours où il me touche après un saut (3 143 PV), dont
// 5 d'une case hors de sa marche et de sa portée (1 059 PV) ; 35 grappins ennemis, tous sur ses alliés ou un coffre, aucun sur mon camp.
// Puces de la table du jeu (API chip/get-all) : Saut (id 144, niveau 70, 4 PT, portée 1-3, CIRCLE, sans vue, recharge 3, agilité +100 2 tours
// sur le lanceur) ; Grappin (id 162, niveau 120, 3 PT, portée 1-8, LINE, zone 13 premier en ligne, vue, 4 lancers).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
globalThis.Fight = { turn: 1 }
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { buildThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { computeLeapCells, leapOf, pullOf } = await import("../dist/Classes/Context/Movement.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const jump = () => ({ id: 144, name: "jump", cost: 4, cooldown: 3, minRange: 1, maxRange: 3, launchType: 7, needsLos: false, area: 1, maxUses: -1,
	features: [{ type: 10, minValue: 0, maxValue: 0, turns: 0, targets: 31, modifiers: 0 }, { type: 41, minValue: 100, maxValue: 100, turns: 2, targets: 31, modifiers: 4 }] })
const grapple = () => ({ id: 162, name: "grapple", cost: 3, cooldown: 0, minRange: 1, maxRange: 8, launchType: 1, needsLos: true, area: 13, maxUses: 4,
	features: [{ type: 46, minValue: 0, maxValue: 0, turns: 0, targets: 31, modifiers: 0 }, { type: 44, minValue: 30, maxValue: 40, turns: 1, targets: 30, modifiers: 1 },
		{ type: 47, minValue: 15, maxValue: 20, turns: 1, targets: 29, modifiers: 1 }] })
/** Arme de contact : 100 par coup, 4 PT, portée 1. */
const fist = () => ({ id: 7, name: "fist", cost: 4, minRange: 1, maxRange: 1, launchType: 7, needsLos: true, area: 1, maxUses: 3,
	features: [{ type: 1, minValue: 100, maxValue: 100, turns: 0, targets: 31, modifiers: 0 }] })

/** Grille ouverte 25 × 11 ; `walls` : obstacles ; `bodies` : [x, y, id] d'autres entités. */
function grid({ walls = [], bodies = [] } = {}) {
	const cells = new Map()
	for (let x = -2; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: (y + 2) * 30 + x + 2, x, y, obstacle: false, entity: null })
	for (const [x, y] of walls) cells.get(`${x},${y}`).obstacle = true
	for (const [x, y, id] of bodies) cells.get(`${x},${y}`).entity = { id }
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	return cells
}

/** Carte de danger de moi (`at`, 0 PM) contre l'ennemi #2 en `foe`, avec ses puces de déplacement prêtes. */
function dangerMap({ at = [5, 5], foe = [0, 5], mp = 1, tp = 10, leaps = [], pulls = [], boosts = [], walls = [], bodies = [], myMp = 0 } = {}) {
	const cells = grid({ walls, bodies })
	const me = { id: 1, cell: cells.get(`${at[0]},${at[1]}`) }
	me.cell.entity = me
	const enemy = { id: 2, cell: cells.get(`${foe[0]},${foe[1]}`) }
	enemy.cell.entity = enemy
	const map = buildThreatMap(me, computeReachableCells(me, myMp, 1), [{
		id: 2, name: "enemy", strength: 0, tp, weapon: fist(), otherWeapons: [], chips: [], boosts, ...(leaps.length === 0 ? {} : { leaps }),
		...(pulls.length === 0 ? {} : { pulls }), reachable: computeReachableCells(enemy, mp, 1, { ignoreEntityId: me.id })
	}], 1)
	return { map, me, cells }
}

test("movement chips are read from their effects: jump teleports, grapple attracts the first in line; others are neither", () => {
	assert.deepEqual({ ...leapOf(jump()), chip: undefined }, { chip: undefined, cost: 4, minRange: 1, maxRange: 3, launchType: 7, needsLos: false })
	assert.equal(pullOf(jump()), null)
	assert.deepEqual({ ...pullOf(grapple()), chip: undefined }, { chip: undefined, cost: 3, minRange: 1, maxRange: 8, launchType: 1, needsLos: true })
	assert.equal(leapOf(grapple()), null)
	assert.equal(leapOf(fist()), null, "guard: a weapon")
	assert.equal(pullOf({ ...grapple(), area: 1 }), null, "an attraction outside a first-in-line area is not read")
})

test("leap zone: walk, jump onto a free cell (over walls), walk again, at most the MP; each cell keeps its route", () => {
	// Enfermé par 4 murs, 1 PM : il ne marche pas, saute à 3 cases au plus puis marche 1 case.
	const cells = grid({ walls: [[1, 5], [-1, 5], [0, 4], [0, 6]] })
	const enemy = { id: 2, cell: cells.get("0,5") }
	enemy.cell.entity = enemy
	const zone = computeLeapCells(enemy, 1, 1, leapOf(jump()))
	assert.equal(zone.costAt(3, 5), 0, "landed from its cell: no MP")
	assert.equal(zone.costAt(4, 5), 1, "one step after the landing")
	assert.equal(zone.costAt(5, 5), null, "beyond the jump and the MP")
	assert.equal(zone.costAt(1, 5), null, "a wall is never a landing cell")
	assert.equal(zone.reach, 4, "MP + jump range")
	const route = zone.routeAt(4, 5)
	assert.deepEqual([route.from.x, route.from.y], [0, 5])
	assert.equal(Math.abs(route.to.x - 4) + Math.abs(route.to.y - 5), 1)
	// Une case occupée n'est pas une case d'atterrissage.
	const busy = grid({ bodies: [[3, 5, 9]] })
	const other = { id: 2, cell: busy.get("0,5") }
	assert.equal(computeLeapCells(other, 0, 1, leapOf(jump())).costAt(3, 5), null)
})

test("enemy with a jump ready: danger of a cell out of its walk but within its jump (4 TP paid first); without the jump: 0", () => {
	// Ennemi en (0,5), 1 PM, 10 PT, poing (portée 1, 4 PT, 100) ; moi en (5,5) : il marche 1, saute 3, frappe une fois (10 − 4 = 6 PT).
	assert.equal(dangerMap({}).map.dangerAt(dangerMap({}).me.cell), 0, "before the fiche: its walk and its fist do not reach me")
	const { map, me } = dangerMap({ leaps: [jump()] })
	assert.equal(map.dangerAt(me.cell), 100)
	const part = map.breakdownAt(me.cell)[0]
	assert.equal(part.leap, 144)
	assert.equal(Math.abs(part.shotCell.x - 5) + Math.abs(part.shotCell.y - 5), 1)
	// Pris dans les murs : il saute par-dessus et marche après le saut.
	const walled = dangerMap({ at: [4, 5], mp: 1, leaps: [jump()], walls: [[1, 5], [-1, 5], [0, 4], [0, 6]] })
	assert.equal(walled.map.dangerAt(walled.me.cell), 100, "jump over the walls, one step after")
	// Le saut payé, plus assez de PT : 7 − 4 = 3 < 4.
	assert.equal(dangerMap({ tp: 7, leaps: [jump()] }).map.dangerAt(me.cell), 0, "no TP left to hit")
	assert.equal(dangerMap({ leaps: [{ ...jump(), features: jump().features.filter((feature) => feature.type !== 10) }] }).map.dangerAt(me.cell), 0,
		"guard: no teleport effect")
	// Capacité des tours simulés (`reachOf`) : à 5 cases, ses PM et son saut l'amènent au contact.
	assert.equal(map.reachOf(2)(5)?.damage, 100)
	assert.equal(dangerMap({}).map.reachOf(2)(5), null, "without a jump: out of reach")
})

test("enemy with boots and a jump ready: it casts the boots, walks its MP + 2, jumps, then hits; without the boots or the jump: 0", () => {
	// Padamm (23 déc.) : Bottes de cuir (+2 PM, 3 PT), marche, Saut (3 cases, 4 PT), tir. Ennemi en (0,5), 1 PM, 11 PT ; moi en (7,5) :
	// 3 PM + 3 de saut + portée 1 = 7 ; 11 − 3 − 4 = 4 PT, un coup. Sans les Bottes, marche 1 + saut 3 + portée 1 = 5 < 7.
	const boots = { id: 14, name: "leather_boots", cost: 3, cooldown: 5, minRange: 0, maxRange: 5, launchType: 7, needsLos: false, area: 1, maxUses: -1,
		features: [{ type: 31, minValue: 2, maxValue: 2, turns: 2, targets: 31, modifiers: 0 }] }
	const both = dangerMap({ at: [7, 5], tp: 11, leaps: [jump()], boosts: [boots] })
	assert.equal(both.map.dangerAt(both.me.cell), 100, "before: 0, the jump was only combined with configurations without MP gain")
	const part = both.map.breakdownAt(both.me.cell)[0]
	assert.equal(part.leap, 144)
	assert.equal(part.mpGain, 2)
	const noBoots = dangerMap({ at: [7, 5], tp: 11, leaps: [jump()] })
	assert.equal(noBoots.map.dangerAt(noBoots.me.cell), 0)
	const noJump = dangerMap({ at: [7, 5], tp: 11, boosts: [boots] })
	assert.equal(noJump.map.dangerAt(noJump.me.cell), 0)
	assert.equal(dangerMap({ at: [7, 5], tp: 10, leaps: [jump()], boosts: [boots] }).map.dangerAt(both.me.cell), 0, "10 − 7 TP: no hit left")
})

test("enemy grapple ready: it pulls me along its line next to it, then hits my arrival cell (3 TP paid first)", () => {
	// Ennemi en (0,5), 0 PM ; moi en (5,5), alignés : il m'attire en (1,5) puis frappe (10 − 3 = 7 PT : un coup).
	const { map, me, cells } = dangerMap({ mp: 0, pulls: [grapple()] })
	assert.equal(map.dangerAt(me.cell), 100)
	const part = map.breakdownAt(me.cell)[0]
	assert.equal(part.pull, 162)
	assert.deepEqual([part.pulled.x, part.pulled.y], [1, 5], "my arrival cell")
	assert.deepEqual([part.shotCell.x, part.shotCell.y], [0, 5])
	assert.equal(dangerMap({ mp: 0 }).map.dangerAt(me.cell), 0, "before the fiche: 0")
	assert.equal(dangerMap({ mp: 0, pulls: [grapple()], at: [5, 6] }).map.dangerAt(cells.get("5,6")), 0, "not in its line")
	assert.equal(dangerMap({ mp: 0, pulls: [grapple()], bodies: [[3, 5, 9]] }).map.dangerAt(me.cell), 0, "an entity in between is pulled instead")
	assert.equal(dangerMap({ mp: 0, pulls: [grapple()], walls: [[3, 5]] }).map.dangerAt(me.cell), 0, "a wall in between")
	assert.equal(dangerMap({ mp: 0, pulls: [grapple()], at: [9, 5] }).map.dangerAt(cells.get("9,5")), 0, "beyond its range (8)")
	assert.equal(dangerMap({ mp: 0, tp: 6, pulls: [grapple()] }).map.dangerAt(me.cell), 0, "6 − 3 TP: no hit left")
	assert.equal(dangerMap({ mp: 0, pulls: [{ ...grapple(), features: grapple().features.filter((feature) => feature.type !== 46) }] }).map.dangerAt(me.cell), 0,
		"guard: no attraction effect")
	// Capacité : à 5 cases, dans la portée du grappin, il m'amène au contact.
	assert.equal(map.reachOf(2)(5)?.damage, 100)
})

const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { planBeam, planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { stayStill } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { KILL_CERTAINTY } = await import("../dist/Classes/Plannification/BeamKill.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")

/** Carte faite à la main (danger nul) d'une zone. */
const quiet = (me, zone) => new ThreatMap(me.id, 1, new Map([...zone.entries()].map(({ cell, cost }) => [cell.x * 4096 + cell.y,
	{ cell, mpCost: cost, danger: 0, breakdown: [] }])), { candidateCells: zone.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 })

/** Moi en `at`, `mp` PM, 10 PT, poing et puces `chips` ; l'ennemi #2 en `foe` avec `hp` PV ; le saut lu à l'observation (`leapZone`). */
function bookWorld({ at = [6, 5], mp = 0, foe = [10, 5], hp = 50, chips = [jump()], cooldown = 0 } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = grid()
	const weapon = fist()
	chips.forEach((chip) => { chip.currentCooldown = cooldown })
	const me = { id: 1, name: "me", level: 118, life: 1000, maxLife: 1000, mp, tp: 10, maxTP: 10, maxMP: mp, strength: 0, magic: 0, agility: 0, wisdom: 0,
		science: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects: [], launchedEffects: [],
		cell: cells.get(`${at[0]},${at[1]}`), distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: hp, maxLife: hp, mp: 0, tp: 0, strength: 0, magic: 0, weapon: null, weapons: [], chips: [], absoluteShield: 0,
		relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${foe[0]},${foe[1]}`) }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy].filter((e) => e.life > 0), getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const leapZone = (chip) => { const zone = computeLeapCells(me, me.mp, 1, leapOf(chip)); return { reachable: zone, threat: quiet(me, zone) } }
	return { me, enemy, cells, profile: new LeekProfile(), context: { reachable, threat: quiet(me, reachable), leapZone } }
}

test("my jump: proposed when it opens a lethal shot (jump, then hit); the plan carries its route; without it, no shot", () => {
	// Moi en (6,5), 0 PM, 10 PT ; l'ennemi en (10,5), 50 PV : sauter en (9,5) (4 PT), un coup de poing (4 PT) le tue.
	const w = bookWorld()
	const best = planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill }).result.best.steps[0]
	assert.equal(best.outcome.won, true)
	assert.deepEqual([best.shotCell.x, best.shotCell.y], [9, 5])
	assert.equal(best.plan.leap.item.chip.id, 144)
	assert.deepEqual([best.plan.leap.route.from.x, best.plan.leap.route.to.x], [6, 9])
	assert.equal(best.tpUsed, 8, "jump 4 + fist 4")
	const plan = planWithBook(w.me, w.context, w.profile, { depth: 1, mover: stayStill })
	assert.deepEqual([plan.leap.chip.id, plan.leap.from.x, plan.leap.to.x, plan.shotCell.x], [144, 6, 9, 9])
	// Garde : sans puce de saut, ou saut en recharge, aucun tir possible.
	for (const guard of [bookWorld({ chips: [] }), bookWorld({ cooldown: 2 })]) {
		const step = planBeam(guard.me, guard.context, guard.profile, { depth: 1, mover: stayStill }).result.best.steps[0]
		assert.equal(step.outcome.damage, 0)
		assert.equal(step.plan.leap, undefined)
	}
	// Sans la zone du saut à l'observation (`leapZone` absent) : pas de saut au tour joué.
	const blind = bookWorld()
	const { leapZone: _drop, ...context } = blind.context
	assert.equal(planBeam(blind.me, context, blind.profile, { depth: 1, mover: stayStill }).result.best.steps[0].plan.leap, undefined)
})

test("my jump in a simulated turn: its zone is read from the state cell; once cast, it goes on cooldown and its agility lasts", () => {
	// Moi en (6,5), 3 PM ; l'ennemi en (16,5), 50 PV : hors d'atteinte au tour 1 (3 PM + 3 de saut), au contact au tour 2 simulé.
	const w = bookWorld({ mp: 3, foe: [16, 5] })
	const steps = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, mover: stayStill }).result.best.steps
	assert.equal(steps[0].outcome.damage, 0)
	// Fiche 188 : au tour simulé, sa mise à mort sûre (le dernier ennemi) gagne à c_1 (`win`) ; l'étape est le monde raté.
	assert.deepEqual([steps[1].outcome.won, steps[1].win?.last, steps[1].win?.chance], [false, true, KILL_CERTAINTY[1]], "the 2nd simulated turn reaches it")
	const jumped = steps.findIndex((step) => step.plan.leap !== undefined)
	assert.ok(jumped >= 0, "a jump in the chain")
	if (jumped === 0) {
		assert.ok(steps[1].plan.state.cooldowns[0] > 0, "jump on cooldown at the 2nd turn")
		assert.ok(steps[1].plan.state.buffs.some((buff) => buff.stat === "agility" && buff.value === 100), "the agility of the jump")
	}
})

/** FNV-1a 32 bits. */
function fnv(text) {
	let hash = 0x811c9dc5
	for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0
	return hash.toString(16).padStart(8, "0")
}

function seeded(seed) {
	let state = seed >>> 0
	return () => {
		state = (state + 0x6d2b79f5) >>> 0
		let t = state
		t = Math.imul(t ^ (t >>> 15), t | 1)
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

/**
 * Monde de saut de la graine : grille de 14 à 30 de côté (obstacles, entités qui bouchent, lignes de vue arrêtées par les obstacles), un tireur
 * et ses PM, un saut (Saut 1-3, Téléportation 1-12, Kemuridama 1-50 avec vue, ou portées, vue et motif tirés). Lectures de la grille et lignes
 * de vue comptées.
 */
function leapWorld(seed) {
	const r = seeded(seed)
	const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1))
	const width = int(14, 30)
	const height = int(14, 30)
	const density = r() * 0.25
	const cells = new Map()
	const stats = { cellFromXY: 0, lineOfSight: 0 }
	for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) cells.set(`${x},${y}`, { id: y * width + x, x, y, obstacle: r() < density, entity: null })
	const free = [...cells.values()].filter((cell) => !cell.obstacle)
	const pick = () => free.splice(int(0, free.length - 1), 1)[0]
	for (let i = int(0, 6); i > 0; i--) pick().entity = { id: 100 + i }
	globalThis.Field = {
		cellFromXY: (x, y) => { stats.cellFromXY++; return cells.get(`${x},${y}`) ?? null },
		lineOfSight(from, to) {
			stats.lineOfSight++
			const steps = Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y))
			for (let i = 1; i < steps; i++) {
				if (cells.get(`${Math.round(from.x + ((to.x - from.x) * i) / steps)},${Math.round(from.y + ((to.y - from.y) * i) / steps)}`)?.obstacle) return false
			}
			return true
		}
	}
	const shooter = { id: 2, cell: pick() }
	shooter.cell.entity = shooter
	const kind = int(0, 3)
	const [minRange, maxRange, needsLos, launchType] = kind === 0 ? [1, 3, false, 7] : kind === 1 ? [1, 12, false, 7] : kind === 2 ? [1, 50, true, 7]
		: [int(1, 3), int(3, 9), r() < 0.5, int(1, 7)]
	const chip = { id: 5000 + seed, name: `leap${seed}`, cost: 4, cooldown: 3, minRange, maxRange, launchType, needsLos, area: 1, maxUses: -1,
		features: [{ type: 10, minValue: 0, maxValue: 0, turns: 0, targets: 31, modifiers: 0 }] }
	return { shooter, mp: int(0, 6), leap: leapOf(chip), stats }
}

// Fiche 199 : zones de saut sur des mondes aléatoires, case par case (coût, route), troncature, lectures de la grille et lignes de vue.
// Empreinte relevée sur le code d'avant la fiche (3ef0501) ; une empreinte changée veut dire une zone changée.
test("fiche 199: on random worlds the leap zones, their routes and their grid and sight reads are those before the cost reduction", () => {
	let text = ""
	let cells = 0
	for (let seed = 1; seed <= 120; seed++) {
		const { shooter, mp, leap, stats } = leapWorld(seed)
		const walk = computeReachableCells(shooter, mp, 1)
		const zone = computeLeapCells(shooter, mp, 1, leap, {}, walk)
		const rows = [...zone.entries()].map((entry) => {
			const route = zone.routeAt(entry.x, entry.y)
			return `${entry.x},${entry.y}:${entry.cost}:${route.from.x},${route.from.y}>${route.to.x},${route.to.y}`
		})
		cells += rows.length
		text += `${zone.truncated} ${zone.size} ${stats.cellFromXY} ${stats.lineOfSight} ${rows.join(" ")}\n`
	}
	assert.ok(cells > 10000, `${cells} cells`)
	assert.equal(fnv(text), "02267fc7", `${cells} cells`)
})

// Fiche 199 : 55580286 T2 (tournoi), un ennemi à Téléportation (id 59 : 9 PT, portée 1-12, CIRCLE, sans vue, 312 décalages) : sa zone de saut
// coûtait 385 k opérations modélisées (64 départs × 312 décalages, garde `MAX_LEAP_PAIRS`), la carte passait son plafond avant sa 1re case. Même
// garde ici (grille 31 × 31 à obstacles, 6 PM : 73 départs). Coût modélisé du seul module du saut (copie instrumentée, `instrumentSource` :
// événements JavaScript, 0,6 opération chacun ; les fonctions du jeu à part) : 663 721 événements avant la fiche, 250 941 après (un départ voisin
// d'un départ lu ne lit que ses anneaux min et max, 52 décalages ; une paire déjà tranchée se lit en une recherche).
test("fiche 199: a teleportation zone costs at most half its JavaScript events before the fiche (64 starts x 312 offsets)", async () => {
	const out = mkdtempSync(join(tmpdir(), "kassbi-leap-"))
	try {
		cpSync(fileURLToPath(new URL("../dist/", import.meta.url)), out, { recursive: true })
		const file = join(out, "Classes", "Context", "Movement.js")
		writeFileSync(file, instrumentSource(readFileSync(file, "utf8"), "Movement.js"))
		globalThis.__J = { n: 0 }
		const counted = await import(pathToFileURL(file).href)
		const cells = new Map()
		for (let x = 0; x <= 30; x++) for (let y = 0; y <= 30; y++) cells.set(`${x},${y}`, { id: y * 31 + x, x, y, obstacle: (x * 7 + y * 3) % 11 === 0, entity: null })
		globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
		const shooter = { id: 2, cell: cells.get("15,16") }
		shooter.cell.entity = shooter
		const walk = computeReachableCells(shooter, 6, 1)
		const teleportation = { id: 59, name: "teleportation", cost: 9, cooldown: 10, minRange: 1, maxRange: 12, launchType: 7, needsLos: false, area: 1,
			maxUses: -1, features: [{ type: 10, minValue: 0, maxValue: 0, turns: 0, targets: 31, modifiers: 0 }] }
		const leap = counted.leapOf(teleportation)
		const reference = computeLeapCells(shooter, 6, 1, leapOf(teleportation), {}, walk)
		const start = globalThis.__J.n
		const zone = counted.computeLeapCells(shooter, 6, 1, leap, {}, walk)
		const events = globalThis.__J.n - start
		assert.ok(walk.size > 64, `${walk.size} starts`)
		assert.deepEqual([...zone.entries()].map((entry) => [entry.x, entry.y, entry.cost]), [...reference.entries()].map((entry) => [entry.x, entry.y, entry.cost]))
		assert.ok(events < 663721 * 0.5, `${events} events`)
	} finally {
		rmSync(out, { recursive: true, force: true })
	}
})
