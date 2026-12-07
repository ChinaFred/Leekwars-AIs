// Banc de la fiche 176 (hors dépôt) : mêmes fonctions que `scripts/bench/bench.mjs` (combats d'une version jouée, auto-validation par le
// build du commit qui a joué, comparaison avant / après sur les états validés), avec en plus, pour chaque tour validé, les lignes du plan
// non retenu et du danger de la case (copie `run-fight.mjs` de ce dossier).
//   node bench176.mjs <dépôt> <version jouée> <dist avant> <dist après> <cache> <sortie.jsonl> [processus]
import { spawn } from "node:child_process"
import { writeFileSync, appendFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
const [repo, played, beforeDir, afterDir, cache, out, jobsArg] = process.argv.slice(2)
const JOBS = Number(jobsArg ?? 3)
const HERE = dirname(fileURLToPath(import.meta.url))
const bench = await import(pathToFileURL(join(repo, "scripts/bench/bench.mjs")).href)
const analysis = await import(pathToFileURL(join(repo, "scripts/bench/analysis.mjs")).href)
const items = join(cache, "items.json")

function replay(build, fight, leek) {
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id)
		.map((turn) => [turn.start, analysis.depthsOf(turn.lines)]))
	const job = { dist: build.dist, fight: fight.file, items, entries: analysis.entriesOf(leek.name), leek: leek.id, depths }
	return new Promise((done) => {
		const child = spawn(process.execPath, [join(HERE, "run-fight.mjs")], { stdio: ["pipe", "pipe", "pipe"] })
		const chunks = [], err = []
		child.stdout.on("data", (chunk) => chunks.push(chunk))
		child.stderr.on("data", (chunk) => err.push(chunk))
		child.on("close", (code) => {
			if (code === 0) done(JSON.parse(Buffer.concat(chunks).toString("utf8")))
			else done({ unplayable: `rejeu interrompu : ${Buffer.concat(err).toString("utf8").trim().split("\n").pop()}` })
		})
		child.stdin.end(JSON.stringify(job))
	})
}
async function pool(tasks) {
	let next = 0
	await Promise.all(Array.from({ length: Math.min(JOBS, tasks.length) }, async () => {
		while (next < tasks.length) await tasks[next++]()
	}))
}

const fights = []
const skipped = {}
for (const id of bench.fightIds()) {
	const fight = bench.readFight(id)
	if (fight.version !== played) continue
	const build = bench.buildOf(fight.version, cache)
	if (build.unplayable !== undefined) { skipped[build.unplayable] = (skipped[build.unplayable] ?? 0) + 1; continue }
	fights.push({ ...fight, played: build })
}
const before = { label: "avant", dist: beforeDir }, after = { label: "après", dist: afterDir }
writeFileSync(out, JSON.stringify({ kind: "head", played, fights: fights.length, skipped }) + "\n")
const pick = (turn) => turn === undefined ? null : {
	chosen: turn.lines.find((line) => line.startsWith("[Book] chosen")) ?? null,
	unchosen: turn.lines.find((line) => line.startsWith("[Book] unchosen")) ?? null,
	danger: turn.lines.find((line) => line.startsWith("[Book] danger by enemy")) ?? null,
	beam: turn.lines.find((line) => line.startsWith("[Book] beam")) ?? null,
	calls: turn.calls, diverged: turn.diverged
}
const units = fights.flatMap((fight) => fight.leeks.map((leek) => ({ fight, leek })))
let done = 0
await pool(units.map((unit) => async () => {
	const origin = await replay(unit.fight.played, unit.fight, unit.leek)
	const reals = unit.fight.turns.filter((turn) => turn.entity === unit.leek.id)
	const valid = []
	let afterExcluded = false
	const excluded = []
	for (const real of reals) {
		const cause = origin.unplayable !== undefined ? `non rejouable : ${origin.unplayable}`
			: analysis.judge(real, origin.turns.find((turn) => turn.start === real.start), afterExcluded)
		if (cause === null) { valid.push(real.start); continue }
		afterExcluded = true
		excluded.push(cause)
	}
	const row = { kind: "unit", fight: unit.fight.id, leek: unit.leek.name, turns: reals.length, valid: valid.length, excluded }
	if (origin.unplayable === undefined) {
		const a = await replay(before, unit.fight, unit.leek)
		const b = await replay(after, unit.fight, unit.leek)
		if (a.unplayable !== undefined || b.unplayable !== undefined) row.unplayable = a.unplayable ?? b.unplayable
		else {
			// Tours des bulbes (ni validés ni comparés par le banc) : même état de départ reconstruit, décision avant / après.
			const strip = (line) => (/\[(\d+>\d+ .*?) dmg /.exec(line ?? "")?.[1] ?? `(${line === null ? "sans plan" : "?"})`)
				.replace(/ bulb -?[\d.]+ \([^)]*\)/g, "").replace(/(ally (?:heal|boost):\S+) -?[\d.]+/g, "$1")
			const afterBulbs = new Map(b.bulbs.map((turn) => [turn.start, turn]))
			const leekDiverged = (run, start) => run.turns.some((turn) => turn.start < start && turn.diverged !== null)
				|| run.bulbs.some((turn) => turn.start < start && turn.diverged !== null)
			row.bulbs = a.bulbs.filter((turn) => turn.causes === 0 && afterBulbs.get(turn.start)?.causes === 0).map((turn) => {
				const other = afterBulbs.get(turn.start)
				return { round: turn.round, entity: turn.entity, faithful: !leekDiverged(a, turn.start) && !leekDiverged(b, turn.start),
					changed: strip(turn.chosen) !== strip(other.chosen) || turn.calls.join(" ") !== other.calls.join(" "), a: turn.chosen, b: other.chosen }
			})
			// Tours comparés : validés (banc), et aussi, marqués non validés, ceux dont l'état de départ est certain dans les deux rejeux.
			const validSet = new Set(valid)
			const sure = (run) => new Set(run.turns.filter((turn) => turn.causes.length === 0 && turn.error === null).map((turn) => turn.start))
			const sureA = sure(a), sureB = sure(b)
			const starts = reals.map((real) => real.start).filter((start) => validSet.has(start) || (sureA.has(start) && sureB.has(start)))
			row.rows = analysis.compareRuns(starts, a, b).map((cmp) => ({
				...cmp, valid: validSet.has(cmp.start), a: pick(a.turns.find((turn) => turn.start === cmp.start)), b: pick(b.turns.find((turn) => turn.start === cmp.start)),
				real: (unit.fight.turns.find((turn) => turn.start === cmp.start)?.lines ?? []).find((line) => line.startsWith("[Book] chosen")) ?? null
			}))
		}
	}
	appendFileSync(out, JSON.stringify(row) + "\n")
	done++
	if (done % 20 === 0) process.stderr.write(`${done}/${units.length}\n`)
}))
process.stderr.write(`fini ${done}/${units.length}\n`)
