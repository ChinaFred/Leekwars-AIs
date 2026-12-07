// node versions.mjs <repo> <dir> : combats par version et contexte (test ou non), avec nos poireaux.
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const [repo, dir] = process.argv.slice(2)
process.env.KASSBI_FIGHTS = dir
const { fightIds, readFight } = await import(pathToFileURL(join(repo, "scripts/bench/bench.mjs")).href)
const count = new Map()
for (const id of fightIds()) {
	let fight
	try { fight = readFight(id, dir) } catch (e) { continue }
	let test = false
	try { test = JSON.parse(readFileSync(join(dir, String(id), "meta.json"), "utf8")).test === true } catch {}
	const key = `${fight.version} ${test ? "test" : "classé"}`
	count.set(key, (count.get(key) ?? 0) + 1)
}
for (const [key, n] of [...count].sort()) process.stdout.write(`${key} ${n}\n`)
