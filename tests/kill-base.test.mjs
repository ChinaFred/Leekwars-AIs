import assert from "node:assert/strict"
import test from "node:test"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")
const { stayStill } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { expandTurn } = await import("../dist/Classes/Plannification/BeamExpand.js")
const { LEEK_KILL_BASE, LEEK_KILL_SHARE, killBaseOf } = await import("../dist/Classes/Plannification/BeamKill.js")
const { resetBookCache, catalogFor } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { BookBudget } = await import("../dist/Classes/Plannification/BookBudget.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

// Fiche 193 (décision de l'éleveur du 8 décembre, variante c). La prime de mise à mort d'un poireau ennemi qui n'est pas le dernier prend la base
// mesurée par les fiches 191 et 192 : ce que sa mort épargne à mon équipe au-delà des 3 tours simulés, 434 + 0,19 × sa part du danger de nos cases
// au tour réel. Une invocation, un bulbe de soutien et le dernier ennemi (sa mort gagne le combat) gardent la base de la version 40 : les PV que le
// tour leur retire. Avant la fiche, toute cible tuée valait ses PV retirés.
const feature = (type, min, max) => ({ type, minValue: min, maxValue: max, turns: 0, targets: 31, modifiers: 0 })
const chip = (id, name, cost, features) =>
	({ id, name, cost, cooldown: 0, currentCooldown: 0, minRange: 0, maxRange: 8, needsLos: false, launchType: 7, maxUses: -1, area: 1, features })

/**
 * Grille ouverte 25 x 11, moi en (6,5) avec la fléchette (20 à 40 dégâts : tue à coup sûr la cible A de 15 PV) ; ennemis `foes` ([x, y, PV, invocation]) ;
 * `teamParts` : part de chaque ennemi du danger de nos cases au tour réel (`BeamEnv.teamPartOf`), lue par la base.
 */
function world(foeList, teamParts) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = { id: 1, name: "stick", cost: 6, minRange: 1, maxRange: 1, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 1, 1)] }
	const chips = [chip(21, "dart", 3, [feature(1, 20, 40)])]
	const me = { id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp: 0, tp: 3, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects: [], launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = foeList.map(([x, y, hp, summoned], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: hp, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [], summoned,
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me] }
	const catalog = catalogFor(me)
	const budget = new BookBudget()
	budget.link(catalog.book)
	const toZone = (list) => ({ cells: list, byKey: new Map(list.map((entry, i) => [entry.cell.x * 4096 + entry.cell.y, i])) })
	const env = {
		me, catalog, objective: objectiveOf(new LeekProfile().weights), budget, rootMpGain: 0, mover: stayStill, allowRetreat: false, summon: null, duel: null,
		meter: { candidates: 0, retreat: 0, support: 0, summon: 0, lineOfSight: 0 },
		zone: (state, k, mp) => toZone([...computeReachableCells({ id: me.id, cell: state.cell }, mp, 1 + k).entries()]),
		dangerAt: () => 0, partAt: () => 0, lineOfSight: () => true, aim: () => 0, supportAllowed: () => ({ heal: false, shield: false }),
		...(teamParts === undefined ? {} : { teamPartOf: (id) => teamParts.get(id) ?? 0 })
	}
	const state = {
		cell: me.cell, life: 300, tp: 3, mp: 0, cooldowns: catalog.chips.map(() => 0), buffs: [], shields: [], bulbs: [],
		enemies: foes.map((enemy) => ({ enemy, cell: enemy.cell, life: enemy.life })), held: catalog.book.items.findIndex((item) => item.ref === weapon)
	}
	return { env, state }
}

/** Issue de l'étape du tour joué qui lance la fléchette seule sur l'ennemi 2 depuis ma case. */
function dartOnTwo(env, state) {
	const sink = []
	expandTurn(env, state, 0, sink)
	const names = (step) => step.combo.items.map((i) => env.catalog.book.items[i].ref.name).join("+")
	const step = sink.find((candidate) => candidate.target?.enemy.id === 2 && names(candidate) === "dart" && candidate.plan.follow === undefined)
	assert.ok(step !== undefined, `dart on #2: ${sink.map(names).join(" ")}`)
	assert.ok(step.outcome.kills && step.win === undefined, "the dart kills #2 for sure (lowest roll 20 >= 15 HP)")
	return step.outcome
}

test("a sure kill of an enemy leek that is not the last one: prime base 434 + 0.19 x its share of the danger on our cells", () => {
	const { env, state } = world([[10, 5, 15, false], [12, 5, 1000, false]], new Map([[2, 300], [3, 900]]))
	const outcome = dartOnTwo(env, state)
	assert.equal(LEEK_KILL_BASE, 434)
	assert.equal(LEEK_KILL_SHARE, 0.19)
	assert.ok(Math.abs(outcome.killed - (434 + 0.19 * 300)) < 1e-9, `base ${outcome.killed}`)
	assert.equal(outcome.damage, 15, "the attack term still counts the HP removed")
})

test("an enemy leek without a share on our cells: the constant alone", () => {
	const { env, state } = world([[10, 5, 15, false], [12, 5, 1000, false]])
	assert.ok(Math.abs(dartOnTwo(env, state).killed - 434) < 1e-9)
})

test("an enemy summon and the last enemy keep the version 40 base: the HP the turn removes", () => {
	const summon = world([[10, 5, 15, true], [12, 5, 1000, false]], new Map([[2, 300], [3, 900]]))
	assert.equal(dartOnTwo(summon.env, summon.state).killed ?? 15, 15, "summon")
	const last = world([[10, 5, 15, false]], new Map([[2, 300]]))
	const outcome = dartOnTwo(last.env, last.state)
	assert.ok(outcome.won, "killing the last enemy wins the fight")
	assert.equal(outcome.killed ?? outcome.damage, 15, "last enemy")
})

test("killBaseOf: the target killed second keeps the current base when both deaths win the fight, the first one does not", () => {
	const leek = (id) => ({ enemy: { id, summoned: false }, life: 100 })
	const a = leek(2), b = leek(3), c = leek(4)
	const parts = new Map([[2, 100], [3, 200]])
	const env = { teamPartOf: (id) => parts.get(id) ?? 0 }
	const two = { summons: new Map(), alive: 2 }
	assert.ok(Math.abs(killBaseOf(env, two, a, 100) - (434 + 19)) < 1e-9, "A is not the last enemy")
	assert.equal(killBaseOf(env, two, b, 100, a), 100, "B dies after A: the fight is won")
	const three = { summons: new Map(), alive: 3 }
	assert.ok(Math.abs(killBaseOf(env, three, b, 100, a) - (434 + 38)) < 1e-9, "a third enemy remains")
	assert.equal(killBaseOf(env, three, { ...c, support: true }, 0), 0, "a support bulb: no prime")
	assert.equal(killBaseOf(env, three, { enemy: { id: 5, summoned: true }, life: 50 }, 50), 50, "an enemy summon")
})
