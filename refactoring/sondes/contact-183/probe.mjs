// node probe.mjs <repo> <dist> <fightDir> <leekName> [rounds] : rejoue un combat (tous les tours, bulbes compris) ; écrit pour chaque tour joué
// la ligne `[Book] chosen`, la ligne d'invocation et l'objectif d'un bulbe, et les lignes demandées par GREP.
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const [REPO, dist, H, name, roundsArg] = process.argv.slice(2)
const rounds = roundsArg ? new Set(roundsArg.split(",").map(Number)) : null
const GREP = process.env.GREP ? new RegExp(process.env.GREP) : null
const analysis = await import(pathToFileURL(join(REPO, "scripts/bench/analysis.mjs")).href)
const { tablesFrom } = await import(pathToFileURL(join(REPO, "scripts/bench/items.mjs")).href)
const { createReplay, nextTurn, causesOf } = await import(pathToFileURL(join(REPO, "scripts/bench/replay-state.mjs")).href)
const { installWorld } = await import(pathToFileURL(join(REPO, "scripts/bench/world.mjs")).href)
const fight = JSON.parse(readFileSync(join(H, "fight.json"), "utf8"))
const logs = JSON.parse(readFileSync(join(H, "logs.json"), "utf8"))
const meta = JSON.parse(readFileSync(join(H, "meta.json"), "utf8"))
const leek = fight.data.leeks.find((l) => l.name === name && !l.summon).id
const jt = analysis.journalTurns(fight, logs[String(meta.farmer_id)], meta.farmer_id)
const depthsBy = Object.fromEntries(jt.filter((t) => t.entity === leek).map((t) => [t.start, analysis.depthsOf(t.lines)]))
const realBy = new Map(jt.map((t) => [`${t.start}`, t]))
const itemsFile = process.env.ITEMS ?? join("/home/user/Leekwars-AIs", "node_modules/.cache/kassbi/bench/items.json")
const replay = createReplay(fight, tablesFrom(JSON.parse(readFileSync(itemsFile, "utf8"))))
let lines = [], searches = 0, depths = []
const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
const load = (path) => import(pathToFileURL(join(dist, path)).href)
const budget = await load("Classes/Plannification/BookBudget.js").catch(() => null)
if (typeof budget?.BookBudget?.prototype?.deepenOk === "function") budget.BookBudget.prototype.deepenOk = () => depths[searches] !== false
let turn
for (const entry of analysis.entriesOf(name)) {
	try { ({ turn } = await load(`Main/${entry}.js`)); break } catch (e) { if (e.code !== "ERR_MODULE_NOT_FOUND") throw e }
}
const pick = (ls) => ls.filter((l) => l.startsWith("[Book] chosen")).at(-1) ?? null
for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
	const ai = now.entity === leek ? turn : world.bulbAIs.get(now.entity)
	if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
	lines = []; searches = 0; depths = depthsBy[now.start] ?? []
	const causes = causesOf(replay.state)
	let error = null
	const played = world.play(now.entity, () => { try { ai() } catch (thrown) { error = String(thrown?.stack ?? thrown).split("\n").slice(0, 3).join(" | ") } })
	if (rounds !== null && !rounds.has(now.round)) continue
	const real = realBy.get(`${now.start}`)?.lines ?? []
	const out = { entity: now.entity, round: now.round, start: now.start, causes: causes.length, diverged: played.diverged, error,
		calls: played.calls, sim: pick(lines), real: pick(real), obj: lines.find((l) => l.startsWith("[Team] objective")) ?? null }
	if (GREP) out.grep = lines.filter((l) => GREP.test(l))
	process.stdout.write(JSON.stringify(out) + "\n")
}
