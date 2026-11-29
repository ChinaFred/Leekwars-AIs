// Sonde (lecture seule, dist/ actuel, hors jeu) : part de la sous-phase `summon` dans les unités de travail du faisceau, code ACTUEL
// (valeur moyenne du bulbe, sans simulation). Les unités de travail ne sont pas des opérations : indicateur relatif seulement.
const R = "/home/user/Leekwars-AIs"
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam } = await import(`${R}/dist/Classes/Plannification/BookPlanner.js`)
const { resetBookCache } = await import(`${R}/dist/Classes/Plannification/BookCatalog.js`)
const { BookBudget } = await import(`${R}/dist/Classes/Plannification/BookBudget.js`)
const { computeReachableCells } = await import(`${R}/dist/Classes/Context/ReachableCells.js`)
const { ThreatMap } = await import(`${R}/dist/Classes/Context/ThreatMap.js`)
const { LeekProfile } = await import(`${R}/dist/Classes/LeekProfile.js`)
const { initLeekLogging, LogConfig } = await import(`${R}/dist/Toolbox/Logger.js`)
const config = new LogConfig(); config.setAll(false); initLeekLogging(config)
const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
const bulbKit = () => [
	chip(21, "helmet", 3, 3, [feature(6, 15, 15, 2)], { maxRange: 4 }), chip(19, "pebble", 2, 1, [feature(1, 2, 34)], { needsLos: true, maxRange: 5 }),
	chip(3, "bandage", 2, 1, [feature(2, 23, 28)], { needsLos: true, maxRange: 6 }), chip(8, "protein", 3, 3, [feature(38, 80, 100, 2)], { maxRange: 4 })
]
const punyBulb = (kit) => chip(73, "puny_bulb", 6, 4, [feature(14, 1, 1)], {
	minRange: 1, maxRange: 3, needsLos: true, bulbChips: kit, bulbStats: { 0: [50, 300], 1: [4, 7], 2: [3, 5], 3: [0, 100], 4: [0, 100], 6: [0, 100], 12: [0, 100], 13: [0, 0] }
})
const bulbProfile = new LeekProfile({ attack: 0.4, kill: 0.2, defense: 0, shield: 0, selfHeal: 0, allyHeal: 2, allyBoost: 1.5, progress: 1.25, survival: 0 })
// Kassbi niveau 49 approché : magnum (5 PT, 2 tirs), étincelle, flamme, protéine, motivation, + bulbe chétif.
const magnum = { id: 45, name: "magnum", cost: 5, minRange: 1, maxRange: 8, needsLos: true, launchType: 7, maxUses: 2, area: 1, features: [feature(1, 25, 40)] }
const kit = () => [chip(18, "spark", 3, 0, [feature(1, 8, 16)], { needsLos: false, maxRange: 10 }), chip(5, "flame", 4, 0, [feature(1, 29, 31)], { needsLos: true, minRange: 2, maxRange: 7, maxUses: 3 }),
	chip(8, "protein", 3, 3, [feature(38, 80, 100, 2)], { maxRange: 4 }), chip(15, "motivation", 4, 6, [feature(32, 2, 2, 3)], { maxRange: 5 })]
function world({ withSummon, enemyAt, mp = 5, tp = 10, life = 564 }) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 31; x++) for (let y = 0; y < 17; y++) cells.set(`${x},${y}`, { id: y * 31 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const chips = withSummon ? [...kit(), punyBulb(bulbKit())] : kit()
	const me = { id: 1, name: "Kassbi", level: 49, life, maxLife: 564, mp, tp, strength: 160, magic: 0, agility: 10, wisdom: 0, science: 0, resistance: 10,
		absoluteShield: 0, relativeShield: 0, weapon: magnum, weapons: [magnum], chips, effects: [], launchedEffects: [], cell: cells.get(`8,8`),
		summon: () => 1, distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: 500, maxLife: 500, mp: 5, tp: 10, weapon: { maxRange: 7 }, weapons: [], chips: [], absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${enemyAt[0]},${enemyAt[1]}`) }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 3, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me], SUMMON_LIMIT: 8 }
	const reachable = computeReachableCells(me, me.mp, 3)
	const threat = new ThreatMap(me.id, 3, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: Math.max(0, 120 - 10 * (Math.abs(cell.x - enemy.cell.x) + Math.abs(cell.y - enemy.cell.y))), breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, context: { reachable, threat }, profile: new LeekProfile() }
}
function measure(label, options) {
	const budget = new class extends BookBudget { ops() { return this.work }; guard() {} }()
	const w = world(options)
	const t0 = process.hrtime.bigint()
	const run = planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3, bulbProfile, budget })
	const ms = Number(process.hrtime.bigint() - t0) / 1e6
	const levels = run.result.levels
	const tot = levels.reduce((s, l) => s + l.ops, 0), sum = levels.reduce((s, l) => s + (l.summon ?? 0), 0)
	const first = run.result.best?.steps[0]
	console.log(`${label} : unités ${run.work} (niveaux ${levels.map((l) => `${l.ops}${l.cut ? "!" : ""} dont summon ${l.summon ?? 0}`).join(" | ")}) ; part summon ${(100 * sum / Math.max(1, tot)).toFixed(1)} % ; ${ms.toFixed(0)} ms ; meilleur tour 1 : ${first?.summon ? "INVOQUE" : "sans invocation"}, score ${run.result.best?.score.toFixed(1)}`)
	return run.work
}
for (const enemyAt of [[14, 8], [20, 8], [28, 8]]) {
	console.log(`-- ennemi à ${Math.abs(enemyAt[0] - 8)} cases`)
	const a = measure("   sans puce d'invocation", { withSummon: false, enemyAt })
	const b = measure("   avec bulbe chétif      ", { withSummon: true, enemyAt })
	console.log(`   rapport d'unités avec/sans : ${(b / a).toFixed(2)}`)
}
