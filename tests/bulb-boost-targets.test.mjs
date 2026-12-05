import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

// Fiche 141, commit 2 : mes bulbes reçoivent les boosts qui leur sont réservés. Férocité (table du jeu : BUFF_STRENGTH 50-60, cibles 22 =
// alliés, lanceur, invocations ; portée 1-8) n'atteint aucun poireau : sur mon bulbe, elle vaut le gain de ses dégâts prévus (`allyBoostValue`,
// son plan de la manche précédente : il joue juste après moi). Effet BUFF_STRENGTH = 6 dans les objets factices (`installGlobals`).
installGlobals()
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const support = await import("../dist/Classes/Plannification/AllySupport.js")
const { playBookTurn } = await import("../dist/Brain/BookTurn.js")
const orders = await import("../dist/Team/TeamOrders.js")
const { resetBookCache } = await import("../dist/Classes/Plannification/BookCatalog.js")
const { DAMAGE_SHARE } = await import("../dist/Classes/Context/AidShare.js")
const { TURN_WEIGHTS } = await import("../dist/Classes/Plannification/BeamTypes.js")

const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
const ferocity = () => ({
	id: 102, name: "ferocity", cost: 5, cooldown: 1, currentCooldown: 0, minRange: 1, maxRange: 8, launchType: 7, area: 1, needsLos: true, maxUses: -1,
	features: [{ type: 6, minValue: 50, maxValue: 60, turns: 2, targets: 22, modifiers: 0 }]
})
const pebble = { id: 19, name: "pebble", cost: 2, cooldown: 1, currentCooldown: 0, minRange: 0, maxRange: 5, needsLos: true, maxUses: -1,
	features: [{ type: 1, minValue: 2, maxValue: 34, turns: 0, targets: 31, modifiers: 0 }] }
/** Mon bulbe (rocky_bulb du combat 55183452 : 478 PV, force 78, 5 PT, 2 PM), à côté de moi. */
const bulb = () => ({ id: 9, name: "rocky_bulb", life: 478, maxLife: 478, tp: 5, maxTP: 5, mp: 2, maxMP: 2, strength: 78, agility: 39,
	weapons: [], chips: [pebble], effects: [], launchedEffects: [] })
const KAMIKAZE = { attack: 1, kill: 0.5, defense: 0, shield: 0, selfHeal: 0, allyHeal: 1, allyBoost: 1, progress: 1.25, survival: 0 }

/** Kassbi (#1) en (5,5) avec Férocité, son bulbe (#9) en (5,7), l'ennemi en (10,5) ; le bulbe a prévu `planned` à la manche 3. */
function scene(planned) {
	orders.resetTeamOrders()
	support.resetAllyTp()
	support.resetPlannedDamage()
	resetBookCache()
	globalThis.Fight = { turn: 3 }
	if (planned !== null) support.notePlannedDamage(9, planned)
	const world = makeTurnWorld({ turnNumber: 4, meName: "Kassbi", ally: bulb(), allyAt: [5, 7] })
	world.ally.summoned = true
	const me = world.me
	me.chips = [ferocity()]
	me.canUseChip = (chip, target) => chip.currentCooldown === 0 && chip.cost <= me.tp &&
		distance(me.cell, target.cell) >= chip.minRange && distance(me.cell, target.cell) <= chip.maxRange
	me.useChip = (chip, target) => {
		world.actions.push(`${chip.name}:${target.id}`)
		me.tp -= chip.cost
		chip.currentCooldown = chip.cooldown
		return 1
	}
	return world
}
const chosenLine = (lines) => lines.find((text) => text.startsWith("[Book] chosen")) ?? ""

// Fiche 153 (réécrit) : avant, (120 + 60) x 55 / 178 = 55,6 ; le boost d'une entité vaut désormais ce gain à la part servie de ses boosts de
// dégâts, l'a priori mesuré (0,587) pour un bulbe que rien n'observe : 32,6. Fiche 321 (réécrit) : au faisceau, son 2e tour couvert au poids de
// son tour relatif au lancer (0,6 / 1) : (120 + 0,6 x 60) x 55 / 178 x 0,587 = 28,3. Toujours lancée sur mon bulbe, jamais sur moi.
test("ferocity is cast on my bulb, worth its planned damage x 55 / (100 + 78) on the 2 covered turns at the measured share; never on me", () => {
	const world = scene([{ damage: 120, strength: 78 }, { damage: 60, strength: 78 }])
	const lines = captureLines(() => playBookTurn(new LeekProfile({ allyBoost: 2 }), new LeekProfile(KAMIKAZE)))
	assert.ok(world.actions.includes("ferocity:9"), world.actions.join(","))
	assert.ok(!world.actions.includes("ferocity:1"), "never on me")
	const value = (120 + TURN_WEIGHTS[1] / TURN_WEIGHTS[0] * 60) * 55 / 178 * DAMAGE_SHARE
	assert.match(chosenLine(lines), new RegExp(`ally boost:ferocity>#9 ${value.toFixed(1).replace(".", "\\.")} `))
	assert.ok(!lines.some((line) => line.includes("chip unavailable")), "no cast refused")
})

// Une puce dont un poireau reçoit aussi le boost (protéine : cibles 30) n'est pas réservée aux invocations : elle ne va pas sur mon bulbe
// (`reservedForSummons`), même avec les mêmes dégâts prévus. Question à l'éleveur : l'y proposer, le score départageant moi et lui.
test("a boost a leek can also receive (protein, targets 30) is not offered on my bulb", () => {
	const world = scene([{ damage: 120, strength: 78 }, { damage: 60, strength: 78 }])
	world.me.chips = [{ ...ferocity(), id: 8, name: "protein", cost: 3, cooldown: 3, maxRange: 4, features: [{ type: 6, minValue: 50, maxValue: 60, turns: 2, targets: 30, modifiers: 0 }] }]
	const lines = captureLines(() => playBookTurn(new LeekProfile({ allyBoost: 2 }), new LeekProfile(KAMIKAZE)))
	assert.ok(!world.actions.includes("protein:9"), world.actions.join(","))
	assert.ok(!lines.some((line) => / ally boost:protein>#9 /.test(line)), "not even a candidate of the beam")
})

test("a bulb that plans no damage gets no ferocity", () => {
	const world = scene([{ damage: 0, strength: 78 }, { damage: 0, strength: 78 }])
	captureLines(() => playBookTurn(new LeekProfile({ allyBoost: 2 }), new LeekProfile(KAMIKAZE)))
	assert.ok(!world.actions.some((action) => action.startsWith("ferocity")), world.actions.join(","))
})
