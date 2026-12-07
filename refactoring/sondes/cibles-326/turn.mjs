// node turn.mjs <repo> <dist> <fightsDir> <fightId> <leekName> <round> [entity]
import { readFileSync } from "node:fs"
const out = (...a) => process.stdout.write(a.join(" ") + "\n")
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const [repo, dist, dir, id, name, roundArg, entityArg] = process.argv.slice(2)
const B = (p) => import(pathToFileURL(join(repo, "scripts/bench", p)).href)
const { depthsOf, entriesOf } = await B("analysis.mjs")
const { readFight } = await B("bench.mjs")
const { tablesFrom } = await B("items.mjs")
const { causesOf, createReplay, nextTurn } = await B("replay-state.mjs")
const { installWorld } = await B("world.mjs")
const fight = readFight(id, dir)
const leek = fight.leeks.find((e) => e.name === name)
const items = tablesFrom(JSON.parse(readFileSync(join(repo, "node_modules/.cache/kassbi/bench/items.json"), "utf8")))
const depths = Object.fromEntries(fight.turns.filter((t) => fight.owners.get(t.entity) === leek.id).map((t) => [t.start, depthsOf(t.lines)]))
const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
let lines = [], searches = 0, horizon = []
const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
const load = (p) => import(pathToFileURL(join(dist, p)).href)
const { BookBudget } = await load("Classes/Plannification/BookBudget.js")
if (typeof BookBudget.prototype.deepenOk === "function") BookBudget.prototype.deepenOk = () => horizon[searches] !== false
let turn
for (const entry of entriesOf(leek.name)) { try { ({ turn } = await load(`Main/${entry}.js`)) } catch (e) { if (e.code === "ERR_MODULE_NOT_FOUND") continue; throw e } break }
for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
	if (process.env.DBG) out("now", JSON.stringify(now), typeof turn)
	const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
	if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
	lines = []; searches = 0; horizon = depths[now.start] ?? []
	const causes = causesOf(replay.state)
	const played = world.play(now.entity, ai)
	if (now.round === Number(roundArg) && (entityArg === undefined || now.entity === Number(entityArg))) {
		const real = fight.turns.find((t) => t.start === now.start)
		out(JSON.stringify({ entity: now.entity, start: now.start, round: now.round, causes, calls: played.calls, diverged: played.diverged }))
		out("REAL:\n" + (real?.lines ?? []).filter((l) => /^\[(Team|Book\] chosen|Bulb)/.test(l)).join("\n"))
		out("REPLAY:\n" + lines.join("\n"))
	}
	if (now.round > Number(roundArg)) break
}
