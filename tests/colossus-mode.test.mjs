import assert from "node:assert/strict"
import test from "node:test"

import { LeekProfile } from "../dist/Classes/LeekProfile.js"
import * as levels from "../dist/Classes/Plannification/WeightLevels.js"
import { installGlobals } from "./helpers/turn-world.mjs"

// Décision de l'éleveur (14 décembre 2026) : en combat de colosse, le livre joue tel quel avec des poids de chasseur (défense indifférente,
// survie kamikaze, progrès fonceur) et ne soutient que les nôtres. Combat 55826129 (GrosPoivreau, v79) : danger 2 722 partout pour
// 1 258 PV, fuite dans un coin au tour 1, 0 dégât en 7 tours.
installGlobals()
const { colossusAllies, colossusProfile, colossusWeights, huntsColossus, isColossusFight, resetColossusMode } = await import("../dist/Classes/ColossusMode.js")
const { ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SURVIVAL } = levels

const leek = (id, extra = {}) => ({ id, name: `Leek${id}`, life: 1000, ...extra })
const grosPoivreau = () => new LeekProfile({
	attack: ATTACK.offensif, kill: KILL.fort, defense: DEFENSE.normal, selfHeal: SELF_HEAL.accessoire, progress: PROGRESS.presse, survival: SURVIVAL.important
})

/** Pose un combat : `type`, mes alliés (moi compris) et mes ennemis ; rend de quoi le défaire. */
function fight(type, allies, enemies) {
	const saved = { type: Fight.type, Type: Fight.Type, getAllies: Fight.getAllies, getEnemies: Fight.getEnemies }
	Fight.type = type
	Fight.Type = { SOLO: 0, TEAM: 2, COLOSSUS: 7 }
	Fight.getAllies = () => allies
	Fight.getEnemies = () => enemies
	resetColossusMode()
	return () => { Object.assign(Fight, saved); resetColossusMode() }
}

test("colossus: hunter weights drop defense and survival, raise progress, and move nothing else", () => {
	const base = grosPoivreau().weights
	const hunter = colossusWeights(base)
	assert.equal(hunter.defense, DEFENSE.indifferent)
	// 16 décembre 2026, combat 55918431 : à `temeraire`, le coût de mort (1 157 par case mortelle) effaçait le progrès (18) : recul, 3 tours sans un PT.
	assert.equal(hunter.survival, SURVIVAL.kamikaze)
	assert.equal(hunter.progress, PROGRESS.fonceur)
	for (const key of ["attack", "kill", "shield", "selfHeal", "allyHeal", "allyBoost"]) assert.equal(hunter[key], base[key], key)
	assert.equal(colossusWeights({ ...base, survival: SURVIVAL.vital }).survival, SURVIVAL.kamikaze, "whatever the profile")
})

test("colossus: the mode is on for the hunters of a colossus fight only", () => {
	const me = leek(13)
	const base = grosPoivreau()
	let undo = fight(7, [me, leek(1), leek(2)], [leek(19)])
	try {
		assert.equal(isColossusFight(), true)
		const played = colossusProfile(base, me)
		assert.equal(played.weights.defense, DEFENSE.indifferent)
		assert.equal(colossusProfile(base, me), played, "kept for the whole fight")
	} finally { undo() }
	undo = fight(2, [me, leek(1), leek(2)], [leek(19)])
	try {
		assert.equal(colossusProfile(base, me), base, "team fight: the profile, untouched")
	} finally { undo() }
	undo = fight(7, [me], [leek(1), leek(2), leek(3)])
	try {
		assert.equal(huntsColossus(me), false)
		assert.equal(colossusProfile(base, me), base, "I am the colossus: the profile, untouched")
	} finally { undo() }
	// Combat 55936601 : un coffre de fer dans le camp d'en face (`Fight.getEnemies`) faisait compter deux ennemis : pas de mode chasseur,
	// GrosPoivreau 0 dégât en 12 tours avec son profil normal.
	globalThis.Chest ??= class Chest {}
	const chest = Object.assign(Object.create(Chest.prototype), leek(18))
	undo = fight(7, [me, leek(1), leek(2)], [leek(17), chest])
	try {
		assert.equal(huntsColossus(me), true, "a chest is not a second colossus")
	} finally { undo() }
	undo = fight(24, [me, leek(1), { ...leek(30), summoned: true }], [leek(19), { ...leek(31), summoned: true }])
	try {
		assert.equal(huntsColossus(me), true, "full engine type 24, summons are not counted")
	} finally { undo() }
})

test("colossus: the book supports our leeks only; every ally outside a colossus fight", () => {
	const me = leek(13)
	const ours = leek(1)
	const stranger = leek(2)
	const kin = (ally) => ally.id === 1
	let undo = fight(7, [me, ours, stranger], [leek(19)])
	try {
		assert.deepEqual(colossusAllies(me, [ours, stranger], kin).map((ally) => ally.id), [1])
	} finally { undo() }
	undo = fight(2, [me, ours, stranger], [leek(19)])
	try {
		assert.deepEqual(colossusAllies(me, [ours, stranger], kin).map((ally) => ally.id), [1, 2])
	} finally { undo() }
})
