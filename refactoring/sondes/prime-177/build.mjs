// Fiche 177 (hors dépôt, d'après la 181) : copie src/, types/ et tsconfig.json du worktree, marque « kills » dans la ligne chosen, compile hors du dépôt.
//   node build.mjs <nom> [--hybrid]
//   --hybrid : nouvelle prime seulement à partir du tour `globalThis.__F177_FROM` (ancienne avant).
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { join } from "node:path"
const REPO = "/home/user/Leekwars-AIs/.claude/worktrees/wf_02f741b0-5f5-1"
const HERE = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f177"
const name = process.argv[2]
const hybrid = process.argv.includes("--hybrid")
const core = process.argv.includes("--core")
const P = "src/Classes/Plannification/"
const edits = [[P + "BookJournal.ts", '${step.outcome.won ? " won" : ""}', '${step.outcome.won ? " won" : ""}${step.outcome.kills ? " kills" : ""}']]
// Vidage du faisceau gardé à chaque niveau : `globalThis.__F180_dump(k, beam, next)` (probe.mjs, DUMP=1).
edits.push([P + "BookBeam.ts", "\t\tbeam = selectNodes(next, places)\n", "\t\tbeam = selectNodes(next, places)\n\t\t;(globalThis as any).__F180_dump?.(k, beam, next)\n"])
// --hybrid (fiche 177) : ancienne base de la prime (dégâts du tour sur la cible tuée) avant le tour `globalThis.__F177_FROM`, la nouvelle ensuite.
if (hybrid) edits.push(
	[P + "BeamFacts.ts", "readonly support?: true }): number {\n", "readonly support?: true }, old?: number): number {\n\tif (enemy.support !== true && old !== undefined && ((globalThis as any).__F177_FROM ?? 0) > Fight.turn) return old\n"],
	[P + "BeamStep.ts", "(kills ? killBaseOf(env, p.target!) : 0) + (followKills ? killBaseOf(env, follow!.target) : 0)", "(kills ? killBaseOf(env, p.target!, first - (p.target!.regained ?? 0)) : 0) + (followKills ? killBaseOf(env, follow!.target, second - (follow!.target.regained ?? 0)) : 0)"],
	[P + "BeamExpandReads.ts", "{ killed: killBaseOf(env, target) }", "{ killed: killBaseOf(env, target, damage - eatenOf(target, damage)) }"],
	[P + "BeamFollow.ts", "killed: killBaseOf(env, target) + (blow.before >= other.life ? killBaseOf(env, other) : 0)", "killed: killBaseOf(env, target, first - (target.regained ?? 0)) + (blow.before >= other.life ? killBaseOf(env, other, second - (other.regained ?? 0)) : 0)"],
	[P + "BeamEnd.ts", "killBaseOf(env, p.target!) + (p.follow === undefined ? 0 : killBaseOf(env, p.follow.target))", "killBaseOf(env, p.target!, p.target!.life) + (p.follow === undefined ? 0 : killBaseOf(env, p.follow.target, p.follow.target.life))"],
	...(core ? [] : [
		[P + "BeamSummon.ts", "killBaseOf(env, scene.foes[turn.target]!)", "killBaseOf(env, scene.foes[turn.target]!, turn.damage - regained)"],
		[P + "BeamWalk.ts", "killBaseOf(env, enemy)", "killBaseOf(env, enemy, Math.min(enemy.life, shot))"]
	])
)
// --core (fiche 177) : la nouvelle prime sur mes seules étapes (stepOf, lectures, suite, fin du combat) ; tour simulé de mes bulbes et zones de
// progrès gardent l'ancienne base (dégâts du tour).
if (core) edits.push(
	[P + "BeamSummon.ts", "...(kills ? { killed: killBaseOf(env, scene.foes[turn.target]!) } : {})", "...(kills && regained > 0 ? { killed: turn.damage - regained } : {})"],
	[P + "BeamWalk.ts", ", kills, ...(kills ? { killed: killBaseOf(env, enemy) } : {}) })", ", kills })"]
)
const dir = join(HERE, `var-${name}${hybrid ? "-h" : ""}`)
rmSync(dir, { recursive: true, force: true })
mkdirSync(join(dir, "tree"), { recursive: true })
// --rev <commit> : sources de ce commit (git archive) ; sinon celles du worktree.
const rev = process.argv.includes("--rev") ? process.argv[process.argv.indexOf("--rev") + 1] : null
if (rev !== null) execFileSync("bash", ["-c", `git -C ${REPO} archive ${rev} src types tsconfig.json | tar -x -C ${join(dir, "tree")}`], { stdio: "inherit" })
else for (const part of ["src", "types", "tsconfig.json"]) cpSync(join(REPO, part), join(dir, "tree", part), { recursive: true })
for (const [file, from, to] of edits) {
	const path = join(dir, "tree", file)
	const text = readFileSync(path, "utf8")
	if (!text.includes(from)) throw new Error(`${file} : motif absent ${from.slice(0, 80)}`)
	writeFileSync(path, text.replace(from, to))
}
writeFileSync(join(dir, "package.json"), JSON.stringify({ type: "module" }))
execFileSync(process.execPath, [join(REPO, "node_modules", "typescript", "bin", "tsc"), "-p", join(dir, "tree", "tsconfig.json"), "--noEmit", "false", "--outDir", join(dir, "dist")], { stdio: "inherit" })
console.log(`${name}: ${join(dir, "dist")}`)
