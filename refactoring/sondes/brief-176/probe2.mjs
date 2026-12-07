// Sonde du brief 176 : rejoue UN poireau d'UN combat archivé (copie de `replayLeek`, arrêtée après le tour voulu) avec un build instrumenté
// (BEAM_DUMP), rend le journal complet du tour `round` et le faisceau de ce tour dans <dump>.
//   node probe2.mjs <dist> <fightId> <nom> <round> <dump.jsonl> [items.json]
import { readFileSync, rmSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const REPO = "/home/user/Leekwars-AIs"
process.env.KASSBI_FIGHTS = process.env.KASSBI_FIGHTS ?? join(REPO, "LWGarden/Data/hq-fights")
const imp = (p) => import(pathToFileURL(join(REPO, p)).href)
const [dist, fid, name, roundArg, dump, itemsArg] = process.argv.slice(2)
const round = Number(roundArg)
const bench = await imp("scripts/bench/bench.mjs")
const analysis = await imp("scripts/bench/analysis.mjs")
const { tablesFrom } = await imp("scripts/bench/items.mjs")
const { causesOf, createReplay, nextTurn } = await imp("scripts/bench/replay-state.mjs")
const { installWorld } = await imp("scripts/bench/world.mjs")
const fight = bench.readFight(fid)
const leek = fight.leeks.find((l) => l.name === name)
const depthsBy = Object.fromEntries(fight.turns.filter((t) => fight.owners.get(t.entity) === leek.id).map((t) => [t.start, analysis.depthsOf(t.lines)]))
rmSync(dump, { force: true })
process.env.BEAM_DUMP = dump; process.env.BEAM_TURNS = String(round); process.env.BEAM_ME = String(leek.id)
const items = itemsArg ?? "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f176/bcache/items.json"
const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), tablesFrom(JSON.parse(readFileSync(items, "utf8"))))
let lines = [], searches = 0, depths = []
const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
const load = (p) => import(pathToFileURL(join(dist, p)).href)
const budget = await load("Classes/Plannification/BookBudget.js").catch(() => null)
if (typeof budget?.BookBudget?.prototype?.deepenOk === "function") budget.BookBudget.prototype.deepenOk = () => depths[searches] !== false
let turn
for (const entry of analysis.entriesOf(leek.name)) { try { ({ turn } = await load(`Main/${entry}.js`)) } catch (e) { if (e.code === "ERR_MODULE_NOT_FOUND") continue; throw e } break }
const out = (s) => process.stdout.write(s + "\n")
out(`fight ${fid} leek ${name} #${leek.id} version ${fight.version}`)
for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
	if (now.round > round) break
	const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
	if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
	lines = []; searches = 0; depths = depthsBy[now.start] ?? []
	const causes = causesOf(replay.state)
	let error = null
	world.play(now.entity, () => { try { ai() } catch (e) { error = String(e?.stack ?? e).split("\n").slice(0, 3).join(" | ") } })
	if (now.entity !== leek.id) continue
	const rc = fight.turns.find((x) => x.start === now.start)?.lines.find((l) => l.startsWith("[Book] chosen")) ?? null
	const pc = lines.find((l) => l.startsWith("[Book] chosen")) ?? null
	if (now.round < round) { out(`T${now.round} ${rc === pc ? "=" : "≠"} ${causes.length ? "INCERTAIN " : ""}${error ?? ""}${(pc ?? "-").slice(15, 150)}`); continue }
	out(`T${now.round} réel   : ${(rc ?? "-").slice(15, 400)}${causes.length ? " INCERTAIN" : ""}${error ? " ERREUR " + error : ""}`)
	for (const l of lines) if (/^\[Book\] (chosen|unchosen|beam|profile|danger by)|SEARCH CUT|\[EnemyMemory\] (losses|.*stance)|\[History\]/.test(l)) out("  | " + l.slice(0, 700))
}
