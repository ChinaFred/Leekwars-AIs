// Rejoue UN tour réel (positions du journal) dans le monde instrumenté. Sortie JSON : total modélisé, natif par famille, phases.
// Usage : node replay_turn.mjs <fightId> <x,y moi> <x,y ennemi> <tour> [dist]
import { makeFightWorld, meter, charge, chargeLog, COST, weaponByItem, chipById, chipByName } from "./vworld.mjs"
const [fightId, mine, foe, turn = "2", dist = "inst/dist", kit = "own", mode = "", cds = ""] = process.argv.slice(2)
meter.snapshotItems = mode.includes("items") ? true : mode.includes("features") ? "features" : false; meter.freeCoords = mode.includes("coords")
const DIST = dist.startsWith("/") ? dist : new URL("./" + dist, import.meta.url).pathname
const [mx, my] = mine.split(",").map(Number), [ex, ey] = foe.split(",").map(Number)
const world = makeFightWorld(fightId, { mutate(w) {
	const put = (s, x, y) => { const c = w.at(x, y); if (!c || c._obstacle) throw new Error(`case invalide ${x},${y}`); s.cell._entity = null; s.cell = c; c._entity = s }
	put(w.states.get(0), mx, my); put(w.states.get(1), ex, ey)
	// Équipement actuel de Kassbi (fight.json du combat 55085491) : bottes remplacées par le bulbe chétif.
	for (const name of cds.split(",").filter(Boolean)) w.states.get(0).cooldowns.set(chipByName(name).id, 3)
	if (kit === "current") { w.states.get(0).weapons = [108, 45].map(weaponByItem); w.states.get(0).chips = [5, 6, 8, 15, 18, 73].map(chipById) }
	if (turn !== "1") { w.states.get(0).weapon = w.states.get(0).weapons[1] ?? null; w.states.get(1).weapon = w.states.get(1).weapons[0] ?? null } // tour 1 : aucune arme en main (état initial exact)
} })
const { playBookTurn } = await import(`${DIST}/Brain/BookTurn.js`)
const { LeekProfile } = await import(`${DIST}/Classes/LeekProfile.js`)
const { BULB_WEIGHTS } = await import(`${DIST}/Classes/Plannification/BookObjective.js`)
const profile = new LeekProfile({ attack: 1, kill: 0.5, defense: 0.5, shield: 0, selfHeal: 0.5, allyHeal: 0.5, allyBoost: 0.5, progress: 1.25, survival: 1 })
const print = console.log
let turn2 = null
const lines = [], marks = []
const famOf = (name) => name === "getCellX" || name === "getCellY" ? "coords" : /^(getWeapon|getChip)(Cost|MinRange|MaxRange|Name|Area|LaunchType|MaxUses|Effects|Cooldown)$|NeedLos$/.test(name) ? "items"
	: name === "isObstacle" || name === "getCellFromXY" ? "grid" : name === "lineOfSight" ? "los" : name === "__builtin" ? "builtin" : name === "debug" || name === "debugC" || name === "__logchars" ? "log" : "state"
const fams = () => { const f = { coords: 0, items: 0, grid: 0, los: 0, state: 0, builtin: 0, log: 0 }; for (const [n, c] of Object.entries(meter.counts)) f[famOf(n)] += c * Math.max(0, COST[n]); return f }
console.log = (t) => { chargeLog(t); const s = String(t); lines.push(s); marks.push({ s, native: meter.ops, js: meter.js(), fam: fams() }) }
// Mode « warm » : le tour est joué une première fois (livre chaud, mémoire remplie), l'état est restauré, puis rejoué au tour suivant.
if (mode.includes("warm")) {
	const saved = [...world.states.values()].map((st) => ({ st, cell: st.cell, tp: st.tp, mp: st.mp, life: st.life, weapon: st.weapon, cd: new Map(st.cooldowns) }))
	world.turn = Number(turn); world.said = 2
	const quiet = console.log; console.log = () => {}
	try { playBookTurn(profile, new LeekProfile(BULB_WEIGHTS)) } finally { console.log = quiet }
	for (const st of world.states.values()) st.cell._entity = null
	for (const v of saved) { Object.assign(v.st, { cell: v.cell, tp: v.tp, mp: v.mp, life: v.life, weapon: mode.includes("swap") && v.st.id === 0 ? v.st.weapons[0] : v.weapon }); v.st.cooldowns = new Map(v.cd); v.cell._entity = v.st }
	if (mode.includes("resetbook")) (await import(`${DIST}/Classes/Plannification/BookCatalog.js`)).resetBookCache()
	lines.length = 0; marks.length = 0
	turn2 = Number(turn) + 1
}
meter.reset(); world.turn = turn2 ?? Number(turn); world.said = turn === "1" ? 0 : 2
try { playBookTurn(profile, new LeekProfile(BULB_WEIGHTS)) } finally { console.log = print }
const at = (p) => marks.find((m) => m.s.startsWith(p))
const end = { native: meter.ops, js: meter.js(), fam: fams() }
const threat = at("[Threat]"), planning = at("[Book] planning ops"), opsLine = lines.find((l) => l.startsWith("[Book] ops"))
const m = /(\d+) pairs, (\d+) LoS/.exec(threat?.s ?? "")
const levels = [...(opsLine ?? "").matchAll(/\d:(\d+)n\/(\d+)!? \(cand (\d+), retreat (\d+), support (\d+), summon (\d+)/g)].map((x) => x.slice(1).map(Number))
const tot = (x) => x ? x.native + Math.floor(0.6 * x.js) : null
print(JSON.stringify({
	total: tot(end), native: end.native, js: end.js, fam: end.fam,
	obs: threat ? { total: tot(threat), native: threat.native, fam: threat.fam } : null,
	planEnd: planning ? { total: tot(planning), native: planning.native, fam: planning.fam } : null,
	planning: Number(/planning ops: (\d+)/.exec(planning?.s ?? "")?.[1] ?? NaN), plan: /plan (.*)$/.exec(planning?.s ?? "")?.[1] ?? null,
	prepare: Number(/prepare (\d+)/.exec(opsLine ?? "")?.[1] ?? NaN), levels, depth: Number(/depth (\d+)/.exec(lines.find((l) => l.startsWith("[Book] profile")) ?? "")?.[1] ?? NaN),
	pairs: m ? Number(m[1]) : null, los: m ? Number(m[2]) : null, reach: lines.find((l) => l.startsWith("[Reachable]")) ?? null,
	chosen: (lines.find((l) => l.startsWith("[Book] chosen")) ?? "").slice(0, 200), threatLine: threat?.s ?? null,
	cut: lines.filter((l) => l.startsWith("SEARCH CUT")).map((l) => l.slice(0, 90))
}))
