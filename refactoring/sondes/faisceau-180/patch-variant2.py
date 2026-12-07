p = '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f180/variant.mjs'
s = open(p).read()
old = 'const A = name.includes("A"), S = name.includes("S"), D = name.includes("D")\n'
new = r'''const A = name.includes("A"), S = name.includes("S"), D = name.includes("D"), Wv = name.includes("W")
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
'''
assert old in s
s = s.replace(old, new)
s = s.replace('const edits = []\n', '')
s = s.replace('const name = process.argv[2]\n', 'const name = process.argv[2]\nconst edits = []\nconst edits0 = edits\n')
open(p, 'w').write(s)
print('ok')
