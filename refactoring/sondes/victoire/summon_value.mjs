import { load, world, kassbiKit, describe } from "./world.mjs"
import { spec, make } from "./randworld.mjs"
const M = await load(process.argv[2] ?? "/home/user/Leekwars-AIs/dist")
// même monde que repro_b2 : Kassbi plein de PV, 8 PT, dernier ennemi 5 PV à 4 cases, danger 0
const s = { who: "kassbi+bulb", me: [4, 5], enemies: [[8, 5, 5]], lifeRatio: 1, sight: true, heal: 0, scale: 0, radius: 8, cooldowns: [false, false, false, false], tp: 8, stance: "aggressive", approaching: true, depth: 1 }
for (const [label, over] of [["8 PT, 5 PV", {}], ["10 PT, 20 PV", { tp: 10, enemies: [[8, 5, 20]] }], ["10 PT, 30 PV, PV 30 %", { tp: 10, enemies: [[8, 5, 30]], lifeRatio: 0.3 }]]) {
	const [w, o] = make(M, { ...s, ...over })
	const r = M.planBeam(w.me, w.context, w.profile, o)
	const first = r.result.best.steps[0]
	console.log(label, "->", describe(r, r.result.best))
	if (first.summon) console.log("   valeur du bulbe:", JSON.stringify(first.summon.value))
	const best = r.trace.candidates.filter((c) => c.summon).sort((a, b) => b.score - a.score)[0]
	if (best) console.log("   meilleure étape avec invocation:", describe(r, { steps: [best] }), JSON.stringify(best.summon.value))
}
