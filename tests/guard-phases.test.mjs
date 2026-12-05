import assert from "node:assert/strict"
import test from "node:test"

// Fiche 320 : une protection d'allié couvre plusieurs phases adverses ; chacune vaut le danger de la case de l'allié à SON tour (tour simulé
// correspondant du faisceau), et non plus le danger du tour du lancer à chaque phase. Avant : un casque posé maintenant, dont la 2e phase tombe au tour
// où l'ennemi s'approche, valait moins que reporté (combat 55375835, bulbe #7) : le bulbe passait son tour, casque prêt, chef menacé.
// Fiche 321 : lancée au tour k du faisceau, la phase t compte au poids de son tour relatif à celui du lancer (TURN_WEIGHTS[min(k + t − 1, 2)] /
// TURN_WEIGHTS[k], la règle de l'invocation) : la même phase pèse pareil, couverte par une protection posée maintenant ou plus tard. Avant : chaque phase
// à 1 ; poser en avance (1re phase sans danger) valait plus que poser au tour de la menace (banc v9 : 17 tours fidèles sur 21 changés par la 320).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { BULB_WEIGHTS, DEFAULT_PLAN_WEIGHTS, objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")
const { guardCredit, guardDangerOf } = await import("../dist/Classes/Plannification/AllyGuard.js")
const { TURN_WEIGHTS } = await import("../dist/Classes/Plannification/BeamTypes.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")
const { describe } = await import("../dist/Classes/Plannification/BookJournal.js")

const quiet = new LogConfig(); quiet.setAll(false); initLeekLogging(quiet)

const BULB = new LeekProfile(BULB_WEIGHTS)
const feature = (type, min, max, turns = 0, targets = 31) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers: 0 })
/** Casque (table du jeu) : absolu 15, 2 tours, 3 PT, recharge 3, portée 0-4, sur soi ou un allié. */
const helmet = () => ({ id: 21, name: "helmet", cost: 3, cooldown: 3, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: false, launchType: 7,
	maxUses: -1, area: 1, features: [feature(6, 15, 15, 2, 30)] })
/**
 * Visière, puce supposée du test : le casque sur un allié seulement, jamais sur le lanceur (cibles 26 : alliés, poireaux et invocations, sans le
 * lanceur) : le bulbe ne peut pas la garder pour lui quand sa case est menacée.
 */
const visor = () => ({ ...helmet(), id: 91, name: "visor", features: [feature(6, 15, 15, 2, 26)] })
/** Caillou : 2-34 dégâts, 2 PT, portée 0-5, ligne de vue. */
const pebble = () => ({ id: 19, name: "pebble", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 5, needsLos: true, launchType: 7,
	maxUses: -1, area: 1, features: [feature(1, 2, 34)] })

/**
 * Grille ouverte 25 x 11. Moi : bulbe chétif (#9, 90 PV, 4 PT, 0 PM ; `guard` prête, caillou hors de portée : rien à tirer) en (6,5). Le chef
 * Kassbi (#7, 800 PV, sans armure) en (6,8), à 3 cases. L'ennemi (#2) en (14,5). `chiefNow` : valeur de ses 2 coups à la phase qui suit ce tour
 * (carte du tour, sur ma case : le danger de la case du chef s'y lit, case connue la plus proche ; 0 : aucun). Capacité de l'ennemi aux tours
 * simulés (`reachOf`) : `hits` coups de 70 (5 par défaut) à 3 cases au plus, rien au-delà. `path` : ses cases successives (`mover`, l'ennemi
 * va de l'une à la suivante à chaque phase), la dernière gardée.
 */
function bulbTurn({ chiefNow, path, guard, hits = 5 }) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const place = (entity, key) => { entity.cell = cells.get(key); entity.cell.entity = entity; return entity }
	const chief = place({ id: 7, name: "Kassbi", life: 800, maxLife: 800, tp: 17, maxTP: 17, mp: 4, maxMP: 4, strength: 300, agility: 0, wisdom: 0,
		science: 0, magic: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], weapons: [], chips: [] }, "6,8")
	const me = place({ id: 9, name: "puny_bulb", summoned: true, summoner: chief, life: 90, maxLife: 90, tp: 4, maxTP: 4, mp: 0, maxMP: 0, strength: 16,
		agility: 16, wisdom: 16, science: 16, magic: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, weapon: null, weapons: [],
		chips: [guard, pebble()], effects: [], launchedEffects: [] }, "6,5")
	const enemy = place({ id: 2, name: "enemy", life: 1000, maxLife: 1000, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [] }, "14,5")
	globalThis.Fight = { turn: 3, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me, chief] }
	const reachable = computeReachableCells(me, me.mp, 3)
	const now = { enemyId: 2, name: "enemy", damage: 2 * chiefNow, hits: [{ amount: chiefNow, count: 2, shielded: true }] }
	const entries = new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: now.damage, breakdown: chiefNow > 0 ? [now] : [] }]))
	const close = { enemyId: 2, name: "enemy", damage: 70 * hits, hits: [{ amount: 70, count: hits, shielded: true }] }
	const threat = new ThreatMap(me.id, 3, entries,
		{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 },
		undefined, undefined, () => (distance) => distance <= 3 ? close : null)
	const steps = path.map((key) => cells.get(key))
	const mover = (foe) => {
		if (foe.id !== 2) return foe.cell
		const at = steps.findIndex((cell) => cell.id === foe.cell.id)
		return at < 0 ? steps[0] : steps[Math.min(at + 1, steps.length - 1)]
	}
	return planBeam(me, { reachable, threat }, BULB, { depth: 3, deepen: true, allies: [chief], mover }).result
}

const onChief = (name) => (step) => step.allyAid?.kind === "protect" && step.allyAid.chip.name === name && step.allyAid.ally.entity.id === 7
const keys = (node) => node.steps.map((step) => step.key).join(" | ")

// Chef menacé maintenant (2 coups de 20 : la visière en garde 30), plus fort au tour suivant (l'ennemi vient en (7,10), à 3 cases : 4 coups de 70,
// la visière en garde 60). Posée maintenant, elle couvre les deux phases : 30 + 0,6 x 0,88 x 60 = 61,7 (2e phase au poids de son tour, fiche 321 ;
// survie du bulbe lanceur), contre 0,6 x 60 + 0,4 x 0,88 x 60 = 57,1 reportée au tour suivant (phases 2 et 3). Avant la 320 : 1,88 x 30 = 56,4
// maintenant contre 0,6 x 1,88 x 60 = 67,7, le bulbe la reportait. Le test avait 5 coups de 70 avant la 321 : au poids de leur tour, posée maintenant
// 30 + 0,6 x 0,88 x 75 = 69,6 et reportée 0,6 x 75 + 0,4 x 0,88 x 75 = 71,4 se valent presque (la 1re phase contre la 3e) : la survie départage.
test("fiche 320: an idle bulb casts its visor on its chief now when the 2nd covered phase falls on the turn the enemy comes close", () => {
	const result = bulbTurn({ chiefNow: 20, path: ["7,10"], guard: visor(), hits: 4 })
	assert.ok(result.depth >= 2, `the beam reaches the next turn: depth ${result.depth}`)
	const now = result.best.steps[0]
	assert.ok(onChief("visor")(now), `turn 1: the visor on the chief (${keys(result.best)})`)
	// Journal : le danger de la case du chef à chaque phase couverte, la 1re (carte du tour) puis la 2e (ennemi avancé).
	assert.deepEqual(now.guardPhases, [40, 280])
	assert.match(describe({ steps: [now] }, []), /ally protect:visor>#7 \d+\.\d x0\.\d\d phases 40>280 /)
})

// Garde : le chef n'est menacé qu'au-delà de la durée d'un casque posé maintenant (l'ennemi en (11,9), à 6 cases, puis en (7,10) au tour 3) :
// posé maintenant, il ne couvre que des phases sans danger et ne vaut rien ; le report reste permis. Le casque (sur soi aussi, sans valeur ici)
// garde un autre tour 1 que le tour vide : le faisceau ouvre les tours suivants.
test("fiche 320 guard: a helmet cast now that ends before the chief is threatened is not cast, the bulb keeps it for later", () => {
	const result = bulbTurn({ chiefNow: 0, path: ["11,9", "7,10"], guard: helmet() })
	assert.ok(result.depth >= 3, `the beam reaches the 3rd turn: depth ${result.depth}`)
	const [now, ...later] = result.best.steps
	assert.ok(now.allyAid === null && now.supports.length === 0, `turn 1: nothing cast (${keys(result.best)})`)
	assert.ok(later.some(onChief("helmet")), `a later turn: the helmet on the chief (${keys(result.best)})`)
})

// ---- Fiche 321 : chaque phase au poids de son tour ------------------------------------------------------------------------------------------

const near = (actual, expected, message = "") => assert.ok(Math.abs(actual - expected) < 1e-9, `${message} ${actual} != ${expected}`)
const KASSBI = objectiveOf(DEFAULT_PLAN_WEIGHTS)
const NO_STATS = { wisdom: 0, resistance: 0, science: 0, agility: 0 }
const care = (fields) => ({ heal: 0, rawHeal: 0, ticks: [], vitality: 0, nova: 0, absolute: 0, rawAbsolute: 0, relative: 0, rawRelative: 0, turns: 0, ...fields })
/** Trois coups de 40 sur la case de l'allié (danger 120 : 60 attendus ; sous un absolu de 15, 37,5). */
const threeHits = () => guardDangerOf([{ enemyId: 2, damage: 120, hits: [{ amount: 40, count: 3, shielded: true }] }], undefined)
const calm = () => guardDangerOf([], undefined)
/** Poids de la phase t d'une protection lancée au tour k du faisceau, relatif à ce tour. */
const weight = (k, t) => TURN_WEIGHTS[Math.min(k + t - 1, 2)] / TURN_WEIGHTS[Math.min(k, 2)]

test("fiche 321: cast at beam turn k, the phase t of a shield weighs TURN_WEIGHTS[min(k + t - 1, 2)] / TURN_WEIGHTS[k]; the follower objective weighs none", () => {
	const helmet = { chip: { id: 21, name: "helmet" }, care: care({ absolute: 15, turns: 2 }), stacks: false, locked: false }
	const leek = { life: 300, shields: [] }
	// 22,5 évités par phase au poids `allyHeal` de Kassbi (0,5).
	for (const k of [0, 1, 2]) {
		near(guardCredit(helmet, leek, threeHits(), NO_STATS, KASSBI, false, [threeHits()], k), 0.5 * 22.5 * (1 + weight(k, 2)), `turn ${k}`)
	}
	near(guardCredit(helmet, leek, threeHits(), NO_STATS, KASSBI, false, [threeHits()]), 0.5 * 22.5 * 2, "follower objective: no weight")
	// La même phase pèse pareil : couverte en 2e phase d'un casque posé au tour 1, ou en 1re d'un casque posé au tour 2, au poids de l'étape.
	const asSecond = TURN_WEIGHTS[0] * guardCredit(helmet, leek, calm(), NO_STATS, KASSBI, false, [threeHits(), calm()], 0)
	const asFirst = TURN_WEIGHTS[1] * guardCredit(helmet, leek, threeHits(), NO_STATS, KASSBI, false, [calm()], 1)
	near(asSecond, asFirst, "the same covered phase, cast now or at the next turn")
	assert.ok(asSecond > 0)
})

test("fiche 321: max life weighs at the phase that spends it (the follower objective: min(gain, expected loss of the 3 phases))", () => {
	const armoring = { chip: { id: 67, name: "armoring" }, care: care({ vitality: 30 }), stacks: false, locked: false }
	const leek = { life: 300, shields: [] }
	// 60 attendus dès la 1re phase : les 30 PV y servent, poids 1.
	near(guardCredit(armoring, leek, threeHits(), NO_STATS, KASSBI, false, [threeHits()], 0), 0.5 * 30)
	// Rien à la 1re, 60 à la 2e : les 30 PV servent à la 2e phase, au poids 0,6.
	near(guardCredit(armoring, leek, calm(), NO_STATS, KASSBI, false, [threeHits()], 0), 0.5 * 30 * weight(0, 2))
	// 4 attendus par phase : 4 à chaque phase, chacune à son poids.
	const light = guardDangerOf([{ enemyId: 2, damage: 8, hits: [{ amount: 8, count: 1, shielded: true }] }], undefined)
	near(guardCredit(armoring, leek, light, NO_STATS, KASSBI, false, [light], 0), 0.5 * 4 * (1 + weight(0, 2) + weight(0, 3)))
	near(guardCredit(armoring, leek, calm(), NO_STATS, KASSBI, false, [threeHits()]), 0.5 * 30, "follower objective")
})

/** Invocation (bulbe chétif officiel, modèle 1 : casque, caillou 2-34, bandage 23-28, protéine 80-100 force brute 2 tours) : 6 PT, recharge 4. */
const chip = (id, name, cost, cooldown, features, extra = {}) =>
	({ id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7, maxUses: -1, area: 1, features, ...extra })
const punyBulb = () => chip(73, "puny_bulb", 6, 4, [feature(14, 1, 1)], {
	minRange: 1, maxRange: 3, needsLos: true, bulbStats: { 0: [50, 300], 1: [4, 7], 2: [3, 5], 3: [0, 100], 4: [0, 100], 6: [0, 100], 12: [0, 100], 13: [0, 0] },
	bulbChips: [chip(21, "helmet", 3, 3, [feature(6, 15, 15, 2)], { maxRange: 4 }), chip(19, "pebble", 2, 1, [feature(1, 2, 34)], { needsLos: true, maxRange: 5 }),
		chip(3, "bandage", 2, 1, [feature(2, 23, 28)], { needsLos: true, maxRange: 6 }), chip(8, "protein", 3, 3, [feature(38, 80, 100, 2)], { maxRange: 4 })]
})
/** Plastron, puce supposée du test : absolu 25 pendant 3 tours sur un allié seulement (cibles 26), 4 PT, recharge 4, portée 0-4. */
const plate = () => chip(92, "plate", 4, 4, [feature(6, 25, 25, 3, 26)], { maxRange: 4 })
const LEADER = new LeekProfile({ attack: 1, kill: 0.5, defense: 1, shield: 1, selfHeal: 0.5, allyHeal: 0.5, allyBoost: 0.5, progress: 1.25, survival: 1 })
const BULBS = new LeekProfile({ attack: 1, kill: 0.5, defense: 0, shield: 0, selfHeal: 0, allyHeal: 1, allyBoost: 1, progress: 1.25, survival: 0 })

/**
 * Grille ouverte 25 x 11. Moi : poireau invocateur (#1, niveau 49, 9 PT, 0 PM, sans arme) en (6,5) : l'invocation (6 PT) ou le plastron (4 PT),
 * pas les deux. Le chef Kassbi (#7, 800 PV) en (6,8). L'ennemi (#2) en (20,5) : aucun danger au tour présent (carte du tour vide), puis il vient en
 * (7,10), à 3 cases du chef (5 coups de 70) et à 6 de moi (rien).
 */
function summonerTurn() {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const place = (entity, key) => { entity.cell = cells.get(key); entity.cell.entity = entity; return entity }
	const chief = place({ id: 7, name: "Kassbi", life: 800, maxLife: 800, tp: 17, maxTP: 17, mp: 4, maxMP: 4, strength: 300, agility: 0, wisdom: 0,
		science: 0, magic: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [], weapons: [], chips: [] }, "6,8")
	const me = place({ id: 1, name: "GrosPoivreau", level: 49, life: 700, maxLife: 700, tp: 9, maxTP: 9, mp: 0, maxMP: 0, strength: 0, agility: 0,
		wisdom: 0, science: 0, magic: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, weapon: null, weapons: [], chips: [punyBulb(), plate()],
		effects: [], launchedEffects: [] }, "6,5")
	me.summon = () => 1
	const enemy = place({ id: 2, name: "enemy", life: 1000, maxLife: 1000, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [] }, "20,5")
	globalThis.Fight = { turn: 3, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me, chief] }
	const reachable = computeReachableCells(me, me.mp, 3)
	const entries = new Map([...reachable.entries()].map(({ cell, cost }) => [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: 0, breakdown: [] }]))
	const close = { enemyId: 2, name: "enemy", damage: 350, hits: [{ amount: 70, count: 5, shielded: true }] }
	const threat = new ThreatMap(me.id, 3, entries,
		{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 },
		undefined, undefined, () => (distance) => distance <= 3 ? close : null)
	const mover = (foe) => foe.id === 2 ? cells.get("7,10") : foe.cell
	return planBeam(me, { reachable, threat }, LEADER, { depth: 3, deepen: true, allies: [chief], mover, bulbProfile: BULBS }).result
}

// Posé maintenant, le plastron couvre la phase sans danger, puis deux phases menacées ; reporté au tour suivant, les trois phases menacées. Avant :
// chaque phase à 1, posé maintenant il valait 2 phases de crédit plein et prenait les PT de l'invocation, reportée d'un tour (combats 55283243 tour 1,
// 55317939 tour 1). Au poids de son tour, chaque phase menacée pèse pareil des deux façons : l'invocation passe d'abord.
test("fiche 321: a summoner out of danger summons now and puts the protection on its ally at the turn it covers the threat", () => {
	const result = summonerTurn()
	assert.ok(result.depth >= 2, `the beam reaches the next turn: depth ${result.depth}`)
	const [now, next] = result.best.steps
	assert.ok(now.summon !== null && now.allyAid === null, `turn 1: the summon, not the plate (${keys(result.best)})`)
	assert.ok(onChief("plate")(next), `turn 2: the plate on the chief (${keys(result.best)})`)
	const early = result.beam.find((node) => onChief("plate")(node.steps[0]))
	assert.ok(early !== undefined && early.steps[0].guardPhases?.[0] === 0, "the plate cast now, its 1st phase without danger, is still a plan of the beam")
	assert.ok(result.best.score > early.score, `${result.best.score} > ${early.score}`)
})
