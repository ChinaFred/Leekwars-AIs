import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals } from "./helpers/turn-world.mjs"

installGlobals()
const { playBaseGuard, GUARD_DISTANCE } = await import("../dist/Team/BaseGuard.js")
const orders = await import("../dist/Team/TeamOrders.js")

// Garde de la base (13 décembre 2026, décision de l'éleveur). Combat d'équipe 55789405 : Poireaujectile (niveau 18, un cœur), livre sauté faute
// d'opérations, avance de 4 cases vers un niveau 176 au plan B et meurt au tour suivant. Sous un ordre du chef qui nomme la base, il marche vers
// elle et la soigne, sans recherche.
const bandage = () => ({ id: 3, name: "bandage", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: true, launchType: 7,
	features: [{ type: 2, minValue: 10, maxValue: 15, turns: 0, targets: 31, modifiers: 0 }] })
const spark = () => ({ id: 18, name: "spark", cost: 3, cooldown: 0, currentCooldown: 0, minRange: 0, maxRange: 10, needsLos: false, launchType: 7,
	features: [{ type: 1, minValue: 8, maxValue: 16, turns: 0, targets: 31, modifiers: 0 }] })

/** Monde en ligne : moi en x = `at`, la base en x = 0, un ennemi en x = `foeAt` ; le jeu simulé applique portée, PT, PM et recharges. */
function world({ at, foeAt = 30, baseLife = 1000, chips = [bandage(), spark()] }) {
	const cell = (x) => ({ id: x, x, y: 0 })
	const base = { id: 6, name: "turret", life: baseLife, maxLife: 1000, cell: cell(0) }
	const foe = { id: 9, name: "foe", life: 500, maxLife: 500, cell: cell(foeAt) }
	const actions = []
	const inRange = (chip, target) => { const d = Math.abs(me.cell.x - target.cell.x); return d >= chip.minRange && d <= chip.maxRange }
	const me = {
		id: 5, name: "Poireaujectile", life: 300, maxLife: 351, tp: 10, mp: 4, wisdom: 0, agility: 0, weapon: null, weapons: [], chips, cell: cell(at),
		moveToward(target, mp) {
			// Vers une entité : jusqu'à la case voisine ; vers une case : jusqu'à elle.
			const to = target.cell ?? target
			const step = Math.min(mp, this.mp, Math.max(0, Math.abs(this.cell.x - to.x) - (target.cell ? 1 : 0)))
			this.cell = cell(this.cell.x + Math.sign(to.x - this.cell.x) * step)
			this.mp -= step
			if (step > 0) actions.push(`move>${this.cell.x}`)
			return step
		},
		canUseChip: (chip, target) => chip.cost <= me.tp && chip.currentCooldown === 0 && inRange(chip, target),
		useChip(chip, target) {
			if (!this.canUseChip(chip, target)) return 0
			this.tp -= chip.cost
			chip.currentCooldown = chip.cooldown
			if (chip.name === "bandage") target.life = Math.min(target.maxLife, target.life + 12)
			else target.life -= 12
			actions.push(`${chip.name}#${target.id}`)
			return 1
		},
		canUseWeapon: () => false, useWeapon: () => 0
	}
	globalThis.Field = { ...globalThis.Field, cellFromXY: (x, y) => y === 0 ? { ...cell(x), obstacle: false, entity: x === 0 ? base : null } : null }
	Object.assign(globalThis.Fight, { me, turn: 6, getAliveEnemies: () => [foe], getEnemies: () => [foe], getAllies: () => [base] })
	return { me, base, foe, actions }
}

test("base guard: walks to the heal range of the wounded base and heals it, then itself, never toward the enemy", () => {
	const fight = { ...globalThis.Fight }
	try {
		const { me, base, actions } = world({ at: 9, baseLife: 600 })
		const lines = captureLines(() => assert.equal(playBaseGuard(me, base, 0), true))
		// Bandage : portée 6. De 9 à 6 cases en 3 pas, soin de la base, recharge : pas de second soin ; l'ennemi à 24 cases est hors de portée.
		assert.deepEqual(actions, ["move>8", "move>7", "move>6", "bandage#6"])
		assert.equal(base.life, 612)
		assert.ok(lines.some((text) => text.startsWith("[Team] guard: base #6 (order of leader #0") && text.endsWith("move 3, heal:bandage #6 x1")), lines.join("\n"))
	} finally { Object.assign(globalThis.Fight, fight) }
})

test("base guard: intact base, the leek comes within GUARD_DISTANCE cells, heals itself and shoots an enemy in range without moving on", () => {
	const fight = { ...globalThis.Fight }
	try {
		const { me, base, actions } = world({ at: 5, foeAt: 12 })
		captureLines(() => assert.equal(playBaseGuard(me, base, 0), true))
		assert.equal(me.cell.x, GUARD_DISTANCE)
		assert.deepEqual(actions, ["move>4", "move>3", "bandage#5", "spark#9", "spark#9"])
		// Base morte ou absente : rien n'est joué, le plan B reprend.
		const dead = world({ at: 5, baseLife: 0 })
		assert.equal(playBaseGuard(dead.me, dead.base, 0), false)
		assert.equal(playBaseGuard(dead.me, undefined, 0), false)
		assert.deepEqual(dead.actions, [])
	} finally { Object.assign(globalThis.Fight, fight) }
})

test("orders: the guard travels with the order, with or without the expected loss; an old order without it decodes as before", () => {
	const plain = { turn: 3, leader: 0, focus: 9, guard: 6 }
	assert.deepEqual(orders.encodeOrders(plain), ["kassbi-orders-1", 3, 0, 9, 0, 0, 6, 0])
	assert.deepEqual(orders.decodeOrders(orders.encodeOrders(plain)), plain)
	const full = { turn: 3, leader: 0, focus: 9, expected: { loss: 12.5, life: 300 }, guard: 6 }
	assert.deepEqual(orders.decodeOrders(orders.encodeOrders(full)), full)
	assert.deepEqual(orders.decodeOrders(["kassbi-orders-1", 3, 0, 9]), { turn: 3, leader: 0, focus: 9 })
	assert.deepEqual(orders.decodeOrders(["kassbi-orders-1", 3, 0, 9, 0, 0, "x"]), { turn: 3, leader: 0, focus: 9 })
})

// Idée de l'éleveur (13 décembre 2026) : le chef a calculé sa carte de danger, le petit n'en a pas ; l'ordre lui indique des cases sûres.
test("base guard: with safe cells from the leader's danger map, an intact base sends the leek to the nearest free safe cell", () => {
	const fight = { ...globalThis.Fight }, field = globalThis.Field
	try {
		const { me, base, actions } = world({ at: 9, chips: [] })
		// (0,0) est la case de la base (occupée), (7,0) est la plus proche de moi, (5,0) plus loin, (4,1) hors du terrain simulé.
		const lines = captureLines(() => assert.equal(playBaseGuard(me, base, 0, [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 7, y: 0 }, { x: 4, y: 1 }]), true))
		assert.deepEqual(actions, ["move>8", "move>7"])
		assert.ok(lines.some((text) => text.includes("move 2 to safe cell (7,0)")), lines.join("\n"))
	} finally { Object.assign(globalThis.Fight, fight); globalThis.Field = field }
})

test("orders: safe cells are the free zero-danger cells of the leader's map nearest to the base, 4 at most, and travel with the order", () => {
	const entry = (x, danger, entity = null) => ({ cell: { id: x, x, y: 0, entity }, danger })
	const threat = { entries: () => [entry(9, 0), entry(2, 0), entry(1, 40), entry(3, 0, { id: 1 }), entry(4, 0), entry(6, 0), entry(5, 0)][Symbol.iterator]() }
	assert.deepEqual(orders.safeCells(threat, { x: 0, y: 0 }), [{ x: 2, y: 0 }, { x: 4, y: 0 }, { x: 5, y: 0 }, { x: 6, y: 0 }])
	assert.deepEqual(orders.safeCells(null, { x: 0, y: 0 }), [])
	const sent = { turn: 3, leader: 0, focus: 9, guard: 6, safe: [{ x: 2, y: 0 }, { x: -4, y: 7 }] }
	assert.deepEqual(orders.encodeOrders(sent), ["kassbi-orders-1", 3, 0, 9, 0, 0, 6, 0, 2, 0, -4, 7])
	assert.deepEqual(orders.decodeOrders(orders.encodeOrders(sent)), sent)
	// Paires mal formées : l'ordre vaut sans cases sûres.
	assert.deepEqual(orders.decodeOrders(["kassbi-orders-1", 3, 0, 9, 0, 0, 6, 0, 2]), { turn: 3, leader: 0, focus: 9, guard: 6 })
})

// Combats d'équipe 55793093 et 55794464 (version 77) : 0 PT dépensé sur les quatre tours de garde, Motivation jamais lancée.
test("base guard: leftover TP cast each ready boost chip once, on the leader in range, else on the leek itself", () => {
	const fight = { ...globalThis.Fight }
	const motivation = () => ({ id: 15, name: "motivation", cost: 4, cooldown: 6, currentCooldown: 0, minRange: 0, maxRange: 5, needsLos: true, launchType: 7,
		features: [{ type: 7, minValue: 2, maxValue: 2, turns: 3, targets: 31, modifiers: 0 }] })
	try {
		const near = world({ at: 3, chips: [motivation()] })
		const lines = captureLines(() => assert.equal(playBaseGuard(near.me, near.base, 6), true))
		assert.deepEqual(near.actions, ["motivation#6"])
		assert.ok(lines.some((text) => text.endsWith("boost:motivation #6")), lines.join("\n"))
		// Aucun allié à portée (case sûre atteinte à 9 cases) : sur moi.
		const far = world({ at: 9, chips: [motivation()] })
		captureLines(() => assert.equal(playBaseGuard(far.me, far.base, 6, [{ x: 9, y: 0 }]), true))
		assert.deepEqual(far.actions, ["motivation#5"])
	} finally { Object.assign(globalThis.Fight, fight) }
})

// Posture d'assaut (13 décembre 2026, essai de l'éleveur). Combat d'équipe 55789405 : 3 tours sans un tir à 6 contre 1 et sa tourelle. En net
// surnombre, le chef ordonne l'assaut : chaque poireau joue sa défense un cran plus bas, avec une ligne de journal à chaque changement.
test("assault stance: ordered only when clearly outnumbering; defense one level lower while the order stands, logged at each change", async () => {
	const stance = await import("../dist/Team/TeamStance.js")
	const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
	assert.deepEqual([[6, 1], [4, 2], [6, 3], [3, 1], [2, 0], [6, 4], [4, 3], [2, 1], [1, 0], [3, 2]].map(([a, e]) => stance.outnumbers(a, e)),
		[true, true, true, true, true, false, false, false, false, false])
	assert.deepEqual([2, 1.5, 1, 0.5, 0, 0.7].map(stance.lowerDefense), [1.5, 1, 0.5, 0, 0, 0.5])
	stance.resetStances()
	const profile = new LeekProfile({ attack: 1.3, defense: 1, survival: 1 }).favorLeaderGuard()
	const me = { id: 4 }
	let played
	const on = captureLines(() => { played = stance.stanceProfile(me, profile, true, 0) })
	assert.deepEqual(on.filter((text) => text.startsWith("[Team] stance")), ["[Team] stance assault (leader #0): defense 1 -> 0.5"])
	assert.deepEqual({ ...played.weights }, { ...profile.weights, defense: 0.5 })
	assert.equal(played.leaderGuardFactor, profile.leaderGuardFactor)
	// Même posture au tour suivant : même profil, aucune ligne ; fin de l'ordre : profil d'origine, une ligne.
	assert.deepEqual(captureLines(() => assert.equal(stance.stanceProfile(me, profile, true, 0), played)).filter((text) => text.startsWith("[Team] stance")), [])
	const off = captureLines(() => assert.equal(stance.stanceProfile(me, profile, false, 0), profile))
	assert.deepEqual(off.filter((text) => text.startsWith("[Team] stance")), ["[Team] stance normal: defense 0.5 -> 1"])
	// L'ordre voyage avec la posture.
	const sent = { turn: 3, leader: 0, focus: 9, guard: 6, assault: true }
	assert.deepEqual(orders.encodeOrders(sent), ["kassbi-orders-1", 3, 0, 9, 0, 0, 6, 1])
	assert.deepEqual(orders.decodeOrders(orders.encodeOrders(sent)), sent)
})

// Défense de la base (13 décembre 2026). 22 combats d'équipe : les 4 défaites sont notre tourelle tuée en 1 à 3 tours, nos poireaux à 15-21
// cases ; 55791284 : son agresseur, cible du chef aux tours 1 et 2, est abandonné en s'éloignant de nos poireaux.
test("base defense: the enemy leek nearest to our turret is the aggressor within 10 cells, or at any distance once the turret is hit", async () => {
	const defense = await import("../dist/Team/BaseDefense.js")
	const at = (id, x, extra = {}) => ({ id, name: `e${id}`, life: 500, cell: { id: x, x, y: 0 }, ...extra })
	const turret = at(6, 0)
	const far = at(9, 14), farther = at(8, 20), bulb = at(12, 2, { summoned: true }), dead = at(13, 1, { life: 0 })
	assert.equal(defense.aggressorOf(turret, [farther, far, bulb, dead], false), null, "à 14 cases, tourelle intacte : aucune alerte")
	assert.equal(defense.aggressorOf(turret, [farther, far, bulb, dead], true), far, "tourelle touchée : le poireau le plus proche d'elle")
	assert.equal(defense.aggressorOf(turret, [farther, far], false, 16), far, "ligne passée : à 14 cases de la base, nos poireaux à 16 au plus près")
	assert.equal(defense.aggressorOf(turret, [farther, far], false, 14), null, "ligne tenue")
	const near = at(10, 10), tied = at(7, 10)
	assert.equal(defense.aggressorOf(turret, [far, near, tied], false), tied, "à 10 cases : alerte ; à égalité le plus petit id")
	// L'ordre du chef : l'agresseur passe devant la cible de son plan, avec le drapeau `defend`.
	const fight = { ...globalThis.Fight }
	try {
		const leader = at(0, 15)
		Object.assign(globalThis.Fight, { me: leader, turn: 4, getAllies: () => [turret], getAliveEnemies: () => [far, near], getEnemies: () => [far, near] })
		const plain = orders.issueOrders(leader, far)
		assert.deepEqual([plain.orders.focus, plain.orders.defend, plain.source], [far.id, undefined, "leader plan"])
		const defended = orders.issueOrders(leader, far, 0, null, false, near)
		assert.deepEqual([defended.orders.focus, defended.orders.defend, defended.source], [near.id, true, "base defense"])
		assert.deepEqual(orders.encodeOrders({ turn: 4, leader: 0, focus: 10, assault: true, defend: true }), ["kassbi-orders-1", 4, 0, 10, 0, 0, -1, 3])
		assert.deepEqual(orders.decodeOrders(["kassbi-orders-1", 4, 0, 10, 0, 0, -1, 3]), { turn: 4, leader: 0, focus: 10, assault: true, defend: true })
		assert.deepEqual(orders.decodeOrders(["kassbi-orders-1", 4, 0, 10, 0, 0, 6, 2]), { turn: 4, leader: 0, focus: 10, guard: 6, defend: true })
	} finally { Object.assign(globalThis.Fight, fight) }
})
