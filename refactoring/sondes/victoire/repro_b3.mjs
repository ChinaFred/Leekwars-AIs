// (b) soin : grille Poireautecteur (kit réel, sagesse 70, bandage 21,25 par lancer), poids actuels (selfHeal 2) et poids par défaut.
import { load, world, poireautecteurKit } from "./world.mjs"
const M = await load(process.argv[2] ?? "/home/user/Leekwars-AIs/dist")
const HEALER = { attack: 1, kill: 0.5, defense: 0.5, shield: 0, selfHeal: 2, allyHeal: 2, allyBoost: 0.5, progress: 1.25, survival: 1 }
for (const [label, weights] of [["selfHeal 2 (Poireautecteur actuel)", HEALER], ["selfHeal 0,5 (défaut)", undefined]]) {
	const table = {}
	let refused = 0, withWin = 0
	for (const danger of [0, 10, 20, 30, 40, 52, 60]) for (const L of [5, 10, 15, 20, 30, 40, 50, 60]) for (const life of [60, 120, 180]) for (const dist of [5, 8]) {
		const w = world(M, { ...poireautecteurKit(), me: [8, 5], mp: 4, tp: 10, life, maxLife: 218, strength: 0, agility: 0, wisdom: 70, resistance: 0, level: 7, enemyMp: 3,
			enemies: [[8 + dist, 5, L, { maxLife: 258, mp: 3 }]], danger: () => danger, weights })
		const r = M.planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true, stanceOf: () => "aggressive", approaching: () => true, retreating: () => false })
		const first = r.result.best.steps[0]
		if (!r.trace.candidates.some((c) => c.outcome.won)) continue
		withWin++
		if (!first.outcome.won) { refused++; table[danger] = (table[danger] ?? 0) + 1 }
	}
	console.log(`${label} : ${refused} refus sur ${withWin} états avec victoire disponible ; par danger de la case :`, JSON.stringify(table))
}
