// Rejoue UN poireau d'UN combat jusqu'au tour `round` avec un build, compare les tours d'avant au journal réel, rend les lignes du tour visé.
//   node probe.mjs <dist> <fightId> <nom> <round> [fixtures]     (F180_FROM : tour d'activation d'un build hybride, défaut round)
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const REPO = "/home/user/Leekwars-AIs/.claude/worktrees/wf_d0ec223c-ac2-1"
const imp = (p) => import(pathToFileURL(join(REPO, p)).href)
const [dist, fid, name, roundArg, root] = process.argv.slice(2)
const round = Number(roundArg)
globalThis.__F177_FROM = process.env.F177_FROM === undefined ? round : Number(process.env.F177_FROM)
const bench = await imp("scripts/bench/bench.mjs"), analysis = await imp("scripts/bench/analysis.mjs")
const { tablesFrom } = await imp("scripts/bench/items.mjs")
const { createReplay, nextTurn, causesOf } = await imp("scripts/bench/replay-state.mjs")
const { installWorld } = await imp("scripts/bench/world.mjs")
const fight = root === undefined ? bench.readFight(fid) : bench.readFight(fid, root)
const leek = fight.leeks.find((l) => l.name === name)
const items = process.env.ITEMS ?? "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f177/bcache/items.json"
const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), tablesFrom(JSON.parse(readFileSync(items, "utf8"))))
let lines = []
const world = installWorld(replay, (text) => { lines.push(text) }, null)
const load = (p) => import(pathToFileURL(join(dist, p)).href)
let turn
for (const entry of analysis.entriesOf(leek.name)) { try { ({ turn } = await load(`Main/${entry}.js`)) } catch (e) { if (e.code === "ERR_MODULE_NOT_FOUND") continue; throw e } break }
const W = Number(process.env.WIDTH ?? 400)
let dumps = []
const short = (step) => step === undefined ? "-" : `${step.key.slice(0, 60)} s${step.score.toFixed(1)}`
if (process.env.DUMP) globalThis.__F180_dump = (k, beam, next) => {
	const firsts = new Set(next.map((node) => node.steps[0]?.key))
	dumps.push(`level ${k + 1}: next ${next.length} (${firsts.size} tours 1) ; gardés ` + beam.map((node) => `${node.score.toFixed(1)} [${node.steps.map(short).join(" / ")}]`).join(" ; "))
}
const out = (s) => process.stdout.write(s + "\n")
const KEEP = new RegExp(process.env.KEEP ?? "^\\[Book\\] (chosen|unchosen|beam|profile)|SEARCH CUT|^\\[EnemyMemory\\] (losses|.*stance)|^CALLS")
for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
	if (now.round > round) break
	const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
	if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
	lines = []
	dumps = []
	globalThis.__F180_children = 0
	const causes = causesOf(replay.state)
	let error = null
	const seen119 = new Map()
	globalThis.__dbg119 = process.env.DBG && now.round === round && now.entity === leek.id ? (o) => { const key = JSON.stringify([o.combo, o.target]); if (!seen119.has(key)) seen119.set(key, o) } : undefined
	const played = world.play(now.entity, () => { try { ai() } catch (e) { error = String(e?.stack ?? e).split("\n").slice(0, 3).join(" | ") } })
	if (now.entity !== leek.id) continue
	const real = fight.turns.find((x) => x.start === now.start)?.lines ?? []
	const rc = real.find((l) => l.startsWith("[Book] chosen")) ?? null
	const pc = lines.find((l) => l.startsWith("[Book] chosen")) ?? null
	const strip = (l) => (l ?? "-").replace(/ kills/g, "")
	const mem = (ls) => ls.filter((l) => /^\[EnemyMemory\] .*stance/.test(l)).join(" ")
	if (now.round < round) { out(`T${now.round} ${strip(rc) === strip(pc) ? "=" : "≠"}${mem(real) === mem(lines) ? "" : " mémoire≠"} ${causes.length ? "INCERTAIN " : ""}${error ?? ""}${(pc ?? "-").slice(15, 150)}`); continue }
	out(`T${now.round} réel : ${(rc ?? "-").slice(15, W)}${causes.length ? " INCERTAIN " + causes.join(";") : ""}${error ? " ERREUR " + error : ""}`)
	out(`  mémoire ${mem(real) === mem(lines) ? "=" : "≠"} ; enfants (S) ${globalThis.__F180_children}`)
	for (const l of lines) if (KEEP.test(l)) out("  | " + l.slice(0, W))
	for (const d of dumps) out("  # " + d.slice(0, 4000))
	out(`  | CALLS ${played.calls.join(" ")} DIVERGED ${played.diverged}`)
	for (const o of seen119.values()) out('  D ' + JSON.stringify(o))
}
