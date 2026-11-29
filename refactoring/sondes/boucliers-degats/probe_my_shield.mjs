// Vérification contradictoire : mon bouclier absolu contre le danger, modèle du dépôt (N = copie exacte de dist) et sonde coup par coup (P).
import { load, world, chip, EFFECT } from "./world.mjs"
const here = new URL(".", import.meta.url).pathname
const N = await load(here + "N")
const P = await load(here + "P")
const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const fmt = (s) => `[${s.finalCell.x},${s.finalCell.y}] ${s.combo.items.length} tir(s)` +
	` soutien:${s.supports.map((x) => x.chip.name).join("+") || "-"} dmg ${s.outcome.damage.toFixed(1)} danger ${s.danger.toFixed(1)} crédit ${s.outcome.shield.toFixed(1)} exposé ${s.outcome.exposed.toFixed(1)} score ${s.score.toFixed(1)} boucliers→ ${JSON.stringify(s.shields)}`

console.log("=== 1. Réserve consommée : bouclier ACTIF absolu 40 pour 3 tours, danger 30 par tour (1 coup), aucun tir possible ===")
for (const [name, M] of [["dépôt", N], ["sonde coup par coup", P]]) {
	const w = world(M, { tp: 10, mp: 0, life: 300, chips: [], enemies: [[20, 5, 1000]], parts: () => [{ enemyId: 2, damage: 30 }], effects: [{ type: 6, value: 40, turns: 3 }] })
	const run = M.planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3, approaching: () => false })
	console.log(name, ": boucliers lus", JSON.stringify(run.catalog.shields))
	run.result.best.steps.forEach((s, i) => console.log(`  tour ${i + 1}: ${fmt(s)}`))
	console.log("  PV simulés après 3 tours:", run.result.best.state.life)
}

console.log("\n=== 2. Coups multiples : mitrailleuse 6 coups de 22 (132) contre Casque 15 x (1 + résistance 40 %) = 21 déjà ACTIF (2 tours) ===")
for (const [name, M] of [["dépôt", N], ["sonde coup par coup", P]]) {
	const w = world(M, { tp: 10, mp: 0, life: 300, chips: [], enemies: [[20, 5, 1000]], parts: () => [{ enemyId: 2, damage: 132, hits: [{ amount: 22, count: 6 }] }], effects: [{ type: 6, value: 21, turns: 2 }] })
	const run = M.planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3, approaching: () => false })
	run.result.best.steps.forEach((s, i) => console.log(`  ${name} tour ${i + 1}: ${fmt(s)}`))
	console.log("  PV simulés après 3 tours:", run.result.best.state.life.toFixed(1), "(moteur, pire cas : 300 - 6 - 6 - 132 = 156 ; modèle à 50 % du danger : 300 - 3 - 3 - 66 = 228)")
}

console.log("\n=== 3. Décision : lancer le Casque (3 PT, 15 x 1,4 = 21, 2 tours) ou une 3e étincelle ? Ennemi à 6 cases, mitrailleuse 6 x 22 ; pistolet 3 x 17,5 ===")
const helmet = () => chip(21, "helmet", 3, 3, [feature(EFFECT.ABSOLUTE_SHIELD, 15, 15, 2)], { maxRange: 4 })
const spark = () => chip(18, "spark", 3, 0, [feature(EFFECT.DAMAGE, 8, 16)], { maxRange: 10, maxUses: 5 })
for (const [label, part] of [["mitrailleuse 6 x 22", { enemyId: 2, damage: 132, hits: [{ amount: 22, count: 6 }] }], ["pistolet 3 x 17,5", { enemyId: 2, damage: 52.5, hits: [{ amount: 17.5, count: 3 }] }], ["magnum 2 x 65", { enemyId: 2, damage: 130, hits: [{ amount: 65, count: 2 }] }]]) {
	for (const [name, M] of [["dépôt", N], ["sonde coup par coup", P]]) {
		for (const depth of [1, 3]) {
			const w = world(M, { tp: 10, mp: 0, life: 300, strength: 160, weapon: null, chips: [spark(), helmet()], enemies: [[12, 5, 1000]], parts: () => [part] })
			w.me.resistance = 40
			const run = M.planBeam(w.me, w.context, w.profile, { deepen: depth > 1, depth, approaching: () => false })
			const s = run.result.best.steps[0]
			console.log(`  ${label} | ${name} | profondeur ${depth} : ${fmt(s)}`)
		}
	}
}
