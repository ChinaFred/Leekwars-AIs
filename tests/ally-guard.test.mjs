import assert from "node:assert/strict"
import test from "node:test"

// Fiche 146 (décision de l'éleveur, question 26) : un bouclier ou un gain de vie max lancé sur un allié ou sur un bulbe est une option notée
// par le score, sans seuil : un poireau, la perte attendue qu'elle lui évite (coup par coup pour un absolu, durée, relance) au poids du soin
// d'un allié ; un bulbe, sa seule valeur de survie (fiche 132, `deathCost`). Effets aux identifiants officiels (RELATIVE_SHIELD 5,
// ABSOLUTE_SHIELD 6 ; BOOST_MAX_LIFE 12 sans nom dans l'objet `Effect`, repli officiel de `ItemCare.ts`).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { guardCredit, guardDangerOf, mapGuardDanger } = await import("../dist/Classes/Plannification/AllyGuard.js")
const { BULB_DEATH, DEFAULT_PLAN_WEIGHTS, objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache, catalogFor } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { guardFactsOf } = await import("../dist/Classes/Plannification/BookEntities.js")
const { bulbExposure, bulbModelOfEntity, playSimBulb, simBulbOf } = await import("../dist/Classes/Plannification/BookSummon.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")
const { followerObjective } = await import("../dist/Team/BulbObjectives.js")
const { TURN_WEIGHTS } = await import("../dist/Classes/Plannification/BeamTypes.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

const near = (actual, expected, message = "") => assert.ok(Math.abs(actual - expected) < 1e-9, `${message} ${actual} != ${expected}`)
/** Chance mesurée qu'un bulbe meure sur une case de rapport x = borne / PV (fiche 150, `BULB_DEATH`) : 110 sur 100 PV, 0,061. */
const bulbDeath = (x) => { const odds = Math.pow(x / BULB_DEATH.half, BULB_DEATH.slope); return odds / (1 + odds) }
/**
 * Valeur d'une protection qui rend sûres les 3 phases simulées d'un bulbe de valeur `value`, mortelles à x : chance × valeur, pesée par sa survie et
 * par le poids de chaque phase (`weights` ; au faisceau, celui de son tour, fiche 321 : `TURN_1` pour une protection lancée au tour 1).
 */
const safePhases = (value, x, weights = [1, 1, 1]) => { const c = bulbDeath(x); return value * c * (weights[0] + weights[1] * (1 - c) + weights[2] * (1 - c) * (1 - c)) }
/** Poids des phases d'une protection lancée au tour 1 du faisceau (fiche 321) : celui de leur tour, relatif au tour 1. */
const TURN_1 = TURN_WEIGHTS.map((weight) => weight / TURN_WEIGHTS[0])
const KASSBI = objectiveOf(DEFAULT_PLAN_WEIGHTS)
const NO_STATS = { wisdom: 0, resistance: 0, science: 0, agility: 0 }
/** Lecture de base d'une protection (`ItemCare.CareBase`). */
const care = (fields) => ({ heal: 0, rawHeal: 0, ticks: [], vitality: 0, nova: 0, absolute: 0, rawAbsolute: 0, relative: 0, rawRelative: 0, turns: 0, ...fields })
const HELMET = { id: 21, name: "helmet" }
/** Trois coups de 40 sur la case de l'allié (un ennemi, danger 120). */
const threeHits = () => guardDangerOf([{ enemyId: 2, damage: 120, hits: [{ amount: 40, count: 3, shielded: true }] }], undefined)

// ---- La valeur (`AllyGuard.guardCredit`) -----------------------------------------------------------------------------------------------

test("an absolute shield on an ally is removed from EVERY hit: 3 hits of 40 under 15 expose 75, not 105", () => {
	const helmet = { chip: HELMET, care: care({ absolute: 15, turns: 2 }), stacks: false, locked: false }
	const leek = { life: 300, shields: [] }
	// Sans lui : 0,5 x 120 = 60 attendus ; sous lui : 0,5 x 3 x 25 = 37,5 ; 2 phases ; au poids `allyHeal` de Kassbi (0,5).
	near(guardCredit(helmet, leek, threeHits(), NO_STATS, KASSBI, false), 0.5 * 2 * (60 - 37.5), "coup par coup")
	// Sa résistance l'amplifie (moteur `EffectAbsoluteShield` : × (1 + résistance / 100)) : 15 x 1,2 = 18 par coup.
	near(guardCredit(helmet, leek, threeHits(), { ...NO_STATS, resistance: 20 }, KASSBI, false), 0.5 * 2 * (60 - 0.5 * 3 * 22), "resistance 20")
	// Sans danger sur sa case, rien.
	assert.equal(guardCredit(helmet, leek, guardDangerOf([], undefined), NO_STATS, KASSBI, false), 0)
})

test("duration and relaunch: a non-stackable shield replaces the one of the same chip; a not-replaceable one is not posed while it lasts", () => {
	const helmet = { chip: HELMET, care: care({ absolute: 15, turns: 2 }), stacks: false, locked: false }
	// Il porte encore mon casque pour 1 phase : la 1re phase ne gagne rien (remplacé par le même), la 2e gagne le casque entier.
	const covered = { life: 300, shields: [{ absolute: 15, relative: 0, turns: 1, item: 21 }] }
	near(guardCredit(helmet, covered, threeHits(), NO_STATS, KASSBI, false), 0.5 * (60 - 37.5))
	assert.equal(guardCredit({ ...helmet, locked: true }, covered, threeHits(), NO_STATS, KASSBI, false), 0, "not posed")
	// Cumulable : il s'ajoute (15 + 15 par coup la 1re phase : 3 x 10 exposés).
	near(guardCredit({ ...helmet, stacks: true }, covered, threeHits(), NO_STATS, KASSBI, false), 0.5 * ((37.5 - 15) + (60 - 37.5)))
})

test("a bulb caster: its shield falls with it, each phase weighed by its survival (1, then 0.88)", () => {
	const helmet = { chip: HELMET, care: care({ absolute: 15, turns: 2 }), stacks: false, locked: false }
	near(guardCredit(helmet, { life: 300, shields: [] }, threeHits(), NO_STATS, KASSBI, true), 0.5 * (1 + 0.88) * (60 - 37.5))
})

test("max life on a leek: the HP it keeps against the danger, min(gain, expected loss over the 3 simulated phases)", () => {
	const armoring = { chip: { id: 67, name: "armoring" }, care: care({ vitality: 30 }), stacks: false, locked: false }
	near(guardCredit(armoring, { life: 300, shields: [] }, threeHits(), NO_STATS, KASSBI, false), 0.5 * 30, "60 expected per phase: the 30 HP")
	const light = guardDangerOf([{ enemyId: 2, damage: 8, hits: [{ amount: 8, count: 1, shielded: true }] }], undefined)
	near(guardCredit(armoring, { life: 300, shields: [] }, light, NO_STATS, KASSBI, false), 0.5 * 3 * 4, "4 expected per phase: 12 HP of 30")
})

// Fiche 150 : la chance qu'il en meure est mesurée selon x = borne / PV (`BULB_DEATH`) ; avant, 0,24 partout.
test("a bulb is worth its survival value only: each phase the protection makes safe pays its chance of dying x value, weighed by its chance to be alive", () => {
	const rampart = { chip: { id: 24, name: "rampart" }, care: care({ relative: 9.5, turns: 3 }), stacks: false, locked: false }
	const bulb = { life: 100, shields: [], death: () => ({ value: 200 }) }
	// Danger 110 >= 100 PV : mortel ; sous 9,5 % x 1,3 (résistance 30) = 12,35 %, 96,4 : sûr. Survie 1 : 0,061 x 200 = 12,2 par phase sûre.
	const lethal = guardDangerOf([{ enemyId: 2, damage: 110, hits: [{ amount: 55, count: 2, shielded: true }] }], undefined)
	assert.ok(Math.abs(bulbDeath(1.1) - 0.061) < 0.001, `${bulbDeath(1.1)}`)
	near(guardCredit(rampart, bulb, lethal, { ...NO_STATS, resistance: 30 }, KASSBI, false), safePhases(200, 1.1))
	// Sans résistance, 9,5 % : à 120, 108,6 sous lui, encore mortel : rien.
	const heavier = guardDangerOf([{ enemyId: 2, damage: 120, hits: [{ amount: 60, count: 2, shielded: true }] }], undefined)
	assert.equal(guardCredit(rampart, bulb, heavier, NO_STATS, KASSBI, false), 0, "120 x 0.905 = 108.6: still lethal, worth nothing")
	// Case sûre sans lui : rien (aucun prix d'un PV de bulbe, question ouverte).
	const safe = guardDangerOf([{ enemyId: 2, damage: 90, hits: [{ amount: 45, count: 2, shielded: true }] }], undefined)
	assert.equal(guardCredit(rampart, bulb, safe, { ...NO_STATS, resistance: 30 }, KASSBI, false), 0)
	// Vie max : 110 < 100 + 59, sûr par la vie gagnée, qui ne tombe pas (3 phases simulées).
	const loam = { chip: { id: 89, name: "loam" }, care: care({ vitality: 59 }), stacks: false, locked: false }
	near(guardCredit(loam, bulb, lethal, NO_STATS, KASSBI, false), safePhases(200, 1.1))
})

// ---- Le tour 1 du livre (`allyAidsOf`, `stepOf`) -----------------------------------------------------------------------------------------

const feature = (type, min, max, turns = 0, targets = 31) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers: 0 })
const gun = (damage) => ({ id: 1, name: "gun", cost: 4, minRange: 1, maxRange: 8, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, damage, damage)] })
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
/** Rempart (table du jeu) : relatif 9-10 % sur les invocations alliées (cibles 22), 4-5 % sur les poireaux alliés (cibles 14) ; portée 2-7. */
const rampart = () => chip(24, "rampart", 5, 2, [feature(5, 9, 10, 3, 22), feature(5, 4, 5, 3, 14)], { minRange: 2, maxRange: 7 })
/** Terreau : vie max 43-48 sur les invocations alliées (cibles 22), 13-18 sur les poireaux alliés autres que le lanceur (cibles 10) ; portée 1-7. */
const loam = () => chip(89, "loam", 4, 2, [feature(12, 43, 48, 0, 22), feature(12, 13, 18, 0, 10)], { minRange: 1, maxRange: 7 })
/** Armure (armoring) : vie max 25-30, cibles 31, portée 0-3. */
const armoring = () => chip(67, "armoring", 5, 5, [feature(12, 25, 30)], { maxRange: 3 })
const pebble = () => chip(19, "pebble", 2, 1, [feature(1, 2, 34)], { maxRange: 5 })

/**
 * Grille ouverte 25 x 11 ; moi (#1, 10 PT, 3 PM, résistance 30, arme de 4 PT à `damage`) en (6,5), l'ennemi (#2) en (14,5) ; un allié `ally`
 * (bulbe ou poireau) en (6,8) ; carte du tour : `hits(cell)` coups de l'ennemi sur la case (sans coup : aucun danger).
 */
function world({ damage = 20, chips = [], ally, hits = () => null, wisdom = 0 }) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const weapon = gun(damage)
	const me = { id: 1, name: "GrosPoivreau", level: 118, life: 700, maxLife: 700, mp: 3, tp: 10, strength: 0, magic: 0, agility: 0, wisdom, science: 0,
		resistance: 30, absoluteShield: 0, relativeShield: 0, weapon, weapons: [weapon], chips, effects: [], launchedEffects: [], cell: cells.get("6,5") }
	me.cell.entity = me
	const enemy = { id: 2, name: "enemy", life: 1000, maxLife: 1000, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [], absoluteShield: 0,
		relativeShield: 0, effects: [], launchedEffects: [], cell: cells.get("14,5") }
	enemy.cell.entity = enemy
	const friend = ally === undefined ? null : { ...ally(me), cell: cells.get("6,8") }
	if (friend !== null) friend.cell.entity = friend
	globalThis.Fight = { turn: 3, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => friend === null ? [me] : [me, friend] }
	const reachable = computeReachableCells(me, me.mp, 3)
	const threat = new ThreatMap(me.id, 3, new Map([...reachable.entries()].map(({ cell, cost }) => {
		const shot = hits(cell)
		const breakdown = shot === null ? [] : [{ enemyId: 2, name: "enemy", damage: shot.amount * shot.count, hits: [{ ...shot, shielded: true }] }]
		return [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: breakdown.reduce((sum, part) => sum + part.damage, 0), breakdown }]
	})), { candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 })
	return { me, enemy, ally: friend, context: { reachable, threat }, cells }
}
/** Mon bulbe (rocky_bulb : 100 PV, caillou) : invoqué par moi. */
const myBulb = (life = 100) => (me) => ({ id: 9, name: "rocky_bulb", summoned: true, summoner: me, life, maxLife: life, tp: 5, maxTP: 5, mp: 2, maxMP: 2,
	strength: 78, agility: 39, wisdom: 0, science: 0, magic: 0, resistance: 78, absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [],
	weapons: [], chips: [pebble()] })
/** Kassbi, poireau allié (#7). */
const kassbi = (life = 800) => () => ({ id: 7, name: "Kassbi", life, maxLife: 800, tp: 17, maxTP: 17, mp: 4, maxMP: 4, strength: 300, agility: 0, wisdom: 0,
	science: 0, magic: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], weapons: [], chips: [] })
/** Le bulbe ou l'allié en (6,8) : sa case connue la plus proche dans ma zone est (6,7). */
const atAlly = (shot) => (cell) => cell.x === 6 && cell.y === 7 ? shot : null
const guarded = (run, name, id) => run.trace.candidates.filter((step) => step.allyAid?.kind === "protect" && step.allyAid.chip.name === name &&
	step.allyAid.ally.entity.id === id)
const GP = new LeekProfile({ attack: 1, kill: 0.5, defense: 1, shield: 1, selfHeal: 0.5, allyHeal: 0.5, allyBoost: 0.5, progress: 1.25, survival: 1 })

test("GrosPoivreau, rampart: offered on the bulb at contact of a dangerous enemy, kept when worth more than a shot, never when the shot wins", () => {
	// Deux coups de 55 sur la case du bulbe (110 >= 100 PV) ; sous 12,35 % (9,5 x 1,3) : 96,4, sûr. Rempart (5 PT) coûte un tir sur deux.
	const lethal = atAlly({ amount: 55, count: 2 })
	let w = world({ chips: [rampart()], ally: myBulb(), hits: lethal })
	// Sa valeur de survie en points de mes poids (fiche 132, `bulbLifeOf`) × sa chance d'en mourir (fiche 150, x = 1,1), sur les 3 phases que le
	// rempart rend sûres.
	const facts = guardFactsOf(w.ally, w.me, objectiveOf(GP.weights), [w.enemy])
	const value = guardCredit({ chip: w.me.chips[0], care: catalogFor(w.me).aids[0].summon.guard, stacks: false, locked: false }, facts,
		guardDangerOf(w.context.threat.breakdownAt(w.cells.get("6,7")), undefined), { wisdom: 0, resistance: 30, science: 0, agility: 0 }, objectiveOf(GP.weights), false)
	near(value, safePhases(facts.death().value, 1.1), "chance x value on each safe phase")
	assert.ok(value > 0, `its survival value is read: ${value}`)
	// Au tour 1 du faisceau, chaque phase au poids de son tour (fiche 321).
	const credited = safePhases(facts.death().value, 1.1, TURN_1)
	// Un tir vaut la moitié du rempart : sans lui deux tirs, avec lui un seul (5 PT sur 10) ; le rempart est retenu.
	w = world({ damage: credited / 2, chips: [rampart()], ally: myBulb(), hits: lethal })
	let run = planBeam(w.me, w.context, GP, { depth: 1, everyCandidate: true })
	const offered = guarded(run, "rampart", 9)
	assert.ok(offered.length > 0, "rampart on the bulb is a candidate of turn 1")
	for (const step of offered) near(step.outcome.allyGuard, credited, "credited in points, its survival value")
	assert.equal(run.result.best.steps[0].allyAid?.chip.name, "rampart", run.result.best.steps[0].key)
	assert.equal(run.result.best.steps[0].allyAid.ally.entity.id, 9)
	// Un tir qui vaut plus que lui (credited + 50) : le rempart reste un candidat, le tir l'emporte.
	w = world({ damage: credited + 50, chips: [rampart()], ally: myBulb(), hits: lethal })
	run = planBeam(w.me, w.context, GP, { depth: 1, everyCandidate: true })
	assert.ok(guarded(run, "rampart", 9).length > 0, "still offered")
	assert.equal(run.result.best.steps[0].allyAid, null, run.result.best.steps[0].key)
	// Case du bulbe sûre (2 coups de 45 : 90 < 100 PV) : le rempart ne vaut rien, aucun candidat.
	w = world({ chips: [rampart()], ally: myBulb(), hits: atAlly({ amount: 45, count: 2 }) })
	run = planBeam(w.me, w.context, GP, { depth: 1, everyCandidate: true })
	assert.equal(guarded(run, "rampart", 9).length, 0)
})

test("GrosPoivreau, loam: +43-48 max life on the bulb makes its lethal cell safe; it is offered and kept over one shot", () => {
	let w = world({ chips: [loam()], ally: myBulb(), hits: atAlly({ amount: 55, count: 2 }), wisdom: 30 })
	assert.deepEqual(catalogFor(w.me).aids.map((aid) => [aid.chip.name, aid.summon.guard.vitality, aid.leek.guard.vitality]), [["loam", 45.5, 15.5]])
	// 110 < 100 + 45,5 x 1,3 : sûre les 3 phases simulées par la vie gagnée (elle ne tombe pas), chacune au poids de son tour (fiche 321).
	const value = safePhases(guardFactsOf(w.ally, w.me, objectiveOf(GP.weights), [w.enemy]).death().value, 1.1, TURN_1)
	// Terreau (4 PT) : un tir de moins sur deux ; un tir vaut la moitié du terreau.
	w = world({ damage: value / 2, chips: [loam()], ally: myBulb(), hits: atAlly({ amount: 55, count: 2 }), wisdom: 30 })
	const run = planBeam(w.me, w.context, GP, { depth: 1, everyCandidate: true })
	const offered = guarded(run, "loam", 9)
	assert.ok(offered.length > 0, "loam on the bulb is a candidate")
	for (const step of offered) near(step.outcome.allyGuard, value)
	assert.equal(run.result.best.steps[0].allyAid?.chip.name, "loam", run.result.best.steps[0].key)
	// Sur Kassbi (cibles 10), il ne lui donne que 13-18 : un autre effet, la même puce.
	assert.equal(catalogFor(w.me).aids[0].leek.guard.vitality, 15.5)
})

test("Alcoleek, armoring: Kassbi exposed gets the max life it keeps against the danger, at the weight of an ally heal", () => {
	const ALCOLEEK = new LeekProfile({ attack: 1, kill: 0.5, defense: 1, shield: 1, selfHeal: 2, allyHeal: 2, allyBoost: 0.5, progress: 1.25, survival: 1 })
	// Kassbi en (6,8), 4 coups de 60 sur sa case : 0,5 x 240 = 120 attendus par phase ; l'armure (27,5) les garde en entier : 2 x 27,5 = 55.
	const w = world({ chips: [armoring()], ally: kassbi(), hits: atAlly({ amount: 60, count: 4 }) })
	const run = planBeam(w.me, w.context, ALCOLEEK, { depth: 1, everyCandidate: true, allies: [w.ally] })
	const offered = guarded(run, "armoring", 7)
	assert.ok(offered.length > 0, "armoring on Kassbi is a candidate")
	for (const step of offered) near(step.outcome.allyGuard, 2 * 27.5)
	assert.equal(run.result.best.steps[0].allyAid?.chip.name, "armoring", run.result.best.steps[0].key)
	assert.equal(run.result.best.steps[0].allyAid.ally.entity.id, 7)
})

test("Psykedeleek, armoring: his armor on the elected leader is worth 1.5 times the same armor on another ally", () => {
	const PSYKEDELEEK = new LeekProfile({ attack: 0.4, kill: 0.5, defense: 1, shield: 0, selfHeal: 0.5, allyHeal: 2, allyBoost: 1.5, progress: 1.25, survival: 1 }).favorLeaderGuard()
	assert.equal(PSYKEDELEEK.leaderGuardFactor, 1.5)
	assert.equal(new LeekProfile().leaderGuardFactor, 1, "a profile that does not favor the leader: factor 1")
	const w = world({ chips: [armoring()], ally: kassbi(), hits: atAlly({ amount: 60, count: 4 }) })
	const worth = (leaderId) => {
		const run = planBeam(w.me, w.context, PSYKEDELEEK, { depth: 1, everyCandidate: true, allies: [w.ally], ...(leaderId === undefined ? {} : { leaderId }) })
		const offered = guarded(run, "armoring", 7)
		assert.ok(offered.length > 0, "armoring on Kassbi is a candidate")
		return offered[0].outcome.allyGuard
	}
	// Kassbi (#7) exposé : 4 coups de 60 = 120 attendus par phase ; l'armure (27,5) les garde : 2 x 27,5 = 55 au poids prioritaire du soin d'allié.
	near(worth(undefined), 55, "no leader known")
	near(worth(3), 55, "the leader is another leek")
	near(worth(7), 1.5 * 55, "Kassbi is the leader")
	near(worth(null), 55, "no elected leader")
})

test("guard: without an exposed ally, no ally shield or max life is offered", () => {
	for (const chips of [[rampart()], [loam()], [armoring()]]) {
		for (const ally of [myBulb(), kassbi()]) {
			const w = world({ chips, ally })
			const run = planBeam(w.me, w.context, GP, { depth: 1, everyCandidate: true, allies: w.ally.summoned === true ? [] : [w.ally] })
			assert.ok(!run.trace.candidates.some((step) => step.allyAid?.kind === "protect"), `${chips[0].name} on ${w.ally.name}`)
		}
	}
})

test("Kassbi alone: no ally, no protection candidate, and the plan of a protection chip equals the plan without it", () => {
	const helmet = () => chip(21, "helmet", 3, 3, [feature(6, 15, 15, 2, 30)], { maxRange: 4 })
	const alone = world({ chips: [helmet()], hits: (cell) => cell.x >= 8 ? { amount: 40, count: 3 } : null })
	const run = planBeam(alone.me, alone.context, GP, { depth: 2, everyCandidate: true })
	assert.ok(run.trace.candidates.every((step) => step.allyAid === null))
	assert.equal(catalogFor(alone.me).aids.length, 1, "the helmet could protect an ally")
	assert.ok(!run.result.beam.some((node) => node.steps.some((step) => step.allyAid !== null)))
})

// ---- Simulation : mes bulbes lus avec leurs boucliers (`SimBulb.shields`) -------------------------------------------------------------------

test("simulated bulb: its shields are read (its own lose a turn before the enemy phase); its cell is lethal only above its HP under them", () => {
	const w = world({ ally: myBulb() })
	// Rempart posé par moi (3 tours) et casque qu'il s'est posé (2 tours lus à mon tour : 1 phase couverte).
	w.ally.effects = [{ type: 5, value: 12, turns: 3, caster: 1, item: 24 }, { type: 6, value: 20, turns: 2, caster: 9, item: 21 }]
	const sim = simBulbOf(w.ally, bulbModelOfEntity(w.ally))
	assert.deepEqual(sim.shields, [{ absolute: 0, relative: 12, turns: 3, item: 24 }, { absolute: 20, relative: 0, turns: 1, item: 21 }])
	near(bulbExposure(sim, 110), 110 - Math.min(110, 20 + 110 * 0.12), "the bound under both")
	const scene = { foes: [{ enemy: w.enemy, cell: w.enemy.cell, life: 1000 }], focus: -1, danger: () => 110, allies: [] }
	const bulbWorld = { lineOfSight: () => true, tick() {}, move: (from) => from, objective: objectiveOf(GP.weights) }
	assert.equal(playSimBulb(bulbWorld, { ...sim, shields: undefined }, scene).lethal, true, "110 >= 100 HP bare")
	assert.equal(playSimBulb(bulbWorld, sim, scene).lethal, false, "76.8 under its shields")
})

// ---- L'objectif d'un suiveur (`BulbObjectives.ts`) : « protéger », même valeur ------------------------------------------------------------

test("follower objective: protecting an exposed ally is an objective, worth what the book credits", () => {
	const w = world({ chips: [armoring()], ally: kassbi(), hits: atAlly({ amount: 60, count: 4 }) })
	const objective = objectiveOf(GP.weights)
	const found = followerObjective(w.me, [w.ally], null, objective, true, (cell) => mapGuardDanger(w.context.threat, cell))
	assert.equal(found?.kind, "protect")
	assert.equal(found.chip.name, "armoring")
	near(found.value, 0.5 * 27.5, "min(27.5, 120 expected) at allyHeal 0.5")
	assert.equal(followerObjective(w.me, [w.ally], null, objective, true), null, "no map: no protection")
})
