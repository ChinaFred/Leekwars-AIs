// Sonde du brief 176 : rejoue UN poireau d'UN combat archivé avec un build (instrumenté BEAM_DUMP), rend le journal complet du tour `round`
// et le faisceau de ce tour dans <dump>. node probe.mjs <dist> <fightId> <nom> <round> <dump.jsonl> [items.json]
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { rmSync } from "node:fs"
const REPO = "/home/user/Leekwars-AIs"
process.env.KASSBI_FIGHTS = process.env.KASSBI_FIGHTS ?? join(REPO, "LWGarden/Data/hq-fights")
const [dist, fid, name, roundArg, dump, itemsArg] = process.argv.slice(2)
const round = Number(roundArg)
const bench = await import(pathToFileURL(join(REPO, "scripts/bench/bench.mjs")).href)
const analysis = await import(pathToFileURL(join(REPO, "scripts/bench/analysis.mjs")).href)
const { replayLeek } = await import(pathToFileURL(join(REPO, "scripts/bench/run-fight.mjs")).href)
const fight = bench.readFight(fid)
const leek = fight.leeks.find((l) => l.name === name)
const real = fight.turns.find((t) => t.entity === leek.id && t.round === round)
const depths = Object.fromEntries(fight.turns.filter((t) => fight.owners.get(t.entity) === leek.id).map((t) => [t.start, analysis.depthsOf(t.lines)]))
rmSync(dump, { force: true })
process.env.BEAM_DUMP = dump; process.env.BEAM_TURNS = String(round); process.env.BEAM_ME = String(leek.id)
const items = itemsArg ?? "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f176/bcache/items.json"
const run = await replayLeek({ dist: dist.endsWith("/") ? dist : dist + "/", fight: fight.file, items, entries: analysis.entriesOf(leek.name), leek: leek.id, depths, full: real?.start })
if (run.unplayable) { console.log("UNPLAYABLE", run.unplayable); process.exit(0) }
const out = (s) => process.stdout.write(s + "\n")
out(`fight ${fid} leek ${name} #${leek.id} version ${fight.version}`)
for (const t of run.turns) {
	const rc = fight.turns.find((x) => x.start === t.start)?.lines.find((l) => l.startsWith("[Book] chosen")) ?? null
	const pc = t.lines.find((l) => l.startsWith("[Book] chosen")) ?? null
	if (t.round < round) { out(`T${t.round} ${rc === pc ? "=" : "≠"} ${t.causes.length ? "INCERTAIN " : ""}${(pc ?? "-").slice(15, 150)}`); continue }
	if (t.round > round) break
	out(`T${t.round} réel   : ${(rc ?? "-").slice(15, 400)}`)
	for (const l of t.lines) if (/^\[Book\] (chosen|unchosen|beam|profile|danger by|later)|SEARCH CUT|\[EnemyMemory\] (losses|.*stance)|\[History\]/.test(l)) out("  | " + l.slice(0, 700))
}
