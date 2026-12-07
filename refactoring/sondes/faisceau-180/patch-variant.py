p = '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f180/variant.mjs'
s = open(p).read()
old = '''const A = name.includes("A"), S = name.includes("S")
const edits = []
const P = "src/Classes/Plannification/"
'''
new = r'''const A = name.includes("A"), S = name.includes("S"), D = name.includes("D")
const edits = []
const P = "src/Classes/Plannification/"
// Vidage du faisceau gardé à chaque niveau (prototype) : `globalThis.__F180_dump(k, beam, next)`.
edits.push([P + "BookBeam.ts", "\t\tbeam = selectNodes(next, places)\n", "\t\tbeam = selectNodes(next, places)\n\t\t;(globalThis as any).__F180_dump?.(k, beam, next)\n"])
if (D) {
	// D : si les `width` meilleurs nœuds partagent tous le même tour 1, la dernière place va au meilleur nœud d'un autre tour 1.
	edits.push([P + "BeamRank.ts", "export function selectNodes(nodes: BeamNode[], width: number): BeamNode[] {\n\treturn selectTop(nodes, width, (a, b) => {",
		"export function selectNodes(nodes: BeamNode[], width: number): BeamNode[] {\n\tconst cmp = (a: BeamNode, b: BeamNode): number => {"])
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
'''
assert old in s
s = s.replace(old, new)
s = s.replace("//   AS : les deux.", "//   AS : les deux ; D : jamais unanime s'il existe un autre tour 1 (dernière place au meilleur autre tour 1) ; DS : D et S.\n//  ")
open(p, 'w').write(s)
print('ok')
