import { readFileSync } from "node:fs"
for (const file of process.argv.slice(2)) for (const r of JSON.parse(readFileSync(file, "utf8"))) {
  const maps = r.runs.map((run) => new Map(run.turns.map((t) => [`${t.entity}@${t.start}`, t])))
  for (const [key, a] of maps[0]) {
    const e = maps[1].get(key); if (!e) continue
    const ca = a.lines.filter((l) => l.startsWith("SEARCH CUT")), ce = e.lines.filter((l) => l.startsWith("SEARCH CUT"))
    const da = a.ops?.end?.total ?? 0, de = e.ops?.end?.total ?? 0
    if (ca.length !== ce.length || Math.abs(de - da) > 400000) console.log(r.id, "T" + a.round, "#" + a.entity, "cuts", ca.length, "->", ce.length, "ops", da, "->", de, "\n   A:", ca.map((l) => l.slice(0, 110)).join(" | "), "\n   E:", ce.map((l) => l.slice(0, 110)).join(" | "))
  }
}
