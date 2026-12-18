// Entrave d'appoint (`BookAppoint.ts`) : les PT que le plan retenu laisse lancent ses puces d'entrave sans dégât, après les tirs et avant le
// repli. Avant : ces PT étaient perdus (manche Guerre du tournoi d'IA du 18 décembre 2026 : 0,1 lancer d'entrave par combat, 2 à 4 au top 10).
// Valeurs des puces : catalogue du jeu (`chip/get-all`).
import assert from "node:assert/strict"
import test from "node:test"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
globalThis.Fight = { turn: 4 }
const { planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { executeTacticalPlan } = await import("../dist/Classes/Plannification/TacticalExecution.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, v1, v2, turns, modifiers, targets = 31) => ({ type, minValue: v1, maxValue: v1 + v2, turns, targets, modifiers })
const chip = (id, name, cost, minRange, maxRange, area, cooldown, maxUses, features) =>
	({ id, name, cost, minRange, maxRange, launchType: 7, area, needsLos: true, maxUses, cooldown, currentCooldown: 0, features })
const tranquilizer = () => chip(94, "tranquilizer", 3, 1, 8, 3, 0, 4, [feature(18, 0.5, 0.1, 1, 0)])
const slowDown = () => chip(92, "slow_down", 3, 1, 8, 1, 0, 4, [feature(17, 0.3, 0.1, 1, 1)])
const alteration = () => chip(165, "alteration", 3, 6, 12, 1, 1, -1, [feature(30, 18, 2, 0, 0)])
const pistol = () => ({ id: 37, name: "pistol", cost: 3, minRange: 1, maxRange: 6, launchType: 7, area: 1, needsLos: true, maxUses: 2, features: [feature(1, 15, 0, 0, 0)] })

/**
 * Grille ouverte 25 x 11, tour `turn` : moi en `at` (0 PM, `tp` PT, pistolet en main, rangé si `armed` est faux), ennemis `foes` ([x, y, PV, extra]),
 * alliés `allies` ([x, y]). Danger de chaque case : 50 par ennemi. Exécution simulée : `events` (lancers, tirs, marche).
 */
function world({ at = [6, 5], tp = 11, turn = 4, foes = [[10, 5, 400]], allies = [], chips = [tranquilizer()], armed = true, sight = () => true } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: sight }
	const events = []
	const range = (item, from, to) => {
		const distance = Math.abs(from.x - to.x) + Math.abs(from.y - to.y)
		return distance >= item.minRange && distance <= item.maxRange
	}
	const gun = pistol()
	const me = {
		id: 1, name: "me", level: 100, life: 1000, maxLife: 1000, mp: 0, tp, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: armed ? gun : null, weapons: [gun], chips, effects: [], launchedEffects: [],
		cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) },
		canUseChip(c, target) { return target.life > 0 && range(c, this.cell, target.cell) },
		useChip(c, target) { this.tp -= c.cost; events.push(`${c.name}>#${target.id}`); return 1 },
		canUseWeapon(target, w = this.weapon) { return target.life > 0 && range(w, this.cell, target.cell) },
		useWeapon(target) { this.tp -= this.weapon.cost; target.life -= 15; events.push(`${this.weapon.name}>#${target.id}`); return 1 },
		setWeapon(w) { this.tp -= 1; this.weapon = w; return 1 }
	}
	me.cell.entity = me
	const entity = (id, [x, y, life = 400, extra = {}]) => {
		const made = { id, name: `#${id}`, life, maxLife: 400, mp: 3, tp: 10, strength: 0, magic: 0, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], summoned: false, cell: cells.get(`${x},${y}`), ...extra }
		made.cell.entity = made
		return made
	}
	const enemies = foes.map((foe, i) => entity(2 + i, foe))
	const friends = allies.map((ally, i) => entity(20 + i, ally))
	globalThis.Fight = {
		turn, me, getAliveEnemies: () => enemies.filter((e) => e.life > 0), getNearestEnemy: () => enemies[0], getEnemies: () => enemies,
		getAllies: () => [me, ...friends]
	}
	const reachable = computeReachableCells(me, me.mp, turn)
	const threat = new ThreatMap(me.id, turn, new Map([...reachable.entries()].map(({ cell, cost }) => {
		const breakdown = enemies.map((enemy) => ({ enemyId: enemy.id, name: enemy.name, damage: 50 }))
		return [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: 50 * enemies.length, breakdown }]
	})), { candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: enemies.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, enemies, friends, events, cells, profile: new LeekProfile(), context: { reachable, threat } }
}

const planOf = (w) => planWithBook(w.me, w.context, w.profile, { depth: 1 })
const appointOf = (w) => { const appoint = planOf(w).appoint; return appoint === undefined ? null : [appoint.target.id, appoint.chips.map((c) => c.name).join("+")] }

test("the TP the chosen plan leaves cast a shackle on its target; the plan itself does not change", () => {
	// 11 PT : 2 tirs de pistolet (6 PT), il en reste 5. Avant : rien d'autre, 5 PT perdus (`plan.appoint` absent).
	const plan = planOf(world())
	assert.deepEqual([plan.weaponShots, plan.chips.length, plan.tpUsed, plan.usefulDamage], [2, 0, 6, 30], "the plan: two shots, as without the chip")
	assert.deepEqual([plan.appoint.target.id, plan.appoint.chips.map((c) => c.name)], [2, ["tranquilizer"]], "one cast: a second one would replace the first")
	assert.deepEqual(planOf(world({ chips: [] })).appoint, undefined, "no shackle chip: nothing")
})

test("order and count: TP first, then max life, then MP; a stackable shackle takes every cast the TP left allow", () => {
	// 15 PT : 6 pour les tirs, 9 restent. Tranquillisant (3 PT, non cumulable : 1 lancer), puis Ralentissement (cumulable : 2 lancers).
	assert.deepEqual(appointOf(world({ tp: 15, chips: [slowDown(), tranquilizer()] })), [2, "tranquilizer+slow_down+slow_down"])
	// Altération (portée 6 à 12, vie max) avant le Ralentissement ; la cible est blessée par mes tirs (30 PV).
	assert.deepEqual(appointOf(world({ tp: 12, foes: [[12, 5, 400]], chips: [slowDown(), alteration()] })), [2, "alteration+slow_down"])
	assert.deepEqual(appointOf(world({ tp: 9, chips: [slowDown()] })), [2, "slow_down"], "3 TP left: one cast")
})

test("nothing when the TP left do not pay a chip, when the chip is not ready, or at turn 1 when the last TP equips a weapon", () => {
	assert.equal(appointOf(world({ tp: 8 })), null, "2 TP left")
	const cooling = tranquilizer(); cooling.currentCooldown = 1
	assert.equal(appointOf(world({ chips: [cooling] })), null, "chip on cooldown")
	// Tour 1 sans arme en main : pas de tir (ennemi à 7 cases, hors de portée du pistolet rangé), 3 PT dont 1 gardé pour équiper.
	assert.equal(appointOf(world({ tp: 3, turn: 1, armed: false, foes: [[13, 5, 400]] })), null)
	assert.deepEqual(appointOf(world({ tp: 3, turn: 2, armed: false, foes: [[13, 5, 400]] })), [2, "tranquilizer"], "later turns: no TP kept")
})

test("a zone shackle is never cast on a friend nor on me", () => {
	// Tranquillisant : cercle 1 autour de la cible. Un allié voisin de la cible : pas de lancer ; le Ralentissement (case seule) part.
	assert.equal(appointOf(world({ allies: [[10, 6]] })), null, "ally next to the target")
	assert.deepEqual(appointOf(world({ allies: [[10, 6]], chips: [tranquilizer(), slowDown()] })), [2, "slow_down"])
	assert.deepEqual(appointOf(world({ allies: [[10, 7]] })), [2, "tranquilizer"], "ally two cells away: outside the zone")
	// Moi à 1 case de la cible : la zone me couvrirait.
	assert.equal(appointOf(world({ at: [9, 5] })), null, "caster inside the zone")
})

test("max life is only taken from a wounded target", () => {
	// Sans tir (ennemi à 8 cases, pistolet hors de portée) : cible à PV pleins, rien ; blessée, l'Altération part.
	assert.equal(appointOf(world({ foes: [[14, 5, 400]], chips: [alteration()] })), null, "full life: the engine would take nothing")
	assert.deepEqual(appointOf(world({ foes: [[14, 5, 350]], chips: [alteration()] })), [2, "alteration"])
})

test("without a shot, or when the shots kill the target: the nearest enemy leek a chip reaches, never a summon", () => {
	// Sans tir (aucun ennemi à portée du pistolet) : le poireau ennemi le plus proche à portée de la puce.
	assert.deepEqual(appointOf(world({ foes: [[14, 5, 400], [13, 5, 400]] })), [3, "tranquilizer"], "#3 at 7 cells before #2 at 8")
	assert.deepEqual(appointOf(world({ foes: [[14, 5, 400], [13, 5, 400, { summoned: true }]] })), [2, "tranquilizer"], "the summon is skipped")
	assert.equal(appointOf(world({ foes: [[16, 5, 400]] })), null, "10 cells: out of range")
	assert.equal(appointOf(world({ foes: [[14, 5, 400]], sight: () => false })), null, "no line of sight")
	// Mes tirs tuent la cible (20 PV) : l'entrave va à l'autre poireau à portée.
	assert.deepEqual(appointOf(world({ foes: [[10, 5, 20], [6, 9, 400]] })), [3, "tranquilizer"])
})

test("execution: after the shots, before the summon's TP, only on a living target", () => {
	const w = world()
	executeTacticalPlan(w.me, planOf(w))
	assert.deepEqual([w.events, w.me.tp], [["pistol>#2", "pistol>#2", "tranquilizer>#2"], 2], "shots first, then the shackle with what is left")
	// Cible morte pendant mes tirs : rien n'est lancé, aucun PT dépensé.
	const dead = world()
	const plan = planOf(dead)
	dead.me.useWeapon = function (target) { this.tp -= this.weapon.cost; target.life = 0; dead.events.push(`pistol>#${target.id}`); return 1 }
	executeTacticalPlan(dead.me, plan)
	assert.deepEqual([dead.events, dead.me.tp], [["pistol>#2"], 8])
	// Invocation prévue (4 PT) : l'entrave ne prend pas ses PT (5 restent, 3 + 4 > 5).
	const summoning = world()
	const bulb = chip(73, "puny_bulb", 4, 1, 3, 1, 4, -1, [feature(14, 1, 0, 0, 0)])
	executeTacticalPlan(summoning.me, { ...planOf(summoning), summon: { chip: bulb, cell: summoning.cells.get("6,6") } })
	assert.deepEqual([summoning.events, summoning.me.tp], [["pistol>#2", "pistol>#2"], 5])
})
