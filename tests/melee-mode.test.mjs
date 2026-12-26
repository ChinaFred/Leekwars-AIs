import assert from "node:assert/strict"
import test from "node:test"

import { LeekProfile } from "../dist/Classes/LeekProfile.js"
import * as levels from "../dist/Classes/Plannification/WeightLevels.js"
import { installGlobals } from "./helpers/turn-world.mjs"

// Demande de l'éleveur (14 décembre 2026) : battle royale et chasse aux coffres, « toujours dans l'idée de garder le livre ». Le livre joue tel
// quel ; ce qui change est qui il tient pour ennemi. Chasse 55791324 (GrosPoivreau) : 7 joueurs tués puis 20 tours sans un PT à 18 cases
// des coffres, personne ne gagne. Battle royale 55843451 : danger sommé de 19 adversaires (4 340 pour 1 258 PV), 4 434 dégâts et aucun tué.
installGlobals()
const { isBattleRoyale, isChestHunt, isFreeForAll } = await import("../dist/Classes/Context/FightMode.js")
const { aliveEnemies, livingTargets, nearestEnemy } = await import("../dist/Classes/Context/Targets.js")
const { chestDangerOf, chestZoneOf, CHEST_FLAT_DANGER } = await import("../dist/Classes/Context/ChestDanger.js")
const { laserKinds } = await import("../dist/Classes/Context/LaserShot.js")
const { situationProfile, resetSituationProfiles } = await import("../dist/Classes/SituationProfile.js")
const { springChestTrap } = await import("../dist/Brain/ChestTrap.js")
const { ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SURVIVAL } = levels

class FakeChest {}
const cell = (x, y) => ({ id: x * 100 + y, x, y })
const entity = (id, x, y, extra = {}) => ({
	id, name: `e${id}`, life: 1000, maxLife: 1000, cell: cell(x, y), summoned: false,
	distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) }, ...extra
})
const chest = (id, x, y, extra = {}) => Object.assign(new FakeChest(), entity(id, x, y, { strength: 1000, ...extra }))

let turn = 100
/** Pose un combat : `type`, moi et les ennemis du jeu ; chaque appel ouvre un tour neuf. Rend de quoi le défaire. */
function fight(type, me, enemies) {
	const saved = { type: Fight.type, Type: Fight.Type, me: Object.getOwnPropertyDescriptor(Fight, "me"), turn: Object.getOwnPropertyDescriptor(Fight, "turn"),
		getAliveEnemies: Fight.getAliveEnemies, getEnemies: Fight.getEnemies, getAllies: Fight.getAllies, getNearestEnemy: Fight.getNearestEnemy, Chest: globalThis.Chest }
	const now = ++turn
	Fight.type = type
	Fight.Type = { SOLO: 0, BATTLE_ROYALE: 3, CHEST_HUNT: 6, COLOSSUS: 7 }
	Object.defineProperty(Fight, "me", { configurable: true, get: () => me })
	Object.defineProperty(Fight, "turn", { configurable: true, get: () => now })
	Fight.getAliveEnemies = () => enemies.filter((enemy) => enemy.life > 0)
	Fight.getEnemies = () => enemies
	Fight.getAllies = () => [me]
	Fight.getNearestEnemy = () => [...enemies].sort((a, b) => me.distance(a) - me.distance(b))[0] ?? null
	globalThis.Chest = FakeChest
	resetSituationProfiles()
	return () => {
		Fight.type = saved.type; Fight.Type = saved.Type; Fight.getAliveEnemies = saved.getAliveEnemies; Fight.getEnemies = saved.getEnemies; Fight.getAllies = saved.getAllies; Fight.getNearestEnemy = saved.getNearestEnemy
		for (const key of ["me", "turn"]) { if (saved[key]) Object.defineProperty(Fight, key, saved[key]); else delete Fight[key] }
		globalThis.Chest = saved.Chest
		resetSituationProfiles()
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

// Décision de l'éleveur (15 décembre 2026) : pas d'heuristique en battle royale non plus. Combat 55902310 (v91) : 2 ennemis retenus sur 16 au
// tour 2, plan à danger 1 316 choisi, tué au tour 3 par un poireau que le filtre ne comptait pas.
test("battle royale: every living player is an enemy and a danger source, no sorting", () => {
	const me = entity(0, 0, 0)
	const enemies = [...crowd(), entity(7, 20, 20, { life: 0 })]
	const undo = fight(3, me, enemies)
	try {
		assert.deepEqual(aliveEnemies().map((enemy) => enemy.id), [1, 2, 3, 4, 5, 6])
		assert.deepEqual(livingTargets().living.map((enemy) => enemy.id), [1, 2, 3, 4, 5, 6])
		assert.deepEqual(livingTargets().targets.map((enemy) => enemy.id), [1, 2, 3, 4, 5, 6])
		assert.equal(nearestEnemy().id, Fight.getNearestEnemy().id)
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

test("battle royale: no mode rule, each book declares its weights; they turn careful again once wounded", async () => {
	const { readFileSync, readdirSync } = await import("node:fs")
	// Les deux entrées du tournoi d'IA déclarent leurs propres poids de battle royale (`tests/tournament-team-profiles.test.mjs`).
	const books = readdirSync(new URL("../src/Main/", import.meta.url)).filter((name) => name.endsWith("_Book.ts") && !name.startsWith("Tournoi"))
	for (const book of books) {
		const source = readFileSync(new URL(`../src/Main/${book}`, import.meta.url), "utf8")
		assert.match(source, /\.when\(SITUATION\.battleRoyale, \{ kill: KILL\.prioritaire, defense: DEFENSE\.leger, survival: SURVIVAL\.temeraire \}\)/, book)
		assert.match(source, /\.when\(\[SITUATION\.battleRoyale, SITUATION\.blesse\], \{ defense: DEFENSE\.normal, survival: SURVIVAL\.important, selfHeal: SELF_HEAL\.normal \}\)/, book)
	}
	const base = new LeekProfile({ attack: ATTACK.offensif, kill: KILL.fort, defense: DEFENSE.normal, selfHeal: SELF_HEAL.accessoire, progress: PROGRESS.presse, survival: SURVIVAL.important })
	const me = entity(0, 0, 0)
	// Sans déclaration, la battle royale ne change aucun poids (plus de règle `kill` à part).
	let undo = fight(3, me, crowd())
	try { assert.equal(situationProfile(base, me), base) } finally { undo() }
	const book = new LeekProfile(base.weights)
		.when("battleRoyale", { kill: KILL.prioritaire, defense: DEFENSE.leger, survival: SURVIVAL.temeraire })
		.when(["battleRoyale", "blesse"], { defense: DEFENSE.normal, survival: SURVIVAL.important, selfHeal: SELF_HEAL.normal })
	undo = fight(3, me, crowd())
	try {
		const fresh = situationProfile(book, me).weights
		assert.deepEqual([fresh.kill, fresh.defense, fresh.survival, fresh.selfHeal], [KILL.prioritaire, DEFENSE.leger, SURVIVAL.temeraire, SELF_HEAL.accessoire])
		assert.equal(fresh.attack, ATTACK.offensif); assert.equal(fresh.progress, PROGRESS.presse)
		// Même combat, quelques tours plus tard : à la moitié de ma vie, les poids changent.
		me.life = 500
		const hurt = situationProfile(book, me).weights
		assert.deepEqual([hurt.kill, hurt.defense, hurt.survival, hurt.selfHeal], [KILL.prioritaire, DEFENSE.normal, SURVIVAL.important, SELF_HEAL.normal])
		me.life = 900
		assert.equal(situationProfile(book, me).weights.survival, SURVIVAL.temeraire, "healed: bold again")
	} finally { undo(); me.life = 1000 }
	// Blessé hors battle royale : la déclaration réunie ne vaut pas.
	me.life = 300
	undo = fight(0, me, [entity(1, 3, 0)])
	try { assert.equal(situationProfile(book, me), book) } finally { undo(); me.life = 1000 }
})

// Battle royale à plus de 4 poireaux adverses (26 décembre 2026, tournoi d'IA à 10) : la zone de saut de chaque ennemi coûtait 190 000 opérations
// à la carte de danger et atteignait sa borne ; la carte ne prépare alors ni saut ni attraction ennemis.
test("battle royale: enemy leaps and pulls are left out of the danger map while more than four enemy leeks live", async () => {
	const { crowdedMelee } = await import("../dist/Classes/Context/EnemyMemory.js")
	const me = entity(0, 0, 0)
	const bulb = entity(9, 5, 5, { summoned: true })
	let undo = fight(3, me, crowd())
	try {
		assert.equal(crowdedMelee(crowd()), true, "six enemy leeks")
		assert.equal(crowdedMelee([...crowd().slice(0, 4), bulb, entity(8, 9, 9, { life: 0 })]), false, "four living leeks: summons and dead leeks are not counted")
	} finally { undo() }
	undo = fight(0, me, crowd())
	try { assert.equal(crowdedMelee(crowd()), false, "not a battle royale") } finally { undo() }
})
