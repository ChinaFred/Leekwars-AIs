// Fiche 185 (hors dépôt) : banc à plusieurs côtés. Pour chaque combat des dossiers (journal « Version : N », N dans VERSIONS ou combat de
// FIGHTS) et chacun de nos poireaux, rejoue tous ses tours et ceux de ses bulbes avec chaque build (`run185.mjs`), trois processus à la fois au
// plus (celui-ci compris : deux rejeux en parallèle) ; une ligne JSON par poireau. Reprend là où un passage précédent s'est arrêté.
// node bench185.mjs <dépôt> <items.json> <functions.json> <sortie.jsonl> <côté=dist,...> <dossier>...
import { spawn } from "node:child_process"
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const [repo, items, costsArg, out, sidesArg, ...dirs] = process.argv.slice(2)
const costs = costsArg === "none" ? undefined : costsArg
const sides = sidesArg.split(",").map((pair) => { const [label, dist] = pair.split("="); return { label, dist } })
const bench = join(repo, "scripts", "bench")
const { readFight } = await import(pathToFileURL(join(bench, "bench.mjs")).href)
const { entriesOf } = await import(pathToFileURL(join(bench, "analysis.mjs")).href)
const HERE = new URL(".", import.meta.url).pathname
const VERSIONS = new Set((process.env.VERSIONS ?? "").split(",").filter(Boolean).map(Number))
const FIGHTS = new Set((process.env.FIGHTS ?? "").split(",").filter(Boolean))
const JOBS = Number(process.env.JOBS ?? 2)
const done = new Set()
if (existsSync(out)) for (const line of readFileSync(out, "utf8").split("\n")) if (line) { const r = JSON.parse(line); done.add(`${r.fight}:${r.leek}`) }
const units = []
for (const dir of dirs) {
	for (const id of readdirSync(dir).filter((name) => /^\d+$/.test(name)).sort()) {
		const path = join(dir, id)
		if (!existsSync(join(path, "logs.json"))) continue
		const m = /Version : (\d+) \((\w+)\)/.exec(readFileSync(join(path, "logs.json"), "utf8"))
		if (m === null || !(VERSIONS.has(Number(m[1])) || FIGHTS.has(id))) continue
		let fight
		try { fight = readFight(id, dir) } catch { continue }
		const meta = JSON.parse(readFileSync(join(path, "meta.json"), "utf8"))
		for (const leek of fight.leeks) {
			if (done.has(`${id}:${leek.id}`)) continue
			if (process.env.LEEKS && !process.env.LEEKS.split(",").includes(leek.name)) continue
			if (process.env.TEAM === "1" && fight.leeks.length < 2) continue
			units.push({ id, version: Number(m[1]), test: meta.test === true, file: fight.file, leek, team: fight.leeks.length > 1 })
		}
	}
}
process.stderr.write(`${units.length} poireaux à rejouer x ${sides.length}\n`)
function run(dist, unit) {
	const job = { dist, fight: unit.file, items, costs, entries: entriesOf(unit.leek.name), leek: unit.leek.id, bench }
	return new Promise((resolve) => {
		const child = spawn(process.execPath, ["--max-old-space-size=2500", process.env.RUNNER ?? join(HERE, "run186.mjs")], { stdio: ["pipe", "pipe", "pipe"] })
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
await Promise.all(Array.from({ length: JOBS }, async () => {
	while (next < units.length) {
		const unit = units[next++]
		const t0 = Date.now()
		const results = {}
		for (const side of sides) results[side.label] = await run(side.dist, unit)
		appendFileSync(out, JSON.stringify({ fight: unit.id, version: unit.version, test: unit.test, team: unit.team, leek: unit.leek.id, name: unit.leek.name, sides: results }) + "\n")
		process.stderr.write(`${++count}/${units.length} ${unit.id} ${unit.leek.name} v${unit.version} ${((Date.now() - t0) / 1000).toFixed(1)} s\n`)
	}
}))
process.stderr.write("fini\n")
