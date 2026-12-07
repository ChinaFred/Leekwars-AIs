import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld, teamMessage, withNetwork } from "./helpers/turn-world.mjs"

// Fiche 312 : Poireautecteur, poireau qui suit Kassbi, reçoit l'objectif de ses bulbes (une seule règle, `Team/BulbObjectives.ts`) :
// soigner un allié blessé (`allyHeal` x min(PV manquants, soin moyen x sagesse)) ou tirer sur la cible désignée (`attack` x dégâts du meilleur
// combo à portée, nets des boucliers de la cible, exacts pour tout item) ; si le soin l'emporte, la marche du tour joué vise la seule zone de
// soutien. Le chef (ou Kassbi seul) n'a pas d'objectif.
installGlobals()
globalThis.Effect = { ...globalThis.Effect, LIFE_DAMAGE: 28 }
const { followerObjective } = await import("../dist/Team/BulbObjectives.js")
const { objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const orders = await import("../dist/Team/TeamOrders.js")
const profiles = await import("../dist/Team/TeamProfiles.js")
const support = await import("../dist/Classes/Plannification/AllySupport.js")
const poireautecteur = await import("../dist/Main/Poireautecteur_Book.js")
const kassbi = await import("../dist/Main/Kassbi_Book.js")

/** Poids de Poireautecteur (`Main/Poireautecteur_Book.ts`) : soin perso et allié à 2. */
const HEALER = { attack: 1, kill: 0.5, defense: 1, shield: 0, selfHeal: 2, allyHeal: 2, allyBoost: 0.5, progress: 1.25, survival: 1 }
const near = (actual, expected, message = "") => assert.ok(Math.abs(actual - expected) < 1e-9, `${message} ${actual} != ${expected}`)
const feature = (type, min, max, modifiers = 0) => ({ type, minValue: min, maxValue: max, turns: 0, targets: 31, modifiers })

// ---- Valeur du tir de l'objectif : nette des boucliers de la cible, coup par coup, pour tout item ------------------------------------

/** Moi (#1, `tp` PT, PV `life`) avec `weapons` (la première en main) et `chips` ; ennemis `[x, y, extra]` sur une grille ouverte 25 x 11. */
function shotWorld({ tp = 10, life = 300, weapons = [], chips = [], enemies = [[8, 5]] }) {
	resetBookCache()
	const cells = new Map()
	for (let x = 0; x < 25; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 25 + x, x, y, empty: true, obstacle: false, entity: null })
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	const me = { id: 1, name: "Poireautecteur", life, maxLife: 300, tp, mp: 4, strength: 0, magic: 0, agility: 0, wisdom: 0, science: 0,
		weapon: weapons[0] ?? null, weapons, chips, effects: [], cell: cells.get("5,5") }
	const foes = enemies.map(([x, y, extra = {}], i) => ({ id: 2 + i, name: `enemy${i}`, life: 1000, maxLife: 1000, absoluteShield: 0,
		relativeShield: 0, effects: [], cell: cells.get(`${x},${y}`), ...extra }))
	globalThis.Fight = { turn: 1, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getEnemies: () => foes, getAllies: () => [me] }
	return { me, foes }
}
const shotValue = (w) => followerObjective(w.me, [], w.foes[0], objectiveOf(HEALER), true)?.value ?? 0
const gun = () => ({ id: 38, name: "gun", cost: 4, minRange: 1, maxRange: 6, needsLos: false, launchType: 7, maxUses: 3, area: 1, features: [feature(1, 20, 25)] })
// machine_gun (`weapon/get-all`) : 4 PT, 3 tirs, portée 1 à 6 ; trois coups de 10 à 15 par tir.
const machineGun = () => ({ ...gun(), id: 37, name: "machine_gun", features: [feature(1, 10, 15), feature(1, 10, 15), feature(1, 10, 15)] })

test("fiche 312: the shot of the objective is net of the target's shields, hit by hit; a shield above each hit leaves it worthless", () => {
	near(shotValue(shotWorld({ weapons: [gun()] })), 2 * 22.5, "two shots, no shield")
	near(shotValue(shotWorld({ weapons: [gun()], enemies: [[8, 5, { relativeShield: 50 }]] })), 2 * 22.5 / 2, "relative shield 50 %")
	near(shotValue(shotWorld({ weapons: [gun()], enemies: [[8, 5, { absoluteShield: 12 }]] })), 2 * (22.5 - 12), "absolute shield 12")
	// Bouclier absolu 12 contre trois coups de 10 à 15 : (15 - 12)² / (2 x 5) = 0,9 par coup (espérance du plancher à 0), 2,7 par tir et non
	// 37,5 - 12 = 25,5 (bouclier retiré une fois du tir entier).
	near(shotValue(shotWorld({ weapons: [machineGun()], enemies: [[8, 5, { absoluteShield: 12 }]] })), 2 * 3 * 0.9, "machine gun under 12")
	const shielded = shotWorld({ weapons: [gun()], enemies: [[8, 5, { absoluteShield: 25 }]] })
	assert.equal(followerObjective(shielded.me, [], shielded.foes[0], objectiveOf(HEALER), true), null, "no hit goes through 25: no objective")
})

test("fiche 312: the shot of the objective is exact for any item: weapon in hand, damage by my HP, damage multiplied by the targets", () => {
	// Arme en main : 8 PT paient deux tirs (8 PT) ; sans elle en main, changer d'arme coûte 1 PT : un seul tir.
	near(shotValue(shotWorld({ tp: 8, weapons: [gun()] })), 2 * 22.5, "the gun in hand")
	// punishment (`chip/get-all`) : 25 % de mes PV sur la cible (`LIFE_DAMAGE`) ; 120 PV : 30.
	const punishment = { id: 114, name: "punishment", cost: 5, cooldown: 3, currentCooldown: 0, minRange: 1, maxRange: 1, needsLos: false,
		launchType: 7, maxUses: -1, area: 1, features: [feature(28, 25, 25), feature(28, 75, 75, 4)] }
	near(shotValue(shotWorld({ tp: 5, life: 120, chips: [punishment] })), 30, "a quarter of my 120 HP")
	// plasma (`chip/get-all`) : 37 à 39 multipliés par le nombre de cibles de sa zone (en plus de 2) ; un 2e ennemi à côté de la cible : 2 x 38.
	const plasma = { id: 143, name: "plasma", cost: 9, cooldown: 3, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7,
		maxUses: -1, area: 6, features: [feature(1, 37, 39, 2)] }
	near(shotValue(shotWorld({ tp: 9, chips: [plasma] })), 38, "alone in its zone")
	near(shotValue(shotWorld({ tp: 9, chips: [plasma], enemies: [[8, 5], [9, 5]] })), 2 * 38, "a second enemy in its zone")
})

// Fiche 327 : avec la zone atteignable du tour (`reach`, celle d'un bulbe), le tir de l'objectif vaut ce que je peux tirer ce tour depuis
// elle, seul tour où le livre crédite l'ordre ; sans zone (poireau suiveur), à la meilleure distance comme avant. Moi en (5,5), 3 PM (zone :
// losange de rayon 3), pistolet 20 à 25, portée 1 à 6, 4 PT : un tir. Le poireau désigné #2, en (14,5) sous un bouclier absolu de 10, est
// touchable de (8,5) (12,5 par tir) ; l'invocation de soutien #3, en (20,5), vaut plus à la meilleure distance (22,5) mais aucune case de la
// zone n'est à 6 cases d'elle. Sans zone : l'objectif vise #3 ; avec la zone : #2, et #3 seul ne vaut rien ce tour (aucun objectif).
const { ReachableCells, cellKey } = await import("../dist/Classes/Context/ReachableCells.js")
test("fiche 327: with the reachable zone, the shot of the objective is what I can hit this turn: the touchable leek before a summon out of reach", () => {
	globalThis.Bulb = class Bulb {}
	try {
		const world = shotWorld({ tp: 4, weapons: [gun()], enemies: [[14, 5, { absoluteShield: 10 }], [20, 5]] })
		const summon = Object.setPrototypeOf(world.foes[1], Bulb.prototype)
		const zone = new Map()
		for (let x = 2; x <= 8; x++) for (let y = 2; y <= 8; y++) {
			const cost = Math.abs(x - 5) + Math.abs(y - 5)
			if (cost <= 3) zone.set(cellKey(x, y), { cell: Field.cellFromXY(x, y), cost, x, y })
		}
		const reach = new ReachableCells(world.me.id, world.me.cell, 3, 1, zone, false)
		const objective = (others, zoneOf) => followerObjective(world.me, [], world.foes[0], objectiveOf(HEALER), true, undefined, others, zoneOf)
		const far = objective([summon], undefined)
		assert.equal(far?.target.id, 3, "at the best distance: the summon")
		near(far.value, 22.5, "the summon at the best distance")
		const now = objective([summon], reach)
		assert.equal(now?.target.id, 2, "this turn: the touchable leek")
		near(now.value, 12.5, "the leek through its shield")
		const ordered = followerObjective(world.me, [], summon, objectiveOf(HEALER), true, undefined, [], reach)
		assert.equal(ordered, null, "the summon alone, out of reach this turn: no objective")
	} finally {
		delete globalThis.Bulb
	}
})

// ---- Tour de Poireautecteur, suiveur de Kassbi -----------------------------------------------------------------------------------------

const ORDERS = "kassbi-orders-1"
/** Bandage de Poireautecteur (`chip/get-all` : soin 23 à 28, 2 PT, recharge 1) ; portée 0 à 4 ici. */
const bandage = () => ({ id: 3, name: "bandage", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: false, features: [feature(2, 23, 28)] })

/**
 * Poireautecteur (#1, poids de soigneur) en `at`, suiveur de Kassbi (#0, `life` / 300 PV) en `kassbiAt` ; un ennemi (#2) en `enemyAt`, de
 * bouclier absolu `shield` (l'arme du monde fait 20 à 25). L'ordre de Kassbi (cible #2) est dans la boîte de Poireautecteur.
 */
function followerWorld({ at = [10, 5], kassbiAt = [25, 5], enemyAt = [0, 5], life = 100, shield = 0, tp = 10 }) {
	orders.resetTeamOrders()
	profiles.resetTeamProfiles()
	support.resetAllyTp()
	support.resetPlannedDamage()
	resetBookCache()
	const ally = { id: 0, name: "Kassbi", life, maxLife: 300, tp: 10, mp: 6, weapons: [], chips: [], effects: [], launchedEffects: [] }
	const world = makeTurnWorld({ turnNumber: 4, meName: "Poireautecteur", ally, allyAt: kassbiAt, enemyAt })
	const me = world.me
	me.tp = tp
	me.mp = 4
	me.cell.entity = null
	me.cell.empty = true
	me.cell = world.cell(...at)
	me.cell.entity = me
	me.cell.empty = false
	if (shield > 0) Object.assign(world.enemy, { absoluteShield: shield, effects: [{ type: 3, value: shield, turns: 3 }] })
	me.chips = [bandage()]
	me.canUseChip = (chip, target) => chip.currentCooldown === 0 && chip.cost <= me.tp &&
		Math.abs(me.cell.x - target.cell.x) + Math.abs(me.cell.y - target.cell.y) <= chip.maxRange
	me.useChip = (chip, target) => {
		world.actions.push(`${chip.name}:${target.id}`)
		me.tp -= chip.cost
		chip.currentCooldown = chip.cooldown
		target.life = Math.min(target.maxLife, target.life + 25)
		return 1
	}
	return world
}
const playFollower = (world, inbox = [teamMessage(0, [ORDERS, 4, 0, world.enemy.id])]) =>
	withNetwork({ inbox: () => inbox }, () => captureLines(poireautecteur.turn))
const objectiveLine = (lines, id = 1) => lines.find((line) => line.startsWith(`[Team] objective #${id}: `)) ?? assert.fail(lines.join("\n"))

// Kassbi blessé (100 / 300) à 15 cases à l'est, hors d'atteinte du bandage (portée 4 + 4 PM) ; l'ennemi à 10 cases à l'ouest, sous un bouclier
// absolu de 30 que ni ses tirs (20 à 25) n'entament. Avant : la marche visait la zone la plus proche, celle de tir (4 pas à l'ouest), au lieu de
// la zone de soutien (7 pas à l'est). Après : objectif bandage (2 x 25,5 = 51), la marche du tour joué vise la zone de soutien : il va vers Kassbi.
test("fiche 312: Kassbi wounded beyond reach, the enemy shielded beyond each shot: Poireautecteur's objective is the bandage, it walks to Kassbi", () => {
	const world = followerWorld({ shield: 30 })
	const lines = playFollower(world)
	assert.equal(objectiveLine(lines), "[Team] objective #1: heal:bandage #0 value 51.0")
	assert.ok(world.me.cell.x > 10, `it walks east, toward Kassbi: ${world.me.cell.x},${world.me.cell.y}\n${lines.join("\n")}`)
	assert.ok(!world.actions.includes("shoot"), world.actions.join(","))
})

// Garde : sans ordre de Kassbi dans sa boîte (ni sur son tableau), pas d'objectif ; le profil seul joue. Fiche 312 : il n'allait pas vers Kassbi
// (zone la plus proche, celle de tir). Réécrit par la fiche 137, qui change ce comportement : le profil seul pèse chaque zone par ce qu'elle
// rapporte ; sous le bouclier de 30, les tirs ne valent rien (0), le bandage 51 : sans ordre aussi, il va vers Kassbi.
test("fiche 312 guard, fiche 137: no order from Kassbi, no objective: the profile alone weighs the zones, it walks toward Kassbi", () => {
	const world = followerWorld({ shield: 30 })
	const lines = playFollower(world, [])
	assert.equal(objectiveLine(lines), "[Team] objective #1: none (no order)")
	assert.ok(lines.includes("[Book] walk zones: fire>#2 0.0 at 4, heal:bandage>#0 51.0 at 11"), lines.join("\n"))
	assert.ok(world.me.cell.x > 10, `it walks east, toward Kassbi: ${world.me.cell.x},${world.me.cell.y}\n${lines.join("\n")}`)
})

// Garde : l'ennemi touchable, le tir garde sa valeur. Kassbi blessé de 20 PV à portée ; l'ennemi à 5 cases sans bouclier : deux tirs de 22,5 (45)
// valent plus que le bandage (2 x 20 = 40) : objectif tir sur #2. L'ordre se combine, il n'impose rien : l'étape à deux tirs gagne 0,5 x 45 au
// tour joué (`ORDER.suivi`), le livre la compare au bandage + un tir (lui aussi crédité de son tir) ; Poireautecteur tire, avec ou sans ordre.
const firstStepScore = (lines, combo) => {
	const beam = lines.find((line) => line.startsWith("[Book] beam ") && new RegExp(`^\\[Book\\] beam [\\d.]+: \\[\\d+>\\d+ ${combo} dmg`).test(line))
	return Number(/^\[Book\] beam [\d.]+: \[[^\]]* s (-?[\d.]+)\]/.exec(beam ?? assert.fail(lines.join("\n")))[1])
}
test("fiche 312 guard: the enemy can be hit, the shot keeps its value: the objective is the shot, Poireautecteur fires", () => {
	const scores = []
	for (const ordered of [true, false]) {
		const world = followerWorld({ at: [5, 5], kassbiAt: [5, 7], enemyAt: [10, 5], life: 280, tp: 8 })
		const lines = ordered ? playFollower(world) : playFollower(world, [])
		assert.equal(objectiveLine(lines), ordered ? "[Team] objective #1: attack #2 value 45.0" : "[Team] objective #1: none (no order)")
		assert.ok(world.actions.includes("shoot"), `${ordered}: ${world.actions.join(",")}`)
		scores.push(firstStepScore(lines, "machine_gun\\+machine_gun"))
	}
	assert.ok(Math.abs(scores[0] - scores[1] - 0.5 * 45) < 0.1, `the two shots gain half their 45 with the order: ${scores.join(" vs ")}`)
})

// Garde : Kassbi chef (seul ou avec Poireautecteur blessé) n'a pas d'objectif : son tour est celui d'avant.
test("fiche 312 guard: Kassbi leads, alone or with a wounded follower: no objective in his turn", () => {
	for (const ally of [null, { id: 4, name: "Poireautecteur", life: 100, maxLife: 300, weapons: [], chips: [], effects: [], launchedEffects: [] }]) {
		orders.resetTeamOrders()
		resetBookCache()
		const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally })
		world.me.chips = [bandage()]
		const lines = withNetwork({}, () => captureLines(kassbi.turn))
		assert.ok(!lines.some((line) => line.startsWith("[Team] objective")), lines.filter((line) => line.startsWith("[Team]")).join("\n"))
		assert.ok(world.actions.includes("shoot"), world.actions.join(","))
	}
})
