import { readFileSync, writeFileSync } from "node:fs"
const [abc, d, out] = process.argv.slice(2)
const D = new Map(JSON.parse(readFileSync(d, "utf8")).map((r) => [r.id, r]))
const merged = JSON.parse(readFileSync(abc, "utf8")).map((r) => ({ ...r, runs: [r.runs[0], r.runs[1], D.get(r.id).runs[0]] }))
writeFileSync(out, JSON.stringify(merged))
