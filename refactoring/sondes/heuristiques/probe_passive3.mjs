// Remplacer le court-circuit par le score : le faisceau lit déjà un facteur de risque (DuelState.riskScale). Bande exposée (danger 100 partout
// sauf ma case, PV 339) : l'approche passive la franchit ; que fait le livre avec un poids du danger x1, x0,5, x0 ?
import { installGlobals } from "/home/user/Leekwars-AIs/tests/helpers/turn-world.mjs"
import { cells, at, world, distance, KASSBI_STUCK, ENEMY_CORNER } from "/home/user/Leekwars-AIs/tests/helpers/fight-54940819-world.mjs"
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
const text = (run, s) => `[${s.shotCell.id}>${s.finalCell.id} ${names(run, s)}${s.boosts.length ? " boost:" + s.boosts.map((b) => b.chip.name).join("+") : ""} dmg ${s.outcome.damage.toFixed(1)} danger ${Number(s.danger).toFixed(1)} s ${s.score.toFixed(1)}]`
const override = (cell) => cell.id === KASSBI_STUCK ? null : 100
const tracker = passive(PASSIVE_APPROACH_TURNS + 1)
let w = world({ turn: 16, e: OTHER, stagnation: tracker, dangerOverride: override, enemyLife: 189 })
const walk = quiet(() => passiveApproach(w.me, w.context))
console.log(`approche passive : vers ${walk?.destination.id}, danger ${walk?.danger}, marche ${walk?.stagnation.walkBefore} -> ${walk?.stagnation.walkAfter}, PT 0`)
for (const scale of [1, 0.5, 0]) for (const width of [5, 20]) {
	w = world({ turn: 16, e: OTHER, dangerOverride: override, enemyLife: 189 })
	const standoff = scale === 1 ? undefined : { active: true, accept: 1, riskScale: scale, beyond: 0 }
	const run = quiet(() => planBeam(w.me, w.context, kassbi, { standoff, width }))
	const top = run.result.beam[0]
	console.log(`livre, poids du danger x${scale}, largeur ${width} : ${top.score.toFixed(1)} ${top.steps.map((s) => text(run, s)).join(" ")}`)
}
