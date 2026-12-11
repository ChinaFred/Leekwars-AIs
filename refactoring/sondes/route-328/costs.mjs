// Coûts A contre E (rejeu instrumenté, measure2 costs) : tours du chef (total), route et allies block, tours de bulbe, coupures.
import { readFileSync } from "node:fs"
const names = ["A", "E"]
const stat = (xs) => { const s = [...xs].sort((a, b) => a - b); const n = s.length; if (!n) return "n=0"; const mean = s.reduce((a, b) => a + b, 0) / n
  return `n=${n} mean=${Math.round(mean)} p50=${Math.round(s[Math.floor(n / 2)])} p95=${Math.round(s[Math.floor(n * 0.95)])} max=${Math.round(s[n - 1])}` }
const acc = names.map(() => ({ chief: [], chiefBulbs: [], route: [], allies: [], bulb: [], bulbRoute: [], cuts: 0, coupures: 0, chiefTurns: 0, maxFrac: 0, alliesLines: 0, routeLines: 0 }))
const deltas = [], bulbDeltas = []
for (const file of process.argv.slice(2)) for (const r of JSON.parse(readFileSync(file, "utf8"))) {
  if (r.runs.some((run) => run.unplayable)) { console.log("unplayable", r.id, r.runs.map((x) => String(x.unplayable).slice(0, 200))); continue }
  const maps = r.runs.map((run) => new Map(run.turns.map((t) => [`${t.entity}@${t.start}`, t])))
  r.runs.forEach((run, j) => {
    const a = acc[j]
    for (const t of run.turns) {
      for (const l of t.lines) { if (l.startsWith("COUPURE")) a.coupures++; if (l.startsWith("SEARCH CUT")) a.cuts++ }
      if (t.entity === r.leek) {
        a.chiefTurns++
        const total = t.ops?.end?.total ?? 0
        a.chief.push(total)
        const opsLine = t.lines.find((l) => l.startsWith("Operations:")); const m = /Operations: (\d+)\/(\d+)/.exec(opsLine ?? "")
        if (m) a.maxFrac = Math.max(a.maxFrac, +m[1] / +m[2])
        for (const l of t.lines) {
          const ro = /^\[Book\] route: .*; (\d+) ops$/.exec(l); if (ro) { a.route.push(+ro[1]); a.routeLines++ }
          const al = /^\[Book\] allies block: .*; (\d+) ops$/.exec(l); if (al) { a.allies.push(+al[1]); a.alliesLines++ }
        }
      } else {
        for (const l of t.lines) {
          const b = /^\[Bulb\] #\d+ ops: entry (\d+), end (\d+)\//.exec(l); if (b) a.bulb.push(+b[2] - +b[1])
          const br = /^\[Bulb\] exit: chief .*; (\d+) ops$/.exec(l); if (br) a.bulbRoute.push(+br[1])
        }
      }
    }
  })
  for (const [key, t] of maps[0]) {
    const u = maps[1].get(key); if (!u) continue
    if (t.entity === r.leek) deltas.push((u.ops?.end?.total ?? 0) - (t.ops?.end?.total ?? 0))
    else {
      const own = (x) => { for (const l of x.lines) { const b = /^\[Bulb\] #\d+ ops: entry (\d+), end (\d+)\//.exec(l); if (b) return +b[2] - +b[1] } return null }
      const p = own(t), q = own(u); if (p !== null && q !== null) bulbDeltas.push(q - p)
    }
  }
}
acc.forEach((a, j) => {
  console.log(`== ${names[j]}: chief turns ${a.chiefTurns}, SEARCH CUT ${a.cuts}, COUPURE ${a.coupures}, max Operations fraction ${(a.maxFrac * 100).toFixed(1)} %`)
  console.log("  chief total ops", stat(a.chief))
  console.log("  [Book] route ops", stat(a.route), "lines", a.routeLines)
  console.log("  [Book] allies block ops", stat(a.allies), "lines", a.alliesLines)
  console.log("  bulb own ops", stat(a.bulb))
  console.log("  [Bulb] exit route ops", stat(a.bulbRoute))
})
console.log("chief delta E-A (same turns)", stat(deltas))
console.log("bulb delta E-A (same turns)", stat(bulbDeltas))
