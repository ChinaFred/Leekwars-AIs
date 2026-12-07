// Fiche 179 (hors dépôt, repris de `f183/cmp183.mjs`) : pour chaque combat joué par les commits donnés et chaque poireau invocateur des nôtres
// (une puce d'invocation à son équipement), rejoue tous ses tours et ceux de ses bulbes avec deux builds (`run179.mjs`) ; deux poireaux à la fois
// au plus (trois processus node avec celui-ci) ; une ligne JSON par poireau.
// usage : node cmp179.mjs <dépôt> <dossier des combats> <distA> <distB> <items.json> <commit,commit,...> [functions.json] > sortie.jsonl
import { spawn } from "node:child_process"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const [repo, fightsDir, distA, distB, items, commitsArg, costs] = process.argv.slice(2)
const commits = new Set(commitsArg.split(","))
const benchDir = join(repo, "scripts", "bench")
const { readFight } = await import(pathToFileURL(join(benchDir, "bench.mjs")).href)
const { depthsOf, entriesOf } = await import(pathToFileURL(join(benchDir, "analysis.mjs")).href)
const HERE = new URL(".", import.meta.url).pathname
const raw = JSON.parse(readFileSync(items, "utf8"))
const summonChips = new Set(Object.entries(raw.chips.chips).filter(([, chip]) => chip.effects.some((effect) => effect.id === 14)).map(([id]) => Number(id)))

function run(dist, fight, leek) {
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const job = { dist, fight: fight.file, items, entries: entriesOf(leek.name), leek: leek.id, depths, ...(costs === undefined ? {} : { costs }) }
	return new Promise((done) => {
		const child = spawn(process.execPath, ["--max-old-space-size=3072", join(HERE, "run179.mjs"), benchDir], { stdio: ["pipe", "pipe", "pipe"] })
		const out = [], err = []
		child.stdout.on("data", (chunk) => out.push(chunk))
		child.stderr.on("data", (chunk) => err.push(chunk))
		child.on("close", (code) => {
			if (code === 0) done(JSON.parse(Buffer.concat(out).toString("utf8")))
			else done({ unplayable: Buffer.concat(err).toString("utf8").trim().split("\n").slice(-3).join(" | ") })
		})
		child.stdin.end(JSON.stringify(job))
	})
}

const units = []
for (const id of readdirSync(fightsDir).filter((name) => /^\d+$/.test(name)).sort()) {
	let fight
	try { fight = readFight(id, fightsDir) } catch { continue }
	if (!commits.has(fight.version)) continue
	const data = JSON.parse(readFileSync(fight.file, "utf8")).data
	const meta = JSON.parse(readFileSync(join(fightsDir, id, "meta.json"), "utf8"))
	for (const leek of fight.leeks) {
		const chips = data.leeks.find((entry) => entry.id === leek.id)?.equipment?.chips ?? []
		if (!chips.some((chip) => summonChips.has(chip))) continue
		units.push({ id, fight, leek, test: meta.test === true })
	}
}
process.stderr.write(`${units.length} poireaux à rejouer (x2)\n`)
let next = 0, done = 0
await Promise.all(Array.from({ length: 2 }, async () => {
	while (next < units.length) {
		const { id, fight, leek, test } = units[next++]
		const t0 = Date.now()
		const a = await run(distA, fight, leek)
		const b = await run(distB, fight, leek)
		process.stdout.write(JSON.stringify({ fight: id, version: fight.version, test, leek: leek.id, name: leek.name, team: fight.leeks.length > 1, a, b }) + "\n")
		process.stderr.write(`${++done}/${units.length} ${id}/${leek.id} ${((Date.now() - t0) / 1000).toFixed(0)} s\n`)
	}
}))
