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
