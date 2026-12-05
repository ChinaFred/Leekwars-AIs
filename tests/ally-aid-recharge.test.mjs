import assert from "node:assert/strict"
import test from "node:test"

// Fiche 318 : les aides d'allié (soin, boost, protection) comptent aussi aux tours simulés du faisceau, avec les règles du tour joué ; la
// recharge simulée retire d'elle-même une puce lancée plus tôt. Une puce lancée sur soi au tour joué paie ainsi l'aide qu'elle aurait donnée au
// chef au tour suivant. Avant : aides d'allié notées au tour joué seulement (`k === 0`).
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { stayStill } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { ThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")
const { logLaterAids } = await import("../dist/Classes/Plannification/BookJournal.js")
const { captureLines } = await import("./helpers/turn-world.mjs")

const quiet = new LogConfig(); quiet.setAll(false); initLeekLogging(quiet)

const BULB = new LeekProfile(BULB_WEIGHTS)
const feature = (type, min, max, turns = 0, targets = 31) => ({ type, minValue: min, maxValue: max, turns, targets, modifiers: 0 })
/** Casque (table du jeu) : absolu 15, 2 tours, 3 PT, recharge 3, portée 0-4, sur soi ou un allié. */
const helmet = () => ({ id: 21, name: "helmet", cost: 3, cooldown: 3, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: false, launchType: 7,
	maxUses: -1, area: 1, features: [feature(6, 15, 15, 2, 30)] })
/** Caillou : 2-34 dégâts, 2 PT, portée 0-5, ligne de vue. */
const pebble = () => ({ id: 19, name: "pebble", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 5, needsLos: true, launchType: 7,
	maxUses: -1, area: 1, features: [feature(1, 2, 34)] })

/** Bandage : soin 23-28, 2 PT, recharge 1, portée 0-6. Boucle : casque à recharge 1 (absolu 15, 2 tours, 2 PT), puce supposée du test. */
const bandage = () => ({ id: 3, name: "bandage", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: true, launchType: 7,
	maxUses: -1, area: 1, features: [feature(2, 23, 28)] })
const buckler = () => ({ ...helmet(), id: 90, name: "buckler", cost: 2, cooldown: 1 })

/**
 * Grille ouverte 25 x 11. Moi : bulbe chétif (#9, 90 PV, 4 PT, 0 PM ; casque prêt, caillou hors de portée : tour vide) en (6,5). Le chef
 * Kassbi (#7, 800 PV) en (6,8), à 3 cases : il porte son armure (absolu 40, 5 tours). L'ennemi (#2) en (14,5) frappe ma case de 3 coups de
 * 40 : 120 sur mes 90 PV, mortel ; le casque me laisse 3 x 25 = 75, sûr. Ces coups ne passent pas l'armure du chef : un casque sur lui ne vaut
 * rien ce tour. Capacité de l'ennemi aux tours simulés (`reachOf`) : 3 coups de 70 à 3 cases au plus, rien au-delà. `arrives` : il vient en
 * (7,10), à 3 cases du chef (3 x 30 passent l'armure, le casque en garde 45 par phase) et à 6 de moi (sûr, hors de portée du caillou) ; sinon
 * il reste sur place et le chef reste à l'abri. `chips` : mes puces ; `life` : PV du chef ; `armor` : son armure.
 */
function bulbTurn({ arrives = false, chips = [helmet(), pebble()], life = 800, armor = true } = {}) {
	delete globalThis.System
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const place = (entity, key) => { entity.cell = cells.get(key); entity.cell.entity = entity; return entity }
	const chief = place({ id: 7, name: "Kassbi", life, maxLife: 800, tp: 17, maxTP: 17, mp: 4, maxMP: 4, strength: 300, agility: 0, wisdom: 0,
		science: 0, magic: 0, resistance: 0, absoluteShield: armor ? 40 : 0, relativeShield: 0, effects: armor ? [{ type: 6, value: 40, turns: 5, caster: 7, item: 99 }] : [],
		launchedEffects: [], weapons: [], chips: [] }, "6,8")
	const me = place({ id: 9, name: "puny_bulb", summoned: true, summoner: chief, life: 90, maxLife: 90, tp: 4, maxTP: 4, mp: 0, maxMP: 0, strength: 16,
		agility: 16, wisdom: 16, science: 16, magic: 0, resistance: 0, absoluteShield: 0, relativeShield: 0, weapon: null, weapons: [], chips,
		effects: [], launchedEffects: [] }, "6,5")
	const enemy = place({ id: 2, name: "enemy", life: 1000, maxLife: 1000, mp: 3, tp: 10, weapon: { maxRange: 6 }, weapons: [], chips: [],
		absoluteShield: 0, relativeShield: 0, effects: [], launchedEffects: [] }, "14,5")
	globalThis.Fight = { turn: 3, me, getAliveEnemies: () => [enemy], getNearestEnemy: () => enemy, getEnemies: () => [enemy], getAllies: () => [me, chief] }
	const reachable = computeReachableCells(me, me.mp, 3)
	const now = { enemyId: 2, name: "enemy", damage: 120, hits: [{ amount: 40, count: 3, shielded: true }] }
	const close = { enemyId: 2, name: "enemy", damage: 210, hits: [{ amount: 70, count: 3, shielded: true }] }
	const threat = new ThreatMap(me.id, 3, new Map([...reachable.entries()].map(({ cell, cost }) =>
		[cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: now.damage, breakdown: [now] }])),
	{ candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: 1, pairsEvaluated: 0, lineOfSightCalls: 0 },
	undefined, undefined, () => (distance) => distance <= 3 ? close : null)
	const mover = arrives ? (foe) => foe.id === 2 ? cells.get("7,10") : foe.cell : stayStill
	return planBeam(me, { reachable, threat }, BULB, { depth: 3, deepen: true, allies: [chief], mover }).result
}

const selfHelmet = (step) => step.supports.some((support) => support.chip.name === "helmet")
const chiefHelmet = (step) => step.allyAid?.kind === "protect" && step.allyAid.chip.name === "helmet" && step.allyAid.ally.entity.id === 7

test("fiche 318: an idle bulb keeps its ready helmet for its chief, threatened only at the next turn, when it is worth more than on itself", () => {
	const result = bulbTurn({ arrives: true })
	assert.ok(result.depth >= 2, `the beam reaches the next turn: depth ${result.depth}`)
	const [now, next] = result.best.steps
	assert.ok(!selfHelmet(now) && now.allyAid === null, `turn 1: no helmet, kept for the chief (${now.key})`)
	assert.ok(chiefHelmet(next), `turn 2: the helmet on the chief (${next.key})`)
	// Ce que le casque sur lui vaut au tour suivant, au poids de ce tour (0,6), passe ce qu'il me vaut maintenant (ma mort évitée).
	const kept = result.beam.find((node) => selfHelmet(node.steps[0]))
	assert.ok(kept !== undefined, "the helmet on myself is still a plan of the beam")
	assert.ok(next.outcome.allyGuard > 0, `its value on the chief: ${next.outcome.allyGuard}`)
	assert.ok(result.best.score > kept.score, `${result.best.score} > ${kept.score}`)
	// La recharge (3 tours) retire le casque des tours suivants du plan qui le pose sur moi : aucun casque n'y est noté.
	assert.ok(kept.steps.slice(1).every((step) => step.allyAid === null && !selfHelmet(step)), kept.steps.map((step) => step.key).join(" | "))
})

test("fiche 318 guard: the chief out of danger at the next turns, the bulb still puts its helmet on itself, nothing for the chief later", () => {
	const result = bulbTurn()
	assert.ok(result.depth >= 2, `depth ${result.depth}`)
	assert.ok(selfHelmet(result.best.steps[0]), result.best.steps[0].key)
	assert.ok(result.best.steps.every((step) => step.allyAid === null), result.best.steps.map((step) => step.key).join(" | "))
})

// Mémoire de l'enchaînement (`SimState.aidTargets`, `BeamAllyAids.aidTargetsAfter`) : une aide notée à un tour simulé lit l'allié après mes aides
// des tours d'avant. Sans elle, une puce à recharge 1 relancée au tour suivant serait créditée deux fois du même soin ou du même bouclier.
test("fiche 318 chain: a heal at the next turn gets only what my heal of this turn left missing", () => {
	const result = bulbTurn({ chips: [bandage()], life: 760, armor: false })
	const heals = (node) => node.steps.slice(0, 2).every((step) => step.allyAid?.kind === "heal" && step.allyAid.ally.entity.id === 7)
	const node = result.beam.find(heals)
	assert.ok(node !== undefined, result.beam.map((n) => n.steps.map((step) => step.key).join(" | ")).join("\n"))
	const [first, second] = node.steps.map((step) => step.outcome.allyHeal)
	assert.ok(first > 0 && second > 0, `${first} then ${second}`)
	assert.ok(first + second <= 40 + 1e-9, `40 HP missing: ${first} + ${second}`)
})

test("fiche 318 chain: a shield recast at the next turn on the chief is worth only the phase it adds", () => {
	const result = bulbTurn({ chips: [buckler()], armor: false })
	const guards = (node) => node.steps.slice(0, 2).every((step) => step.allyAid?.kind === "protect" && step.allyAid.ally.entity.id === 7)
	const node = result.beam.find(guards)
	assert.ok(node !== undefined, result.beam.map((n) => n.steps.map((step) => step.key).join(" | ")).join("\n"))
	const [first, second] = node.steps.map((step) => step.outcome.allyGuard)
	// Posé au tour 1 pour 2 phases, il couvre encore la 1re phase du tour 2 : la relance (qui le remplace) n'ajoute que la 2e.
	assert.ok(second > 0 && second <= first / 2 + 1e-9, `${first} then ${second}`)
})

test("fiche 318 journal: one essential line names the aids of the simulated turns of the chosen chain, none without them", () => {
	const kept = bulbTurn({ arrives: true }).best.steps
	const none = bulbTurn().best.steps
	const loud = new LogConfig(); loud.setAll(true); initLeekLogging(loud)
	try {
		const lines = captureLines(() => logLaterAids(kept))
		assert.equal(lines.length, 1, lines.join("\n"))
		// Le casque du tour 2 couvre les phases 2 et 3 ; la 3e au poids de son tour relatif au tour 2, 0,4 / 0,6 (fiche 321) : 17,4 x (1 + 0,88 x 2/3)
		// = 27,7 (avant : 17,4 x 1,88 = 32,8).
		assert.match(lines[0], /\[Book\] later aids: T\+1 protect:helmet>#7 27\.7 x0\.\d\d$/)
		assert.deepEqual(captureLines(() => logLaterAids(none)), [])
	} finally {
		initLeekLogging(quiet)
	}
})
