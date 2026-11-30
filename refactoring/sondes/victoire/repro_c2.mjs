import { load, world, kassbiKit, describe } from "./world.mjs"
import { killProbability } from "./killprob.mjs"
const dir = process.argv[2] ?? "/home/user/Leekwars-AIs/dist"
const M = await load(dir)
const K = kassbiKit
const o = { depth: 3, deepen: true, stanceOf: () => "aggressive", approaching: () => true, retreating: () => false }
const P = (r, w, s, L) => killProbability(s.combo.items.map((i) => r.catalog.book.items[i].ref), w.me.strength + s.boosts.filter((b) => b.stat === "strength").reduce((sum, b) => sum + b.gain, 0), w.me.agility, L)
function show(label, w) {
	const r = M.planBeam(w.me, w.context, w.profile, o)
	const L = w.foes[0].life
	const first = r.result.best.steps[0]
	const k = P(r, w, first, L)
	console.log(`\n== ${label} : ennemi ${L} PV -> retenu ${describe(r, { steps: [first] })} PT ${first.tpUsed} P(tuer) ${(100 * k.p).toFixed(1)} % (jet minimal ${k.min})`)
	const seen = new Map()
	for (const s of r.trace.candidates) if (s.outcome.won && !seen.has(s.group)) seen.set(s.group, s)
	for (const s of [...seen.values()].sort((a, b) => P(r, w, b, L).p - P(r, w, a, L).p).slice(0, 5)) { const q = P(r, w, s, L); console.log(`     gagnante : ${describe(r, { steps: [s] })} PT ${s.tpUsed} P(tuer) ${(100 * q.p).toFixed(1)} % min ${q.min}`) }
}
// Rejeu fidèle de 55082496 T12 : flash indisponible (recharge) et étincelle... magnum en main, protéine prête, ennemi 100 PV à 6 cases.
const noFlash = (w) => { w.me.chips.find((c) => c.name === "flash").currentCooldown = 1; return w }
show("C1b 55082496 T12, flash en recharge", noFlash(world(M, { ...K(), me: [6, 5], life: 327, enemies: [[12, 5, 100]], danger: () => 273.79 })))
show("C1c idem, ennemi à 8 cases en diagonale (flamme hors de portée, pas d'alignement)", noFlash(world(M, { ...K(), me: [6, 5], life: 327, mp: 0, enemies: [[10, 9, 100]], danger: () => 273.79 })))
// Les cas du balayage où la probabilité retenue est inférieure à la meilleure.
for (const [dist, sight] of [[6, true], [8, false], [3, true], [10, true]]) for (let L = 10; L <= 300; L += 5) {
	const w = world(M, { ...K(), me: [6, 5], enemies: [[6 + dist, 5, L]], sight: () => sight, danger: () => 150 })
	const r = M.planBeam(w.me, w.context, w.profile, o)
	const first = r.result.best.steps[0]
	if (!first.outcome.won) continue
	const chosen = P(r, w, first, L).p
	let best = 0
	const seen = new Set()
	for (const s of r.trace.candidates) if (s.outcome.won && !seen.has(s.group)) { seen.add(s.group); best = Math.max(best, P(r, w, s, L).p) }
	if (best - chosen > 0.005 || chosen < 0.95) console.log(`balayage dist ${dist} ${sight ? "visible" : "caché"} ennemi ${L} PV : retenu ${describe(r, { steps: [first] })} PT ${first.tpUsed} P ${(100 * chosen).toFixed(1)} % ; meilleure gagnante ${(100 * best).toFixed(1)} %`)
}
