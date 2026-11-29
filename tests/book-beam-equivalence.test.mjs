// Équivalence du faisceau du livre : valeurs figées relevées AVANT l'optimisation du coût de `stepOf`, de l'élagage des
// candidats sans tir (tours simulés) et de la mémoïsation du mouvement ennemi. Même meilleur enchaînement, même faisceau,
// mêmes clés, scores, étapes, candidats et groupes du tour 1 (diagnostic), même nombre d'unités de travail.
// Suites (« achever puis entamer », `BookBeam.ts` `FollowUp`) : les 4 cas à deux ennemis ont été relevés de nouveau (unités de travail,
// candidats et groupes du tour 1, tours 2 et 3 gagnés par une suite) ; leur tour 1 retenu est inchangé, et la notation élaguée y donne le
// même faisceau que la construction complète de chaque candidat.
// Boucliers : les 4 cas à boucliers (support, bouclier actif reporté, duel, deux ennemis blessés) ont été relevés de nouveau quand le
// bouclier absolu a cessé d'être consommé par les dégâts (moteur : retrait fixe par coup) ; même meilleur enchaînement dans les 4, seuls
// des scores et des candidats secondaires changent ; les 9 autres cas sont identiques octet pour octet (crédit sans détail par coup
// = ancienne formule).
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import test from "node:test"

globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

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

const EXPECTED = JSON.parse(process.env.DUMP_BOOK_BEAM ? "{}" : String.raw`{
 "shot in range, two levels": {
  "depth": 2,
  "cut": null,
  "work": 1273,
  "best": {
   "key": "/128:129:2:17:0:0/128:128:2:2:0:0",
   "score": 73.72,
   "steps": "019abb941c436b55"
  },
  "beam": [
   {
    "key": "/128:129:2:17:0:0/128:128:2:2:0:0",
    "score": 73.72,
    "steps": "019abb941c436b55"
   },
   {
    "key": "/128:129:2:17:0:0/128:128:2:1:0:2",
    "score": 63.760000000000005,
    "steps": "17a42fd202b20051"
   },
   {
    "key": "/128:129:2:17:0:0/125:125:-:0:0:2",
    "score": 49.150000000000006,
    "steps": "c0a08f47e36b116c"
   },
   {
    "key": "/128:129:2:17:0:0/125:125:-:0:0:0",
    "score": 46.75000000000001,
    "steps": "d1648aa44fb7f14c"
   },
   {
    "key": "/128:128:-:0:0:0/128:128:2:17:0:0",
    "score": -41.27000000000001,
    "steps": "6d7ce6960bbd023c"
   }
  ],
  "candidates": {
   "count": 26,
   "hash": "54e1c68db06ccb4a"
  },
  "groups": "c647f5c1e6f2435b"
 },
 "out of range (distance 23): approach, three levels": {
  "depth": 3,
  "cut": null,
  "work": 1925,
  "best": {
   "key": "/129:129:-:0:0:0/132:132:-:0:1:0/133:133:2:48:0:0",
   "score": 29.7312,
   "steps": "468364f462eeabbc"
  },
  "beam": [
   {
    "key": "/129:129:-:0:0:0/132:132:-:0:1:0/133:133:2:48:0:0",
    "score": 29.7312,
    "steps": "468364f462eeabbc"
   },
   {
    "key": "/129:129:-:0:0:0/132:132:-:0:0:0/133:133:2:32:1:0",
    "score": 21.820800000000006,
    "steps": "a29c3e3aaadbd114"
   },
   {
    "key": "/129:129:-:0:0:0/132:132:-:0:0:0/133:133:2:48:0:0",
    "score": 20.832,
    "steps": "aa8b6bcdbb452f4c"
   },
   {
    "key": "/129:129:-:0:1:0/132:132:-:0:0:0/133:133:2:48:0:0",
    "score": 20.832,
    "steps": "d613ce2e63004885"
   },
   {
    "key": "/129:129:-:0:0:0/132:132:-:0:0:0/132:132:-:0:0:0",
    "score": 6,
    "steps": "1c7df989deab8888"
   }
  ],
  "candidates": {
   "count": 42,
   "hash": "4c88d2ec3a9bd02e"
  },
  "groups": "47c7397e123180f7"
 },
 "out of range (distance 15) with danger gradient": {
  "depth": 3,
  "cut": null,
  "work": 6576,
  "best": {
   "key": "/131:131:-:0:1:0/131:133:2:33:0:0/131:131:2:33:0:0",
   "score": 66.6352,
   "steps": "accd9da8d9299fab"
  },
  "beam": [
   {
    "key": "/131:131:-:0:1:0/131:133:2:33:0:0/131:131:2:33:0:0",
    "score": 66.6352,
    "steps": "accd9da8d9299fab"
   },
   {
    "key": "/131:131:-:0:0:0/131:133:2:17:1:0/131:131:2:33:0:0",
    "score": 65.6464,
    "steps": "672896b4c82d2c12"
   },
   {
    "key": "/131:131:-:0:1:0/131:133:2:33:0:0/129:129:2:48:0:0",
    "score": 63.339200000000005,
    "steps": "592ccf863dce5a4b"
   },
   {
    "key": "/131:131:-:0:0:0/131:133:2:17:1:0/129:129:2:48:0:0",
    "score": 60.3728,
    "steps": "078848e244737622"
   },
   {
    "key": "/131:131:-:0:1:0/131:131:2:48:0:0/131:131:2:33:0:0",
    "score": 58.7248,
    "steps": "6594a004cbcbe125"
   }
  ],
  "candidates": {
   "count": 104,
   "hash": "2897682c17b2eb48"
  },
  "groups": "89cb0ee443aa29b8"
 },
 "several boost variants": {
  "depth": 2,
  "cut": null,
  "work": 2104,
  "best": {
   "key": "/128:129:2:17:3:0/128:128:2:3:0:8",
   "score": 151.708,
   "steps": "c56e069ceb312e1c"
  },
  "beam": [
   {
    "key": "/128:129:2:17:3:0/128:128:2:3:0:8",
    "score": 151.708,
    "steps": "c56e069ceb312e1c"
   },
   {
    "key": "/128:129:2:17:2:0/128:128:2:3:0:0",
    "score": 150.208,
    "steps": "cd177d09db16b0e7"
   },
   {
    "key": "/128:129:2:17:2:0/128:128:2:3:1:0",
    "score": 150.208,
    "steps": "3e3220f1c1401cec"
   },
   {
    "key": "/128:129:2:17:3:0/128:128:2:3:0:0",
    "score": 150.208,
    "steps": "5882426444fa7970"
   },
   {
    "key": "/128:129:2:18:1:0/128:128:2:3:1:0",
    "score": 133.728,
    "steps": "422f1f2d99027f45"
   }
  ],
  "candidates": {
   "count": 104,
   "hash": "6b9596575ad02f3c"
  },
  "groups": "53f60358caf3925c"
 },
 "support, shield, resistance and wisdom boosts": {
  "depth": 2,
  "cut": null,
  "work": 1994,
  "best": {
   "key": "/128:129:2:16:2:1/128:128:2:3:0:0",
   "score": 127.88000000000001,
   "steps": "046bd977cea10257"
  },
  "beam": [
   {
    "key": "/128:129:2:16:2:1/128:128:2:3:0:0",
    "score": 127.88000000000001,
    "steps": "046bd977cea10257"
   },
   {
    "key": "/128:129:2:16:2:1/128:128:2:2:0:2",
    "score": 123.92,
    "steps": "c3d24503263b01c1"
   },
   {
    "key": "/128:128:-:0:2:3/128:128:2:18:0:0",
    "score": 117.69,
    "steps": "7b4720fbbf2c4cfe"
   },
   {
    "key": "/128:129:2:18:0:0/128:128:2:1:2:1",
    "score": 115.56,
    "steps": "c8769cd3a0f11510"
   },
   {
    "key": "/128:129:2:16:2:1/128:128:2:2:1:0",
    "score": 115.52000000000001,
    "steps": "f83ea16ece7125bb"
   }
  ],
  "candidates": {
   "count": 110,
   "hash": "86e7bf09a1b30ffb"
  },
  "groups": "97e3f73e8c702ba6"
 },
 "active shield and boost carried over": {
  "depth": 3,
  "cut": null,
  "work": 2418,
  "best": {
   "key": "/128:131:2:2:0:0/128:128:2:2:0:0/128:128:2:2:0:0",
   "score": 102.176,
   "steps": "d78c5ee3532e0af8"
  },
  "beam": [
   {
    "key": "/128:131:2:2:0:0/128:128:2:2:0:0/128:128:2:2:0:0",
    "score": 102.176,
    "steps": "d78c5ee3532e0af8"
   },
   {
    "key": "/128:131:2:2:0:0/128:128:2:2:0:0/128:128:2:1:0:1",
    "score": 101.936,
    "steps": "0e020da4c4e75542"
   },
   {
    "key": "/128:131:2:2:0:0/128:128:2:2:0:0/128:128:2:1:1:0",
    "score": 98.88,
    "steps": "687e8abb7a2abb98"
   },
   {
    "key": "/128:131:2:2:0:0/128:128:2:1:0:1/128:128:2:2:0:0",
    "score": 98.108,
    "steps": "0016d7ea8d32374e"
   },
   {
    "key": "/128:131:2:1:0:1/128:128:2:2:0:0/128:128:2:2:0:0",
    "score": 95.396,
    "steps": "7eadd69c92dc11d6"
   }
  ],
  "candidates": {
   "count": 28,
   "hash": "882bbbf1e9875661"
  },
  "groups": "85864df0cf9e8287"
 },
 "two enemies, three levels, walls and sight": {
  "depth": 3,
  "cut": null,
  "work": 3417,
  "best": {
   "key": "/128:130:2:16:1:0/79:79:3:2:0:0/79:79:2:2:0:0",
   "score": 114.952,
   "steps": "3a378b1c0d18ce36"
  },
  "beam": [
   {
    "key": "/128:130:2:16:1:0/79:79:3:2:0:0/79:79:2:2:0:0",
    "score": 114.952,
    "steps": "3a378b1c0d18ce36"
   },
   {
    "key": "/128:130:2:16:1:0/79:79:3:2:0:0/79:79:3:2:0:0",
    "score": 112.92,
    "steps": "a5e3fd85e4675b43"
   },
   {
    "key": "/128:130:2:16:1:0/79:79:3:2:0:0/79:79:2:1:0:4",
    "score": 108.112,
    "steps": "f30e5236209db88c"
   },
   {
    "key": "/128:130:2:16:1:0/79:79:3:2:0:0/79:79:3:1:0:4",
    "score": 108.112,
    "steps": "48070916e21f1e9a"
   },
   {
    "key": "/82:82:3:16:1:0/80:80:2:2:0:0/80:80:2:2:0:0",
    "score": 107.952,
    "steps": "93863094daf03d16"
   }
  ],
  "candidates": {
   "count": 46,
   "hash": "00cacba729252846"
  },
  "groups": "e6dd545c431e70e8"
 },
 "duel (accept 2, risk 0.5)": {
  "depth": 2,
  "cut": null,
  "work": 1091,
  "best": {
   "key": "/128:129:2:17:0:0/128:128:2:2:0:0",
   "score": 76.92,
   "steps": "dbb0a7beb1f8e132"
  },
  "beam": [
   {
    "key": "/128:129:2:17:0:0/128:128:2:2:0:0",
    "score": 76.92,
    "steps": "dbb0a7beb1f8e132"
   },
   {
    "key": "/128:129:2:17:0:0/128:128:2:1:0:2",
    "score": 76.56,
    "steps": "26c19f11f87dcfbf"
   },
   {
    "key": "/128:129:2:16:0:2/128:128:2:2:0:0",
    "score": 76.32000000000001,
    "steps": "6715ea3332963d0c"
   },
   {
    "key": "/128:129:2:16:0:2/128:128:2:1:0:4",
    "score": 66.96000000000001,
    "steps": "dba6ac0c32ee4f40"
   },
   {
    "key": "/128:129:2:17:0:0/125:125:-:0:0:6",
    "score": 64.95,
    "steps": "f67ca8758ecb720a"
   }
  ],
  "candidates": {
   "count": 28,
   "hash": "ad8907f920a375d7"
  },
  "groups": "c647f5c1e6f2435b"
 },
 "wide zone (6 MP), far enemy, flat danger (ties)": {
  "depth": 3,
  "cut": null,
  "work": 10676,
  "best": {
   "key": "/133:133:-:0:1:0/139:139:2:3:1:0/139:139:2:19:0:0",
   "score": 114.2904,
   "steps": "176afdf83dfb78db"
  },
  "beam": [
   {
    "key": "/133:133:-:0:1:0/139:139:2:3:1:0/139:139:2:19:0:0",
    "score": 114.2904,
    "steps": "176afdf83dfb78db"
   },
   {
    "key": "/133:133:-:0:3:0/139:139:2:19:0:0/139:139:2:19:0:0",
    "score": 108.3576,
    "steps": "5cac1b4bb29b5ed9"
   },
   {
    "key": "/133:133:-:0:1:0/139:139:2:3:1:0/116:116:2:80:0:0",
    "score": 106.38,
    "steps": "2dd872e306c8e1df"
   },
   {
    "key": "/133:133:-:0:3:0/139:139:2:19:0:0/116:116:2:80:0:0",
    "score": 103.4136,
    "steps": "8e96191d781e7287"
   },
   {
    "key": "/133:133:-:0:2:0/139:139:2:34:1:0/139:139:2:19:0:0",
    "score": 100.4472,
    "steps": "4eb1aa59befa0b29"
   }
  ],
  "candidates": {
   "count": 268,
   "hash": "f3bc0bb5b72437f8"
  },
  "groups": "f9b3ab4858bf505e"
 },
 "defensive enemy": {
  "depth": 3,
  "cut": null,
  "work": 2057,
  "best": {
   "key": "/129:129:2:32:1:0/132:132:2:48:0:0/135:135:2:48:0:0",
   "score": 87.48080000000002,
   "steps": "ab6c128b9c1e3cf6"
  },
  "beam": [
   {
    "key": "/129:129:2:32:1:0/132:132:2:48:0:0/135:135:2:48:0:0",
    "score": 87.48080000000002,
    "steps": "ab6c128b9c1e3cf6"
   },
   {
    "key": "/129:129:2:48:0:0/132:132:2:32:1:0/135:135:2:48:0:0",
    "score": 82.0424,
    "steps": "7714f12cb2c66ebb"
   },
   {
    "key": "/129:129:2:32:1:0/132:132:2:48:0:0/134:134:-:0:0:0",
    "score": 73.64880000000001,
    "steps": "44b9cb4c26a1fed6"
   },
   {
    "key": "/129:129:2:48:0:0/132:132:2:48:0:0/135:135:2:32:1:0",
    "score": 72.6488,
    "steps": "31004301389296b7"
   },
   {
    "key": "/129:129:2:48:0:0/132:132:2:48:0:0/135:135:2:48:0:0",
    "score": 71.66,
    "steps": "0cfa851ad5ff4635"
   }
  ],
  "candidates": {
   "count": 50,
   "hash": "82d84bcdee507e8b"
  },
  "groups": "8c7a5f49606ab598"
 },
 "hard: two enemies, 7 MP, sight chips, four boosts, walls": {
  "depth": 3,
  "cut": null,
  "work": 41030,
  "best": {
   "key": "/155:158:3:1552:3:0/154:156:3:1296:0:0>2:4096/181:183:2:2064:0:0",
   "score": 466.608,
   "steps": "3101191aef213d9b"
  },
  "beam": [
   {
    "key": "/155:158:3:1552:3:0/154:156:3:1296:0:0>2:4096/181:183:2:2064:0:0",
    "score": 466.608,
    "steps": "3101191aef213d9b"
   },
   {
    "key": "/155:158:3:1552:3:0/154:156:3:1296:0:0>2:4096/181:183:2:1808:1:0",
    "score": 459.312,
    "steps": "bead72fd2149f62a"
   },
   {
    "key": "/155:158:3:1552:3:0/154:156:3:1296:0:0>2:4096/155:183:2:1808:2:0",
    "score": 459.12,
    "steps": "adca79f7d8bde2c5"
   },
   {
    "key": "/155:158:3:1552:3:0/182:184:2:5648:0:0/178:207:3:1792:1:0>2:16",
    "score": 457.46400000000006,
    "steps": "c57f7eceb7e5bde0"
   },
   {
    "key": "/155:158:3:1552:3:0/182:184:2:5648:0:0/178:207:3:1792:0:0>2:16",
    "score": 456.88800000000003,
    "steps": "1a04b4bb54aa6dfb"
   }
  ],
  "candidates": {
   "count": 769,
   "hash": "a8a71ad25c1be6b4"
  },
  "groups": "4a958cea2a3e71ba"
 },
 "hard: two enemies, 6 MP, wounded with shields and heal, duel": {
  "depth": 3,
  "cut": null,
  "work": 30537,
  "best": {
   "key": "/130:132:3:1296:3:0/182:183:2:1808:0:0/176:182:3:1536:0:0>2:16",
   "score": 361.944,
   "steps": "411edd3d2999030e"
  },
  "beam": [
   {
    "key": "/130:132:3:1296:3:0/182:183:2:1808:0:0/176:182:3:1536:0:0>2:16",
    "score": 361.944,
    "steps": "411edd3d2999030e"
   },
   {
    "key": "/130:132:3:1296:3:0/182:183:2:1808:0:0/176:182:3:1536:0:16>2:16",
    "score": 361.944,
    "steps": "fa92a0b69783be27"
   },
   {
    "key": "/130:132:3:1296:3:0/182:183:2:1808:0:0/176:182:3:1536:1:0>2:16",
    "score": 361.944,
    "steps": "e235f5efe3dc2e97"
   },
   {
    "key": "/130:132:3:1296:3:0/182:183:2:1808:0:0/176:180:2:1808:0:0",
    "score": 359.028,
    "steps": "17816f74ebd3bbbb"
   },
   {
    "key": "/130:132:3:1296:3:0/182:183:2:1808:0:0/176:179:3:1040:0:0>2:1",
    "score": 357.824,
    "steps": "8c2937905f9e67ac"
   }
  ],
  "candidates": {
   "count": 356,
   "hash": "47bf3e7795207f05"
  },
  "groups": "82bb2e0cd9db9412"
 },
 "hard: two weak enemies (kill, then win), 6 MP": {
  "depth": 3,
  "cut": null,
  "work": 18905,
  "best": {
   "key": "/128:131:2:18:1:0/128:128:3:12304:0:0",
   "score": 189,
   "steps": "576bdba99d2d9718"
  },
  "beam": [
   {
    "key": "/128:131:2:18:1:0/128:128:3:12304:0:0",
    "score": 189,
    "steps": "576bdba99d2d9718"
   },
   {
    "key": "/128:131:2:18:1:0/128:128:3:8208:1:0",
    "score": 189,
    "steps": "e9af20b973ca6148"
   },
   {
    "key": "/128:131:2:18:1:0/128:128:3:8208:2:0",
    "score": 189,
    "steps": "a54234ff934a5323"
   },
   {
    "key": "/128:131:2:18:1:0/128:128:3:4112:3:0",
    "score": 189,
    "steps": "606ef8483f810f2f"
   },
   {
    "key": "/128:131:2:18:1:0/127:127:3:16384:0:0",
    "score": 189,
    "steps": "ab755de04d045317"
   }
  ],
  "candidates": {
   "count": 491,
   "hash": "ce72e33552d60c82"
  },
  "groups": "ccd246627134323c"
 }
}`)

if (process.env.DUMP_BOOK_BEAM) {
	const out = {}
	for (const [name, make] of Object.entries(CASES)) { const [w, options] = make(); out[name] = snapshot(planBeam(w.me, w.context, w.profile, options)) }
	console.log(JSON.stringify(out, null, 1))
} else {
	for (const [name, make] of Object.entries(CASES)) {
		test(`book beam equivalence: ${name}`, () => {
			const [w, options] = make()
			assert.deepEqual(snapshot(planBeam(w.me, w.context, w.profile, options)), EXPECTED[name])
		})
	}
}
