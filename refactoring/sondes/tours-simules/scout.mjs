// Vérif faisceau-2 : éclaireur d'approche, coût en nœuds et en unités de travail, effet sur le scénario et sur des mondes aléatoires.
import { load, world, rng, CHIPS } from "./world.mjs"
const here = new URL(".", import.meta.url).pathname
const A = await load(here + "A")
const P = await load(here + "P2")
const reset = () => { globalThis.__units = 0; globalThis.__nodes = [0, 0, 0, 0]; globalThis.__scouts = 0; globalThis.__beams = 0 }
const xy = (c) => `(${c.x},${c.y})`
const line = (n) => `${n.score.toFixed(2)} : ` + n.steps.map((s) => `[${xy(s.shotCell)}>${xy(s.finalCell)} ${s.combo.items.join("+") || "-"}${s.boosts.length ? " boost:" + s.boosts.map((b) => b.chip.name).join("+") : ""} dmg ${s.outcome.damage.toFixed(1)} danger ${s.danger} s ${s.score.toFixed(2)}]`).join(" ")
// (1) scénario de l'auditeur (ennemi immobile, zone de danger 40 plus large que ma portée + PM)
for (const chips of [[CHIPS.rock()], [CHIPS.rock(), CHIPS.protein(2), CHIPS.motivation()]]) {
	for (const [name, M, mode] of [["actuel", A, "off"], ["éclaireur a", P, "a"], ["éclaireur b", P, "b"]]) {
		globalThis.__scout = mode; reset()
		const parts = (cell) => [{ enemyId: 2, damage: Math.abs(cell.x - 14) + Math.abs(cell.y - 5) <= 10 ? 40 : 0 }]
		const w = world(M, { me: [2, 5], tp: 10, mp: 3, chips, enemies: [[14, 5, 1000]], parts })
		const r = M.planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3, approaching: () => false })
		console.log(`${name} (${chips.length} puce(s)) : ${line(r.result.best)} | unités ${r.work} nœuds ${globalThis.__nodes.slice(0, 3)}`)
	}
}
// (2) mondes aléatoires (générateur de l'auditeur, autres graines)
function spec(seed) {
	const r = rng(seed * 15485863 + 101)
	const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1))
	const pick = (list) => list[Math.floor(r() * list.length)]
	const names = Object.keys(CHIPS).filter(() => r() < 0.5)
	const enemyCount = pick([1, 1, 2, 2, 3])
	const used = new Set(); const mePos = [int(2, 8), int(2, 8)]; used.add(mePos.join(","))
	const enemies = []
	for (let i = 0; i < enemyCount; i++) { let x, y; do { x = int(6, 22); y = int(0, 10) } while (used.has(`${x},${y}`)); used.add(`${x},${y}`); enemies.push([x, y, pick([60, 150, 400, 400, 1000])]) }
	const walls = []
	const wallCount = pick([0, 3, 6, 10])
	for (let i = 0; i < wallCount; i++) { const x = int(1, 22), y = int(0, 10); if (!used.has(`${x},${y}`)) { walls.push([x, y]); used.add(`${x},${y}`) } }
	return { names, enemies, walls, scales: enemies.map(() => pick([3, 6, 10, 14, 25])), radius: enemies.map(() => int(6, 11)), life: pick([300, 300, 220, 160, 120, 60]),
		me: mePos, mp: int(3, 6), tp: int(8, 14), enemyMp: int(3, 5), stance: pick(["none", "still", "still"]) }
}
function run(M, s) {
	const parts = (cell) => s.enemies.map(([x, y], i) => { const d = Math.abs(cell.x - x) + Math.abs(cell.y - y); return { enemyId: 2 + i, damage: d <= s.radius[i] ? s.scales[i] * (s.radius[i] + 1 - d) : 0 } })
	const w = world(M, { me: s.me, tp: s.tp, mp: s.mp, life: s.life, chips: s.names.map((n) => CHIPS[n]()), enemies: s.enemies, parts, walls: s.walls, enemyMp: s.enemyMp })
	return M.planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3, ...(s.stance === "still" ? { approaching: () => false } : {}) })
}
const N = 1000
const base = []
globalThis.__scout = "off"; reset()
for (let seed = 1; seed <= N; seed++) base.push(run(A, spec(seed)))
const baseUnits = globalThis.__units, baseNodes = globalThis.__nodes.slice(0, 3), baseBeams = globalThis.__beams
console.log(`référence : ${baseBeams} faisceaux, unités ${baseUnits}, nœuds par niveau ${baseNodes}`)
for (const mode of ["a", "c", "b"]) {
	globalThis.__scout = mode; reset()
	let runs = 0, better = 0, worse = 0, changed = 0; const gains = [], losses = []
	let idleBase = 0, idleFixed = 0
	for (let seed = 1; seed <= N; seed++) {
		const a = base[seed - 1], p = run(P, spec(seed))
		if (!a?.result.best || !p?.result.best) continue
		runs++
		const d = p.result.best.score - a.result.best.score
		if (d > 1e-6) { better++; gains.push(d) } else if (d < -1e-6) { worse++; losses.push(d) }
		if (p.result.best.steps[0].key !== a.result.best.steps[0].key) changed++
		if (a.result.best.steps.every((s) => s.outcome.damage === 0)) { idleBase++; if (p.result.best.steps.some((s) => s.outcome.damage > 0)) idleFixed++ }
	}
	gains.sort((x, y) => x - y)
	console.log(`éclaireur ${mode} : mondes ${runs}, éclaireurs ajoutés ${globalThis.__scouts}, total meilleur ${better} (médiane +${gains[gains.length >> 1]?.toFixed(1)}, p90 +${gains[Math.floor(gains.length * .9)]?.toFixed(1)}), pire ${worse} ${losses.map((x) => x.toFixed(1))}, tour 1 changé ${changed}, ` +
		`« aucun tir en 3 tours » ${idleBase} -> dont un tir trouvé ${idleFixed} ; unités ${globalThis.__units} (x${(globalThis.__units / baseUnits).toFixed(3)}), nœuds ${globalThis.__nodes.slice(0, 3)} (référence ${baseNodes})`)
}
