import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
const roles = await import("../dist/Team/TeamRoles.js")
const bookSummon = await import("../dist/Classes/Plannification/BookSummon.js")
const summoning = await import("../dist/Team/BulbSummoning.js")
const { executeTacticalPlan } = await import("../dist/Classes/Plannification/TacticalExecution.js")
const bulbTurn = await import("../dist/Team/BulbTurn.js")
const orders = await import("../dist/Team/TeamOrders.js")
const kassbi = await import("../dist/Main/Kassbi_Book.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const logger = await import("../dist/Toolbox/Logger.js")

/** Profil kamikaze des bulbes, comme dans `Main/Kassbi_Book.ts`. */
const bulbProfile = new LeekProfile({ attack: 1, kill: 0.5, defense: 0, shield: 0, selfHeal: 0, allyHeal: 1, allyBoost: 1, progress: 1.25, survival: 0 })

const member = (id, name, { alive = true, summon = false } = {}) => ({ id, name, alive, summon, ours: true })

test("leader: Kassbi first, then lowest id; the dead and bulbs never lead", () => {
	const team = [member(7, "Sub"), member(5, "Kassbi"), member(9, "Bulb", { summon: true })]
	assert.equal(roles.electLeader(team), 5)
	assert.equal(roles.electLeader([member(7, "Sub"), member(5, "Kassbi", { alive: false }), member(9, "Bulb", { summon: true })]), 7)
	assert.equal(roles.electLeader([member(8, "B"), member(3, "A")]), 3)
	assert.equal(roles.electLeader([member(5, "Kassbi", { alive: false }), member(9, "Bulb", { summon: true })]), null)
})

// Fiche 301, test E (règle seule). Avant : sans Kassbi vivant, le plus petit `id` de TOUS les poireaux alliés était chef, même celui
// d'un autre éleveur, dont l'IA n'envoie rien ; nos poireaux le suivaient (cible la plus proche de lui).
test("leader: elected among the leeks of our farmer only; alone among strangers, a leek leads itself", () => {
	const stranger = (id, name) => ({ ...member(id, name), ours: false })
	assert.equal(roles.electLeader([stranger(0, "Zombizou"), member(5, "Poireautecteur")]), 5)
	assert.equal(roles.electLeader([stranger(0, "Zombizou"), member(7, "Sub"), member(5, "Poireautecteur")]), 5, "lowest id among ours")
	assert.equal(roles.electLeader([stranger(0, "Kassbi"), member(5, "Poireautecteur")]), 5, "a stranger named like the leader does not lead us")
	assert.equal(roles.electLeader([stranger(0, "Zombizou"), member(5, "Poireautecteur", { alive: false })]), null)
	assert.equal(roles.roleOf(5, [stranger(0, "Zombizou"), member(5, "Poireautecteur")]), "leader")
})

// « À nous » : même poireau propriétaire (moi, mes bulbes, mon invocateur), sinon même `farmerID` lu des deux côtés ; un bulbe suit son
// invocateur. `farmerID` illisible (propriété absente, ou null en combat anonyme pour un autre éleveur) : pas à nous.
test("ours: same farmerID, a bulb follows its summoner; an unreadable farmer is not ours, my own bulbs still are", () => {
	const me = { id: 1, name: "Kassbi", life: 300, summoned: false, farmerID: 98285 }
	const leek = (id, farmerID) => ({ id, name: `leek${id}`, life: 300, summoned: false, farmerID })
	const bulbOf = (id, summoner) => ({ id, name: "puny_bulb", life: 50, summoned: true, summoner })
	const fight = globalThis.Fight
	try {
		globalThis.Fight = { me }
		const mate = leek(2, 98285), stranger = leek(3, 512), anonymous = leek(4, null), noProperty = leek(5, undefined)
		assert.deepEqual([me, mate, stranger, anonymous, noProperty].map(roles.isOurs), [true, true, false, false, false])
		assert.deepEqual([bulbOf(10, me), bulbOf(11, mate), bulbOf(12, stranger), bulbOf(13, undefined), bulbOf(14, null)].map(roles.isOurs),
			[true, true, false, false, false])
		// `farmerID` illisible pour moi aussi : moi et mes bulbes restons à nous (même poireau), tout autre poireau ne l'est pas.
		const blind = { ...me, farmerID: undefined }
		globalThis.Fight = { me: blind }
		assert.deepEqual([blind, bulbOf(10, blind), mate, bulbOf(11, mate)].map(roles.isOurs), [true, true, false, false])
		// Tour d'un bulbe : son invocateur, les autres bulbes de celui-ci et un coéquipier du même éleveur sont à nous.
		const mine = bulbOf(10, me)
		globalThis.Fight = { me: mine }
		assert.deepEqual([mine, me, bulbOf(15, me), mate, stranger, bulbOf(12, stranger)].map(roles.isOurs), [true, true, true, true, false, false])
		assert.equal(roles.memberOf(stranger).ours, false)
	} finally {
		globalThis.Fight = fight
	}
})

test("role: leader, follower or bulb; succession changes the roles of the survivors", () => {
	const alive = [member(5, "Kassbi"), member(7, "Sub"), member(9, "Bulb", { summon: true })]
	assert.deepEqual([5, 7, 9].map((id) => roles.roleOf(id, alive)), ["leader", "follower", "bulb"])
	const afterDeath = [member(5, "Kassbi", { alive: false }), member(7, "Sub"), member(9, "Bulb", { summon: true })]
	assert.deepEqual([7, 9].map((id) => roles.roleOf(id, afterDeath)), ["leader", "bulb"])
})

test("observeLeader logs the succession once, when the leader changes", () => {
	const lines = []
	const original = console.log
	console.log = (...args) => lines.push(args.join(" "))
	try {
		roles.observeLeader([member(5, "Kassbi"), member(7, "Sub")])
		roles.observeLeader([member(5, "Kassbi"), member(7, "Sub")])
		roles.observeLeader([member(5, "Kassbi", { alive: false }), member(7, "Sub")])
		roles.observeLeader([member(5, "Kassbi", { alive: false }), member(7, "Sub")])
	} finally {
		console.log = original
	}
	assert.equal(lines.filter((text) => text.includes("succession: leader #5 -> #7")).length, 1)
})

// Puce d'invocation officielle (API `chip/get-all` : puny_bulb 6 PT, portée 1-3, ligne de vue, cooldown 4 ; `summon/get-templates` :
// modèle 1, puces casque, caillou, bandage, protéine ; données des puces relevées dans les combats archivés, `fight-54940819-world.mjs`).
// Types d'effet de ce monde de test (`installGlobals`) : HEAL 2, ABSOLUTE_SHIELD 3 ; protéine : force brute (38, `RAW_BUFF_STRENGTH`).
const chipOf = (id, name, cost, cooldown, maxRange, needsLos, type, min, max, turns = 0) => ({
	id, name, cost, cooldown, currentCooldown: 0, minRange: 0, maxRange, needsLos, launchType: 7, maxUses: -1, area: 1,
	features: [{ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 }]
})
const helmet = chipOf(21, "helmet", 3, 3, 4, false, 3, 15, 15, 2)
const pebble = chipOf(19, "pebble", 2, 1, 5, true, 1, 2, 34)
const bandage = chipOf(3, "bandage", 2, 1, 6, true, 2, 23, 28)
const protein = chipOf(8, "protein", 3, 3, 4, false, 38, 80, 100, 2)
const PUNY_STATS = { 0: [50, 300], 1: [4, 7], 2: [3, 5], 3: [0, 100], 4: [0, 100], 6: [0, 100], 11: [0, 100], 12: [0, 100], 13: [0, 0] }
const bulbChip = (overrides = {}) => ({
	id: 73, name: "puny_bulb", cost: 6, cooldown: 4, currentCooldown: 0, minRange: 1, maxRange: 3, needsLos: true, launchType: 7, maxUses: -1, area: 1,
	features: [{ type: 14, minValue: 1, maxValue: 1, turns: 0, targets: 31, modifiers: 0 }], bulbChips: [helmet, pebble, bandage, protein], bulbStats: PUNY_STATS,
	...overrides
})

// Caractéristiques : formule du moteur (`BulbTemplate.createInvocation`), relevées sur des bulbes chétifs de combats archivés.
test("bulb model: official template scaled by the summoner level (archived fights 55055182, 55005849, 54982229, 55084891)", () => {
	const cases = [[49, 90, 16, 4, 3], [50, 91, 16, 4, 3], [105, 137, 35, 5, 3], [142, 168, 47, 5, 3], [301, 300, 100, 7, 5]]
	for (const [level, life, strength, tp, mp] of cases) {
		const model = bookSummon.bulbModelOf(bulbChip(), level)
		assert.deepEqual([model.life, model.strength, model.tp, model.mp], [life, strength, tp, mp], `level ${level}`)
	}
	const kassbi = bookSummon.bulbModelOf(bulbChip(), 49)
	assert.deepEqual(kassbi.chips.map((chip) => chip.name), ["pebble"], "damage chips")
	const combo = kassbi.book.at({ strength: kassbi.strength, magic: 0 }).read({ distance: 3, los: true, shape: 0, tp: kassbi.tp, mask: 1, held: -1, weapon: -1 })
	assert.equal(combo.items.length, 1, "one pebble per turn (cooldown 1)")
	assert.equal((combo.total * kassbi.critical).toFixed(2), "20.98", "18 x 1.16 strength x 1.0048 agility")
	// Soins et boosts sur un poireau allié (son livre) ; le casque ne protège que lui, à poids nul : absent du modèle.
	assert.deepEqual(kassbi.aids.map((aid) => [aid.chip.name, aid.kind, aid.heal.toFixed(2), aid.boosts.map((b) => `${b.stat}+${b.gain}/${b.turns}`).join()]),
		[["bandage", "heal", "29.58", ""], ["protein", "boost", "0.00", "strength+90/2"]], "bandage 25.5 x 1.16 wisdom ; protein 90 raw strength")
	assert.equal(bookSummon.bulbModelOf(bulbChip({ bulbStats: undefined }), 49), null, "no official data: no model, no summon")
})

// Modèle mémoïsé par (puce, niveau) : `planBeam` ne rebâtit plus un livre de bulbe à chaque tour. La clé est l'objet puce, pas son id.
test("bulb model: the same object for the same chip and level, another for another level or another chip of the same id", () => {
	const chip = bulbChip()
	const model = bookSummon.bulbModelOf(chip, 49)
	assert.equal(bookSummon.bulbModelOf(chip, 49), model, "same chip, same level")
	assert.notEqual(bookSummon.bulbModelOf(chip, 50), model, "another level")
	const other = bulbChip({ bulbChips: [pebble, bandage] })
	assert.notEqual(bookSummon.bulbModelOf(other, 49), model, "another chip with the same id")
	assert.deepEqual(bookSummon.bulbModelOf(other, 49).aids.map((aid) => aid.chip.name), ["bandage"], "its own content")
})

// Tour simulé du bulbe (`playSimBulb`) : SES poids (profil des bulbes) choisissent. Bulbe en (7,5), moi en (5,5), ennemi en (10,5) :
// caillou à portée (20,98) ; protéine sur moi : 27 de gain estimé (ma valeur `boostValue`), bandage : 29,58 si je suis blessé. Fiche 129 :
// une case mortelle n'a plus de rang à part, son coût de mort (`deathCost`, survie de SON profil) est dans le score, comme dans son vrai
// tour (avant : il restait sur sa case sûre quel que soit son profil).
test("simulated bulb turn: its own weights pick protein on me, pebble, bandage + pebble; a lethal cell costs its death, weighed by its survival", async () => {
	const { objectiveOf } = await import("../dist/Classes/Plannification/BookObjective.js")
	const { advanceToward } = await import("../dist/Classes/Plannification/BookEnemyModel.js")
	const cells = new Map()
	for (let x = 0; x < 20; x++) for (let y = 0; y < 11; y++) cells.set(`${x},${y}`, { id: y * 20 + x, x, y, obstacle: false, entity: null })
	const at = (x, y) => cells.get(`${x},${y}`) ?? null
	const world = {
		lineOfSight: () => true, tick() {}, objective: objectiveOf(bulbProfile.weights), move: (from, to, mp) => advanceToward({ cell: from, mp }, to, at)
	}
	const model = bookSummon.bulbModelOf(bulbChip(), 49)
	const fresh = { model, id: -1, cell: at(7, 5), cooldowns: [0, 0, 0], life: model.life }
	const play = ({ enemyAt = [10, 5], missing = 0, boost = 27, danger = () => 0, survival }) => {
		const foes = [{ enemy: { id: 2, relativeShield: 0, absoluteShield: 0 }, cell: at(...enemyAt), life: 300 }]
		const played = survival === undefined ? world : { ...world, objective: objectiveOf({ ...bulbProfile.weights, survival }) }
		const turn = bookSummon.playSimBulb(played, fresh, { foes, focus: 0, danger, allies: [{ id: 1, cell: at(5, 5), missing, boostValue: () => boost }] })
		return [`${turn.bulb.cell.x},${turn.bulb.cell.y}`, turn.damage.toFixed(2), turn.casts.map((cast) => `${cast.aid.chip.name}>${cast.ally}:${cast.heal.toFixed(2)}`).join(), turn.lethal]
	}
	assert.deepEqual(play({}), ["9,5", "0.00", "protein>0:0.00", false],
		"protein on me (27) + progress without damage (1.25 x 2) beats the pebble (20.98); 1 TP left, still in range of me (4)")
	assert.deepEqual(play({ boost: 0 }), ["7,5", "20.98", "", false], "already boosted: pebble from its cell")
	assert.deepEqual(play({ missing: 100 }), ["7,5", "20.98", "bandage>0:29.58", false], "wounded: bandage (29.58) + pebble (20.98) beat the protein (27)")
	const far = { enemyAt: [14, 5], boost: 0 }
	assert.deepEqual(play(far), ["10,5", "20.98", "", false], "safe: it advances 3 MP and strikes")
	const lethal = (cell) => cell.x >= 9 ? 200 : 0
	assert.deepEqual(play({ ...far, danger: lethal }), ["10,5", "20.98", "", true],
		"survival 0 (bulb profile): advancing ends on a lethal cell (200 >= 90 HP), its death costs nothing: it advances and strikes")
	assert.deepEqual(play({ ...far, danger: lethal, survival: 1 }), ["7,5", "0.00", "", false],
		"survival 1: the strike (20.98) does not pay its death (1 000 + 110): it stays on its safe cell")
})

// Contrat du moteur (`ChipClass.summon`, leek-wars-generator ; doc officielle `summon(chip, cell, callback, name?)`) : sans fonction
// d'IA du bulbe, -1 (combats 55082099 à 55082504 : 65 invocations sur 65 à -1, Kassbi n'a jamais eu de bulbe).
const engineSummon = (world, code = 1) => (chip, cell, callback) => {
	if (typeof callback !== "function") return -1
	if (code > 0) { world.actions.push(`summon:${cell.x},${cell.y}`); world.me.tp -= chip.cost; world.bulbAI = callback }
	return code
}
const summonWorld = (options = {}) => {
	const world = makeTurnWorld({ turnNumber: 2, ...options })
	world.me.level = 49
	world.me.chips = [bulbChip()]
	world.me.summon = engineSummon(world)
	world.me.canUseChipOnCell = (chip, cell) => {
		const d = Math.abs(cell.x - world.me.cell.x) + Math.abs(cell.y - world.me.cell.y)
		return d >= chip.minRange && d <= chip.maxRange
	}
	return world
}
const planJson = (lines) => JSON.parse(lines.find((line) => line.startsWith("[Tactical] plan before execution")).slice("[Tactical] plan before execution ".length))

const bulbWorld = (options = {}) => {
	const world = makeTurnWorld({
		turnNumber: 2, meName: "Bulb", allyAt: [5, 9],
		ally: { id: 0, name: "Kassbi", life: 300, summoned: false, weapons: [], chips: [], effects: [], launchedEffects: [] }, ...options
	})
	world.me.summoned = true
	world.me.id = 9
	return world
}

// Ennemi à 12 cases : aucun tir de Kassbi possible (portée 6 + 3 PM), un bulbe invoqué maintenant frappe dès ce tour (portée 3 + 3 PM + 5).
test("enemy out of reach, no shot possible, summon chip ready: the book plan summons, execution calls summon with playBulbTurn on the planned cell", () => {
	const world = summonWorld({ enemyAt: [17, 5] })
	const lines = captureLines(() => kassbi.turn())
	assert.ok(lines.some((line) => line.startsWith("[Book] chosen:") && line.includes("summon:puny_bulb@")), lines.filter((l) => l.includes("[Book]")).join("\n"))
	const plan = planJson(lines)
	assert.equal(plan.order.at(-1), "summon", "summon is the last action of the plan")
	assert.ok(!world.actions.includes("shoot"))
	assert.equal(world.actions.at(-1), `summon:${plan.summon.cell.x},${plan.summon.cell.y}`, "the planned cell")
	assert.ok(lines.some((line) => line.startsWith(`[Tactical] summon: puny_bulb on (${plan.summon.cell.x},${plan.summon.cell.y}) -> 1 SUCCESS`)), lines.join("\n"))
	// L'IA passée au moteur est `playBulbTurn` avec le profil des bulbes de `Main/Kassbi_Book.ts` (soutien : défense et survie à 0).
	const ai = world.bulbAI
	assert.equal(typeof ai, "function")
	bulbWorld()
	const bulbLines = captureLines(() => ai())
	assert.ok(bulbLines.some((line) => line.startsWith("[Team] bulb #9:")), bulbLines.join("\n"))
	// Fiche 309 : le tour d'un bulbe n'écrit plus la ligne `[Book] profile` (avant : « weights attack 0.4, … ») ; ses poids se lisent au
	// score de son choix : ses tirs au poids d'attaque 0,4 des bulbes (BULB_WEIGHTS ; 1 pour Kassbi).
	const chosen = bulbLines.find((line) => line.startsWith("[Book] chosen:")) ?? assert.fail(bulbLines.join("\n"))
	const [, dealt, score] = /dmg ([\d.]+) .* s ([\d.-]+)\]$/.exec(chosen) ?? assert.fail(chosen)
	assert.ok(Number(dealt) > 0, chosen)
	assert.equal(Number(score).toFixed(1), (0.4 * Number(dealt)).toFixed(1), `the bulbs' attack weight 0.4: ${chosen}`)
})

// Avant : `summonBulbIfSpare` invoquait en fin de tour avec les PT que le plan laissait (tour 1 de 55084738 : 3 PT, jamais assez).
test("no summon outside the plan: a summon the beam did not plan is never cast, even with the TP to spare", () => {
	const world = summonWorld({ enemyAt: [22, 5] })
	world.me.chips = [bulbChip({ bulbStats: null })]
	const lines = captureLines(() => kassbi.turn())
	assert.ok(lines.some((line) => line.includes("[Book] summon: puny_bulb not modeled")), lines.filter((l) => l.includes("[Book]")).join("\n"))
	assert.ok(world.me.tp >= 6, "TP to spare")
	assert.ok(!world.actions.some((action) => action.startsWith("summon")), world.actions.join(","))
})

// Limite du jeu : `Fight.SUMMON_LIMIT` invocations VIVANTES par équipe (doc officielle : 8, repli si absent ou invalide ; refus -5).
test("summon not a candidate: chip in cooldown, not enough TP, or the team at the game limit Fight.SUMMON_LIMIT of living summons", () => {
	const team = (living, dead = 0, limit) => () => {
		const bulbs = Array.from({ length: living + dead }, (_, i) => ({ id: 20 + i, name: "puny_bulb", life: i < living ? 91 : 0, summoned: true }))
		const allies = Fight.getAllies
		Fight.getAllies = () => [...allies(), ...bulbs]
		if (limit !== undefined) Fight.SUMMON_LIMIT = limit
	}
	const cases = [
		[(world) => { world.me.chips = [bulbChip({ currentCooldown: 2 })] }, "cooldown 2"],
		[(world) => { world.me.tp = 5 }, "tp 5 < cost 6"],
		[team(8), "team summons at the limit (8)"],
		[team(4, 0, 4), "team summons at the limit (4)"],
		[team(7, 1, 8), "best candidate"]
	]
	for (const [setup, reason] of cases) {
		const world = summonWorld({ enemyAt: [22, 5] })
		setup(world)
		const lines = captureLines(() => kassbi.turn())
		assert.ok(lines.some((line) => line.includes(`[Book] summon: puny_bulb: ${reason}`)), `${reason}\n${lines.filter((l) => l.includes("[Book]")).join("\n")}`)
		if (reason !== "best candidate") assert.ok(!world.actions.some((action) => action.startsWith("summon")), reason)
	}
	for (const invalid of [undefined, 0, -1, 2.5, "8", Number.NaN]) {
		Fight.SUMMON_LIMIT = invalid
		assert.equal(summoning.summonLimit(), 8, `Fight.SUMMON_LIMIT ${String(invalid)}: fallback 8`)
	}
})

const summonPlan = (world, cell) => ({
	target: world.enemy, shotCell: world.me.cell, destination: world.me.cell, beforeMp: 0, afterMp: 0, weapon: world.me.weapon, weaponShots: 2,
	chips: [], protection: [], tpUsed: 14, usefulDamage: 44, danger: 0, score: 0, summon: { chip: world.me.chips[0], cell }
})

test("execution: a summon cell taken since the plan is refused and logged, the rest of the plan is played", () => {
	const world = summonWorld()
	world.me.tp = 14
	const cell = world.cell(7, 5)
	cell.entity = { id: 30, name: "ally" }
	const lines = captureLines(() => executeTacticalPlan(world.me, summonPlan(world, cell), () => bulbTurn.playBulbTurn(bulbProfile)))
	assert.deepEqual(world.actions, ["shoot", "shoot"], "the shots are played")
	assert.ok(lines.some((line) => line.includes("[Tactical] execution: summon refused: cell (7,5) not free")), lines.join("\n"))
})

test("execution: the engine refusal code of a summon is logged (-5 TOO_MANY_SUMMONS)", () => {
	const world = summonWorld()
	world.me.tp = 14
	world.me.summon = engineSummon(world, -5)
	const lines = captureLines(() => executeTacticalPlan(world.me, summonPlan(world, world.cell(7, 5)), () => bulbTurn.playBulbTurn(bulbProfile)))
	assert.deepEqual(world.actions, ["shoot", "shoot"])
	assert.ok(lines.some((line) => line.startsWith("[Tactical] summon: puny_bulb on (7,5) -> -5 TOO_MANY_SUMMONS")), lines.join("\n"))
})

test("summon detection: Entity.summoned, or instanceof Bulb; never the summon() method of Me", () => {
	const previous = globalThis.Bulb
	globalThis.Bulb = class {}
	try {
		const bulb = Object.assign(Object.create(globalThis.Bulb.prototype), { id: 9, name: "puny_bulb", life: 50 })
		const flagged = { id: 10, name: "puny_bulb", life: 50, summoned: true }
		// Même éleveur que `Fight.me` (monde du test précédent) : seul un poireau à nous peut être élu.
		const leek = { id: 3, name: "Kassbi", life: 300, summoned: false, farmerID: globalThis.Fight.me.farmerID, summon() { return 1 } }
		assert.equal(roles.memberOf(bulb).summon, true)
		assert.equal(roles.memberOf(flagged).summon, true)
		assert.equal(roles.memberOf(leek).summon, false)
		assert.equal(roles.electLeader([roles.memberOf(bulb), roles.memberOf(flagged), roles.memberOf({ ...leek, id: 12, name: "Sub" })]), 12)
	} finally {
		globalThis.Bulb = previous
	}
})

test("bulb: strikes the enemy in range without moving", () => {
	const world = bulbWorld()
	bulbTurn.playBulbTurn(bulbProfile)
	assert.deepEqual(world.actions, ["shoot", "shoot"])
	assert.equal(roles.roleOf(world.me.id, roles.teamMembers()), "bulb")
})

test("bulb: approaches when the enemy is out of range", () => {
	const world = bulbWorld({ enemyAt: [7, 5] })
	world.me.weapon = { ...world.me.weapon, minRange: 1, maxRange: 1 }
	bulbTurn.playBulbTurn(bulbProfile)
	assert.equal(world.actions[0], "move")
})

// Fiche 129, garde (départage) : rien d'utile à lancer (ennemi à 20 cases, Kassbi à PV pleins et sans arme : bandage et protéine valent 0 ;
// casque sur lui, à poids nul pour un bulbe). À score égal, ne rien lancer l'emporte sur le casque : moins de PT, au tour joué comme dans
// l'enchaînement (`betterStep`, `selectNodes`). J5.1 : 8 casques en 289 tours de bulbe, dont 5 par le rang « non mortel d'abord ».
test("bulb with nothing useful to cast (enemy far, Kassbi unhurt and unarmed): it casts nothing, no helmet on itself", () => {
	const world = bulbWorld({ enemyAt: [25, 5] })
	world.ally.maxLife = 300
	world.me.chips = [helmet, bandage, protein]
	const lines = captureLines(() => bulbTurn.playBulbTurn(bulbProfile))
	const chosen = lines.find((line) => line.startsWith("[Book] chosen"))
	assert.ok(chosen !== undefined, lines.join("\n"))
	assert.doesNotMatch(chosen, /support:|ally |boost:/, `nothing cast: ${chosen}`)
	assert.ok(!world.actions.includes("chip"), `actions: ${world.actions.join(", ")}`)
})

test("bulb focus: the enemy closest to the leader, lowest id on a tie", () => {
	const near = { id: 4, cell: { x: 3, y: 3 } }
	const far = { id: 2, cell: { x: 9, y: 9 } }
	const tie = { id: 1, cell: { x: 3, y: 3 } }
	assert.equal(orders.nearestTo({ x: 3, y: 4 }, [far, near]).id, 4)
	assert.equal(orders.nearestTo({ x: 3, y: 4 }, [near, tie]).id, 1)
	assert.equal(orders.nearestTo({ x: 3, y: 4 }, []), null)
})

// Fiche 02 : le tour d'un bulbe s'exécute dans le module de l'invocateur et son compteur garde le report hôte du chef. Une ligne à part
// (jamais `Operations:`, que `FightSummary` attribue au tour du chef) donne l'entrée, la fin et la fin de tour du poireau.
const BULB_OPS_LINE = /^\[Bulb\] #9 ops: entry (\d+), end (\d+)\/3000000 \((\d+\.\d) %\), leader ended at (\S+)$/
const withSystem = (system, run) => {
	globalThis.System = system
	try { return run() } finally { delete globalThis.System }
}

test("bulb ops: one [Bulb] line with the entry counter (the host carry-over) and the end counter, never an Operations: line", () => {
	bulbWorld()
	let ops = 1_200_000
	const lines = withSystem({ maxOperations: 3_000_000, get operations() { return ops++ } }, () => captureLines(() => bulbTurn.playBulbTurn(bulbProfile)))
	const found = lines.filter((line) => line.startsWith("[Bulb] "))
	assert.equal(found.length, 1, lines.join("\n"))
	const [, entry, end, percent] = BULB_OPS_LINE.exec(found[0]) ?? assert.fail(found[0])
	assert.equal(Number(entry), 1_200_000, "first read of the turn")
	assert.ok(Number(end) > Number(entry))
	assert.equal(percent, (Number(end) / 3_000_000 * 100).toFixed(1))
	assert.equal(lines.some((line) => /\bOperations: \d+\/\d+ \(/.test(line)), false, "no Operations: line in a bulb turn")
})

test("bulb ops: the [Bulb] line is written even when a step of the turn throws", () => {
	bulbWorld()
	globalThis.Fight.getAllies = () => { throw new Error("allies unavailable") }
	const lines = withSystem({ operations: 500_000, maxOperations: 3_000_000 }, () => captureLines(() => bulbTurn.playBulbTurn(bulbProfile)))
	assert.ok(lines.some((line) => line.includes("allies unavailable")), "the error is reported")
	assert.equal(lines.filter((line) => BULB_OPS_LINE.test(line)).length, 1, lines.join("\n"))
})

test("bulb ops: leader ended at = the counter read at the end of the leek turn of the same fight turn", () => {
	summonWorld({ enemyAt: [17, 5] })
	withSystem({ operations: 777_777, maxOperations: 3_000_000 }, () => captureLines(() => kassbi.turn()))
	bulbWorld()
	const lines = withSystem({ operations: 900_000, maxOperations: 3_000_000 }, () => captureLines(() => bulbTurn.playBulbTurn(bulbProfile)))
	const line = lines.find((text) => BULB_OPS_LINE.test(text)) ?? assert.fail(lines.join("\n"))
	assert.equal(line, "[Bulb] #9 ops: entry 900000, end 900000/3000000 (30.0 %), leader ended at 777777")
})

// Fiche 309 : un tour de bulbe écrivait 18 lignes, 3 476 caractères en médiane (J4, 45 % du journal ; 55129193 plein au tour 30). Il
// n'écrit plus que ce que l'analyse lit : `[Team] bulb #… focus #…`, `[Book] chosen`, `[Bulb] … ops` et les erreurs (contexte ERROR).
const KEPT_IN_BULB_TURN = /^(\[Team\] bulb #9: |\[Book\] chosen|\[Bulb\] #9 ops: |SEARCH CUT |\{"level":"ERROR")/
test("bulb journal (fiche 309): a bulb turn writes only its focus, its choice, its ops line and the errors", () => {
	bulbWorld()
	const lines = withSystem({ operations: 900_000, maxOperations: 3_000_000 }, () => captureLines(() => bulbTurn.playBulbTurn(bulbProfile)))
	assert.deepEqual(lines.filter((line) => !KEPT_IN_BULB_TURN.test(line)), [], "nothing else")
	for (const kept of ["[Team] bulb #9: ", "[Book] chosen", "[Bulb] #9 ops: "]) assert.ok(lines.some((line) => line.startsWith(kept)), `${kept}\n${lines.join("\n")}`)
	// Une erreur reste écrite.
	bulbWorld()
	globalThis.Fight.getAllies = () => { throw new Error("allies unavailable") }
	const failed = withSystem({ operations: 500_000, maxOperations: 3_000_000 }, () => captureLines(() => bulbTurn.playBulbTurn(bulbProfile)))
	assert.ok(failed.some((line) => line.includes("allies unavailable") && line.startsWith('{"level":"ERROR"')), failed.join("\n"))
})

test("bulb journal (fiche 309): the leek turn writes its whole journal, even after a bulb turn the engine cut short", () => {
	summonWorld({ enemyAt: [17, 5] })
	// Tour de bulbe interrompu (`too_much_ops` : son `finally` ne s'exécute pas) : le journal réduit est resté ouvert.
	logger.setBulbTurnLogging(true)
	const lines = captureLines(() => kassbi.turn())
	assert.ok(lines.some((line) => line.startsWith("[Book] profile")), lines.slice(0, 5).join("\n"))
	assert.ok(lines.some((line) => line.startsWith("[Tactical] plan before execution")), "execution lines of the leek")
	bulbWorld()
	const after = captureLines(() => bulbTurn.playBulbTurn(bulbProfile))
	assert.ok(after.length > 0 && after.every((line) => KEPT_IN_BULB_TURN.test(line)), after.join("\n"))
	assert.equal(logger.isLogEnabled("planning"), true, "the bulb turn closes its reduced journal")
})
