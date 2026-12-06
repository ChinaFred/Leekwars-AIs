// node replay.mjs <build-dir> <fightId> <leekId> <leekName> <start1,start2,...>
const out = (...a) => process.stdout.write(a.map(String).join(" ") + "\n")
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const [dist, fid, leek, name, starts] = process.argv.slice(2)
const REPO = "/home/user/Leekwars-AIs"
process.env.BENCH_DIR = join(REPO, "scripts", "bench")
const analysis = await import(pathToFileURL(join(REPO, "scripts/bench/analysis.mjs")).href)
const fightPath = join(REPO, "LWGarden/Data/hq-fights", fid, "fight.json")
const fight = JSON.parse(readFileSync(fightPath, "utf8"))
const logs = JSON.parse(readFileSync(join(REPO, "LWGarden/Data/hq-fights", fid, "logs.json"), "utf8"))
const meta = JSON.parse(readFileSync(join(REPO, "LWGarden/Data/hq-fights", fid, "meta.json"), "utf8"))
const journal = logs[String(meta.farmer_id)]
const jt = analysis.journalTurns(fight, journal, meta.farmer_id)
const depths = Object.fromEntries(jt.filter((t) => t.entity === Number(leek)).map((t) => [t.start, analysis.depthsOf(t.lines)]))
const { replayLeek } = await import(pathToFileURL(join("/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/bulbes", "run-bulbs.mjs")).href)
const job = { dist, fight: fightPath, items: join(REPO, "node_modules/.cache/kassbi/bench/items.json"), entries: [`${name}_Book`, ...analysis.entriesOf(name)], leek: Number(leek), depths, fullSet: starts.split(",").map(Number) }
console.error("job", job.entries, job.dist); const res = await replayLeek(job); console.error("done")
if (res.unplayable) { out("UNPLAYABLE", res.unplayable); process.exit(0) }
out("turns", res.turns.length)
const real = new Map(jt.map((t) => [t.start, t]))
for (const t of res.turns) {
	const r = real.get(t.start)
	const rc = r?.lines.find((l) => l.startsWith("[Book] chosen")) ?? null
	const pc = t.lines.find((l) => l.startsWith("[Book] chosen")) ?? null
	const same = rc === pc
	if (!job.fullSet.includes(t.start)) { if (t.bulb) out(`# start ${t.start} round ${t.round} entity ${t.entity} ${same ? "SAME" : "DIFF"}`); continue }
	out(`=== start ${t.start} round ${t.round} entity ${t.entity} bulb ${t.bulb} ${same ? "SAME chosen" : "DIFF chosen"} diverged ${JSON.stringify(t.diverged)} err ${t.error}`)
	if (!same) out("  real:   ", rc, "\n  replay: ", pc)
	for (const l of t.lines) out("  | " + l.slice(0, 600))
}
