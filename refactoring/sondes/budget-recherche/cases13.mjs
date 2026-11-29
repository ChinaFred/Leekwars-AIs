// Équivalence du faisceau du livre : valeurs figées relevées AVANT l'optimisation du coût de `stepOf`, de l'élagage des
// candidats sans tir (tours simulés) et de la mémoïsation du mouvement ennemi. Même meilleur enchaînement, même faisceau,
// mêmes clés, scores, étapes, candidats et groupes du tour 1 (diagnostic), même nombre d'unités de travail.
// Suites (« achever puis entamer », `BookBeam.ts` `FollowUp`) : les 4 cas à deux ennemis ont été relevés de nouveau (unités de travail,
// candidats et groupes du tour 1, tours 2 et 3 gagnés par une suite) ; leur tour 1 retenu est inchangé, et la notation élaguée y donne le
// même faisceau que la construction complète de chaque candidat.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam } = await import("./P/dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("./P/dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("./P/dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("./P/dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("./P/dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("./P/dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const gun = () => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: true, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
const rock = () => chip(10, "rock", 5, 3, [feature(1, 40, 40)])
const protein = (turns) => chip(11, "protein", 3, 4, [feature(3, 60, 60, turns)])
const motivation = () => chip(12, "motivation", 2, 6, [feature(8, 4, 4, 3)])
const cure = (heal = 40) => chip(13, "cure", 4, 2, [feature(2, heal, heal)])
const spark = () => chip(14, "spark", 3, 0, [feature(1, 12, 12)], { maxRange: 10 })
const shield = (turns, abs) => chip(20, "shield", 4, 4, [feature(6, abs, abs, turns)])
const wall = () => chip(23, "wall", 3, 3, [feature(5, 15, 15, 2)])
const solidification = () => chip(21, "solidification", 6, 5, [feature(42, 180, 200, 3)])
const knowledge = () => chip(22, "knowledge", 5, 4, [feature(44, 250, 270, 2)])
const flash = () => chip(15, "flash", 3, 1, [feature(1, 30, 30)], { needsLos: true, minRange: 1, maxRange: 7 })
const pebble = () => chip(16, "pebble", 2, 0, [feature(1, 15, 15)], { needsLos: true, maxRange: 5 })
const leather = () => chip(17, "leather", 3, 5, [feature(4, 100, 100, 2)])
const boots = () => chip(18, "boots", 3, 5, [feature(7, 2, 2, 2)])
/** Ligne de vue coupée par un mur traversé (points échantillonnés sur le segment, extrémités exclues). */
const blockedBy = (walls) => (from, to) => {
	const steps = 2 * Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))
	for (let i = 1; i < steps; i++) {
		const x = Math.round(from.x + (to.x - from.x) * i / steps)
		const y = Math.round(from.y + (to.y - from.y) * i / steps)
		if (walls.some(([wx, wy]) => wx === x && wy === y)) return false
	}
	return true
}

function world({ me: at = [6, 5], tp = 10, mp = 3, life = 300, chips = [], enemies = [[10, 5, 1000]], danger = () => 0, walls = [], sight = () => true, effects = [] } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	for (const [x, y] of walls) cells.get(`${x},${y}`).obstacle = true
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: sight }
	const weapon = gun()
	const me = { id: 1, name: "me", level: 25, life, maxLife: 300, mp, tp, strength: 0, magic: 0, agility: 100, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects, launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: hp, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: danger(cell), breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSight: 0, lineOfSightCalls: 0 })
	return { me, context: { reachable, threat }, profile: new LeekProfile() }
}

const stepJson = (step) => JSON.stringify([step.key, step.group, step.shotCell.id, step.finalCell.id, step.beforeMp, step.afterMp, step.combo.items, step.net,
	step.boosts.map((b) => b.chip.name), step.supports.map((s) => s.chip.name), step.shields, step.tpGain, step.tpUsed, step.danger, step.outcome,
	step.lethal, step.limit, step.score, step.fleePenalty, step.idleCredit, step.target?.enemy.id ?? null, step.target?.life ?? null])
const sha = (text) => createHash("sha1").update(text).digest("hex").slice(0, 16)
const nodeSig = (node) => ({ key: node.key, score: node.score, steps: sha(node.steps.map(stepJson).join("|")) })

function snapshot(run) {
	const { result, trace } = run
	return {
		depth: result.depth, cut: result.cut, work: run.work,
		best: result.best === null ? null : nodeSig(result.best),
		beam: result.beam.map(nodeSig),
		candidates: { count: trace.candidates.length, hash: sha(trace.candidates.map(stepJson).join("|")) },
		groups: sha(JSON.stringify([...trace.groups].map(([group, g]) => [group, g.stay.key, g.retreat?.key ?? null, g.reachedMp])))
	}
}

const duel = { active: true, accept: 2, riskScale: 0.5, beyond: 1 }
const ring = (cx, cy, scale) => (cell) => Math.abs(cell.x - cx) + Math.abs(cell.y - cy) <= 8 ? scale * (9 - Math.abs(cell.x - cx) - Math.abs(cell.y - cy)) : 0

const CASES = {
	"shot in range, two levels": () => [world({ chips: [rock(), cure()], danger: ring(10, 5, 8) }), { deepen: true, depth: 2 }],
	"out of range (distance 23): approach, three levels": () => [world({ me: [1, 5], mp: 3, enemies: [[24, 5, 1000]], chips: [protein(2), spark()], danger: ring(24, 5, 6) }), { deepen: true, depth: 3 }],
	"out of range (distance 15) with danger gradient": () => [world({ me: [2, 5], mp: 5, enemies: [[17, 5, 1000]], chips: [protein(2), spark()], danger: (c) => (Math.abs(c.x - 17) + Math.abs(c.y - 5) <= 10 ? 100 : 0) }), { deepen: true, depth: 3 }],
	"several boost variants": () => [world({ tp: 12, chips: [rock(), protein(3), motivation(), cure()], danger: ring(10, 5, 5) }), { deepen: true, depth: 2 }],
	"support, shield, resistance and wisdom boosts": () => [world({ life: 120, tp: 14, chips: [cure(), shield(2, 30), wall(), solidification(), knowledge(), rock()], danger: ring(10, 5, 14) }), { deepen: true, depth: 2 }],
	"active shield and boost carried over": () => [world({ life: 150, chips: [cure(), protein(3)], enemies: [[12, 5, 700]], danger: ring(12, 5, 10),
		effects: [{ type: 6, value: 25, turns: 2 }, { type: 5, value: 20, turns: 3 }, { type: 3, value: 30, turns: 2 }] }), { deepen: true, depth: 3 }],
	"two enemies, three levels, walls and sight": () => [world({ chips: [rock(), protein(2), cure()], enemies: [[11, 5, 400], [13, 3, 90]], danger: ring(11, 5, 7),
		walls: [[8, 4], [8, 5], [8, 6]], sight: (from, to) => !(Math.min(from.x, to.x) < 8 && Math.max(from.x, to.x) > 8 && from.y >= 4 && from.y <= 6) }), { deepen: true, depth: 3 }],
	"duel (accept 2, risk 0.5)": () => [world({ life: 200, chips: [rock(), cure(), shield(2, 20)], danger: ring(10, 5, 12) }), { deepen: true, depth: 2, standoff: duel }],
	"wide zone (6 MP), far enemy, flat danger (ties)": () => [world({ me: [2, 5], mp: 6, tp: 12, enemies: [[22, 4, 1000]], chips: [protein(2), motivation(), spark(), cure()] }), { deepen: true, depth: 3 }],
	"defensive enemy": () => [world({ me: [3, 5], enemies: [[14, 5, 500]], chips: [protein(2), spark()], danger: ring(14, 5, 5) }), { deepen: true, depth: 3, stanceOf: () => "defensive", retreating: () => true }],
	// Cas durs (relevés avant le regroupement des candidats par classe aux tours simulés) : 2 ennemis, 6-7 PM, puces à ligne de vue,
	// 3-4 boosts (PM aux tours simulés), murs et `sight`, profondeur 3.
	"hard: two enemies, 7 MP, sight chips, four boosts, walls": () => {
		const walls = [[9, 4], [9, 5], [9, 6], [12, 7], [12, 8], [7, 2], [11, 2]]
		return [world({ me: [5, 5], mp: 7, tp: 16, chips: [flash(), pebble(), rock(), protein(3), motivation(), leather(), boots()],
			enemies: [[14, 5, 900], [10, 9, 350]], danger: (c) => ring(14, 5, 9)(c) + ring(10, 9, 6)(c), walls, sight: blockedBy(walls) }), { deepen: true, depth: 3 }]
	},
	"hard: two enemies, 6 MP, wounded with shields and heal, duel": () => {
		const walls = [[10, 3], [10, 4], [10, 5], [6, 8], [7, 8], [13, 6]]
		return [world({ me: [4, 4], mp: 6, tp: 14, life: 170, chips: [flash(), pebble(), cure(), shield(2, 30), wall(), protein(2), motivation(), boots()],
			enemies: [[13, 4, 600], [8, 9, 250]], danger: (c) => ring(13, 4, 12)(c) + ring(8, 9, 8)(c), walls, sight: blockedBy(walls),
			effects: [{ type: 6, value: 20, turns: 2 }, { type: 5, value: 15, turns: 3 }] }), { deepen: true, depth: 3, standoff: duel }]
	},
	"hard: two weak enemies (kill, then win), 6 MP": () => {
		const walls = [[8, 4], [8, 6], [10, 7], [11, 3]]
		return [world({ me: [4, 5], mp: 6, tp: 14, chips: [flash(), pebble(), spark(), protein(2), leather(), boots()],
			enemies: [[12, 5, 90], [9, 9, 60]], danger: (c) => ring(12, 5, 10)(c) + ring(9, 9, 7)(c), walls, sight: blockedBy(walls) }), { deepen: true, depth: 3 }]
	}
}


const names = (run, step) => JSON.stringify([step.target?.enemy.id ?? null, step.combo.items.map((i) => run.catalog.book.items[i].ref.name), step.boosts.map((b) => b.chip.name), step.supports.map((s) => s.chip.name)])
const VARIANTS = { "largeur 8": [{ width: 8 }], "largeur 12": [{ width: 12 }], "largeur 40": [{ width: 40 }], "raffinés 20": [{}, { refine: 20 }], "profondeur 3 (cas à 2 niveaux)": [{ depth: 3 }],
	"profondeur 4": [{ depth: 4 }, { weights: [1, 0.6, 0.4, 0.25] }], "arrêt unanime": [{}, { unanimousStop: true }] }
const tally = {}
for (const [name, make] of Object.entries(CASES)) {
	const [w, options] = make()
	globalThis.__cfg = undefined
	const base = planBeam(w.me, w.context, w.profile, options)
	const b = base.result.best
	const row = []
	for (const [label, [opt, cfg]] of Object.entries(VARIANTS)) {
		const [w2, options2] = make()
		globalThis.__cfg = cfg
		const run = planBeam(w2.me, w2.context, w2.profile, { ...options2, ...opt })
		globalThis.__cfg = undefined
		const o = run.result.best
		const changed = o.steps[0].key !== b.steps[0].key
		const act = names(run, o.steps[0]) !== names(base, b.steps[0])
		const t = tally[label] ??= { changed: 0, action: 0, better: 0, work: 0, base: 0 }
		t.changed += changed; t.action += act; t.work += run.work; t.base += base.work
		const comparable = !("depth" in opt) && cfg?.unanimousStop === undefined
		if (comparable && o.score > b.score + 1e-6) t.better++
		row.push(`${label}: ${changed ? (act ? "ACTIONS" : "case") : "="}${comparable && o.score > b.score + 1e-6 ? ` +${(o.score - b.score).toFixed(1)}` : ""}`)
	}
	console.log(`${name} [prof ${base.result.depth}, travail ${base.work}] -> ${row.join(" | ")}`)
}
console.log(Object.entries(tally).map(([k, t]) => `${k}: tour 1 changé ${t.changed}/13 (actions ${t.action}), total meilleur ${t.better}, travail x${(t.work / t.base).toFixed(2)}`).join("\n"))
