import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { tablesFrom } from "../scripts/bench/items.mjs"

// Fiche 143 : effets de caractéristique sur la durée, table du moteur (leek-wars-generator, `Effect*.java`). Archive (882 combats, mesuré,
// `effects143.py`) : entraves ennemies sur moi 12 PM (6 combats) et 73 de force (2) ; les miennes 2 PM et 51 de force (GrosPoivreau, hache et
// destructeur) ; vulnérabilités ennemies sur moi 14 relatives (112 %) et 64 absolues (1 640 points, 39 combats) ; épée : 3 boucliers bruts de 8 %.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
globalThis.Fight = { turn: 1 }
const { castValueOf, expectedRound, isShackleType, signedValueOf, statEffectOf } = await import("../dist/Classes/Context/StatEffects.js")
const { bookItemOf } = await import("../dist/Classes/Plannification/BookItem.js")
const { catalogFor, resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { stayStill } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap, buildThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)
const near = (actual, expected, label) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} (expected ${expected})`)

const raw = JSON.parse(readFileSync(new URL("./data/items-55183452.json", import.meta.url), "utf8"))
const tables = tablesFrom(raw)
const weaponNamed = (name) => { const def = [...tables.weaponById.values()].find((weapon) => weapon.name === name); return { ...def, needsLos: def.los } }
const axe = weaponNamed("axe")
const destroyer = weaponNamed("destroyer")

test("engine table: shackles × magic, raw shields, vulnerabilities as negative shields (StatEffects)", () => {
	assert.deepEqual(statEffectOf(17), { stat: "mp", sign: -1, scale: "magic" })
	assert.deepEqual(statEffectOf(19), { stat: "strength", sign: -1, scale: "magic" })
	assert.deepEqual(statEffectOf(26), { stat: "relative", sign: -1, scale: "none" })
	assert.deepEqual(statEffectOf(54), { stat: "relative", sign: 1, scale: "none" })
	assert.deepEqual(statEffectOf(37), { stat: "absolute", sign: 1, scale: "none" })
	assert.deepEqual(statEffectOf(32), { stat: "tp", sign: 1, scale: "none", targets: true })
	assert.equal(statEffectOf(1), null, "damage is not a stat effect")
	assert.equal(statEffectOf(9), null, "debuff reduces effects, it sets no stat")
	assert.ok(isShackleType(17) && isShackleType(47) && isShackleType(65) && !isShackleType(26) && !isShackleType(3))
	assert.equal(signedValueOf({ type: 18, value: 2 }), -2)
	assert.equal(signedValueOf({ type: 27, value: 25 }), -25)
	// Arrondi du moteur (Java `Math.round`) : uniforme sur [0,5 ; 1,5] → 1 en moyenne ; [0,3 ; 0,4] → 0.
	near(expectedRound(0.5, 1.5), 1, "round of a unit interval")
	near(expectedRound(0.3, 0.4), 0, "below a half")
	near(expectedRound(1.25, 1.75), 1.5, "half of the interval rounds up")
})

test("shackle values: the axe takes 1 MP per hit, critical or not; the destroyer 17 × (1 + magic / 100) strength for 2 turns", () => {
	const axeItem = bookItemOf(axe, false)
	// Table du jeu : 0,7 + jet × 0,1 (`maxValue` = valeur1 + valeur2, en flottant).
	assert.deepEqual(axeItem.shackles, [{ stat: "mp", min: 0.7, max: axe.features[1].maxValue, scaled: true, turns: 1, stacks: true }])
	near(axe.features[1].maxValue, 0.8, "axe shackle up to 0.8")
	near(castValueOf({ minValue: 0.7, maxValue: 0.8 }, 1, 0), 1, "0.7 to 0.8 rounds to 1")
	near(castValueOf({ minValue: 0.7, maxValue: 0.8 }, 1, 1), 1, "critical: 0.91 to 1.04, still 1")
	const destroyerItem = bookItemOf(destroyer, false)
	assert.deepEqual(destroyerItem.shackles, [{ stat: "strength", min: 17, max: 17, scaled: true, turns: 2, stacks: true }])
	near(castValueOf({ minValue: 17, maxValue: 17 }, 1, 0), 17, "magic 0")
	near(castValueOf({ minValue: 17, maxValue: 17 }, 1.5, 0), 26, "magic 50: round(25.5)")
	near(castValueOf({ minValue: 17, maxValue: 17 }, 1, 0.5), 0.5 * 17 + 0.5 * 22, "half criticals: 17 or round(22.1)")
	// Garde : les dégâts de la table sont inchangés (hache : 55 à 77, destructeur : 40 à 60).
	assert.deepEqual([axeItem.hits, axeItem.lows, axeItem.highs], [[66], [55], [77]])
	assert.deepEqual([destroyerItem.hits, destroyerItem.lows, destroyerItem.highs], [[50], [40], [60]])
})

test("the sword's raw relative shield on its caster is a shield on me, not ignored (onMe, negative vulnerability)", () => {
	const sword = { id: 35, name: "sword", cost: 6, minRange: 1, maxRange: 1, needsLos: true, launchType: 7, maxUses: 2, area: 1, features: [
		{ type: 1, minValue: 50, maxValue: 60, turns: 0, targets: 31, modifiers: 0 }, { type: 54, minValue: 8, maxValue: 8, turns: 2, targets: 31, modifiers: 5 }] }
	const item = bookItemOf(sword, false)
	assert.deepEqual(item.onMe, [{ kind: 2, value: -8, high: -8, stacks: true, turns: 2 }])
	assert.equal(item.shackles, undefined)
})

/** Grille ouverte 25 x 11 ; moi en `at` ; ennemis `[x, y, life, extra]` ; carte faite à la main (`danger(cell)`) ou du jeu (`real`). */
function world({ at = [6, 5], tp = 12, mp = 1, life = 1000, weapons = [axe], effects = [], extraMe = {}, enemies = [[8, 5, 2000]], danger = () => 0 } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const me = { id: 1, name: "me", level: 118, life, maxLife: life, mp, tp, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0, resistance: 0,
		absoluteShield: 0, relativeShield: 0, weapon: weapons[0], weapons, chips: [], effects, launchedEffects: [], cell: cells.get(`${at[0]},${at[1]}`),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) }, ...extraMe }
	me.cell.entity = me
	const foes = enemies.map(([x, y, hp, extra = {}], i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: hp, maxLife: hp, mp: 2, tp: 10, strength: 0, magic: 0, weapon: { maxRange: 6 }, weapons: [], chips: [],
			absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get(`${x},${y}`), ...extra }
		enemy.cell.entity = enemy
		return enemy
	})
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) => [cell.x * 4096 + cell.y,
		{ cell, mpCost: cost, danger: danger(cell), breakdown: danger(cell) > 0 ? [{ enemyId: 2, name: "#2", damage: danger(cell) }] : [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, foes, cells, profile: new LeekProfile(), context: { reachable, threat } }
}

/** Carte du jeu (`buildThreatMap`) : l'ennemi #2 tire de son arme `weapon` à sa force `strength`, ses PM de sa case. */
function realThreat(w, weapon, strength = 0) {
	const enemy = w.foes[0]
	w.context.threat = buildThreatMap(w.me, w.context.reachable, [{
		id: enemy.id, name: enemy.name, strength, tp: 10, weapon, otherWeapons: [], chips: [], boosts: [],
		reachable: computeReachableCells(enemy, enemy.mp, 1, { ignoreEntityId: w.me.id })
	}], 1)
}

/** Lance (portée 2 seulement, 100 de dégâts, 10 PT) : contre ma case au contact, l'ennemi doit reculer d'une case pour tirer. */
const lance = () => ({ id: 70, name: "lance", cost: 10, minRange: 2, maxRange: 2, needsLos: false, launchType: 7, maxUses: 1, area: 1,
	features: [{ type: 1, minValue: 100, maxValue: 100, turns: 0, targets: 31, modifiers: 0 }] })
const names = (run, step) => step.combo.items.map((i) => run.catalog.book.items[i].ref.name)

test("axe x 2 on the simulated enemy: 2 MP less in the enemy phase, its part of the danger re-read on its reachable shot cells", () => {
	// Moi en (6,5), 1 PM : la hache se tire de (7,5), au contact de l'ennemi en (8,5) (2 PM, lance de portée 2 : il doit reculer d'un pas).
	const w = world({ enemies: [[8, 5, 2000, { mp: 2 }]] })
	realThreat(w, lance())
	const contact = w.cells.get("7,5")
	assert.equal(w.context.threat.dangerAt(contact), 100, "map of the turn: 100 at contact (one step back, then the lance)")
	// Deux coups (12 PT) : 2 PM ôtés (1 par coup, cumulables) ; à 0 PM il ne peut plus s'écarter pour tirer : 0. Un coup (6 PT) : 1 PM, il recule : 100.
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill, everyCandidate: true })
	const two = run.trace.candidates.find((step) => step.shotCell === contact && step.finalCell === contact && step.combo.items.length > 0)
	assert.deepEqual(names(run, two), ["axe", "axe"])
	assert.equal(two.cellDanger, 0, "two axes: no shot cell left in its 0 MP (before the fiche: 100)")
	assert.equal(two.plan.state.enemies[0].shackled, undefined, "the state of the step carries no shackle yet")
	const single = world({ tp: 6, enemies: [[8, 5, 2000, { mp: 2 }]] })
	realThreat(single, lance())
	const one = planBeam(single.me, single.context, single.profile, { depth: 1, mover: stayStill, everyCandidate: true }).trace.candidates
		.find((step) => step.finalCell === single.cells.get("7,5") && step.combo.items.length === 1)
	assert.equal(one.cellDanger, 100, "one axe: 1 MP left, it steps back and fires")
	// Garde : une hache sans entrave (mêmes dégâts) laisse la part de la carte.
	const plain = world({ weapons: [{ ...axe, features: axe.features.filter((feature) => feature.type === 1) }], enemies: [[8, 5, 2000, { mp: 2 }]] })
	realThreat(plain, lance())
	const guard = planBeam(plain.me, plain.context, plain.profile, { depth: 1, mover: stayStill, everyCandidate: true })
	assert.equal(guard.trace.candidates.find((step) => step.finalCell === plain.cells.get("7,5") && step.combo.items.length === 2).cellDanger, 100)
})

test("axe x 2 on an enemy of 1 MP: it cannot move, it still fires from its cell (0 MP, not none)", () => {
	// Ennemi de 1 PM au contact, massue (portée 1) : 2 PM ôtés, 0 PM ; sa case reste une case de tir (moteur : il tire sans bouger).
	const w = world({ enemies: [[8, 5, 2000, { mp: 1 }]] })
	realThreat(w, { ...lance(), name: "club", minRange: 1, maxRange: 1 })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill, everyCandidate: true })
	const step = run.trace.candidates.find((candidate) => candidate.finalCell === w.cells.get("7,5") && candidate.combo.items.length === 2)
	assert.equal(step.cellDanger, 100)
})

test("axe: the shackle lasts 1 turn, the next phase reads the full map again", () => {
	const w = world({ enemies: [[8, 5, 2000, { mp: 2 }]] })
	realThreat(w, lance())
	const run = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, mover: stayStill })
	const [first, second] = run.result.best.steps
	assert.deepEqual(names(run, first), ["axe", "axe"])
	assert.equal(first.cellDanger, 0)
	assert.equal(second.plan.state.enemies[0].shackled, undefined, "1 turn: gone after the enemy phase")
	// Tour 2 : rien ne reste de l'entrave du tour 1 ; sans nouveau coup, sa part de la carte revient (relancée, la hache l'ôte de nouveau).
	assert.equal(second.cellDanger, names(run, second).length === 2 ? 0 : 100)
})

test("an MP shackle: the enemy walks its reduced MP during the phase (mover)", () => {
	// Arme de test à distance : 20 de dégâts et l'entrave de la hache (0,7 à 0,8 PM, cumulable, 1 tour). Moi en (2,5), 1 PM ; l'ennemi en (6,5),
	// 3 PM, avance vers ma case finale : jusqu'au contact sans entrave ; 2 coups, 1 PM : (5,5).
	const hobble = { id: 71, name: "hobble", cost: 6, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 2, area: 1, features: [
		{ type: 1, minValue: 20, maxValue: 20, turns: 0, targets: 31, modifiers: 0 }, { type: 17, minValue: 0.7, maxValue: 0.8, turns: 1, targets: 31, modifiers: 1 }] }
	const walked = (weapon) => {
		const w = world({ at: [2, 5], mp: 1, weapons: [weapon], enemies: [[6, 5, 2000, { mp: 3 }]] })
		const steps = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true }).result.best.steps
		assert.equal(steps[0].combo.items.length, 2, "two shots")
		const cell = steps[1].plan.state.enemies[0].cell
		return Math.abs(cell.x - steps[0].finalCell.x) + Math.abs(cell.y - steps[0].finalCell.y)
	}
	assert.equal(walked(hobble) > 1, true, "1 MP left in the phase: not at contact")
	assert.equal(walked({ ...hobble, features: hobble.features.slice(0, 1) }), 1, "guard: no shackle, 3 MP to contact")
})

test("destroyer: the enemy's strength loses 17 x (1 + magic / 100) per hit for 2 enemy phases, its damage re-read at that strength", () => {
	// Ennemi au contact, force 100, arme de 100 : 200 de danger. Deux tirs de destructeur (12 PT) : force − 34, 100 x 1,66 = 166, aux deux phases.
	// Moi en (7,5), 1 PM (plusieurs tours 1 distincts : la recherche ouvre les tours 2 et 3) ; son arme de 1 à 10 cases touche toutes mes cases.
	const w = world({ at: [7, 5], mp: 1, weapons: [destroyer], enemies: [[8, 5, 5000, { mp: 0, strength: 100 }]] })
	const club = { ...lance(), name: "club", minRange: 1, maxRange: 10 }
	realThreat(w, club, 100)
	assert.equal(w.context.threat.dangerAt(w.me.cell), 200)
	const run = planBeam(w.me, w.context, w.profile, { depth: 3, deepen: true, mover: stayStill })
	const [first, second, third] = run.result.best.steps
	assert.deepEqual(names(run, first), ["destroyer", "destroyer"])
	near(first.cellDanger, 166, "phase after my turn 1")
	assert.deepEqual(second.plan.state.enemies[0].shackled.map((mark) => [mark.stat, mark.value, mark.turns]), [["strength", 17, 1], ["strength", 17, 1]])
	// Tour 2 : les deux entraves du tour 1 couvrent encore la phase, plus celles de ce tour (cumulables) : 4 x 17.
	assert.deepEqual(names(run, second), ["destroyer", "destroyer"])
	near(second.cellDanger, 100 * (1 + (100 - 68) / 100), "phase after my turn 2: 4 shackles")
	assert.equal(third.plan.state.enemies[0].shackled.length, 2, "turn 3: those of turn 2 only")
	// Magie 50 : round(17 x 1,5) = 26 par coup ; − 52 : 100 x 1,48.
	const magic = world({ at: [7, 5], mp: 1, weapons: [destroyer], extraMe: { magic: 50 }, enemies: [[8, 5, 5000, { mp: 0, strength: 100 }]] })
	realThreat(magic, club, 100)
	near(planBeam(magic.me, magic.context, magic.profile, { depth: 1, mover: stayStill }).result.best.steps[0].cellDanger, 148, "magic 50")
})

test("effects on me read by the engine table: a shackle ends at its duration, a vulnerability raises the exposure, raw shields count", () => {
	// Entrave de PM sur moi (axe ennemie : 1 PM, 1 tour) : 2 PM ce tour, 3 au tour simulé suivant (avant : 2 pour toujours).
	const shackled = world({ mp: 2, extraMe: { maxMP: 2 }, effects: [{ type: 17, value: 1, turns: 1, caster: 2, item: 109, critical: false, target: 1, modifiers: 1 }] })
	const catalog = catalogFor(shackled.me)
	assert.equal(catalog.base.mp, 3, "base without the shackle")
	assert.deepEqual(catalog.buffs, [{ stat: "mp", value: -1, turns: 1 }])
	const steps = planBeam(shackled.me, shackled.context, shackled.profile, { depth: 2, deepen: true, mover: stayStill }).result.best.steps
	assert.equal(steps[0].plan.state.mp, 2)
	assert.equal(steps[1].plan.state.mp, 3, "the shackle fell at the enemy's turn")
	// Vulnérabilité relative de 8 % (neutrino ennemi, 2 tours) : l'exposition passe de 100 à 108.
	const exposure = (effects) => {
		const w = world({ mp: 0, effects, danger: () => 100 })
		return planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill }).result.best.steps[0].outcome.exposed
	}
	near(exposure([]), 100, "no effect")
	near(exposure([{ type: 26, value: 8, turns: 2, caster: 2, item: 27, critical: false, target: 1, modifiers: 1 }]), 108, "neutrino on me")
	near(exposure([{ type: 27, value: 25, turns: 2, caster: 2, item: 4, critical: false, target: 1, modifiers: 1 }]), 125, "absolute vulnerability")
	// Posée par l'ennemi pour 1 tour (shotgun) : elle tombe au début de son tour, avant qu'il tire de nouveau (moteur `Entity.startTurn`).
	near(exposure([{ type: 27, value: 25, turns: 1, caster: 2, item: 4, critical: false, target: 1, modifiers: 1 }]), 100, "a 1-turn vulnerability is gone")
	// Boucliers bruts actifs (37, 54) : comptés comme des boucliers.
	near(exposure([{ type: 37, value: 20, turns: 1, caster: 1, item: 50, critical: false, target: 1, modifiers: 0 }]), 80, "raw absolute shield")
	near(exposure([{ type: 54, value: 10, turns: 1, caster: 1, item: 35, critical: false, target: 1, modifiers: 5 }]), 90, "raw relative shield")
	const shields = catalogFor(world({ effects: [{ type: 26, value: 8, turns: 2, caster: 2, item: 27, critical: false, target: 1, modifiers: 1 }] }).me).shields
	assert.deepEqual(shields, [{ absolute: 0, relative: -8, turns: 1 }], "a negative shield for the next enemy phase only, not tied to my shield chips")
})

test("a shackle on me is not an active boost: protein can still be cast under a strength shackle", () => {
	const protein = { id: 8, name: "protein", cost: 3, cooldown: 3, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: true, launchType: 7, maxUses: -1, area: 1,
		features: [{ type: 38, minValue: 80, maxValue: 100, turns: 2, targets: 30, modifiers: 0 }] }
	const w = world({ at: [7, 5], mp: 0, weapons: [destroyer], extraMe: { chips: [protein], strength: 183 }, enemies: [[8, 5, 5000, { mp: 0 }]],
		effects: [{ type: 19, value: 17, turns: 1, caster: 2, item: 9, critical: false, target: 1, modifiers: 1 }] })
	const catalog = catalogFor(w.me)
	assert.equal(catalog.base.strength, 200)
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill, everyCandidate: true })
	assert.ok(run.trace.candidates.some((step) => step.boosts.some((boost) => boost.stat === "strength")), "a protein variant exists")
})

// Les mêmes bornes sont redemandées sans cesse (battle royale à 10 poireaux identiques : 290 000 appels par tour pour 92 couples de bornes) :
// l'espérance est gardée par couple, et la mémoire repart de zéro au-delà de `ROUND_MEMO_MAX` couples.
test("expectedRound: a kept value is the computed one, before and after the memory is emptied", async () => {
	const { ROUND_MEMO_MAX } = await import("../dist/Classes/Context/StatEffects.js")
	const direct = (low, high) => {
		let total = 0
		for (let n = Math.round(low); n <= Math.round(high); n++) {
			const from = Math.max(low, n - 0.5)
			const to = Math.min(high, n + 0.5)
			if (to > from) total += n * (to - from)
		}
		return total / (high - low)
	}
	const first = expectedRound(12.3, 47.9)
	assert.equal(first, direct(12.3, 47.9))
	assert.equal(expectedRound(12.3, 47.9), first, "asked again: the kept value")
	for (let i = 0; i <= ROUND_MEMO_MAX; i++) assert.equal(expectedRound(i + 0.25, i + 3.75), direct(i + 0.25, i + 3.75))
	assert.equal(expectedRound(12.3, 47.9), first, "after the memory was emptied")
	assert.equal(expectedRound(7, 7), 7)
})
