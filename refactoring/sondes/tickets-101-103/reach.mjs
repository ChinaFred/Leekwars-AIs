import { readFileSync } from "node:fs"
import { buildGrid } from "../../../scripts/bench/replay-state.mjs"
const [fid, turnsArg, mpArg] = process.argv.slice(2)
const fight = JSON.parse(readFileSync(`${process.env.KASSBI_FIGHTS ?? new URL("../../../LWGarden/Data/hq-fights", import.meta.url).pathname}/${fid}/fight.json`, "utf8"))
const d = fight.data, grid = buildGrid(d.map)
const cells = grid.cells ?? grid
const byId = new Map(); for (const c of (Array.isArray(cells) ? cells : cells.values())) byId.set(c.id, c)
const xy = new Map(); for (const c of byId.values()) xy.set(`${c.x},${c.y}`, c)
const pos = new Map(), alive = new Map(), names = new Map()
for (const l of d.leeks) { pos.set(l.id, l.cellPos); alive.set(l.id, !l.summon); names.set(l.id, l.summon ? "bulb" : l.name) }
let turn = 0
const wanted = new Set(turnsArg.split(",").map(Number))
function reach(start, mp, block) {
  const seen = new Map([[start, 0]]); const q = [start]
  while (q.length) { const id = q.shift(); const c = byId.get(id); const k = seen.get(id); if (k === mp) continue
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const n = xy.get(`${c.x+dx},${c.y+dy}`); if (!n || n.obstacle || seen.has(n.id) || block.has(n.id)) continue; seen.set(n.id, k+1); q.push(n.id) } }
  return seen.size
}
for (const a of d.actions) {
  if (a[0] === 6) turn = a[1]
  if (a[0] === 9) { pos.set(a[2], a[3]); alive.set(a[2], true); names.set(a[2], "bulb") }
  if (a[0] === 10) pos.set(a[1], a[2])
  if (a[0] === 5) alive.set(a[1], false)
  if (a[0] === 7 && a[1] === 0 && wanted.has(turn)) {
    const me = pos.get(0)
    const others = [...pos.entries()].filter(([id]) => id !== 0 && alive.get(id))
    const all = new Set(others.map(([, c]) => c))
    const enemies = new Set(others.filter(([id]) => d.leeks.find(l => l.id === id)?.team === 2).map(([, c]) => c))
    const c = byId.get(me)
    const neigh = [[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy]) => { const n = xy.get(`${c.x+dx},${c.y+dy}`); if (!n) return "bord"; if (n.obstacle) return `${n.id}:obst`; const who = others.find(([, p]) => p === n.id); return who ? `${n.id}:${names.get(who[0])}#${who[0]}` : `${n.id}:libre` })
    console.log(`T${turn} Kassbi ${me} (${c.x},${c.y}) voisins [${neigh.join(" ")}] cases à ${mpArg} PM : avec bulbes ${reach(me, +mpArg, all)}, sans bulbes ${reach(me, +mpArg, enemies)} ; entités ${others.map(([id,p]) => names.get(id)+"#"+id+"@"+p).join(" ")}`)
  }
}
