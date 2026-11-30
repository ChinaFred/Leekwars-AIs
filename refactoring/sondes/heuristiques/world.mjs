// Monde de sonde du vérificateur (grille ouverte 31 x 15) : équipement RÉEL de Kassbi (données de l'API chip/get-all et weapon/get-all).
const DIST = "/home/user/Leekwars-AIs/dist"
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
export const { planBeam, planWithBook } = await import(`${DIST}/Classes/Plannification/BookPlanner.js`)
export const { resetBookCache } = await import(`${DIST}/Classes/Plannification/BookCatalog.js`)
export const { computeReachableCells } = await import(`${DIST}/Classes/Context/ReachableCells.js`)
export const { ThreatMap } = await import(`${DIST}/Classes/Context/ThreatMap.js`)
export const { LeekProfile } = await import(`${DIST}/Classes/LeekProfile.js`)
export const { StandoffTracker } = await import(`${DIST}/Classes/Plannification/BookStandoff.js`)
export const AllySupport = await import(`${DIST}/Classes/Plannification/AllySupport.js`)
const { initLeekLogging, LogConfig } = await import(`${DIST}/Toolbox/Logger.js`)
const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

export const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const item = (id, name, cost, minRange, maxRange, needsLos, maxUses, features, extra = {}) =>
	({ id, name, cost, minRange, maxRange, needsLos, launchType: 7, maxUses, area: 1, features, ...extra })
export const KIT = () => {
	const magnum = item(45, "magnum", 5, 1, 8, true, 2, [feature(1, 25, 40)])
	const chip = (id, name, cost, cooldown, minRange, maxRange, needsLos, maxUses, features) =>
		({ ...item(id, name, cost, minRange, maxRange, needsLos, maxUses, features), cooldown, currentCooldown: 0 })
	return {
		magnum,
		spark: chip(18, "spark", 3, 0, 0, 10, false, 5, [feature(1, 8, 16)]),
		flash: chip(6, "flash", 3, 1, 1, 10, true, -1, [feature(1, 32, 35)]),
		flame: chip(5, "flame", 4, 0, 2, 7, true, 3, [feature(1, 29, 31)]),
		protein: chip(8, "protein", 3, 3, 0, 4, true, -1, [feature(38, 80, 100, 2)]),
		motivation: chip(15, "motivation", 4, 6, 0, 5, true, -1, [feature(32, 2, 2, 3)]),
		boots: chip(14, "leather_boots", 3, 5, 0, 5, true, -1, [feature(31, 2, 2, 2)])
	}
}
export function world({ me: at = [6, 7], tp = 10, mp = 5, life = 540, maxLife = 540, strength = 160, chips, enemies = [[16, 7, 447]], danger = () => 0, threats = () => [], turn = 5,
	effects = [], weapon, weapons, profile = new LeekProfile({ attack: 1, kill: 0.5, defense: 0.5, shield: 0, selfHeal: 0.5, allyHeal: 0.5, allyBoost: 0.5, progress: 1.25, survival: 1 }), extraMe = {}, allies = [] } = {}) {
	delete globalThis.System
	resetBookCache()
	const kit = KIT()
	chips ??= [kit.spark, kit.flash, kit.flame, kit.protein, kit.motivation, kit.boots]
	weapon = weapon === undefined ? kit.magnum : weapon
	const cells = new Map()
	for (let x = 0; x < 31; x++) for (let y = 0; y < 15; y++) cells.set(`${x},${y}`, { id: y * 31 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const dist = function (other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) }
	const me = { id: 1, name: "Kassbi", level: 50, life, maxLife, mp, tp, strength, magic: 0, agility: 10, wisdom: 0, science: 0, resistance: 10,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: weapons ?? (weapon ? [weapon] : []), chips, effects, launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`), distance: dist, ...extraMe }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp, extra = {}], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: extra.maxLife ?? hp, mp: 5, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`), distance: dist, ...extra }
		enemy.cell.entity = enemy
		return enemy
	})
	const friends = allies.map(([x, y, extra = {}], i) => {
		const ally = { id: 50 + i, name: `ally${i}`, life: 300, maxLife: 300, mp: 3, tp: 10, strength: 0, weapon: null, weapons: [], chips: [], effects: [], launchedEffects: [],
			absoluteShield: 0, relativeShield: 0, cell: cells.get(`${x},${y}`), distance: dist, ...extra }
		ally.cell.entity = ally
		return ally
	})
	globalThis.Fight = { turn, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me, ...friends] }
	const reachable = computeReachableCells(me, me.mp, turn)
	const threat = new ThreatMap(me.id, turn, new Map([...reachable.entries()].map(({ cell, cost }) => {
		const breakdown = threats(cell).map(([enemyId, damage]) => ({ enemyId, name: `#${enemyId}`, damage }))
		return [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: breakdown.reduce((sum, part) => sum + part.damage, danger(cell)), breakdown }]
	})),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, foes, friends, profile, context: { reachable, threat }, cells, kit }
}
export const namesOf = (run, step) => step.combo.items.map((i) => run.catalog.book.items[i].ref.name)
export const describe = (run, step) => `[${step.shotCell.x},${step.shotCell.y}>${step.finalCell.x},${step.finalCell.y} ${namesOf(run, step).join("+") || "-"}` +
	`${step.boosts.length ? " boost:" + step.boosts.map((b) => b.chip.name).join("+") : ""}${step.supports.length ? " support:" + step.supports.map((s) => s.chip.name).join("+") : ""}` +
	`${step.allyAid ? ` ally ${step.allyAid.kind}:${step.allyAid.chip.name}` : ""}${step.summon ? " summon" : ""} dmg ${step.outcome.damage.toFixed(1)} danger ${step.danger} s ${step.score.toFixed(1)}]`
export const show = (title, run) => {
	console.log(`\n== ${title}`)
	if (run === null) { console.log("  planBeam: null"); return }
	for (const node of run.result.beam) console.log(`  ${node.score.toFixed(1)} : ${node.steps.map((s) => describe(run, s)).join(" ")}`)
}
