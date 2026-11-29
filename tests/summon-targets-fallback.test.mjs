// Combats 55082497 (T6, T15, T24), 55082504 (T3, T10), 55082494 (T14, T22) : le repli du livre (plan conjoint, plan B, approche
// passive) lisait tous les ennemis vivants et tirait sur des bulbes qui n'avaient jamais touché Kassbi (623 dégâts, 51 PT), puis
// 711 PV subis au round suivant. 55082504 T3 : un bulbe tué pendant les tirs annulait le recul final (« danger stale »).
import assert from "node:assert/strict"
import test from "node:test"
import { evaluateTacticalPlans } from "../dist/Classes/Plannification/TacticalPlanner.js"
import { executeReservePlan } from "../dist/Classes/Plannification/ReservePlan.js"
import { executeTacticalPlan } from "../dist/Classes/Plannification/TacticalExecution.js"
import { passiveApproach } from "../dist/Classes/Plannification/PassiveApproach.js"
import { computeReachableCells } from "../dist/Classes/Context/ReachableCells.js"
import { ThreatMap } from "../dist/Classes/Context/ThreatMap.js"
import { StagnationTracker } from "../dist/Classes/Context/StagnationTracker.js"
import { LeekProfile } from "../dist/Classes/LeekProfile.js"
import { initLeekLogging, LogConfig } from "../dist/Toolbox/Logger.js"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, ABSOLUTE_SHIELD: 3, RELATIVE_SHIELD: 4 }
const config = new LogConfig(); config.setAll(false); initLeekLogging(config)
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/** Moi en (0,0), arme portée 1-5 ; poireau ennemi (#2) en (9,0), hors de portée ; bulbe (#3, 30 PV) en (3,0), à portée. */
function world({ mp = 2, stagnation } = {}) {
	delete globalThis.System
	globalThis.Bulb = class Bulb {}
	const grid = new Map()
	for (let x = -4; x <= 12; x++) for (let y = -4; y <= 4; y++) grid.set(`${x},${y}`, { id: grid.size, x, y, entity: null, obstacle: false, empty: true })
	const cell = (x, y = 0) => grid.get(`${x},${y}`) ?? null
	const gun = { name: "gun", cost: 2, minRange: 1, maxRange: 5, maxUses: -1, needsLos: false, launchType: 7,
		features: [{ type: Effect.DAMAGE, minValue: 10, maxValue: 10 }] }
	const hit = (from, to, item) => distance(from, to) >= item.minRange && distance(from, to) <= item.maxRange
	const events = []
	const me = {
		id: 1, name: "me", cell: cell(0), life: 300, maxLife: 300, strength: 0, wisdom: 0, absoluteShield: 0, relativeShield: 0,
		tp: 6, mp, weapon: gun, weapons: [gun], chips: [], say() {},
		distance(other) { return distance(this.cell, other.cell) },
		canUseWeapon(target) { return this.tp >= gun.cost && target.life > 0 && hit(this.cell, target.cell, gun) },
		canUseChip: () => false, chipCells: () => [],
		setWeapon(weapon) { this.weapon = weapon; return true },
		moveToward(destination, max = this.mp) {
			const cost = computeReachableCells(this, Math.min(this.mp, max), Fight.turn).costTo(destination)
			if (cost === null) return 0
			this.cell.entity = null; this.cell = destination; destination.entity = this; this.mp -= cost
			events.push(`move:${destination.x},${destination.y}:${cost}`)
			return cost
		},
		moveAwayFrom() { events.push("away"); return 0 },
		useWeapon(target) {
			this.tp -= gun.cost
			events.push(`shoot:${target.id}`)
			target.life = Math.max(0, target.life - 10)
			// Moteur : une entité morte quitte la carte (valeur exacte de son `cell` non vérifiée ; en combat, elle ne vaut plus la case du plan).
			if (target.life === 0) { target.cell.entity = null; target.cell = null }
			return 1
		}
	}
	const leek = { id: 2, name: "leek", cell: cell(9), life: 500, maxLife: 500, mp: 3, weapon: gun, absoluteShield: 0, relativeShield: 0 }
	const bulb = Object.setPrototypeOf({ id: 3, name: "puny_bulb", cell: cell(3), life: 30, maxLife: 30, mp: 3, weapon: null,
		absoluteShield: 0, relativeShield: 0 }, Bulb.prototype)
	const enemies = [bulb, leek]
	for (const entity of [me, ...enemies]) entity.cell.entity = entity
	globalThis.Fight = {
		turn: 1, me, getNearestEnemy: () => bulb, getAliveEnemies: () => enemies.filter((e) => e.life > 0), getAllies: () => [me],
		getEnemies: () => enemies, weaponCells: (target, weapon) => [...grid.values()].filter((from) => hit(from, target.cell, weapon))
	}
	globalThis.Field = { cellFromXY: cell, lineOfSight: () => true, distance }
	const reachable = computeReachableCells(me, mp, Fight.turn)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map((entry) =>
		[entry.cell.x * 4096 + entry.cell.y, { cell: entry.cell, mpCost: entry.cost, danger: 0, breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, pairsEvaluated: 0, lineOfSightCalls: 0, enemyCount: enemies.length })
	return { me, leek, bulb, gun, cell, events, profile: new LeekProfile(50), context: { reachable, threat, stagnation } }
}

/** Compteur après 4 tours sans dégâts, ennemis immobiles (seuil de l'approche passive : 3). */
function passive() {
	const tracker = new StagnationTracker()
	tracker.observe(1, 530, 3)
	for (let turn = 2; turn <= 5; turn++) { tracker.noteEnemyPositions("3,0;9,0"); tracker.observe(turn, 530, 3, 0, 2) }
	return tracker
}

test("fallback paths: a bulb that never hit me, in range, is not targeted while the leek lives; one that hit me is", () => {
	try {
		let w = world()
		const plan = evaluateTacticalPlans(w.me, w.profile, w.context).plan
		assert.ok(plan !== null && plan.target.id === 2, `plan conjoint : ${plan?.target.id}`)
		assert.equal(plan.weaponShots, 0, "aucun tir : le poireau est hors de portée")
		w = world()
		const hitMe = evaluateTacticalPlans(w.me, w.profile, { ...w.context, hitMe: (id) => id === 3 }).plan
		assert.equal(hitMe?.target.id, 3, "un bulbe qui m'a touché redevient une cible")
		w = world()
		executeReservePlan(w.me, w.profile, w.context)
		assert.ok(!w.events.includes("shoot:3"), `plan B : ${w.events}`)
		assert.ok(w.events.some((event) => event.startsWith("move:")), `plan B avance vers le poireau : ${w.events}`)
		w = world({ stagnation: passive() })
		const route = passiveApproach(w.me, w.context)
		assert.ok(route !== null && route.target.id === 2, `approche passive : route vers le poireau, pas vers le bulbe (${route?.target.id})`)
	} finally {
		delete globalThis.Bulb
	}
})

test("an enemy killed during my shots does not cancel the final move (fight 55082504, turn 3)", () => {
	try {
		const w = world()
		w.bulb.life = 10
		const plan = {
			target: w.bulb, shotCell: w.me.cell, destination: w.cell(-2), beforeMp: 0, afterMp: 2, weapon: w.gun, weaponShots: 1,
			chips: [], protection: [], tpUsed: 2, usefulDamage: 10, danger: 0, score: 10,
			state: { turn: 1, enemies: [w.bulb, w.leek].map((enemy) => ({ enemy, cell: enemy.cell })) }
		}
		executeTacticalPlan(w.me, plan)
		assert.deepEqual(w.events, ["shoot:3", "move:-2,0:2"])
	} finally {
		delete globalThis.Bulb
	}
})
