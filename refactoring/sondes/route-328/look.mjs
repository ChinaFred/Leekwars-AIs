import { readFileSync } from "node:fs"
const [file, id, round, run] = process.argv.slice(2)
const data = JSON.parse(readFileSync(file, "utf8"))
const r = data.find((x) => x.id === id)
const turns = r.runs[+run].turns
const chief = turns.find((t) => t.entity === r.leek && t.round === +round)
const after = turns.filter((t) => t.start > chief.start && t.entity !== r.leek).slice(0, 8)
for (const t of [chief, ...after.filter((t) => t.round === +round)]) {
  console.log("== #" + t.entity, "T" + t.round, "calls", (t.calls ?? []).join(" "))
  for (const l of t.lines) if (/^\[Book\] (chosen|route|allies)|^\[Bulb\] exit|^\[Team\] objective|COUPURE|^\[History\]/.test(l)) console.log("   ", l.slice(0, 240))
}
