// Vérif : danger des tours simulés figé sur la carte du tour 1 alors que l'ennemi simulé avance (dist/ actuel, copie A).
import { load, world, CHIPS } from "./world.mjs"
const here = new URL(".", import.meta.url).pathname
const A = await load(here + "A")
const xy = (c) => `(${c.x},${c.y})`
function run(label, enemyAt, radius, opts = {}) {
	const parts = (cell) => [{ enemyId: 2, damage: Math.abs(cell.x - enemyAt[0]) + Math.abs(cell.y - enemyAt[1]) <= radius ? 100 : 0 }]
	const w = world(A, { me: [2, 5], tp: 10, mp: 3, chips: [CHIPS.rock()], enemies: [[enemyAt[0], enemyAt[1], 1000]], parts, enemyMp: 5 })
	const r = A.planBeam(w.me, w.context, w.profile, { deepen: true, depth: 3, ...opts })
	console.log(`== ${label} : ennemi réel en (${enemyAt}), danger réel 100 à ${radius} cases ou moins, il avance de 5 PM par tour simulé`)
	const best = r.result.best
	best.steps.forEach((s, k) => {
		const e = s.plan.state.enemies[0].cell
		const after = k + 1 < best.steps.length ? best.steps[k + 1].plan.state.enemies[0].cell : best.state.enemies[0].cell
		const dNow = Math.abs(s.finalCell.x - e.x) + Math.abs(s.finalCell.y - e.y)
		const dAfter = Math.abs(s.finalCell.x - after.x) + Math.abs(s.finalCell.y - after.y)
		console.log(`   tour ${k + 1} : je finis en ${xy(s.finalCell)} ; ennemi simulé ${xy(e)} (distance ${dNow}), puis il avance en ${xy(after)} (distance ${dAfter}) ; dégâts ${s.outcome.damage.toFixed(1)} ; danger retenu ${s.danger} ; vrai danger si la menace suivait : ${dNow <= radius ? 100 : 0}`)
	})
	console.log(`   score ${best.score.toFixed(2)}`)
}
run("carte du tour 1 toute à 0", [18, 5], 6)
run("ennemi plus près : la carte du tour 1 contient du danger", [13, 5], 6)
