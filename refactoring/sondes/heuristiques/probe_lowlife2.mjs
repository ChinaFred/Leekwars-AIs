// Risque de la suppression du seuil : sous 50 % de PV les variantes de boost reviennent ; saturent-elles le faisceau (largeur 5) ?
import { world, planBeam, show } from "./world.mjs"
const stay = (enemy) => enemy.cell
const band = (ex, ey, radius, value) => (cell) => Math.abs(cell.x - ex) + Math.abs(cell.y - ey) <= radius ? value : 0
for (const [label, opts, options] of [
	["A cible hors de portée ce tour (17 cases), danger nul", { me: [3, 7], enemies: [[20, 7, 447]] }, { mover: stay }],
	["B cible à 13 cases, bande de danger 60 à 9 cases ou moins", { me: [3, 7], enemies: [[16, 7, 447]], danger: band(16, 7, 9, 60) }, { mover: stay }],
	["C cible à 13 cases, ennemi qui avance (modèle par défaut), danger 60 à 9 cases", { me: [3, 7], enemies: [[16, 7, 447]], danger: band(16, 7, 9, 60) }, {}]
]) {
	for (const maxLife of [540, 220]) for (const width of [5, 20]) {
		const w = world({ life: 110, maxLife, ...opts })
		const run = planBeam(w.me, w.context, w.profile, { ...options, width })
		const top = run.result.beam[0]
		const s = top.steps[0]
		const names = s.combo.items.map((i) => run.catalog.book.items[i].ref.name).join("+") || "-"
		console.log(`${label} | PV 110/${maxLife} largeur ${width} : score ${top.score.toFixed(1)}, tour 1 [${s.shotCell.x},${s.shotCell.y}>${s.finalCell.x},${s.finalCell.y} ${names}${s.boosts.length ? " boost:" + s.boosts.map((b) => b.chip.name).join("+") : ""} dmg ${s.outcome.damage.toFixed(1)}], travail ${run.work}, profondeur ${run.result.depth}${run.result.cut ? ", coupe " + run.result.cut : ""}`)
	}
}
