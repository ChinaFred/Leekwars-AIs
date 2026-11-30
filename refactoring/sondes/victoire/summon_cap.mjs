import { load, describe } from "./world.mjs"
import { make } from "./randworld.mjs"
const M = await load("/home/user/Leekwars-AIs/dist")
const s = { who: "kassbi+bulb", me: [4, 5], enemies: [[16, 5, 5]], lifeRatio: 1, sight: true, heal: 0, scale: 0, radius: 8, cooldowns: [false, false, false, false], tp: 10, stance: "aggressive", approaching: true, depth: 1 }
for (const L of [5, 30, 600]) {
	// ennemi à 12 cases : hors de portée ce tour (aucune victoire possible), seule l'invocation ou l'approche se comparent
	const [w, o] = make(M, { ...s, enemies: [[16, 9, L]] })
	const r = M.planBeam(w.me, w.context, w.profile, o)
	const best = r.trace.candidates.filter((c) => c.summon).sort((a, b) => b.score - a.score)[0]
	console.log(`dernier ennemi ${L} PV (hors de portée) : retenu ${describe(r, r.result.best)} ; valeur du bulbe ${best ? best.summon.value.total.toFixed(1) + " (protéine " + best.summon.value.boost.toFixed(1) + ", caillou " + best.summon.value.pebble.toFixed(1) + " par tour de bulbe)" : "-"}`)
}
