import assert from "node:assert/strict"
import test from "node:test"
import { installGlobals } from "./helpers/turn-world.mjs"
import { cells, at, world, ENEMY_CORNER, KASSBI_STUCK, firingZone, walkDistances } from "./helpers/fight-54940819-world.mjs"

// Fiche 307, commit 1 : le progrès du livre (`TurnOutcome.progress`, compté sans dégât) est la distance de MARCHE gagnée vers la zone
// de tir (cases d'où un item du livre touche l'ennemi visé), plus la distance de Manhattan gagnée vers lui. Monde du combat 54940819
// (carte, obstacles, ligne de vue et armes du dépôt), ennemi en coin : depuis 187, la case 151 éloigne de l'ennemi à vol d'oiseau mais
// rapproche à pied de la zone de tir (7 → 5). Avant : progrès -2, note -2,5 ; le faisceau la classait derrière, et avec les boosts prêts
// il rendait « ne fait rien » (largeur 5 saturée de variantes à 0,0).
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
installGlobals()
const quiet = (action) => { const original = console.log; try { console.log = () => {}; return action() } finally { console.log = original } }
const east = at(cells[ENEMY_CORNER].x + 1, cells[ENEMY_CORNER].y)
const OTHER = east && !east.obstacle ? east.id : at(cells[ENEMY_CORNER].x, cells[ENEMY_CORNER].y + 1).id
const KASSBI = new LeekProfile({ attack: 1, kill: 0.5, defense: 1, shield: 0, selfHeal: 0.5, allyHeal: 0.5, allyBoost: 0.5, progress: 1.25, survival: 1 })
/** Distance de marche de chaque case à la zone de tir de Kassbi (machine_gun, neutrino, ice, rock), aides du monde : BFS indépendant. */
const walkOf = (enemy) => walkDistances(firingZone(enemy), [enemy])

test("walk progress: the no-shot candidate on 151 gains 2 steps toward the firing zone (7 -> 5) although it moves away as the crow flies", () => {
	const w = world({ turn: 16, e: OTHER })
	const walk = walkOf(OTHER)
	assert.deepEqual([w.me.cell.id, walk.get(KASSBI_STUCK), walk.get(151)], [KASSBI_STUCK, 7, 5])
	// Fiche 139 : le test lit chaque candidat du tour joué : construction complète (`everyCandidate`).
	const run = quiet(() => planBeam(w.me, w.context, KASSBI, { everyCandidate: true }))
	const idle = run.trace.candidates.filter((step) => step.finalCell.id === 151 && step.target === null && step.boosts.length === 0 && step.supports.length === 0)
	assert.ok(idle.length > 0, "a no-shot candidate ends on 151")
	for (const step of idle) {
		assert.equal(step.outcome.progress, 2)
		assert.equal(step.score, 2.5, "1,25 x 2 (before: -2,5)")
		assert.equal(step.retreat, true, "farther from the enemy as the crow flies: still a retreat for the flee penalty")
	}
	// Chaque candidat du tour 1 : progrès = marche de 187 à la zone de tir moins celle de sa case finale (BFS des aides du monde).
	for (const step of run.trace.candidates) assert.equal(step.outcome.progress, 7 - walk.get(step.finalCell.id), step.key)
})

test("walk progress, boosts ready: the beam no longer rests at width 5, it walks toward the firing zone", () => {
	const w = world({ turn: 16, e: OTHER, boosts: true })
	const walk = walkOf(OTHER)
	const run = quiet(() => planBeam(w.me, w.context, KASSBI, { width: 5 }))
	const first = run.result.best.steps[0]
	assert.ok(walk.get(first.finalCell.id) < walk.get(KASSBI_STUCK), `turn 1 ends closer by walking: ${first.key}`)
	assert.ok(run.result.best.score > 0, "before: a chain of « do nothing » at 0.0")
	assert.ok(run.result.best.steps.slice(1).some((step) => step.outcome.damage > 0), "a later turn shoots")
})

// Terrain du tour réel : la case réelle de l'ennemi reste bloquée ; sa case simulée n'est pas une case de tir (on ne s'y tient pas).
test("walk progress at simulated turns: the firing zone follows the enemy to its simulated cell", () => {
	const w = world({ turn: 16, e: OTHER, enemyMp: 4 })
	const run = quiet(() => planBeam(w.me, w.context, KASSBI, { depth: 2, deepen: true }))
	assert.ok(run.result.beam.some((node) => node.steps[1].plan.state.enemies[0].cell.id !== OTHER), "the enemy moves at the simulated turn")
	for (const node of run.result.beam) {
		const second = node.steps[1]
		const enemy = second.plan.state.enemies[0].cell.id
		const walk = walkDistances(firingZone(enemy).filter((id) => id !== enemy), [OTHER])
		const start = walk.get(second.plan.state.cell.id)
		assert.equal(second.outcome.progress, start - walk.get(second.finalCell.id), `${node.key} (enemy simulated on ${enemy})`)
	}
})
