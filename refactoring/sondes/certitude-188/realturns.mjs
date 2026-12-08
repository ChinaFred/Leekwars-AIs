// Fiche 188 (d'après realturns.mjs de la 186) : ce que chaque tour d'entité a réellement fait (fight.json) : items lancés (noms), dégâts par
// cible, morts, et PV de chaque entité vivante au début du tour. Versions >= MIN (15 par défaut).
// node realturns.mjs <items.json> <dossier>... > real.jsonl (une ligne par combat : { fight, version, turns: [{ entity, round, start, items, hits, deaths, lives }] })
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const W = "/home/user/Leekwars-AIs/.claude/worktrees/wf_fd32bb94-206-1"
const { tablesFrom } = await import(pathToFileURL(join(W, "scripts/bench/items.mjs")).href)
const { createReplay, step } = await import(pathToFileURL(join(W, "scripts/bench/replay-state.mjs")).href)
const [items, ...dirs] = process.argv.slice(2)
const MIN = Number(process.env.MIN ?? 15)
const tables = tablesFrom(JSON.parse(readFileSync(items, "utf8")))
const DAMAGE = new Set([101, 108, 109, 110, 111])
const seen = new Set()
for (const dir of dirs) {
	for (const id of readdirSync(dir).filter((name) => /^\d+$/.test(name)).sort()) {
		if (seen.has(id)) continue
		const file = join(dir, id, "fight.json")
		if (!existsSync(file) || !existsSync(join(dir, id, "logs.json"))) continue
		const m = /Version : (\d+) \((\w+)\)/.exec(readFileSync(join(dir, id, "logs.json"), "utf8"))
		if (m === null || Number(m[1]) < MIN) continue
		let fight
		try { fight = JSON.parse(readFileSync(file, "utf8")) } catch { continue }
		seen.add(id)
		const replay = createReplay(fight, tables)
		const turns = []
		let current = null
		while (replay.index < replay.actions.length) {
			const actions = step(replay)
			for (const action of actions) {
				if (action[0] === 7) {
					const lives = {}
					for (const entity of replay.state.entities.values()) if (entity.alive) lives[entity.id] = entity.life
					current = { entity: action[1], round: replay.state.round, start: replay.index - actions.length, items: [], hits: {}, deaths: [], lives }
					turns.push(current)
				}
				if (current === null) continue
				if (action[0] === 12) current.items.push(tables.chipByTemplate.get(action[1])?.name ?? `chip${action[1]}`)
				if (action[0] === 16) {
					const me = replay.state.entities.get(current.entity)
					current.items.push(tables.weaponById.get(me?.weapon)?.name ?? "weapon")
				}
				if (DAMAGE.has(action[0])) current.hits[action[1]] = (current.hits[action[1]] ?? 0) + action[2]
				if (action[0] === 5) current.deaths.push(action[1])
			}
		}
		process.stdout.write(JSON.stringify({ fight: id, version: Number(m[1]), turns }) + "\n")
	}
}
