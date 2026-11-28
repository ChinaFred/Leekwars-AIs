import assert from "node:assert/strict"
import test from "node:test"

globalThis.Color = { rgb: () => 0 }
globalThis.Debug = { log() {}, pause() {} }
globalThis.Effect = { DAMAGE: 1, HEAL: 2, ABSOLUTE_SHIELD: 3, RELATIVE_SHIELD: 4, POISON: 5, BUFF_STRENGTH: 6 }
globalThis.Fight = { turn: 1 }

const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
const { buildThreatMap, GeometricShotCells } = await import("../dist/Classes/Context/ThreatMap.js")
const { isCellInLaunchPattern } = await import("../dist/Classes/Context/LaunchPattern.js")

// Table par distance et arrêt par majorant de `bestThreat` : mêmes résultats que l'ancien parcours exhaustif, moins de paires
// et moins d'appels de ligne de vue. Référence : pour chaque case de tir S, la carte d'un ennemi réduit à cette seule case,
// évaluée par le fournisseur générique (`canHit` item par item, ni table ni arrêt anticipé possible) ; le gagnant est le
// premier maximum dans l'ordre de `reachable.entries()`, comme l'ancien `bestThreat`.

function seeded(seed) {
	let state = seed >>> 0
	return () => {
		state = (state + 0x6d2b79f5) >>> 0
		let t = state
		t = Math.imul(t ^ (t >>> 15), t | 1)
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

function makeGrid(width, height, isObstacle) {
	const cells = new Map()
	for (let x = 0; x < width; x++) {
		for (let y = 0; y < height; y++) {
			const obstacle = isObstacle(x, y)
			cells.set(`${x},${y}`, { id: y * width + x, x, y, empty: !obstacle, obstacle, entity: null })
		}
	}
	const stats = { lineOfSight: 0 }
	globalThis.Field = {
		cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null,
		lineOfSight(from, to) {
			stats.lineOfSight++
			const steps = Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y))
			for (let i = 1; i < steps; i++) {
				const x = Math.round(from.x + ((to.x - from.x) * i) / steps)
				const y = Math.round(from.y + ((to.y - from.y) * i) / steps)
				if (cells.get(`${x},${y}`)?.obstacle) return false
			}
			return true
		}
	}
	return {
		stats,
		free: () => [...cells.values()].filter((cell) => !cell.obstacle),
		place(entity, cell) { cell.entity = entity; cell.empty = false; entity.cell = cell; return entity }
	}
}

let nextId = 1
const entity = (id, mp) => ({ id, name: `e${id}`, level: 10, life: 100, maxLife: 100, mp, tp: 10, strength: 0, weapons: [], chips: [], effects: [], launchedEffects: [] })

function scenario(seed) {
	const r = seeded(seed)
	const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1))
	const grid = makeGrid(int(12, 20), int(12, 20), () => r() < r() * 0.25)
	const free = grid.free()
	const pick = () => free.splice(int(0, free.length - 1), 1)[0]
	const me = grid.place(entity(1, 0), pick())
	const gun = () => {
		const minRange = int(1, 4)
		return {
			id: nextId++, name: "w", cost: int(1, 6), minRange, maxRange: minRange + int(0, 8), needsLos: r() < 0.5,
			launchType: r() < 0.5 ? 7 : int(1, 7), maxUses: r() < 0.3 ? int(1, 3) : -1,
			features: [{ type: 1, minValue: int(1, 40), maxValue: int(40, 80) }]
		}
	}
	const attack = () => {
		const minRange = int(0, 3)
		return {
			id: nextId++, name: "c", cost: int(1, 7), minRange, maxRange: minRange + int(0, 9), needsLos: r() < 0.5,
			launchType: r() < 0.5 ? 7 : int(1, 7), cooldown: r() < 0.5 ? 0 : 1,
			features: [{ type: 1, minValue: int(5, 40), maxValue: int(40, 90) }]
		}
	}
	const enemies = []
	for (let i = 0, n = int(1, 3); i < n; i++) {
		const ent = grid.place(entity(2 + i, 0), pick())
		const weapons = Array.from({ length: int(0, 4) }, gun)
		const weapon = weapons.length > 0 && r() < 0.8 ? weapons[0] : null
		enemies.push({
			ent, mp: int(0, 6), weapon, weapons,
			input: {
				id: ent.id, name: ent.name, strength: int(0, 300), tp: int(2, 14), weapon,
				otherWeapons: weapons.slice(weapon ? 1 : 0), chips: Array.from({ length: int(0, 8) }, attack),
				boosts: r() < 0.5 ? [{
					id: nextId++, name: "b", cost: int(1, 5), minRange: 0, maxRange: 0, needsLos: false, cooldown: 0, launchType: 7,
					features: [{ type: 6, minValue: int(20, 100), maxValue: int(20, 100) }]
				}] : [], science: 0
			}
		})
	}
	return { grid, me, myMp: int(0, 4), enemies }
}

const reach = (ent, mp, ignore) => computeReachableCells(ent, mp, 1, { ignoreEntityId: ignore })

/** Ancien résultat : un parcours exhaustif des cases de tir, premier maximum strict dans l'ordre de `entries()`. */
function reference(input, target, generic) {
	let best = null
	for (const entry of input.reachable.entries()) {
		const single = {
			...input,
			reachable: { startCell: input.reachable.startCell, mp: input.reachable.mp, truncated: false, size: 1, entries: () => [entry].values() }
		}
		const one = buildThreatMap({ id: 1 }, { truncated: false, size: 1, entries: () => [{ cell: target, cost: 0 }].values() },
			[single], 1, { provider: generic })
		const threat = one.breakdownAt(target)[0]
		if (threat !== undefined && (best === null || threat.damage > best.damage)) best = threat
	}
	return best
}

const same = (a, b, where) => {
	assert.equal(a === undefined, b === null, where)
	if (a === undefined) return
	assert.equal(a.damage, b.damage, where)
	assert.equal(a.shotCell, b.shotCell, `${where}: shotCell`)
	assert.equal(a.weapon, b.weapon, where)
	assert.equal(a.weaponShots, b.weaponShots, where)
	assert.deepEqual(a.chips.map((c) => c.id), b.chips.map((c) => c.id), where)
	assert.deepEqual([a.swapTp, a.boostTp, a.strengthGain, a.tpGain], [b.swapTp, b.boostTp, b.strengthGain, b.tpGain], where)
}

test("table par distance et arrêt par majorant : mêmes dangers, mêmes cases de tir, armes et puces que le parcours exhaustif", () => {
	let compared = 0
	let positive = 0
	let shaped = 0
	let sighted = 0
	for (let seed = 1; seed <= 160; seed++) {
		const sc = scenario(seed)
		const inputs = sc.enemies.map((e) => ({ ...e.input, reachable: reach(e.ent, e.mp, sc.me.id) }))
		for (const input of inputs) {
			for (const item of [input.weapon, ...input.otherWeapons, ...input.chips]) {
				if (item?.launchType !== 7 && item) shaped++
				if (item?.needsLos) sighted++
			}
		}
		const myReach = reach(sc.me, sc.myMp)
		const map = buildThreatMap(sc.me, myReach, inputs, 1)
		assert.equal(map.truncated, false, `seed ${seed}`)
		const base = new GeometricShotCells()
		const generic = { canHit: (a, b, c) => base.canHit(a, b, c) }
		for (const mine of myReach.entries()) {
			for (const input of inputs) {
				const where = `seed ${seed} X ${mine.cell.x},${mine.cell.y} enemy ${input.id}`
				const expected = reference(input, mine.cell, generic)
				same(map.breakdownAt(mine.cell).find((t) => t.enemyId === input.id), expected, where)
				compared++
				if (expected !== null) positive++
			}
		}
	}
	assert.ok(compared > 1500 && positive > 500, `compared ${compared}, positive ${positive}`)
	assert.ok(shaped > 100 && sighted > 100, `shaped ${shaped}, sighted ${sighted}`)
})

test("à dégâts égaux, la case de tir retenue est celle d'indice le plus petit même si son majorant est plus faible", () => {
	// Arme CIRCLE 1..2 (majorant fort à courte portée) + puce LINE 3..4 : depuis les cases alignées à distance 3 ou 4, la puce seule
	// fait autant que l'arme seule à distance 1. Les cases de distance 1 ont le plus grand majorant ; une case alignée à
	// distance 4, d'indice plus petit, doit l'emporter si elle égale le meilleur plan trouvé.
	const grid = makeGrid(30, 30, () => false)
	const me = grid.place(entity(1, 0), grid.free().find((c) => c.x === 10 && c.y === 10))
	const foe = grid.place(entity(2, 0), grid.free().find((c) => c.x === 10 && c.y === 14))
	const input = {
		id: 2, name: "e2", strength: 0, tp: 3, weapon: { id: 901, name: "w", cost: 3, minRange: 1, maxRange: 2, needsLos: false, launchType: 7, features: [{ type: 1, minValue: 20, maxValue: 20 }] },
		otherWeapons: [], chips: [{ id: 902, name: "c", cost: 3, minRange: 3, maxRange: 4, needsLos: false, launchType: 1, cooldown: 1, features: [{ type: 1, minValue: 20, maxValue: 20 }] }],
		reachable: reach(foe, 4, me.id)
	}
	const base = new GeometricShotCells()
	const generic = { canHit: (a, b, c) => base.canHit(a, b, c) }
	const target = me.cell
	const expected = reference(input, target, generic)
	const map = buildThreatMap(me, computeReachableCells(me, 0, 1), [input], 1)
	same(map.breakdownAt(target)[0], expected, "égalité")
	assert.equal(expected.damage, 20)
	assert.ok(isCellInLaunchPattern(1, 0, 4))
})

test("moins de paires et moins d'appels de ligne de vue qu'un parcours exhaustif, mêmes dangers", () => {
	let pairs = 0
	let exhaustivePairs = 0
	let calls = 0
	let exhaustiveCalls = 0
	for (let seed = 300; seed < 360; seed++) {
		const sc = scenario(seed)
		const inputs = sc.enemies.map((e) => ({ ...e.input, reachable: reach(e.ent, e.mp, sc.me.id) }))
		const myReach = reach(sc.me, sc.myMp)
		const provider = new GeometricShotCells()
		const map = buildThreatMap(sc.me, myReach, inputs, 1, { provider })
		pairs += map.pairsEvaluated
		calls += provider.lineOfSightCalls
		// Ancien parcours : toutes les cases de tir de chaque ennemi contre chaque case X non écartée d'avance, une ligne de vue
		// par paire (S, X) distincte dont un item `needsLos` touche géométriquement.
		const seen = new Set()
		for (const mine of myReach.entries()) {
			for (const input of inputs) {
				const origin = input.reachable.startCell
				const items = [input.weapon, ...input.otherWeapons, ...input.chips].filter(Boolean)
				const maxRange = Math.max(...items.map((item) => item.maxRange))
				if (Math.abs(origin.x - mine.cell.x) + Math.abs(origin.y - mine.cell.y) - input.reachable.mp > maxRange) continue
				for (const entry of input.reachable.entries()) {
					exhaustivePairs++
					const dx = mine.cell.x - entry.cell.x
					const dy = mine.cell.y - entry.cell.y
					const distance = Math.abs(dx) + Math.abs(dy)
					if (distance > 0 && items.some((item) => item.needsLos && distance >= item.minRange && distance <= item.maxRange &&
						isCellInLaunchPattern(item.launchType, dx, dy))) {
						seen.add(`${entry.cell.id}>${mine.cell.id}`)
					}
				}
			}
		}
		exhaustiveCalls += seen.size
	}
	assert.ok(exhaustiveCalls > 500, `exhaustive calls ${exhaustiveCalls}`)
	assert.ok(calls < exhaustiveCalls * 0.4, `LoS calls ${calls} vs ${exhaustiveCalls}`)
	assert.ok(pairs < exhaustivePairs * 0.2, `pairs ${pairs} vs ${exhaustivePairs}`)
})
