// Fiche 182 : compare deux builds sur TOUS les tours rejoués (validés ou non, combats d'équipe compris, tours de bulbe compris) des combats
// joués par les versions données : journal complet et actions appelées de chaque tour, égalité stricte.
// usage : KASSBI_FIGHTS=... node compare-all.mjs <dépôt> <distA> <distB> <items.json> <version,version,...> [jobs]
import { spawn } from "node:child_process"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const [repo, distA, distB, items, versionsArg, jobsArg] = process.argv.slice(2)
const versions = new Set(versionsArg.split(","))
const JOBS = Number(jobsArg ?? 2)
const benchDir = join(repo, "scripts", "bench")
const { fightIds, readFight } = await import(pathToFileURL(join(benchDir, "bench.mjs")).href)
const { depthsOf, entriesOf } = await import(pathToFileURL(join(benchDir, "analysis.mjs")).href)
const HERE = new URL(".", import.meta.url).pathname

function run(dist, fight, leek) {
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id)
		.map((turn) => [turn.start, depthsOf(turn.lines)]))
	const job = { dist, fight: fight.file, items, entries: entriesOf(leek.name), leek: leek.id, depths }
	return new Promise((done) => {
		const child = spawn(process.execPath, [join(HERE, "run-fight-all.mjs"), benchDir], { stdio: ["pipe", "pipe", "pipe"] })
		const out = [], err = []
		child.stdout.on("data", (chunk) => out.push(chunk))
		child.stderr.on("data", (chunk) => err.push(chunk))
		child.on("close", (code) => {
			if (code === 0) done(JSON.parse(Buffer.concat(out).toString("utf8")))
			else done({ unplayable: `rejeu interrompu : ${Buffer.concat(err).toString("utf8").trim().split("\n").pop()}` })
		})
		child.stdin.end(JSON.stringify(job))
	})
}

// Une erreur levée : son message seul (la pile nomme le dossier du build et des numéros de ligne, qui changent avec le découpage).
const norm = (turn) => ({ ...turn, error: turn.error === null ? null : turn.error.split(" | ")[0] })

const units = []
for (const id of fightIds()) {
	const fight = readFight(id)
	if (!versions.has(fight.version)) continue
	for (const leek of fight.leeks) units.push({ fight, leek })
}
const totals = { fights: new Set(units.map((unit) => unit.fight.id)).size, leeks: units.length, unplayable: 0, leekTurns: 0, bulbTurns: 0, errors: 0, differ: [] }
let next = 0
await Promise.all(Array.from({ length: JOBS }, async () => {
	while (next < units.length) {
		const { fight, leek } = units[next++]
		const a = await run(distA, fight, leek)
		const b = await run(distB, fight, leek)
		if (a.unplayable !== undefined || b.unplayable !== undefined) {
			totals.unplayable++
			if (JSON.stringify(a) !== JSON.stringify(b)) totals.differ.push(`${fight.id}/${leek.id} : ${a.unplayable ?? "ok"} ≠ ${b.unplayable ?? "ok"}`)
			continue
		}
		if (a.turns.length !== b.turns.length) totals.differ.push(`${fight.id}/${leek.id} : ${a.turns.length} tours ≠ ${b.turns.length}`)
		for (let i = 0; i < Math.min(a.turns.length, b.turns.length); i++) {
			const ta = norm(a.turns[i]), tb = norm(b.turns[i])
			if (ta.bulb) totals.bulbTurns++
			else totals.leekTurns++
			if (ta.error !== null) totals.errors++
			if (JSON.stringify(ta) !== JSON.stringify(tb)) {
				const line = ta.lines.findIndex((text, j) => text !== tb.lines[j])
				totals.differ.push(`${fight.id}:${ta.round} #${ta.entity}${ta.bulb ? " (bulbe)" : ""} : ligne ${line} ${JSON.stringify(ta.lines[line])} ≠ ${JSON.stringify(tb.lines[line])}`)
			}
		}
	}
}))
console.log(`combats ${totals.fights}, poireaux ${totals.leeks} (non rejouables ${totals.unplayable}), tours comparés : poireau ${totals.leekTurns}, bulbes ${totals.bulbTurns} ; tours avec erreur levée ${totals.errors}`)
console.log(`tours différents : ${totals.differ.length}`)
for (const row of totals.differ.slice(0, 400)) console.log(`  ${row}`)
