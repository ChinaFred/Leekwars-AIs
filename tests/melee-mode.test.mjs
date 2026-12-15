import assert from "node:assert/strict"
import test from "node:test"

import { LeekProfile } from "../dist/Classes/LeekProfile.js"
import * as levels from "../dist/Classes/Plannification/WeightLevels.js"
import { installGlobals } from "./helpers/turn-world.mjs"

// Demande de l'éleveur (14 décembre 2026) : battle royale et chasse aux coffres, « toujours dans l'idée de garder le livre ». Le livre joue tel
// quel ; ce qui change est qui il tient pour ennemi. Chasse 55791324 (GrosPoivreau) : 7 joueurs tués puis 20 tours sans un PT à 18 cases
// des coffres, personne ne gagne. Battle royale 55843451 : danger sommé de 19 adversaires (4 340 pour 1 258 PV), 4 434 dégâts et aucun tué.
installGlobals()
const { isBattleRoyale, isChestHunt, isFreeForAll, meleeFoes, MELEE_DUEL } = await import("../dist/Classes/Context/FightMode.js")
const { aliveEnemies, livingTargets, nearestEnemy, setMeleeJournal } = await import("../dist/Classes/Context/Targets.js")
const { chestDangerOf, chestZoneOf, CHEST_FLAT_DANGER } = await import("../dist/Classes/Context/ChestDanger.js")
const { laserKinds } = await import("../dist/Classes/Context/LaserShot.js")
const { battleRoyaleWeights, meleeProfile, resetMeleeMode } = await import("../dist/Classes/MeleeMode.js")
const { springChestTrap } = await import("../dist/Brain/ChestTrap.js")
const { ATTACK, DEFENSE, KILL, PROGRESS, SURVIVAL } = levels

class FakeChest {}
const cell = (x, y) => ({ id: x * 100 + y, x, y })
const entity = (id, x, y, extra = {}) => ({
	id, name: `e${id}`, life: 1000, maxLife: 1000, cell: cell(x, y), summoned: false,
	distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) }, ...extra
})
const chest = (id, x, y, extra = {}) => Object.assign(new FakeChest(), entity(id, x, y, { strength: 1000, ...extra }))
const body = (id, x, y, extra = {}) => ({ id, x, y, life: 1000, maxLife: 1000, ...extra })

let turn = 100
/** Pose un combat : `type`, moi et les ennemis du jeu ; chaque appel ouvre un tour neuf (la règle est lue une fois par tour). Rend de quoi le défaire. */
function fight(type, me, enemies) {
	const saved = { type: Fight.type, Type: Fight.Type, me: Object.getOwnPropertyDescriptor(Fight, "me"), turn: Object.getOwnPropertyDescriptor(Fight, "turn"),
		getAliveEnemies: Fight.getAliveEnemies, getNearestEnemy: Fight.getNearestEnemy, Chest: globalThis.Chest }
	const now = ++turn
	Fight.type = type
	Fight.Type = { SOLO: 0, BATTLE_ROYALE: 3, CHEST_HUNT: 6, COLOSSUS: 7 }
	Object.defineProperty(Fight, "me", { configurable: true, get: () => me })
	Object.defineProperty(Fight, "turn", { configurable: true, get: () => now })
	Fight.getAliveEnemies = () => enemies.filter((enemy) => enemy.life > 0)
	Fight.getNearestEnemy = () => [...enemies].sort((a, b) => me.distance(a) - me.distance(b))[0] ?? null
	globalThis.Chest = FakeChest
	resetMeleeMode()
	return () => {
		Fight.type = saved.type; Fight.Type = saved.Type; Fight.getAliveEnemies = saved.getAliveEnemies; Fight.getNearestEnemy = saved.getNearestEnemy
		for (const key of ["me", "turn"]) { if (saved[key]) Object.defineProperty(Fight, key, saved[key]); else delete Fight[key] }
		globalThis.Chest = saved.Chest
		setMeleeJournal(null)
		resetMeleeMode()
	}
}

/** Moi en (0,0) ; six poireaux : #1 et #2 près de moi, #3 à #6 en grappe au loin (chacun a deux voisins plus proches que moi). */
const crowd = () => [entity(1, 3, 0), entity(2, 0, 4), entity(3, 12, 0), entity(4, 13, 0), entity(5, 12, 1), entity(6, 13, 1)]

test("fight mode: read from Fight.type, short and full engine values; no type means no mode", () => {
	const undo = fight(3, entity(0, 0, 0), [])
	try {
		assert.equal(isBattleRoyale(), true); assert.equal(isChestHunt(), false); assert.equal(isFreeForAll(), true)
		Fight.type = 6
		assert.equal(isBattleRoyale(), false); assert.equal(isChestHunt(), true); assert.equal(isFreeForAll(), true)
		Fight.type = 15
		assert.equal(isBattleRoyale(), true)
		Fight.type = 22
		assert.equal(isChestHunt(), true)
		for (const type of [0, 1, 2, 5, 7, undefined]) {
			Fight.type = type
			assert.equal(isFreeForAll(), false, `type ${type}`)
		}
	} finally { undo() }
})

test("melee foes: an enemy counts when I am among its two nearest targets; the others have nearer targets", () => {
	const others = [body(1, 3, 0), body(2, 0, 4), body(3, 12, 0), body(4, 13, 0), body(5, 12, 1), body(6, 13, 1)]
	assert.deepEqual([...meleeFoes(body(0, 0, 0), others, false)].sort(), [1, 2])
})

test("melee foes: at most four enemy leeks left, everyone is my enemy again (null)", () => {
	const others = [body(1, 3, 0), body(2, 0, 4), body(3, 12, 0), body(4, 13, 0)]
	assert.equal(others.length, MELEE_DUEL)
	assert.equal(meleeFoes(body(0, 0, 0), others, true), null)
})

test("melee foes: a weak leek within reach is a prey in battle royale only", () => {
	// #7 a deux voisins plus proches que moi (#8, #9) mais 300 PV sur 1 000 à 8 cases : proie.
	const others = [body(1, 3, 0), body(2, 0, 4), body(7, 8, 0, { life: 300 }), body(8, 9, 0), body(9, 8, 1), body(10, 9, 1)]
	assert.equal(meleeFoes(body(0, 0, 0), others, true).has(7), true)
	assert.equal(meleeFoes(body(0, 0, 0), others, false).has(7), false)
	const far = others.map((other) => other.id === 7 ? body(7, 14, 0, { life: 300 }) : other)
	assert.equal(meleeFoes(body(0, 0, 0), far, true).has(7), false, "beyond reach: not a prey")
})

test("melee foes: nobody aims at me, the nearest leek is kept; a summon follows its summoner", () => {
	// Deux grappes de trois au loin : chacun a deux voisins plus proches que moi.
	const others = [body(1, 10, 0), body(2, 11, 0), body(3, 10, 1), body(4, -12, 0), body(5, -13, 0), body(6, -12, 1),
		body(20, 9, 0, { summoner: 1 }), body(21, -11, 0, { summoner: 4 }), body(22, 2, 0, { summoner: null }), body(23, 9, 9, { summoner: null })]
	assert.deepEqual([...meleeFoes(body(0, 0, 0), others, false)].sort((a, b) => a - b), [1, 20, 22])
})

test("battle royale: aliveEnemies keeps the enemies of the moment, one journal line per turn; outside a melee all of them", () => {
	const me = entity(0, 0, 0)
	const enemies = crowd()
	const lines = []
	let undo = fight(3, me, enemies)
	try {
		setMeleeJournal((line) => lines.push(line))
		assert.deepEqual(aliveEnemies().map((enemy) => enemy.id), [1, 2])
		assert.deepEqual(livingTargets().living.map((enemy) => enemy.id), [1, 2])
		assert.deepEqual(livingTargets().targets.map((enemy) => enemy.id), [1, 2])
		assert.equal(lines.length, 1)
		assert.match(lines[0], /^\[Melee\] battle royale: 2 of 6 enemies count this turn \(e1 #1, e2 #2\)/)
		// Mes pas du tour ne changent pas la règle : décidée une fois par tour.
		me.cell = cell(12, 2)
		assert.deepEqual(aliveEnemies().map((enemy) => enemy.id), [1, 2])
	} finally { undo() }
	me.cell = cell(0, 0)
	undo = fight(0, me, enemies)
	try { assert.deepEqual(aliveEnemies().map((enemy) => enemy.id), [1, 2, 3, 4, 5, 6]) } finally { undo() }
})

test("battle royale: the nearest enemy of the frozen plan is one of the kept enemies", () => {
	const me = entity(0, 0, 0)
	// #3 est le plus proche de moi mais a deux voisins plus proches ; #1 me compte parmi ses deux plus proches.
	const enemies = [entity(1, 0, 6), entity(2, 0, 9), entity(3, 5, 0), entity(4, 6, 0), entity(5, 5, 1), entity(6, 20, 20)]
	const undo = fight(3, me, enemies)
	try {
		assert.equal(Fight.getNearestEnemy().id, 3)
		assert.equal(aliveEnemies().some((enemy) => enemy.id === 3), false)
		assert.equal(nearestEnemy().id, 1)
	} finally { undo() }
})

test("chest hunt: the living chests are the targets, the other players are danger sources only", () => {
	const me = entity(0, 0, 0)
	const enemies = [...crowd(), chest(30, 8, 8), chest(31, 9, 8, { life: 0 })]
	let undo = fight(6, me, enemies)
	try {
		const { living, targets } = livingTargets()
		assert.deepEqual(targets.map((target) => target.id), [30])
		// Décision de l'éleveur (15 décembre 2026) : pas d'heuristique en chasse, tous les joueurs comptent dans le danger (combat 55900313 : 1 joueur
		// retenu sur 19 au tour 1, mort au tour 4 sous 5 joueurs) ; les poids du livre tranchent.
		assert.deepEqual(living.map((enemy) => enemy.id), [1, 2, 3, 4, 5, 6], "every player, never a chest")
	} finally { undo() }
	// Hors chasse (un coffre en solo) : le coffre n'est jamais une cible.
	undo = fight(0, me, enemies)
	try { assert.equal(livingTargets().targets.some((target) => target instanceof FakeChest), false) } finally { undo() }
	// Dernier coffre ouvert : le combat est fini pour le moteur ; la règle ordinaire reprend sans erreur.
	undo = fight(6, me, [...crowd(), chest(31, 9, 8, { life: 0 })])
	try { assert.deepEqual(livingTargets().targets.map((target) => target.id), [1, 2, 3, 4, 5, 6]) } finally { undo() }
})

test("chest hunt: every leek book declares survival vital for the hunt, and nothing else", async () => {
	const { readFileSync, readdirSync } = await import("node:fs")
	const books = readdirSync(new URL("../src/Main/", import.meta.url)).filter((name) => name.endsWith("_Book.ts"))
	assert.equal(books.length >= 7, true)
	for (const book of books) {
		const source = readFileSync(new URL(`../src/Main/${book}`, import.meta.url), "utf8")
		assert.match(source, /\.when\(SITUATION\.chasse, \{ survival: SURVIVAL\.vital \}\)/, book)
	}
	const { situationProfile, resetSituationProfiles } = await import("../dist/Classes/SituationProfile.js")
	const base = new LeekProfile({ attack: ATTACK.offensif, defense: DEFENSE.normal, survival: SURVIVAL.important }).when("chasse", { survival: SURVIVAL.vital })
	const me = entity(0, 0, 0)
	let undo = fight(6, me, [])
	try {
		resetSituationProfiles()
		const played = situationProfile(base, me)
		assert.equal(played.weights.survival, SURVIVAL.vital)
		assert.equal(played.weights.defense, DEFENSE.normal)
		assert.equal(played.weights.attack, ATTACK.offensif)
	} finally { undo(); resetSituationProfiles() }
	undo = fight(0, me, [])
	try { assert.equal(situationProfile(base, me).weights.survival, SURVIVAL.important) } finally { undo(); resetSituationProfiles() }
})

test("chest hunt: the chest danger is the reach of its chips, not a closed zone", () => {
	const chests = [chest(30, 0, 0)]
	const me = entity(0, 20, 20)
	let undo = fight(6, me, chests)
	try {
		const danger = chestDangerOf(chests, 1258)
		const at = (far) => danger(cell(far, 0))
		assert.equal(at(1), 0, "contact: under the minimum range of both chips")
		assert.equal(at(2), 38.5 * 11)
		assert.equal(at(4), 38.5 * 11)
		assert.equal(at(5), (38.5 + 54) * 11)
		assert.equal(at(6), (38.5 + 54) * 11)
		assert.equal(at(7), 54 * 11)
		assert.equal(at(8), 0)
		assert.equal(chestDangerOf([chest(30, 0, 0, { strength: 500 })], 1258)(cell(3, 0)), 38.5 * 6, "wooden chest: strength 500")
		assert.equal(chestDangerOf([chest(30, 0, 0), chest(31, 1, 0)], 1258)(cell(3, 0)), 2 * 38.5 * 11, "summed over the chests")
		assert.equal(chestDangerOf([chest(30, 0, 0, { life: 0 })], 1258)(cell(3, 0)), 0)
		assert.equal(chestZoneOf(chests), null, "the walk may enter the zone of its target")
	} finally { undo() }
	undo = fight(0, me, chests)
	try {
		assert.equal(chestDangerOf(chests, 1258)(cell(1, 0)), 3 * 1258)
		assert.equal(chestDangerOf(chests, 100)(cell(7, 0)), CHEST_FLAT_DANGER)
		assert.equal(chestZoneOf(chests)(3, 0), true)
	} finally { undo() }
})

test("chest hunt: a chest on a laser line or in an aimed zone is an enemy, not a refusal", () => {
	const me = entity(0, 0, 0)
	const box = chest(30, 4, 0)
	let undo = fight(6, me, [box])
	try { assert.equal(laserKinds(me)(box), "enemy") } finally { undo() }
	undo = fight(0, me, [box])
	try { assert.equal(laserKinds(me)(box), "chest") } finally { undo() }
})

test("chest hunt: no chest trap, the book aims at the chest itself", () => {
	const shots = []
	const gun = { id: 9, name: "gun", cost: 2, features: [{ type: Effect.DAMAGE }] }
	const me = entity(0, 0, 0, {
		tp: 10, weapon: gun, weapons: [gun], chips: [], canUseWeapon: () => true, canUseChip: () => false,
		useWeapon(target) { shots.push(target.id); return 1 }
	})
	// Coffre intact à 4 cases, un joueur à 2 cases de lui : hors chasse, le piège tire une fois.
	const enemies = [chest(30, 4, 0), entity(1, 4, 2), entity(2, 5, 2)]
	let undo = fight(6, me, enemies)
	try { assert.equal(springChestTrap(me), false); assert.deepEqual(shots, []) } finally { undo() }
	undo = fight(0, me, enemies)
	try { assert.equal(springChestTrap(me), true); assert.deepEqual(shots, [30]) } finally { undo() }
})

test("battle royale: the kill weight is at least prioritaire, nothing else moves; chest hunt and other fights keep the profile", () => {
	const base = new LeekProfile({ attack: ATTACK.offensif, kill: KILL.fort, defense: DEFENSE.normal, progress: PROGRESS.presse, survival: SURVIVAL.important })
	const weights = battleRoyaleWeights(base.weights)
	assert.equal(weights.kill, KILL.prioritaire)
	for (const key of ["attack", "defense", "shield", "selfHeal", "allyHeal", "allyBoost", "progress", "survival"]) assert.equal(weights[key], base.weights[key], key)
	assert.equal(battleRoyaleWeights({ ...base.weights, kill: 3 }).kill, 3, "a higher kill weight is kept")
	const me = entity(0, 0, 0)
	let undo = fight(3, me, [])
	try {
		const played = meleeProfile(base, me)
		assert.equal(played.weights.kill, KILL.prioritaire)
		assert.equal(meleeProfile(base, me), played, "built once")
	} finally { undo() }
	for (const type of [6, 0, 7, undefined]) {
		undo = fight(type, me, [])
		try { assert.equal(meleeProfile(base, me), base, `type ${type}`) } finally { undo() }
	}
})
