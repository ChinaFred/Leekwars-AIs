// node replay.mjs <dist> <fightId> <leekId> <leekName> <starts|-> [grep]
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const out = (...a) => process.stdout.write(a.map(String).join(" ") + "\n")
const [dist, fid, leek, name, starts, grep] = process.argv.slice(2)
const REPO = "/home/user/Leekwars-AIs"
process.env.BENCH_DIR = join(REPO, "scripts", "bench")
const analysis = await import(pathToFileURL(join(REPO, "scripts/bench/analysis.mjs")).href)
const fightPath = join(REPO, "LWGarden/Data/hq-fights", fid, "fight.json")
const fight = JSON.parse(readFileSync(fightPath, "utf8"))
const logs = JSON.parse(readFileSync(join(REPO, "LWGarden/Data/hq-fights", fid, "logs.json"), "utf8"))
const meta = JSON.parse(readFileSync(join(REPO, "LWGarden/Data/hq-fights", fid, "meta.json"), "utf8"))
const jt = analysis.journalTurns(fight, logs[String(meta.farmer_id)], meta.farmer_id)
const depths = Object.fromEntries(jt.filter((t) => t.entity === Number(leek)).map((t) => [t.start, analysis.depthsOf(t.lines)]))
const { replayLeek } = await import(pathToFileURL(join(REPO, "scripts/bench/run-fight.mjs")).href)
const fullSet = starts === "-" ? [] : starts.split(",").map(Number)
const res = await replayLeek({ dist, fight: fightPath, items: join(REPO, "node_modules/.cache/kassbi/bench/items.json"), entries: [`${name}_Book`, ...analysis.entriesOf(name)], leek: Number(leek), depths, full: fullSet[0] })
if (res.unplayable) { out("UNPLAYABLE", res.unplayable); process.exit(0) }
const real = new Map(jt.map((t) => [t.start, t]))
const re = grep ? new RegExp(grep) : null
for (const t of res.turns) {
	const r = real.get(t.start)
	const rc = r?.lines.find((l) => l.startsWith("[Book] chosen")) ?? null
	const pc = t.lines.find((l) => l.startsWith("[Book] chosen")) ?? null
	out(`=== start ${t.start} round ${t.round} ${rc === pc ? "SAME" : "DIFF"} err ${t.error ?? ""}`)
	if (rc !== pc) out("  real:   ", (rc ?? "").slice(0, 250), "\n  replay: ", (pc ?? "").slice(0, 250))
	if (fullSet.includes(t.start)) for (const l of t.lines) if (re === null || re.test(l)) out("  | " + l.slice(0, 1500))
}
