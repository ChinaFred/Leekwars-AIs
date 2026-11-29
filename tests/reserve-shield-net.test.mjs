import test from "node:test"
import assert from "node:assert/strict"
import { planAct } from "../dist/Brain/PlanActScenario.js"
import { computeReachableCells } from "../dist/Classes/Context/ReachableCells.js"
import { ThreatMap } from "../dist/Classes/Context/ThreatMap.js"
import { LeekProfile } from "../dist/Classes/LeekProfile.js"
import { initLeekLogging, LogConfig } from "../dist/Toolbox/Logger.js"

/**
 * Plan B contre un ennemi protégé. Moteur (`EffectDamage`) : par COUP, `d -= d x relatif / 100 + absolu`, plancher 0, le bouclier
 * absolu n'étant jamais consommé. Combat 55-test (989e826), tour 25 : Casque (21 absolu) sur Rex, 3 tirs de 15-20 de Poireautecteur
 * = « perd 0 PV » trois fois, le plan B tirait quand même (dégâts bruts).
 */
function world({ tp = 10, weapons = null, chips = [] } = {}) {
	globalThis.Effect = { DAMAGE: 1, HEAL: 2, ABSOLUTE_SHIELD: 3, RELATIVE_SHIELD: 4 }
	const grid = new Map()
	for (let x = -4; x <= 9; x++) for (let y = -4; y <= 4; y++) grid.set(`${x},${y}`, { x, y, id: grid.size, obstacle: false, entity: null })
	const cell = (x, y = 0) => grid.get(`${x},${y}`) ?? null
	const weapon = (name, cost, damage) => ({ name, cost, minRange: 1, maxRange: 6, maxUses: -1, needsLos: true,
		features: [{ type: 1, minValue: damage, maxValue: damage }] })
	const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
	const hit = (from, target, item) => distance(from, target.cell) >= item.minRange && distance(from, target.cell) <= item.maxRange
	const events = []
	const gun = weapon("gun", 4, 30)
	const me = { id: 1, name: "me", cell: cell(0), life: 90, maxLife: 100, tp, mp: 4, strength: 0, wisdom: 0,
		weapon: gun, weapons: weapons ? [gun, ...weapons] : [gun], chips,
		distance: (target) => distance(me.cell, target.cell),
		canUseWeapon: (target, item = me.weapon) => target.life > 0 && hit(me.cell, target, item),
		canUseChip: (chip, target) => target.life > 0 && distance(me.cell, target.cell) <= chip.maxRange,
		chipCells: () => [me.cell],
		setWeapon(item) { events.push("equip"); me.weapon = item; me.tp-- },
		useWeapon() { events.push(`shoot:${me.weapon.name}`); me.tp -= me.weapon.cost; return 1 },
		useChip(chip) { events.push(`chip:${chip.name}`); me.tp -= chip.cost; return 1 },
		moveToward(destination, limit) {
			events.push("move")
			const cost = computeReachableCells(me, Math.min(me.mp, limit)).costTo(destination)
			me.cell.entity = null; me.cell = destination; destination.entity = me; me.mp -= cost
			return cost
		},
		moveAwayFrom() { events.push("retreat") }
	}
	me.cell.entity = me
	// Hors de portée (7 > 6) : le plan conjoint doit appeler le fournisseur natif, abandonne, et le plan B joue.
	const enemy = { id: 2, cell: cell(7), life: 300, maxLife: 300, mp: 3, weapon: gun, absoluteShield: 0, relativeShield: 0 }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 6, me, getNearestEnemy: () => enemy, getAliveEnemies: () => [enemy], getEnemies: () => [enemy],
		weaponCells: (target, item) => [...grid.values()].filter((c) => hit(c, target, item)) }
	globalThis.Field = { cellFromXY: cell, distance, lineOfSight: () => true }
	// Comme `reserve-plan.test.mjs` : le plan conjoint abandonne après le fournisseur natif (+61 % d'opérations), le plan B joue.
	let ops = 100000
	globalThis.System = { get operations() { return ops }, maxOperations: 1000000 }
	const native = Fight.weaponCells
	Fight.weaponCells = (...args) => { ops = 710000; return native(...args) }
	const reachable = computeReachableCells(me, me.mp)
	const threat = new ThreatMap(me.id, 6, new Map([...reachable.entries()].map((entry) =>
		[entry.cell.x * 4096 + entry.cell.y, { cell: entry.cell, danger: 0, mpCost: entry.cost, breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 })
	const config = new LogConfig(); config.setAll(false); initLeekLogging(config)
	return { me, enemy, events, weapon, run: () => planAct(me, new LeekProfile(), { reachable, threat }) }
}

test("a shot the target's shield absorbs entirely is not played", () => {
	const open = world(); open.run()
	assert.ok(open.events.includes("shoot:gun"), "sans bouclier le plan B tire")
	const shielded = world(); shielded.enemy.absoluteShield = 30; shielded.run()
	assert.ok(!shielded.events.some((event) => event.startsWith("shoot")), `tir absorbé joué : ${shielded.events}`)
	const partial = world(); partial.enemy.absoluteShield = 10; partial.run()
	assert.ok(partial.events.includes("shoot:gun"), "un tir qui passe en partie reste utile")
})

test("the relative shield is applied before the absolute one on the same hit", () => {
	// 30 x (1 - 50 %) - 15 = 0 : absorbé ; 30 - 15 = 15 puis 50 % = 7,5 serait un mauvais ordre (un tir utile).
	const absorbed = world(); absorbed.enemy.relativeShield = 50; absorbed.enemy.absoluteShield = 15; absorbed.run()
	assert.ok(!absorbed.events.some((event) => event.startsWith("shoot")), `${absorbed.events}`)
	const passes = world(); passes.enemy.relativeShield = 50; passes.enemy.absoluteShield = 10; passes.run()
	assert.ok(passes.events.includes("shoot:gun"))
})

test("the weapon is chosen on damage after shield, per hit", () => {
	// gun : 3 tirs de 30 (12 PT) ; fusil : 1 tir de 50 (11 PT avec le changement). Bruts : 90 contre 50. Bouclier 25 : 15 contre 25.
	const rifle = (w) => ({ name: "rifle", cost: 10, minRange: 1, maxRange: 6, maxUses: -1, needsLos: true,
		features: [{ type: 1, minValue: 50, maxValue: 50 }] })
	const raw = world({ tp: 12, weapons: [rifle()] }); raw.run()
	assert.ok(raw.events.includes("shoot:gun") && !raw.events.includes("shoot:rifle"), `${raw.events}`)
	const shielded = world({ tp: 12, weapons: [rifle()] }); shielded.enemy.absoluteShield = 25; shielded.run()
	assert.ok(shielded.events.includes("shoot:rifle") && !shielded.events.includes("shoot:gun"), `${shielded.events}`)
})

test("an offensive chip absorbed entirely is not cast; its casts follow the net damage", () => {
	const bolt = { name: "bolt", cost: 2, minRange: 1, maxRange: 8, maxUses: -1, cooldown: 0, currentCooldown: 0, needsLos: true,
		features: [{ type: 1, minValue: 30, maxValue: 30 }] }
	const open = world({ chips: [bolt] }); open.run()
	assert.ok(open.events.includes("chip:bolt"), `${open.events}`)
	const shielded = world({ chips: [bolt] }); shielded.enemy.absoluteShield = 30; shielded.run()
	assert.ok(!shielded.events.some((event) => event.startsWith("chip") || event.startsWith("shoot")), `${shielded.events}`)
	// 100 PV, net 10 par lancer : 10 lancers (au lieu de 4 bruts) ; limités par les PT (10 / 2 = 5).
	const weak = world({ chips: [bolt] }); weak.enemy.life = 100; weak.enemy.absoluteShield = 20; weak.run()
	assert.equal(weak.events.filter((event) => event === "chip:bolt").length, 5)
})
