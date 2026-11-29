import assert from "node:assert/strict"
import test from "node:test"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

installGlobals()
const plans = await import("../dist/Team/BulbPlans.js")
const orders = await import("../dist/Team/TeamOrders.js")
const support = await import("../dist/Classes/Plannification/AllySupport.js")
const bulbTurn = await import("../dist/Team/BulbTurn.js")
const kassbi = await import("../dist/Main/Kassbi_Book.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")

const KAMIKAZE = { attack: 1, kill: 0.5, defense: 0, shield: 0, selfHeal: 0, allyHeal: 1, allyBoost: 1, progress: 1.25, survival: 0 }

/** Kassbi (chef, `me` du monde) et un bulbe allié en (5,7) avec la même arme, invoqué ou non par ce module. */
function teamWorld({ summonedByMe = true } = {}) {
	orders.resetTeamOrders()
	plans.resetBulbPlans()
	support.resetAllyTp()
	const bulb = {
		id: 9, name: "puny_bulb", level: 10, life: 100, maxLife: 100, mp: 3, tp: 10, strength: 0, agility: 0, wisdom: 0, science: 0,
		magic: 0, resistance: 0, chips: [], effects: [], launchedEffects: [], summon: true
	}
	const world = makeTurnWorld({ turnNumber: 3, meName: "Kassbi", ally: bulb, allyAt: [5, 7] })
	bulb.weapon = { ...world.me.weapon }
	bulb.weapons = [bulb.weapon]
	if (summonedByMe) plans.noteSummoned(bulb.id)
	return { world, bulb }
}

/** Le bulbe devient l'entité qui joue (`Fight.me`), avec les actions simulées du monde. */
function playAsBulb(world, bulb) {
	const me = world.me
	Object.assign(bulb, {
		canUseWeapon: me.canUseWeapon, useWeapon: me.useWeapon, moveToward: me.moveToward, moveAwayFrom: me.moveAwayFrom,
		setWeapon: me.setWeapon, canUseChip: () => false, chipCells: () => [], useChip: me.useChip, say() {},
		distance(other) { return Math.abs(this.cell.x - other.cell.x) + Math.abs(this.cell.y - other.cell.y) }
	})
	globalThis.Fight.me = bulb
	const start = world.actions.length
	const lines = captureLines(() => bulbTurn.playBulbTurn(new LeekProfile(KAMIKAZE)))
	return { lines, actions: world.actions.slice(start) }
}

test("leader: at the end of its turn it plans its bulb's turn; the bulb executes that plan as is", () => {
	const { world, bulb } = teamWorld()
	const leaderLines = captureLines(kassbi.turn)
	assert.ok(leaderLines.some((text) => text.startsWith("[Team] leader plan for bulb #9: target #2")), leaderLines.filter((t) => t.startsWith("[Team]")).join("\n"))
	const { lines, actions } = playAsBulb(world, bulb)
	assert.ok(lines.some((text) => text === "[Team] bulb #9: executes the leader plan"), lines.filter((t) => t.startsWith("[Team]")).join("\n"))
	assert.ok(actions.includes("shoot"), actions.join(","))
	assert.ok(!lines.some((text) => text.startsWith("[Book] chosen")), "no search of its own")
})

test("bulb: a leader plan made stale by an enemy move is dropped, the bulb searches itself", () => {
	const { world, bulb } = teamWorld()
	captureLines(kassbi.turn)
	const from = world.enemy.cell, to = world.cell(10, 6)
	from.entity = null; from.empty = true; to.entity = world.enemy; to.empty = false; world.enemy.cell = to
	const { lines, actions } = playAsBulb(world, bulb)
	assert.ok(lines.some((text) => text === "[Team] bulb #9: enemies moved, own search"), lines.filter((t) => t.startsWith("[Team]")).join("\n"))
	assert.ok(lines.some((text) => text.startsWith("[Book] chosen")))
	assert.ok(actions.includes("shoot"))
})

test("leader: no plan for a bulb it did not summon (it plays in its own summoner's module)", () => {
	const { world, bulb } = teamWorld({ summonedByMe: false })
	const leaderLines = captureLines(kassbi.turn)
	assert.ok(!leaderLines.some((text) => text.startsWith("[Team] leader plan for bulb")))
	const { lines } = playAsBulb(world, bulb)
	assert.ok(lines.some((text) => text === "[Team] bulb #9: no leader plan, own search"))
})
