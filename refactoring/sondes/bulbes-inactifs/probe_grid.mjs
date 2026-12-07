// node probe.mjs <dist> <fightDir> <leekName> <touch.json|-> : rejoue un combat (poireau + ses bulbes) et, à chaque tour de bulbe, les variantes du livre.
import { readFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const REPO = "/home/user/Leekwars-AIs"
const [dist, H, name, touchFile] = process.argv.slice(2)
const analysis = await import(pathToFileURL(join(REPO, "scripts/bench/analysis.mjs")).href)
const { tablesFrom } = await import(pathToFileURL(join(REPO, "scripts/bench/items.mjs")).href)
const { causesOf, createReplay, nextTurn } = await import(pathToFileURL(join(REPO, "scripts/bench/replay-state.mjs")).href)
const { installWorld } = await import(pathToFileURL(join(REPO, "scripts/bench/world.mjs")).href)
const fight = JSON.parse(readFileSync(join(H, "fight.json"), "utf8"))
const logs = JSON.parse(readFileSync(join(H, "logs.json"), "utf8"))
const meta = JSON.parse(readFileSync(join(H, "meta.json"), "utf8"))
const leek = fight.data.leeks.find((l) => l.name === name && !l.summon).id
const jt = analysis.journalTurns(fight, logs[String(meta.farmer_id)], meta.farmer_id)
const depthsBy = Object.fromEntries(jt.filter((t) => t.entity === leek).map((t) => [t.start, analysis.depthsOf(t.lines)]))
const realBy = new Map(jt.map((t) => [`${t.start}`, t]))
const touch = touchFile && touchFile !== "-" && existsSync(touchFile) ? JSON.parse(readFileSync(touchFile, "utf8")) : {}
const A = { ap: 0.4, pr: 1, of: 1.3 }, K = { fa: 0.2, no: 0.5, fo: 1 }, SV = { im: 1, te: 0.5 }
const COMBOS = [["ap", "fa", "im"], ["ap", "fa", "te"], ["pr", "fa", "im"], ["pr", "no", "im"], ["pr", "no", "te"], ["of", "no", "im"], ["of", "no", "te"], ["of", "fo", "te"]]
const VARIANTS = []
for (const [a, k, sv] of COMBOS) for (const f of [0.5, 0.05]) VARIANTS.push({ name: `${a}-${k}-${sv}-${f === 0.5 ? "f50" : "f05"}`, fraction: f, weights: { attack: A[a], kill: K[k], survival: SV[sv] } })
let round = 0
globalThis.__bulbProbe = { variants: VARIANTS, touchTarget: (id, turn) => touch[`${turn}:${id}`] ?? null }
const replay = createReplay(fight, tablesFrom(JSON.parse(readFileSync(join(REPO, "node_modules/.cache/kassbi/bench/items.json"), "utf8"))))
let lines = []
let searches = 0
let depths = []
const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
const load = (path) => import(pathToFileURL(join(dist, path)).href)
const budget = await load("Classes/Plannification/BookBudget.js").catch(() => null)
if (typeof budget?.BookBudget?.prototype?.deepenOk === "function") budget.BookBudget.prototype.deepenOk = () => depths[searches] !== false
let turn
for (const entry of [`${name}_Book`, ...analysis.entriesOf(name)]) {
	try { ({ turn } = await load(`Main/${entry}.js`)); break } catch (e) { if (e.code !== "ERR_MODULE_NOT_FOUND") throw e }
}
const out = []
for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
	const ai = now.entity === leek ? turn : world.bulbAIs.get(now.entity)
	if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
	lines = []; searches = 0; depths = depthsBy[now.start] ?? []
	let error = null
	const t0 = Date.now()
	const played = world.play(now.entity, () => { try { ai() } catch (thrown) { error = String(thrown?.stack ?? thrown).split("\n").slice(0, 3).join(" | ") } })
	const ms = Date.now() - t0
	const real = realBy.get(`${now.start}`)
	if (now.entity === leek) {
		const rc = real?.lines.filter((l) => l.startsWith("[Book] chosen")).at(-1) ?? null
		const pc = lines.filter((l) => l.startsWith("[Book] chosen")).at(-1) ?? null
		process.stdout.write(JSON.stringify({ leek: true, round: now.round, start: now.start, same: rc === pc, diverged: played.diverged, ms, error }) + "\n")
		continue
	}
	// segments
	const seg = { base: [] }
	let cur = "base"
	for (const l of lines) {
		const m = /^@@VAR (\S+) (begin|end \d+|error.*)$/.exec(l)
		if (m) { if (m[2] === "begin") { cur = m[1]; seg[cur] = [] } else if (m[2].startsWith("end")) { (seg[m[1]] ??= []).push("MS " + m[2].slice(4)); cur = "post" } else seg[m[1]]?.push("ERROR " + m[2]); continue }
		if (l.startsWith("@@BASE")) { seg.probe = [l]; continue }
		;(seg[cur] ??= []).push(l)
	}
	const pick = (ls) => ({ units: (ls ?? []).filter((l) => l.startsWith("[Book] profile")).map((l) => Number(/(\d+) work units/.exec(l)?.[1] ?? 0)).reduce((a, b) => a + b, 0), ms: Number((ls ?? []).find((l) => l.startsWith("MS "))?.slice(3) ?? -1), obj: (ls ?? []).find((l) => l.startsWith("[Team] objective")) ?? null, chosen: (ls ?? []).filter((l) => l.startsWith("[Book] chosen")).at(-1) ?? null, unchosen: (ls ?? []).filter((l) => l.startsWith("[Book] unchosen")).at(-1) ?? null, cut: (ls ?? []).filter((l) => /SEARCH CUT|COUPURE/.test(l)).length, err: (ls ?? []).filter((l) => l.startsWith("ERROR")).join(" ") || undefined })
	const rec = { bulb: true, entity: now.entity, round: now.round, start: now.start, ms, error, calls: played.calls, diverged: played.diverged,
		realChosen: real?.lines.filter((l) => l.startsWith("[Book] chosen")).at(-1) ?? null,
		realObj: real?.lines.find((l) => l.startsWith("[Team] objective")) ?? null,
		obj: lines.find((l) => l.startsWith("[Team] objective")) ?? null,
		probe: seg.probe?.[0] ?? null, base: pick(seg.base), v: {} }
	for (const v of VARIANTS) rec.v[v.name] = pick(seg[v.name])
	process.stdout.write(JSON.stringify(rec) + "\n")
}
