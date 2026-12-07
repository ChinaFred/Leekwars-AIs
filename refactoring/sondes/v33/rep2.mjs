// node rep2.mjs <dist> <fold> <leekId> <name>  -> JSON lines des tours de bulbes (réel vs rejoué)
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const [dist, fid, leek, name] = process.argv.slice(2)
const REPO = "/home/user/Leekwars-AIs"
const S = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33"
const analysis = await import(pathToFileURL(join(REPO, "scripts/bench/analysis.mjs")).href)
const H = join(REPO, "LWGarden/Data/hq-fights", fid)
const fight = JSON.parse(readFileSync(join(H, "fight.json"), "utf8"))
const logs = JSON.parse(readFileSync(join(H, "logs.json"), "utf8"))
const meta = JSON.parse(readFileSync(join(H, "meta.json"), "utf8"))
const jt = analysis.journalTurns(fight, logs[String(meta.farmer_id)], meta.farmer_id)
const depths = Object.fromEntries(jt.filter((t) => t.entity === Number(leek)).map((t) => [t.start, analysis.depthsOf(t.lines)]))
const { replayLeek } = await import(pathToFileURL(join(S, "rf.mjs")).href)
const res = await replayLeek({ dist, fight: join(H, "fight.json"), items: join(REPO, "node_modules/.cache/kassbi/bench/items.json"), entries: [`${name}_Book`, ...analysis.entriesOf(name)], leek: Number(leek), depths })
if (res.unplayable) { process.stdout.write("\n" + JSON.stringify({ unplayable: res.unplayable })); process.exit(0) }

const real = new Map(jt.map((t) => [t.start, t]))
for (const t of res.turns) {
	const r = real.get(t.start)
	const rc = r?.lines.filter((l) => l.startsWith("[Book] chosen")).at(-1) ?? null
	const pc = t.lines.filter((l) => l.startsWith("[Book] chosen")).at(-1) ?? null
	const ro = r?.lines.find((l) => l.startsWith("[Team] objective")) ?? null
	const po = t.lines.find((l) => l.startsWith("[Team] objective")) ?? null
	process.stdout.write("\n" + JSON.stringify({ bulb: !!t.bulb, entity: t.entity ?? Number(leek), round: t.round, start: t.start, same: rc === pc, real: rc, replay: pc, realObj: ro, replayObj: po, calls: t.calls, error: t.error }))
}
