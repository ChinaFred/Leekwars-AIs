// Fiche 200 (hors dépôt) : faisceau d'un petit monde (Convoitise, ennemis FOES) ; node dbg1.mjs <worktree> '[[8,4],[9,5]]' [coût de l'arme] [PT]
import { pathToFileURL } from "node:url"
const W = process.argv[2]
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const imp = (p) => import(pathToFileURL(`${W}/dist/${p}`).href)
const { planBeam } = await imp("Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await imp("Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await imp("Classes/Context/ReachableCells.js")
const { ThreatMap } = await imp("Classes/Context/ThreatMap.js")
const { LeekProfile } = await imp("Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await imp("Toolbox/Logger.js")
const config = new LogConfig(); config.setAll(false); initLeekLogging(config)
const feature = (type, min, max, turns = 0, targets = 31, modifiers = 0) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers })
const gun = (cost) => ({ id: 1, name: "gun", cost, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 20)] })
const cov = { id: 120, name: "covetousness", cost: 2, cooldown: 2, currentCooldown: 0, minRange: 0, maxRange: 8, needsLos: true, launchType: 7, maxUses: -1, area: 9, features: [feature(32, 1, 1, 2, 29, 6)] }
const foes = JSON.parse(process.argv[3] ?? "[[8,4],[9,5]]")
const cost = Number(process.argv[4] ?? 4)
const tp = Number(process.argv[5] ?? 10)
resetBookCache()
const cells = new Map()
for (let x = 0; x < 31; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 31 + x, x, y, empty: true, obstacle: false, entity: null })
globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
const weapon = gun(cost)
const me = { id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp: 3, tp, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips: [cov], effects: [], launchedEffects: [], cell: cells.get("2,5"), distance(o) { return Math.abs(this.cell.x - o.cell.x) + Math.abs(this.cell.y - o.cell.y) } }
me.cell.entity = me
const enemies = foes.map(([x, y], i) => { const e = { id: 2 + i, name: `e${i}`, life: 1000, maxLife: 1000, mp: 0, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [], absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`) }; e.cell.entity = e; return e })
globalThis.Fight = { turn: 1, me, getAliveEnemies: () => enemies, getNearestEnemy: () => enemies[0], getEnemies: () => enemies, getAllies: () => [me] }
const threatOf = (r) => new ThreatMap(me.id, 1, new Map([...r.entries()].map(({ cell, cost }) => [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: 0, breakdown: [] }])), { candidateCells: r.size, truncated: false, inputsTruncated: false, enemyCount: enemies.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
const reachable = computeReachableCells(me, me.mp, 1)
const run = planBeam(me, { reachable, threat: threatOf(reachable) }, new LeekProfile(), {})
for (const node of run.result.beam.slice(0, 8)) console.log(node.score.toFixed(1), node.steps.map((s) => `${s.shotCell.x},${s.shotCell.y} tp${s.plan.state.tp} dmg${s.outcome.damage.toFixed(0)} b[${s.boosts.map((b) => b.chip.name + b.gain)}]`).join(" | "))
console.log("depth", run.result.depth, run.result.cut)
