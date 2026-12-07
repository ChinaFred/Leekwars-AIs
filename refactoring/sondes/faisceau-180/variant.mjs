// Prototype hors commit (fiche 180) : copie src/, types/ et tsconfig.json du worktree, applique une variante, compile.
//   node variant.mjs <nom> [--hybrid]
//   B : référence (état de départ) ; A : diversité par tour 1 dans selectNodes ; S : étapes classées sur ce qu'elles ajoutent au nœud ;
//   AS : les deux ; D : jamais unanime s'il existe un autre tour 1 (dernière place au meilleur autre tour 1) ; DS : D et S.
//   Marqueur « kills » dans la ligne chosen (mises à mort au tour joué). Instrumentation : `globalThis.__F180` (compteurs).
//   --hybrid : A et S actifs seulement à partir du tour `globalThis.__F180_FROM` (référence avant).
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { join } from "node:path"
const REPO = "/home/user/Leekwars-AIs/.claude/worktrees/wf_6128c334-f81-1"
const HERE = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f180"
const name = process.argv[2]
const edits = []
const edits0 = edits
const hybrid = process.argv.includes("--hybrid")
const LEGACY = "((globalThis as any).__F180_FROM > Fight.turn)"
const on = (expr) => hybrid ? `(!${LEGACY} && ${expr})` : expr
const A = name.includes("A"), S = name.includes("S"), D = name.includes("D"), Wv = name.includes("W")
if (Wv) {
	// W : un enchaînement fini (aucun ennemi vivant : il ne se développe plus) ne garde qu'une copie par tour 1, la meilleure.
	edits0.push(["src/Classes/Plannification/BeamRank.ts", "export function selectNodes(nodes: BeamNode[], width: number): BeamNode[] {\n",
		`export function selectNodes(nodes: BeamNode[], width: number): BeamNode[] {
	if (${on("true")}) {
		const best = new Map<string, BeamNode>()
		const order = (a: BeamNode, b: BeamNode): number => {
			const first = a.steps[0], second = b.steps[0]
			return Number(winsFight(second)) - Number(winsFight(first)) || (winsFight(first) ? betterWin(first!, second!)
				: b.score - a.score || (first?.danger ?? 0) - (second?.danger ?? 0) || (first?.tpUsed ?? 0) - (second?.tpUsed ?? 0))
		}
		for (const node of nodes) {
			if (node.state.enemies.some((enemy) => enemy.life > 0)) continue
			const key = node.steps[0]?.key ?? ""
			const held = best.get(key)
			if (held === undefined || order(node, held) < 0) best.set(key, node)
		}
		if (best.size > 0) nodes = nodes.filter((node) => node.state.enemies.some((enemy) => enemy.life > 0) || best.get(node.steps[0]?.key ?? "") === node)
	}
`])
}
const P = "src/Classes/Plannification/"
// Vidage du faisceau gardé à chaque niveau (prototype) : `globalThis.__F180_dump(k, beam, next)`.
edits.push([P + "BookBeam.ts", "\t\tbeam = selectNodes(next, places)\n", "\t\tbeam = selectNodes(next, places)\n\t\t;(globalThis as any).__F180_dump?.(k, beam, next)\n"])
if (D) {
	// D : si les `width` meilleurs nœuds partagent tous le même tour 1, la dernière place va au meilleur nœud d'un autre tour 1.
	edits.push([P + "BeamRank.ts", "\treturn selectTop(nodes, width, (a, b) => {\n\t\tconst first = a.steps[0]",
		"\tconst cmp = (a: BeamNode, b: BeamNode): number => {\n\t\tconst first = a.steps[0]"])
	edits.push([P + "BeamRank.ts",
		"\t\t\t: b.score - a.score || (first?.danger ?? 0) - (second?.danger ?? 0) || (first?.tpUsed ?? 0) - (second?.tpUsed ?? 0))\n\t})",
		`\t\t\t: b.score - a.score || (first?.danger ?? 0) - (second?.danger ?? 0) || (first?.tpUsed ?? 0) - (second?.tpUsed ?? 0))
	}
	const top = selectTop(nodes, width, cmp)
	const lead = top[0]?.steps[0]?.key
	if (${on("true")} && top.length > 1 && top.every((node) => node.steps[0]?.key === lead)) {
		let other: BeamNode | null = null
		for (const node of nodes) if (node.steps[0]?.key !== lead && (other === null || cmp(node, other) < 0)) other = node
		if (other !== null) { top[top.length - 1] = other; top.sort(cmp) }
	}
	return top`])
}
if (A) {
	edits.push([P + "BeamRank.ts",
		"\t\t\t: b.score - a.score || (first?.danger ?? 0) - (second?.danger ?? 0) || (first?.tpUsed ?? 0) - (second?.tpUsed ?? 0))\n\t})",
		`\t\t\t: b.score - a.score || (first?.danger ?? 0) - (second?.danger ?? 0) || (first?.tpUsed ?? 0) - (second?.tpUsed ?? 0))\n\t}, ${on("true")} ? (node) => node.steps[0]?.key ?? "" : undefined)`])
}
if (S) {
	// Exporte le rang de victoire pour le prototype.
	edits.push([P + "BeamRank.ts", "function winsFight(", "export function winsFight("])
	edits.push([P + "BeamRank.ts", "function betterWin(", "export function betterWin("])
	edits.push([P + "BookBeam.ts", "import { betterPlayedStep, betterStep, scoutOf, selectNodes, selectTop } from \"./BeamRank.js\"",
		"import { betterPlayedStep, betterStep, betterWin, scoutOf, selectNodes, selectTop, winsFight } from \"./BeamRank.js\""])
	edits.push([P + "BookBeam.ts",
		`					const kept = k === 0 ? selectTop(sink, places, betterPlayedStep, playedGroupOf) : selectTop(sink, width, betterStep, supportGroupOf)
					if (k === 0) chosen = kept
					// Tour simulé 2 après un tour joué qui presse un ennemi : chaque étape notée aussi dans le monde où il garde sa distance (fiche 217).
					for (const step of keptFor(env, node, kept, k)) next.push(childOf(env, node, step, k, later))`,
		`					let kept: TurnStep[]
					if (${on("true")}) {
						const all = keptFor(env, node, sink, k)
						const kids = all.map((step, i) => ({ child: childOf(env, node, step, k, later!), step: sink[i]!, key: sink[i]!.key, group: sink[i]!.group }))
						;(globalThis as any).__F180_children = ((globalThis as any).__F180_children ?? 0) + kids.length
						const last = (x: { child: BeamNode }): TurnStep => x.child.steps[k]!
						const top = selectTop(kids, k === 0 ? places : width, (a, b) => {
							const wa = k === 0 && winsFight(last(a)), wb = k === 0 && winsFight(last(b))
							return Number(wb) - Number(wa) || (wa ? betterWin(last(a), last(b)) : b.child.score - a.child.score || betterStep(last(a), last(b)))
						}, (x) => k === 0 ? playedGroupOf(x.step) : supportGroupOf(x.step))
						kept = top.map((x) => x.step)
						if (k === 0) chosen = kept
						for (const x of top) next.push(x.child)
					} else {
					kept = k === 0 ? selectTop(sink, places, betterPlayedStep, playedGroupOf) : selectTop(sink, width, betterStep, supportGroupOf)
					if (k === 0) chosen = kept
					// Tour simulé 2 après un tour joué qui presse un ennemi : chaque étape notée aussi dans le monde où il garde sa distance (fiche 217).
					for (const step of keptFor(env, node, kept, k)) next.push(childOf(env, node, step, k, later!))
					}`])
}
// Marqueur : « kills » après le score d'une étape qui tue (`outcome.kills`).
edits.push([P + "BookJournal.ts", '${step.outcome.won ? " won" : ""}', '${step.outcome.won ? " won" : ""}${step.outcome.kills ? " kills" : ""}'])
const dir = join(HERE, `var-${name}${hybrid ? "-h" : ""}`)
rmSync(dir, { recursive: true, force: true })
mkdirSync(join(dir, "tree"), { recursive: true })
for (const part of ["src", "types", "tsconfig.json"]) cpSync(join(REPO, part), join(dir, "tree", part), { recursive: true })
for (const [file, from, to] of edits) {
	const path = join(dir, "tree", file)
	const text = readFileSync(path, "utf8")
	if (!text.includes(from)) throw new Error(`${file} : motif absent ${from.slice(0, 80)}`)
	writeFileSync(path, text.replace(from, to))
	console.log(`${name}: ${file} modifié`)
}
writeFileSync(join(dir, "package.json"), JSON.stringify({ type: "module" }))
execFileSync(process.execPath, [join(REPO, "node_modules", "typescript", "bin", "tsc"), "-p", join(dir, "tree", "tsconfig.json"), "--noEmit", "false", "--outDir", join(dir, "dist")], { stdio: "inherit" })
console.log(`${name}: ${join(dir, "dist")}`)
