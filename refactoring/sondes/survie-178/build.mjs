// Compile un commit dans le cache du banc :   node build.mjs <commit>...
import { pathToFileURL } from "node:url"
const REPO = "/home/user/Leekwars-AIs/.claude/worktrees/wf_e5cd770d-5f6-1"
const CACHE = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f178/bcache"
const bench = await import(pathToFileURL(`${REPO}/scripts/bench/bench.mjs`).href)
for (const ref of process.argv.slice(2)) console.log(ref, JSON.stringify(bench.buildOf(ref, CACHE)))
