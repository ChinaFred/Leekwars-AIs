import assert from "node:assert/strict"
import test from "node:test"

// Mémoires entre combats : adversaires (`src/Brain/FoeMemory.ts`, registre « foes » tenu au tour 1 et en fin de combat) et nos propres
// résultats par genre de combat et profil, avec le bilan du hook d'après-combat (`src/Brain/FightRecord.ts`, registre « results »).
globalThis.Color = { rgb: () => 0 }
globalThis.Debug = { log() {}, pause() {} }
globalThis.Bulb = class Bulb {}
globalThis.Turret = class Turret {}
globalThis.Chest = class Chest {}

const {
	MAGE_MAGIC_MIN, HEALER_WISDOM_MIN, TANK_RESISTANCE_MIN, FOES_REGISTER, FOES_REGISTER_MAX, FOE_COUNT_MAX, MAGES_REGISTER,
	foeType, formatFoe, parseFoe, findFoe, updateFoes, fightResult, recordResult, enemyLeeks, sightedFoes, noteFoes, recordFightResult
} = await import("../dist/Brain/FoeMemory.js")
const { RESULTS_REGISTER, RESULTS_REGISTER_MAX, fightKind, profileKey, tallyOf, recordOwnResult, noteFightProfile, closeFight } = await import("../dist/Brain/FightRecord.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")

const foe = (leekId, type, name = `leek${leekId}`) => ({ leekId, type, name })
/** Entité ennemie telle que le jeu la donne (caractéristiques null : masquées pendant `beforeFight()`). */
const entity = (leekID, name, magic = null, wisdom = magic === null ? null : 0, resistance = magic === null ? null : 0) =>
	({ leekID, name, magic, wisdom, resistance, side: 1 })

/** Monde minimal des hooks : registres en mémoire, ennemis donnés, appels de `setLoadout` notés, lignes du journal gardées. */
function world({ foes = null, mages = null, results = null, enemies = [], winner = -1, side = 0, type = 0, context = 2 }) {
	const store = new Map()
	if (foes !== null) store.set(FOES_REGISTER, foes)
	if (mages !== null) store.set(MAGES_REGISTER, mages)
	if (results !== null) store.set(RESULTS_REGISTER, results)
	const writes = []
	const lines = []
	// Une ligne `system` sans couleur sort par `console.log` (`Logger.emit`).
	console.log = (value) => lines.push(String(value))
	globalThis.Registers = {
		get: (key) => store.get(key) ?? null,
		set: (key, value) => { writes.push([key, value]); store.set(key, value); return true },
		delete: (key) => { writes.push([key, null]); return store.delete(key) }
	}
	globalThis.Fight = {
		turn: 7,
		winner,
		type,
		context,
		me: { name: "Kassbi", side, life: 340, maxLife: 1066 },
		getEnemies: () => enemies
	}
	return { store, writes, lines }
}

test("format d'une entrée : id:T:v.d.n:v.d.n, relue à l'identique", () => {
	const entry = { id: 11, type: "M", normal: [3, 2, 1], antiMage: [4, 0, 5] }
	assert.equal(formatFoe(entry), "11:M:3.2.1:4.0.5")
	assert.deepEqual(parseFoe("11:M:3.2.1:4.0.5"), entry)
	for (const bad of ["", "11", "11:X:0.0.0:0.0.0", "11:M:0.0:0.0.0", "a:M:0.0.0:0.0.0", "11:M:0.0.0:0.0.0:1"]) assert.equal(parseFoe(bad), null, bad)
	// Un id n'est pas reconnu dans un id plus long (1 dans 11, 11 dans 111).
	const value = "111:F:0.0.0:0.0.0,11:M:1.0.0:0.0.0"
	assert.equal(findFoe(value, 1), null)
	assert.equal(findFoe(value, 11)?.type, "M")
	assert.equal(findFoe(value, 111)?.type, "F")
	assert.equal(findFoe(null, 11), null)
})

test("type aux seuils : magie 149/150, sagesse 199/200, résistance 199/200, dans cet ordre", () => {
	assert.equal(foeType(150, 0, 0), "M")
	assert.equal(foeType(149, 0, 0), "F")
	assert.equal(foeType(149, 200, 0), "S")
	assert.equal(foeType(149, 199, 0), "F")
	assert.equal(foeType(0, 199, 200), "T")
	assert.equal(foeType(0, 199, 199), "F")
	// Priorités : magie avant sagesse, sagesse avant résistance.
	assert.equal(foeType(150, 500, 500), "M")
	assert.equal(foeType(0, 200, 500), "S")
})

test("bulbe, tourelle et coffre ne sont pas des poireaux ; caractéristiques illisibles : type null", () => {
	const stats = { magic: 300, wisdom: 0, resistance: 0 }
	const bulb = Object.assign(new globalThis.Bulb(), { leekID: 5, name: "bulb", ...stats })
	const turret = Object.assign(new globalThis.Turret(), { leekID: 6, name: "turret", ...stats })
	const chest = Object.assign(new globalThis.Chest(), { leekID: 7, name: "chest", ...stats })
	const summoned = { leekID: 8, name: "summoned", summoned: true, ...stats }
	const mage = { leekID: 9, name: "mage", ...stats }
	const all = [bulb, turret, chest, summoned, mage, entity(10, "masked")]
	assert.deepEqual(enemyLeeks(all), [{ leekId: 9, name: "mage" }, { leekId: 10, name: "masked" }])
	assert.deepEqual(sightedFoes(all), [{ leekId: 9, name: "mage", type: "M" }, { leekId: 10, name: "masked", type: null }])
})

test("tour 1 : nouvelle entrée, entrée revue en queue, type réécrit, compteurs gardés", () => {
	const first = updateFoes(null, null, [foe(11, "M"), foe(12, "F"), foe(null, "M"), foe(11, "M"), foe(13, null)])
	assert.equal(first.value, "11:M:0.0.0:0.0.0,12:F:0.0.0:0.0.0")
	assert.deepEqual(first.notes.map((note) => [note.foe.leekId, note.type, note.previous]), [[11, "M", null], [12, "F", null]])
	const again = updateFoes("11:M:2.1.0:0.3.0,12:F:1.0.0:0.0.0,13:T:0.0.0:0.0.0", null, [foe(11, "F")])
	// Entrée du milieu revue : elle passe en queue, virgules recousues.
	assert.equal(updateFoes("11:M:0.0.0:0.0.0,12:F:1.0.0:0.0.0,13:T:0.0.0:0.0.0", null, [foe(12, "S")]).value, "11:M:0.0.0:0.0.0,13:T:0.0.0:0.0.0,12:S:1.0.0:0.0.0")
	assert.equal(again.value, "12:F:1.0.0:0.0.0,13:T:0.0.0:0.0.0,11:F:2.1.0:0.3.0")
	assert.equal(again.notes[0].previous.type, "M")
	// Déjà en queue, même type : la valeur ne change pas.
	const same = "12:F:1.0.0:0.0.0,11:M:2.1.0:0.3.0"
	assert.equal(updateFoes(same, null, [foe(11, "M")]).value, same)
	// Type illisible : l'entrée n'est ni créée ni déplacée.
	assert.equal(updateFoes(same, null, [foe(12, null), foe(14, null)]).value, same)
})

test("migration : les ids de l'ancien registre « mages » entrent en M, sans écraser une entrée présente", () => {
	const update = updateFoes(null, "7,11,x,,7", [foe(11, "F"), foe(12, "S")])
	assert.equal(update.value, "7:M:0.0.0:0.0.0,11:F:0.0.0:0.0.0,12:S:0.0.0:0.0.0")
	assert.equal(updateFoes("7:T:1.0.0:0.0.0", "7,8", []).value, "7:T:1.0.0:0.0.0,8:M:0.0.0:0.0.0")
})

test("au plafond, les entrées les plus anciennes sortent ; une entrée revue est en queue et reste", () => {
	const entries = []
	for (let id = 100000; entries.join(",").length + 23 <= FOES_REGISTER_MAX; id++) entries.push(`${id}:F:1.0.0:0.0.0`)
	const full = entries.join(",")
	// La plus ancienne (100000) est revue : elle repasse en queue ; le nouveau venu fait sortir la suivante (100001).
	const update = updateFoes(full, null, [foe(100000, "T"), foe(999999, "M")])
	assert.ok(update.value.length <= FOES_REGISTER_MAX)
	assert.ok(update.value.endsWith(",100000:T:1.0.0:0.0.0,999999:M:0.0.0:0.0.0"))
	assert.ok(update.value.startsWith("100002:"))
	assert.equal(findFoe(update.value, 100001), null)
})

test("tour 1 : registre écrit seulement s'il change, ancien registre repris puis supprimé, lignes du journal", () => {
	const first = world({ mages: "7", enemies: [entity(11, "Merlin", 150), entity(12, "Brute", 149), entity(13, "Doc", 0, 200), entity(14, "Wall", 0, 0, 200)] })
	noteFoes()
	assert.deepEqual(first.writes, [
		[FOES_REGISTER, "7:M:0.0.0:0.0.0,11:M:0.0.0:0.0.0,12:F:0.0.0:0.0.0,13:S:0.0.0:0.0.0,14:T:0.0.0:0.0.0"],
		[MAGES_REGISTER, null]
	])
	assert.deepEqual(first.lines, ["[Foes] +Merlin M", "[Foes] +Brute F", "[Foes] +Doc S", "[Foes] +Wall T"])
	const same = world({ foes: "11:M:2.1.0:1.3.1", mages: "99", enemies: [entity(11, "Merlin", 200)] })
	noteFoes()
	// Registre « foes » présent : rien à écrire, et l'ancien registre n'est plus touché.
	assert.deepEqual(same.writes, [])
	assert.deepEqual(same.lines, ["[Foes] Merlin M seen 8 (2.1.0 | 1.3.1)"])
	const changed = world({ foes: "11:M:2.1.0:1.3.1", enemies: [entity(11, "Merlin", 10)] })
	noteFoes()
	assert.deepEqual(changed.writes, [[FOES_REGISTER, "11:F:2.1.0:1.3.1"]])
	assert.deepEqual(changed.lines, ["[Foes] Merlin F seen 8 (2.1.0 | 1.3.1)", "[Foes] Merlin M->F"])
	const none = world({ enemies: [entity(null, "anon", 300)] })
	noteFoes()
	assert.deepEqual(none.writes, [])
})

test("résultat pour mon camp : gagnant = mon côté, autre côté, -1 nul, sinon indéterminable", () => {
	assert.equal(fightResult(0, 0), "V")
	assert.equal(fightResult(1, 0), "D")
	assert.equal(fightResult(3, 3), "V")
	assert.equal(fightResult(-1, 0), "N")
	for (const [winner, side] of [[-2, 0], [undefined, 0], [null, 0], ["1", 1], [1.5, 1], [1, null], [1, undefined]]) assert.equal(fightResult(winner, side), null)
})

test("compteurs après victoire, défaite, nul, selon l'équipement ; plafond 99 ; ennemi sans entrée laissé", () => {
	const value = "7:F:0.0.0:0.0.0,11:M:1.2.3:4.5.6,111:T:9.9.9:9.9.9"
	const enemies = [{ leekId: 11, name: "Merlin" }, { leekId: 50, name: "new" }, { leekId: null, name: "anon" }]
	assert.equal(recordResult(value, enemies, "V", false).value, "7:F:0.0.0:0.0.0,11:M:2.2.3:4.5.6,111:T:9.9.9:9.9.9")
	assert.equal(recordResult(value, enemies, "D", false).value, "7:F:0.0.0:0.0.0,11:M:1.3.3:4.5.6,111:T:9.9.9:9.9.9")
	assert.equal(recordResult(value, enemies, "N", false).value, "7:F:0.0.0:0.0.0,11:M:1.2.4:4.5.6,111:T:9.9.9:9.9.9")
	assert.equal(recordResult(value, enemies, "V", true).value, "7:F:0.0.0:0.0.0,11:M:1.2.3:5.5.6,111:T:9.9.9:9.9.9")
	assert.equal(recordResult(value, enemies, "D", true).value, "7:F:0.0.0:0.0.0,11:M:1.2.3:4.6.6,111:T:9.9.9:9.9.9")
	assert.equal(recordResult(value, enemies, "N", true).value, "7:F:0.0.0:0.0.0,11:M:1.2.3:4.5.7,111:T:9.9.9:9.9.9")
	assert.deepEqual(recordResult(value, enemies, "V", false).recorded.map((enemy) => enemy.name), ["Merlin"])
	// Plusieurs ennemis, le même deux fois : chacun compté une fois.
	const team = [{ leekId: 7, name: "a" }, { leekId: 111, name: "b" }, { leekId: 7, name: "a" }]
	assert.equal(recordResult(value, team, "D", false).value, "7:F:0.1.0:0.0.0,11:M:1.2.3:4.5.6,111:T:9.10.9:9.9.9")
	assert.equal(recordResult("11:M:99.98.0:0.0.0", enemies, "V", false).value, "11:M:99.98.0:0.0.0")
	assert.equal(recordResult("11:M:99.98.0:0.0.0", enemies, "D", false).value, "11:M:99.99.0:0.0.0")
	assert.equal(recordResult("11:M:500.0.0:0.0.0", enemies, "N", false).value, "11:M:99.0.1:0.0.0")
})


test("fin de combat : résultat compté pour chaque ennemi noté, mémoire rendue pour le bilan ; rien sans résultat ni entrée", () => {
	const won = world({ foes: "11:M:2.1.0:0.0.0,12:F:0.0.0:0.0.0", enemies: [entity(11, "Merlin"), entity(12, "Brute"), entity(13, "Inconnu")] })
	assert.deepEqual(recordFightResult("V"), ["Merlin M 3.1.0", "Brute F 1.0.0"])
	assert.deepEqual(won.writes, [[FOES_REGISTER, "11:M:3.1.0:0.0.0,12:F:1.0.0:0.0.0"]])
	const none = world({ foes: "11:M:2.1.0:0.0.0", enemies: [entity(11, "Merlin")] })
	assert.deepEqual(recordFightResult(null), [])
	assert.deepEqual(none.writes, [])
	const stranger = world({ foes: "11:M:2.1.0:0.0.0", enemies: [entity(99, "Autre")] })
	assert.deepEqual(recordFightResult("D"), [])
	assert.deepEqual(stranger.writes, [])
})

test("nos résultats : genre du combat, empreinte du profil, compteur par genre et profil, entrée jouée en queue, plafond", () => {
	assert.equal(fightKind(0, 2), "solo-potager")
	assert.equal(fightKind(2, 3), "equipe-tournoi")
	assert.equal(fightKind(7, 2), "colosse-potager")
	assert.equal(fightKind(42, undefined), "42-?")
	const base = new LeekProfile({})
	const other = new LeekProfile({ attack: 2 })
	assert.match(profileKey(base), /^[0-9a-z]{5}$/)
	assert.equal(profileKey(base), profileKey(new LeekProfile({})))
	assert.notEqual(profileKey(base), profileKey(other))
	let value = recordOwnResult(null, "solo-potager", "aaaaa", "V")
	assert.equal(value, "solo-potager:aaaaa:1.0.0")
	value = recordOwnResult(value, "equipe-potager", "aaaaa", "D")
	value = recordOwnResult(value, "solo-potager", "bbbbb", "N")
	value = recordOwnResult(value, "solo-potager", "aaaaa", "V")
	assert.equal(value, "equipe-potager:aaaaa:0.1.0,solo-potager:bbbbb:0.0.1,solo-potager:aaaaa:2.0.0")
	assert.deepEqual(tallyOf(value, "solo-potager", "aaaaa"), [2, 0, 0])
	assert.deepEqual(tallyOf(value, "solo-tournoi", "aaaaa"), [0, 0, 0])
	assert.deepEqual(tallyOf("###", "solo-potager", "aaaaa"), [0, 0, 0])
	let long = ""
	for (let index = 0; index < 200; index++) long = recordOwnResult(long, `genre${index}`, "aaaaa", "V")
	assert.ok(long.length <= RESULTS_REGISTER_MAX)
	assert.ok(long.endsWith("genre199:aaaaa:1.0.0"))
	assert.deepEqual(tallyOf(long, "genre0", "aaaaa"), [0, 0, 0])
})

test("tour 1 puis hook d'après-combat : ligne [Results], deux registres comptés, ligne [Bilan], même après un tour de bulbe", async () => {
	const { setBulbTurnLogging } = await import("../dist/Toolbox/Logger.js")
	const profile = new LeekProfile({})
	const key = profileKey(profile)
	const fight = world({ foes: "12:F:0.0.0:0.0.0", results: `solo-potager:${key}:4.2.0`, enemies: [entity(12, "Brute", 0)], winner: 0, side: 0 })
	noteFightProfile(profile)
	assert.deepEqual(fight.lines, [`[Results] solo-potager profil ${key} : 4.2.0 (v.d.n avant ce combat)`])
	setBulbTurnLogging(true)
	closeFight()
	assert.equal(fight.store.get(RESULTS_REGISTER), `solo-potager:${key}:5.2.0`)
	assert.equal(fight.store.get(FOES_REGISTER), "12:F:1.0.0:0.0.0")
	assert.equal(fight.lines[1], `[Bilan] victoire | solo-potager | tour 7 | vie 340/1066 | profil ${key} (5.2.0) | vs Brute F 1.0.0`)
	// Chasse au coffre réussie (gagnant -2) : rien n'est compté, le bilan le dit.
	const chest = world({ foes: "12:F:0.0.0:0.0.0", enemies: [entity(12, "Brute")], winner: -2, side: 0, type: 6 })
	closeFight()
	assert.deepEqual(chest.writes, [])
	assert.match(chest.lines[0], /^\[Bilan\] resultat indetermine \| coffres-potager /)
})

test("registre illisible ou natif qui lève : rien ne sort, le tour 1 réécrit un registre propre", () => {
	const garbage = world({ foes: "###,11,:M:,11:M", enemies: [entity(11, "Merlin", 300)], winner: 0, side: 0 })
	assert.doesNotThrow(() => closeFight())
	assert.equal(garbage.store.get(FOES_REGISTER), "###,11,:M:,11:M")
	assert.doesNotThrow(() => noteFoes())
	assert.ok(garbage.store.get(FOES_REGISTER).endsWith("11:M:0.0.0:0.0.0"))
	globalThis.Registers = { get: () => { throw new Error("register") } }
	assert.doesNotThrow(() => noteFoes())
	assert.doesNotThrow(() => noteFightProfile(new LeekProfile({})))
	assert.doesNotThrow(() => closeFight())
	world({ foes: "11:M:0.0.0:0.0.0" })
	globalThis.Fight.getEnemies = () => { throw new Error("enemies") }
	assert.doesNotThrow(() => noteFoes())
	assert.doesNotThrow(() => closeFight())
})

test("fin de combat : les registres d'essai Before et After sont effacés s'ils existent, les autres gardés", () => {
	const fight = world({ foes: "12:F:0.0.0:0.0.0", enemies: [entity(12, "Brute")], winner: 0, side: 0 })
	fight.store.set("Before", "Ok")
	fight.store.set("After", "ok")
	closeFight()
	assert.ok(!fight.store.has("Before") && !fight.store.has("After"))
	assert.ok(fight.store.has(FOES_REGISTER))
	const clean = world({ enemies: [], winner: 0, side: 0 })
	closeFight()
	assert.ok(!clean.writes.some(([, value]) => value === null))
})
