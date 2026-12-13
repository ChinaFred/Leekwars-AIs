import assert from "node:assert/strict"
import test from "node:test"

// Fiche 157 : au-delà du plafond de cibles du livre (`TACTICAL_LIMITS.enemies` = 4), le livre garde les cibles les plus dangereuses sur moi
// (part de la carte de danger sur ma case) au lieu de rendre la main au repli. Seule une invocation dont l'invocateur reste une cible peut
// être écartée : elle meurt avec lui, la victoire de l'état reste juste (`BeamFacts.wins`). Sinon le livre ne peut pas jouer (null).
globalThis.Bulb = class Bulb {}
globalThis.Turret = class Turret {}
const { capTargets } = await import("../dist/Classes/Plannification/BookTargetCap.js")

const leek = (id) => ({ id, name: `leek${id}`, summoner: null })
const bulb = (id, summoner) => Object.setPrototypeOf({ id, name: `bulb${id}`, summoner }, Bulb.prototype)
const turret = (id) => Object.setPrototypeOf({ id, name: "turret", summoner: null }, Turret.prototype)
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

// Fiche 322 : la tourelle (classe officielle `Turret`) n'est ni un poireau ni une invocation. Règle (encyclopédie « Tourelles » ; moteur
// `Team.isDead`) : tuer tous les poireaux adverses gagne, tourelle vivante ou non. Elle s'écarte donc du plafond, après les invocations, et
// la victoire de l'état (aucune cible gardée vivante) reste juste. 55408667 T3 : 4 poireaux et leur tourelle, `kept: null` avant.
test("four leeks and their turret: the four leeks are kept, the turret is only a danger source", () => {
	const targets = [leek(5), leek(6), leek(7), turret(10), leek(9)]
	const capped = capTargets(targets, 4, (id) => id === 10 ? 92.9 : 50)
	assert.deepEqual(ids(capped.kept), [5, 6, 7, 9])
	assert.deepEqual(capped.dropped.map((entry) => [entry.enemy.id, entry.danger]), [[10, 92.9]])
	// Cinq poireaux et leur tourelle (55408667 T1) : un poireau ne s'écarte jamais.
	assert.equal(capTargets([1, 2, 3, 4, 5].map(leek).concat(turret(10)), 4, () => 0).kept, null)
})

test("the turret is dropped after the summons; a summon of a dropped turret stays a target", () => {
	// Les invocations suffisent : la tourelle reste une cible (règle d'avant).
	const owner = leek(1)
	const withBulbs = [owner, leek(2), turret(10), leek(3), bulb(11, owner), bulb(13, owner)]
	const capped = capTargets(withBulbs, 4, (id) => id === 10 ? 0 : 30)
	assert.deepEqual(ids(capped.kept), [1, 2, 10, 3])
	assert.deepEqual(capped.dropped.map((entry) => entry.enemy.id), [11, 13])
	// Il faut écarter la tourelle : les invocations des poireaux gardés s'écartent aussi, puis la tourelle (journal : invocations, puis tourelle).
	const crowded = [owner, leek(2), leek(3), leek(4), turret(10), bulb(11, owner)]
	const both = capTargets(crowded, 4, (id) => id === 11 ? 40 : 5)
	assert.deepEqual(ids(both.kept), [1, 2, 3, 4])
	assert.deepEqual(both.dropped.map((entry) => [entry.enemy.id, entry.danger]), [[11, 40], [10, 5]])
	// Une invocation de la tourelle ne meurt avec aucune cible gardée quand la tourelle est écartée : elle reste une cible.
	const tower = turret(10)
	assert.equal(capTargets([owner, leek(2), leek(3), leek(4), tower, bulb(15, tower)], 4, () => 0).kept, null)
	assert.deepEqual(ids(capTargets([owner, leek(2), leek(3), tower, bulb(15, tower), bulb(11, owner)], 4, () => 0).kept), [1, 2, 3, 10])
})

// Tournoi d'IA (décembre 2026) : à plus de 4 poireaux adverses (équipe à 6, guerre à 8, battle royale), `kept: null` rendait la main au repli
// à chaque tour (55595443 rejoué : 17 tours coupés sur 26). Avec un rang (`bookStateTargets` : cible de l'ordre, puis distance), le livre garde
// les 4 premiers poireaux ; les autres restent hors de l'état et `outside` les compte pour la victoire.
test("more leeks than the cap: the first ranked leeks are kept, the others wait outside the state", () => {
	const leeks = [1, 2, 3, 4, 5, 6].map(leek)
	const distance = new Map([[1, 20], [2, 9], [3, 14], [4, 7], [5, 30], [6, 11]])
	const capped = capTargets(leeks, 4, () => 0, (enemy) => distance.get(enemy.id))
	assert.deepEqual(ids(capped.kept), [2, 3, 4, 6], "the four nearest, in the order received")
	assert.deepEqual(capped.dropped.map((entry) => entry.enemy.id), [1, 5])
	assert.equal(capped.outside, 2)
	// La cible de l'ordre (rang -1) est gardée d'abord ; à rang égal, la plus dangereuse sur ma case.
	const ordered = capTargets(leeks, 4, (id) => id === 5 ? 80 : 0, (enemy) => enemy.id === 1 ? -1 : enemy.id >= 5 ? 10 : distance.get(enemy.id))
	assert.deepEqual(ids(ordered.kept), [1, 2, 4, 5])
})

test("beyond the cap with leeks left outside: summons and the turret go first, only those that die with no kept target count outside", () => {
	const kept = leek(1)
	const far = leek(5)
	const targets = [kept, leek(2), leek(3), leek(4), far, bulb(11, kept), bulb(13, far), bulb(15, null), turret(10)]
	const capped = capTargets(targets, 4, () => 0, (enemy) => enemy.id)
	assert.deepEqual(ids(capped.kept), [1, 2, 3, 4])
	// Écartés : le poireau 5, son bulbe 13 et le bulbe 15 d'invocateur inconnu attendent dehors ; le bulbe 11 meurt avec le poireau 1 gardé,
	// la tourelle ne compte pas pour la victoire.
	assert.equal(capped.outside, 3)
})

test("a plant (summoned, not a Bulb) is a summon; enemies outside the state keep the state from winning", async () => {
	const { isSummon } = await import("../dist/Classes/Context/Targets.js")
	// Piment, maïs, prototaxite (moteur 2.50, `TYPE_PLANT`) : `summoned` vrai sans être un `Bulb`. 55643847 : 4 poireaux et un piment, `5 > 4`.
	assert.equal(isSummon({ id: 11, name: "chilli_pepper", summoned: true }), true)
	assert.equal(isSummon({ id: 3, name: "leek", summoned: false }), false)
	assert.equal(isSummon(bulb(7, null)), true)
	const owner = leek(1)
	const plant = { id: 11, name: "chilli_pepper", summoned: true, summoner: owner }
	assert.deepEqual(ids(capTargets([owner, leek(2), leek(3), leek(4), plant], 4, () => 0).kept), [1, 2, 3, 4])
	const { factsOf, wins } = await import("../dist/Classes/Plannification/BeamFacts.js")
	const last = { enemy: { id: 1 }, life: 100 }
	const state = { shields: [], enemies: [last], life: 100 }
	assert.equal(wins(factsOf({ duel: null, me: { maxLife: 100 } }, state), last), true)
	assert.equal(wins(factsOf({ duel: null, me: { maxLife: 100 }, outside: 2 }, state), last), false)
})

// Tourelle à prix (13 décembre) : la mort d'une tourelle fait perdre son camp (encyclopédie « Tourelles » ; 55408667, 55408670 et 55408672
// finis à sa mort avec des poireaux adverses vivants). La tuer gagne donc, et elle garde une place dans l'état quand elle est plus proche que
// le poireau le plus lointain. Avant : victoire seulement sans autre vivant, tourelle toujours écartée à 4 poireaux.
test("killing the enemy turret wins the fight, whoever else lives", async () => {
	const { factsOf, wins } = await import("../dist/Classes/Plannification/BeamFacts.js")
	const tower = { enemy: { id: 10 }, life: 300 }
	const one = { enemy: { id: 1 }, life: 100 }
	const two = { enemy: { id: 2 }, life: 100 }
	const state = { shields: [], enemies: [one, two, tower], life: 100 }
	const env = { duel: null, me: { maxLife: 100 }, outside: 1, turrets: new Set([10]) }
	assert.equal(wins(factsOf(env, state), tower), true)
	assert.equal(wins(factsOf(env, state), one, tower), true, "the follow-up target is the turret")
	assert.equal(wins(factsOf(env, state), one), false)
	assert.equal(wins(factsOf(env, state), one, two), false)
	assert.equal(wins(factsOf({ ...env, turrets: undefined }, state), tower), false, "not read as a turret: a target like the others")
	const { turretsOf } = await import("../dist/Classes/Plannification/BookEntities.js")
	assert.deepEqual([...turretsOf([leek(1), turret(10)])], [10])
	assert.equal(turretsOf([leek(1), leek(2)]), null)
})

test("four leeks and their turret: the turret takes the place of the farthest leek when it is nearer", () => {
	const targets = [leek(5), leek(6), leek(7), turret(10), leek(9)]
	const distance = new Map([[5, 4], [6, 6], [7, 8], [9, 15], [10, 11]])
	const near = capTargets(targets, 4, () => 0, (enemy) => distance.get(enemy.id))
	assert.deepEqual(ids(near.kept), [5, 6, 7, 10])
	assert.deepEqual(near.dropped.map((entry) => entry.enemy.id), [9])
	assert.equal(near.outside, 1, "the leek left out still has to die for a win without the turret")
	// Tourelle plus loin que tous les poireaux : écartée comme avant (fiche 322), rien dehors.
	distance.set(10, 16)
	const far = capTargets(targets, 4, () => 0, (enemy) => distance.get(enemy.id))
	assert.deepEqual(ids(far.kept), [5, 6, 7, 9])
	assert.equal(far.outside ?? 0, 0)
	// La cible de l'ordre (rang -1) n'est jamais celle qui cède sa place.
	distance.set(10, 7)
	const ordered = capTargets(targets, 4, () => 0, (enemy) => enemy.id === 9 ? -1 : distance.get(enemy.id))
	assert.deepEqual(ids(ordered.kept), [5, 6, 10, 9])
	// Cinq poireaux et leur tourelle : elle se range avec les poireaux, à la distance.
	const five = [leek(1), leek(2), leek(3), leek(4), leek(5), turret(10)]
	const crowded = capTargets(five, 4, () => 0, (enemy) => enemy.id === 10 ? 2.5 : enemy.id)
	assert.deepEqual(ids(crowded.kept), [1, 2, 3, 10])
	assert.equal(crowded.outside, 2)
})
