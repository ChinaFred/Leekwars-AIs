import fs from "node:fs"
import path from "node:path"
import { spawnSync } from "node:child_process"
const S = path.dirname(new URL(import.meta.url).pathname) + "/mut"
const R = "/home/user/Leekwars-AIs"
const M = [
	["(aucune mutation)", null],
	["Kassbi_Book kill 0.5→0.4", "Main/Kassbi_Book.js", "attack: 1, kill: 0.5, defense: 0.5", "attack: 1, kill: 0.4, defense: 0.5"],
	["Kassbi_Book progress 1.25→1", "Main/Kassbi_Book.js", "progress: 1.25", "progress: 1"],
	["BULB_BEHAVIOR heal 0.48→0.4", "Classes/Plannification/BookSummonValue.js", "heal: 0.48", "heal: 0.4"],
	["STANCE_MARGIN 0.34→0.5", "Classes/Context/EnemyBehavior.js", "STANCE_MARGIN = 0.34;", "STANCE_MARGIN = 0.5;"],
	["LEADER_NAME Kassbi→Autre", "Team/TeamRoles.js", "LEADER_NAME = \"Kassbi\";", "LEADER_NAME = \"Autre\";"],
	["NODE_COST_MARGIN 0.55→1.0", "Classes/Plannification/BookBeam.js", "NODE_COST_MARGIN = 0.55;", "NODE_COST_MARGIN = 1.0;"],
	["BOOK_DEEPEN_FRACTION 0.30→0.95", "Classes/Plannification/BookBudget.js", "BOOK_DEEPEN_FRACTION = 0.30;", "BOOK_DEEPEN_FRACTION = 0.95;"],
	["REFINE_KEEP 12→20", "Classes/Plannification/BookBeam.js", "REFINE_KEEP = 12;", "REFINE_KEEP = 20;"]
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
