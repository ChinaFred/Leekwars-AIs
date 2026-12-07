// Combats d'une version, par composition : node fights-of.mjs <version> [kassbi-team|team|solo|test|ranked]
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
const REPO = "/home/user/Leekwars-AIs/.claude/worktrees/wf_6128c334-f81-1"
const bench = await import(pathToFileURL(`${REPO}/scripts/bench/bench.mjs`).href)
const index = JSON.parse(readFileSync(new URL("./index.json", import.meta.url), "utf8"))
const [version, kind] = process.argv.slice(2)
const out = []
for (const f of index.filter((f) => f.version === version)) {
	const fight = bench.readFight(f.id)
	const names = fight.leeks.map((l) => l.name)
	const team = names.length > 1
	const ok = kind === undefined || (kind === "kassbi-team" && team && names.includes("Kassbi")) || (kind === "team" && team) || (kind === "solo" && !team) ||
		(kind === "test" && f.test) || (kind === "ranked" && !f.test)
	if (ok) out.push({ id: f.id, names: names.join("+"), test: f.test, turns: fight.turns.filter((t) => fight.leeks.some((l) => l.id === t.entity)).length })
}
for (const f of out) console.error(`${f.id} ${f.names} ${f.test ? "test" : "classé"} ${f.turns}`)
console.log(out.map((f) => f.id).join(","))
