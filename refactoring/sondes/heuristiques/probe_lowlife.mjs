// Seuil de 50 % de PV des boosts dans le livre : mêmes PV absolus (110), même monde ; seul maxLife change (540 : ratio 0,20 ; 220 : ratio 0,50).
// Kassbi n'a ni soin ni coffre ici : maxLife n'entre ailleurs dans le livre que par ce seuil (boosts, duel).
import { world, planBeam, show } from "./world.mjs"
const stay = (enemy) => enemy.cell
const lethalNear = (ex, ey, radius, value) => (cell) => Math.abs(cell.x - ex) + Math.abs(cell.y - ey) <= radius ? value : 0
// S1 — reconstitution de 55082504 T12 : ennemi 447 PV, bouclier absolu 73, à 12 cases ; danger 527 à 9 cases ou moins de lui, 0 au-delà.
for (const maxLife of [540, 220]) {
	const w = world({ me: [4, 7], life: 110, maxLife, enemies: [[16, 7, 447, { absoluteShield: 73 }]], danger: lethalNear(16, 7, 9, 527) })
	const run = planBeam(w.me, w.context, w.profile, { mover: stay })
	show(`S1 PV 110/${maxLife} (ratio ${(110 / maxLife).toFixed(2)}), cible à bouclier absolu 73, zone létale à 9 cases`, run)
}
// S2 — sans bouclier adverse, même géométrie : le boost est-il choisi quand il reste des PT ?
for (const maxLife of [540, 220]) {
	const w = world({ me: [4, 7], life: 110, maxLife, enemies: [[16, 7, 447]], danger: lethalNear(16, 7, 9, 527) })
	show(`S2 PV 110/${maxLife}, cible sans bouclier, zone létale à 9 cases`, planBeam(w.me, w.context, w.profile, { mover: stay }))
}
// S3 — à portée de tout (distance 5), danger modéré 60 partout, cible 400 PV : le score préfère-t-il le boost aux tirs ?
for (const maxLife of [540, 220]) {
	const w = world({ me: [11, 7], life: 110, maxLife, enemies: [[16, 7, 400]], danger: () => 60 })
	show(`S3 PV 110/${maxLife}, cible à 5 cases, danger 60 partout`, planBeam(w.me, w.context, w.profile, { mover: stay }))
}
// S4 — mise à mort avec la protéine : cible 190 PV à 9 cases (portée étincelle/flash seulement), PV 110.
for (const maxLife of [540, 220]) {
	const w = world({ me: [7, 7], life: 110, maxLife, mp: 0, enemies: [[16, 7, 150]], danger: () => 100 })
	show(`S4 PV 110/${maxLife}, 0 PM, cible 150 PV à 9 cases, danger 100 partout (mise à mort avec protéine ?)`, planBeam(w.me, w.context, w.profile, { mover: stay }))
}
