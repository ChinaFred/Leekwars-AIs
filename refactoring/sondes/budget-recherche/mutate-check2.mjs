import fs from "node:fs"
import path from "node:path"
import { spawnSync } from "node:child_process"
const S = path.dirname(new URL(import.meta.url).pathname) + "/mut"
const R = "/home/user/Leekwars-AIs"
const M = [
	["Kassbi_Book selfHeal 0.5→0.4", "Main/Kassbi_Book.js", "selfHeal: 0.5, allyHeal: 0.5", "selfHeal: 0.4, allyHeal: 0.5"],
	["Kassbi_Book allyHeal 0.5→0.4", "Main/Kassbi_Book.js", "allyHeal: 0.5, allyBoost: 0.5", "allyHeal: 0.4, allyBoost: 0.5"],
	["Kassbi_Book allyBoost 0.5→0.4", "Main/Kassbi_Book.js", "allyBoost: 0.5, progress", "allyBoost: 0.4, progress"],
	["Kassbi_Book survival 1→0.5", "Main/Kassbi_Book.js", "survival: 1", "survival: 0.5"],
	["Subordinate kill 0.5→0.4", "Main/Kassbi_Subordinate.js", "attack: 1, kill: 0.5, defense: 0.5", "attack: 1, kill: 0.4, defense: 0.5"],
	["Subordinate selfHeal 0.5→0.4", "Main/Kassbi_Subordinate.js", "selfHeal: 0.5, allyHeal: 0.5", "selfHeal: 0.4, allyHeal: 0.5"],
	["BULB_BEHAVIOR boost 0.33→0.3", "Classes/Plannification/BookSummonValue.js", "boost: 0.33", "boost: 0.3"],
	["BULB_BEHAVIOR pebble 0.13→0.1", "Classes/Plannification/BookSummonValue.js", "pebble: 0.13", "pebble: 0.1"],
	["STANCE_WINDOW 5→4", "Classes/Context/EnemyBehavior.js", "STANCE_WINDOW = 5;", "STANCE_WINDOW = 4;"],
	["AllySupport CRITICAL_FACTOR 1.3→1.2", "Classes/Plannification/AllySupport.js", "CRITICAL_FACTOR = 1.3;", "CRITICAL_FACTOR = 1.2;"],
	["NEXT_TURN 0.05→0.04", "Toolbox/Budgets.js", "NEXT_TURN: 0.05,", "NEXT_TURN: 0.04,"],
	["BEAM_WIDTH 5→8", "Classes/Plannification/BookBeam.js", "export const BEAM_WIDTH = 5;", "export const BEAM_WIDTH = 8;"]
]
const files = fs.readdirSync(S + "/tests").filter((n) => n.endsWith(".test.mjs")).map((n) => "tests/" + n)
for (const [label, rel, find, repl] of M) {
	let original = null
	if (rel) {
		original = fs.readFileSync(path.join(R, "dist", rel), "utf8")
		if (!original.includes(find)) { console.log("??", label, "motif introuvable"); continue }
		fs.writeFileSync(path.join(S, "dist", rel), original.replace(find, repl))
	}
	const t0 = Date.now()
	const r = spawnSync("node", ["--test", "--test-reporter=tap", ...files], { cwd: S, encoding: "utf8", maxBuffer: 1 << 28 })
	if (rel) fs.writeFileSync(path.join(S, "dist", rel), original)
	const out = r.stdout + r.stderr
	const fails = (out.match(/^# fail (\d+)/m) ?? [])[1], pass = (out.match(/^# pass (\d+)/m) ?? [])[1]
	const names = [...out.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1]).filter((n) => !n.endsWith(".test.mjs"))
	console.log(`${r.status === 0 ? "AUCUN TEST N'ÉCHOUE" : "détecté"} | ${label} | pass=${pass} fail=${fails} | ${((Date.now() - t0) / 1000).toFixed(0)} s | ${names.slice(0, 4).join(" ; ")}`)
}
