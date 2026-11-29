import assert from "node:assert/strict"
import test from "node:test"
import { stagnationEscape } from "../dist/Classes/Plannification/TacticalStagnation.js"
import { PASSIVE_DANGER_LIFE_FRACTION } from "../dist/Classes/Plannification/TacticalScore.js"
import { Budget } from "../dist/Classes/Plannification/TacticalTypes.js"
import { initLeekLogging, LogConfig, LOG_CONTEXT } from "../dist/Toolbox/Logger.js"

// Combat 55085902 : trois fois (tours 9, 15, 20) l'ennemi a tiré le premier. La marche d'impasse (`riskFree`, poids du risque
// annulé par la passivité) retenait la case de plus petite distance de marche parmi tout danger < 0,75 x mes PV : aux tours 14 et 19
// elle finissait à 1-2 pas de la zone de tir, en danger 78,75, alors qu'une case de danger 0 plus proche existait. Règle à deux
// niveaux : niveau 0 = zone de tir (marche 0 : je tire ce tour-ci, avant l'ennemi) ou danger <= celui de ma case ; niveau 1 = toute
// autre case sous 0,75 x mes PV, choisie seulement si aucune case de niveau 0 n'est plus proche (la passivité franchit une bande
// exposée plus profonde que mes PM : combat 54940819, `stagnation-escape-fight-54940819.test.mjs`). Monde synthétique : couloir
// 40 x 3, ligne y = 1 pour mes cases ; le danger est un MODÈLE donné par le test, pas la carte de danger du jeu.

const LIFE = 218
const EXPOSED = 78.75
const grid = new Map()
for (let x = 0; x < 40; x++) for (let y = 0; y < 3; y++) grid.set(`${x},${y}`, { id: x * 3 + y, x, y, obstacle: false, entity: null })
const at = (x, y) => grid.get(`${x},${y}`) ?? null
const key = (cell) => cell.x * 4096 + cell.y

/** `zoneFrom` : première colonne de la zone de tir (6 colonnes). `step` : coût simulé par lecture de `System.operations` (coupe le BFS). */
function escape({ meX = 1, mp = 4, zoneFrom, dangerAt, riskFree = true, step = null }) {
	if (step === null) delete globalThis.System
	else {
		let operations = 0
		globalThis.System = { maxOperations: 2_000_000, get operations() { operations += step; return operations } }
	}
	globalThis.Field = { cellFromXY: at }
	const config = new LogConfig(); config.setAll(false); config.setEnabled(LOG_CONTEXT.PLANNING, true)
	initLeekLogging(config)
	for (const cell of grid.values()) cell.entity = null
	const me = { id: 1, cell: at(meX, 1), life: LIFE, strength: 10 }
	me.cell.entity = me
	const chip = { name: "zone" }
	const zone = [...grid.values()].filter((cell) => cell.x >= zoneFrom && cell.x < zoneFrom + 6)
	const entries = []
	for (let x = Math.max(0, meX - mp); x <= meX + mp; x++) entries.push({ cell: at(x, 1), cost: Math.abs(x - meX) })
	const dangers = new Map([...grid.values()].map((cell) => [key(cell), dangerAt(cell.x)]))
	const skipped = { refused: 0, noProgress: null }
	const messages = []
	const original = console.log
	try {
		console.log = (message) => messages.push(String(message))
		const plan = stagnationEscape({
			me, target: { id: 2, cell: at(39, 1) }, turns: 4, weapons: [], attackChips: [chip], chipZones: new Map([[chip, zone]]),
			entries, dangers, preparation: { weaponCells: new Map() }, skipped, budget: new Budget(), visited: () => false, riskFree
		})
		return { plan, skipped, messages }
	} finally { console.log = original; delete globalThis.System }
}

test("turn 14: a danger-0 cell outside the firing zone beats a closer exposed one, then the next turn reaches the zone", () => {
	// Zone dès x = 7 (marche 6 depuis x = 1, hors de portée de 4 PM) ; x >= 5 exposé : l'ancienne règle allait en x = 5, 2 pas de la zone.
	const dangerAt = (x) => x >= 5 ? EXPOSED : 0
	const first = escape({ zoneFrom: 7, dangerAt })
	assert.ok(first.plan, `a move is expected, got hold: ${first.skipped.noProgress}`)
	assert.equal(first.plan.destination.x, 4, "closest cell that does not raise my exposure")
	assert.equal(first.plan.danger, 0)
	assert.equal(first.plan.stagnation.walkAfter, 3)
	assert.equal(first.plan.afterMp, 3)
	assert.ok(!first.messages.some((message) => message.includes("exposed: no closer cell")))
	// Tour suivant, depuis cette case : la zone est à 3 pas, atteignable avec 4 PM ; le danger de la zone est accepté (je tire en premier).
	const second = escape({ meX: 4, zoneFrom: 7, dangerAt })
	assert.equal(second.plan?.stagnation.walkAfter, 0, "in the firing zone: the shot follows")
	assert.equal(second.plan.destination.x, 7)
	assert.equal(second.plan.danger, EXPOSED)
})

test("a reachable firing cell is accepted although it raises my exposure (I shoot first, the reserve answers after)", () => {
	const { plan } = escape({ zoneFrom: 5, dangerAt: (x) => x >= 3 ? EXPOSED : 0 })
	assert.equal(plan?.stagnation.walkAfter, 0)
	assert.equal(plan.destination.x, 5, "x = 3 and x = 4 (exposed, outside the zone) are never preferred")
	assert.equal(plan.danger, EXPOSED)
})

test("turns 9 and 20: already exposed, firing zone reachable: unchanged, the zone is taken even above my own danger", () => {
	const { plan } = escape({ meX: 3, zoneFrom: 6, dangerAt: (x) => x >= 6 ? 100 : x >= 3 ? EXPOSED : 0 })
	assert.equal(plan?.stagnation.walkAfter, 0)
	assert.equal(plan.destination.x, 6)
	assert.equal(plan.danger, 100)
})

test("the life bound is kept: a firing cell at 0.75 x my life is refused, the safe cell outside the zone is taken", () => {
	const lethal = LIFE * PASSIVE_DANGER_LIFE_FRACTION
	const { plan } = escape({ zoneFrom: 5, dangerAt: (x) => x >= 5 ? lethal : 0 })
	assert.equal(plan?.destination.x, 4)
	assert.equal(plan.danger, 0)
})

test("ACCEPTED LIMIT: no cell at danger <= mine is closer -> the walk crosses the exposed band, as before (and says so)", () => {
	// Toutes les cases plus proches (x = 2 à 5) sont exposées, la zone est hors de portée : le franchissement historique est gardé
	// (sans lui l'impasse serait permanente quand la bande dépasse mes PM). La marche finit exposée sans tir : limite assumée.
	const { plan, messages } = escape({ zoneFrom: 8, dangerAt: (x) => x >= 2 ? EXPOSED : 0 })
	assert.equal(plan?.destination.x, 5, "closest cell below 0.75 x my life")
	assert.equal(plan.danger, EXPOSED)
	assert.ok(messages.some((message) => message.includes("exposed: no closer cell at danger <= 0")))
})

test("the safe level beats a closer exposed one even when it makes less progress (one step instead of three)", () => {
	// Me en x = 1 ; x = 2 sûr (marche 5), x = 3 à 5 exposés (marche 4 à 2) : on prend x = 2, pas la case exposée la plus proche.
	const { plan } = escape({ zoneFrom: 7, dangerAt: (x) => x >= 3 ? EXPOSED : 0, mp: 4, meX: 1 })
	assert.equal(plan?.destination.x, 2)
})

test("every closer cell at or above 0.75 x my life: hold, safety first", () => {
	const { plan, skipped, messages } = escape({ zoneFrom: 8, dangerAt: (x) => x >= 2 ? LIFE * PASSIVE_DANGER_LIFE_FRACTION : 0 })
	assert.equal(plan, null)
	assert.match(skipped.noProgress, /^stagnation: no cell with danger < 163\.5 \(0\.75 x my life\) closer by walking/)
	assert.ok(messages.some((message) => message.includes("holding, safety first")))
})

test("walking route search stopped by its allowance: the Manhattan fallback follows the same two levels", () => {
	// Plafond d'opérations atteint avant la fin du BFS : repli vers la case la plus proche de la cible, de niveau 0 d'abord (avant : x = 5).
	const safe = escape({ zoneFrom: 27, dangerAt: (x) => x >= 4 ? EXPOSED : 0, step: 100_000 })
	assert.equal(safe.plan?.progressModel, "stagnation approach")
	assert.equal(safe.plan.destination.x, 3)
	assert.equal(safe.plan.danger, 0)
	assert.ok(safe.messages.some((message) => message.includes("operations allowance")))
	// Aucune case de niveau 0 plus proche : la case exposée la plus proche est gardée (même limite que la route).
	const band = escape({ zoneFrom: 27, dangerAt: (x) => x >= 2 ? EXPOSED : 0, step: 100_000 })
	assert.equal(band.plan?.destination.x, 5)
	assert.ok(band.messages.some((message) => message.includes("exposed: no closer cell at danger <= 0")))
})

test("without riskFree nothing changes: danger <= mine, zone cells included, no exposed fallback", () => {
	const { plan } = escape({ zoneFrom: 5, dangerAt: (x) => x >= 5 ? EXPOSED : 0, riskFree: false })
	assert.equal(plan?.destination.x, 4, "the exposed firing cell stays refused")
	const walled = escape({ zoneFrom: 8, dangerAt: (x) => x >= 2 ? EXPOSED : 0, riskFree: false })
	assert.equal(walled.plan, null, "no cell at danger <= mine closer: hold")
})
