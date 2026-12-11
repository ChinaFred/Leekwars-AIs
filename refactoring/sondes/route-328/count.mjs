import { readFileSync } from "node:fs"
const data = JSON.parse(readFileSync(process.argv[2], "utf8"))
const tot = [0,0,0], err=[0,0,0]
for (const r of data) {
  const sets = r.runs.map((run) => new Set((run.turns ?? []).map((t) => `${t.entity}@${t.start}`)))
  sets.forEach((s, j) => tot[j] += s.size)
  r.runs.forEach((run,j)=>{ if (run.error || run.unplayable) err[j]++ })
  for (let j = 1; j < sets.length; j++) {
    const miss = [...sets[0]].filter((k) => !sets[j].has(k)), extra = [...sets[j]].filter((k) => !sets[0].has(k))
    if (miss.length || extra.length) console.log(r.id, "run", j, "missing", miss.slice(0,6).join(" "), miss.length, "extra", extra.slice(0,6).join(" "), extra.length)
  }
}
console.log("turns", tot, "errors", err, Object.keys(data[0].runs[0]))
