// Vérification : poison pur compté comme dégâts immédiats (mise à mort, victoire) ; critique après le bouclier ; plancher sur la moyenne.
import { load, world, chip, EFFECT } from "./world.mjs"
EFFECT.POISON = 13
const here = new URL(".", import.meta.url).pathname
const N = await load(here + "N")
const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const show = (label, run) => { const s = run.result.best.steps[0]; console.log(`${label}: combo ${s.combo.items.length} lancer(s), dmg ${s.outcome.damage.toFixed(2)}, net ${s.net.toFixed(2)}, kills ${s.outcome.kills}, won ${s.outcome.won}, danger ${s.danger}, exposé ${s.outcome.exposed}, score ${s.score.toFixed(1)}, case finale [${s.finalCell.x},${s.finalCell.y}]`) }

console.log("=== Poison pur : Venin 30 par tour x 3 tours (total 90), ennemi 80 PV, danger 200 sur toutes les cases ===")
{
	const venom = chip(97, "venom", 4, 1, [feature(13, 30, 30, 3)], { maxRange: 10, minRange: 1 })
	const w = world(N, { tp: 10, mp: 3, life: 300, weapon: null, chips: [venom], enemies: [[10, 5, 80]], parts: () => [{ enemyId: 2, damage: 200 }] })
	w.me.agility = 0
	show("venin sur 80 PV", N.planBeam(w.me, w.context, w.profile, { deepen: false, depth: 1, approaching: () => false }))
	console.log("  moteur (EffectPoison) : 0 PV perdu ce tour ; 30 au début de chacun de ses 3 tours ; mort au début de son 3e tour seulement, il joue donc 2 tours pleins.")
}
console.log("\n=== Critique après bouclier : tir fixe de 40, bouclier absolu 30 de la cible, agilité 300 (30 % de critiques) ===")
{
	const gun = { id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: true, launchType: 7, maxUses: 1, area: 1, features: [feature(1, 40, 40)] }
	const w = world(N, { tp: 4, mp: 0, life: 300, weapon: gun, chips: [], enemies: [[10, 5, 1000, { absoluteShield: 30 }]], parts: () => [] })
	w.me.agility = 300
	show("livre", N.planBeam(w.me, w.context, w.profile, { deepen: false, depth: 1, approaching: () => false }))
	console.log("  moteur : 0,7 x (40 - 30) + 0,3 x (40 x 1,3 - 30) =", (0.7 * 10 + 0.3 * 22).toFixed(2))
	w.me.agility = 10
	N.resetBookCache()
	show("livre, agilité 10 (Kassbi)", N.planBeam(w.me, w.context, w.profile, { deepen: false, depth: 1, approaching: () => false }))
	console.log("  moteur : 0,99 x 10 + 0,01 x 22 =", (0.99 * 10 + 0.01 * 22).toFixed(2))
}
console.log("\n=== Plancher sur la moyenne : étincelle réelle 8-16, force 160 (20,8 à 41,6 ; moyenne 31,2) contre bouclier absolu A ===")
for (const A of [0, 21, 31.2, 34, 41.6]) {
	const lo = 8 * 2.6, hi = 16 * 2.6
	const engine = A >= hi ? 0 : A <= lo ? (lo + hi) / 2 - A : (hi - A) ** 2 / (2 * (hi - lo))
	console.log(`  A = ${A} : livre ${(Math.max(0, 31.2 - A)).toFixed(2)} ; espérance moteur ${engine.toFixed(2)} par étincelle`)
}
