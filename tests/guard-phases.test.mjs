import assert from "node:assert/strict"
import test from "node:test"

// Fiche 320 : une protection d'allié couvre plusieurs phases adverses ; chacune vaut le danger de la case de l'allié à SON tour (tour simulé
// correspondant du faisceau), et non plus le danger du tour du lancer à chaque phase. Avant : un casque posé maintenant, dont la 2e phase tombe au tour
// où l'ennemi s'approche, valait moins que reporté (combat 55375835, bulbe #7) : le bulbe passait son tour, casque prêt, chef menacé.
globalThis.Effect = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8 }
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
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
 * simulés (`reachOf`) : 5 coups de 70 à 3 cases au plus, rien au-delà. `path` : ses cases successives (`mover`, l'ennemi va de l'une à la
 * suivante à chaque phase), la dernière gardée.
 */
function bulbTurn({ chiefNow, path, guard }) {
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
	const close = { enemyId: 2, name: "enemy", damage: 350, hits: [{ amount: 70, count: 5, shielded: true }] }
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

// Chef menacé maintenant (2 coups de 20 : la visière en garde 30), plus fort au tour suivant (l'ennemi vient en (7,10), à 3 cases : 5 coups de 70,
// la visière en garde 75). Posée maintenant, elle couvre les deux phases : 30 + 0,88 x 75 = 96 (survie du bulbe lanceur), contre 0,6 x 1,88 x 75 =
// 84,6 reportée au tour suivant (poids du tour, sa 2e phase au même danger). Avant : 1,88 x 30 = 56,4 maintenant, le bulbe la reportait.
test("fiche 320: an idle bulb casts its visor on its chief now when the 2nd covered phase falls on the turn the enemy comes close", () => {
	const result = bulbTurn({ chiefNow: 20, path: ["7,10"], guard: visor() })
	assert.ok(result.depth >= 2, `the beam reaches the next turn: depth ${result.depth}`)
	const now = result.best.steps[0]
	assert.ok(onChief("visor")(now), `turn 1: the visor on the chief (${keys(result.best)})`)
	// Journal : le danger de la case du chef à chaque phase couverte, la 1re (carte du tour) puis la 2e (ennemi avancé).
	assert.deepEqual(now.guardPhases, [40, 350])
	assert.match(describe({ steps: [now] }, []), /ally protect:visor>#7 \d+\.\d x0\.\d\d phases 40>350 /)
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
