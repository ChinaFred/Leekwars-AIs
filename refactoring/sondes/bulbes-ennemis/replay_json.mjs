// node replay_json.mjs <build-dir> <fightId> <leekId> <leekName> <start1,...>  -> JSON {starts: {start: {same, lines}}, all: {start: same}}
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const out = (s) => process.stdout.write(s)
const [dist, fid, leek, name, starts] = process.argv.slice(2)
const REPO = "/home/user/Leekwars-AIs"
process.env.BENCH_DIR = join(REPO, "scripts", "bench")
const analysis = await import(pathToFileURL(join(REPO, "scripts/bench/analysis.mjs")).href)
const fightPath = join(REPO, "LWGarden/Data/hq-fights", fid, "fight.json")
const fight = JSON.parse(readFileSync(fightPath, "utf8"))
const logs = JSON.parse(readFileSync(join(REPO, "LWGarden/Data/hq-fights", fid, "logs.json"), "utf8"))
const meta = JSON.parse(readFileSync(join(REPO, "LWGarden/Data/hq-fights", fid, "meta.json"), "utf8"))
const jt = analysis.journalTurns(fight, logs[String(meta.farmer_id)], meta.farmer_id)
const depths = Object.fromEntries(jt.filter((t) => t.entity === Number(leek)).map((t) => [t.start, analysis.depthsOf(t.lines)]))
const { replayLeek } = await import(pathToFileURL("/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/bulbes/run-bulbs.mjs").href)
const fullSet = starts ? starts.split(",").map(Number) : []
const job = { dist, fight: fightPath, items: join(REPO, "node_modules/.cache/kassbi/bench/items.json"), entries: [`${name}_Book`, ...analysis.entriesOf(name)], leek: Number(leek), depths, fullSet }
const res = await replayLeek(job)
if (res.unplayable) { out(JSON.stringify({ unplayable: res.unplayable })); process.exit(0) }
const real = new Map(jt.map((t) => [t.start, t]))
const result = { all: {}, full: {}, chosen: {}, real: {} }
for (const t of res.turns) {
	if (!t.bulb) continue
	const r = real.get(t.start)
	const rc = r?.lines.find((l) => l.startsWith("[Book] chosen")) ?? null
	const pc = t.lines.find((l) => l.startsWith("[Book] chosen")) ?? null
	result.all[t.start] = rc === pc
	result.chosen[t.start] = pc
	result.real[t.start] = rc
	if (fullSet.includes(t.start)) result.full[t.start] = { same: rc === pc, real: rc, replay: pc, lines: t.lines.filter((l) => /^\[(Book|Team|Bulb)\]/.test(l)) }
}
out(JSON.stringify(result))
