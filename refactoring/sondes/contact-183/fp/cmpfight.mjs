// usage : node cmpfight.mjs <dépôt> <combat> <nom du poireau> <distA> <distB> [round max]
// Rejoue le poireau avec deux builds (un processus à la fois) ; liste les tours dont la décision (clé du banc) ou les actions diffèrent.
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const [repo, id, name, distA, distB, maxRound] = process.argv.slice(2)
const { readFight } = await import(pathToFileURL(join(repo, "tests/helpers/fixture-fights.mjs")).href)
const { decisionOf, depthsOf, entriesOf } = await import(pathToFileURL(join(repo, "scripts/bench/analysis.mjs")).href)
const fight = readFight(id)
const leek = fight.leeks.find((entry) => entry.name === name)
const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
const job = (dist) => JSON.stringify({ dist, fight: fight.file, items: join(repo, `tests/data/items-${id}.json`), entries: entriesOf(name), leek: leek.id, depths })
const run = (dist) => JSON.parse(spawnSync(process.execPath, [join(repo, "scripts/bench/run-fight.mjs")], { input: job(dist), maxBuffer: 1 << 30 }).stdout.toString())
const a = run(distA), b = run(distB)
const byStart = new Map(b.turns.map((turn) => [turn.start, turn]))
for (const one of a.turns) {
	if (maxRound !== undefined && one.round > Number(maxRound)) break
	const two = byStart.get(one.start)
	if (two === undefined) { console.log(one.round, "absent in B"); continue }
	const x = decisionOf(one), y = decisionOf(two)
	const real = fight.turns.find((turn) => turn.start === one.start)?.lines.find((line) => line.startsWith("[Book] chosen")) ?? ""
	const tag = `${one.diverged === null ? "" : "A-div "}${two.diverged === null ? "" : "B-div"}`
	if (x.key !== y.key || x.actions !== y.actions) console.log(`T${one.round} ${tag}\n  A ${x.key} | ${x.actions}\n  B ${y.key} | ${y.actions}\n  real ${real.slice(0, 140)}`)
	else if (x.total !== y.total) console.log(`T${one.round} ${tag} same decision, total ${x.total} -> ${y.total}`)
}
