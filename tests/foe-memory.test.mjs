import assert from "node:assert/strict"
import test from "node:test"

// Mémoire des adversaires entre combats (`src/Brain/FoeMemory.ts`) : registre « foes » tenu au tour 1 et en fin de combat,
// équipement `Anti_Mage_<poireau>` dans `beforeFight()`.
globalThis.Color = { rgb: () => 0 }
globalThis.Debug = { log() {}, pause() {} }
globalThis.Bulb = class Bulb {}
globalThis.Turret = class Turret {}
globalThis.Chest = class Chest {}

const {
	MAGE_MAGIC_MIN, HEALER_WISDOM_MIN, TANK_RESISTANCE_MIN, FOES_REGISTER, FOES_REGISTER_MAX, FOE_COUNT_MAX, MAGES_REGISTER, MAGE_LOADOUT_PREFIX,
	mageLoadoutName, foeType, formatFoe, parseFoe, findFoe, foeTypes, updateFoes, fightResult, recordResult, enemyLeeks, sightedFoes,
	applyFoeLoadout, noteFoes, recordFightResult
} = await import("../dist/Brain/FoeMemory.js")

const foe = (leekId, type, name = `leek${leekId}`) => ({ leekId, type, name })
/** Entité ennemie telle que le jeu la donne (caractéristiques null : masquées pendant `beforeFight()`). */
const entity = (leekID, name, magic = null, wisdom = magic === null ? null : 0, resistance = magic === null ? null : 0) =>
	({ leekID, name, magic, wisdom, resistance, side: 1 })

/** Monde minimal des hooks : registres en mémoire, ennemis donnés, appels de `setLoadout` notés, lignes du journal gardées. */
function world({ foes = null, mages = null, enemies = [], setLoadout = () => true, winner = -1, side = 0 }) {
	const store = new Map()
	if (foes !== null) store.set(FOES_REGISTER, foes)
	if (mages !== null) store.set(MAGES_REGISTER, mages)
	const calls = []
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
		turn: 1,
		winner,
		me: { name: "Kassbi", side, setLoadout: (...args) => { calls.push(args); return setLoadout(...args) } },
		getEnemies: () => enemies
	}
	return { store, calls, writes, lines }
}

test("constantes de la règle", () => {
	assert.equal(MAGE_MAGIC_MIN, 150)
	assert.equal(HEALER_WISDOM_MIN, 200)
	assert.equal(TANK_RESISTANCE_MIN, 200)
	assert.equal(FOES_REGISTER, "foes")
	assert.equal(FOES_REGISTER_MAX, 4800)
	assert.equal(FOE_COUNT_MAX, 99)
	assert.equal(MAGES_REGISTER, "mages")
	assert.equal(MAGE_LOADOUT_PREFIX, "Anti_Mage_")
	assert.equal(mageLoadoutName("Kassbi"), "Anti_Mage_Kassbi")
})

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

test("types connus des ennemis présents", () => {
	const value = "7:S:0.0.0:0.0.0,11:M:0.0.0:0.0.0"
	const enemies = [{ leekId: 1, name: "a" }, { leekId: 11, name: "Merlin" }, { leekId: null, name: "anon" }, { leekId: 7, name: "Doc" }]
	assert.deepEqual(foeTypes(value, enemies).map((known) => [known.enemy.name, known.type]), [["Merlin", "M"], ["Doc", "S"]])
	assert.deepEqual(foeTypes(null, enemies), [])
})

test("hook : M connu -> setLoadout(\"Anti_Mage_<nom>\", false) ; S, T, F connus, inconnu ou registre absent -> aucun appel", () => {
	const known = world({ foes: "7:F:0.0.0:0.0.0,11:M:0.0.0:0.0.0", enemies: [entity(11, "Merlin")] })
	applyFoeLoadout()
	assert.deepEqual(known.calls, [["Anti_Mage_Kassbi", false]])
	assert.deepEqual(known.lines, ["[Loadout] Anti_Mage_Kassbi: Merlin known -> applied"])
	assert.deepEqual(known.writes, [])
	const others = world({ foes: "7:S:0.0.0:0.0.0,8:T:0.0.0:0.0.0,9:F:0.0.0:0.0.0", enemies: [entity(7, "s"), entity(8, "t"), entity(9, "f"), entity(12, "new")] })
	applyFoeLoadout()
	assert.deepEqual(others.calls, [])
	assert.deepEqual(others.lines, [])
	const absent = world({ enemies: [entity(11, "Merlin")] })
	applyFoeLoadout()
	assert.deepEqual(absent.calls, [])
	// Un bulbe ennemi dont l'id serait dans le registre ne déclenche rien.
	const bulb = world({ foes: "11:M:0.0.0:0.0.0", enemies: [Object.assign(new globalThis.Bulb(), entity(11, "bulb"))] })
	applyFoeLoadout()
	assert.deepEqual(bulb.calls, [])
})

test("hook avant migration : registre « foes » absent, l'ancien « mages » décide ; présent, il n'est plus lu", () => {
	const legacy = world({ mages: "7,11", enemies: [entity(11, "Merlin")] })
	applyFoeLoadout()
	assert.deepEqual(legacy.calls, [["Anti_Mage_Kassbi", false]])
	const unknown = world({ mages: "7,11", enemies: [entity(1, "Other")] })
	applyFoeLoadout()
	assert.deepEqual(unknown.calls, [])
	const migrated = world({ foes: "11:F:0.0.0:0.0.0", mages: "11", enemies: [entity(11, "Merlin")] })
	applyFoeLoadout()
	assert.deepEqual(migrated.calls, [])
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

test("afterFight : le triplet compté suit l'équipement appliqué par beforeFight de ce combat", () => {
	const merlin = [entity(11, "Merlin")]
	const applied = world({ foes: "11:M:0.0.0:0.0.0", enemies: merlin, winner: 0, side: 0 })
	applyFoeLoadout()
	recordFightResult()
	assert.equal(applied.store.get(FOES_REGISTER), "11:M:0.0.0:1.0.0")
	assert.equal(applied.lines.at(-1), "[Foes] result V vs Merlin (loadout anti-mage)")
	// Équipement refusé (absent du site) : le combat s'est joué en équipement porté.
	const refused = world({ foes: "11:M:0.0.0:0.0.0", enemies: merlin, setLoadout: () => false, winner: 1, side: 0 })
	applyFoeLoadout()
	recordFightResult()
	assert.equal(refused.store.get(FOES_REGISTER), "11:M:0.1.0:0.0.0")
	assert.equal(refused.lines.at(-1), "[Foes] result D vs Merlin (loadout normal)")
	// Combat suivant sans mage : l'équipement appliqué au combat d'avant n'est pas retenu.
	world({ foes: "11:M:0.0.0:0.0.0", enemies: merlin })
	applyFoeLoadout()
	const brute = world({ foes: "12:F:0.0.0:0.0.0", enemies: [entity(12, "Brute")], winner: -1, side: 0 })
	applyFoeLoadout()
	recordFightResult()
	assert.equal(brute.store.get(FOES_REGISTER), "12:F:0.0.1:0.0.0")
	assert.equal(brute.lines.at(-1), "[Foes] result N vs Brute (loadout normal)")
	// Résultat indéterminable, ou aucun ennemi noté : rien n'est écrit.
	const unknown = world({ foes: "12:F:0.0.0:0.0.0", enemies: [entity(12, "Brute")], winner: -2, side: 0 })
	recordFightResult()
	assert.deepEqual(unknown.writes, [])
	const stranger = world({ foes: "12:F:0.0.0:0.0.0", enemies: [entity(13, "Other")], winner: 0, side: 0 })
	recordFightResult()
	assert.deepEqual(stranger.writes, [])
	assert.deepEqual(stranger.lines, [])
})

test("afterFight : la ligne du résultat sort même après un tour de bulbe au journal réduit", async () => {
	const { setBulbTurnLogging } = await import("../dist/Toolbox/Logger.js")
	const after = world({ foes: "12:F:0.0.0:0.0.0", enemies: [entity(12, "Brute")], winner: 0, side: 0 })
	setBulbTurnLogging(true)
	recordFightResult()
	assert.deepEqual(after.lines, ["[Foes] result V vs Brute (loadout normal)"])
})

test("registre illisible ou natif qui lève : rien ne sort, rien n'est appliqué", () => {
	const garbage = world({ foes: "###,11,:M:,11:M", enemies: [entity(11, "Merlin", 300)], winner: 0, side: 0 })
	assert.doesNotThrow(() => applyFoeLoadout())
	assert.doesNotThrow(() => recordFightResult())
	assert.deepEqual(garbage.calls, [])
	assert.deepEqual(garbage.writes, [])
	// Le tour 1 réécrit un registre propre.
	assert.doesNotThrow(() => noteFoes())
	assert.equal(garbage.store.get(FOES_REGISTER), "11:M:0.0.0:0.0.0")
	const refused = world({ foes: "11:M:0.0.0:0.0.0", enemies: [entity(11, "Merlin")], setLoadout: () => false })
	assert.doesNotThrow(() => applyFoeLoadout())
	assert.deepEqual(refused.calls, [["Anti_Mage_Kassbi", false]])
	world({ foes: "11:M:0.0.0:0.0.0", enemies: [entity(11, "Merlin")], setLoadout: () => { throw new Error("loadout") } })
	assert.doesNotThrow(() => applyFoeLoadout())
	globalThis.Registers = { get: () => { throw new Error("register") } }
	assert.doesNotThrow(() => applyFoeLoadout())
	assert.doesNotThrow(() => noteFoes())
	assert.doesNotThrow(() => recordFightResult())
	world({ foes: "11:M:0.0.0:0.0.0" })
	globalThis.Fight.getEnemies = () => { throw new Error("enemies") }
	assert.doesNotThrow(() => applyFoeLoadout())
	assert.doesNotThrow(() => noteFoes())
	assert.doesNotThrow(() => recordFightResult())
})

test("chaque IA de Main exporte beforeFight et afterFight à côté de turn", async () => {
	for (const name of ["Kassbi_Book", "Kassbi_Subordinate", "Alcoleek_Book", "GrosPoivreau_Book", "Poireaujectile_Book", "Poireautecteur_Book", "Psykedeleek_Book"]) {
		const entry = await import(`../dist/Main/${name}.js`)
		assert.equal(typeof entry.turn, "function", name)
		assert.equal(typeof entry.beforeFight, "function", name)
		assert.equal(typeof entry.afterFight, "function", name)
	}
})
