import assert from "node:assert/strict"
import test from "node:test"
import { engineLineOfSight } from "./helpers/engine-sight.mjs"

globalThis.Color = { rgb: () => 0 }
globalThis.Debug = { log() {}, pause() {} }
globalThis.Effect = { DAMAGE: 1, HEAL: 2, ABSOLUTE_SHIELD: 3, RELATIVE_SHIELD: 4, POISON: 5, BUFF_STRENGTH: 6 }
globalThis.Fight = { turn: 1 }

const { EnemyMemory } = await import("../dist/Classes/Context/EnemyMemory.js")

/**
 * Grille sans obstacle (21 × 21 par défaut) ; `Field.lineOfSight` = algorithme du moteur (`helpers/engine-sight.mjs`) : une entité
 * vivante bloque, sauf aux cases de départ et d'arrivée et à celle de l'appelant (`Fight.me`) ou de l'entité ignorée.
 */
function makeWorld(width = 21, height = 21) {
	const cells = new Map()
	const entities = new Map()
	for (let x = 0; x < width; x++) {
		for (let y = 0; y < height; y++) cells.set(`${x},${y}`, { id: y * width + x, x, y, empty: true, obstacle: false, entity: null })
	}
	const cellAt = (x, y) => cells.get(`${x},${y}`) ?? null
	const sight = engineLineOfSight(cellAt, () => globalThis.Fight.me?.cell ?? null, (id) => entities.get(id)?.cell ?? null)
	globalThis.Field = { cellFromXY: cellAt, lineOfSight: sight }
	return {
		cell: cellAt,
		place(entity, x, y) {
			if (entity.cell) entity.cell.entity = null
			const cell = cellAt(x, y)
			cell.entity = entity
			entity.cell = cell
			entities.set(entity.id, entity)
			return entity
		}
	}
}

const gun = { id: 40, name: "gun", cost: 3, minRange: 1, maxRange: 10, needsLos: true, features: [{ type: 1, minValue: 10, maxValue: 20 }] }

function makeEntity(id, mp, extra = {}) {
	return {
		id, name: `e${id}`, level: 10, life: 100, maxLife: 100, mp, tp: 10, cell: null, strength: 0,
		weapon: null, weapons: [], chips: [], effects: [], launchedEffects: [], ...extra
	}
}

/** Début du tour de `me` (appelant `Fight.me`) : observation de l'ennemi, cases atteignables, carte de danger (alliés du jeu, moi compris). */
function myTurn(memory, turn, me, allies, enemy) {
	const enemies = Array.isArray(enemy) ? enemy : [enemy]
	globalThis.Fight = { turn, me }
	for (const each of enemies) {
		memory.identify(each, turn)
		memory.update(each, me, turn, 1)
	}
	memory.updateReachable(me, allies, enemies, turn)
	return memory.updateThreatMap(me, enemies, turn, [], [me, ...allies])
}

// Tir de l'ennemi : 3 tirs de 15 (10 PT, coût 3).
const SHOTS = 45

test("sight cache: a pair blocked by an entity that has since moved or died is asked again", () => {
	const world = makeWorld()
	const memory = new EnemyMemory()
	const me = world.place(makeEntity(1, 0), 10, 5)
	const enemy = world.place(makeEntity(2, 0, { weapon: gun, weapons: [gun] }), 2, 5)
	const bulb = world.place(makeEntity(3, 0), 6, 5) // sur le segment (2,5) → (10,5)

	myTurn(memory, 1, me, [bulb], enemy)
	assert.equal(memory.getThreatMap().dangerAt(me.cell), 0, "le bulbe cache ma case")

	world.place(bulb, 6, 6)
	const moved = myTurn(memory, 2, me, [bulb], enemy)
	assert.equal(memory.getThreatMap().dangerAt(me.cell), SHOTS, "avant : réponse du tour 1 gardée en cache, danger 0")
	assert.equal(moved.lineOfSightCalls, 1)

	world.place(bulb, 6, 5)
	myTurn(memory, 3, me, [bulb], enemy)
	assert.equal(memory.getThreatMap().dangerAt(me.cell), 0)
	bulb.life = 0
	myTurn(memory, 4, me, [bulb], enemy)
	assert.equal(memory.getThreatMap().dangerAt(me.cell), SHOTS, "un bulbe mort ne cache plus ma case")
})

test("sight cache: an answer seen during a bulb's turn (my body on the segment) is not reused at my turn", () => {
	// Combat 55084891 tour 16 : paire 338 → 212 bloquée par Kassbi au tour d'un bulbe, visible au tour de Kassbi.
	const world = makeWorld()
	const memory = new EnemyMemory()
	const me = world.place(makeEntity(1, 2), 6, 5)
	const enemy = world.place(makeEntity(2, 0, { weapon: gun, weapons: [gun] }), 2, 5)
	const bulb = world.place(makeEntity(3, 1), 9, 5)
	const behindMe = world.cell(8, 5)

	globalThis.Fight = { turn: 1, me: bulb }
	const bulbView = memory.updateAllyContext(bulb, 1, [enemy], [], {}, [me, bulb])
	assert.equal(bulbView.threat.dangerAt(behindMe), 0, "au tour du bulbe, mon corps bloque la vue")

	myTurn(memory, 2, me, [bulb], enemy)
	const mine = memory.getThreatMap()
	assert.equal(mine.dangerAt(behindMe), SHOTS, "avant : réponse du tour du bulbe gardée, danger 0")

	// Même tour, même appelant, mêmes positions : la carte à PM + gain réutilise toutes les lignes de vue de la carte du tour.
	const again = memory.threatMapFor(me, memory.getReachable(me.id), 2)
	assert.equal(again.dangerAt(behindMe), SHOTS)
	assert.equal(again.lineOfSightCalls, 0)
})

test("enemy count of a bulb's map: the living enemies, armed or not, the dead and duplicates left out", () => {
	const world = makeWorld()
	const memory = new EnemyMemory()
	const bulb = world.place(makeEntity(3, 1), 9, 5)
	const armed = world.place(makeEntity(2, 0, { weapon: gun, weapons: [gun] }), 2, 5)
	const unarmed = world.place(makeEntity(4, 0), 2, 7)
	const dead = world.place(makeEntity(5, 0, { weapon: gun, weapons: [gun], life: 0 }), 2, 9)
	globalThis.Fight = { turn: 1, me: bulb }
	const view = memory.updateAllyContext(bulb, 1, [armed, unarmed, dead, armed], [], {}, [bulb])
	assert.equal(view.threat.enemyCount, 2)
})

/**
 * Chef en fin de tour : sa carte du tour (début de tour), puis la carte qu'il calcule pour l'allié (`updateAllyContext` sans ennemis,
 * comme `contextForAlly` : alliés et ennemis du jeu). Puis l'allié à son tour, avec sa propre mémoire (poireau allié) : même danger.
 */
function chiefAndAllyViews(world, leader, ally, enemy, cells) {
	const memory = new EnemyMemory()
	myTurn(memory, 1, leader, [ally], enemy)
	const planned = memory.updateAllyContext(ally, 1, null, [], {}, [leader, ally, enemy]).threat
	const own = new EnemyMemory()
	myTurn(own, 1, ally, [leader], enemy)
	return cells.map((cell) => [planned.dangerAt(cell), own.getThreatMap().dangerAt(cell)])
}

test("ally map planned by the chief: the ally's own body neither hides a cell behind it nor walls the enemy; the chief's still does", () => {
	// Ligne de vue : X = (8,5) derrière l'allié vu de l'ennemi ; Y = (6,7) derrière le chef, qui reste sur sa case.
	const world = makeWorld()
	const enemy = world.place(makeEntity(2, 0, { weapon: gun, weapons: [gun] }), 2, 5)
	const ally = world.place(makeEntity(3, 2), 6, 5)
	const leader = world.place(makeEntity(1, 0), 4, 6) // sur le segment (2,5) → (6,7)
	const [behindAlly, behindLeader] = chiefAndAllyViews(world, leader, ally, enemy, [world.cell(8, 5), world.cell(6, 7)])
	assert.deepEqual(behindAlly, [SHOTS, SHOTS], "avant : 0 dans la carte du chef, l'allié cachait sa case d'arrivée")
	assert.deepEqual(behindLeader, [0, 0], "avant : 45 dans la carte du chef, dont la case était ignorée")

	// Déplacement (couloir) : l'ennemi au contact passe par la case que l'allié quitte pour frapper X = (7,0).
	const corridor = makeWorld(21, 1)
	const melee = { ...gun, id: 41, minRange: 1, maxRange: 1, needsLos: false }
	const runner = corridor.place(makeEntity(2, 6, { weapon: melee, weapons: [melee] }), 2, 0)
	const blocker = corridor.place(makeEntity(3, 1), 6, 0)
	const chief = corridor.place(makeEntity(1, 0), 12, 0)
	const [step] = chiefAndAllyViews(corridor, chief, blocker, runner, [corridor.cell(7, 0)])
	assert.deepEqual(step, [SHOTS, SHOTS], "avant : 0 dans la carte du chef, l'allié bouchait le couloir")
})

test("ally map planned by the chief: an enemy killed during the chief's turn leaves the map, the survivor stays", () => {
	const world = makeWorld()
	const ally = world.place(makeEntity(3, 0), 10, 10)
	const leader = world.place(makeEntity(1, 0), 10, 5)
	const killed = world.place(makeEntity(2, 0, { weapon: gun, weapons: [gun] }), 7, 10)
	const survivor = world.place(makeEntity(4, 0, { weapon: gun, weapons: [gun] }), 13, 10)
	const memory = new EnemyMemory()
	myTurn(memory, 1, leader, [ally], [killed, survivor])

	const before = memory.updateAllyContext(ally, 1, null, [], {}, [leader, ally, killed, survivor]).threat
	assert.deepEqual(before.breakdownAt(ally.cell).map((part) => part.enemyId).sort(), [2, 4])

	// Le chef tue l'ennemi 2 : il n'est plus dans les entités vivantes du jeu.
	killed.life = 0
	const after = memory.updateAllyContext(ally, 1, null, [], {}, [leader, ally, survivor]).threat
	assert.deepEqual(after.breakdownAt(ally.cell).map((part) => part.enemyId), [4], "avant : la part de l'ennemi tué restait")
	assert.equal(after.dangerAt(ally.cell), SHOTS)

	// Sans liste d'entités (paramètre par défaut), la carte garde tous les ennemis de ma carte : jamais de danger 0 par défaut.
	const blind = memory.updateAllyContext(ally, 1, null).threat
	assert.deepEqual(blind.breakdownAt(ally.cell).map((part) => part.enemyId).sort(), [2, 4])
})

// Laser du jeu (moteur `AreaLaserLine.getArea`) : la ligne touche toutes ses cases de la portée min à la portée max, seul un obstacle
// l'arrête ; le tireur vise le premier corps de la ligne ou une case vide avant lui. 2 tirs de 51 (12 PT, coût 6, 2 usages).
const laser = {
	id: 42, name: "laser", cost: 6, minRange: 2, maxRange: 9, launchType: 1, area: 2, needsLos: true, maxUses: 2,
	features: [{ type: 1, minValue: 43, maxValue: 59 }]
}

/** Ennemi au laser en (3,5) sans PM, mon bulbe en (7,5), moi en (10,5) ; `obstacles` : cases rendues non praticables. */
function laserScene(obstacles = []) {
	const world = makeWorld()
	for (const [x, y] of obstacles) world.cell(x, y).obstacle = true
	const memory = new EnemyMemory()
	const me = world.place(makeEntity(1, 0), 10, 5)
	const enemy = world.place(makeEntity(2, 0, { weapon: laser, weapons: [laser], tp: 12 }), 3, 5)
	const bulb = world.place(makeEntity(3, 0), 7, 5)
	myTurn(memory, 1, me, [bulb], enemy)
	return memory.getThreatMap().dangerAt(me.cell)
}

test("enemy laser: a cell behind a body on the line is hit (the line goes through entities)", () => {
	assert.equal(laserScene(), 102, "avant : 0, la ligne de vue ordinaire s'arrêtait au bulbe")
})

test("enemy laser: an obstacle on the line stops it", () => {
	assert.equal(laserScene([[8, 5]]), 0)
	// Obstacle sous la portée minimale (4,5) : la case visée n'est plus en vue, aucun tir (moteur `Map.canUseAttack`).
	assert.equal(laserScene([[4, 5]]), 0)
})

// Fiche 205, constat 2 : la case E0 que l'ennemi quitte pour tirer ne bloque pas son tir (moteur : il n'y est plus). Arme à ligne de
// vue, portée 3 à 8, 2 tirs de 15 (10 PT, coût 5).
const rifle = { id: 43, name: "rifle", cost: 5, minRange: 3, maxRange: 8, needsLos: true, launchType: 1, features: [{ type: 1, minValue: 10, maxValue: 20 }] }

/** Début de mon tour contre plusieurs ennemis (dans cet ordre) : danger de ma case, total et par ennemi. */
function myTurnAgainst(memory, me, enemies) {
	globalThis.Fight = { turn: 1, me }
	for (const enemy of enemies) {
		memory.identify(enemy, 1)
		memory.update(enemy, me, 1, enemies.length)
	}
	memory.updateReachable(me, [], enemies, 1)
	memory.updateThreatMap(me, enemies, 1, [], [me])
	const map = memory.getThreatMap()
	return { danger: map.dangerAt(me.cell), byEnemy: map.breakdownAt(me.cell).map((threat) => [threat.enemyId, threat.damage]) }
}

test("shooter's own cell: in a corridor, the cell the enemy leaves to step back no longer blocks its shot", () => {
	// Ennemi en (5,0), 2 PM, moi en (7,0) : seules (4,0) et (3,0) sont à portée, leur segment passe par (5,0).
	const world = makeWorld(21, 1)
	const memory = new EnemyMemory()
	const me = world.place(makeEntity(1, 0), 7, 0)
	const enemy = world.place(makeEntity(2, 2, { weapon: rifle, weapons: [rifle] }), 5, 0)
	assert.equal(myTurnAgainst(memory, me, [enemy]).danger, 30, "avant : 0, la case quittée bloquait la vue")
})

test("shooter's own cell: the answer without A's body stays A's, B is still blocked by A from the same shot cell", () => {
	// Couloir : B (2,0), A (6,0), moi (10,0), 2 PM chacun, portée 6 à 8. (4,0) est la seule case de tir à portée de A, et une case
	// de tir de B ; le corps de A est sur le segment (4,0) → (10,0).
	const world = makeWorld(21, 1)
	const memory = new EnemyMemory()
	const me = world.place(makeEntity(1, 0), 10, 0)
	const long = { ...rifle, id: 44, minRange: 6 }
	const a = world.place(makeEntity(2, 2, { weapon: long, weapons: [long] }), 6, 0)
	const b = world.place(makeEntity(3, 2, { weapon: long, weapons: [long] }), 2, 0)
	const { danger, byEnemy } = myTurnAgainst(memory, me, [a, b])
	assert.deepEqual(byEnemy, [[2, 30]], "A tire en reculant ; B reste caché par A, même après la réponse « sans A » de la paire (4,0)")
	assert.equal(danger, 30)
})
