// Monde de sonde (lecture seule du dépôt) : dérivé de tests/book-beam-equivalence.test.mjs, avec parts de danger par ennemi.
export function rng(seed) {
	let a = seed >>> 0
	return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}
export const EFFECT = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
export const gun = (extra = {}) => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: true, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)], ...extra })
export const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
export const CHIPS = {
	rock: () => chip(10, "rock", 5, 3, [feature(1, 40, 40)]),
	protein: (turns = 2) => chip(11, "protein", 3, 4, [feature(3, 60, 60, turns)]),
	motivation: () => chip(12, "motivation", 2, 6, [feature(8, 4, 4, 3)]),
	cure: (heal = 40) => chip(13, "cure", 4, 2, [feature(2, heal, heal)]),
	spark: () => chip(14, "spark", 3, 0, [feature(1, 12, 12)], { maxRange: 10 }),
	shield: (turns = 2, abs = 30) => chip(20, "shield", 4, 4, [feature(6, abs, abs, turns)]),
	wall: () => chip(23, "wall", 3, 3, [feature(5, 15, 15, 2)]),
	solidification: () => chip(21, "solidification", 6, 5, [feature(42, 180, 200, 3)]),
	knowledge: () => chip(22, "knowledge", 5, 4, [feature(44, 250, 270, 2)]),
	flash: () => chip(15, "flash", 3, 1, [feature(1, 30, 30)], { needsLos: true, minRange: 1, maxRange: 7 }),
	pebble: () => chip(16, "pebble", 2, 0, [feature(1, 15, 15)], { needsLos: true, maxRange: 5 }),
	leather: () => chip(17, "leather", 3, 5, [feature(4, 100, 100, 2)]),
	boots: () => chip(18, "boots", 3, 5, [feature(7, 2, 2, 2)])
}
export const blockedBy = (walls) => (from, to) => {
	const steps = 2 * Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))
	for (let i = 1; i < steps; i++) {
		const x = Math.round(from.x + (to.x - from.x) * i / steps)
		const y = Math.round(from.y + (to.y - from.y) * i / steps)
		if (walls.some(([wx, wy]) => wx === x && wy === y)) return false
	}
	return true
}
/** `parts(cell)` : tableau [{ enemyId, damage }] ; danger = somme. M = modules d'un dist (planBeam, resetBookCache, computeReachableCells, ThreatMap, LeekProfile). */
export function world(M, { me: at = [6, 5], tp = 10, mp = 3, life = 300, maxLife = 300, chips = [], enemies = [[10, 5, 1000]], parts = () => [], walls = [], sight = null, effects = [], weapon = gun(), enemyMp = 3, width = 25, height = 11, strength = 0 } = {}) {
	delete globalThis.System
	globalThis.Effect = EFFECT
	M.resetBookCache()
	const cells = new Map()
	for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) cells.set(`${x},${y}`, { id: y * width + x, x, y, empty: true, obstacle: false, entity: null })
	for (const [x, y] of walls) cells.get(`${x},${y}`).obstacle = true
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: sight ?? (walls.length ? blockedBy(walls) : () => true) }
	const me = { id: 1, name: "me", level: 25, life, maxLife, mp, tp, strength, magic: 0, agility: 100, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: weapon ? [weapon] : [], chips, effects, launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp, extra], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: hp, mp: enemyMp, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`), ...(extra ?? {}) }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me] }
	const reachable = M.computeReachableCells(me, me.mp, 1)
	const threat = new M.ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) => {
		const breakdown = parts(cell).filter((p) => p.damage > 0)
		return [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: breakdown.reduce((s, p) => s + p.damage, 0), breakdown }]
	})),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSight: 0, lineOfSightCalls: 0 })
	return { me, foes, cells, context: { reachable, threat }, profile: new M.LeekProfile() }
}
export async function load(dir) {
	const P = await import(dir + "/dist/Classes/Plannification/BookPlanner.js")
	const B = await import(dir + "/dist/Classes/Plannification/BookBeam.js")
	const C = await import(dir + "/dist/Classes/Plannification/BookCatalog.js")
	const R = await import(dir + "/dist/Classes/Context/ReachableCells.js")
	const T = await import(dir + "/dist/Classes/Context/ThreatMap.js")
	const L = await import(dir + "/dist/Classes/LeekProfile.js")
	const G = await import(dir + "/dist/Toolbox/Logger.js")
	const U = await import(dir + "/dist/Classes/Plannification/BookBudget.js")
	const O = await import(dir + "/dist/Classes/Plannification/BookObjective.js")
	const config = new G.LogConfig(); config.setAll(false); G.initLeekLogging(config)
	return { ...P, ...B, ...C, ...R, ...T, ...L, ...G, ...U, ...O }
}
export const stepJson = (step) => JSON.stringify([step.key, step.group, step.shotCell.id, step.finalCell.id, step.beforeMp, step.afterMp, step.combo.items, step.net,
	step.boosts.map((b) => b.chip.name), step.supports.map((s) => s.chip.name), step.shields, step.tpGain, step.tpUsed, step.danger, step.outcome,
	step.lethal, step.limit, step.score, step.fleePenalty, step.idleCredit, step.target?.enemy.id ?? null, step.target?.life ?? null,
	step.follow === null ? null : [step.follow.target.enemy.id, step.follow.combo.items, step.follow.net, step.follow.damage]])
