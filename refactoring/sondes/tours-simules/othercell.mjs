// Quand le faisceau large garde le même groupe d'actions sur une AUTRE case : la case du large est-elle plus près, plus loin, plus ou moins dangereuse ?
import { load, world, rng, CHIPS } from "./world.mjs"
const here = new URL(".", import.meta.url).pathname
const A = await load(here + "A")
function spec(seed) {
	const r = rng(seed * 7919 + 13)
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
function run(s, extra = {}) {
	const parts = (cell) => s.enemies.map(([x, y], i) => { const d = Math.abs(cell.x - x) + Math.abs(cell.y - y); return { enemyId: 2 + i, damage: d <= s.radius[i] ? s.scales[i] * (s.radius[i] + 1 - d) : 0 } })
	const w = world(A, { me: s.me, tp: s.tp, mp: s.mp, life: s.life, chips: s.names.map((n) => CHIPS[n]()), enemies: s.enemies, parts, walls: s.walls, enemyMp: s.enemyMp })
	return A.planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3, ...(s.stance === "still" ? { approaching: () => false } : {}), ...extra })
}
const tally = {}
let n = 0
for (let seed = 1; seed <= 600; seed++) {
	const s = spec(seed)
	const a = run(s), ref = run(s, { width: 40 })
	if (!a?.result.best) continue
	const sa = a.result.best.steps[0], sr = ref.result.best.steps[0]
	if (sa.key === sr.key || !(ref.result.best.score > a.result.best.score + 1e-6)) continue
	const level1 = run(s, { depth: 1, deepen: false })
	const same = level1.result.beam.find((node) => node.steps[0].group === sr.group && node.steps[0].key !== sr.key)
	const kept = level1.result.beam.some((node) => node.steps[0].key === sr.key)
	if (kept || !same) continue
	n++
	const k = same.steps[0]
	const prog = sr.outcome.progress > k.outcome.progress ? "plus près" : sr.outcome.progress < k.outcome.progress ? "plus loin" : "même distance"
	const dang = sr.danger > k.danger ? "plus dangereuse" : sr.danger < k.danger ? "moins dangereuse" : "même danger"
	const shot = sr.combo.items.length === 0 ? "sans tir" : "tir"
	const key = `${shot} : case du large ${prog}, ${dang}`
	tally[key] = (tally[key] ?? 0) + 1
}
console.log("même groupe d'actions gardé sur une autre case :", n)
for (const [k, v] of Object.entries(tally).sort((x, y) => y[1] - x[1])) console.log("  ", v, k)
