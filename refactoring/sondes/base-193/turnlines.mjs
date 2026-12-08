// Fiche 193 : lignes du journal d'un tour d'une entité d'un combat archivé. node turnlines.mjs <dossier> <combat> <poireau> <manche> [regex]
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const W = "/home/user/Leekwars-AIs/.claude/worktrees/wf_918d3ebc-88b-1"
const { readFight } = await import(pathToFileURL(join(W, "scripts/bench/bench.mjs")).href)
const [dir, id, name, round, re] = process.argv.slice(2)
const fight = readFight(id, dir)
const leek = fight.leeks.find((entry) => entry.name === name)
const turn = fight.turns.find((t) => t.entity === leek.id && t.round === Number(round))
const pattern = new RegExp(re ?? ".")
for (const line of turn.lines) if (pattern.test(line)) console.log(line.slice(0, 300))
