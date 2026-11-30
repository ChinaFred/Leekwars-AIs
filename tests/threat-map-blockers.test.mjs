import assert from "node:assert/strict"
import test from "node:test"
import { engineLineOfSight } from "./helpers/engine-sight.mjs"

// Fiche 210 : la carte de danger lit les puces de PM de l'ennemi, les corps qu'il peut tuer avant de tirer, et le livre relit la carte
// sans les corps que mon plan tue. RAW_BUFF_MP (31) absent de l'objet : l'identifiant officiel est utilisé.
globalThis.Color = { rgb: () => 0 }
globalThis.Debug = { log() {}, pause() {} }
globalThis.Effect = { DAMAGE: 1, HEAL: 2, ABSOLUTE_SHIELD: 3, RELATIVE_SHIELD: 4, POISON: 5, BUFF_STRENGTH: 6 }
globalThis.Fight = { turn: 1 }

const { EnemyMemory } = await import("../dist/Classes/Context/EnemyMemory.js")
const { buildThreatMap } = await import("../dist/Classes/Context/ThreatMap.js")
const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { planBeam } = await import("../dist/Classes/Plannification/BookPlanner.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")

const config = new LogConfig(); config.setAll(false); initLeekLogging(config)

/** Grille sans obstacle ; ligne de vue du moteur (`helpers/engine-sight.mjs`) : une entité vivante bloque, sauf départ, arrivée, appelant. */
function makeWorld(width = 21, height = 11) {
	const cells = new Map()
	const entities = new Map()
	for (let x = 0; x < width; x++) {
		for (let y = 0; y < height; y++) cells.set(`${x},${y}`, { id: y * width + x, x, y, empty: true, obstacle: false, entity: null })
	}
	const cellAt = (x, y) => cells.get(`${x},${y}`) ?? null
	globalThis.Field = {
		cellFromXY: cellAt,
		lineOfSight: engineLineOfSight(cellAt, () => globalThis.Fight.me?.cell ?? null, (id) => entities.get(id)?.cell ?? null)
	}
	return {
		cell: cellAt,
		place(entity, x, y) {
			const cell = cellAt(x, y)
			cell.entity = entity
			entity.cell = cell
			entities.set(entity.id, entity)
			return entity
		}
	}
}

function makeEntity(id, mp, extra = {}) {
	return {
		id, name: `e${id}`, level: 10, life: 100, maxLife: 100, mp, tp: 10, cell: null, strength: 0, absoluteShield: 0, relativeShield: 0,
		weapon: null, weapons: [], chips: [], effects: [], launchedEffects: [], ...extra
	}
}

/** Début de mon tour : observation des ennemis, zones, carte de danger (alliés du jeu, moi compris) ; la carte. */
function myTurn(memory, me, allies, enemies) {
	globalThis.Fight = { turn: 1, me }
	for (const enemy of enemies) {
		memory.identify(enemy, 1)
		memory.update(enemy, me, 1, enemies.length)
	}
	memory.updateReachable(me, allies, enemies, 1)
	memory.updateThreatMap(me, enemies, 1, [], [me, ...allies])
	return memory.getThreatMap()
}

// Données du générateur : bottes en cuir +2 PM sur 2 tours, 3 PT, délai 5.
const boots = { id: 14, name: "leather_boots", cost: 3, cooldown: 5, minRange: 0, maxRange: 0, needsLos: false, launchType: 7, maxUses: -1,
	features: [{ type: 31, minValue: 2, maxValue: 2, turns: 2 }] }
// Puce au contact (portée 1), 100 dégâts, 5 PT.
const stalactite = { id: 30, name: "stalactite", cost: 5, cooldown: 0, minRange: 1, maxRange: 1, needsLos: false, launchType: 7, maxUses: 1,
	features: [{ type: 1, minValue: 100, maxValue: 100 }] }

test("enemy MP chip: boots ready, a stalactite out of reach at 4 MP, in reach at 6 MP: the boots and their TP are in the danger", () => {
	// Ennemi en (3,5), 4 PM : (7,5) au plus près, à 3 de ma case (10,5). Avec les bottes (6 PM), (9,5) est au contact.
	const world = makeWorld()
	const me = world.place(makeEntity(1, 0), 10, 5)
	const enemy = world.place(makeEntity(2, 4, { chips: [boots, stalactite] }), 3, 5)
	const map = myTurn(new EnemyMemory(), me, [], [enemy])
	assert.equal(map.dangerAt(me.cell), 100, "avant : 0, les puces de PM de l'ennemi étaient ignorées")
	const [part] = map.breakdownAt(me.cell)
	assert.equal(part.mpGain, 2)
	assert.equal(part.boostTp, 3, "les bottes sont payées en PT")
	assert.equal(part.shotCell.x, 9)

	// Coût payé : 7 PT ne suffisent pas pour les bottes (3) et la stalactite (5).
	const poor = makeWorld()
	const meToo = poor.place(makeEntity(1, 0), 10, 5)
	const short = poor.place(makeEntity(2, 4, { tp: 7, chips: [boots, stalactite] }), 3, 5)
	assert.equal(myTurn(new EnemyMemory(), meToo, [], [short]).dangerAt(meToo.cell), 0)
})

// Arme à ligne de vue, 10 par tir, 3 PT ; flamme (puce sans délai, 3 lancers, ligne de vue) : 30 par lancer, 4 PT.
const gun = { id: 40, name: "gun", cost: 3, minRange: 1, maxRange: 10, needsLos: true, launchType: 7, maxUses: -1,
	features: [{ type: 1, minValue: 5, maxValue: 15 }] }
const flame = { id: 31, name: "flame", cost: 4, cooldown: 0, minRange: 1, maxRange: 10, needsLos: true, launchType: 7, maxUses: 3,
	features: [{ type: 1, minValue: 30, maxValue: 30 }] }

/** Ennemi immobile en (2,5), moi en (10,5), mon bulbe sur la seule ligne de vue en (6,5) (combat 55109780 tour 3). */
function bulbOnTheLine(bulbLife, extra = {}) {
	const world = makeWorld()
	const me = world.place(makeEntity(1, 0), 10, 5)
	const enemy = world.place(makeEntity(2, 0, { weapon: gun, weapons: [gun], chips: [flame] }), 2, 5)
	const bulb = world.place(makeEntity(3, 0, { life: bulbLife, summoned: true, ...extra }), 6, 5)
	const map = myTurn(new EnemyMemory(), me, [bulb], [enemy])
	return map.dangerAt(me.cell) === null ? null : { danger: map.dangerAt(me.cell), parts: map.breakdownAt(me.cell) }
}

test("a body the enemy can kill no longer hides me: an ally bulb on the only line of sight, killed by one flame", () => {
	// La flamme tue le bulbe (30 >= 25 PV, 4 PT) ; reste 6 PT : une flamme (30, 2 lancers restants) ou deux tirs (20). L'arme le tue en
	// 3 tirs (9 PT) : il ne reste rien pour moi.
	const killed = bulbOnTheLine(25)
	assert.equal(killed.danger, 30, "avant : 0, le bulbe cachait ma case")
	assert.equal(killed.parts[0].killed, 3)
	assert.equal(killed.parts[0].killTp, 4)
	// Corps trop solide pour un seul item dans 10 PT (flamme : 2 lancers, 60 ; arme : 3 tirs, 30) : il cache toujours ma case.
	assert.equal(bulbOnTheLine(95).danger, 0)
	// Ses boucliers comptent, retirés de chaque coup : absolu 6, la flamme ne fait plus que 24 (< 25 PV) ; deux flammes (8 PT) le tuent,
	// il ne reste plus de quoi tirer sur moi.
	assert.equal(bulbOnTheLine(25, { absoluteShield: 6 }).danger, 0)
})

test("book: my shot that kills a body on the enemy's path frees it, the danger of my final cell is read without that body", () => {
	// Couloir (combat 55109806 tour 7) : moi en (2,0) sans PM ; A (10 PV, sans arme) en (5,0) bouche le chemin de B (5 PM, contact 100,
	// 5 PT) parti de (8,0). A vivant, B s'arrête en (6,0) : danger 0. A tué, B passe et vient au contact : deux coups, 200.
	resetBookCache()
	const world = makeWorld(21, 1)
	const myGun = { id: 50, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1,
		features: [{ type: 1, minValue: 20, maxValue: 20, turns: 0, targets: 31, modifiers: 0 }] }
	const melee = { id: 51, name: "sword", cost: 5, minRange: 1, maxRange: 1, needsLos: false, launchType: 7, maxUses: -1,
		features: [{ type: 1, minValue: 100, maxValue: 100 }] }
	const me = world.place(makeEntity(1, 0, { life: 300, maxLife: 300, weapon: myGun, weapons: [myGun], magic: 0, agility: 0, wisdom: 0,
		science: 0, resistance: 0, level: 25 }), 2, 0)
	const blocker = world.place(makeEntity(2, 0, { life: 10, maxLife: 100 }), 5, 0)
	const runner = world.place(makeEntity(3, 5, { life: 1000, maxLife: 1000, weapon: melee, weapons: [melee] }), 8, 0)
	const enemies = [blocker, runner]
	const memory = new EnemyMemory()
	const map = myTurn(memory, me, [], enemies)
	assert.equal(map.dangerAt(me.cell), 0)
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => enemies.filter((e) => e.life > 0), getNearestEnemy: () => blocker,
		getEnemies: () => enemies, getAllies: () => [me] }
	const run = planBeam(me, { reachable: memory.getReachable(me.id), threat: map }, new LeekProfile(), {})
	const kills = run.trace.candidates.filter((step) => step.target?.enemy.id === blocker.id && step.outcome.kills)
	assert.ok(kills.length > 0, "un tir qui tue A au tour joué")
	for (const step of kills) {
		assert.equal(step.danger, 200, "avant : 0, le corps de A bouchait encore le chemin de B")
		assert.equal(step.outcome.exposed, 200)
	}
	// Tir sur B, A vivant : le chemin reste bouché.
	const spared = run.trace.candidates.find((step) => step.target?.enemy.id === runner.id && step.follow === null)
	assert.equal(spared.danger, 0)
	// La carte elle-même : sans le corps de A, la part de B est relue (contact en (3,0), deux coups).
	const [freed] = map.withoutBodies(me.cell, [{ id: blocker.id, x: 5, y: 0 }])
	assert.deepEqual([freed.enemyId, freed.damage, freed.shotCell.x], [runner.id, 200, 3])
})

test("enemy MP chip, exact: the danger equals the best of the map without the chip and the map at MP + gain with its TP paid", () => {
	// Oracle sans option : deux cartes séparées, l'une sans les bottes (PM de base), l'autre à PM + 2 et 3 PT de moins. Murs et armes tirés
	// au hasard (graine fixe) ; une puce de force les accompagne (configuration couverte : l'option de PM ne lit que ses cases en plus).
	let seed = 7
	const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
	let raised = 0
	const protein = { id: 60, name: "protein", cost: 3, cooldown: 0, minRange: 0, maxRange: 0, needsLos: false, launchType: 7, maxUses: -1,
		features: [{ type: 6, minValue: 50, maxValue: 50, turns: 2 }] }
	for (let round = 0; round < 6; round++) {
		const cells = new Map()
		for (let x = 0; x < 17; x++) for (let y = 0; y < 17; y++) {
			const obstacle = random() < 0.15 && !(x === 3 && y === 8) && !(x === 13 && y === 8)
			cells.set(`${x},${y}`, { id: y * 17 + x, x, y, obstacle, entity: null })
		}
		const cellAt = (x, y) => cells.get(`${x},${y}`) ?? null
		const sight = (from, to) => {
			const steps = 2 * Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))
			for (let i = 1; i < steps; i++) {
				if (cellAt(Math.round(from.x + (to.x - from.x) * i / steps), Math.round(from.y + (to.y - from.y) * i / steps))?.obstacle) return false
			}
			return true
		}
		globalThis.Field = { cellFromXY: cellAt, lineOfSight: sight }
		const me = { id: 1, cell: cellAt(13, 8), summoned: false }
		const foe = { id: 2, cell: cellAt(3, 8) }
		me.cell.entity = me
		foe.cell.entity = foe
		const minRange = 1 + Math.floor(random() * 3)
		const weapon = { id: 70 + round, name: "w", cost: 2 + Math.floor(random() * 4), minRange, maxRange: minRange + Math.floor(random() * 6),
			needsLos: random() < 0.6, launchType: 7, maxUses: -1, features: [{ type: 1, minValue: 10, maxValue: 30 }] }
		const mp = 2 + Math.floor(random() * 3)
		const enemy = (tp, moves, boosts) => ({ id: 2, name: "e", strength: 0, tp, weapon, chips: [], boosts,
			reachable: computeReachableCells(foe, moves, 1, { ignoreEntityId: me.id }) })
		const mine = computeReachableCells(me, 3, 1)
		const withChip = buildThreatMap(me, mine, [enemy(10, mp, [boots, protein])], 1)
		const without = buildThreatMap(me, mine, [enemy(10, mp, [protein])], 1)
		const paid = buildThreatMap(me, mine, [enemy(7, mp + 2, [protein])], 1)
		for (const { cell } of mine.entries()) {
			const expected = Math.max(without.dangerAt(cell), paid.dangerAt(cell))
			assert.equal(withChip.dangerAt(cell), expected, `tirage ${round}, case (${cell.x},${cell.y})`)
			if (expected > without.dangerAt(cell)) raised++
		}
	}
	assert.ok(raised > 0, "des cases où les bottes comptent")
})
