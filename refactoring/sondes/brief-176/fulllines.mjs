// Journal complet d'un tour rejoué (toutes les lignes) : node fulllines.mjs <dist> <fightId> <nom> <round>
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const REPO = "/home/user/Leekwars-AIs"
process.env.KASSBI_FIGHTS = process.env.KASSBI_FIGHTS ?? join(REPO, "LWGarden/Data/hq-fights")
const imp = (p) => import(pathToFileURL(join(REPO, p)).href)
const [dist, fid, name, roundArg] = process.argv.slice(2)
const round = Number(roundArg)
const bench = await imp("scripts/bench/bench.mjs"), analysis = await imp("scripts/bench/analysis.mjs")
const { tablesFrom } = await imp("scripts/bench/items.mjs")
const { createReplay, nextTurn } = await imp("scripts/bench/replay-state.mjs")
const { installWorld } = await imp("scripts/bench/world.mjs")
const fight = bench.readFight(fid)
const leek = fight.leeks.find((l) => l.name === name)
const depthsBy = Object.fromEntries(fight.turns.filter((t) => fight.owners.get(t.entity) === leek.id).map((t) => [t.start, analysis.depthsOf(t.lines)]))
const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), tablesFrom(JSON.parse(readFileSync("/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f176/bcache/items.json", "utf8"))))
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
	world.play(now.entity, () => { try { ai() } catch (e) { lines.push("ERR " + e) } })
	if (now.entity === leek.id && now.round === round) for (const l of lines) process.stdout.write(l.slice(0, 600) + "\n")
}
