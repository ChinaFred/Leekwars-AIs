// Fiche 177 relancée sur la v40 : rejoue un poireau d'un combat comme le banc (run186.mjs, coûts modélisés) avec un build qui porte le vidage
// du faisceau final (beamdump.py), et écrit les faisceaux des tours demandés dans <sortie>.
//   node dumpturn.mjs <dist> <combat> <poireau (nom)> <tours, ex. 6,7> <sortie.jsonl>
import { spawn } from "node:child_process"
import { existsSync, rmSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const S = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad"
const W = "/home/user/Leekwars-AIs/.claude/worktrees/wf_7787a12c-ebc-1"
const DIRS = [`${S}/fights36`, `${S}/fights39`, "/home/user/Leekwars-AIs/LWGarden/Data/hq-fights"]
const [dist, id, name, turns, out] = process.argv.slice(2)
const bench = join(W, "scripts", "bench")
const { readFight } = await import(pathToFileURL(join(bench, "bench.mjs")).href)
const { entriesOf } = await import(pathToFileURL(join(bench, "analysis.mjs")).href)
const dir = DIRS.find((d) => existsSync(join(d, id, "fight.json")))
const fight = readFight(id, dir)
const leek = fight.leeks.find((l) => l.name === name || String(l.id) === name)
const job = { dist, fight: fight.file, items: `${S}/f185/bcache/items.json`, costs: `${S}/f185/bcache/functions.json`, entries: entriesOf(leek.name), leek: leek.id, bench }
rmSync(out, { force: true })
await new Promise((done) => {
	const child = spawn(process.execPath, ["--max-old-space-size=2500", join(S, "f177v40", "run186.mjs")], {
		stdio: ["pipe", "ignore", "inherit"], env: { ...process.env, BEAM_DUMP: out, BEAM_ME: String(leek.id), BEAM_TURNS: turns }
	})
	child.on("close", done)
	child.stdin.end(JSON.stringify(job))
})
console.log(`${id} ${leek.name} #${leek.id} tours ${turns} : ${out}`)
