// Détail des états où le dist d'origine refuse une victoire disponible : qui, pourquoi, et ce que V1 / V1c jouent à la place (P(tuer), danger de la case si le jet échoue).
import { load, describe } from "./world.mjs"
import { killProbability } from "./killprob.mjs"
import { spec, make } from "./randworld.mjs"
const here = new URL(".", import.meta.url).pathname
const N = Number(process.argv[2] ?? 1500)
const A = await load("/home/user/Leekwars-AIs/dist")
const B = await load(here + "V1")
const C = await load(here + "V1c")
const by = {}, cause = {}
const risk = { n: 0, p100: 0, p95: 0, p80: 0, lethalIfFail: 0, pc100: 0, pc95: 0, lethalIfFailC: 0 }
let shown = 0
for (let seed = 1; seed <= N; seed++) {
	const s = spec(seed)
	const [wa, oa] = make(A, s); const a = A.planBeam(wa.me, wa.context, wa.profile, oa)
	if (a === null || a.result.best === null) continue
	const fa = a.result.best.steps[0]
	if (!a.trace.candidates.some((c) => c.outcome.won) || fa.outcome.won) continue
	by[s.who] = (by[s.who] ?? 0) + 1
	const why = fa.summon ? "invocation au tour 1" : fa.supports.length ? "soin au tour 1" : fa.outcome.kills ? "mise à mort sans marge (autre crédit ajouté)" : s.heal > 0 ? "attente/coup partiel, soin ennemi simulé" : "attente/coup partiel, sans soin ennemi"
	cause[why] = (cause[why] ?? 0) + 1
	const [wb, ob] = make(B, s); const b = B.planBeam(wb.me, wb.context, wb.profile, ob); const fb = b.result.best.steps[0]
	const [wc, oc] = make(C, s); const c = C.planBeam(wc.me, wc.context, wc.profile, oc); const fc = c.result.best.steps[0]
	if (s.enemies.length === 1) {
		const P = (run, w, st) => killProbability(st.combo.items.map((i) => run.catalog.book.items[i].ref), w.me.strength + st.boosts.filter((x) => x.stat === "strength").reduce((sum, x) => sum + x.gain, 0), w.me.agility, s.enemies[0][2]).p
		const pb = P(b, wb, fb), pc = P(c, wc, fc)
		risk.n++
		if (pb > 0.9999) risk.p100++; else if (pb >= 0.95) risk.p95++; else { if (pb >= 0.8) risk.p80++; if (fb.cellDanger >= wb.me.life) risk.lethalIfFail++ }
		if (pc > 0.9999) risk.pc100++; else if (pc >= 0.95) risk.pc95++; else if (fc.cellDanger >= wc.me.life) risk.lethalIfFailC++
		if (pb < 0.95 && shown < 6) { shown++; console.log(`ex. seed ${seed} ${s.who} PV ${wa.me.life} ennemi ${s.enemies[0][2]} soin ${s.heal}\n     origine ${describe(a, a.result.best)}\n     V1  ${describe(b, { steps: [fb] })} P(tuer) ${(100 * pb).toFixed(1)} % danger case ${fb.cellDanger.toFixed(0)}\n     V1c ${describe(c, { steps: [fc] })} P(tuer) ${(100 * pc).toFixed(1)} % danger case ${fc.cellDanger.toFixed(0)}`) }
	}
}
console.log("refus de l'origine par profil :", by)
console.log("par cause (tour 1 retenu par l'origine) :", cause)
console.log("ce que V1 joue à la place (1 ennemi) :", risk)
