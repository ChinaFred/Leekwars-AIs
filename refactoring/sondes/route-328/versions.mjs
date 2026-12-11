import { readFileSync, readdirSync, existsSync } from "node:fs"
const DIR = process.env.KASSBI_FIGHTS
const out = new Map()
for (const id of readdirSync(DIR)) {
  if (!existsSync(`${DIR}/${id}/meta.json`)) continue
  const meta = JSON.parse(readFileSync(`${DIR}/${id}/meta.json`, "utf8"))
  if (meta.account !== "Kassbi") continue
  if (meta.date < Date.parse("2026-12-08T00:00Z")/1000) continue
  const logs = existsSync(`${DIR}/${id}/logs.json`) ? JSON.parse(readFileSync(`${DIR}/${id}/logs.json`, "utf8")) : {}
  let v = null
  for (const per of Object.values(logs)) for (const entries of Object.values(per)) for (const e of entries) { const m = /^Version : (.*)$/.exec(e[2]); if (m && v === null) v = m[1] }
  const fight = JSON.parse(readFileSync(`${DIR}/${id}/fight.json`, "utf8"))
  const leeks = fight.data.leeks.filter(l => l.farmer === meta.farmer_id && !l.summon).map(l => l.name).join("+")
  const summons = fight.data.actions.filter(a => a[0] === 9).length
  const key = `${v} | ${leeks}`
  const o = out.get(key) ?? { n: 0, summons: 0, first: meta.date, ctx: new Set() }
  o.n++; o.summons += summons; o.first = Math.min(o.first, meta.date); o.ctx.add(meta.context ?? fight.context)
  out.set(key, o)
}
for (const [k, o] of [...out].sort((a,b)=>a[1].first-b[1].first)) console.log(k, o.n, "fights, summons", o.summons, new Date(o.first*1000).toISOString(), [...o.ctx].join(","))
