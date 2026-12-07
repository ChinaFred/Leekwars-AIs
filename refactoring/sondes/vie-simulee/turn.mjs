// Rejoue un tour d'un poireau (et ses bulbes) avec un build : node [--import hook] turn.mjs <repo> <dist> <dossier combats> <id> <nom> <entrée> <tour> [regex]
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const [repo, dist, fights, id, name, entry, round, grep] = process.argv.slice(2)
const { tablesFrom } = await import(pathToFileURL(join(repo, "scripts/bench/items.mjs")).href)
const { causesOf, createReplay, nextTurn } = await import(pathToFileURL(join(repo, "scripts/bench/replay-state.mjs")).href)
const { installWorld } = await import(pathToFileURL(join(repo, "scripts/bench/world.mjs")).href)
const items = tablesFrom(JSON.parse(readFileSync(process.env.ITEMS ?? join(repo, "node_modules/.cache/kassbi/bench/items.json"), "utf8")))
const fight = JSON.parse(readFileSync(join(fights, id, "fight.json"), "utf8"))
const leek = fight.data.leeks.find((candidate) => candidate.name === name && candidate.summon !== true)
const replay = createReplay(fight, items)
let lines = []
const world = installWorld(replay, (text) => lines.push(text), null)
const { turn } = await import(pathToFileURL(join(dist, "Main", `${entry}.js`)).href)
const re = grep === undefined ? null : new RegExp(grep)
for (let now = nextTurn(replay); now !== null && now.round <= Number(round); now = nextTurn(replay)) {
	const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
	if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
	const causes = causesOf(replay.state)
	lines = []
	world.play(now.entity, ai)
	if (now.entity !== leek.id) continue
	const chosen = lines.find((line) => line.startsWith("[Book] chosen")) ?? "-"
	process.stdout.write(`T${now.round} ${causes.length ? "INCERTAIN " : ""}${chosen.slice(0, 220)}\n`)
	if (now.round === Number(round) && re !== null) for (const line of lines) if (re.test(line)) process.stdout.write(`   | ${line.slice(0, 900)}\n`)
}
