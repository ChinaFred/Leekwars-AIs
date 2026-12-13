import assert from "node:assert/strict"
import test from "node:test"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam, planWithBook } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache, catalogFor } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { careAt } = await import("../dist/Classes/Context/ItemCare.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

// Renvoi de dégâts (EFFECT_DAMAGE_RETURN = 20). Épine (puce 100, catalogue figé `scripts/compat/catalogue-du-jeu.json`) : 4 PT, portée 0 à 3,
// vue, zone cercle 1 (area 3), recharge 3, effet 20 de 3 à 4 % sur 2 tours, cibles 30 (alliés et lanceur). Moteur : `EffectDamageReturn`,
// valeur = (v1 + jet × v2) × (1 + agilité du lanceur / 100) × zone × critique ; `EffectDamage` renvoie à l'auteur de chaque coup direct
// round(dégâts AVANT boucliers × renvoi / 100). Le livre la lance sur ma case comme un soutien et crédite, au poids de l'attaque, renvoi ×
// perte attendue de ma case (danger × fraction, sans mes boucliers) à chaque phase adverse qu'elle couvre.

const feature = (type, min, max, turns = 0, targets = 31) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers: 0 })
const gun = () => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
const thorn = () => ({
	id: 100, name: "thorn", cost: 4, cooldown: 3, currentCooldown: 0, minRange: 0, maxRange: 3, needsLos: true, launchType: 7, maxUses: -1, area: 3,
	features: [feature(20, 3, 4, 2, 30)]
})

/** Grille ouverte 25 x 11, moi en (6, 5) à 1 000 PV, un ennemi de 5 000 PV en (10, 5) ; danger `danger` partout. */
function world({ agility = 0, danger = 400, chips = [thorn()], effects = [] } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = gun()
	const me = { id: 1, name: "me", level: 150, life: 1000, maxLife: 1000, mp: 3, tp: 10, strength: 0, magic: 0, agility, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects, launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foe = { id: 2, name: "enemy", life: 5000, maxLife: 5000, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get("10,5") }
	foe.cell.entity = foe
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [foe], getNearestEnemy: () => foe, getEnemies: () => [foe], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger, breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, context: { reachable, threat }, profile: new LeekProfile() }
}
const best = (w) => planBeam(w.me, w.context, w.profile, { deepen: true, depth: 2 }).result.best
const supportsOf = (step) => step.supports.map((support) => support.chip.name)

test("thorn is read as a support cast on me: 3.5 % on 2 turns, x (1 + agility / 100) x expected critical", () => {
	const w = world({ agility: 100 })
	const catalog = catalogFor(w.me)
	assert.equal(catalog.supports.length, 1)
	const support = catalog.supports[0]
	assert.equal(support.chip.name, "thorn")
	assert.equal(support.returns, 3.5)
	assert.equal(support.turns, 2)
	assert.equal(support.shields, true)
	assert.equal(catalog.returns, true)
	const care = careAt(support, { wisdom: 0, resistance: 0, science: 0, agility: 100 })
	assert.ok(Math.abs(care.returns - 3.5 * 2 * 1.03) < 1e-9, `renvoi ${care.returns}`)
	assert.equal(care.absolute, 0)
	assert.equal(catalogFor(world({ chips: [] }).me).returns, undefined, "sans puce de renvoi : rien n'est lu")
})

test("high agility, heavy expected damage: thorn is cast before one shot, credited on both enemy phases it covers", () => {
	// Agilité 400 : 3,5 × 5 × 1,12 = 19,6 % ; perte attendue 0,5 × 400 = 200 par phase : 39,2 renvoyés par phase, plus que le tir de 20 qu'elle
	// coûte (10 PT : deux tirs sans elle, un avec).
	const w = world({ agility: 400 })
	const node = best(w)
	const first = node.steps[0]
	assert.deepEqual(supportsOf(first), ["thorn"])
	assert.equal(first.combo.tp, 4, "un seul tir après l'Épine")
	assert.ok(Math.abs(first.returned - 0.196 * 200) < 1e-6, `renvoi crédité ${first.returned}`)
	assert.deepEqual(first.shields.map((shield) => [Math.round(shield.returned * 10) / 10, shield.turns]), [[19.6, 2]])
	const second = node.steps[1]
	assert.deepEqual(supportsOf(second), [], "recharge 3 : pas relancée")
	assert.ok(Math.abs(second.returned - 0.196 * 200) < 1e-6, "l'Épine lancée couvre aussi la phase adverse suivante")
	const plan = planWithBook(w.me, w.context, w.profile, {})
	assert.deepEqual(plan.protection.map((chip) => chip.name), ["thorn"], "exécutée en protection, avant les tirs")
})

test("agility 0: the 3.5 % return is worth less than the shot it costs, thorn is not cast", () => {
	// 3,5 % × 200 = 7 par phase, moins que les 20 du second tir.
	const node = best(world({ agility: 0 }))
	assert.deepEqual(supportsOf(node.steps[0]), [])
	assert.equal(node.steps[0].combo.tp, 8, "deux tirs")
})

test("a return already on me is credited at the enemy phase it covers, and no more after it expires", () => {
	// Effet 20 actif (posé par moi, 20 %, encore 1 tour) : la phase qui suit ce tour en renvoie 20 % × 200 ; pas la suivante.
	const node = best(world({ chips: [], effects: [{ type: 20, value: 20, turns: 1, caster: 1, item: 100 }] }))
	assert.ok(Math.abs(node.steps[0].returned - 40) < 1e-9, `renvoi ${node.steps[0].returned}`)
	assert.equal(node.steps[1].returned, undefined)
})
