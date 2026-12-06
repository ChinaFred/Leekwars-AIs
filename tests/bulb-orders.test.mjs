import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

// Fiche 324 : ordres du chef à chaque bulbe (décision de l'éleveur : « les bulbes doivent suivre les ordres du leader »).
installGlobals()
const bulbTurn = await import("../dist/Team/BulbTurn.js")
const orders = await import("../dist/Team/TeamOrders.js")
const support = await import("../dist/Classes/Plannification/AllySupport.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
const BULB_PROFILE = new LeekProfile(BULB_WEIGHTS)
const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const chipOf = (id, name, cost, cooldown, maxRange, needsLos, features) => ({
	id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange, needsLos, launchType: 7, maxUses: -1, area: 1, features
})
/** Stalactite du bulbe glacé (`chip/get-all` : 6 PT ; ici 60 à 70 dégâts, portée 0 à 5, vue). */
const stalactite = () => chipOf(30, "stalactite", 6, 2, 5, true, [feature(1, 60, 70)])
/** Arme d'un bulbe ennemi qui frappe (portée 0 à 6, 30 à 40) ; sans elle, il ne menace personne. */
const bulbGun = () => ({ id: 95, name: "bulb gun", cost: 3, minRange: 0, maxRange: 6, needsLos: false, launchType: 7, maxUses: -1, area: 1,
	features: [feature(1, 30, 40)] })

/**
 * Bulbe glacé à nous (#9, 6 PT, stalactite) en (5,5), son invocateur Kassbi (#0, PV pleins) en (5,9) ; poireau ennemi (#`leekId`) en `leekAt`,
 * bulbe ennemi (#`bulbId`, classe `Bulb`, invoqué par le poireau, PV `bulbLife`) en `bulbAt`, armé si `armed`. `focus` : la cible publiée par le
 * chef sur le tableau du module. `useChip` : action `<puce>:<cible>`, la stalactite retire 65 PV.
 */
function ordersWorld({ leekId, bulbId, leekAt = [25, 5], bulbAt = [8, 5], bulbLife = 400, armed = false, focus = leekId, leekShield = 0 }) {
	globalThis.Bulb = class Bulb {}
	const world = makeTurnWorld({
		turnNumber: 2, meName: "Bulb", enemyId: leekId, enemyAt: leekAt, allyAt: [5, 9],
		ally: { id: 0, name: "Kassbi", life: 564, maxLife: 564, summoned: false, tp: 10, mp: 3, strength: 0, weapons: [], chips: [], effects: [], launchedEffects: [] }
	})
	const me = world.me
	Object.assign(me, { summoned: true, id: 9, tp: 6, life: 386, maxLife: 386, strength: 0, weapon: null, weapons: [], chips: [stalactite()] })
	world.enemy.absoluteShield = leekShield
	const leek = world.enemy
	const cell = world.cell(bulbAt[0], bulbAt[1])
	const bulb = Object.setPrototypeOf({
		id: bulbId, name: "iced_bulb", level: 130, life: bulbLife, maxLife: 400, mp: 3, tp: 6, strength: 0, agility: 0, wisdom: 0, resistance: 0,
		science: 0, magic: 0, summoned: true, summoner: leek, weapon: armed ? bulbGun() : null, weapons: armed ? [bulbGun()] : [], chips: [],
		effects: [], launchedEffects: [], cell
	}, Bulb.prototype)
	cell.entity = bulb
	cell.empty = false
	const enemies = [leek, bulb]
	Object.assign(globalThis.Fight, {
		getEnemies: () => enemies, getAliveEnemies: () => enemies.filter((enemy) => enemy.life > 0),
		getNearestEnemy: () => enemies.filter((enemy) => enemy.life > 0).sort((a, b) => manhattan(me.cell, a.cell) - manhattan(me.cell, b.cell))[0]
	})
	me.canUseChip = (chip, target) => chip.currentCooldown === 0 && chip.cost <= me.tp &&
		manhattan(me.cell, target.cell) >= chip.minRange && manhattan(me.cell, target.cell) <= chip.maxRange
	me.useChip = (chip, target) => {
		world.actions.push(`${chip.name}:${target.id}`)
		me.tp -= chip.cost
		chip.currentCooldown = chip.cooldown
		target.life -= 65
		return 1
	}
	orders.resetTeamOrders()
	orders.publishOrders({ turn: 2, leader: 0, focus }, "leader plan")
	support.resetPlannedDamage()
	return { ...world, bulb, leek }
}
const objectiveLine = (lines) => lines.find((line) => line.startsWith("[Team] objective #9: ")) ?? assert.fail(lines.join("\n"))

// Étape 1 : le chef désigne un bulbe ennemi qui n'a jamais touché mon invocateur (règle des cibles : `mayHaveHitMe` faux). L'objectif du
// bulbe est le tir sur lui (2 x 65 x 0,4 au poids d'attaque des bulbes) ; avant, son livre ne l'avait pas dans son état (`bookTargets`) : l'ordre
// ne pesait rien, le bulbe ne tirait pas (le poireau ennemi, à 20 cases, hors d'atteinte). Après : la cible de l'ordre est une cible de son livre.
test("fiche 324: the bulb follows the target its chief gives, even an enemy bulb the target rule leaves out", () => {
	const world = ordersWorld({ leekId: 41, bulbId: 42, focus: 42 })
	try {
		const lines = captureLines(() => bulbTurn.playBulbTurn(BULB_PROFILE))
		assert.match(objectiveLine(lines), /^\[Team\] objective #9: attack #42 value /)
		assert.ok(world.actions.includes("stalactite:42"), `${world.actions.join(",")}\n${lines.join("\n")}`)
	} finally {
		delete globalThis.Bulb
	}
})
