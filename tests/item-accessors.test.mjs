import assert from "node:assert/strict"
import test from "node:test"

// Fiche 202 : en combat, chaque caractéristique d'une arme ou d'une puce est un accesseur natif facturé à chaque accès (`features` 125
// opérations ; coût, portées, type de lancer, zone, utilisations, recharge de base 15 ; `needsLos` 10). Elles sont fixes sur un combat :
// l'observation les lit une fois par item (`featuresOf`, `infoOf` de `ShotPlan.ts`). Ici, des items factices comptent leurs lectures.
// Fiche 207 : de même pour les coordonnées des cases (`cell.x`, `cell.y`, 5 opérations chacune).
globalThis.Color = { rgb: () => 0 }
globalThis.Debug = { log() {}, pause() {} }
globalThis.Effect = { DAMAGE: 1, HEAL: 2, ABSOLUTE_SHIELD: 3, RELATIVE_SHIELD: 4, POISON: 5, BUFF_STRENGTH: 6 }
globalThis.Fight = { turn: 1 }

const { EnemyMemory } = await import("../dist/Classes/Context/EnemyMemory.js")

const FIELDS = ["features", "cost", "minRange", "maxRange", "launchType", "area", "needsLos", "maxUses", "cooldown"]
const reads = new Map()

/** Item dont chaque caractéristique fixe est un accesseur compté ; `currentCooldown` (non fixe) reste un champ. */
function counted({ id, name, ...fields }) {
	const item = { id, name, currentCooldown: 0 }
	for (const [field, value] of Object.entries(fields)) {
		Object.defineProperty(item, field, {
			enumerable: true,
			get() {
				const key = `${name}.${field}`
				reads.set(key, (reads.get(key) ?? 0) + 1)
				return value
			}
		})
	}
	return item
}

const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const weaponOf = (id, name, extra) => counted({ id, name, cost: 4, minRange: 1, maxRange: 7, launchType: 7, area: 1, needsLos: true, maxUses: 2,
	features: [feature(1, 20, 30)], ...extra })
const chipOf = (id, name, extra) => counted({ id, name, cost: 3, minRange: 0, maxRange: 6, launchType: 7, area: 1, needsLos: true, maxUses: -1,
	cooldown: 0, ...extra })

/**
 * Case de la grille ; `read` donné : `x` et `y` sont des accesseurs qui l'appellent (fiche 207 : `cell.x` coûte 5 opérations en combat).
 * `NATIVE` : coordonnées que lisent les fonctions du jeu simulées (`Field.lineOfSight`), sans compte (natives, non facturées en combat).
 */
const NATIVE = new WeakMap()
function cellOf(x, y, read) {
	const cell = { id: y * 21 + x, empty: true, obstacle: false, entity: null }
	NATIVE.set(cell, { x, y })
	if (read === undefined) return Object.assign(cell, { x, y })
	Object.defineProperty(cell, "x", { enumerable: true, get() { read(cell); return x } })
	Object.defineProperty(cell, "y", { enumerable: true, get() { read(cell); return y } })
	return cell
}

function world(read) {
	const cells = new Map()
	for (let x = 0; x < 21; x++) for (let y = 0; y < 21; y++) cells.set(`${x},${y}`, cellOf(x, y, read))
	for (const [x, y] of [[8, 9], [8, 10], [8, 11]]) Object.assign(cells.get(`${x},${y}`), { obstacle: true, empty: false })
	globalThis.Field = {
		cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null,
		lineOfSight: (start, end) => {
			const from = NATIVE.get(start), to = NATIVE.get(end)
			return !(from.y === to.y && Math.min(from.x, to.x) < 8 && Math.max(from.x, to.x) > 8 && Math.abs(from.y - 10) <= 1)
		}
	}
	const place = (entity, x, y) => {
		if (entity.cell) { entity.cell.entity = null; entity.cell.empty = true }
		const cell = cells.get(`${x},${y}`)
		cell.entity = entity
		cell.empty = false
		entity.cell = cell
		return entity
	}
	const pistol = weaponOf(37, "pistol", {})
	const laser = weaponOf(40, "laser", { cost: 5, minRange: 2, maxRange: 9, launchType: 1, maxUses: 1, features: [feature(1, 40, 50)] })
	const flash = chipOf(22, "flash", { cost: 3, maxRange: 7, area: 3, cooldown: 1, features: [feature(1, 30, 35)] })
	const spark = chipOf(23, "spark", { cost: 2, maxRange: 10, needsLos: false, features: [feature(1, 10, 15)] })
	const venom = chipOf(24, "venom", { cost: 4, cooldown: 2, launchType: 3, features: [feature(5, 15, 20, 3)] })
	const cure = chipOf(25, "cure", { cost: 4, cooldown: 2, maxRange: 5, features: [feature(2, 30, 50)] })
	const protein = chipOf(26, "protein", { cost: 3, cooldown: 4, features: [feature(6, 60, 80, 2)] })
	const me = place({ id: 1, name: "me", level: 50, life: 400, maxLife: 400, mp: 3, tp: 10, strength: 0, wisdom: 0, science: 0,
		weapon: null, weapons: [], chips: [], effects: [], launchedEffects: [] }, 11, 10)
	const enemy = place({ id: 2, name: "enemy", level: 50, life: 300, maxLife: 300, mp: 3, tp: 12, strength: 40, agility: 0, wisdom: 30,
		resistance: 0, science: 20, magic: 10, weapon: pistol, weapons: [pistol, laser], chips: [flash, spark, venom, cure, protein],
		effects: [], launchedEffects: [] }, 5, 10)
	return { me, enemy, place, items: [pistol, laser, flash, spark, venom, cure, protein] }
}

/** Début de mon tour, comme `TurnObservation` : identification, mise à jour, zones atteignables, carte de danger, zone visée. */
function observe(memory, { me, enemy }, turn, aliveEnemies = 1) {
	memory.identify(enemy, turn)
	memory.update(enemy, me, turn, aliveEnemies)
	memory.updateReachable(me, [], [enemy], turn)
	const update = memory.updateThreatMap(me, [enemy], turn, [], [me])
	memory.computeTargetZone(me)
	for (let i = 0; i < 20; i++) memory.healOf(enemy)
	memory.endMyTurn(me, turn, [enemy])
	return update
}

test("an observation turn reads each fixed item characteristic at most once per item, whatever the number of turns", () => {
	reads.clear()
	const w = world()
	const memory = new EnemyMemory()
	const first = observe(memory, w, 1)
	assert.ok(first !== null && first.maxDanger > 0, "carte de danger calculée, ennemi armé")
	// Tour 2 : il s'est soigné (cure), il a avancé, je perds des PV (attribution : arme seule compatible ou non).
	w.enemy.launchedEffects = [{ type: 2, value: 40, caster: w.enemy, turns: 0, critical: false, item: w.items[5], target: w.enemy, modifiers: 0 }]
	w.place(w.enemy, 6, 12)
	w.me.life = 360
	observe(memory, w, 2)
	// Tour 3 : plusieurs ennemis vivants (perte non attribuée : suspicion).
	w.enemy.launchedEffects = []
	w.me.life = 320
	observe(memory, w, 3, 2)
	assert.ok(memory.healOf(w.enemy).chips[0].heal > 0)
	const over = [...reads].filter(([, count]) => count > 1).map(([key, count]) => `${key} x${count}`)
	assert.deepEqual(over, [], "une lecture au plus par caractéristique et par item")
	for (const item of w.items) assert.equal(reads.get(`${item.name}.features`), 1, `${item.name}.features lu`)
})

test("the danger map reads cell coordinates per distinct cell, not per pair", () => {
	// Tour d'observation (zones atteignables, carte de danger) sur des cases dont `x` et `y` sont comptés. La carte examine des centaines
	// de paires (case de tir, case de la zone) : avant la fiche 207, `bestThreat` relisait 4 coordonnées par paire et par case de tir.
	let count = 0
	const distinct = new Set()
	const w = world((cell) => { count++; distinct.add(cell) })
	const memory = new EnemyMemory()
	memory.identify(w.enemy, 1)
	memory.update(w.enemy, w.me, 1, 1)
	count = 0
	distinct.clear()
	memory.updateReachable(w.me, [], [w.enemy], 1)
	const update = memory.updateThreatMap(w.me, [w.enemy], 1, [], [w.me])
	assert.ok(update !== null && update.maxDanger > 0 && update.pairsEvaluated > 200, `carte calculée, ${update?.pairsEvaluated} paires`)
	assert.ok(count <= 4 * distinct.size, `${count} lectures pour ${distinct.size} cases distinctes et ${update.pairsEvaluated} paires`)
	// Avant la fiche 207 : 5 414 lectures (51 cases distinctes) pour 298 paires ; 290 depuis l'arrêt au plus grand plan de l'option (`bestThreat`).
	assert.deepEqual({ count, distinct: distinct.size, pairs: update.pairsEvaluated }, { count: 56, distinct: 25, pairs: 290 })
})
