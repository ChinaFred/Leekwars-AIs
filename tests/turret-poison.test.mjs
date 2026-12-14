import assert from "node:assert/strict"
import test from "node:test"

// Tourelle empoisonnée (14 décembre 2026). 16 combats d'équipe du jour : les 5 défaites sont notre tourelle tuée, dans 3 d'entre elles surtout
// par le poison (55867579 : 1 829 PV de poison en 5 tours, aucun coup direct, aucun antidote lancé sur elle). Avant : l'agresseur de la base était
// l'ennemi le plus proche d'elle, jamais son empoisonneur lointain ; l'antidote ne se lançait que sur soi.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
globalThis.Turret = class Turret {}
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { stayStill } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")
const { poisonerOf, aggressorOf, baseAggressor, resetBaseDefense } = await import("../dist/Team/BaseDefense.js")
const { poisonLossOf } = await import("../dist/Classes/Context/PoisonOn.js")

const quiet = new LogConfig(); quiet.setAll(false); initLeekLogging(quiet)

const feature = (type, min, max, turns = 0, targets = 31) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers: 0 })
/** Antidote (table du jeu, puce 110) : retire les poisons puis soigne 25-35, 3 PT, recharge 4, portée 0-4, alliés et soi (cibles 30). */
const antidote = () => ({ id: 110, name: "antidote", cost: 3, cooldown: 4, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: true, launchType: 7,
	maxUses: -1, area: 1, features: [feature(23, 100, 100, 0, 30), feature(2, 25, 35, 0, 30)] })
const poison = (value, turns, caster) => ({ type: 13, value, turns, caster, item: 97, modifiers: 0 })
const turretAt = (cell, effects = [], life = 1000) => Object.assign(new globalThis.Turret(), { id: 6, name: "turret", life, maxLife: 1000, cell,
	tp: 12, maxTP: 12, mp: 0, maxMP: 0, strength: 0, agility: 0, wisdom: 0, science: 0, magic: 0, resistance: 0, absoluteShield: 0, relativeShield: 0,
	effects, launchedEffects: [], weapons: [], chips: [] })

test("base defense: the enemy whose poison weighs most on our turret is the aggressor, before the nearest enemy", () => {
	const cell = (x) => ({ id: x, x, y: 0 })
	const near = { id: 3, name: "near", life: 500, cell: cell(8) }
	const venom = { id: 4, name: "venom", life: 300, cell: cell(25) }
	const other = { id: 5, name: "other", life: 300, cell: cell(20) }
	const turret = turretAt(cell(0), [poison(178, 3, 4), poison(92, 2, other)])
	assert.equal(poisonLossOf(turret), 178 * 3 + 92 * 2)
	assert.equal(poisonerOf(turret, [near, venom, other]).id, 4)
	// Sans poison : la règle du 13 décembre (le plus proche, à 10 cases au plus).
	assert.equal(poisonerOf(turretAt(cell(0)), [near, venom]), null)
	assert.equal(aggressorOf(turretAt(cell(0)), [near, venom], false).id, 3)
	// Empoisonneur mort : son poison est tombé avec lui, le suivant.
	assert.equal(poisonerOf(turret, [near, { ...venom, life: 0 }, other]).id, 5)
	const fight = globalThis.Fight
	try {
		resetBaseDefense()
		const me = { id: 7, name: "Kassbi", life: 900, cell: cell(12) }
		globalThis.Fight = { me, turn: 4, getAllies: () => [me, turret], getAliveEnemies: () => [near, venom, other], getEnemies: () => [near, venom, other] }
		assert.equal(baseAggressor().id, 4, "the leader names the poisoner at 25 cells, not the enemy at 8")
	} finally { globalThis.Fight = fight; resetBaseDefense() }
})

/**
 * Grille ouverte 25 x 11. Moi (#9, 1 000 PV, 10 PT, 3 PM, Antidote seul) en (6,5), notre tourelle (#6) en (6,8) à 3 cases, un ennemi (#2) en
 * (20,5), hors de portée de tout. `effects` : effets de la tourelle ; `allyHeal` : poids de mon profil ; `ally` : l'allié à la place de la tourelle.
 */
function turn({ effects = [], allyHeal = 0, ally = null, life = 1000 } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const place = (entity, key) => { entity.cell = cells.get(key); entity.cell.entity = entity; return entity }
	const friend = place(ally ?? turretAt(null, effects, life), "6,8")
	const me = place({ id: 9, name: "GrosPoivreau", life: 1000, maxLife: 1000, tp: 10, maxTP: 10, mp: 3, maxMP: 3, strength: 300, agility: 0, wisdom: 0,
		science: 0, magic: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, weapon: null, weapons: [], chips: [antidote()], effects: [],
		launchedEffects: [] }, "6,5")
	const enemy = place({ id: 2, name: "enemy", life: 1000, maxLife: 1000, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [] }, "20,5")
	globalThis.Fight = { turn: 3, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me, friend] }
	const reachable = computeReachableCells(me, me.mp, 3)
	const threat = new ThreatMap(me.id, 3, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: 0, breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 },
	undefined, undefined, () => () => null)
	const profile = new LeekProfile({ attack: 1.3, kill: 1, defense: 1, shield: 0, selfHeal: 0.5, allyHeal, allyBoost: 0, progress: 2, survival: 1 })
	return planBeam(me, { reachable, threat }, profile, { depth: 2, deepen: true, allies: [friend], mover: stayStill }).result
}

const cleanse = (step) => step.allyAid?.kind === "heal" && step.allyAid.chip.name === "antidote" && step.allyAid.cleanses === true ? step.allyAid.ally.entity.id : null

test("antidote: a leek that never heals its allies (allyHeal 0) casts it on our poisoned turret, even at full life", () => {
	const result = turn({ effects: [poison(178, 3, 2)] })
	const [now] = result.best.steps
	assert.equal(cleanse(now), 6, `antidote on the turret (${now.key})`)
	// Crédit : le poison épargné (534 PV), au poids plancher 1 puisque allyHeal vaut 0.
	assert.equal(now.outcome.allyHeal, 534)
	assert.equal(now.outcome.allyGuard, 534)
})

test("antidote: nothing on a healthy turret, nor on a poisoned ally leek when my profile gives no weight to ally heals", () => {
	assert.equal(cleanse(turn().best.steps[0]), null)
	const leek = (effects) => ({ id: 6, name: "ally", life: 500, maxLife: 800, tp: 10, maxTP: 10, mp: 3, maxMP: 3, strength: 0, agility: 0, wisdom: 0, science: 0,
		magic: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, effects, launchedEffects: [], weapons: [], chips: [] })
	assert.equal(cleanse(turn({ ally: leek([poison(100, 2, 2)]) }).best.steps[0]), null)
	// Mon profil soigne ses alliés : l'antidote va sur le poireau allié empoisonné, au poids de mon profil, sans plancher.
	const step = turn({ ally: leek([poison(100, 2, 2)]), allyHeal: 1 }).best.steps[0]
	assert.equal(cleanse(step), 6)
	assert.equal(step.outcome.allyGuard ?? 0, 0)
})
