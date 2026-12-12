import assert from "node:assert/strict"
import test from "node:test"

// Mémoire des mages entre combats (`src/Brain/MageLoadout.ts`) : registre « mages » tenu au tour 1, équipement `Anti_Mage_<poireau>` dans `beforeFight()`.
globalThis.Color = { rgb: () => 0 }
globalThis.Debug = { log() {}, pause() {} }
globalThis.Bulb = class Bulb {}
globalThis.Turret = class Turret {}
globalThis.Chest = class Chest {}

const { MAGE_MAGIC_MIN, MAGES_REGISTER, MAGE_LOADOUT_PREFIX, mageLoadoutName, MAGES_REGISTER_MAX, knownMage, updateMages, enemyLeeks, applyMageLoadout, noteMages } =
	await import("../dist/Brain/MageLoadout.js")

const leek = (leekId, magic, name = `leek${leekId}`) => ({ leekId, magic, name })

/** Monde minimal du hook : registres en mémoire, ennemis donnés, appels de `setLoadout` notés. */
function world(register, enemies, setLoadout) {
	const store = new Map(register === null ? [] : [[MAGES_REGISTER, register]])
	const calls = []
	const writes = []
	globalThis.Registers = {
		get: (key) => store.get(key) ?? null,
		set: (key, value) => { writes.push(value); store.set(key, value); return true },
		delete: (key) => { writes.push(null); return store.delete(key) }
	}
	globalThis.Fight = {
		turn: 1,
		me: { name: "Kassbi", setLoadout: (...args) => { calls.push(args); return setLoadout(...args) } },
		getEnemies: () => enemies
	}
	return { store, calls, writes }
}

test("constantes de la règle", () => {
	assert.equal(MAGE_MAGIC_MIN, 150)
	assert.equal(MAGES_REGISTER, "mages")
	assert.equal(MAGE_LOADOUT_PREFIX, "Anti_Mage_")
	assert.equal(mageLoadoutName("Kassbi"), "Anti_Mage_Kassbi")
	assert.ok(MAGES_REGISTER_MAX <= 5000)
})

test("magie 150 notée, 149 non ; id inconnu ignoré ; pas de doublon", () => {
	const update = updateMages(null, [leek(11, 150), leek(12, 149), leek(null, 400), leek(11, 150)])
	assert.equal(update.value, "11")
	assert.deepEqual(update.added.map((enemy) => enemy.leekId), [11])
	// Déjà noté : rien ne change, la valeur lue est rendue telle quelle.
	const again = updateMages("7,11", [leek(11, 300)])
	assert.equal(again.value, "7,11")
	assert.equal(again.added.length + again.removed.length, 0)
	// Un id n'est pas reconnu dans un id plus long (1 dans 11).
	assert.equal(updateMages("11", [leek(1, 200)]).value, "11,1")
})

test("un ex-mage sort du registre ; magie illisible : rien", () => {
	const update = updateMages("7,11,13", [leek(11, 149)])
	assert.equal(update.value, "7,13")
	assert.deepEqual(update.removed.map((enemy) => enemy.leekId), [11])
	assert.equal(updateMages("7,11", [leek(11, null)]).value, "7,11")
})

test("au plafond, les ids les plus anciens sortent en tête", () => {
	const ids = []
	for (let id = 100000; ids.join(",").length + 7 <= MAGES_REGISTER_MAX; id++) ids.push(id)
	const full = ids.join(",")
	const update = updateMages(full, [leek(999999, 200)])
	assert.ok(update.value.length <= MAGES_REGISTER_MAX)
	assert.ok(update.value.endsWith(",999999"))
	assert.ok(!update.value.startsWith("100000,"))
	assert.ok(update.value.startsWith("100001,"))
})

test("bulbe, tourelle et coffre ne sont pas des poireaux", () => {
	const bulb = Object.assign(new globalThis.Bulb(), { leekID: 5, magic: 300, name: "bulb" })
	const turret = Object.assign(new globalThis.Turret(), { leekID: 6, magic: 300, name: "turret" })
	const chest = Object.assign(new globalThis.Chest(), { leekID: 7, magic: 300, name: "chest" })
	const summoned = { leekID: 8, magic: 300, name: "summoned", summoned: true }
	const mage = { leekID: 9, magic: 300, name: "mage" }
	assert.deepEqual(enemyLeeks([bulb, turret, chest, summoned, mage]), [{ leekId: 9, magic: 300, name: "mage" }])
})

test("hook : mage connu -> setLoadout(\"Anti_Mage_<nom>\", false) ; inconnu ou registre absent -> aucun appel", () => {
	assert.equal(knownMage("7,11", [leek(1, null), leek(11, null, "Merlin")])?.name, "Merlin")
	assert.equal(knownMage("7,11", [leek(1, null), leek(null, null)]), null)
	// Caractéristiques masquées pendant le hook : la magie est null, seul l'id compte.
	const known = world("7,11", [{ leekID: 11, magic: null, name: "Merlin" }], () => true)
	applyMageLoadout()
	assert.deepEqual(known.calls, [["Anti_Mage_Kassbi", false]])
	const unknown = world("7,11", [{ leekID: 12, magic: null, name: "Other" }], () => true)
	applyMageLoadout()
	assert.deepEqual(unknown.calls, [])
	const absent = world(null, [{ leekID: 11, magic: null, name: "Merlin" }], () => true)
	applyMageLoadout()
	assert.deepEqual(absent.calls, [])
	// Un bulbe ennemi dont l'id serait dans le registre ne déclenche rien.
	const bulb = world("11", [Object.assign(new globalThis.Bulb(), { leekID: 11, magic: null, name: "bulb" })], () => true)
	applyMageLoadout()
	assert.deepEqual(bulb.calls, [])
})

test("hook : setLoadout qui rend faux ou qui lève ne fait rien sortir", () => {
	const refused = world("11", [{ leekID: 11, magic: null, name: "Merlin" }], () => false)
	assert.doesNotThrow(() => applyMageLoadout())
	assert.deepEqual(refused.calls, [["Anti_Mage_Kassbi", false]])
	world("11", [{ leekID: 11, magic: null, name: "Merlin" }], () => { throw new Error("loadout") })
	assert.doesNotThrow(() => applyMageLoadout())
	globalThis.Registers = { get: () => { throw new Error("register") } }
	assert.doesNotThrow(() => applyMageLoadout())
	assert.doesNotThrow(() => noteMages())
})

test("tour 1 : le registre n'est écrit que s'il change", () => {
	const first = world(null, [{ leekID: 11, magic: 150, name: "Merlin" }, { leekID: 12, magic: 149, name: "Brute" }], () => true)
	noteMages()
	assert.deepEqual(first.writes, ["11"])
	const same = world("11", [{ leekID: 11, magic: 200, name: "Merlin" }], () => true)
	noteMages()
	assert.deepEqual(same.writes, [])
	const none = world(null, [{ leekID: 12, magic: 0, name: "Brute" }], () => true)
	noteMages()
	assert.deepEqual(none.writes, [])
	// Dernier mage devenu autre chose : registre supprimé.
	const emptied = world("11", [{ leekID: 11, magic: 10, name: "Merlin" }], () => true)
	noteMages()
	assert.deepEqual(emptied.writes, [null])
	assert.equal(emptied.store.has(MAGES_REGISTER), false)
})

test("chaque IA de Main exporte beforeFight à côté de turn", async () => {
	for (const name of ["Kassbi_Book", "Kassbi_Subordinate", "Alcoleek_Book", "GrosPoivreau_Book", "Poireaujectile_Book", "Poireautecteur_Book", "Psykedeleek_Book"]) {
		const entry = await import(`../dist/Main/${name}.js`)
		assert.equal(typeof entry.turn, "function", name)
		assert.equal(typeof entry.beforeFight, "function", name)
	}
})
