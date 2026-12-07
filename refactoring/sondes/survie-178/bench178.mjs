// Banc de la fiche 178 (hors dépôt), d'après refactoring/sondes/vie-simulee/bench176.mjs : combats d'une version jouée, auto-validation
// par le build du commit qui a joué, puis rejeu de chaque poireau avec plusieurs builds (le premier est la référence).
//   node bench178.mjs <version jouée> <sortie.jsonl> <processus> <nom>=<dist> [<nom>=<dist>...] [--test|--ranked] [--fights a,b]
import { spawn } from "node:child_process"
import { writeFileSync, appendFileSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const REPO = "/home/user/Leekwars-AIs/.claude/worktrees/wf_e5cd770d-5f6-1"
const HERE = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f178"
const CACHE = join(HERE, "bcache")
const args = process.argv.slice(2)
const flag = (name) => { const i = args.indexOf(name); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v }
const onlyTest = args.includes("--test"), onlyRanked = args.includes("--ranked")
const fightsArg = flag("--fights")
const [played, out, jobsArg, ...sideArgs] = args.filter((a) => a !== "--test" && a !== "--ranked")
const JOBS = Number(jobsArg)
const sides = sideArgs.map((arg) => { const [label, dist] = arg.split("="); return { label, dist } })
const bench = await import(pathToFileURL(join(REPO, "scripts/bench/bench.mjs")).href)
const analysis = await import(pathToFileURL(join(REPO, "scripts/bench/analysis.mjs")).href)
const items = join(CACHE, "items.json")
const index = new Map(JSON.parse(readFileSync(join(HERE, "index.json"), "utf8")).map((f) => [f.id, f]))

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
const wanted = fightsArg?.split(",") ?? [...index.values()].filter((f) => f.version === played && (!onlyTest || f.test) && (!onlyRanked || !f.test)).map((f) => f.id)
for (const id of wanted) {
	const fight = bench.readFight(id)
	if (fight.version !== played) continue
	const build = bench.buildOf(fight.version, CACHE)
	if (build.unplayable !== undefined) { skipped[build.unplayable] = (skipped[build.unplayable] ?? 0) + 1; continue }
	fights.push({ ...fight, played: build, test: index.get(String(id))?.test === true })
}
writeFileSync(out, JSON.stringify({ kind: "head", played, fights: fights.length, sides: sides.map((s) => s.label), skipped }) + "\n")
const pick = (turn) => turn === undefined ? null : {
	chosen: turn.lines.find((line) => line.startsWith("[Book] chosen")) ?? null,
	unchosen: turn.lines.find((line) => line.startsWith("[Book] unchosen")) ?? null,
	beam: turn.lines.find((line) => line.startsWith("[Book] beam")) ?? null,
	calls: turn.calls, diverged: turn.diverged, error: turn.error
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
	const row = { kind: "unit", fight: unit.fight.id, test: unit.fight.test, team: unit.fight.leeks.length > 1, leek: unit.leek.name, turns: reals.length, valid: valid.length, excluded }
	if (origin.unplayable === undefined) {
		const runs = []
		for (const side of sides) runs.push(await replay(side, unit.fight, unit.leek))
		const broken = runs.find((run) => run.unplayable !== undefined)
		if (broken !== undefined) row.unplayable = broken.unplayable
		else {
			const validSet = new Set(valid)
			const sure = (run) => new Set(run.turns.filter((turn) => turn.causes.length === 0 && turn.error === null).map((turn) => turn.start))
			const sures = runs.map(sure)
			const starts = reals.map((real) => real.start).filter((start) => validSet.has(start) || sures.every((set) => set.has(start)))
			const divergedBefore = (run, start) => run.turns.some((turn) => turn.start < start && turn.diverged !== null)
			row.rows = starts.map((start) => {
				const real = unit.fight.turns.find((turn) => turn.start === start)
				return {
					start, round: real.round, valid: validSet.has(start),
					real: (real.lines ?? []).find((line) => line.startsWith("[Book] chosen")) ?? null,
					sides: runs.map((run) => {
						const turn = run.turns.find((t) => t.start === start)
						return turn === undefined ? null : { ...pick(turn), ...analysis.decisionOf(turn), faithful: !divergedBefore(run, start) }
					})
				}
			})
			// Tours des bulbes : état de départ certain dans tous les rejeux.
			const bulbStarts = runs[0].bulbs.filter((turn) => turn.causes === 0 && runs.every((run) => run.bulbs.find((b) => b.start === turn.start)?.causes === 0)).map((turn) => turn.start)
			const anyDiverged = (run, start) => run.turns.some((turn) => turn.start < start && turn.diverged !== null) || run.bulbs.some((turn) => turn.start < start && turn.diverged !== null)
			row.bulbs = bulbStarts.map((start) => {
				const first = runs[0].bulbs.find((b) => b.start === start)
				return {
					start, round: first.round, entity: first.entity,
					sides: runs.map((run) => { const b = run.bulbs.find((x) => x.start === start); return { chosen: b.chosen, calls: b.calls, faithful: !anyDiverged(run, start) } })
				}
			})
		}
	}
	appendFileSync(out, JSON.stringify(row) + "\n")
	done++
	if (done % 10 === 0) process.stderr.write(`${done}/${units.length}\n`)
}))
process.stderr.write(`fini ${done}/${units.length}\n`)
