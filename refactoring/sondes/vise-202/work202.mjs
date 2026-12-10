// Fiche 202 (hors dépôt) : unités de travail du faisceau avec et sans Convoitise, monde du test (deux ennemis en X), pour isoler l'écart.
// node work202.mjs <dist>
const dist = process.argv[2]
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam } = await import(`${dist}/Classes/Plannification/BookPlanner.js`)
const { resetBookCache } = await import(`${dist}/Classes/Plannification/BookCatalog.js`)
const { computeReachableCells } = await import(`${dist}/Classes/Context/ReachableCells.js`)
const { ThreatMap } = await import(`${dist}/Classes/Context/ThreatMap.js`)
const { LeekProfile } = await import(`${dist}/Classes/LeekProfile.js`)
const { initLeekLogging, LogConfig } = await import(`${dist}/Toolbox/Logger.js`)
const config = new LogConfig(); config.setAll(false); initLeekLogging(config)
const feature = (type, min, max, turns = 0, targets = 31, modifiers = 0) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers })
const gun = (cost) => ({ id: 1, name: "gun", cost, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
const covetousness = (extra = {}) => ({
	id: 120, name: "covetousness", cost: 2, cooldown: 2, currentCooldown: 0, minRange: 0, maxRange: 8, needsLos: true, launchType: 7, maxUses: -1, area: 9,
	features: [feature(32, 1, 1, 2, 29, 6)], ...extra
})
function world({ foes = [[8, 5]], chips = [covetousness()], tp = 10, mp = 3, cost = 4 } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 31; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 31 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = gun(cost)
	const me = { id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp, tp, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects: [], launchedEffects: [], cell: cells.get("2,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemies = foes.map(([x, y], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: 1000, maxLife: 1000, mp: 0, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => enemies, getNearestEnemy: () => enemies[0], getEnemies: () => enemies, getAllies: () => [me] }
	const threatOf = (reachable) => new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost: mpCost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost, danger: 0, breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: enemies.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	const reachable = computeReachableCells(me, me.mp, 1)
	return { me, enemies, cells, context: { reachable, threat: threatOf(reachable) }, profile: new LeekProfile() }
}
const foes = [[8, 4], [9, 5]]
for (const [name, chips] of [["none", []], ["cooling", [covetousness({ currentCooldown: 1 })]], ["ready", [covetousness()]]]) {
	const w = world({ foes, chips, tp: 13 })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1 })
	const options = run.trace.candidates.filter((step) => step.boosts.some((boost) => boost.aimed !== undefined))
	console.log(name, "work", run.work, "sink", run.trace.candidates.length, "options", options.length, options.map((s) => s.key).join(" "))
}
