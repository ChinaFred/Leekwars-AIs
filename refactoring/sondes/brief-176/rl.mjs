// Rejoue un poireau d'un combat de fixture comme les tests (replayLeek, profondeurs du journal) : node rl.mjs <repo> <dist> <id> <nom> [tour à détailler] [regex]
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const [repo, dist, id, name, round, grep] = process.argv.slice(2)
const imp = (p) => import(pathToFileURL(join(repo, p)).href)
const { depthsOf, entriesOf } = await imp("scripts/bench/analysis.mjs")
const { readFight } = await imp("tests/helpers/fixture-fights.mjs")
const { replayLeek } = await imp("scripts/bench/run-fight.mjs")
const fight = readFight(id)
const leek = fight.leeks.find((entry) => entry.name === name)
const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
const real = round === undefined ? null : fight.turns.find((turn) => turn.entity === leek.id && turn.round === Number(round))
const run = await replayLeek({ dist: dist.endsWith("/") ? dist : dist + "/", fight: fight.file, items: join(repo, `tests/data/items-${id}.json`), entries: entriesOf(leek.name),
	leek: leek.id, depths, ...(real === null ? {} : { full: real.start }) })
const re = grep === undefined ? null : new RegExp(grep)
for (const turn of run.turns) {
	const chosen = turn.lines.find((line) => line.startsWith("[Book] chosen")) ?? "-"
	process.stdout.write(`T${turn.round} ${turn.causes.length ? "INCERTAIN " : ""}${chosen.slice(0, 200)}\n`)
	if (re !== null && turn.round === Number(round)) for (const line of turn.lines) if (re.test(line)) process.stdout.write(`   | ${line.slice(0, 400)}\n`)
}
