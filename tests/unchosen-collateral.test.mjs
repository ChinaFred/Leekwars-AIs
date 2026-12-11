import assert from "node:assert/strict"
import test from "node:test"

// Fiche 323, journal. Au tour d'un bulbe, le livre retire du score d'une étape le prix du collatéral (fiche 308, `BeamEnv.collateral`) : la perte
// attendue de ses entités amies sous les coups de zone ennemis qui visent sa case finale. La ligne `[Book] unchosen with more damage` disait
// « lethal » de 28 tours inactifs des bulbes alors que, sur 6 tours instrumentés (55431791 T3/T4, 55446392 T8/T9, 55447466 T7, 55447554 T13), ce
// collatéral (121 à 469) dépassait de loin le coût de mort (1,7 à 8,6). L'étape porte les deux termes ; `unchosen` écrit le motif `collateral`
// quand le premier dépasse le second. Ni le prix ni le score ne changent.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { unchosen } = await import("../dist/Classes/Plannification/BookJournal.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const quiet = new LogConfig(); quiet.setAll(false); initLeekLogging(quiet)

/** Étape de journal faite à la main : ce que lisent `unchosen` et `describe`. */
function step(key, damage, { score = 0, lethal = false, death, deathCost = 0, collateral = 0, danger = 0, limit = 300 } = {}) {
	return {
		key, group: key, shotCell: { id: 10 }, finalCell: { id: 11 }, combo: { items: [0] }, follow: null, plan: { variant: {}, state: {} }, boosts: [], supports: [],
		allyAid: null, summon: null, outcome: { damage, heal: 0, won: false }, danger, score, lethal, limit, fleePenalty: 0,
		deathCost, collateral, ...(death === undefined ? {} : { death })
	}
}
const items = [{ ref: { name: "stalactite" } }]
/** Ligne `unchosen` du tour où l'étape choisie `chosen` ne tire pas et où `alt` inflige plus (groupe de `alt` raffiné, sans repli trouvé). */
function why(alt) {
	const chosen = step("idle", 0, { score: 3.2 })
	const trace = { candidates: [chosen, alt], groups: new Map([[alt.group, { retreat: null, reachedMp: 3 }]]), retreat: true }
	return unchosen({ steps: [chosen], score: 28.4 }, [], trace, items, 3)
}

test("unchosen (fiche 323): the collateral removed from the shot's score leads the reason when it exceeds its death cost", () => {
	// 55446392 T8 (ordre de grandeur relevé par le stratège) : tir mortel, chance 0,08, coût de mort 1,7 ; collatéral 121.
	const line = why(step("shot", 152.6, { score: -60, lethal: true, death: 0.08, deathCost: 1.7, collateral: 121, danger: 277.5, limit: 250 }))
	assert.match(line, / reason: collateral 121\.0 > death cost 1\.7; not kept in the beam \(step score -60\.0; chosen: step score 3\.2, chain total 28\.4\); lethal, death chance 0\.08 \(danger 277\.5 >= limit 250\.0\); no cell with a lower danger within 3 MP/)
	// Le coût de mort l'emporte : motif inchangé.
	assert.match(why(step("shot", 152.6, { score: -60, lethal: true, death: 0.5, deathCost: 140, collateral: 121, danger: 400, limit: 250 })),
		/ reason: not kept in the beam .*; lethal, death chance 0\.50 /)
	// Sans collatéral : motif inchangé.
	assert.match(why(step("shot", 152.6, { score: -60, lethal: true, death: 0.08, deathCost: 1.7, danger: 277.5, limit: 250 })), / reason: not kept in the beam .*; lethal, death chance 0\.08 /)
	// Étape non mortelle (coût de mort nul) : le collatéral, puis les totaux d'enchaînement.
	assert.match(why(step("shot", 40, { score: -5, collateral: 50 })), / reason: collateral 50\.0 > death cost 0\.0; not kept in the beam \(step score -5\.0; /)
})

/** Grille 25 x 11 : moi (#1, étincelle 12 à 0-10, sans vue) en (6,5), un ennemi de 1000 PV en (10,5), un allié (#50) en (6,6). */
function world() {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const spark = { id: 14, name: "spark", cost: 3, cooldown: 0, currentCooldown: 0, minRange: 0, maxRange: 10, needsLos: false, launchType: 7, maxUses: -1, area: 1,
		features: [{ type: 1, minValue: 12, maxValue: 12, turns: 0, targets: 31, modifiers: 0 }] }
	const me = { id: 1, name: "me", level: 25, life: 300, maxLife: 300, mp: 3, tp: 10, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: null, weapons: [], chips: [spark], effects: [], launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: 1000, maxLife: 1000, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [], absoluteShield: 0,
		relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get("10,5") }
	enemy.cell.entity = enemy
	const ally = { id: 50, name: "ally", level: 25, life: 200, maxLife: 300, mp: 3, tp: 10, weapons: [], chips: [], absoluteShield: 0, relativeShield: 0,
		effects: [], launchedEffects: [], cell: cells.get("6,6") }
	ally.cell.entity = ally
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me, ally] }
	const reachable = computeReachableCells(me, me.mp, 1)
	// Collatéral : l'allié perd 40 + 5 y PV quelle que soit ma case finale (toutes les étapes en paient un, plus faible vers le haut).
	const collateral = (cell) => [{ id: ally.id, damage: 40 + 5 * cell.y }]
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) => [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: 0, breakdown: [] }])),
		{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSight: 0, lineOfSightCalls: 0 },
		undefined, undefined, undefined, collateral)
	return { me, ally, context: { reachable, threat }, profile: new LeekProfile() }
}

test("book step (fiche 323): a step of the played turn carries the collateral price removed from its score, the score is unchanged", () => {
	const run = (collateral) => {
		const w = world()
		return planBeam(w.me, w.context, w.profile, { depth: 1, deepen: true, allies: [w.ally], collateral })
	}
	const priced = run(true)
	const plain = new Map(run(false).trace.candidates.map((candidate) => [candidate.key, candidate.score]))
	let charged = 0
	// Étapes construites par les deux recherches (le prix change ce que la sélection construit).
	for (const candidate of priced.trace.candidates) {
		if (!plain.has(candidate.key)) continue
		// Le prix porté est exactement l'écart de score entre les deux recherches : rien d'autre ne change.
		assert.ok(Math.abs(candidate.score + candidate.collateral - plain.get(candidate.key)) < 1e-9, `${candidate.key}: ${candidate.score} + ${candidate.collateral}`)
		if (candidate.collateral > 0) charged++
	}
	assert.ok(charged > 0, "some steps pay a collateral")
})

// Fiche 329 (ticket HQ 101, 55699325 T12) : « reason: lethal » laissait croire que la létalité exclut un plan. Le coût de mort est dans le score :
// le plan écarté (-1233.9, chance de mort 0,94) était au faisceau et a perdu au total d'enchaînement (-1292.2 contre -1281.2). Le comparatif
// qui a décidé vient en tête, la létalité en complément.
test("unchosen (fiche 329): a lethal discarded plan shows the chain totals that decided, its lethality follows", () => {
	const chosen = step("idle", 0, { score: 3.2 })
	const alt = step("sword", 152.6, { score: -1233.9, lethal: true, death: 0.94, deathCost: 900, danger: 707.6, limit: 37.5 })
	const trace = { candidates: [chosen, alt], groups: new Map([[alt.group, { retreat: null, reachedMp: 3 }]]), retreat: true }
	const line = unchosen({ steps: [chosen], score: -1281.2 }, [{ steps: [alt], score: -1292.2 }], trace, items, 3)
	assert.match(line, / reason: chain total -1292\.2 < -1281\.2; lethal, death chance 0\.94 \(danger 707\.6 >= limit 37\.5\); no cell with a lower danger within 3 MP/)
	// Écarté non gardé au faisceau : même ordre.
	assert.match(unchosen({ steps: [chosen], score: -1281.2 }, [], trace, items, 3), / reason: not kept in the beam \(step score -1233\.9; chosen: step score 3\.2, chain total -1281\.2\); lethal, death chance 0\.94 /)
})
