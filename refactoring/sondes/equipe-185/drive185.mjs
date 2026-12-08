// Fiche 185, mesure : lance `meas185.mjs` pour chacun de nos poireaux de chaque combat des dossiers donnés (journal avec « Version : N »,
// N ≥ MINV), trois processus à la fois au plus ; une ligne JSON par poireau. Reprend là où un passage précédent s'est arrêté.
// node drive185.mjs <dépôt> <dist> <items.json> <sortie.jsonl> <jobs> <dossier>...
import { spawn } from "node:child_process"
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const [repo, dist, items, out, jobsArg, ...dirs] = process.argv.slice(2)
const bench = join(repo, "scripts", "bench")
const { readFight } = await import(pathToFileURL(join(bench, "bench.mjs")).href)
const { entriesOf } = await import(pathToFileURL(join(bench, "analysis.mjs")).href)
const HERE = new URL(".", import.meta.url).pathname
const MINV = Number(process.env.MINV ?? 15)
const done = new Set()
if (existsSync(out)) for (const line of readFileSync(out, "utf8").split("\n")) if (line) { const r = JSON.parse(line); done.add(`${r.fight}:${r.leek}`) }
const units = []
for (const dir of dirs) {
	for (const id of readdirSync(dir).filter((name) => /^\d+$/.test(name)).sort()) {
		const path = join(dir, id)
		if (!existsSync(join(path, "logs.json"))) continue
		const m = /Version : (\d+) \((\w+)\)/.exec(readFileSync(join(path, "logs.json"), "utf8"))
		if (m === null || Number(m[1]) < MINV) continue
		let fight
		try { fight = readFight(id, dir) } catch { continue }
		const meta = JSON.parse(readFileSync(join(path, "meta.json"), "utf8"))
		for (const leek of fight.leeks) {
			if (done.has(`${id}:${leek.id}`)) continue
			units.push({ id, version: Number(m[1]), commit: m[2], test: meta.test === true, file: fight.file, leek, team: fight.leeks.length > 1 })
		}
	}
}
process.stderr.write(`${units.length} poireaux à rejouer\n`)
function run(unit) {
	const job = { dist, fight: unit.file, items, entries: entriesOf(unit.leek.name), leek: unit.leek.id, bench }
	return new Promise((resolve) => {
		const child = spawn(process.execPath, ["--max-old-space-size=2500", join(HERE, "meas185.mjs")], { stdio: ["pipe", "pipe", "pipe"] })
		const chunks = [], err = []
		child.stdout.on("data", (chunk) => chunks.push(chunk))
		child.stderr.on("data", (chunk) => err.push(chunk))
		child.on("close", (code) => {
			if (code === 0) resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")))
			else resolve({ unplayable: Buffer.concat(err).toString("utf8").trim().split("\n").slice(-2).join(" | ") })
		})
		child.stdin.end(JSON.stringify(job))
	})
}
let next = 0, count = 0
await Promise.all(Array.from({ length: Number(jobsArg) }, async () => {
	while (next < units.length) {
		const unit = units[next++]
		const t0 = Date.now()
		const result = await run(unit)
		appendFileSync(out, JSON.stringify({ fight: unit.id, version: unit.version, commit: unit.commit, test: unit.test, team: unit.team, leek: unit.leek.id, name: unit.leek.name, result }) + "\n")
		process.stderr.write(`${++count}/${units.length} ${unit.id} ${unit.leek.name} v${unit.version} ${((Date.now() - t0) / 1000).toFixed(1)} s\n`)
	}
}))
process.stderr.write("fini\n")
