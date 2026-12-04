import assert from "node:assert/strict"
import test from "node:test"

// Fiche 152 : la réduction d'effets (libération) lancée sur un ennemi devient un candidat du faisceau, noté par le score. Mesuré (J9 et J9.2,
// rejeu contrefactuel de l'archive, hors dépôt) : 0 lancer en 57 combats ; 884 tours où un ennemi protégé (≥ 40 absolu ou ≥ 20 %) est à portée ; avec
// le coût en PT, le gain net est positif dans 26 % (tirs retirés entiers) à 34 % (PT réemployés à la valeur moyenne) de ces tours. 55324915 T3
// (Radio 107/34 %, trois tirs de double_gun) : la libération y perd (chaque tir pose ~21 de poison, que les boucliers ne réduisent pas) ; l'état
// équivalent ci-dessous (une arme de 50 à 60 à 220 de force) est un cas où elle gagne.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, POISON: 13 }
globalThis.Fight = { turn: 1 }
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { stayStill } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap, buildThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")
const { releaseLine } = await import("../dist/Classes/Plannification/BookJournal.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

/** Arme de 50 à 60 de dégâts (épée : force 220 → 160 à 192 bruts), 6 PT, 2 tirs, portée 1 à 6 sans ligne de vue. */
const blade = () => ({ id: 80, name: "blade", cost: 6, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 2, area: 1,
	features: [{ type: 1, minValue: 50, maxValue: 60, turns: 0, targets: 31, modifiers: 0 }] })
/** Libération (table du jeu : DEBUFF 40 %, cibles 31, recharge 5, portée 0 à 6, ligne de vue) ; `name` et `id` libres : seul l'effet compte. */
const liberation = (extra = {}) => ({ id: 34, name: "liberation", cost: 5, cooldown: 5, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: true,
	launchType: 7, area: 1, maxUses: -1, features: [{ type: 9, minValue: 40, maxValue: 40, turns: 0, targets: 31, modifiers: 0 }], ...extra })
/** Boucliers de Radio au tour 3 de 55324915 (journal : `Radio #1 107/34`), posés par ses puces pour 2 tours. */
const radioShields = [
	{ type: 6, value: 107, turns: 2, caster: 2, item: 20, critical: false, target: 2, modifiers: 0 },
	{ type: 5, value: 34, turns: 2, caster: 2, item: 21, critical: false, target: 2, modifiers: 0 }
]

/** Grille ouverte 25 x 11 ; moi en (6,5), force 220, 12 PT, 1 PM ; l'ennemi en (9,5) ; carte de danger nulle. */
function world({ chips = [liberation()], effects = radioShields, shield = [107, 34] } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = blade()
	const me = { id: 1, name: "me", level: 118, life: 1000, maxLife: 1000, mp: 1, tp: 12, strength: 220, magic: 0, agility: 0, wisdom: 0, science: 0,
		resistance: 0, absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects: [], launchedEffects: [], cell: cells.get("6,5"),
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) } }
	me.cell.entity = me
	const enemy = { id: 2, name: "Radio", life: 459, maxLife: 459, mp: 3, tp: 13, strength: 0, magic: 0, weapon: { maxRange: 6 }, weapons: [], chips: [],
		absoluteShield: shield[0], relativeShield: shield[1], effects, launchedEffects: [], cell: cells.get("9,5") }
	enemy.cell.entity = enemy
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me] }
	const reachable = computeReachableCells(me, me.mp, 1)
	const threat = new ThreatMap(me.id, 1, new Map([...reachable.entries()].map(({ cell, cost }) => [cell.x * 4096 + cell.y,
		{ cell, mpCost: cost, danger: 0, breakdown: [] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, enemy, cells, profile: new LeekProfile(), context: { reachable, threat } }
}

const names = (run, step) => step.combo.items.map((i) => run.catalog.book.items[i].ref.name)
const released = (step) => step.plan.variant.release

test("55324915 T3 equivalent: liberation then one shot beats two shots absorbed by 107/34 % (the score decides)", () => {
	const w = world()
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill, everyCandidate: true })
	const chosen = run.result.best.steps[0]
	assert.ok(released(chosen) !== undefined, "the liberation is cast (before the fiche: no candidate without damage)")
	assert.equal(released(chosen).enemyId, 2)
	assert.deepEqual(names(run, chosen), ["blade"], "5 TP for the liberation, 6 for one shot")
	assert.equal(chosen.tpUsed, 11)
	// Boucliers × (1 − 40 %) : 64,2 / 20,4 %. Un tir de 160 à 192 bruts : (160 à 192) × 0,796 − 64,2, en moyenne 75,9 ; sans : 9,2 par tir.
	assert.ok(Math.abs(chosen.outcome.damage - 75.9) < 0.2, `damage ${chosen.outcome.damage}`)
	const plain = run.trace.candidates.filter((step) => released(step) === undefined && step.combo.items.length === 2)
		.sort((a, b) => b.score - a.score)[0]
	assert.deepEqual(names(run, plain), ["blade", "blade"])
	assert.ok(plain.outcome.damage < 20 && plain.score < chosen.score, `two shots absorbed: ${plain.outcome.damage}`)
	// Journal : retenue, boucliers avant et après, gain sur la meilleure étape sans elle.
	const line = releaseLine(run.trace, chosen, run.catalog.book.items)
	assert.match(line, /^\[Book\] release kept: \[\d+>\d+ blade release:liberation>#2 107\/34>64\.2\/20\.4 dmg 75\.9 /, line)
	assert.match(line, / gain (\d+\.\d) \(best step without it s /, line)
	// Gain lu sur tous les candidats que lit la sélection, replis compris (combat 55265605 tour 9 : l'ancienne ligne les oubliait).
	const top = (freeing) => Math.max(...run.trace.candidates.filter((step) => (released(step) !== undefined) === freeing).map((step) => step.score))
	assert.ok(Math.abs(Number(/ gain (-?\d+\.\d) /.exec(line)[1]) - (top(true) - top(false))) < 0.051, line)
})

test("guard: an enemy with nothing to reduce gets no liberation candidate", () => {
	const w = world({ effects: [], shield: [0, 0] })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill, everyCandidate: true })
	assert.equal(run.trace.candidates.filter((step) => released(step) !== undefined).length, 0)
	assert.equal(released(run.result.best.steps[0]), undefined)
})

test("my strong poison on the enemy: the liberation pays the 40 % it takes from it", () => {
	// Mon poison sur lui (100 par tour, 2 tours) : la libération en ôte 40 %, soit 80 de dégâts à venir, retranchés de son score ; le tir sans elle
	// n'y perd rien. Gain du tour sans poison : 75,9 − 18,4 = 57,5 < 80 : le tir sans libération est choisi.
	const poison = { type: 13, value: 100, turns: 2, caster: 1, item: 39, critical: false, target: 2, modifiers: 1 }
	const scores = (effects) => {
		const w = world({ effects })
		const run = planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill, everyCandidate: true })
		const best = (freeing) => run.trace.candidates.filter((step) => (released(step) !== undefined) === freeing && step.combo.items.length > 0)
			.sort((a, b) => b.score - a.score)[0]
		return { run, freeing: best(true), plain: best(false), chosen: run.result.best.steps[0] }
	}
	const clean = scores(radioShields)
	const poisoned = scores([...radioShields, poison])
	assert.equal(clean.freeing.key, poisoned.freeing.key, "same liberation candidate")
	assert.ok(Math.abs((clean.freeing.score - poisoned.freeing.score) - 80) < 1e-6, `liberation pays 0.4 x 200: ${clean.freeing.score - poisoned.freeing.score}`)
	assert.ok(Math.abs(clean.plain.score - poisoned.plain.score) < 1e-6, "the plain shot loses nothing")
	assert.ok(released(clean.chosen) !== undefined)
	assert.equal(released(poisoned.chosen), undefined, "with 200 of my poison on him, the liberation no longer pays")
	const line = releaseLine(poisoned.run.trace, poisoned.chosen, poisoned.run.catalog.book.items)
	assert.match(line, /^\[Book\] release rejected: .* poison -80\.0 .* gain -\d/, line)
})

test("generic reading: any chip whose effect reduces the enemy's effects (name, id and value read on the item)", () => {
	// Une autre puce (nom et identifiant inconnus) qui réduit de 60 % : boucliers 42,8 / 13,6 %, un tir vaut 160 à 192 × 0,864 − 42,8 (en moyenne 109,4).
	const w = world({ chips: [liberation({ id: 999, name: "unknown", features: [{ type: 9, minValue: 60, maxValue: 60, turns: 0, targets: 31, modifiers: 0 }] })] })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill })
	const chosen = run.result.best.steps[0]
	assert.equal(released(chosen)?.item.chip.name, "unknown")
	assert.ok(Math.abs(chosen.outcome.damage - 109.4) < 0.2, `damage ${chosen.outcome.damage}`)
	// Effet irréductible (modificateur 16) : une réduction d'effets simple ne le touche pas ; rien d'autre à réduire, aucun candidat.
	const locked = world({ effects: radioShields.map((effect) => ({ ...effect, modifiers: 16 })) })
	const kept = planBeam(locked.me, locked.context, locked.profile, { depth: 1, mover: stayStill, everyCandidate: true })
	assert.equal(kept.trace.candidates.filter((step) => released(step) !== undefined).length, 0)
})

test("the reduced shields last while the effects read last: the next simulated turn reads them reduced too", () => {
	const w = world()
	const run = planBeam(w.me, w.context, w.profile, { depth: 2, deepen: true, mover: stayStill })
	const [first, second] = run.result.best.steps
	assert.ok(released(first) !== undefined)
	assert.deepEqual(second.plan.state.enemies[0].released, { reduction: 0.4, total: false })
	// Tour 2 : les boucliers lus (2 tours) valent encore, réduits : deux tirs à 75,9 ; la libération en recharge n'est pas relancée.
	assert.deepEqual(names(run, second), ["blade", "blade"])
	assert.equal(released(second), undefined)
	assert.ok(Math.abs(second.outcome.damage - 2 * 75.9) < 0.4, `turn 2 damage ${second.outcome.damage}`)
})

test("his strength boost reduced too: his part of the danger of the next phase is re-read at the reduced strength", () => {
	// Force 100 dont un boost de 50 qu'il s'est lancé (3 tours : il couvre encore 2 de ses phases), une arme de 100 qui touche toutes mes cases :
	// 200 de danger. La libération lui ôte 50 x 0,4 = 20 de force : 100 x 1,8 = 180 ; sans elle, 200.
	const boost = { type: 3, value: 50, turns: 3, caster: 2, item: 23, critical: false, target: 2, modifiers: 0 }
	const w = world({ effects: [...radioShields, boost] })
	w.enemy.strength = 100
	const club = { id: 71, name: "club", cost: 10, minRange: 1, maxRange: 10, needsLos: false, launchType: 7, maxUses: 1, area: 1,
		features: [{ type: 1, minValue: 100, maxValue: 100, turns: 0, targets: 31, modifiers: 0 }] }
	w.context.threat = buildThreatMap(w.me, w.context.reachable, [{
		id: 2, name: "Radio", strength: 100, tp: 10, weapon: club, otherWeapons: [], chips: [], boosts: [],
		reachable: computeReachableCells(w.enemy, w.enemy.mp, 1, { ignoreEntityId: w.me.id })
	}], 1)
	assert.equal(w.context.threat.dangerAt(w.me.cell), 200)
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill, everyCandidate: true })
	const at = (step) => step.finalCell === w.me.cell && step.combo.items.length > 0
	const freeing = run.trace.candidates.find((step) => released(step) !== undefined && at(step))
	const plain = run.trace.candidates.find((step) => released(step) === undefined && at(step))
	assert.deepEqual(freeing.plan.variant.release.marks, [{ item: -1, stat: "strength", value: 20, turns: 2, stacks: true }])
	assert.ok(Math.abs(plain.cellDanger - 200) < 1e-9, `without: ${plain.cellDanger}`)
	assert.ok(Math.abs(freeing.cellDanger - 180) < 1e-9, `with the liberation: ${freeing.cellDanger}`)
})

test("only a DEBUFF / TOTAL_DEBUFF feature makes a release: a pure shackle or an antidote is none (none in our equipment, step 3)", () => {
	// Entrave pure (SHACKLE_MP 17) et antidote (23), même portée et coût : aucune variante de réduction, la lecture est celle de l'effet.
	const shackle = liberation({ id: 501, name: "shackle", features: [{ type: 17, minValue: 2, maxValue: 2, turns: 1, targets: 31, modifiers: 0 }] })
	const antidote = liberation({ id: 502, name: "antidote", features: [{ type: 23, minValue: 0, maxValue: 0, turns: 0, targets: 31, modifiers: 0 }] })
	const w = world({ chips: [shackle, antidote] })
	const run = planBeam(w.me, w.context, w.profile, { depth: 1, mover: stayStill, everyCandidate: true })
	assert.equal(run.trace.candidates.filter((step) => released(step) !== undefined).length, 0)
	assert.equal(run.trace.release, undefined)
})
