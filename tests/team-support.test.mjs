import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld, teamMessage, withNetwork } from "./helpers/turn-world.mjs"

installGlobals()
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const profiles = await import("../dist/Team/TeamProfiles.js")
const support = await import("../dist/Classes/Plannification/AllySupport.js")
const { playBookTurn } = await import("../dist/Brain/BookTurn.js")
const orders = await import("../dist/Team/TeamOrders.js")
const bulbTurn = await import("../dist/Team/BulbTurn.js")
const kassbi = await import("../dist/Main/Kassbi_Book.js")
const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
const { BULB_BEHAVIOR, BULB_SURVIVAL } = await import("../dist/Classes/Plannification/BookSummonValue.js")
const subordinate = await import("../dist/Main/GrosPoivreau_Book.js")
const { DAMAGE_SHARE, FULL_SERVICE } = await import("../dist/Classes/Context/AidShare.js")
const { TURN_WEIGHTS } = await import("../dist/Classes/Plannification/BeamTypes.js")

const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/** Puce de soin (effet HEAL = 2 dans `installGlobals`) : 30 PV en moyenne, portée 0 à 4. */
const healChip = (overrides = {}) => ({
	id: 300, name: "bandage", cost: 3, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: false,
	features: [{ type: 2, minValue: 25, maxValue: 35, turns: 0 }], ...overrides
})

/** Donne à `me` la puce de soin, avec `canUseChip` (PT, recharge, portée) et `useChip` (+30 PV, action `heal:#id`). */
function giveHeal(world, chip = healChip()) {
	const me = world.me
	me.chips = [...me.chips, chip]
	me.canUseChip = (candidate, target) => candidate.currentCooldown === 0 && candidate.cost <= me.tp &&
		distance(me.cell, target.cell) >= candidate.minRange && distance(me.cell, target.cell) <= candidate.maxRange
	me.useChip = (candidate, target) => {
		world.actions.push(`heal:${target.id}`)
		me.tp -= candidate.cost
		candidate.currentCooldown = candidate.cooldown
		target.life = Math.min(target.maxLife, target.life + 30)
		return 1
	}
	return chip
}

const leek = (id, name, life, maxLife = 300) => ({ id, name, life, maxLife, weapons: [], chips: [], effects: [], launchedEffects: [] })

const bulbWorld = (options = {}) => {
	const world = makeTurnWorld({ turnNumber: 2, meName: "Bulb", ally: leek(0, "Kassbi", 300), allyAt: [5, 7], ...options })
	world.me.summoned = true
	world.me.id = 9
	world.me.maxLife = 100
	world.me.life = 100
	return world
}

/** Profil kamikaze des bulbes (`Main/Kassbi_Book.ts`) : soin des poireaux à 1, jamais de soin personnel. */
const KAMIKAZE = { attack: 1, kill: 0.5, defense: 0, shield: 0, selfHeal: 0, allyHeal: 1, allyBoost: 1, progress: 1.25, survival: 0 }

// Les bulbes jouent le livre : soigner un poireau, se soigner ou frapper se décide par le score de leurs poids.
test("bulb: its plan heals a wounded allied leek when the heal is worth more than the shot it costs", () => {
	orders.resetTeamOrders()
	const world = bulbWorld({ ally: leek(0, "Kassbi", 100) })
	giveHeal(world)
	bulbTurn.playBulbTurn(new LeekProfile(KAMIKAZE))
	assert.deepEqual(world.actions, ["heal:0", "shoot"])
	assert.equal(world.ally.life, 130)
})

test("bulb: the kamikaze profile never heals itself; a profile with a self-heal weight does", () => {
	for (const [weights, expected] of [[KAMIKAZE, ["shoot", "shoot"]], [{ ...KAMIKAZE, selfHeal: 1 }, ["heal:9", "shoot"]]]) {
		orders.resetTeamOrders()
		const world = bulbWorld()
		world.me.life = 30
		giveHeal(world)
		bulbTurn.playBulbTurn(new LeekProfile(weights))
		assert.deepEqual(world.actions, expected, `selfHeal ${weights.selfHeal}`)
	}
})

test("bulb: its plan walks within reach of a wounded leek to heal it and still shoots", () => {
	orders.resetTeamOrders()
	const world = bulbWorld({ ally: leek(0, "Kassbi", 100), allyAt: [5, 0] })
	giveHeal(world)
	bulbTurn.playBulbTurn(new LeekProfile(KAMIKAZE))
	assert.equal(world.actions[0], "move")
	assert.ok(world.actions.includes("heal:0"), world.actions.join(","))
	assert.equal(world.ally.life, 130)
})

// Le soin d'un poireau allié est une option du livre (tour 1), notée par le même score que les tirs et que mon propre soin.
const chosenLine = (lines) => lines.find((text) => text.startsWith("[Book] chosen")) ?? ""

// Part de la perte selon l'écart (8 décembre 2026, `LossShare.ts`, réécrit) : dans les mondes de ce fichier, moi en (5,5) à 5 cases de l'ennemi
// (10,5), l'allié en (5,7) à 7 cases : je suis 2 cases devant lui. Chaque plan commence maintenant par un pas en (4,5), à portée 6 de mon arme
// et encore à portée du soin et du boost (3 cases de l'allié) : même exposition (3 PV), mêmes lancers, écart −1 au lieu de −2, perte attendue
// 0,8 au lieu de 1,1 (avant : part moyenne à deux, la même sur les deux cases, donc aucun pas). Les lancers et leur ordre sont inchangés.
// Part devant seule (même jour, réécrit : facteur 1 dès l'écart −1, 1,064 à −2) : le même pas reste joué, perte attendue 1,1 en (4,5) contre 1,2
// en (5,5) ; les quatre attentes de d585a70 tiennent, tracées (celles de Master, sans le pas, ne reviennent pas).
test("leader: the plan heals a wounded allied leek when its PT pay for both the heal and the shots", () => {
	orders.resetTeamOrders()
	const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally: leek(4, "Sub", 100), allyAt: [5, 7] })
	giveHeal(world, healChip({ cost: 2 }))
	const lines = captureLines(kassbi.turn)
	assert.deepEqual(world.actions, ["move", "heal:4", "shoot", "shoot"])
	assert.equal(world.ally.life, 130)
	assert.match(chosenLine(lines), /ally heal:bandage>#4 30\.0/)
})

// Pas de seuil d'urgence : à 100/300, un soin (0,5 x 30) ne vaut pas le tir qu'il coûterait (22,5) : le plan garde ses deux tirs.
test("leader: the plan keeps its shots when the heal would cost one of them, whatever the ally's life", () => {
	orders.resetTeamOrders()
	const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally: leek(4, "Sub", 100), allyAt: [5, 7] })
	giveHeal(world)
	kassbi.turn()
	assert.deepEqual(world.actions, ["move", "shoot", "shoot"])
})

test("leader: with no shot possible this turn, the plan heals the ally", () => {
	orders.resetTeamOrders()
	const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally: leek(4, "Sub", 100), allyAt: [5, 7], enemyAt: [25, 5] })
	giveHeal(world)
	kassbi.turn()
	assert.ok(world.actions.includes("heal:4"), world.actions.join(","))
	assert.ok(!world.actions.includes("shoot"))
})

// Un tour 1 fait du seul soutien d'un allié, lancé sans bouger, est exécuté : il n'est pas jeté comme « ne fait rien ».
test("bulb: a plan made of the leader's heal alone, cast without moving, is played and not dropped", () => {
	orders.resetTeamOrders()
	const world = bulbWorld({ ally: leek(0, "Kassbi", 210, 564), allyAt: [5, 7], enemyAt: [25, 5] })
	world.me.mp = 0
	giveHeal(world)
	const lines = captureLines(() => bulbTurn.playBulbTurn(new LeekProfile(BULB_WEIGHTS)))
	assert.deepEqual(world.actions, ["heal:0"])
	assert.ok(!lines.some((text) => text.includes("best sequence does nothing")), lines.join("\n"))
})

test("leek: with no MP and no shot in reach, the plan still heals the allied leek", () => {
	orders.resetTeamOrders()
	const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally: leek(4, "Sub", 100), allyAt: [5, 7], enemyAt: [25, 5] })
	world.me.mp = 0
	giveHeal(world)
	kassbi.turn()
	assert.deepEqual(world.actions, ["heal:4"])
})

test("follower: the plan heals the wounded leader", () => {
	orders.resetTeamOrders()
	const world = makeTurnWorld({ turnNumber: 4, ally: leek(0, "Kassbi", 100), allyAt: [5, 7] })
	giveHeal(world, healChip({ cost: 2 }))
	subordinate.turn()
	assert.deepEqual(world.actions, ["move", "heal:0", "shoot", "shoot"])
})

test("leek: an allied bulb is not a patient of the plan", () => {
	orders.resetTeamOrders()
	const bulb = { ...leek(7, "puny_bulb", 20, 100), summoned: true }
	const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally: bulb, allyAt: [5, 7] })
	giveHeal(world, healChip({ cost: 2 }))
	kassbi.turn()
	assert.deepEqual(world.actions, ["shoot", "shoot"])
})

// Boost d'un poireau allié : option du livre au tour 1, créditée par le gain de dégâts estimé de l'allié (`AllySupport.ts`).
const strengthChip = (overrides = {}) => ({
	id: 310, name: "protein", cost: 3, cooldown: 3, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: false,
	features: [{ type: 6, minValue: 80, maxValue: 80, turns: 3 }], ...overrides
})
const bigGun = { id: 91, name: "big gun", cost: 5, minRange: 1, maxRange: 7, needsLos: false, maxUses: 2, features: [{ type: 1, minValue: 50, maxValue: 50 }] }
const armedLeek = (id, name) => ({ ...leek(id, name, 300), tp: 10, mp: 3, strength: 100, agility: 0, weapons: [bigGun], weapon: bigGun })
const near = (actual, expected, message = "") => assert.ok(Math.abs(actual - expected) < 1e-9, `${message} ${actual} != ${expected}`)
const LEEK_CASTER = { bulb: false }
const BULB_CASTER = { bulb: true }
const strengthBoost = (turns, gain = 80) => [{ chip: strengthChip(), stat: "strength", gain, turns, cost: 3 }]

/**
 * L'allié Sub (#4) en (5,7) et un ennemi de 3 PM en `enemyAt`, sans monde de tour : `Fight` donne le tour et les ennemis vivants.
 * Par défaut l'ennemi est en (10,5), à 7 cases : le gros canon de Sub (portée 7) le touche dès son prochain tour (contact).
 */
function boostScene(enemyAt = [10, 5], turn = 5) {
	support.resetAllyTp()
	support.resetPlannedDamage()
	const ally = { ...armedLeek(4, "Sub"), cell: { id: 1, x: 5, y: 7 } }
	const enemy = { id: 2, name: "enemy", life: 300, mp: 3, cell: { id: 2, x: enemyAt[0], y: enemyAt[1] } }
	globalThis.Fight = { turn, getAliveEnemies: () => [enemy] }
	// 2 tirs de 50 x (1 + force/100) : 200 à 100 de force, 280 à 180 : un tour de tir de Sub gagne 80 avec +80 de force.
	const turnGain = support.allyTurnDamage(ally, 180, 10, 0) - support.allyTurnDamage(ally, 100, 10, 0)
	return { ally, turnGain }
}

// Fiche 109 (réécrit) : avant, la valeur était le gain d'un tour de l'allié à tous ses PT x (durée - 1) : 160 pour une durée de 3, 0 pour
// une durée de 1. Sans dégâts prévus connus de l'allié (un autre poireau : son plan est dans son module), c'est le modèle de contact.
test("ally boost value: without planned damage, the ally's extra damage per turn (best item, its PT) on each covered turn, at the usage rate", () => {
	const { ally, turnGain } = boostScene()
	assert.equal(support.allyTurnDamage(ally, 100, 10, 0), 200)
	assert.equal(turnGain, 80)
	// Protéine de 3 tours, allié au contact : ses 3 tours suivants couverts, chacun au taux d'usage mesuré (0,33).
	near(support.allyBoostValue(ally, strengthBoost(3), LEEK_CASTER), 3 * BULB_BEHAVIOR.boost * 80)
	assert.equal(support.allyBoostValue({ ...ally, effects: [{ type: 6, turns: 1, value: 50 }] }, strengthBoost(3), LEEK_CASTER), 0, "already boosted")
	assert.ok(support.allyBoostValue(ally, strengthBoost(1), LEEK_CASTER) > 0, "a duration of 1 covers the ally's next turn")
})

// Fiche 109, test D. Le moteur retire un effet au début du tour de son LANCEUR : lancé sur un autre, il couvre `durée` tours de la cible
// (avant : durée - 1). Sans dégâts prévus : premier tir possible au tour s = max(1, ceil((distance - portée max) / (ses PM + PM ennemis)))
// (modèle de contact du livre, l'allié n'a pas encore bougé), puis le taux d'usage du boost (0,33) ; un bulbe lanceur : chaque tour couvert
// pondéré par sa survie (le moteur retire les effets d'un lanceur mort).
test("ally boost gain, contact model: every covered turn where the ally can shoot, at the usage rate; a bulb's boost weighted by its survival", () => {
	const { ally, turnGain } = boostScene()
	const one = support.allyBoostGain(ally, strengthBoost(1), LEEK_CASTER)
	near(one, BULB_BEHAVIOR.boost * turnGain, "duration 1: one turn of the ally covered (0 before)")
	near(support.allyBoostGain(ally, strengthBoost(2), LEEK_CASTER), 2 * one, "duration 2: two turns (one before)")
	near(support.allyBoostGain(ally, strengthBoost(2), BULB_CASTER), one * (BULB_SURVIVAL[1] + BULB_SURVIVAL[2]), "a bulb caster: survival after 1 and 2 turns")
	// Ennemi à 15 cases (portée 7, 3 + 3 PM) : premier tir au 2e tour de l'allié ; à 27 cases, au 4e.
	const middle = boostScene([18, 5]).ally
	near(support.allyBoostGain(middle, strengthBoost(2), LEEK_CASTER), one, "contact at its 2nd turn: only that turn")
	const far = boostScene([30, 5]).ally
	assert.equal(support.allyBoostGain(far, strengthBoost(2), LEEK_CASTER), 0, "no shot possible while the boost lasts")
	near(support.allyBoostGain(far, strengthBoost(4), LEEK_CASTER), one, "contact at its 4th turn, the last covered")
})

// Fiche 109. Le plan de l'allié calculé dans ce module ce tour (le chef, pour ses bulbes) donne les dégâts de ses tours simulés suivants
// et la force qui les a donnés : un tour couvert vaut dégâts prévus x gain / (100 + force). Si cette force comprend déjà le boost (la
// protéine du bulbe simulée dans l'enchaînement du chef), la même formule donne le même gain. Au-delà de ses tours simulés : le contact.
test("ally boost value, planned damage: each covered turn is worth its planned damage x gain / (100 + strength); beyond, the contact model", () => {
	const { ally, turnGain } = boostScene()
	const contact = BULB_BEHAVIOR.boost * turnGain
	support.notePlannedDamage(4, [{ damage: 0, strength: 100 }, { damage: 0, strength: 100 }])
	assert.equal(support.allyBoostValue(ally, strengthBoost(2), LEEK_CASTER), 0, "it plans no damage: nothing, even at contact")
	support.notePlannedDamage(4, [{ damage: 200, strength: 100 }])
	near(support.allyBoostValue(ally, strengthBoost(2), LEEK_CASTER), 200 * 80 / 200 + contact, "planned next turn, contact model after")
	near(support.allyBoostValue(ally, strengthBoost(2), BULB_CASTER), BULB_SURVIVAL[1] * 80 + BULB_SURVIVAL[2] * contact)
	support.notePlannedDamage(4, [{ damage: 280, strength: 180 }, { damage: 0, strength: 100 }])
	near(support.allyBoostValue(ally, strengthBoost(2), LEEK_CASTER), 80, "boost already in the planned strength: same gain")
	globalThis.Fight.turn++
	near(support.allyBoostValue(ally, strengthBoost(2), LEEK_CASTER), 2 * contact, "a plan of another turn is not read")
})

// Fiche 321. Au faisceau (`weighted`), le tour couvert t d'un boost lancé à mon tour simulé k compte au poids de son tour relatif au lancer,
// TURN_WEIGHTS[min(k + t − 1, 2)] / TURN_WEIGHTS[k] (la règle de l'invocation et de la protection) : un même tour couvert pèse pareil, le boost
// lancé maintenant ou à mon tour suivant. Sans tir prévu à son 1er tour couvert, le lancer au tour suivant vaut plus. Avant : chaque tour à 1, le
// boost posé en avance valait plus. Objectif d'un suiveur (sans `weighted`) : chaque tour à 1.
test("fiche 321: at the beam, the covered turn t of a boost cast at my simulated turn k weighs TURN_WEIGHTS[min(k + t - 1, 2)] / TURN_WEIGHTS[k]", () => {
	const { ally } = boostScene()
	// Aucun tir prévu à son prochain tour, 200 aux deux suivants : +80 de force y gagne 80 par tour.
	const planned = [{ damage: 0, strength: 100 }, { damage: 200, strength: 100 }, { damage: 200, strength: 100 }]
	near(support.allyBoostGain(ally, strengthBoost(2), LEEK_CASTER, planned, true), 80, "without weight (follower objective): each covered turn at 1")
	const now = support.allyBoostGain(ally, strengthBoost(2), LEEK_CASTER, planned, true, FULL_SERVICE, 0, true)
	near(now, TURN_WEIGHTS[1] / TURN_WEIGHTS[0] * 80, "cast now: its 2nd covered turn at 0.6")
	const next = support.allyBoostGain(ally, strengthBoost(2), LEEK_CASTER, planned, true, FULL_SERVICE, 1, true)
	near(next, 80 + TURN_WEIGHTS[2] / TURN_WEIGHTS[1] * 80, "cast at my next turn: its turns 2 and 3")
	// Dans l'enchaînement (étape du tour k pesée par TURN_WEIGHTS[k]) : son 2e tour pèse pareil, lancé maintenant ou au tour suivant.
	near(TURN_WEIGHTS[0] * now, TURN_WEIGHTS[1] * 80, "the same covered turn")
	assert.ok(TURN_WEIGHTS[1] * next > TURN_WEIGHTS[0] * now, `deferred ${TURN_WEIGHTS[1] * next} > now ${TURN_WEIGHTS[0] * now}`)
	near(support.allyBoostGain(ally, strengthBoost(2), BULB_CASTER, planned, true, FULL_SERVICE, 0, true), BULB_SURVIVAL[2] * TURN_WEIGHTS[1] * 80,
		"a bulb caster: its survival, times the weight")
})

// Fiche 311. Un tour où l'allié comptait se lancer lui-même un boost de la caractéristique que le mien donne (`PlannedTurn.cast`) : le mien bloque
// le sien (`bestReadyBoost`) et lui épargne son coût, au prix moyen d'un PT de ce tour (dégâts prévus ÷ ses PT × coût de SA puce). Avant (fiche
// 308) : 0. Pas de tir prévu : 0. Une seule règle pour force, PT et agilité ; une autre caractéristique lancée n'épargne rien.
test("fiche 311: a boost the ally planned to cast itself that turn is worth the PT it saves: planned damage / its PT x its chip cost", () => {
	const { ally } = boostScene()
	const cast = (stat, cost) => ({ own: [stat], cast: [{ stat, cost }] })
	support.notePlannedDamage(4, [{ damage: 200, strength: 180, tp: 10, ...cast("strength", 4) }, { damage: 0, strength: 100 }])
	near(support.allyBoostValue(ally, strengthBoost(2), LEEK_CASTER), 200 / 10 * 4, "its own chip costs 4 PT (mine 3): 4 PT saved")
	near(support.allyBoostValue(ally, strengthBoost(2), BULB_CASTER), BULB_SURVIVAL[1] * 80, "a bulb caster: weighted by its survival")
	support.notePlannedDamage(4, [{ damage: 200, strength: 180, tp: 8, ...cast("strength", 4) }, { damage: 0, strength: 100 }])
	near(support.allyBoostValue(ally, strengthBoost(2), LEEK_CASTER), 100, "the PT of that turn")
	support.notePlannedDamage(4, [{ damage: 0, strength: 180, tp: 10, ...cast("strength", 4) }, { damage: 0, strength: 100 }])
	assert.equal(support.allyBoostValue(ally, strengthBoost(2), LEEK_CASTER), 0, "no shot planned: nothing saved")
	support.notePlannedDamage(4, [{ damage: 200, strength: 180, tp: 10, ...cast("agility", 4) }, { damage: 0, strength: 100 }])
	near(support.allyBoostValue(ally, strengthBoost(2), LEEK_CASTER), 200 * 80 / 280, "another stat cast: my strength counts, no PT saved")
	const tpBoost = [{ chip: strengthChip(), stat: "tp", gain: 2, turns: 1, cost: 4 }]
	support.notePlannedDamage(4, [{ damage: 240, strength: 100, tp: 12, ...cast("tp", 5) }])
	near(support.allyBoostValue(ally, tpBoost, LEEK_CASTER), 240 / 12 * 5, "same rule for PT")
	// Sa protéine encore active d'un lancer précédent (`own` sans `cast`) : ni gain ni PT épargnés, comme avant.
	support.notePlannedDamage(4, [{ damage: 200, strength: 180, tp: 10, own: ["strength"] }, { damage: 0, strength: 100 }])
	assert.equal(support.allyBoostValue(ally, strengthBoost(2), LEEK_CASTER), 0, "already active from an earlier cast: nothing")
})

// Tournoi d'IA, manche Éleveur du 16 déc. 2026 : Fouet (+4 PT à un allié) lancé 0,6 fois par combat contre 20 chez le top 30, mêmes poireaux et
// mêmes puces. Le gain d'un boost de PT se lisait sur le seul meilleur item répété : 4 PT de plus qui ne paient pas un lancer de plus de cet item
// valaient 0. Il se lit maintenant sur le tour rempli de tous les items à dégâts de l'allié (`filledDamage`, sac à dos borné).
test("a TP boost is worth the ally's turn filled with all its damage items, not only its best item repeated", () => {
	const { ally: base } = boostScene()
	const pebble = { id: 320, name: "pebble", cost: 4, cooldown: 0, currentCooldown: 0, minRange: 0, maxRange: 7, needsLos: false, features: [{ type: 1, minValue: 30, maxValue: 30 }] }
	const ally = { ...base, chips: [pebble] }
	// 10 PT : 2 tirs de gros canon (100) ; 14 PT : le canon est à ses 2 lancers, les 4 PT de plus paient le caillou (130).
	assert.equal(support.filledDamage(ally, 10), 100)
	assert.equal(support.filledDamage(ally, 14), 130)
	const whip = [{ chip: strengthChip(), stat: "tp", gain: 4, turns: 1, cost: 4 }]
	support.notePlannedDamage(4, [{ damage: 200, strength: 100, tp: 10 }], true)
	near(support.allyBoostValue(ally, whip, LEEK_CASTER), 200 * 0.3, "planned 200: +30 % of its turn (0 before: the best item could not be cast more)")
	support.resetPlannedDamage()
	near(support.allyBoostValue(ally, whip, LEEK_CASTER), BULB_BEHAVIOR.boost * 30 * 2, "contact model: the pebble at its strength (x 2)")
})

/** Puce de boost utilisable : `canUseChip` (PT, recharge, portée), `useChip` (action `boost:#id`). */
function giveBoost(world, chip = strengthChip()) {
	const me = world.me
	me.chips = [...me.chips, chip]
	me.canUseChip = (candidate, target) => candidate.currentCooldown === 0 && candidate.cost <= me.tp &&
		distance(me.cell, target.cell) >= candidate.minRange && distance(me.cell, target.cell) <= candidate.maxRange
	me.useChip = (candidate, target) => {
		world.actions.push(`boost:${target.id}`)
		me.tp -= candidate.cost
		candidate.currentCooldown = candidate.cooldown
		return 1
	}
}

// Fiche 109 (réécrit) : 160 avant (gain d'un tour à tous ses PT x (durée 3 - 1)) ; Sub est au contact et son plan n'est pas connu de ce
// module : modèle de contact, 3 tours couverts x 0,33 x 80 = 79,2. Fiche 153 (réécrit) : à la part servie des boosts de dégâts de Sub, que ce
// module n'observe pas : l'a priori mesuré, 79,2 x 0,587 = 46,5. Fiche 321 (réécrit) : au faisceau, chaque tour couvert au poids de son tour
// relatif au lancer (1 ; 0,6 ; 0,4) : 2 x 0,33 x 80 x 0,587 = 31,0, toujours plus qu'un tir.
test("leek: the plan boosts an allied leek when allyBoost makes the ally's extra damage worth a shot; never with allyBoost 0", () => {
	for (const [allyBoost, boosted] of [[0, false], [2, true]]) {
		orders.resetTeamOrders()
		support.resetAllyTp()
		const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally: armedLeek(4, "Sub"), allyAt: [5, 7] })
		giveBoost(world)
		const lines = captureLines(() => playBookTurn(new LeekProfile({ allyBoost }), new LeekProfile(KAMIKAZE)))
		assert.equal(world.actions.includes("boost:4"), boosted, world.actions.join(","))
		assert.ok(world.actions.includes("shoot"))
		if (boosted) {
			// Le pas en (4,5) d'abord (part de la perte selon l'écart, voir plus haut), puis le boost, puis le tir.
			assert.deepEqual(world.actions, ["move", "boost:4", "shoot"], "cast before the shots")
			const covered = (TURN_WEIGHTS[0] + TURN_WEIGHTS[1] + TURN_WEIGHTS[2]) / TURN_WEIGHTS[0]
			assert.match(chosenLine(lines), new RegExp(`ally boost:protein>#4 ${(covered * BULB_BEHAVIOR.boost * 80 * DAMAGE_SHARE).toFixed(1).replace(".", "\\.")}`))
		}
	}
})

// Fiche 130. Le poireau allié annonce avec son profil les dégâts prévus de sa chaîne retenue (`TeamProfiles.ts`, [dégâts, force] de chacun
// de ses tours simulés suivants) : un boost sur lui vaut le gain lu sur ce plan, et rien au-delà de ses tours (le modèle de contact ne sert
// que sans annonce). Avant : 79,2 x 2 par le modèle de contact, que l'allié tire ou non (J5.1 : 31 boosts sur Poireautecteur, 1 suivi d'un
// de ses dégâts). Protéine de 3 tours : aucun dégât prévu à ses 2 tours suivants, rien ; 200 prévus au premier à 100 de force, 200 x 80 / 200,
// à la part servie mesurée de ses boosts de dégâts (fiche 153, réécrit : 80,0 avant) : 80 x 0,587 = 47,0.
test("leader: a boost on an allied leek is worth the damage it announced: none planned, no boost; 200 planned, the boost", () => {
	for (const [planned, value] of [[[0, 100, 0, 100], null], [[200, 100, 0, 100], (80 * DAMAGE_SHARE).toFixed(1)]]) {
		orders.resetTeamOrders()
		support.resetAllyTp()
		support.resetPlannedDamage()
		profiles.resetTeamProfiles()
		const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally: armedLeek(4, "Sub"), allyAt: [5, 7] })
		giveBoost(world)
		const inbox = [teamMessage(4, [...profiles.encodeProfile(new LeekProfile({ allyBoost: 2 }).weights), planned])]
		const lines = withNetwork({ inbox: () => inbox }, () => captureLines(() => playBookTurn(new LeekProfile({ allyBoost: 2 }), new LeekProfile(KAMIKAZE))))
		assert.equal(world.actions.includes("boost:4"), value !== null, `${JSON.stringify(planned)}: ${world.actions.join(",")}\n${chosenLine(lines)}`)
		if (value !== null) assert.match(chosenLine(lines), new RegExp(`ally boost:protein>#4 ${value.replace(".", "\\.")} `))
		assert.deepEqual(support.plannedDamageOf(4), [{ damage: planned[0], strength: 100 }, { damage: 0, strength: 100 }], "read for this turn")
		globalThis.Fight.turn++
		assert.equal(support.plannedDamageOf(4), null, "not for the next one")
	}
})

// Fiche 153 (réécrit) : le boost d'un allié vaut son gain de dégâts à la part servie de ses boosts de dégâts (a priori mesuré 0,587). Kassbi
// à 2 tirs de 50 : sa protéine ne vaut plus que celle du bulbe sur ses propres tirs, il la garde (avant : `boost:0`). Kassbi à 2 tirs de 150 :
// son gain l'emporte encore, le bulbe le booste plutôt que de tirer une 2e fois (intention d'origine). Fiche 321 (réécrit ; avant : 2 tirs de
// 100) : au faisceau, chaque tour couvert du boost d'un allié au poids de son tour (1 ; 0,6 ; 0,4), comme ceux du sien ; à 2 tirs de 100, le
// bulbe garde sa protéine (bascule entre 110 et 120, mesurée).
test("bulb: the kamikaze profile boosts an allied leek rather than firing its second shot, when the ally's served gain outweighs it", () => {
	const strongGun = { ...bigGun, features: [{ type: 1, minValue: 150, maxValue: 150 }] }
	for (const [weapon, expected] of [[bigGun, ["boost:9", "shoot"]], [strongGun, ["boost:0", "shoot"]]]) {
		orders.resetTeamOrders()
		support.resetAllyTp()
		const world = bulbWorld({ ally: { ...armedLeek(0, "Kassbi"), weapons: [weapon], weapon } })
		giveBoost(world)
		bulbTurn.playBulbTurn(new LeekProfile(KAMIKAZE))
		assert.deepEqual(world.actions, expected, weapon.name)
	}
})

/**
 * Fiche 109, tests A et B (journal 55084891, tour 28). Bulbe chétif (4 PT, poids `BULB_WEIGHTS`), protéine (+90 de force, 2 tours) et
 * bandage prêts, une seule des deux payable ; Kassbi à 2 cases (à portée des deux), à 210 PV sur 564, ennemi à 27 cases de lui. `planned` :
 * les dégâts des tours simulés suivants de l'enchaînement de Kassbi, laissés par son livre ce tour (`notePlannedDamage`). Rend les actions.
 */
function bulbAidTurn(planned) {
	orders.resetTeamOrders()
	support.resetAllyTp()
	support.resetPlannedDamage()
	const kassbi = { ...armedLeek(0, "Kassbi"), life: 210, maxLife: 564 }
	const world = bulbWorld({ ally: kassbi, allyAt: [5, 7], enemyAt: [30, 5] })
	const me = world.me
	me.tp = 4
	me.chips = [healChip(), strengthChip({ features: [{ type: 6, minValue: 80, maxValue: 100, turns: 2 }] })]
	me.canUseChip = (candidate, target) => candidate.currentCooldown === 0 && candidate.cost <= me.tp &&
		distance(me.cell, target.cell) >= candidate.minRange && distance(me.cell, target.cell) <= candidate.maxRange
	me.useChip = (candidate, target) => {
		world.actions.push(`${candidate.name}:${target.id}`)
		me.tp -= candidate.cost
		candidate.currentCooldown = candidate.cooldown
		return 1
	}
	support.notePlannedDamage(0, planned)
	bulbTurn.playBulbTurn(new LeekProfile(BULB_WEIGHTS))
	return world.actions
}

// Test A. Avant : la protéine valait le gain d'un tour de Kassbi à tous ses PT (90), x 1,5, contre 2 x 30 pour le bandage : protéine.
test("bulb: its protein on the leader is worth the damage the leader plans: none planned, the bulb bandages the wounded leader", () => {
	const actions = bulbAidTurn([{ damage: 0, strength: 100 }, { damage: 0, strength: 100 }])
	assert.ok(actions.includes("bandage:0") && !actions.includes("protein:0"), actions.join(","))
})

// Test B (garde-fou, passe aussi avant) : 200 dégâts prévus au tour suivant, 0,88 x 200 x 90 / 200 = 79,2, x 1,5 contre 60 : la protéine.
test("bulb: with 200 damage planned by the leader at its next turn, the protein stays chosen", () => {
	const actions = bulbAidTurn([{ damage: 200, strength: 100 }])
	assert.ok(actions.includes("protein:0") && !actions.includes("bandage:0"), actions.join(","))
})

// Fiche 109 : le livre du chef laisse, pour ce tour, les dégâts et la force de chaque tour simulé après le tour 1 de son meilleur
// enchaînement (suite comprise) ; un autre tour ne les lit pas.
test("leader: its book plan leaves the damage of its later simulated turns for the boosts of its bulbs, for this turn only", () => {
	orders.resetTeamOrders()
	support.resetPlannedDamage()
	const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi" })
	const lines = captureLines(kassbi.turn)
	const best = lines.find((text) => text.startsWith("[Book] beam ")) ?? ""
	const damages = [...best.matchAll(/ dmg (\d+\.\d)/g)].map((match) => match[1])
	assert.ok(damages.length >= 2, best)
	const planned = support.plannedDamageOf(world.me.id)
	assert.deepEqual(planned.map((turn) => turn.damage.toFixed(1)), damages.slice(1), best)
	assert.ok(planned.some((turn) => turn.damage > 0) && planned.every((turn) => turn.strength === 0), JSON.stringify(planned))
	globalThis.Fight.turn++
	assert.equal(support.plannedDamageOf(world.me.id), null)
})
