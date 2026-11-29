import { load, describe } from "./world.mjs"
import { spec, make } from "./randworld.mjs"
const A = await load("/home/user/Leekwars-AIs/dist")
let shown = 0
for (let seed = 1; seed <= 3000 && shown < 7; seed++) {
	const s = spec(seed)
	const [wa, oa] = make(A, s); const a = A.planBeam(wa.me, wa.context, wa.profile, oa)
	if (a === null || a.result.best === null) continue
	const fa = a.result.best.steps[0]
	const wins = a.trace.candidates.filter((c) => c.outcome.won).sort((x, y) => y.score - x.score)
	if (wins.length === 0 || fa.outcome.won || fa.summon || fa.supports.length || fa.outcome.kills || s.heal > 0) continue
	shown++
	console.log(`seed ${seed} ${s.who} PV ${wa.me.life}/${wa.me.maxLife} ennemis ${s.enemies.map((e) => e[2])} depth ${a.result.depth}`)
	for (const n of a.result.beam.slice(0, 3)) console.log(`    beam ${n.score.toFixed(1)}: ${describe(a, n)}`)
	console.log(`    meilleure gagnante: ${describe(a, { steps: [wins[0]] })} ; groupes gagnants: ${new Set(wins.map((x) => x.group)).size}`)
}
