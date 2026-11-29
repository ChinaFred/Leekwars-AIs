// Vérif faisceau-8 : « achever puis entamer » avec le même item (arme, ou puce sans cooldown comme l'étincelle de Kassbi).
import { load, world, CHIPS, rng } from "./world.mjs"
const here = new URL(".", import.meta.url).pathname
const A = await load(here + "A")
const P = await load(here + "P1")
const text = (s) => `[cible #${s.target?.enemy.id ?? "-"} ${s.combo.items.join("+") || "-"}${s.follow ? ` puis #${s.follow.target.enemy.id} ${s.follow.combo.items.join("+")}` : ""} dégâts ${s.outcome.damage.toFixed(1)} tue ${s.outcome.kills} danger ${s.danger} s ${s.score.toFixed(1)}]`
const cases = [
	["pistolet seul (sonde de l'auditeur)", { me: [6, 5], tp: 12, mp: 3, chips: [], enemies: [[9, 5, 15], [9, 7, 500]], parts: () => [] }],
	["étincelle seule à portée (deux ennemis à 9 cases, bulbe à 10 PV)", { me: [2, 5], tp: 10, mp: 0, chips: [CHIPS.spark()], enemies: [[11, 5, 10], [10, 6, 500]], parts: (c) => [{ enemyId: 2, damage: 30 }, { enemyId: 3, damage: 60 }] }],
	["étincelle + éclair, bulbe à 10 PV qui pèse 30 de danger", { me: [5, 5], tp: 10, mp: 0, chips: [CHIPS.spark(), CHIPS.flash()], enemies: [[11, 5, 10], [10, 6, 500]], parts: (c) => [{ enemyId: 2, damage: 30 }, { enemyId: 3, damage: 60 }] }],
]
for (const [name, spec] of cases) {
	console.log("== " + name)
	for (const [label, M] of [["actuel", A], ["patché", P]]) {
		const w = world(M, spec)
		const run = M.planBeam(w.me, w.context, w.profile, { deepen: false, depth: 1 })
		const follows = run.trace.candidates.filter((s) => s.follow !== null)
		console.log(`   ${label} : ${follows.length} candidats avec suite ; choisi ${text(run.result.best.steps[0])} ; unités ${run.work}`)
	}
}
// Mondes aléatoires à 2 ou 3 ennemis dont un faible : fréquence et effet du réemploi.
function spec(seed) {
	const r = rng(seed * 104729 + 7)
	const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1))
	const pick = (list) => list[Math.floor(r() * list.length)]
	const names = ["spark", ...["flash", "rock", "pebble", "protein", "motivation"].filter(() => r() < 0.5)]
	const used = new Set(); const mePos = [int(2, 8), int(2, 8)]; used.add(mePos.join(","))
	const enemies = []
	const count = pick([2, 2, 3])
	for (let i = 0; i < count; i++) { let x, y; do { x = int(4, 16); y = int(1, 9) } while (used.has(`${x},${y}`)); used.add(`${x},${y}`); enemies.push([x, y, i === 0 ? pick([8, 15, 25, 40]) : pick([150, 400, 1000])]) }
	return { names, enemies, me: mePos, mp: int(2, 5), tp: int(8, 13), scales: enemies.map(() => pick([10, 30, 60])) }
}
let runs = 0, changed = 0, better = 0, worse = 0, workA = 0, workP = 0, gain = [], kills = 0
globalThis.__wideFollow = 0
for (let seed = 1; seed <= 400; seed++) {
	const s = spec(seed)
	const parts = (cell) => s.enemies.map(([x, y], i) => ({ enemyId: 2 + i, damage: Math.abs(cell.x - x) + Math.abs(cell.y - y) <= 9 ? s.scales[i] : 0 }))
	const mk = (M) => { const w = world(M, { me: s.me, tp: s.tp, mp: s.mp, chips: s.names.map((n) => CHIPS[n]()), enemies: s.enemies, parts }); return M.planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3 }) }
	const a = mk(A), p = mk(P)
	if (!a?.result.best || !p?.result.best) continue
	runs++; workA += a.work; workP += p.work
	const d = p.result.best.score - a.result.best.score
	if (d > 1e-6) { better++; gain.push(d) } else if (d < -1e-6) worse++
	if (p.result.best.steps[0].key !== a.result.best.steps[0].key || p.result.best.steps[0].group !== a.result.best.steps[0].group) { changed++; if (p.result.best.steps[0].follow && !a.result.best.steps[0].outcome.kills) kills++ }
}
gain.sort((x, y) => x - y)
console.log(JSON.stringify({ mondes: runs, tour1Change: changed, dontMiseAMortGagnee: kills, totalMeilleur: better, totalPire: worse, gainMedian: gain[gain.length >> 1]?.toFixed(1), gainP90: gain[Math.floor(gain.length * 0.9)]?.toFixed(1), unites: (workP / workA).toFixed(3), lecturesLargesGardees: globalThis.__wideFollow }))
