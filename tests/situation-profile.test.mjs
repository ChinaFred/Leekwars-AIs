import assert from "node:assert/strict"
import test from "node:test"

import { LeekProfile } from "../dist/Classes/LeekProfile.js"
import * as levels from "../dist/Classes/Plannification/WeightLevels.js"
import { installGlobals } from "./helpers/turn-world.mjs"

// Décision de l'éleveur (14 décembre 2026) : chaque IA déclare les écarts de ses poids par situation (`LeekProfile.when`), le livre inchangé.
installGlobals()
const { SITUATION, situationsOf, situationProfile, resetSituationProfiles } = await import("../dist/Classes/SituationProfile.js")
const { colossusProfile, resetColossusMode } = await import("../dist/Classes/ColossusMode.js")
const { meleeProfile, resetMeleeMode } = await import("../dist/Classes/MeleeMode.js")
const { DEFENSE, KILL, SELF_HEAL, PROGRESS } = levels

const leek = (id, extra = {}) => ({ id, name: `e${id}`, life: 1000, maxLife: 1000, summoned: false, ...extra })
const me = leek(1)

/** Pose un combat de type `type` (et de contexte `context`) avec ces ennemis et alliés ; rend de quoi le défaire. */
function fight(type, enemies, allies = [], context = 2) {
	const saved = { type: Fight.type, Type: Fight.Type, context: Fight.context, Context: Fight.Context, getEnemies: Fight.getEnemies, getAllies: Fight.getAllies }
	Fight.type = type
	Fight.Type = { SOLO: 0, FARMER: 1, TEAM: 2, BATTLE_ROYALE: 3, CHEST_HUNT: 6, COLOSSUS: 7 }
	Fight.context = context
	Fight.Context = { GARDEN: 2, AI_TOURNAMENT: 4 }
	Fight.getEnemies = () => enemies
	Fight.getAllies = () => [me, ...allies]
	resetSituationProfiles(); resetColossusMode(); resetMeleeMode()
	return () => {
		Object.assign(Fight, saved)
		resetSituationProfiles(); resetColossusMode(); resetMeleeMode()
	}
}
const foes = (count) => Array.from({ length: count }, (_, index) => leek(100 + index))

test("situations lues sur le type du combat", () => {
	const cases = [[0, ["solo"]], [1, ["eleveur"]], [2, ["equipe"]], [6, ["chasse"]], [5, []]]
	for (const [type, expected] of cases) {
		const undo = fight(type, foes(1))
		try { assert.deepEqual(situationsOf(me), expected) } finally { undo() }
	}
})

test("battle royale : la finale commence à 4 poireaux adverses vivants, invocations et morts non comptés", () => {
	let undo = fight(3, foes(5))
	try { assert.deepEqual(situationsOf(me), ["battleRoyale"]) } finally { undo() }
	undo = fight(3, [...foes(4), leek(200, { life: 0 }), leek(201, { summoned: true })])
	try { assert.deepEqual(situationsOf(me), ["battleRoyale", "finale"]) } finally { undo() }
})

test("colosse : situation du chasseur seulement ; tournoi d'IA : aucune", () => {
	let undo = fight(7, foes(1), [leek(2), leek(3)])
	try { assert.deepEqual(situationsOf(me), ["colosse"]) } finally { undo() }
	undo = fight(7, foes(3))
	try { assert.deepEqual(situationsOf(me), []) } finally { undo() }
	undo = fight(0, foes(1), [], 4)
	try { assert.deepEqual(situationsOf(me), []) } finally { undo() }
})

test("sans écart déclaré pour la situation, le profil est rendu tel quel", () => {
	const profile = new LeekProfile({ selfHeal: SELF_HEAL.prioritaire }).when(SITUATION.equipe, { selfHeal: SELF_HEAL.vital })
	const undo = fight(0, foes(1))
	try { assert.equal(situationProfile(profile, me), profile) } finally { undo() }
	const plain = new LeekProfile()
	const undoTeam = fight(2, foes(2))
	try { assert.equal(situationProfile(plain, me), plain) } finally { undoTeam() }
})

test("l'écart déclaré ne change que les poids nommés, et la copie est construite une fois", () => {
	const profile = new LeekProfile({ selfHeal: SELF_HEAL.prioritaire, defense: DEFENSE.prudent })
		.when(SITUATION.solo, { selfHeal: SELF_HEAL.accessoire })
	const undo = fight(0, foes(1))
	try {
		const played = situationProfile(profile, me)
		assert.notEqual(played, profile)
		assert.equal(played.weights.selfHeal, SELF_HEAL.accessoire)
		assert.equal(played.weights.defense, DEFENSE.prudent)
		assert.equal(profile.weights.selfHeal, SELF_HEAL.prioritaire)
		assert.equal(situationProfile(profile, me), played)
		// Même récit, même curseur que le profil de l'IA.
		assert.equal(played.storyOf("e1"), profile.storyOf("e1"))
	} finally { undo() }
})

test("finale : ses écarts s'ajoutent à ceux de la battle royale et l'emportent", () => {
	const profile = new LeekProfile({ progress: PROGRESS.normal })
		.when(SITUATION.battleRoyale, { progress: PROGRESS.lent, defense: DEFENSE.prudent })
		.when(SITUATION.finale, { defense: DEFENSE.leger })
	let undo = fight(3, foes(8))
	try {
		const played = situationProfile(profile, me)
		assert.equal(played.weights.progress, PROGRESS.lent)
		assert.equal(played.weights.defense, DEFENSE.prudent)
	} finally { undo() }
	undo = fight(3, foes(3))
	try {
		const played = situationProfile(profile, me)
		assert.equal(played.weights.progress, PROGRESS.lent)
		assert.equal(played.weights.defense, DEFENSE.leger)
	} finally { undo() }
})

test("l'écart déclaré l'emporte sur la règle du mode (colosse, battle royale)", () => {
	const profile = new LeekProfile({ defense: DEFENSE.normal, kill: KILL.normal })
		.when(SITUATION.colosse, { defense: DEFENSE.leger })
		.when(SITUATION.battleRoyale, { kill: KILL.fort })
	let undo = fight(7, foes(1), [leek(2), leek(3)])
	try {
		const hunters = colossusProfile(profile, me)
		assert.equal(hunters.weights.defense, DEFENSE.indifferent)
		const played = situationProfile(hunters, me)
		assert.equal(played.weights.defense, DEFENSE.leger)
		assert.equal(played.weights.progress, PROGRESS.fonceur)
	} finally { undo() }
	undo = fight(3, foes(8))
	try {
		const royale = meleeProfile(profile, me)
		assert.equal(royale.weights.kill, KILL.prioritaire)
		assert.equal(situationProfile(royale, me).weights.kill, KILL.fort)
	} finally { undo() }
})
