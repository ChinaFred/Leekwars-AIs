// Banc de la fiche 180 (hors dépôt), d'après refactoring/sondes/survie-178/bench178.mjs : combats d'une version jouée, auto-validation par
// le build du commit qui a joué, puis rejeu de chaque poireau avec plusieurs builds (le premier est la référence).
//   node bench180.mjs <version jouée> <sortie.jsonl> <processus> <nom>=<dist> [...] [--test|--ranked] [--fights a,b] [--costs] [--novalid]
//   --costs : builds instrumentés (banc de coût), compteur modélisé, `System` posé (coupures par le budget modélisé).
import { spawn } from "node:child_process"
import { writeFileSync, appendFileSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const REPO = "/home/user/Leekwars-AIs/.claude/worktrees/wf_d0ec223c-ac2-1"
const HERE = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f119/bench"
const CACHE = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f177/bcache"
const args = process.argv.slice(2)
const flag = (name) => { const i = args.indexOf(name); if (i < 0) return undefined; const v = args[i + 1]; args.splice(i, 2); return v }
const has = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true }
const onlyTest = has("--test"), onlyRanked = has("--ranked"), costs = has("--costs"), novalid = has("--novalid")
const fightsArg = flag("--fights")
const leekArg = flag("--leek")
const [played, out, jobsArg, ...sideArgs] = args
const JOBS = Number(jobsArg)
const sides = sideArgs.map((arg) => { const [label, dist] = arg.split("="); return { label, dist } })
const bench = await import(pathToFileURL(join(REPO, "scripts/bench/bench.mjs")).href)
const analysis = await import(pathToFileURL(join(REPO, "scripts/bench/analysis.mjs")).href)
const items = join(CACHE, "items.json")
const costsFile = join(CACHE, "functions.json")
const index = new Map(JSON.parse(readFileSync(process.env.INDEX ?? join(HERE, "index.json"), "utf8")).map((f) => [f.id, f]))

function replay(build, fight, leek, withCosts) {
	const job = { dist: build.dist, fight: fight.file, items, entries: analysis.entriesOf(leek.name), leek: leek.id, ...(withCosts ? { costs: costsFile } : {}) }
	return new Promise((done) => {
		const child = spawn(process.execPath, ["--max-old-space-size=3000", join(HERE, process.env.RUNNER ?? "run-fight.mjs")], { stdio: ["pipe", "pipe", "pipe"] })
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
const wanted = fightsArg?.split(",") ?? [...index.values()].filter((f) => f.version === played && (!onlyTest || f.test) && (!onlyRanked || !f.test)).map((f) => f.id)
for (const id of wanted) {
	const fight = bench.readFight(id)
	if (fight.version !== played) continue
	const build = bench.buildOf(fight.version, CACHE)
	if (build.unplayable !== undefined) continue
	fights.push({ ...fight, played: build, test: index.get(String(id))?.test === true })
}
writeFileSync(out, JSON.stringify({ kind: "head", played, fights: fights.length, sides: sides.map((s) => s.label), costs }) + "\n")
const pickLines = (turn) => turn === undefined ? null : {
	chosen: turn.lines.find((line) => line.startsWith("[Book] chosen")) ?? null,
	beam: turn.lines.find((line) => line.startsWith("[Book] beam")) ?? null,
	profile: turn.lines.find((line) => line.startsWith("[Book] profile")) ?? null,
	plan: turn.lines.find((line) => line.startsWith("[Book] planning ops")) ?? null,
	book: turn.lines.find((line) => line.startsWith("[Book] ops")) ?? null,
	operations: turn.lines.find((line) => line.startsWith("Operations:")) ?? null,
	bulbOps: turn.lines.find((line) => line.startsWith("[Bulb] #")) ?? null,
	cuts: turn.lines.filter((line) => line.startsWith("COUPURE")).map((line) => line.slice(0, 90)),
	ops: turn.ops ?? null, calls: turn.calls, diverged: turn.diverged, error: turn.error, hook: turn.hook ?? null
}
const units = fights.flatMap((fight) => fight.leeks.filter((leek) => leekArg === undefined || leek.name === leekArg).map((leek) => ({ fight, leek })))
let done = 0
await pool(units.map((unit) => async () => {
	const reals = unit.fight.turns.filter((turn) => turn.entity === unit.leek.id)
	const valid = []
	const excluded = []
	if (!novalid) {
		const origin = await replay(unit.fight.played, unit.fight, unit.leek, false)
		let afterExcluded = false
		for (const real of reals) {
			const cause = origin.unplayable !== undefined ? `non rejouable : ${origin.unplayable}`
				: analysis.judge(real, origin.turns.find((turn) => turn.start === real.start), afterExcluded)
			if (cause === null) { valid.push(real.start); continue }
			afterExcluded = true
			excluded.push(cause)
		}
	}
	const row = { kind: "unit", fight: unit.fight.id, test: unit.fight.test, team: unit.fight.leeks.length > 1, leek: unit.leek.name, turns: reals.length, valid: valid.length, excluded }
	const runs = []
	for (const side of sides) runs.push(await replay(side, unit.fight, unit.leek, costs))
	const broken = runs.find((run) => run.unplayable !== undefined)
	if (broken !== undefined) row.unplayable = broken.unplayable
	else {
		const validSet = new Set(valid)
		const divergedBefore = (run, start) => run.turns.some((turn) => turn.start < start && turn.diverged !== null)
		row.rows = reals.map((real) => real.start).map((start) => {
			const real = unit.fight.turns.find((turn) => turn.start === start)
			const sure = runs.every((run) => { const t = run.turns.find((x) => x.start === start); return t !== undefined && t.causes.length === 0 && t.error === null })
			return {
				start, round: real.round, valid: validSet.has(start), sure,
				real: (real.lines ?? []).find((line) => line.startsWith("[Book] chosen")) ?? null,
				sides: runs.map((run) => {
					const turn = run.turns.find((t) => t.start === start)
					return turn === undefined ? null : { ...pickLines(turn), ...analysis.decisionOf(turn), faithful: !divergedBefore(run, start) }
				})
			}
		})
		const anyDiverged = (run, start) => run.turns.some((turn) => turn.start < start && turn.diverged !== null) || run.bulbs.some((turn) => turn.start < start && turn.diverged !== null)
		const bulbStarts = runs[0].bulbs.map((turn) => turn.start)
		row.bulbs = bulbStarts.map((start) => {
			const first = runs[0].bulbs.find((b) => b.start === start)
			return {
				start, round: first.round, entity: first.entity, sure: runs.every((run) => run.bulbs.find((b) => b.start === start)?.causes.length === 0),
				sides: runs.map((run) => { const b = run.bulbs.find((x) => x.start === start); return b === undefined ? null : { ...pickLines(b), faithful: !anyDiverged(run, start) } })
			}
		})
	}
	appendFileSync(out, JSON.stringify(row) + "\n")
	done++
	process.stderr.write(`${done}/${units.length} ${unit.fight.id} ${unit.leek.name}\n`)
}))
process.stderr.write(`fini ${done}/${units.length}\n`)
