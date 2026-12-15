import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
const roles = await import("../dist/Team/TeamRoles.js")
const bookSummon = await import("../dist/Classes/Plannification/BookSummon.js")
const summoning = await import("../dist/Team/BulbSummoning.js")
const bulbNames = await import("../dist/Team/BulbNames.js")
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

// Décision de l'éleveur (14 décembre 2026) : le chef est le premier à jouer parmi nos poireaux à plus de 7 cœurs ; avant : Kassbi par son
// nom (5 cœurs), puis le niveau. En équipe, GrosPoivreau (22 cœurs) ou AIcoleek (20) portent la carte et les ordres.
test("leader: first to play among ours with more than 7 cores; none: Kassbi by name, as before", () => {
	const strong = (id, name, cores, turnOrder, extra = {}) => ({ ...member(id, name), cores, turnOrder, ...extra })
	const kassbi = strong(5, "Kassbi", 5, 1)
	assert.equal(roles.electLeader([kassbi, strong(7, "GrosPoivreau", 22, 4), strong(8, "AIcoleek", 20, 2)]), 8, "first to play among the strong")
	assert.equal(roles.electLeader([kassbi, strong(7, "GrosPoivreau", 22, 4), strong(8, "AIcoleek", 20, 2, { alive: false })]), 7, "succession")
	assert.equal(roles.electLeader([kassbi, strong(7, "Poireautecteur", 7, 2)]), 5, "7 cores is not more than 7")
	assert.equal(roles.electLeader([kassbi, strong(7, "Huit", 8, 9)]), 7, "8 cores leads, even playing last")
	assert.equal(roles.electLeader([strong(7, "A", 20, null), strong(8, "B", 22, null)]), 8, "no readable order: most cores")
	assert.equal(roles.electLeader([kassbi, { ...strong(7, "Stranger", 22, 1), ours: false }]), 5, "a stranger never leads")
	assert.equal(roles.LEADER_MIN_CORES, 8)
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
	// Fiche 133 : `BulbModel.critical` (facteur des critiques sur le brut) retiré, le caillou se lit par `itemNet` avec la chance de critique.
	assert.equal((combo.total * (1 + 0.3 * kassbi.criticalChance)).toFixed(2), "20.98", "18 x 1.16 strength x 1.0048 agility")
	// Soins et boosts sur un poireau allié (son livre) ; le casque ne protège que lui, à poids nul : absent du modèle.
	assert.deepEqual(kassbi.aids.map((aid) => [aid.chip.name, aid.kind, aid.heal.toFixed(2), aid.boosts.map((b) => `${b.stat}+${b.gain}/${b.turns}`).join()]),
		[["bandage", "heal", "29.72", ""], ["protein", "boost", "0.00", "strength+90/2"]],
		"bandage 25.5 x 1.16 wisdom x 1.0048 critical (fiche 142) ; protein 90 raw strength")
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
// caillou à portée (20,98) ; protéine sur moi : 27 de gain estimé (ma valeur `boostValue`), bandage : 29,72 si je suis blessé (critique espéré, fiche 142). Fiche 129 :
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
	assert.deepEqual(play({ missing: 100 }), ["7,5", "20.98", "bandage>0:29.72", false], "wounded: bandage (29.72) + pebble (20.98) beat the protein (27)")
	const far = { enemyAt: [14, 5], boost: 0 }
	assert.deepEqual(play(far), ["10,5", "20.98", "", false], "safe: it advances 3 MP and strikes")
	const lethal = (cell) => cell.x >= 9 ? 200 : 0
	assert.deepEqual(play({ ...far, danger: lethal }), ["10,5", "20.98", "", true],
		"survival 0 (bulb profile): advancing ends on a lethal cell (200 >= 90 HP), its death costs nothing: it advances and strikes")
	assert.deepEqual(play({ ...far, danger: lethal, survival: 1 }), ["7,5", "0.00", "", false],
		"survival 1: the strike (20.98) does not pay its death (0.11 x (1 000 + 110)): it stays on its safe cell")
	// Fiche 132 : sa vie a un prix (`SimBulb.death`, ce qu'il vaut encore × sa chance d'en mourir), même règle que son vrai tour : à survie 1,
	// le tir (20,98) ne paie pas une perte attendue de 0,24 x 100 = 24, il paie 0,24 x 50 = 12. Fiche 150 : la chance est mesurée selon
	// x = 200 / 90 PV (`BULB_DEATH` : 0,11 ; avant 0,24) : 0,11 x 300 = 33 ne se paie pas, 0,11 x 50 = 5,5 se paie.
	const priced = (value) => {
		const foes = [{ enemy: { id: 2, relativeShield: 0, absoluteShield: 0 }, cell: at(14, 5), life: 300 }]
		const turn = bookSummon.playSimBulb({ ...world, objective: objectiveOf({ ...bulbProfile.weights, survival: 1 }) },
			{ ...fresh, death: { value } }, { foes, focus: 0, danger: lethal, allies: [{ id: 1, cell: at(5, 5), missing: 0, boostValue: () => 0 }] })
		return [`${turn.bulb.cell.x},${turn.bulb.cell.y}`, turn.damage.toFixed(2), turn.lethal]
	}
	assert.deepEqual(priced(300), ["7,5", "0.00", false], "worth 300: the strike does not pay 33, it stays safe")
	assert.deepEqual(priced(50), ["10,5", "20.98", true], "worth 50: the strike pays 5.5, it advances and strikes")
})

// Contrat du moteur (`ChipClass.summon`, leek-wars-generator ; doc officielle `summon(chip, cell, callback, name?)`) : sans fonction
// d'IA du bulbe, -1 (combats 55082099 à 55082504 : 65 invocations sur 65 à -1, Kassbi n'a jamais eu de bulbe).
const engineSummon = (world, code = 1) => (chip, cell, callback, name) => {
	if (typeof callback !== "function") return -1
	if (code > 0) { world.actions.push(`summon:${cell.x},${cell.y}`); world.me.tp -= chip.cost; world.bulbAI = callback; world.bulbName = name }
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
	// Le bulbe est nommé (`Team/BulbNames.ts`) : un nom de la liste de Kassbi, passé au moteur et écrit au journal.
	assert.ok(bulbNames.BULB_NAMES_KASSBI.includes(world.bulbName), String(world.bulbName))
	assert.ok(lines.some((line) => line.startsWith("[Tactical] summon:") && line.endsWith(`, name "${world.bulbName}"`)), lines.join("\n"))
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
// Fiche 308 : plus son objectif du tour, `[Team] objective #…`.
const KEPT_IN_BULB_TURN = /^(\[Team\] bulb #9: |\[Team\] objective #9: |\[Book\] chosen|\[Bulb\] #9 ops: |COUPURE |SEARCH CUT |\{"level":"ERROR")/
test("bulb journal (fiche 309): a bulb turn writes only its focus, its choice, its ops line and the errors", () => {
	bulbWorld()
	const lines = withSystem({ operations: 900_000, maxOperations: 3_000_000 }, () => captureLines(() => bulbTurn.playBulbTurn(bulbProfile)))
	assert.deepEqual(lines.filter((line) => !KEPT_IN_BULB_TURN.test(line)), [], "nothing else")
	for (const kept of ["[Team] bulb #9: ", "[Team] objective #9: ", "[Book] chosen", "[Bulb] #9 ops: "]) assert.ok(lines.some((line) => line.startsWith(kept)), `${kept}\n${lines.join("\n")}`)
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

// --- Fiche 308 : objectif de chaque bulbe, choisi par son score, et ce que le chef a prévu --------------------------------------------
const support = await import("../dist/Classes/Plannification/AllySupport.js")
const levels = await import("../dist/Classes/Plannification/WeightLevels.js")
const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
const BULB_PROFILE = new LeekProfile(BULB_WEIGHTS)
const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/**
 * Bulbe chétif sans arme (#`id`, 4 PT) avec des puces neuves (bandage, protéine, caillou) : `canUseChip` (PT, recharge, portée), `useChip`
 * (action `<puce>:<cible>`, bandage +25 PV, protéine posée sur la cible : effet de force brute 38, 2 tours). Kassbi (#0) est `kassbi`.
 * L'ordre du chef est publié sur le tableau du module (cible désignée : l'ennemi #2), sauf `published: false`.
 */
function objectiveWorld({ kassbi, id = 9, tp = 4, chips = ["bandage", "protein", "pebble"], allyAt = [5, 7], enemyAt = [10, 5], enemyId = 2, published = true }) {
	const world = makeTurnWorld({ turnNumber: 2, meName: "Bulb", ally: kassbi, allyAt, enemyAt, enemyId })
	const me = world.me
	Object.assign(me, { summoned: true, id, tp, life: 90, maxLife: 90, weapon: null, weapons: [] })
	const make = {
		bandage: () => chipOf(3, "bandage", 2, 1, 6, true, 2, 23, 28), protein: () => chipOf(8, "protein", 3, 3, 4, false, 38, 80, 100, 2),
		pebble: () => chipOf(19, "pebble", 2, 1, 5, true, 1, 2, 34), helmet: () => chipOf(21, "helmet", 3, 3, 4, false, 3, 15, 15, 2)
	}
	me.chips = chips.map((name) => make[name]())
	me.canUseChip = (chip, target) => chip.currentCooldown === 0 && chip.cost <= me.tp &&
		manhattan(me.cell, target.cell) >= chip.minRange && manhattan(me.cell, target.cell) <= chip.maxRange
	me.useChip = (chip, target) => {
		world.actions.push(`${chip.name}:${target.id}`)
		me.tp -= chip.cost
		chip.currentCooldown = chip.cooldown
		const type = chip.features[0].type
		if (type === 2) target.life = Math.min(target.maxLife, target.life + 25)
		if (type === 38) target.effects = [...(target.effects ?? []), { type: 38, value: 90, turns: 2 }]
		if (type === 1) target.life -= 18
		return 1
	}
	orders.resetTeamOrders()
	if (published) orders.publishOrders({ turn: 2, leader: 0, focus: enemyId }, "leader plan")
	return world
}
/** Kassbi (#0, 564 PV max, force 100) armé d'un gros canon (50 dégâts, 2 tirs, portée 1 à 7) : un boost lui fait gagner des dégâts. */
const kassbiLeek = (life = 210) => {
	const bigGun = { id: 91, name: "big gun", cost: 5, minRange: 1, maxRange: 7, needsLos: false, maxUses: 2, features: [{ type: 1, minValue: 50, maxValue: 50 }] }
	return {
		id: 0, name: "Kassbi", life, maxLife: 564, summoned: false, tp: 10, mp: 3, strength: 100, agility: 0, weapon: bigGun, weapons: [bigGun], chips: [],
		effects: [], launchedEffects: []
	}
}
const objectiveLine = (lines, id = 9) => lines.find((line) => line.startsWith(`[Team] objective #${id}: `)) ?? assert.fail(lines.join("\n"))

// Kassbi blessé (210/564) à portée de bandage ; son plan prévoit de se lancer sa propre protéine au tour suivant (`PlannedTurn.own` et `cast` :
// 3 PT sur 10). Avant la fiche 308 : la protéine du bulbe valait (200 x 90 / 290 x 0,88 + 0,63 x 0,33 x 90) x 1,5 = 110,0 (empilement supposé
// sur la sienne au 1er tour couvert ; le 2e, au-delà de ses tours simulés, au modèle de contact), devant bandage + caillou (2 x 25,5 + 0,4 x 18).
// Fiche 308 : le 1er tour couvert ne valait rien, 0,63 x 0,33 x 90 x 1,5 = 28,1 < 51 : le bulbe lançait le bandage. Fiche 311 (réécrit,
// décision de l'éleveur, question 17) : la protéine du bulbe bloque la sienne et lui épargne ses 3 PT, au prix moyen d'un PT de ce tour, toujours
// sans empilement : (0,88 x 200 / 10 x 3 + 0,63 x 0,33 x 90) x 1,5 = 107,3, devant le bandage : le bulbe lance sa protéine sur Kassbi.
// Fiche 153 (réécrit) : à la part servie mesurée des boosts de dégâts (0,587), 107,3 x 0,587 = 63,0, toujours devant bandage + caillou (58,2).
test("fiche 311: Kassbi wounded in bandage range, his own protein planned next turn: the bulb's protein is worth the 3 PT it saves him", () => {
	support.resetAllyTp()
	support.resetPlannedDamage()
	const world = objectiveWorld({ kassbi: kassbiLeek() })
	support.notePlannedDamage(0, [{ damage: 200, strength: 190, tp: 10, own: ["strength"], cast: [{ stat: "strength", cost: 3 }] }])
	const lines = captureLines(() => bulbTurn.playBulbTurn(BULB_PROFILE))
	assert.equal(objectiveLine(lines), "[Team] objective #9: boost:protein #0 value 63.0")
	assert.ok(world.actions.includes("protein:0") && !world.actions.includes("bandage:0"), world.actions.join(","))
	// Garde (fiche 311) : Kassbi ne prévoit aucun tir à ses deux tours couverts : les PT épargnés ne valent rien, la protéine 0 ; le bandage.
	support.resetPlannedDamage()
	const idle = objectiveWorld({ kassbi: kassbiLeek() })
	support.notePlannedDamage(0, [{ damage: 0, strength: 190, tp: 10, own: ["strength"], cast: [{ stat: "strength", cost: 3 }] },
		{ damage: 0, strength: 190, tp: 10, own: ["strength"] }])
	const none = captureLines(() => bulbTurn.playBulbTurn(BULB_PROFILE))
	assert.equal(objectiveLine(none), "[Team] objective #9: heal:bandage #0 value 51.0")
	assert.ok(idle.actions.includes("bandage:0") && !idle.actions.includes("protein:0"), idle.actions.join(","))
	// Même monde, son plan ne prévoit pas de protéine : la protéine du bulbe vaut 110,0 (fiche 153, réécrit : x 0,587, 64,6) et reste l'objectif
	// (garde).
	support.resetPlannedDamage()
	const other = objectiveWorld({ kassbi: kassbiLeek() })
	support.notePlannedDamage(0, [{ damage: 200, strength: 190 }])
	const kept = captureLines(() => bulbTurn.playBulbTurn(BULB_PROFILE))
	assert.equal(objectiveLine(kept), "[Team] objective #9: boost:protein #0 value 64.6")
	assert.ok(other.actions.includes("protein:0"), other.actions.join(","))
})

// Le livre du chef laisse, pour chaque tour simulé suivant, les caractéristiques qu'il s'y booste lui-même (ses boosts lancés à ce tour ou avant,
// encore actifs) : la protéine de Kassbi de 3 tours lancée au tour 1 couvre ses deux tours simulés suivants.
test("fiche 308: the leader's book notes the stats it boosts itself at its later simulated turns", () => {
	orders.resetTeamOrders()
	support.resetPlannedDamage()
	const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi" })
	const me = world.me
	const strength = { id: 310, name: "protein", cost: 3, cooldown: 3, currentCooldown: 0, minRange: 0, maxRange: 4, needsLos: false,
		features: [{ type: 6, minValue: 80, maxValue: 80, turns: 3 }] }
	me.chips = [strength]
	me.canUseChip = (chip) => chip.currentCooldown === 0 && chip.cost <= me.tp
	me.useChip = (chip) => { world.actions.push(`boost:${chip.name}`); me.tp -= chip.cost; chip.currentCooldown = chip.cooldown; return 1 }
	const lines = captureLines(kassbi.turn)
	const chosen = lines.find((line) => line.startsWith("[Book] chosen")) ?? ""
	assert.match(chosen, /boost:protein/, "the protein is cast this turn")
	const planned = support.plannedDamageOf(me.id)
	assert.ok(planned.length >= 1, JSON.stringify(planned))
	assert.deepEqual(planned.map((turn) => turn.own ?? []), planned.map(() => ["strength"]), JSON.stringify(planned))
	// Fiche 311 : lancée au tour 1, elle n'est relancée à aucun tour suivant (`cast` absent) ; chaque tour suivant a ses PT (`tp`).
	assert.deepEqual(planned.map((turn) => turn.cast ?? []), planned.map(() => []), JSON.stringify(planned))
	assert.ok(planned.every((turn) => turn.tp > 0), JSON.stringify(planned))
})

// Garde (fiche 308, test 2) : Kassbi a lancé sa protéine lui-même ce tour (effet de force sur lui) : la protéine du bulbe ne vaut rien, ni
// comme objectif ni dans son livre ; il ne la lance pas sur lui.
test("fiche 308 guard: Kassbi cast his own protein this turn: the bulb's objective is not its protein on him, and it does not cast it", () => {
	support.resetAllyTp()
	support.resetPlannedDamage()
	const world = objectiveWorld({ kassbi: { ...kassbiLeek(564), effects: [{ type: 38, value: 90, turns: 3 }] } })
	support.notePlannedDamage(0, [{ damage: 200, strength: 190 }])
	const lines = captureLines(() => bulbTurn.playBulbTurn(BULB_PROFILE))
	assert.doesNotMatch(objectiveLine(lines), /protein/)
	assert.ok(!world.actions.includes("protein:0"), world.actions.join(","))
})

// Fiche 308, test 4 : deux bulbes jouent l'un après l'autre ; le premier pose sa protéine sur Kassbi (son objectif), le second ne la double
// pas : son objectif est un autre (le bandage de Kassbi blessé).
test("fiche 308: two bulbs, one useful protein: the second bulb gets another objective", () => {
	support.resetAllyTp()
	support.resetPlannedDamage()
	const kassbi = kassbiLeek()
	const first = objectiveWorld({ kassbi, chips: ["bandage", "protein"] })
	support.notePlannedDamage(0, [{ damage: 200, strength: 100 }])
	const one = captureLines(() => bulbTurn.playBulbTurn(BULB_PROFILE))
	assert.match(objectiveLine(one), /: boost:protein #0 /)
	assert.ok(first.actions.includes("protein:0"), first.actions.join(","))
	const second = objectiveWorld({ kassbi, id: 10, chips: ["bandage", "protein"] })
	const two = captureLines(() => bulbTurn.playBulbTurn(BULB_PROFILE))
	assert.match(objectiveLine(two, 10), /: heal:bandage #0 /, "the protein already on Kassbi is worth nothing for the second bulb")
	assert.ok(second.actions.includes("bandage:0") && !second.actions.includes("protein:0"), second.actions.join(","))
})

// Garde (fiche 308, test 6) : sans ordre du chef sur le tableau (chef mort, tableau absent), le bulbe n'a pas d'objectif.
test("fiche 308 guard: no order of the chief on the board, no objective", () => {
	support.resetPlannedDamage()
	objectiveWorld({ kassbi: kassbiLeek(), published: false })
	const lines = captureLines(() => bulbTurn.playBulbTurn(BULB_PROFILE))
	assert.equal(objectiveLine(lines), "[Team] objective #9: none (no order)")
})

// Fiche 308 : l'ordre se combine avec le profil. Objectif bandage sur Kassbi (2 x 25,5 = 51) : l'étape qui le remplit (bandage + caillou)
// vaut 51 x 1,5 (`ORDER.suivi`) + 0,4 x 18 = 83,7 ; sans ordre (garde), 51 + 7,2 = 58,2. Même choix ici : le livre le classait déjà devant.
const stepScore = (lines) => Number(/ s (-?[\d.]+)\]$/.exec(lines.find((line) => line.startsWith("[Book] chosen")) ?? "")?.[1])
test("fiche 308: the order multiplies the profile weight of the ordered action this turn; without an order, the profile alone", () => {
	const { ORDER } = levels
	assert.equal(BULB_PROFILE.orderFactor, ORDER.suivi)
	assert.equal(ORDER.suivi, 1.5)
	for (const [published, expected] of [[true, 2 * 25.5 * ORDER.suivi + 0.4 * 18], [false, 2 * 25.5 + 0.4 * 18]]) {
		support.resetPlannedDamage()
		const world = objectiveWorld({ kassbi: kassbiLeek(), chips: ["bandage", "pebble"], published })
		const lines = captureLines(() => bulbTurn.playBulbTurn(BULB_PROFILE))
		assert.deepEqual(world.actions.filter((action) => action !== "move"), ["bandage:0", "pebble:2"], `order ${published}`)
		assert.equal(stepScore(lines).toFixed(1), expected.toFixed(1), `order ${published}: ${lines.join("\n")}`)
	}
})

// Fiche 308, test 5 : objectif hors de portée. Kassbi intact à 15 cases (protéine : portée 4 + 3 PM, hors d'atteinte), non exposé ; l'ennemi
// à 10 cases de l'autre côté (caillou : 5 + 3 PM, hors d'atteinte). Objectif : la protéine sur Kassbi (son tir prévu au tour suivant). Avant,
// la marche visait la seule zone de tir (vers l'ennemi) ; après, elle vise la zone d'où la protéine atteint Kassbi, sans lancer d'option sans
// valeur (ni casque ni protéine sur lui-même). Sans ordre (garde) : le profil seul. Fiche 308 : vers l'ennemi (zone la plus proche). Réécrit par
// la fiche 137, qui change ce comportement : chaque zone pèse ce qu'elle rapporte, la protéine sur Kassbi (1,5 x son gain sur 200 dégâts
// prévus) bien plus que le caillou (0,4 x 18) ; sans ordre aussi, il va vers Kassbi.
test("fiche 308: objective out of reach: the bulb walks toward the cells from which its protein reaches Kassbi, casting nothing worthless", () => {
	for (const published of [true, false]) {
		support.resetAllyTp()
		support.resetPlannedDamage()
		const world = objectiveWorld({ kassbi: kassbiLeek(564), chips: ["bandage", "protein", "pebble", "helmet"], allyAt: [25, 5], enemyAt: [0, 5], published })
		const me = world.me
		// Le bulbe en (10,5) : à 15 cases de Kassbi, à 10 de l'ennemi.
		me.cell.entity = null
		me.cell = world.cell(10, 5)
		me.cell.entity = me
		support.notePlannedDamage(0, [{ damage: 200, strength: 100 }])
		const lines = captureLines(() => bulbTurn.playBulbTurn(BULB_PROFILE))
		if (published) {
			assert.ok(world.actions.every((action) => action === "move"), world.actions.join(","))
			assert.match(objectiveLine(lines), /^\[Team\] objective #9: boost:protein #0 value /)
			assert.ok(me.cell.x > 10, `it walks toward Kassbi (east): ${me.cell.x},${me.cell.y}\n${lines.join("\n")}`)
		} else {
			assert.equal(objectiveLine(lines), "[Team] objective #9: none (no order)")
			assert.ok(me.cell.x > 10, `without an order, the protein zone worth more, it walks toward Kassbi (east): ${me.cell.x},${me.cell.y}\n${lines.join("\n")}`)
		}
	}
})

// Fiche 308, écart aux amis (modèle de la fiche 215, prix de la fiche 128). Bulbe en (5,5) collé à Kassbi blessé en (5,6) ; l'ennemi en (10,5)
// porte un Éclair (cercle 1, cibles 31, 32-35, portée 1 à 10 en ligne, vue). Un Éclair sur le bulbe touche Kassbi à 1 ou 2 cases de lui (case du
// milieu), pas à 3 : 2 (prix d'un PV de Kassbi, `allyHeal` du bulbe) x 0,5 (perte attendue) x 0,8 x 33,5 = 26,8 points de moins près de lui.
// Avant : le bulbe le soignait de sa case, collé à lui. Après : il le soigne à 3 cases ou plus (portée de bandage 6). Garde : un ennemi sans item
// de zone ne l'écarte pas.
test("fiche 308: an enemy flash would hit Kassbi through the bulb next to him: the bulb bandages him from 3 cells or more; no area item: it stays", () => {
	for (const flash of [true, false]) {
		support.resetPlannedDamage()
		const world = objectiveWorld({ kassbi: kassbiLeek(), chips: ["bandage"], allyAt: [5, 6], enemyId: flash ? 77 : 78 })
		if (flash) {
			world.enemy.chips = [{
				id: 7, name: "flash", cost: 3, cooldown: 1, currentCooldown: 0, minRange: 1, maxRange: 10, needsLos: true, launchType: 1, area: 3, maxUses: -1,
				features: [{ type: 1, minValue: 32, maxValue: 35, turns: 0, targets: 31, modifiers: 0 }]
			}]
		}
		const lines = captureLines(() => bulbTurn.playBulbTurn(BULB_PROFILE))
		assert.ok(world.actions.includes("bandage:0"), `${flash}: ${world.actions.join(",")}\n${lines.join("\n")}`)
		const gap = manhattan(world.me.cell, world.ally.cell)
		if (flash) assert.ok(gap >= 3, `with the enemy flash the bulb ends 3 cells or more from Kassbi: ${gap}\n${lines.join("\n")}`)
		else assert.equal(gap, 1, "without an area item it bandages from its cell")
	}
})

// 13 décembre 2026, combats d'équipe 6 contre 6 (55786360, 55786859, 55788771) : nos deux comptes avaient chacun leur chef (Kassbi et
// GrosPoivreau), avec deux cibles différentes à 13 tours sur 24. Un poireau allié d'un autre compte qui parle nos messages est des nôtres :
// un seul chef, un seul ordre. Avant : `electLeader` ne retenait que les poireaux du même `farmerID`.
test("kin: an allied leek of another account that speaks our messages joins our team; one leader for both accounts", () => {
	const leek = (id, name, farmerID, level) => ({ id, name, life: 300, level, summoned: false, farmerID })
	const kassbi = leek(0, "Kassbi", 98285, 112), protector = leek(1, "Poireautecteur", 98285, 58)
	const gros = leek(2, "GrosPoivreau", 17875, 151), psy = leek(4, "PsyKeDiLeek", 17875, 53)
	const stranger = leek(7, "Zombizou", 512, 300), turret = { id: 6, name: "turret", life: 1000, level: 1, summoned: false, farmerID: -1 }
	const enemy = leek(9, "Foe", 777, 100)
	const saved = { Fight: globalThis.Fight, Network: globalThis.Network, Message: globalThis.Message }
	const tagged = (author, tag) => ({ author, type: 13, params: [tag, 1, 2, 3] })
	let inbox = []
	const play = (me, turn) => {
		globalThis.Fight = { me, turn, getAllies: () => [kassbi, protector, gros, psy, stranger, turret] }
		return roles.electLeader(roles.teamMembers())
	}
	try {
		roles.resetSpeakers()
		globalThis.Message = { Type: { CUSTOM: 13 } }
		globalThis.Network = { sendAll() {}, getMessages: () => inbox }
		// Rien entendu : chaque compte a son chef (GrosPoivreau : plus haut niveau de son compte).
		assert.equal(play(psy, 1), 2)
		assert.equal(play(protector, 1), 0)
		// PsyKeDiLeek entend Kassbi et Poireautecteur (notre étiquette), un étranger et un ennemi (autre étiquette ou hors du camp) : Kassbi est chef.
		inbox = [tagged(kassbi, "kassbi-orders-1"), tagged(protector, "kassbi-profile-1"), tagged(stranger, "other-ai"), tagged(enemy, "kassbi-orders-1"),
			tagged(turret, "kassbi-profile-1")]
		const lines = captureLines(() => assert.equal(play(psy, 2), 0))
		assert.equal(lines.filter((text) => text.startsWith("[Team] ally #")).length, 2, "une ligne par allié reconnu")
		const members = roles.teamMembers()
		assert.deepEqual(members.map((m) => [m.id, m.ours, m.kin]), [[0, false, true], [1, false, true], [2, true, true], [4, true, true], [7, false, false], [6, false, false]])
		// Kassbi mort : le plus haut niveau des nôtres prend la relève (GrosPoivreau 151, pas Poireautecteur 58 au plus petit `id`).
		kassbi.life = 0
		assert.equal(play(psy, 3), 2)
		// Une tourelle (`farmerID` -1) ne reconnaît personne à ses messages : elle reste son propre chef.
		kassbi.life = 300
		roles.resetSpeakers()
		assert.equal(play(turret, 2), 6)
	} finally {
		Object.assign(globalThis, saved)
		roles.resetSpeakers()
	}
})
