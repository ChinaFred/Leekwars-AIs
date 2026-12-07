// Journal complet d'un tour rejoué :   node fulllines.mjs <dist> <fightId> <nom> <round> [fixtures]
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const REPO = "/home/user/Leekwars-AIs/.claude/worktrees/wf_e5cd770d-5f6-1"
const imp = (p) => import(pathToFileURL(join(REPO, p)).href)
const [dist, fid, name, roundArg, root] = process.argv.slice(2)
const round = Number(roundArg)
const bench = await imp("scripts/bench/bench.mjs"), analysis = await imp("scripts/bench/analysis.mjs")
const { tablesFrom } = await imp("scripts/bench/items.mjs")
const { createReplay, nextTurn, causesOf } = await imp("scripts/bench/replay-state.mjs")
const { installWorld } = await imp("scripts/bench/world.mjs")
const fight = root === undefined ? bench.readFight(fid) : bench.readFight(fid, root)
const leek = fight.leeks.find((l) => l.name === name)
const depthsBy = Object.fromEntries(fight.turns.filter((t) => fight.owners.get(t.entity) === leek.id).map((t) => [t.start, analysis.depthsOf(t.lines)]))
const items = process.env.ITEMS ?? "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f178/bcache/items.json"
const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), tablesFrom(JSON.parse(readFileSync(items, "utf8"))))
let lines = [], searches = 0, depths = []
const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
const load = (p) => import(pathToFileURL(join(dist, p)).href)
const budget = await load("Classes/Plannification/BookBudget.js").catch(() => null)
if (typeof budget?.BookBudget?.prototype?.deepenOk === "function") budget.BookBudget.prototype.deepenOk = () => depths[searches] !== false
let turn
for (const entry of analysis.entriesOf(leek.name)) { try { ({ turn } = await load(`Main/${entry}.js`)) } catch (e) { if (e.code === "ERR_MODULE_NOT_FOUND") continue; throw e } break }
for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
	if (now.round > round) break
	const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
	if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
	lines = []; searches = 0; depths = depthsBy[now.start] ?? []
	const causes = causesOf(replay.state)
	const played = world.play(now.entity, () => { try { ai() } catch (e) { lines.push("ERR " + e) } })
	if (now.entity === leek.id && now.round === round) {
		if (causes.length) process.stdout.write(`CAUSES ${causes.join(" ; ")}\n`)
		for (const l of lines) process.stdout.write(l.slice(0, Number(process.env.WIDTH ?? 600)) + "\n")
		process.stdout.write(`CALLS ${played.calls.join(" ")} DIVERGED ${played.diverged}\n`)
	}
}
