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

// Étape 2 : un ordre par bulbe, choisi par son score parmi les ennemis dont ses dégâts comptent (poireaux ; invocations que la règle des cibles
// garde, ou qui ont une part du danger sur le bulbe ou son invocateur). Le chef désigne le poireau #41, blindé (60 de bouclier absolu : 0 à 10 par
// stalactite). Le bulbe ennemi #42, armé (30 à 40 à 6 cases), menace mon bulbe : le tir sur lui (2 x 65 x 0,4) vaut plus, il est ordonné et le
// bulbe lance sa stalactite sur lui. Avant (cible désignée seule) : objectif sur #41, aucun lancer sur #42.
test("fiche 324: an enemy bulb that threatens the bulb is ordered when it is worth more than the designated leek", () => {
	const world = ordersWorld({ leekId: 41, bulbId: 42, armed: true, leekShield: 60 })
	try {
		const lines = captureLines(() => bulbTurn.playBulbTurn(BULB_PROFILE))
		assert.match(objectiveLine(lines), /^\[Team\] objective #9: attack #42 value /)
		assert.ok(world.actions.includes("stalactite:42"), `${world.actions.join(",")}\n${lines.join("\n")}`)
	} finally {
		delete globalThis.Bulb
	}
})

// Garde-fous (passent aussi avant le changement) : sans arme, le bulbe ennemi n'a aucune part du danger et n'a touché personne ; il n'est jamais
// ordonné, même seul à portée quand le poireau désigné est blindé. Armé mais presque mort, il vaut moins que le poireau désigné, qui reste
// ordonné. Fiche 327 : le poireau est à 7 cases, touchable ce tour (à 20 cases, son tir ne vaut plus rien au tour joué, seul tour où l'ordre pèse).
test("fiche 324: a harmless enemy bulb is never ordered, a leek worth more stays ordered", () => {
	for (const [options, expected] of [
		[{ armed: false, leekShield: 60 }, /^\[Team\] objective #9: (attack #41 value |none \(no value\))/],
		[{ armed: false }, /^\[Team\] objective #9: attack #41 value /],
		[{ armed: true, bulbLife: 30 }, /^\[Team\] objective #9: attack #41 value /]
	]) {
		const world = ordersWorld({ leekId: 41, bulbId: 42, leekAt: [12, 5], ...options })
		try {
			const lines = captureLines(() => bulbTurn.playBulbTurn(BULB_PROFILE))
			assert.match(objectiveLine(lines), expected, JSON.stringify(options))
			if (!options.armed) assert.ok(!world.actions.includes("stalactite:42"), `${JSON.stringify(options)}: ${world.actions.join(",")}`)
		} finally {
			delete globalThis.Bulb
		}
	}
})

// Fiche 325 : le livre du bulbe voit tous les ennemis que son ordre compte (`orderTargets`), pas seulement la règle des cibles et la cible
// ordonnée. Le chef désigne le poireau #41, à 20 cases (hors d'atteinte) ; le bulbe ennemi #42, armé, à 3 cases, menace mon bulbe mais n'a pas
// touché mon invocateur. Avant : #42 hors de l'état du livre, le bulbe ne tirait pas. Après : le score le compte, stalactite sur #42.
// Garde-fou (fiche 324) : sans arme, #42 n'a aucune part du danger, il reste hors du livre et n'est jamais visé. Fiche 327 (comportement
// attendu changé) : l'ordre ne restait sur #41 que parce que son tir était lu à la meilleure distance ; lu depuis la zone du bulbe, il ne vaut
// rien ce tour : l'ordre va sur #42 armé, et il n'y a plus d'ordre quand #42 est sans arme (aucune cible touchable comptée).
test("fiche 325: with the chief's target out of range, the bulb sees the threatening enemy bulb in range and shoots it", () => {
	for (const [armed, shot, expected] of [
		[true, true, /^\[Team\] objective #9: attack #42 value /], [false, false, /^\[Team\] objective #9: none \(no value\)$/]
	]) {
		const world = ordersWorld({ leekId: 41, bulbId: 42, armed })
		try {
			const lines = captureLines(() => bulbTurn.playBulbTurn(BULB_PROFILE))
			assert.match(objectiveLine(lines), expected, `armed ${armed}`)
			assert.equal(world.actions.includes("stalactite:42"), shot, `armed ${armed}: ${world.actions.join(",")}\n${lines.join("\n")}`)
		} finally {
			delete globalThis.Bulb
		}
	}
})

// Fiche 326 (décision de l'éleveur du 7 décembre : élargir le critère de la fiche 324, par le score) : `orderTargets` compte aussi une
// invocation ennemie dont la mort a déjà une valeur au livre. Le chef désigne le poireau #41, à 20 cases (hors d'atteinte) ; le bulbe ennemi #42,
// sans arme (aucune part du danger), à 3 cases, n'a touché personne. Soutien : il a posé un bouclier de 20 encore actif sur #41 (fiche 160 :
// le livre lit sa mort, le bouclier quitte #41), ou il soigne son invocateur #41 (fiche 142, `ownerHealOf` : sa mort arrête ce soin). Avant :
// hors des cibles de l'ordre, le livre du bulbe le gardait en bulbe de soutien, son tir sans mise à mort y valait 0 : le bulbe ne tirait pas.
// Après : il compte parmi les cibles de l'ordre ; l'objectif et le livre choisissent, le bulbe lance sa stalactite sur #42. Garde-fou (fiche
// 160) : sans effet ni soin, le bulbe inoffensif reste hors des cibles et n'est jamais visé (test de la fiche 325 ci-dessus, sans arme).
// Fiche 327 (comportement attendu changé) : #41, hors d'atteinte, ne vaut rien ce tour ; l'ordre va sur #42 compté, et sans soutien il n'y a
// plus d'ordre (avant : `attack #41`, inerte au tour joué).
const { enemyMemory } = await import("../dist/Brain/TurnObservation.js")
test("fiche 326: an enemy support bulb whose death the book values is counted by the bulb's order and shot; a harmless one is not", () => {
	for (const kind of ["shield", "nurse", "none"]) {
		const world = ordersWorld({ leekId: 41, bulbId: 42 })
		const ownerHealOf = enemyMemory.ownerHealOf
		if (kind === "shield") {
			world.leek.effects.push({ type: Effect.ABSOLUTE_SHIELD, value: 20, caster: world.bulb, turns: 3, item: 20, critical: false, target: world.leek, modifiers: 0 })
			world.leek.absoluteShield = 20
		}
		if (kind === "nurse") enemyMemory.ownerHealOf = (id) => id === 42 ? { owner: 41, heal: 30 } : null
		try {
			const lines = captureLines(() => bulbTurn.playBulbTurn(BULB_PROFILE))
			assert.match(objectiveLine(lines), kind === "none" ? /^\[Team\] objective #9: none \(no value\)$/ : /^\[Team\] objective #9: attack #42 value /, kind)
			assert.equal(world.actions.includes("stalactite:42"), kind !== "none", `${kind}: ${world.actions.join(",")}\n${lines.join("\n")}`)
		} finally {
			enemyMemory.ownerHealOf = ownerHealOf
			delete globalThis.Bulb
		}
	}
})

// Fiche 327 (signal rouge de la version 37 : lancers des bulbes sur les poireaux 196 -> 193 avec la fiche 326) : le tir de l'objectif vaut ce que
// le bulbe peut tirer ce tour depuis sa zone atteignable (3 PM, stalactite à 5 cases avec vue), seul tour où son livre crédite l'ordre. Le chef
// désigne le poireau #41, à 7 cases : touchable ce tour après 2 pas, mais sous le bouclier de 20 que lui a posé son bulbe #42 (65 - 20 = 45 par
// stalactite). Le bulbe ennemi #42, à 20 cases, hors d'atteinte ce tour, est compté par la fiche 326 (bulbe de soutien) et vaut plus à la
// meilleure distance (65). Avant : l'ordre allait sur #42, qu'aucune case de la zone ne touche ; il ne valait rien au tour joué et le poireau
// touchable perdait le facteur de l'ordre. Après : l'objectif vise #41 et le bulbe lance sa stalactite sur lui.
test("fiche 327: the leek the bulb can hit this turn keeps the order against a support bulb out of reach worth more at the best distance", () => {
	const world = ordersWorld({ leekId: 41, bulbId: 42, leekAt: [12, 5], bulbAt: [25, 5] })
	world.leek.effects.push({ type: Effect.ABSOLUTE_SHIELD, value: 20, caster: world.bulb, turns: 3, item: 20, critical: false, target: world.leek, modifiers: 0 })
	world.leek.absoluteShield = 20
	try {
		const lines = captureLines(() => bulbTurn.playBulbTurn(BULB_PROFILE))
		assert.match(objectiveLine(lines), /^\[Team\] objective #9: attack #41 value /)
		assert.ok(world.actions.includes("stalactite:41"), `${world.actions.join(",")}\n${lines.join("\n")}`)
	} finally {
		delete globalThis.Bulb
	}
})
