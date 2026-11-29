// Vérif livre-preparation-6 : « progrès annulé dès 1 point de dégât » — même monde que la sonde P2, à profondeur 1 (sonde de l'auditeur)
// puis à profondeur 3 (ce que le livre fait en combat : le niveau 2 est toujours ouvert).
import { load, world, CHIPS } from "./world.mjs"
const here = new URL(".", import.meta.url).pathname
const A = await load(here + "A")
const xy = (c) => `(${c.x},${c.y})`
const line = (n) => `${n.score.toFixed(2)} : ` + n.steps.map((s) => `[${xy(s.shotCell)}>${xy(s.finalCell)} ${s.combo.items.join("+") || "-"} dmg ${s.outcome.damage.toFixed(1)} prog ${s.outcome.progress} s ${s.score.toFixed(2)}]`).join(" ")
for (const [label, shield, net] of [["bouclier absolu 19 (1 net par tir)", 19, 1], ["bouclier absolu 17 (3 nets par tir)", 17, 3]]) {
	for (const depth of [1, 3]) {
		for (const still of [true, false]) {
			const w = world(A, { me: [2, 5], tp: 10, mp: 3, chips: [], enemies: [[11, 5, 1000, { absoluteShield: shield }]], parts: () => [] })
			const r = A.planBeam(w.me, w.context, w.profile, { depth, deepen: true, ...(still ? { mover: (enemy) => enemy.cell } : {}) })
			const best = r.result.best
			console.log(`${label}, profondeur ${depth}, ennemi ${still ? "immobile" : "qui avance"} : ${line(best)} | PT utilisés au tour 1 : ${best.steps[0].tpUsed}`)
		}
	}
}
