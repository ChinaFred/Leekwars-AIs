import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld, withNetwork } from "./helpers/turn-world.mjs"

// Fiche 213 : le camp de chaque entité est celui du jeu (`Entity.side`, getSide). Moteur (leek-wars-generator, relu le 30 novembre
// 2026) : `State.addEntity` donne en battle royale une équipe à chaque poireau (`team = teams.size()`), `State.createSummon` donne à une
// invocation celle de son invocateur ; `isAlly`, `getAllies`, `getEnemies` et `Network.sendAll` comparent ces équipes (`getSide`).
// Monde de battle royale : Kassbi (#1, éleveur 1, camp 0), Poireautecteur (#4, éleveur 1, camp 1) et un inconnu (#2, éleveur 2, camp 2).

installGlobals()
globalThis.Effect = { DAMAGE: 1, HEAL: 2, ABSOLUTE_SHIELD: 3, RELATIVE_SHIELD: 4, POISON: 5, BUFF_STRENGTH: 6, BUFF_MP: 7 }
const { EnemyMemory } = await import("../dist/Classes/Context/EnemyMemory.js")
const { shieldReadingOf } = await import("../dist/Classes/Plannification/BookPlanner.js")
const kassbi = await import("../dist/Main/Kassbi_Book.js")
const orders = await import("../dist/Team/TeamOrders.js")
const plans = await import("../dist/Team/TeamPlans.js")
const profiles = await import("../dist/Team/TeamProfiles.js")
const channel = await import("../dist/Team/TeamChannel.js")
const { electLeader, teamMembers } = await import("../dist/Team/TeamRoles.js")

function makeGrid(width, height) {
	const cells = new Map()
	for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) {
		cells.set(`${x},${y}`, { id: y * width + x, x, y, empty: true, obstacle: false, entity: null })
	}
	globalThis.Field = { cellFromXY: (x, y) => cells.get(`${x},${y}`) ?? null, lineOfSight: () => true }
	return {
		place(entity, x, y) {
			const cell = cells.get(`${x},${y}`)
			cell.entity = entity
			cell.empty = false
			entity.cell = cell
			return entity
		}
	}
}

const entity = (id, side, extra = {}) => ({
	id, name: `e${id}`, level: 10, life: 100, maxLife: 100, mp: 0, tp: 10, cell: null, strength: 0, weapon: null, weapons: [], chips: [],
	effects: [], launchedEffects: [], side, ...extra
})

// Capsaïcine (chip/get-all) : dégâts multipliés par le nombre de cibles (modificateur 2), cibles 25 = ennemis du lanceur, invocations ou
// non ; portée 0, cercle 2 ; poison non multiplié.
const capsaicin = () => ({ id: 445, name: "capsaicin", cost: 6, cooldown: 3, currentCooldown: 0, minRange: 0, maxRange: 0, needsLos: false, area: 5,
	features: [{ type: 1, minValue: 22, maxValue: 28, turns: 0, targets: 25, modifiers: 2 }, { type: 5, minValue: 10, maxValue: 14, turns: 2, targets: 25, modifiers: 0 }] })

// Le camp est lu une fois par entité et par combat (`sideOf`, mémorisé par identifiant) : chaque monde a ses identifiants.
let nextId = 100
const ids = (n) => Array.from({ length: n }, () => nextId++)

/** Danger sur moi (10,10) de la capsaïcine du tireur en (8,10), avec un non armé en (9,9) dans son cercle ; camps donnés. */
function capsaicinDanger({ me, shooter, other }) {
	const grid = makeGrid(21, 21)
	const memory = new EnemyMemory()
	const [meId, shooterId, otherId] = ids(3)
	const mine = grid.place(entity(meId, me), 10, 10)
	const p = grid.place(entity(shooterId, shooter, { chips: [capsaicin()] }), 8, 10)
	const o = grid.place(entity(otherId, other), 9, 9)
	memory.identify(p, 1)
	memory.identify(o, 1)
	memory.updateReachable(mine, [], [p, o], 1)
	memory.updateThreatMap(mine, [p, o], 1, [], [mine])
	return memory.getThreatMap().dangerAt(mine.cell)
}

test("battle royale: an enemy's multiplied item counts another enemy as its enemy, not as its ally", () => {
	// Case visée = sa case, à 2 de moi (× 0,6) ; dégâts 25 × (1 + entités retenues), poison 12 non multiplié.
	const danger = capsaicinDanger({ me: 0, shooter: 1, other: 2 })
	assert.ok(Math.abs(danger - (0.6 * 25 * 2 + 0.6 * 12)) < 1e-9, `${danger} : moi et l'autre ennemi du tireur ; avant : 22,2 (compté allié du tireur)`)
})

test("guard, two sides: the other enemy is the shooter's ally and its targets 25 leave it out (unchanged)", () => {
	const danger = capsaicinDanger({ me: 0, shooter: 1, other: 1 })
	assert.ok(Math.abs(danger - (0.6 * 25 + 0.6 * 12)) < 1e-9, `${danger}`)
	const unread = capsaicinDanger({ me: undefined, shooter: undefined, other: undefined })
	assert.ok(Math.abs(unread - (0.6 * 25 + 0.6 * 12)) < 1e-9, `camp illisible (objets factices) : deux camps, ${unread}`)
})

// Bouclier posé sur l'ennemi #2 par un autre lanceur vivant #5 (fiche 118 : relancé par lui dès qu'il est prêt). Moteur `Attack.filterTarget` :
// une feature « alliés » ne touche que le camp du lanceur. En battle royale, #5 n'est pas du camp de #2 : il ne la relance pas sur lui.
test("battle royale: a shield cast on an enemy by an enemy of another side is not relaunched on it", () => {
	const helmet = (caster) => ({ id: 21, name: "helmet", cost: 3, cooldown: 3, currentCooldown: 0, minRange: 0, maxRange: 6, needsLos: false, launchType: 7,
		maxUses: -1, area: 1, features: [{ type: 3, minValue: 15, maxValue: 15, turns: 2, targets: 30, modifiers: 0 }],
		currentCooldownOf: (who) => who === caster ? 2 : 0 })
	const reading = (targetSide, casterSide) => {
		const [targetId, casterId] = ids(2)
		const target = { id: targetId, life: 100, tp: 10, resistance: 0, agility: 0, summoned: false, absoluteShield: 15, relativeShield: 0, chips: [], side: targetSide }
		const caster = { id: casterId, tp: 10, resistance: 0, agility: 0, summoned: false, side: casterSide }
		const effects = [{ type: 3, value: 15, turns: 1, caster, item: helmet(caster) }]
		return shieldReadingOf(target, effects, new Set([targetId, casterId])).casts.map((cast) => cast.item)
	}
	assert.deepEqual(reading(1, 2), [], "camps différents : aucune relance ; avant : [21]")
	assert.deepEqual(reading(1, 1), [21], "même camp : relancée (inchangé)")
	assert.deepEqual(reading(undefined, undefined), [21], "camps illisibles : relancée (inchangé)")
})

function resetTeam() {
	orders.resetTeamOrders()
	plans.resetTeamPlans()
	profiles.resetTeamProfiles()
	channel.resetTeamMessages()
}

/** Tour de Kassbi (#1, éleveur 1) avec Poireautecteur (#4, éleveur 1) ; `royale` : Poireautecteur est un ennemi (jeu : `getAllies` par camp). */
function kassbiTurn(royale) {
	resetTeam()
	const poireautecteur = { id: 4, name: "Poireautecteur", farmerID: 1, side: royale ? 1 : 0, level: 10, life: 300, maxLife: 300, mp: 3, tp: 10,
		strength: 0, agility: 0, wisdom: 0, science: 0, magic: 0, resistance: 0, weapon: null, weapons: [], chips: [], effects: [], launchedEffects: [], summoned: false }
	const world = makeTurnWorld({ turnNumber: 3, meName: "Kassbi", ally: royale ? null : poireautecteur, allyAt: [2, 5] })
	world.me.farmerID = 1
	world.me.side = 0
	world.enemy.farmerID = 2
	world.enemy.side = royale ? 2 : 1
	if (royale) {
		const cell = world.cell(2, 5)
		cell.entity = poireautecteur
		cell.empty = false
		poireautecteur.cell = cell
		const enemies = [world.enemy, poireautecteur]
		Object.assign(globalThis.Fight, { getEnemies: () => enemies, getAliveEnemies: () => enemies.filter((e) => e.life > 0) })
	}
	const sent = []
	const lines = withNetwork({ onSend: (type, params) => { sent.push(params[0]) } }, () => captureLines(kassbi.turn))
	return { sent, lines, leader: electLeader(teamMembers()) }
}

test("battle royale: two leeks of the same farmer are enemies: no team message, no plan, Kassbi leads alone", () => {
	const { sent, lines, leader } = kassbiTurn(true)
	assert.deepEqual(sent, [], "aucun envoi")
	assert.equal(leader, 1, "Kassbi est son propre chef")
	assert.ok(!lines.some((text) => text.startsWith("[Team] plan")), "aucun plan d'allié")
})

test("guard, farmer fight: Kassbi and Poireautecteur on one side still announce the profile and send the orders", () => {
	const { sent, leader } = kassbiTurn(false)
	assert.deepEqual(sent, ["kassbi-profile-1", "kassbi-orders-1"])
	assert.equal(leader, 1)
})
