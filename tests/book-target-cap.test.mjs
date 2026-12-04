import assert from "node:assert/strict"
import test from "node:test"

// Fiche 157 : au-delà du plafond de cibles du livre (`TACTICAL_LIMITS.enemies` = 4), le livre garde les cibles les plus dangereuses sur moi
// (part de la carte de danger sur ma case) au lieu de rendre la main au repli. Seule une invocation dont l'invocateur reste une cible peut
// être écartée : elle meurt avec lui, la victoire de l'état reste juste (`BeamFacts.wins`). Sinon le livre ne peut pas jouer (null).
globalThis.Bulb = class Bulb {}
const { capTargets } = await import("../dist/Classes/Plannification/BookTargetCap.js")

const leek = (id) => ({ id, name: `leek${id}`, summoner: null })
const bulb = (id, summoner) => Object.setPrototypeOf({ id, name: `bulb${id}`, summoner }, Bulb.prototype)
const ids = (list) => list?.map((entity) => entity.id) ?? null

test("within the cap the targets are kept as they are", () => {
	const owner = leek(1)
	const targets = [owner, bulb(3, owner), bulb(5, owner), bulb(7, owner)]
	const capped = capTargets(targets, 4, () => 0)
	assert.equal(capped.kept, targets)
	assert.deepEqual(capped.dropped, [])
})

test("beyond the cap: the summoner and its most dangerous summons are kept, in their order; ties by id", () => {
	const owner = leek(1)
	const targets = [owner, bulb(3, owner), bulb(5, owner), bulb(7, owner), bulb(9, owner), bulb(11, owner)]
	const danger = new Map([[1, 251.6], [3, 10], [5, 22.5], [7, 22.5], [9, 30], [11, 0]])
	const capped = capTargets(targets, 4, (id) => danger.get(id) ?? 0)
	assert.deepEqual(ids(capped.kept), [1, 5, 7, 9])
	assert.deepEqual(capped.dropped.map((entry) => [entry.enemy.id, entry.danger]), [[3, 10], [11, 0]])
	// Même un poireau sans danger sur ma case reste une cible : l'écarter fausserait la victoire de l'état.
	const quiet = capTargets(targets, 4, (id) => id === 1 ? 0 : 50)
	assert.deepEqual(ids(quiet.kept), [1, 3, 5, 7])
})

test("the book cannot play when too many targets cannot be dropped: leeks, summons whose summoner is unknown or not a target", () => {
	assert.equal(capTargets([1, 2, 3, 4, 5].map(leek), 4, () => 0).kept, null)
	const owner = leek(1)
	// Invocateur illisible, ou hors des cibles : l'invocation ne meurt pas forcément avec une cible gardée.
	const orphans = [owner, bulb(3, null), bulb(5, null), bulb(7, leek(2)), bulb(9, owner)]
	assert.deepEqual(ids(capTargets(orphans, 4, () => 0).kept), [1, 3, 5, 7], "the one droppable summon is dropped")
	assert.equal(capTargets([...orphans, bulb(11, null)], 4, () => 0).kept, null)
})
