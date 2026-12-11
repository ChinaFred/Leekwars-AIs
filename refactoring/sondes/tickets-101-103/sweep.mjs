import { readFileSync, readdirSync, existsSync } from "node:fs"
import { buildGrid } from "../../../scripts/bench/replay-state.mjs"
const DIR = process.env.KASSBI_FIGHTS ?? new URL("../../../LWGarden/Data/hq-fights", import.meta.url).pathname
const since = Date.parse(process.argv[2]) / 1000
const cuts = (process.argv[3] ?? "").split(",").filter(Boolean).map((s) => [s.split("=")[0], Date.parse(s.split("=")[1]) / 1000])
const versionOf = (date) => { let v = "?"; for (const [name, t] of cuts) if (date >= t) v = name; return v }
const stats = {}
const bump = (v, k, n = 1) => { stats[v] ??= {}; stats[v][k] = (stats[v][k] ?? 0) + n }
const examples = []
for (const id of readdirSync(DIR)) {
  if (!existsSync(`${DIR}/${id}/meta.json`)) continue
  const meta = JSON.parse(readFileSync(`${DIR}/${id}/meta.json`, "utf8"))
  if (meta.date < since || meta.account !== "Kassbi") continue
  const v = versionOf(meta.date)
  const fight = JSON.parse(readFileSync(`${DIR}/${id}/fight.json`, "utf8"))
  const logs = existsSync(`${DIR}/${id}/logs.json`) ? JSON.parse(readFileSync(`${DIR}/${id}/logs.json`, "utf8")) : {}
  const d = fight.data
  const me = d.leeks.find((l) => l.name === "Kassbi")
  if (!me) continue
  bump(v, "fights")
  const lines = []
  for (const per of Object.values(logs)) for (const [, entries] of Object.entries(per)) for (const e of entries) if (e[0] === me.id) lines.push(e[2])
  const hist = new Map()
  for (const t of lines) { const m = /^\[History\] T(\d+) TP (\d+)\/(\d+) MP (\d+)\/(\d+) dealt (\d+)/.exec(t); if (m) hist.set(+m[1], { tp: +m[2], tpMax: +m[3], mp: +m[4], mpMax: +m[5], dealt: +m[6] }) }
  // #101 : raison « lethal » affichée alors que le score d'étape de l'écarté dépasse celui du retenu
  let chosenS = null
  for (const t of lines) {
    const c = /^\[Book\] chosen: .* s (-?[0-9.]+)( |\])/.exec(t)
    const u = /^\[Book\] unchosen with more damage: \[.* s (-?[0-9.]+)( |\]).*reason: (collateral[^;]*; )?lethal/.exec(t)
    if (u) { bump(v, "lethalReason"); stats[v].pending = +u[1] }
    if (c && stats[v].pending !== undefined) { if (stats[v].pending > +c[1]) bump(v, "lethalReasonButBetterStep"); delete stats[v].pending }
  }
  const grid = buildGrid(d.map)
  const byId = new Map(); for (const c of grid.cells ?? grid) byId.set(c.id, c)
  const xy = new Map(); for (const c of byId.values()) xy.set(`${c.x},${c.y}`, c)
  const pos = new Map(), alive = new Map(), team = new Map()
  for (const l of d.leeks) { pos.set(l.id, l.cellPos); alive.set(l.id, !l.summon); team.set(l.id, l.team) }
  const reach = (start, mp, block) => { const seen = new Map([[start, 0]]); const q = [start]
    while (q.length) { const id = q.shift(); const c = byId.get(id); const k = seen.get(id); if (k === mp) continue
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const n = xy.get(`${c.x+dx},${c.y+dy}`); if (!n || n.obstacle || seen.has(n.id) || block.has(n.id)) continue; seen.set(n.id, k+1); q.push(n.id) } }
    return seen.size }
  let turn = 0
  for (const a of d.actions) {
    if (a[0] === 6) turn = a[1]
    if (a[0] === 9) { pos.set(a[2], a[3]); alive.set(a[2], true) }
    if (a[0] === 10) pos.set(a[1], a[2])
    if (a[0] === 5) alive.set(a[1], false)
    if (a[0] === 7 && a[1] === me.id) {
      const h = hist.get(turn); if (!h) continue
      const others = [...pos.entries()].filter(([eid]) => eid !== me.id && alive.get(eid))
      const allies = new Set(others.filter(([eid]) => team.get(eid) === me.team).map(([, c]) => c))
      const all = new Set(others.map(([, c]) => c))
      const foes = new Set(others.filter(([eid]) => team.get(eid) !== me.team).map(([, c]) => c))
      const w = reach(pos.get(me.id), h.mpMax, all), wo = reach(pos.get(me.id), h.mpMax, foes)
      bump(v, "turns")
      const idle = h.tp === 0
      const blocked = allies.size > 0 && wo >= 2 * w   // les alliés retirent au moins la moitié des cases
      if (idle) bump(v, "idleTurns")
      if (blocked) bump(v, "blockedTurns")
      if (idle && blocked) { bump(v, "idleAndBlocked"); examples.push(`${v} ${id} T${turn} cases ${w}/${wo} PM ${h.mp}/${h.mpMax}`) }
    }
  }
}
for (const s of Object.values(stats)) delete s.pending
console.log(JSON.stringify(stats, null, 1)); console.log(examples.join("\n"))
