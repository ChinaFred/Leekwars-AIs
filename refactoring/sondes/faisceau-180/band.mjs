// Sonde fiche 180 : monde « bande exposée » de tests/passive-approach-fight-55039476.test.mjs, faisceau de chaque niveau.
// Copié dans tree/<côté>/tests/ ; node tree/<côté>/tests/band.mjs
import { StagnationTracker } from "../dist/Classes/Context/StagnationTracker.js"
import { planBeam } from "../dist/Classes/Plannification/BookPlanner.js"
import { LeekProfile } from "../dist/Classes/LeekProfile.js"
import { installGlobals } from "./helpers/turn-world.mjs"
import { cells, at, world, KASSBI_STUCK, ENEMY_CORNER, firingZone, walkDistances } from "./helpers/fight-54940819-world.mjs"

installGlobals()
const quiet = (action) => { const original = console.log; try { console.log = () => {}; return action() } finally { console.log = original } }
function passive(idle) {
	const tracker = new StagnationTracker()
	const e = (turn) => turn % 2 === 0 ? ENEMY_CORNER : OTHER
	tracker.observe(11, 60, 11)
	for (let turn = 12; turn < 12 + idle; turn++) {
		tracker.noteEnemyPositions(String(e(turn)))
		tracker.observe(turn, 60, 11, 0, 1)
	}
	return tracker
}
const east = at(cells[ENEMY_CORNER].x + 1, cells[ENEMY_CORNER].y)
const OTHER = east && !east.obstacle ? east.id : at(cells[ENEMY_CORNER].x, cells[ENEMY_CORNER].y + 1).id
const KASSBI = new LeekProfile({ attack: 1, kill: 0.5, defense: 1, shield: 0, selfHeal: 0.5, allyHeal: 0.5, allyBoost: 0.5, progress: 1.25, survival: 1 })
const walk = walkDistances(firingZone(OTHER), [OTHER])
const band = (cell) => cell.id === KASSBI_STUCK ? null : 100
const w = world({ turn: 16, e: OTHER, stagnation: passive(4), dangerOverride: band })
const fmt = (n) => `${n.score.toFixed(1)} ${n.state.enemies.some((e) => e.life > 0) ? "" : "FINI "}` +
	n.steps.map((s) => `[${s.finalCell?.id}(w${walk.get(s.finalCell?.id)}) d${s.danger} dmg${s.outcome.damage.toFixed(0)} s${s.score.toFixed(1)}${s.outcome.won ? " won" : ""}]`).join(" ")
globalThis.__F180_dump = (k, beam, next) => {
	console.error(`level ${k + 1}: ${next.length} nodes, kept ${beam.length}`)
	for (const n of beam) console.error("   " + fmt(n))
}
const run = quiet(() => planBeam(w.me, w.context, KASSBI, {}))
console.error("stuck walk", walk.get(KASSBI_STUCK), "depth", run.result.depth, "skipped", run.result.skipped)
console.error("best", fmt(run.result.best))
