// Fiche 191 : PV de chaque entité vivante au début de chaque tour (action 7), par rejeu de l'état du banc (`replay-state.mjs`), mêmes index
// d'action que la mesure de la 185 (`meas185.mjs`). Une ligne JSON par combat : { fight, turns: [[index, entité, manche, {id: [PV, PV max]}]] }.
// node lives191.mjs <dépôt> <items.json> <liste combats.txt : "id dossier" par ligne> <sortie.jsonl>
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const [repo, items, list, out] = process.argv.slice(2)
const bench = join(repo, "scripts", "bench")
const { tablesFrom } = await import(pathToFileURL(join(bench, "items.mjs")).href)
const { createReplay, step } = await import(pathToFileURL(join(bench, "replay-state.mjs")).href)
const tables = tablesFrom(JSON.parse(readFileSync(items, "utf8")))
const lines = []
let failed = 0
for (const line of readFileSync(list, "utf8").split("\n")) {
	if (!line.trim()) continue
	const [id, dir] = line.trim().split(" ")
	try {
		const raw = JSON.parse(readFileSync(join(dir, id, "fight.json"), "utf8"))
		const replay = createReplay(raw, tables)
		const turns = []
		while (replay.index < replay.actions.length) {
			const from = replay.index
			const applied = step(replay)
			applied.forEach((action, j) => {
				if (action[0] !== 7) return
				const lives = {}
				for (const entity of replay.state.entities.values()) if (entity.alive) lives[entity.id] = [entity.life, entity.maxLife]
				turns.push([from + j, action[1], replay.state.round, lives])
			})
		}
		lines.push(JSON.stringify({ fight: id, turns }))
	} catch (error) {
		failed++
		process.stderr.write(`${id} : ${String(error?.message ?? error).slice(0, 120)}\n`)
	}
}
writeFileSync(out, lines.join("\n") + "\n")
process.stderr.write(`${lines.length} combats, ${failed} échecs\n`)
