// Statistiques des journaux réels : skipped, profondeur, coupures. node journal-stats.mjs <version> [test|classe]
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"
const REPO = "/home/user/Leekwars-AIs/.claude/worktrees/wf_6128c334-f81-1"
const bench = await import(pathToFileURL(`${REPO}/scripts/bench/bench.mjs`).href)
const index = JSON.parse(readFileSync(new URL("./index.json", import.meta.url), "utf8"))
const [version, kind] = process.argv.slice(2)
const stats = {}
const tally = (k, n = 1) => { stats[k] = (stats[k] ?? 0) + n }
for (const f of index.filter((f) => f.version === version && (kind === undefined || (kind === "test") === f.test))) {
	const fight = bench.readFight(f.id)
	const ours = new Set(fight.leeks.map((l) => l.id))
	for (const t of fight.turns) {
		const name = ours.has(t.entity) ? fight.leeks.find((l) => l.id === t.entity).name + (t.team ? " (eq)" : "") : "bulbe"
		for (const line of t.lines) {
			const m = /^\[Book\] profile ([^:]*): depth (\d+), (\d+) plans, (\d+) work units(.*)$/.exec(line)
			if (m) {
				tally(`${name} searches`)
				tally(`${name} depth ${m[2]}`)
				const sk = /skipped level (\d): ([^,]*)/.exec(m[5])
				if (sk) tally(`${name} skipped L${sk[1]} ${sk[2].replace(/\d+ < \d+/, "N < M")}`)
				if (/cut:/.test(m[5])) tally(`${name} cut`)
				if (ours.has(t.entity)) break
			}
		}
		for (const line of t.lines) if (/^COUPURE/.test(line)) tally(`${name} COUPURE ${line.slice(0, 40)}`)
	}
}
for (const k of Object.keys(stats).sort()) console.log(String(stats[k]).padStart(6), k)
