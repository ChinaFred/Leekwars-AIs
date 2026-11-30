// Probabilité exacte de tuer des tours 1 gagnants retenus, par variante (mondes aléatoires à un ennemi).
import { load } from "./world.mjs"
import { killProbability } from "./killprob.mjs"
import { spec, make } from "./randworld.mjs"
const here = new URL(".", import.meta.url).pathname
const N = Number(process.argv[2] ?? 6000)
for (const name of ["origine", "V1", "V1c", "V1f"]) {
	const M = await load(name === "origine" ? "/home/user/Leekwars-AIs/dist" : here + name)
	let won = 0, p100 = 0, p95 = 0, low = 0, sum = 0, min = 1, lethalIfFail = 0, refused = 0, withWin = 0
	for (let seed = 1; seed <= N; seed++) {
		const s = spec(seed)
		if (s.enemies.length !== 1) continue
		const [w, o] = make(M, s)
		const r = M.planBeam(w.me, w.context, w.profile, o)
		if (r === null || r.result.best === null) continue
		const first = r.result.best.steps[0]
		if (r.trace.candidates.some((c) => c.outcome.won)) { withWin++; if (!first.outcome.won) refused++ }
		if (!first.outcome.won) continue
		const p = killProbability(first.combo.items.map((i) => r.catalog.book.items[i].ref), w.me.strength + first.boosts.filter((x) => x.stat === "strength").reduce((a, x) => a + x.gain, 0), w.me.agility, s.enemies[0][2]).p
		won++; sum += p; min = Math.min(min, p)
		if (p > 0.9999) p100++; else if (p >= 0.95) p95++; else { low++; if (first.cellDanger >= w.me.life) lethalIfFail++ }
	}
	console.log(`${name.padEnd(8)} victoire disponible ${withWin}, refusée ${refused} ; tours gagnants retenus ${won} : P = 100 % ${p100}, 95-100 % ${p95}, < 95 % ${low} (dont case mortelle si le jet échoue ${lethalIfFail}) ; P moyenne ${(100 * sum / won).toFixed(2)} %, minimum ${(100 * min).toFixed(1)} %`)
}
