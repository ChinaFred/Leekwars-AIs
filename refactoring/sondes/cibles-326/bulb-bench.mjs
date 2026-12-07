// Banc de la fiche 326 : rejoue A puis B (un processus à la fois) sur les poireaux qui invoquent, dans les combats des versions données ;
// garde le résultat brut de chaque rejeu dans <out>/<fight>-<leek>-<A|B>.json (repris s'il existe).
// usage : KASSBI_FIGHTS=... node bulb-bench.mjs <dépôt> <distA> <distB> <items.json> <costs.json|-> <out> <version,...>
import { spawn } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const [repo, distA, distB, items, costs, out, versionsArg] = process.argv.slice(2)
const versions = new Set(versionsArg.split(","))
const benchDir = join(repo, "scripts", "bench")
const { fightIds, readFight } = await import(pathToFileURL(join(benchDir, "bench.mjs")).href)
const { depthsOf, entriesOf } = await import(pathToFileURL(join(benchDir, "analysis.mjs")).href)
const HERE = new URL(".", import.meta.url).pathname
mkdirSync(out, { recursive: true })

function run(dist, fight, leek, file) {
	if (existsSync(file)) return Promise.resolve()
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id)
		.map((turn) => [turn.start, depthsOf(turn.lines)]))
	const job = { dist, fight: fight.file, items, entries: entriesOf(leek.name), leek: leek.id, depths, ...(costs === "-" ? {} : { costs }) }
	return new Promise((done) => {
		const child = spawn(process.execPath, ["--max-old-space-size=3072", join(HERE, "run-all-ops.mjs"), benchDir], { stdio: ["pipe", "pipe", "pipe"] })
		const chunks = [], err = []
		child.stdout.on("data", (chunk) => chunks.push(chunk))
		child.stderr.on("data", (chunk) => err.push(chunk))
		child.on("close", (code) => {
			const text = code === 0 ? Buffer.concat(chunks).toString("utf8")
				: JSON.stringify({ unplayable: `rejeu interrompu : ${Buffer.concat(err).toString("utf8").trim().split("\n").pop()}` })
			writeFileSync(file, text)
			done()
		})
		child.stdin.end(JSON.stringify(job))
	})
}

const units = []
for (const id of fightIds()) {
	const fight = readFight(id)
	if (!versions.has(fight.version)) continue
	const data = JSON.parse(readFileSync(fight.file, "utf8")).data
	for (const leek of fight.leeks) {
		if (!data.leeks.some((entry) => entry.summon === true && entry.owner === leek.id)) continue
		units.push({ fight, leek })
	}
}
process.stderr.write(`${units.length} rejeux à faire (x2)\n`)
let done = 0
for (const { fight, leek } of units) {
	const t0 = Date.now()
	await run(distA, fight, leek, join(out, `${fight.id}-${leek.id}-A.json`))
	await run(distB, fight, leek, join(out, `${fight.id}-${leek.id}-B.json`))
	process.stderr.write(`${++done}/${units.length} ${fight.id}/${leek.id} ${fight.version} ${((Date.now() - t0) / 1000).toFixed(0)} s\n`)
}
