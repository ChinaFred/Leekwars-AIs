// Que choisit le SCORE du livre dans l'état où l'approche passive joue à sa place ? Monde du test passive-approach-fight-55039476 (aide du dépôt).
import { installGlobals } from "/home/user/Leekwars-AIs/tests/helpers/turn-world.mjs"
import { cells, at, world, distance, KASSBI_STUCK, ENEMY_CORNER, firingZone, walkDistances } from "/home/user/Leekwars-AIs/tests/helpers/fight-54940819-world.mjs"
const { passiveApproach, PASSIVE_APPROACH_TURNS } = await import("/home/user/Leekwars-AIs/dist/Classes/Plannification/PassiveApproach.js")
const { StagnationTracker } = await import("/home/user/Leekwars-AIs/dist/Classes/Context/StagnationTracker.js")
const { planBeam } = await import("/home/user/Leekwars-AIs/dist/Classes/Plannification/BookPlanner.js")
const { LeekProfile } = await import("/home/user/Leekwars-AIs/dist/Classes/LeekProfile.js")
installGlobals()
const quiet = (action) => { const original = console.log; try { console.log = () => {}; return action() } finally { console.log = original } }
const east = at(cells[ENEMY_CORNER].x + 1, cells[ENEMY_CORNER].y)
const OTHER = east && !east.obstacle ? east.id : at(cells[ENEMY_CORNER].x, cells[ENEMY_CORNER].y + 1).id
function passive(idle) {
	const tracker = new StagnationTracker()
	tracker.observe(11, 60, 11)
	for (let turn = 12; turn < 12 + idle; turn++) { tracker.noteEnemyPositions(String(turn % 2 === 0 ? ENEMY_CORNER : OTHER)); tracker.observe(turn, 60, 11, 0, 1) }
	return tracker
}
const kassbi = new LeekProfile({ attack: 1, kill: 0.5, defense: 0.5, shield: 0, selfHeal: 0.5, allyHeal: 0.5, allyBoost: 0.5, progress: 1.25, survival: 1 })
const names = (run, step) => step.combo.items.map((i) => run.catalog.book.items[i].ref.name).join("+") || "-"
const text = (run, s) => `[${s.shotCell.id}>${s.finalCell.id} ${names(run, s)}${s.boosts.length ? " boost:" + s.boosts.map((b) => b.chip.name).join("+") : ""}${s.supports.length ? " support:" + s.supports.map((x) => x.chip.name).join("+") : ""} dmg ${s.outcome.damage.toFixed(1)} danger ${Number(s.danger).toFixed(1)} s ${s.score.toFixed(1)}]`
for (const [label, opts] of [["monde du test (danger réel)", {}], ["ennemi à 189 PV (plein)", { enemyLife: 189 }], ["boosts prêts", { boosts: true }]]) {
	const tracker = passive(PASSIVE_APPROACH_TURNS + 1)
	let w = world({ turn: 16, e: OTHER, stagnation: tracker, ...opts })
	const walk = quiet(() => passiveApproach(w.me, w.context))
	console.log(`\n=== ${label} : passifs ${tracker.passiveTurns}, moi en ${w.me.cell.id} (PV ${w.me.life}), ennemi en ${w.enemy.cell.id}, distance ${distance(w.me.cell, w.enemy.cell)}`)
	console.log("  approche passive :", walk === null ? "null" : `vers ${walk.destination.id}, ${walk.afterMp} PM, danger ${walk.danger}, marche ${walk.stagnation.walkBefore} -> ${walk.stagnation.walkAfter}, PT prévus ${walk.tpUsed}`)
	w = world({ turn: 16, e: OTHER, stagnation: tracker, ...opts })
	const run = quiet(() => planBeam(w.me, w.context, kassbi, {}))
	if (run === null) { console.log("  livre : null"); continue }
	for (const node of run.result.beam.slice(0, 3)) console.log(`  livre ${node.score.toFixed(1)} : ${node.steps.map((s) => text(run, s)).join(" ")}`)
	if (walk !== null) {
		const same = run.trace.candidates.filter((s) => s.finalCell.id === walk.destination.id).sort((a, b) => b.score - a.score)
		console.log(`  candidats du livre finissant sur la case de l'approche passive (${walk.destination.id}) : ${same.length}` + (same.length ? ` ; meilleur ${text(run, same[0])}` : ""))
		const best = run.result.beam[0].steps[0]
		console.log(`  1er tour retenu par le score : ${text(run, best)} ; danger de la case passive ${w.threat.dangerAt(walk.destination)} ; de ma case ${w.threat.dangerAt(w.me.cell)}`)
	}
}
