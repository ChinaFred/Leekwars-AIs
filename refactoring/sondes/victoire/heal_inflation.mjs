// Après V1 : le soin ennemi simulé fait-il encore ATTENDRE (moins de dégâts au tour 1 qu'avec le même état sans soin) ? États sans victoire au tour 1.
import { load, describe } from "./world.mjs"
import { spec, make } from "./randworld.mjs"
const here = new URL(".", import.meta.url).pathname
const M = await load(here + "V1")
let n = 0, less = 0, more = 0, same = 0, lostDamage = 0, shown = 0
for (let seed = 1; seed <= 12000; seed++) {
	const s = spec(seed)
	if (s.heal <= 0) continue
	const [w1, o1] = make(M, s); const a = M.planBeam(w1.me, w1.context, w1.profile, o1)
	const [w0, o0] = make(M, { ...s, heal: 0 }); const b = M.planBeam(w0.me, w0.context, w0.profile, o0)
	if (!a?.result.best || !b?.result.best) continue
	if (a.trace.candidates.some((c) => c.outcome.won)) continue
	n++
	const da = a.result.best.steps[0].outcome.damage, db = b.result.best.steps[0].outcome.damage
	if (da < db - 1e-9) { less++; lostDamage += db - da; if (shown++ < 4) console.log(`seed ${seed} ${s.who} ennemis ${s.enemies.map((e) => e[2])} soin ${s.heal}\n   avec soin : ${describe(a, a.result.best)} (${a.result.best.score.toFixed(1)})\n   sans soin : ${describe(b, b.result.best)} (${b.result.best.score.toFixed(1)})`) }
	else if (da > db + 1e-9) more++
	else same++
}
console.log(`états avec soin ennemi simulé, sans victoire au tour 1 : ${n} ; tour 1 identique en dégâts ${same}, MOINS de dégâts avec le soin ${less} (perte moyenne ${(lostDamage / Math.max(1, less)).toFixed(1)}), plus ${more}`)
