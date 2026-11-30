// (a) suite : conditions du combat 55084979 T12 (ennemi caché : seule l'étincelle, sans ligne de vue, l'atteint).
import { load, world, kassbiKit, describe } from "./world.mjs"
const dir = process.argv[2] ?? "/home/user/Leekwars-AIs/dist"
const M = await load(dir)
function run(label, w, heal, extra = {}) {
	const o = { depth: 3, deepen: true, healOf: () => heal, stanceOf: () => "defensive", approaching: () => false, retreating: () => false, ...extra }
	const r = M.planBeam(w.me, w.context, w.profile, o)
	console.log(`\n== ${label} (profondeur ${r.result.depth})`)
	for (const node of r.result.beam) console.log(`   beam ${node.score.toFixed(1)}: ${describe(r, node)}`)
	const first = r.result.best.steps[0]
	const wins = r.trace.candidates.filter((s) => s.outcome.won)
	const groups = new Set(wins.map((s) => s.group))
	const plan = M.planWithBook(w.me, w.context, w.profile, o)
	console.log(`   -> tour 1 retenu ${first.outcome.won ? "GAGNE" : "NE GAGNE PAS"} ; étapes gagnantes candidates au tour 1 : ${wins.length} en ${groups.size} groupes d'actions ; planWithBook -> ${plan === null ? "null (repli gelé)" : `dégâts ${plan.usefulDamage}, PT ${plan.tpUsed}`}`)
	return first.outcome.won
}
const K = kassbiKit()
const dangerNear = (ex, ey, d) => (c) => Math.abs(c.x - ex) + Math.abs(c.y - ey) <= 10 ? d : 0
const hidden = () => false
const base = (over = {}) => world(M, { ...K, me: [4, 5], life: 561, maxLife: 564, enemies: [[16, 5, 13]], danger: dangerNear(16, 5, 108), sight: hidden, ...over })
run("B1 ennemi caché à 13 PV, soin 31,5, étincelle seule, tir en avançant de 2 (danger 108)", base(), 31.5)
run("B2 même état sans soin ennemi", base(), 0)
run("B3 même état, profondeur 1", base(), 31.5, { depth: 1 })
run("B4 même état, profondeur 2", base(), 31.5, { depth: 2 })
run("B5 ennemi caché à 13 PV, soin 31,5, déjà à portée (case exposée 108, sûre à 2 pas en arrière)", base({ me: [6, 5] }), 31.5)
run("B6 ennemi caché à 13 PV, soin 31,5, danger nul partout", base({ danger: () => 0 }), 31.5)
run("B7 ennemi caché à 40 PV, soin 31,5", base({ enemies: [[16, 5, 40]] }), 31.5)
run("B8 ennemi caché à 47 PV, soin 31,5 (limite 2/3)", base({ enemies: [[16, 5, 47]] }), 31.5)
run("B9 ennemi caché à 48 PV, soin 31,5", base({ enemies: [[16, 5, 48]] }), 31.5)
run("B10 ennemi caché à 60 PV, soin 31,5", base({ enemies: [[16, 5, 60]] }), 31.5)
run("B11 ennemi VISIBLE à 13 PV, flash en recharge (lancé au tour précédent), soin 31,5", (() => { const w = base({ sight: () => true }); w.me.chips.find((c) => c.name === "flash").currentCooldown = 1; return w })(), 31.5)
