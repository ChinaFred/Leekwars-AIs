// node probe_moment.mjs <dist> <fightDir> <leekName> : rejoue un combat, journal du chef à chaque tour (invocation), contact du bulbe décalé de CONTACT_DELAY tours.
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const REPO = "/home/user/Leekwars-AIs"
const [dist, H, name] = process.argv.slice(2)
globalThis.__contactDelay = Number(process.env.CONTACT_DELAY ?? 0)
const analysis = await import(pathToFileURL(join(REPO, "scripts/bench/analysis.mjs")).href)
const { tablesFrom } = await import(pathToFileURL(join(REPO, "scripts/bench/items.mjs")).href)
const { createReplay, nextTurn } = await import(pathToFileURL(join(REPO, "scripts/bench/replay-state.mjs")).href)
const { installWorld } = await import(pathToFileURL(join(REPO, "scripts/bench/world.mjs")).href)
const fight = JSON.parse(readFileSync(join(H, "fight.json"), "utf8"))
const logs = JSON.parse(readFileSync(join(H, "logs.json"), "utf8"))
const meta = JSON.parse(readFileSync(join(H, "meta.json"), "utf8"))
const leek = fight.data.leeks.find((l) => l.name === name && !l.summon).id
const jt = analysis.journalTurns(fight, logs[String(meta.farmer_id)], meta.farmer_id)
const depthsBy = Object.fromEntries(jt.filter((t) => t.entity === leek).map((t) => [t.start, analysis.depthsOf(t.lines)]))
const realBy = new Map(jt.map((t) => [`${t.start}`, t]))
const replay = createReplay(fight, tablesFrom(JSON.parse(readFileSync(join(REPO, "node_modules/.cache/kassbi/bench/items.json"), "utf8"))))
let lines = [], searches = 0, depths = []
const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
const load = (path) => import(pathToFileURL(join(dist, path)).href)
const budget = await load("Classes/Plannification/BookBudget.js").catch(() => null)
if (typeof budget?.BookBudget?.prototype?.deepenOk === "function") budget.BookBudget.prototype.deepenOk = () => depths[searches] !== false
let turn
for (const entry of [`${name}_Book`, ...analysis.entriesOf(name)]) {
	try { ({ turn } = await load(`Main/${entry}.js`)); break } catch (e) { if (e.code !== "ERR_MODULE_NOT_FOUND") throw e }
}
for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
	const ai = now.entity === leek ? turn : world.bulbAIs.get(now.entity)
	if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
	lines = []; searches = 0; depths = depthsBy[now.start] ?? []
	let error = null
	const played = world.play(now.entity, () => { try { ai() } catch (thrown) { error = String(thrown?.stack ?? thrown).split("\n").slice(0, 3).join(" | ") } })
	if (now.entity !== leek) continue
	const real = realBy.get(`${now.start}`)
	const pick = (ls) => ({ chosen: ls.filter((l) => l.startsWith("[Book] chosen")).at(-1) ?? null, summon: ls.find((l) => l.startsWith("[Book] summon:")) ?? null,
		units: ls.filter((l) => l.startsWith("[Book] profile")).map((l) => Number(/(\d+) work units/.exec(l)?.[1] ?? 0)).reduce((a, b) => a + b, 0) })
	process.stdout.write(JSON.stringify({ leek: true, round: now.round, start: now.start, diverged: played.diverged, error, sim: pick(lines), real: pick(real?.lines ?? []) }) + "\n")
}
