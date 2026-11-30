// La certitude d'une mise à mort est jugée sur la MOYENNE x 1,1 (KILL_MARGIN), pas sur le jet minimal. Deux sens d'erreur, kit réel.
import { load, world, kassbiKit, describe, KIT } from "./world.mjs"
import { killProbability } from "./killprob.mjs"
import { spec, make } from "./randworld.mjs"
const M = await load(process.argv[2] ?? "/home/user/Leekwars-AIs/dist")
const o = { depth: 3, deepen: true, stanceOf: () => "aggressive", approaching: () => true, retreating: () => false }
// (1) Mise à mort CERTAINE par les jets (flash 32-35 x 2,6 = 83 à 91 sur 80 PV) mais moyenne 87,4 < 88 = 80 x 1,1 : traitée comme incertaine.
// Kassbi 100/567 PV, 3 PT (flash seul payable), 2 PM, ennemi aligné à 12 cases : il faut avancer de 2 (case exposée à 150, mortelle), sans PM pour repartir.
{
	const k = kassbiKit()
	const w = world(M, { ...k, me: [2, 5], tp: 3, mp: 2, life: 100, enemies: [[14, 5, 80]], danger: (c) => Math.abs(c.x - 14) + Math.abs(c.y - 5) <= 10 ? 150 : 0 })
	const r = M.planBeam(w.me, w.context, w.profile, o)
	const p = killProbability([KIT.flash()], 160, 10, 80)
	console.log(`(1) flash sur 80 PV : P(tuer) ${(100 * p.p).toFixed(1)} %, jet minimal ${p.min}`)
	for (const n of r.result.beam.slice(0, 3)) console.log(`    beam ${n.score.toFixed(1)}: ${describe(r, n)}`)
	const kill = r.trace.candidates.filter((c) => c.outcome.kills).sort((a, b) => b.score - a.score)[0]
	console.log(`    étape qui tue : ${kill ? describe(r, { steps: [kill] }) : "aucune"}`)
}
// (2) Sens inverse : « WON » (moyenne >= 1,1 x PV) alors que le jet peut échouer. Compte sur les mondes aléatoires.
let won = 0, notCertain = 0, below90 = 0, kills = 0, certainNoMargin = 0, lethalCertain = 0
for (let seed = 1; seed <= 6000; seed++) {
	const s = spec(seed)
	if (s.enemies.length !== 1) continue
	const [w, opt] = make(M, s)
	const r = M.planBeam(w.me, w.context, w.profile, opt)
	if (r === null || r.result.best === null) continue
	const P = (st) => killProbability(st.combo.items.map((i) => r.catalog.book.items[i].ref), w.me.strength + st.boosts.filter((x) => x.stat === "strength").reduce((sum, x) => sum + x.gain, 0), w.me.agility, s.enemies[0][2])
	const first = r.result.best.steps[0]
	if (first.outcome.won) { won++; const p = P(first).p; if (p < 0.9999) notCertain++; if (p < 0.9) below90++ }
	// étapes candidates qui tuent en moyenne sans la marge : combien sont pourtant certaines par les jets, et combien sont classées mortelles ?
	const seen = new Set()
	for (const c of r.trace.candidates) {
		if (!c.outcome.kills || c.outcome.won || c.follow !== null || seen.has(c.group)) continue
		seen.add(c.group); kills++
		const q = P(c)
		if (q.min >= s.enemies[0][2]) { certainNoMargin++; if (c.lethal) lethalCertain++ }
	}
}
console.log(`(2) tours 1 retenus « WON » : ${won} ; dont jet non certain (P < 100 %) : ${notCertain} ; dont P < 90 % : ${below90}`)
console.log(`    groupes candidats qui tuent SANS la marge : ${kills} ; dont certains par le jet minimal : ${certainNoMargin} ; dont classés mortels : ${lethalCertain}`)
