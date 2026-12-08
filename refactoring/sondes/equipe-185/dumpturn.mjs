// Rejoue un poireau comme le banc (run185d.mjs, ops modélisées) et imprime le journal du tour d'indice <start>.
// node dumpturn.mjs <dist> <dossier des combats> <combat> <poireau> <start> [regex]
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const W = "/home/user/Leekwars-AIs/.claude/worktrees/wf_c4550fdb-0db-1"
const F = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f185"
const [dist, root, id, name, start, re] = process.argv.slice(2)
const { readFight } = await import(pathToFileURL(join(W, "scripts/bench/bench.mjs")).href)
const { entriesOf } = await import(pathToFileURL(join(W, "scripts/bench/analysis.mjs")).href)
const fight = readFight(id, root)
const leek = fight.leeks.find((entry) => entry.name === name)
const job = { dist, fight: fight.file, items: `${F}/bcache/items.json`, costs: `${F}/bcache/functions.json`, entries: entriesOf(name), leek: leek.id, bench: join(W, "scripts/bench") }
const out = spawnSync(process.execPath, ["--max-old-space-size=2500", `${F}/run185d.mjs`], { input: JSON.stringify(job), env: { ...process.env, DUMP_START: start, DUMP_RE: re ?? "." }, maxBuffer: 1 << 28 })
process.stdout.write(out.stderr.toString())
