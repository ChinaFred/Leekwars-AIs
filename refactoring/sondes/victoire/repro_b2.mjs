// (b) suite : invocation (puny_bulb, kit officiel du bulbe) contre coup gagnant, kit réel de Kassbi (niveau 50, force 160, 10 PT).
import { load, world, kassbiKit, describe, KIT, EFFECT } from "./world.mjs"
const dir = process.argv[2] ?? "/home/user/Leekwars-AIs/dist"
const M = await load(dir)
const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
const bulbKit = () => [
	chip(21, "helmet", 3, 3, [feature(6, 15, 15, 2)], { maxRange: 4 }), chip(19, "pebble", 2, 1, [feature(1, 2, 34)], { needsLos: true, maxRange: 5 }),
	chip(3, "bandage", 2, 1, [feature(2, 23, 28)], { needsLos: true, maxRange: 6 }), chip(8, "protein", 3, 3, [feature(38, 80, 100, 2)], { maxRange: 4 })
]
const puny = () => chip(73, "puny_bulb", 6, 4, [feature(14, 1, 1)], {
	minRange: 1, maxRange: 3, needsLos: true, bulbChips: bulbKit(), bulbStats: { 0: [50, 300], 1: [4, 7], 2: [3, 5], 3: [0, 100], 4: [0, 100], 6: [0, 100], 12: [0, 100], 13: [0, 0] }
})
let refused = 0, total = 0, withWin = 0
function run(label, w, extra = {}, show = false) {
	w.me.summon = () => 1
	const o = { depth: 3, deepen: true, stanceOf: () => "aggressive", approaching: () => true, retreating: () => false, bulbProfile: new M.LeekProfile(M.BULB_WEIGHTS), ...extra }
	const r = M.planBeam(w.me, w.context, w.profile, o)
	const first = r.result.best.steps[0]
	const wins = r.trace.candidates.filter((s) => s.outcome.won)
	total++
	if (wins.length > 0) withWin++
	const bad = wins.length > 0 && !first.outcome.won
	if (bad) refused++
	if (show || bad) {
		console.log(`\n== ${label} (profondeur ${r.result.depth}) : ${wins.length === 0 ? "aucune étape gagnante" : bad ? "VICTOIRE DISPONIBLE REFUSÉE" : "gagne"}`)
		for (const node of r.result.beam.slice(0, 3)) console.log(`   beam ${node.score.toFixed(1)}: ${describe(r, node)}`)
		if (bad) console.log(`   meilleure étape gagnante du tour 1 : ${describe(r, { steps: [wins.sort((a, b) => b.score - a.score)[0]] })}`)
	}
}
const K = () => { const k = kassbiKit(); return { weapons: k.weapons, chips: [...k.chips, puny()] } }
// Grille : PV de Kassbi, PV du dernier ennemi, distance, danger, ligne de vue, flash en recharge, PT restants.
for (const life of [567, 300, 150]) for (const L of [5, 10, 20, 30, 50, 80]) for (const dist of [4, 8, 10]) for (const danger of [0, 100]) for (const los of [true, false]) for (const tp of [10, 9, 8, 6]) for (const depth of [1, 3]) {
	const w = world(M, { ...K(), me: [4, 5], tp, life, enemies: [[4 + dist, 5, L]], danger: () => danger, sight: () => los })
	run(`Kassbi ${life}/567 PV, ${tp} PT, dernier ennemi ${L} PV à ${dist} cases, danger ${danger}, ${los ? "visible" : "caché"}, profondeur ${depth}`, w, { depth })
}
console.log(`\n=> invocation, kit réel : ${refused} refus de victoire sur ${withWin} états où une étape gagnante existe (${total} états)`)
