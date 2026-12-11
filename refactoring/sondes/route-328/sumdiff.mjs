import { readFileSync } from "node:fs"
const data = JSON.parse(readFileSync(process.argv[2], "utf8"))
for (const r of data) {
  if (process.argv[3] && r.id !== process.argv[3]) continue
  const chief = r.runs.map((run) => new Map((run.turns ?? []).filter((t) => t.entity === r.leek).map((t) => [t.start, t])))
  for (const [start, a] of chief[0]) {
    const ca = (a.lines.find((l) => l.startsWith("[Book] chosen")) ?? "").slice(0, 200)
    for (let j = 1; j < chief.length; j++) {
      const b = chief[j].get(start); if (!b) continue
      const cb = (b.lines.find((l) => l.startsWith("[Book] chosen")) ?? "").slice(0, 200)
      const sa = /summon|bulb/.test(ca), sb = /summon|bulb/.test(cb)
      if (sa !== sb || (sa && ca !== cb)) console.log(r.id, "T" + a.round, "run", j, "\n  A:", ca, "\n  X:", cb)
    }
  }
}
