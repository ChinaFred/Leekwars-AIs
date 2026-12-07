// Prototype hors commit : copie src/, types/ et tsconfig.json du worktree, applique une variante 178, compile.
//   node variant.mjs <nom> [--hybrid]
//   M : survie multipliée du poireau ; O : règle « une fois » pour le poireau ; MB : survie multipliée du bulbe ; B : rien (référence).
//   --hybrid : avant le tour `globalThis.__F178_FROM`, comportement de la v33 (PV des tours simulés à 0,8 x exposition, cibles du livre du
//   bulbe d'avant la 325, règle de survie d'avant la 178) : la mémoire du rejeu reste celle du combat réel jusqu'au tour visé.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { join } from "node:path"
const REPO = "/home/user/Leekwars-AIs/.claude/worktrees/wf_e5cd770d-5f6-1"
const HERE = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f178"
const name = process.argv[2]
const hybrid = process.argv.includes("--hybrid")
const LEGACY = "((globalThis as any).__F178_FROM > Fight.turn)"
const ALIVE_OLD = "env.death === undefined ? undefined : state.alive ?? (step.lethal ? 1 - (step.death ?? 0) : undefined)"
const ALIVE = `const alive = ${ALIVE_OLD}`
const DEATH_OLD = "env.death === undefined ? deathCost(env.objective, excess, chance)\n\t\t: state.alive === undefined ? deathCost(env.objective, excess, chance, env.death) : 0"
const DEATH = `return ${DEATH_OLD}`
const NEW = {
	M: { alive: "env.death === undefined ? (step.lethal ? (state.alive ?? 1) * (1 - (step.death ?? 0)) : state.alive) : state.alive ?? (step.lethal ? 1 - (step.death ?? 0) : undefined)" },
	O: { alive: "state.alive ?? (step.lethal ? 1 - (step.death ?? 0) : undefined)", death: "state.alive === undefined ? deathCost(env.objective, excess, chance, env.death) : 0" },
	MB: { alive: "env.death === undefined ? undefined : step.lethal ? (state.alive ?? 1) * (1 - (step.death ?? 0)) : state.alive", death: "deathCost(env.objective, excess, chance, env.death)" },
	B: {}
}[name]
const edits = []
const pick = (oldExpr, newExpr) => hybrid ? `(${LEGACY} ? (${oldExpr}) : (${newExpr}))` : newExpr
if (NEW.alive) edits.push(["BeamNext.ts", ALIVE, `const alive = ${pick(ALIVE_OLD, NEW.alive)}`])
if (NEW.death) edits.push(["BeamFacts.ts", DEATH, `return ${pick(DEATH_OLD, NEW.death)}`])
if (hybrid) {
	edits.push(["BeamNext.ts", "env.objective.expectedLoss(step.outcome.exposed + due, step.outcome.rate)))",
		`(${LEGACY} ? 0.8 * (step.outcome.exposed + due) : env.objective.expectedLoss(step.outcome.exposed + due, step.outcome.rate))))`])
	edits.push(["../../Team/BulbTurn.ts", "const bookContext = counted.size === 0 ? context : { ...context, hitMe: (id: number) => counted.has(id) || teamTargetRule(id) }",
		`const bookContext = ${LEGACY} ? (ordered === null ? context : { ...context, hitMe: (id: number) => id === ordered || teamTargetRule(id) }) : counted.size === 0 ? context : { ...context, hitMe: (id: number) => counted.has(id) || teamTargetRule(id) }`])
}
// Marqueur du prototype : « kills » après le score d'une étape qui tue (`outcome.kills`), lu par l'analyse (mises à mort au tour joué).
edits.push(["BookJournal.ts", '${step.outcome.won ? " won" : ""}', '${step.outcome.won ? " won" : ""}${step.outcome.kills ? " kills" : ""}'])
const dir = join(HERE, `var-${name}${hybrid ? "-h" : ""}`)
rmSync(dir, { recursive: true, force: true })
mkdirSync(join(dir, "tree"), { recursive: true })
for (const part of ["src", "types", "tsconfig.json"]) cpSync(join(REPO, part), join(dir, "tree", part), { recursive: true })
for (const [file, from, to] of edits) {
	const path = join(dir, "tree", "src/Classes/Plannification", file)
	const text = readFileSync(path, "utf8")
	if (!text.includes(from)) throw new Error(`${file} : motif absent ${from.slice(0, 60)}`)
	writeFileSync(path, text.replace(from, to))
	console.log(`${name}: ${file} modifié`)
}
writeFileSync(join(dir, "package.json"), JSON.stringify({ type: "module" }))
execFileSync(process.execPath, [join(REPO, "node_modules", "typescript", "bin", "tsc"), "-p", join(dir, "tree", "tsconfig.json"), "--noEmit", "false", "--outDir", join(dir, "dist")], { stdio: "inherit" })
console.log(`${name}: ${join(dir, "dist")}`)
