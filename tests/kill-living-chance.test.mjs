import assert from "node:assert/strict"
import test from "node:test"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")
const { stayStill } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { expandTurn } = await import("../dist/Classes/Plannification/BeamExpand.js")
const { nextState } = await import("../dist/Classes/Plannification/BeamNext.js")
const { KILL_CERTAINTY } = await import("../dist/Classes/Plannification/BeamKill.js")
const { resetBookCache, catalogFor } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { BookBudget } = await import("../dist/Classes/Plannification/BookBudget.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

// Fiche 190. Une étape qui tue au jet incertain (chance P) laisse l'enchaînement continuer dans le monde raté, où sa cible ne vit plus qu'à
// 1 − P. Deux tentatives successives sur la même cible : au tour joué la lance (40 à 110 sur 100 PV : P1 = 0,15), au tour simulé 2 la
// fléchette (20 à 40 sur les 30,25 PV du monde raté : P2 = 0,5125, × c_1 = 0,79). La chance de vie portée par l'état vaut 1 − P1 après la
// première, (1 − P1) × (1 − c_1 × P2) après la seconde ; la seconde ne tue que si la cible vit encore (c_1 × (1 − P1) × P2) et ses dégâts
// du monde raté comptent à sa chance d'y vivre. Avant la fiche, la cible du monde raté vivait à coup sûr.
const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const chip = (id, name, cost, cooldown, features) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 8, needsLos: false, launchType: 7, maxUses: -1, area: 1, features })

/** Grille ouverte 25 x 11, moi en (6,5), 6 PT, sans arme utile ; la cible A (100 PV) et un second ennemi B (1 000 PV), pour que A ne soit pas le dernier. */
function world() {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = { id: 1, name: "stick", cost: 6, minRange: 1, maxRange: 1, needsLos: false, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 1, 1)] }
	const chips = [chip(20, "lance", 6, 2, [feature(1, 40, 110)]), chip(21, "dart", 6, 0, [feature(1, 20, 40)])]
	const me = { id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp: 3, tp: 6, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects: [], launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = [[10, 5, 100], [12, 5, 1000]].map(([x, y, hp], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: hp, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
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
		dangerAt: () => 0, partAt: () => 0, lineOfSight: () => true, aim: () => 0, supportAllowed: () => ({ heal: true, shield: true })
	}
	const state = {
		cell: me.cell, life: 300, tp: 6, mp: 3, cooldowns: catalog.chips.map(() => 0), buffs: [], shields: [], bulbs: [],
		enemies: foes.map((enemy) => ({ enemy, cell: enemy.cell, life: enemy.life })), held: catalog.book.items.findIndex((item) => item.ref === weapon)
	}
	return { env, state, catalog }
}

/** Étape du puits de `k` qui lance `name` seul sur l'ennemi `id` depuis ma case, sans bouger. */
function castOn(env, state, k, name, id) {
	const sink = []
	expandTurn(env, state, k, sink)
	const names = (step) => step.combo.items.map((i) => env.catalog.book.items[i].ref.name).join("+")
	const step = sink.find((candidate) => candidate.target?.enemy.id === id && names(candidate) === name && candidate.finalCell === state.cell &&
		candidate.plan.follow === undefined && candidate.supports.length === 0)
	assert.ok(step !== undefined, `${name} on #${id} at turn ${k + 1}: ${sink.map(names).join(" ")}`)
	return step
}

test("two uncertain kill attempts on the same enemy: the missed world carries its chance of life, the second attempt and its gains weigh it", () => {
	const { env, state } = world()
	const first = castOn(env, state, 0, "lance", 2)
	assert.ok(first.win !== undefined && !first.win.last && Math.abs(first.win.chance - 0.15) < 1e-9, `P1 = 0,15 : ${first.win?.chance}`)
	assert.ok(Math.abs(first.win.missed - 69.75) < 1e-9, `monde raté : ${first.win.missed}`)
	const after = nextState(env, state, first).state
	const target = after.enemies.find((enemy) => enemy.enemy.id === 2)
	assert.ok(Math.abs(target.life - 30.25) < 1e-9, `PV du monde raté : ${target.life}`)
	assert.ok(Math.abs(target.alive - 0.85) < 1e-9, `chance de vie après la 1re tentative : ${target.alive}`)
	assert.equal(after.enemies.find((enemy) => enemy.enemy.id === 3).alive, undefined, "l'autre ennemi vit à coup sûr")
	assert.equal(after.alive, undefined, "A n'est pas le dernier ennemi : l'état suivant n'est pas pesé")

	const second = castOn(env, after, 1, "dart", 2)
	const p2 = (40 - 29.75) / 20
	const q2 = KILL_CERTAINTY[1] * 0.85 * p2
	assert.ok(second.win !== undefined && Math.abs(second.win.chance - q2) < 1e-9, `c_1 × (1 − P1) × P2 = ${q2} : ${second.win?.chance}`)
	// Monde raté de la 2e tentative : la cible y perd 24,875 PV ; elle y vit à (0,85 − q2) / (1 − q2), ses dégâts comptent à ce poids.
	assert.ok(Math.abs(second.win.missed - 24.875) < 1e-9, `monde raté : ${second.win.missed}`)
	assert.ok(Math.abs(second.outcome.damage - 24.875 * (0.85 - q2) / (1 - q2)) < 1e-9, `dégâts crédités : ${second.outcome.damage}`)
	const last = nextState(env, after, second).state.enemies.find((enemy) => enemy.enemy.id === 2)
	assert.ok(Math.abs(last.life - 5.375) < 1e-9, `PV après deux mondes ratés : ${last.life}`)
	assert.ok(Math.abs(last.alive - 0.85 * (1 - KILL_CERTAINTY[1] * p2)) < 1e-9, `(1 − P1) × (1 − c_1 × P2) : ${last.alive}`)
})
