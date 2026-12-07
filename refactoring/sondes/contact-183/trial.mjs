// node trial.mjs <dépôt> <dossier des combats> <id> <dist> <items> [costs] : job JSON de run183.mjs pour GrosPoivreau.
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const [repo, fightsDir, id, dist, items, costs] = process.argv.slice(2)
const benchDir = join(repo, "scripts", "bench")
const { readFight } = await import(pathToFileURL(join(benchDir, "bench.mjs")).href)
const { depthsOf, entriesOf } = await import(pathToFileURL(join(benchDir, "analysis.mjs")).href)
const fight = readFight(id, fightsDir)
const leek = fight.leeks.find((l) => l.name === "GrosPoivreau")
const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
process.stdout.write(JSON.stringify({ dist, fight: fight.file, items, entries: entriesOf(leek.name), leek: leek.id, depths, ...(costs ? { costs } : {}) }))
