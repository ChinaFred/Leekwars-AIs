import { load, world, CHIPS } from "./world.mjs"
const here = new URL(".", import.meta.url).pathname
const A = await load(here + "A")
const P = await load(here + "P3")
const xy = (c) => `(${c.x},${c.y})`
const line = (n) => `${n.score.toFixed(2)} : ` + n.steps.map((s) => `[${xy(s.finalCell)} ${s.combo.items.join("+") || "-"}${s.boosts.length ? " boost:" + s.boosts.map((b) => b.chip.name).join("+") : ""} dmg ${s.outcome.damage.toFixed(1)}]`).join(" ")
// Ouverture : ennemi à 14 cases qui avance, protéine (durée 3) et motivation prêtes ; aucun tir possible au tour 1.
for (const [name, M] of [["actuel (un groupe sans tir par variante)", A], ["un groupe sans tir par case", P]]) {
	const w = world(M, { me: [2, 5], tp: 10, mp: 3, chips: [CHIPS.rock(), CHIPS.protein(3), CHIPS.motivation()], enemies: [[16, 5, 1000]], parts: () => [], enemyMp: 4 })
	const r = M.planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3 })
	console.log(name, "\n   meilleur :", line(r.result.best))
	const lvl1 = M.planBeam(world(M, { me: [2, 5], tp: 10, mp: 3, chips: [CHIPS.rock(), CHIPS.protein(3), CHIPS.motivation()], enemies: [[16, 5, 1000]], parts: () => [], enemyMp: 4 }).me, w.context, w.profile, { deepen: false, depth: 1 })
}
