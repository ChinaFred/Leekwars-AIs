import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals } from "./helpers/turn-world.mjs"

installGlobals()
const { playPlantAwakening, isAwakening, plantRoleOf } = await import("../dist/Team/PlantAwakening.js")
const { playBulbTurn } = await import("../dist/Team/BulbTurn.js")

// Éveil d'une plante (manche Équipe du tournoi d'IA, semaine du 14 décembre 2026) : le Maïs se réveille au milieu du tour de son invocateur et
// ses opérations s'ajoutent aux siennes. Le tour complet d'un bulbe (carte de danger, livre) faisait couper le tour du poireau par le moteur :
// 39 tours coupés sur 218 avec notre Maïs en vie, 0 sur 241 sans. La plante joue un tour simple, sans recherche.
const sugar = () => ({ id: 446, name: "sugar", cost: 3, cooldown: 0, currentCooldown: 0, minRange: 1, maxRange: 3, needsLos: false, launchType: 7,
	features: [{ type: 2, minValue: 20, maxValue: 26, turns: 0, targets: 26, modifiers: 0 }] })
const popcorn = () => ({ id: 447, name: "popcorn", cost: 6, cooldown: 3, currentCooldown: 0, minRange: 0, maxRange: 0, needsLos: false, launchType: 7,
	features: [{ type: 2, minValue: 30, maxValue: 40, turns: 0, targets: 26, modifiers: 2 }] })
const piquant = () => ({ id: 448, name: "piquant", cost: 3, cooldown: 0, currentCooldown: 0, minRange: 1, maxRange: 3, needsLos: false, launchType: 7,
	features: [{ type: 1, minValue: 20, maxValue: 26, turns: 0, targets: 25, modifiers: 0 }] })

/** Monde en ligne : la plante en x = 0 (zone 3), des alliés et ennemis à des distances données ; le jeu simulé applique portée, PT et recharges. */
function world({ tp = 9, chips = [sugar(), popcorn()], allies = [], enemies = [] }) {
	const cell = (x) => ({ id: x, x, y: 0 })
	const actions = []
	const entities = (list, base) => list.map((e, i) => ({ id: base + i, name: `e${base + i}`, life: e.life, maxLife: e.maxLife ?? 500, cell: cell(e.at) }))
	const friends = entities(allies, 1)
	const foes = entities(enemies, 20)
	const me = {
		id: 30, name: "corn", life: 300, maxLife: 300, tp, mp: 0, awakeningZone: 3, chips, cell: cell(0),
		distance: (target) => Math.abs(target.cell.x),
		canUseChip: (chip, target) => chip.cost <= me.tp && chip.currentCooldown === 0 && Math.abs(target.cell.x) >= chip.minRange && Math.abs(target.cell.x) <= chip.maxRange,
		useChip(chip, target) {
			if (!this.canUseChip(chip, target)) return 0
			this.tp -= chip.cost
			chip.currentCooldown = chip.cooldown
			if (chip.name === "piquant") target.life -= 20
			else target.life = Math.min(target.maxLife, target.life + 20)
			actions.push(`${chip.name}#${target.id}`)
			return 1
		},
		canUseChipOnCell: (chip, at) => chip.cost <= me.tp && chip.currentCooldown === 0 && at.x === 0,
		useChipOnCell(chip, at) {
			if (!this.canUseChipOnCell(chip, at)) return 0
			this.tp -= chip.cost
			chip.currentCooldown = chip.cooldown
			actions.push(`${chip.name}@self`)
			return 1
		}
	}
	Object.assign(globalThis.Fight, { me, turn: 5, getAliveEnemies: () => foes, getEnemies: () => foes, getAllies: () => [me, ...friends] })
	return { me, friends, foes, actions }
}

test("plant awakening: a plant with a zone is detected, a bulb or a leek is not", () => {
	assert.equal(isAwakening({ awakeningZone: 3 }), true)
	assert.equal(isAwakening({ awakeningZone: 0 }), false)
	assert.equal(isAwakening({}), false)
	assert.equal(plantRoleOf(sugar()), "heal")
	assert.equal(plantRoleOf(piquant()), "hit")
})

test("plant awakening: corn casts Pop-corn when a hurt ally is in its zone, then Sugar on the most hurt ally in range", () => {
	const fight = { ...globalThis.Fight }
	try {
		const { me, actions } = world({ allies: [{ at: 2, life: 450 }, { at: 3, life: 300 }, { at: 8, life: 100 }] })
		const lines = captureLines(() => playPlantAwakening(me))
		// 9 PT : Pop-corn (6, recharge 3), puis Sucre (3) sur le plus blessé à portée (#2 à 3 cases ; #3, plus blessé, est à 8 cases).
		assert.deepEqual(actions, ["popcorn@self", "sugar#2"])
		assert.ok(lines.some((text) => text === "[Plant] #30 awakening: popcorn@self, sugar>#2"), lines.join("\n"))
	} finally { Object.assign(globalThis.Fight, fight) }
})

test("plant awakening: nobody hurt nearby, nothing is cast; a chilli hits the weakest enemy in range", () => {
	const fight = { ...globalThis.Fight }
	try {
		const calm = world({ allies: [{ at: 2, life: 500 }] })
		captureLines(() => playPlantAwakening(calm.me))
		assert.deepEqual(calm.actions, [])
		const chilli = world({ tp: 6, chips: [piquant()], enemies: [{ at: 2, life: 400 }, { at: 3, life: 200 }, { at: 9, life: 50 }] })
		captureLines(() => playPlantAwakening(chilli.me))
		assert.deepEqual(chilli.actions, ["piquant#21", "piquant#21"])
	} finally { Object.assign(globalThis.Fight, fight) }
})

test("plant awakening: the bulb turn of a plant plays the simple turn, without the observation nor the book", () => {
	const fight = { ...globalThis.Fight }
	try {
		const { actions } = world({ allies: [{ at: 1, life: 400 }] })
		// Sans le raccourci, l'observation du bulbe lit la carte et des API absentes de ce monde : le tour lèverait ou ne lancerait rien.
		const lines = captureLines(() => playBulbTurn({ weights: {} }))
		assert.deepEqual(actions, ["popcorn@self", "sugar#1"])
		assert.ok(!lines.some((text) => text.startsWith("[Team] bulb #")), lines.join("\n"))
	} finally { Object.assign(globalThis.Fight, fight) }
})
