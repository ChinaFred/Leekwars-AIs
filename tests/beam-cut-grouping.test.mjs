import assert from "node:assert/strict"
import test from "node:test"

// Fiche 158 : une coupure au comptage des candidats (`budget.tick(candidates)` d'`expandTurn`, regroupement et tri) tombait hors du `try` qui
// construit et verse au puits les candidats retenus du tour joué : le tour 1 coupé à cet endroit n'avait aucune étape, la recherche ne rendait
// aucun plan. Monde : grille ouverte, un ennemi, pistolet, puce de dégâts et soin ; danger 60 à 4 cases de l'ennemi.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
globalThis.Chest ??= class Chest {}
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { BookBudget } = await import("../dist/Classes/Plannification/BookBudget.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const quiet = new LogConfig(); quiet.setAll(false); initLeekLogging(quiet)

const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const chip = (id, name, cost, cooldown, features) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7, maxUses: -1, area: 1, features })

function world() {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = { id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] }
	const chips = [chip(10, "rock", 5, 3, [feature(1, 40, 40)]), chip(13, "cure", 4, 2, [feature(2, 40, 40)])]
	const me = { id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp: 3, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects: [], launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: 1000, maxLife: 1000, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get("10,5") }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const danger = (cell) => (Math.abs(cell.x - 10) + Math.abs(cell.y - 5) <= 4 ? 60 : 0)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: danger(cell), breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, profile: new LeekProfile(), context: { reachable, threat } }
}

test("cut (fiche 158): a cut anywhere in turn 1 after its first plan keeps a plan, the cut at the grouping of the candidates too", () => {
	// Chaque contrôle du budget du tour 1 (unités avant, unités comptées), relevé sur une recherche sans plafond.
	const ticks = []
	const recorder = new class extends BookBudget { tick(count = 1) { ticks.push([this.work, count]); super.tick(count) } }()
	let w = world()
	const full = planBeam(w.me, w.context, w.profile, { depth: 1, budget: recorder })
	assert.ok(full.result.best !== null)
	// Le plus gros compte avant le premier repli : le regroupement des candidats (un par candidat lu, ici plus de 10).
	assert.ok(ticks.some(([, count]) => count > 10), JSON.stringify(ticks))
	// Coupure au dernier contrôle de chaque compte (plafond de travail franchi par ce compte) : dès qu'une coupure rend un plan, les suivantes aussi.
	let planned = false
	const lost = []
	for (const [before, count] of ticks) {
		if (count < 1) continue
		w = world()
		const run = planBeam(w.me, w.context, w.profile, { depth: 1, workLimit: before + count - 1 })
		assert.equal(run.result.cut, "work limit")
		if (run.result.best !== null) planned = true
		else if (planned) lost.push(`${before}+${count}`)
	}
	assert.ok(planned)
	assert.deepEqual(lost, [], "cut points after the first plan that lose every turn-1 step")
})
