import assert from "node:assert/strict"
import test from "node:test"
import { StagnationTracker } from "../dist/Classes/Context/StagnationTracker.js"
import { ThreatMap } from "../dist/Classes/Context/ThreatMap.js"
import { planBeam } from "../dist/Classes/Plannification/BookPlanner.js"
import { KILL_CERTAINTY } from "../dist/Classes/Plannification/BeamKill.js"
import { LeekProfile } from "../dist/Classes/LeekProfile.js"
import { installGlobals } from "./helpers/turn-world.mjs"
import { cells, at, world, KASSBI_STUCK, ENEMY_CORNER, firingZone, walkDistances } from "./helpers/fight-54940819-world.mjs"

// Combat 55039476 : nul en 64 tours, l'ennemi tient sa distance (kite), cycle de 6 tours sans tir (0 à 3 PT utilisés, `passive`
// qui monte). Monde du combat 54940819 (carte et armes de ce test), ennemi qui alterne deux cases voisines (il « bouge » : la
// sortie de stagnation, réservée aux ennemis immobiles, ne s'applique pas). Fiche 307 : la règle à seuil qui jouait une marche à la
// place du livre après `PASSIVE_APPROACH_TURNS` = 3 tours passifs (`PassiveApproach.ts`, sans un PT, garde 0,75 × mes PV) est retirée.
// Le livre joue à chaque tour ; son score porte l'approche : progrès en marche vers la zone de tir (fiche 307, commit 1) et éclaireur
// d'approche (fiche 115). Il ne reste que sa garde létale (danger exposé >= mes PV), plus de garde à 0,75 × mes PV.
installGlobals()
const quiet = (action) => { const original = console.log; try { console.log = () => {}; return action() } finally { console.log = original } }

/** Compteur après `idle` tours sans dégâts, Kassbi immobile en 187, ennemi alternant entre deux cases voisines. */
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
/** Distance de marche à la zone de tir de Kassbi (machine_gun, neutrino, ice, rock), aides du monde : BFS indépendant du livre. */
const walkOf = (enemy) => walkDistances(firingZone(enemy), [enemy])

/** `turn()` de Kassbi aux tours 11 à 18, Kassbi en 187 au début de chaque tour, ennemi qui alterne ; journal et actions de chaque tour. */
async function turns(options = {}) {
	const { turn } = await import("../dist/Main/Kassbi_Book.js")
	const { stagnation, enemyMemory } = await import("../dist/Brain/TurnObservation.js")
	// Chaque scénario part d'un compteur neuf (passivité 0 au tour 11) : sinon il hérite des tours du scénario d'avant.
	Object.assign(stagnation, new StagnationTracker())
	const played = []
	for (let t = 11; t <= 18; t++) {
		const e = t % 2 === 0 ? ENEMY_CORNER : OTHER
		const w = world({ turn: t, k: KASSBI_STUCK, e, enemyLife: 60, ...options })
		const lines = [], original = console.log
		try { console.log = (message) => lines.push(String(message)); turn() } finally { console.log = original }
		// `advance` : avance nette de l'ennemi que le livre de ce tour a lue (fiche 214 ; null : aucun tour observé).
		played.push({ t, passive: stagnation.passiveTurns, events: [...w.me.events], lines, walk: walkOf(e), end: w.me.cell.id,
			advance: enemyMemory.stanceOf(w.enemy.id)?.advance ?? null })
	}
	return played
}

test("turn(): from the old threshold on, the book still plays every turn and walks toward the firing zone (no forced approach, no reserve plan)", async () => {
	const played = await turns()
	assert.ok(played.filter((m) => m.passive >= 3).length >= 4, JSON.stringify(played.map(({ t, passive }) => ({ t, passive }))))
	for (const m of played) {
		const summary = JSON.stringify({ t: m.t, passive: m.passive, events: m.events })
		assert.ok(m.lines.some((line) => line.startsWith("[Book] chosen:")), `the book plays: ${summary}`)
		assert.ok(!m.lines.some((line) => line.includes("passive approach") || line.includes("book search skipped")), summary)
		assert.ok(!m.lines.some((line) => line.startsWith("[Reserve]")), `no reserve plan: ${summary}`)
		assert.ok(m.walk.get(m.end) < m.walk.get(KASSBI_STUCK), `closer to the firing zone by walking: ${summary}, ${m.walk.get(KASSBI_STUCK)} -> ${m.walk.get(m.end)}`)
	}
})

// Fiche 123 : « marche + casque » (Motivation et protéine au tour 2) et « marche + Motivation » valent autant (97,0 : l'enchaînement gagne au
// tour 3, plus rien ne compte au-delà) ; l'ordre du tri, que le crédit des bonus au-delà des tours simulés déplace, prend le casque. La
// marche porte une puce prête qui coûte des PT, et le boost prêt est dans l'enchaînement retenu, quand dv3 vient (modèle par défaut).
// Fiche 214 : l'ennemi de `turn()` alterne deux cases voisines ; observé, son avance nette est nulle et il tient sa distance aux tours
// simulés. Avant, il était simulé en marche de ses 4 PM un tour sur deux : la marche portait le casque (danger 0 sur sa case) et
// l'enchaînement des boosts pour un contact qui ne venait pas. Après : la marche vers la zone de tir ne dépense aucun PT en puce.
// Fiche 142 (critique espéré sur mes boucliers : casque 16,5 → 16,55 à l'agilité 10) : l'égalité entre « marche + protéine », puis Motivation et
// casque, et « marche + protéine + casque » se rompt (90,286 → 90,390) ; la marche porte la protéine et le casque, le boost est au tour 1 de
// l'enchaînement, plus aux tours suivants : la vérification porte sur tout l'enchaînement.
test("turn(), boosts ready: the walk carries a ready chip and the chain a ready boost when the enemy comes; none against the fight's enemy that holds (fiche 214)", async () => {
	const coming = world({ turn: 11, k: KASSBI_STUCK, e: OTHER, enemyLife: 189, boosts: true })
	const [walk, ...later] = quiet(() => planBeam(coming.me, coming.context, KASSBI, {})).result.best.steps
	assert.ok(walkOf(OTHER).get(walk.finalCell.id) < walkOf(OTHER).get(KASSBI_STUCK) && walk.supports.length + walk.boosts.length > 0,
		`turn 1: a walk carrying a ready chip (${walk.key})`)
	assert.ok([walk, ...later].some((step) => step.boosts.length > 0), "a ready boost in the chain")
	const played = await turns({ boosts: true, enemyLife: 189 })
	const observed = played.filter((m) => m.passive >= 3 && m.advance !== null)
	assert.ok(observed.length >= 4, JSON.stringify(played.map(({ t, passive, advance, events }) => ({ t, passive, advance, events }))))
	for (const m of observed) {
		assert.ok(m.advance <= 0, `T${m.t}: net advance ${m.advance}`)
		assert.ok(m.walk.get(m.end) < m.walk.get(KASSBI_STUCK) && m.events[0].startsWith("move:"), JSON.stringify(m.events))
		assert.ok(!m.events.some((event) => event.startsWith("chip:")), `T${m.t}: no TP on a chip no shot follows: ${JSON.stringify(m.events)}`)
	}
})

test("lethal guard only: every closer cell lethal -> the book stays; a cell under my life but above 0.75 x my life is the score's call", () => {
	const tracker = passive(4)
	let w = world({ turn: 16, e: OTHER, stagnation: tracker, dangerOverride: (cell) => cell.id === KASSBI_STUCK ? null : 1e6 })
	let first = quiet(() => planBeam(w.me, w.context, KASSBI, {})).result.best.steps[0]
	assert.deepEqual([first.finalCell.id, first.lethal], [KASSBI_STUCK, false], "never a lethal cell while staying is not lethal")
	// Ancienne garde (0,75 × 339 = 254,25) : la case de l'approche passive à ce danger était refusée. Le livre la juge : son tour 1 y est
	// noté avec 0,5 × 260 d'exposition, non mortel (260 < 339 PV).
	w = world({ turn: 16, e: OTHER, stagnation: tracker, dangerOverride: (cell) => cell.id === 151 ? 260 : null })
	const run = quiet(() => planBeam(w.me, w.context, KASSBI, {}))
	const on151 = run.trace.candidates.filter((step) => step.finalCell.id === 151 && step.target === null)
	assert.ok(on151.length > 0 && on151.every((step) => !step.lethal && step.danger === 260), "a candidate, not lethal")
	first = run.result.best.steps[0]
	assert.ok(first.finalCell.id !== 151 && first.danger < 260, "the score prefers a safer approach")
})

test("exposure preference (fight 55085902): a safe cell wins although closer cells by walking are exposed", () => {
	const tracker = passive(4)
	const walk = walkOf(OTHER)
	const open = world({ turn: 16, e: OTHER, stagnation: tracker })
	const safe = quiet(() => planBeam(open.me, open.context, KASSBI, {})).result.best.steps[0]
	assert.equal(safe.danger, 0)
	// Les cases plus proches à pied que la case choisie passent à 100 : exposées, non mortelles.
	const w = world({ turn: 16, e: OTHER, stagnation: tracker, dangerOverride: (cell) => walk.get(cell.id) < walk.get(safe.finalCell.id) ? 100 : null })
	const first = quiet(() => planBeam(w.me, w.context, KASSBI, {})).result.best.steps[0]
	assert.equal(first.danger, 0, "the safe approach")
	assert.ok(walk.get(first.finalCell.id) < walk.get(KASSBI_STUCK), "it still approaches by walking")
})

// Bande exposée (danger 100 sur toute case sauf la mienne, 339 PV) : l'approche passive la traversait sans un PT. Le livre la traverse
// quand ses tirs des tours suivants la paient (ennemi qui avance, modèle par défaut) ; contre l'ennemi du combat, qui tient sa distance
// (posture lue en mémoire par `turn()`), il attend. C'est le cas du facteur de passivité de la fiche 307 (poids du danger réduit après des
// tours passifs), que l'éleveur a choisi de ne pas ajouter tant que le banc ne montre pas un livre passif.
// Fiche 180 : le score traverse la bande au tour simulé 2, non plus au tour joué. Avant, les 5 nœuds du niveau 2 étaient des copies finies
// de « traverser tout de suite, gagner au tour 2 » (9,0) : « unanimous turn 1 », niveau 3 jamais ouvert. Une copie finie par tour 1 : le
// niveau 3 développe « attendre sur ma case, traverser au tour 2, gagner au tour 3 » (17,5 : l'exposition du tour 2 pèse 0,6, celle du tour
// joué 1). Le plan traverse toujours, payé par le tir d'un tour suivant ; traverser tout de suite reste au faisceau, en dessous.
// Fiche 188 : la victoire prévue au tour simulé 2 compte à c_1 = 0,79, celle du tour 3 à c_2 = 0,49 (parts réalisées mesurées). Traverser
// tout de suite et gagner au tour 2 (−6,6) repasse devant attendre, traverser au tour 2 et gagner au tour 3 (−7,7), qui reste au faisceau ;
// aucun des deux n'est plus payé (avant : 9,0 et 17,5). Contre l'ennemi du combat, le livre attend toujours.
test("exposed band: crossed by the book's chain, now when the win of the next turn is the more certain (fiche 188); against an enemy that keeps its distance, the book waits at equal life shares and walks in when ahead", async () => {
	const tracker = passive(4)
	const band = (cell) => cell.id === KASSBI_STUCK ? null : 100
	const w = world({ turn: 16, e: OTHER, stagnation: tracker, dangerOverride: band })
	const walk = walkOf(OTHER)
	const { best, beam } = quiet(() => planBeam(w.me, w.context, KASSBI, {})).result
	const crosses = (step) => walk.get(step.finalCell.id) < walk.get(KASSBI_STUCK) && step.danger >= 100
	assert.ok(crosses(best.steps[0]), "the played turn crosses the band")
	assert.deepEqual([best.steps[1].outcome.won, best.steps[1].win?.last, best.steps[1].win?.chance], [false, true, KILL_CERTAINTY[1]],
		"the next turn wins at c_1")
	const later = beam.find((node) => node.steps[0].finalCell.id === KASSBI_STUCK && node.steps.slice(1).some(crosses))
	assert.ok(later !== undefined && later.score < best.score && later.steps.at(-1).win?.chance === KILL_CERTAINTY[2],
		"waiting, crossing at the next turn and winning at c_2 stays in the beam, below")
	const native = ThreatMap.prototype.dangerAt
	ThreatMap.prototype.dangerAt = function (cell) { const value = native.call(this, cell); return value === null ? null : cell.id === Fight.me.cell.id ? value : 100 }
	try {
		// À parts de vie égales (ennemi intact, avance 1), le livre attend sur sa case sûre jusqu'au 6e tour passif ; au 7e, l'égalité passive
		// (`BookLead.evenPassiveFactor`, 16 décembre 2026) fait payer moitié prix sa perte attendue (`lead x0.5`).
		const played = await turns({ enemyLife: 189 })
		assert.ok(played.some((x) => x.passive >= 7), JSON.stringify(played.map(({ t, passive }) => ({ t, passive }))))
		for (const m of played.filter((x) => x.passive >= 3)) {
			assert.ok(m.lines.some((line) => line.startsWith("[Book] chosen:")), `T${m.t}`)
			if (m.passive >= 7) {
				assert.ok(m.lines.some((line) => line.startsWith("[Book] profile") && line.includes(", lead x0.5")), `T${m.t}: even life, 7th passive turn: half price`)
				continue
			}
			assert.ok(!m.lines.some((line) => line.includes(", lead x")), `T${m.t}: no lead at equal life shares`)
			assert.deepEqual(m.events, [], `T${m.t}: the book waits on its safe cell`)
		}
		// Avance (`BookLead.ts`, combat 55743785) : l'ennemi du combat est à 60 PV sur 189 et moi à 339 sur 339 ; un PV de ma perte attendue
		// coûte 0,32, puis 0,16 au 3e tour sans dégât infligé et 0 au 4e (avance passive) ; le livre entre dans la bande vers sa zone de tir au lieu d'attendre.
		const ahead = await turns()
		for (const m of ahead.filter((x) => x.passive >= 3)) {
			assert.ok(m.lines.some((line) => line.startsWith("[Book] profile") && /, lead x0(\.\d+)?[:,]/.test(line)), `T${m.t}: lead in the journal`)
			assert.ok(m.events.length > 0 && m.walk.get(m.end) < m.walk.get(KASSBI_STUCK), `T${m.t}: ahead, the book walks into the band: ${JSON.stringify(m.events)}`)
		}
	} finally {
		ThreatMap.prototype.dangerAt = native
	}
})
