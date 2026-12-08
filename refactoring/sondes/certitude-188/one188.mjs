// Fiche 188 (copie de f186/one186.mjs, dépôt du worktree de la fiche). Rejoue un poireau (run186.mjs) avec un build : node one186.mjs <dist> <dossier des combats> <combat> <nom> [start] [regex] > sortie.json
// Avec start : imprime sur stderr les lignes du tour d'indice start (filtrées par regex).
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const W = "/home/user/Leekwars-AIs/.claude/worktrees/wf_fd32bb94-206-1"
const F = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f185"
const HERE = new URL(".", import.meta.url).pathname
const [dist, root, id, name, start, re] = process.argv.slice(2)
const { readFight } = await import(pathToFileURL(join(W, "scripts/bench/bench.mjs")).href)
const { entriesOf } = await import(pathToFileURL(join(W, "scripts/bench/analysis.mjs")).href)
const fight = readFight(id, root)
const leek = fight.leeks.find((entry) => entry.name === name)
const job = { dist, fight: fight.file, items: `${F}/bcache/items.json`, costs: `${F}/bcache/functions.json`, entries: entriesOf(name), leek: leek.id, bench: join(W, "scripts/bench") }
const out = spawnSync(process.execPath, ["--max-old-space-size=2500", join(HERE, "run186.mjs")], {
	input: JSON.stringify(job), env: { ...process.env, DUMP_START: start ?? "", DUMP_RE: re ?? "." }, maxBuffer: 1 << 30
})
process.stderr.write(out.stderr.toString())
process.stdout.write(out.stdout.toString())
