import assert from "node:assert/strict"
import test from "node:test"

import { LeekProfile } from "../dist/Classes/LeekProfile.js"
import * as levels from "../dist/Classes/Plannification/WeightLevels.js"
import { installGlobals } from "./helpers/turn-world.mjs"

// Décision de l'éleveur (14 décembre 2026) : chaque IA déclare les écarts de ses poids par situation (`LeekProfile.when`), le livre inchangé.
installGlobals()
const { SITUATION, situationsOf, situationProfile, resetSituationProfiles } = await import("../dist/Classes/SituationProfile.js")
const { colossusProfile, resetColossusMode } = await import("../dist/Classes/ColossusMode.js")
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
	resetSituationProfiles(); resetColossusMode()
	return () => {
		Object.assign(Fight, saved)
		resetSituationProfiles(); resetColossusMode()
	}
}
const foes = (count) => Array.from({ length: count }, (_, index) => leek(100 + index))

// Guerre (5) : deux camps de poireaux, comme en équipe (combat 55942558 : sans elle, GrosPoivreau gardait sa survie de solo).
test("situations lues sur le type du combat", () => {
	const cases = [[0, ["solo"]], [1, ["eleveur"]], [2, ["equipe"]], [6, ["chasse"]], [5, ["equipe"]], [9, []]]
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

test("colosse : situation du chasseur seulement ; tournoi d'IA : aucune situation de type", () => {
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

test("l'écart déclaré l'emporte sur la règle du mode colosse ; la battle royale n'a plus de règle à part", () => {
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
		assert.equal(situationProfile(profile, me).weights.kill, KILL.fort)
	} finally { undo() }
})

// Décision de l'éleveur (15 décembre 2026) : les poids peuvent évoluer en cours de bataille, quel que soit le mode.
test("moments : surnombre, infériorité et blessé s'ajoutent au type du combat, relus à chaque tour", () => {
	let undo = fight(1, foes(4), [leek(2), leek(3), leek(4)])
	try { assert.deepEqual(situationsOf(me), ["eleveur"]) } finally { undo() }
	undo = fight(1, [...foes(3), leek(200, { life: 0 }), leek(201, { summoned: true })], [leek(2), leek(3), leek(4), leek(5, { summoned: true })])
	try { assert.deepEqual(situationsOf(me), ["eleveur", "surnombre"]) } finally { undo() }
	undo = fight(2, foes(4), [leek(2), leek(3, { life: 0 })])
	try { assert.deepEqual(situationsOf(me), ["equipe", "inferiorite", "allieTombe", "retard"]) } finally { undo() }
	// Type inconnu (aucune situation de type) : les moments valent quand même.
	undo = fight(9, foes(2))
	try { assert.deepEqual(situationsOf(me), ["inferiorite"]) } finally { undo() }
	const hurt = leek(1, { life: 500 })
	// Ennemi blessé autant que moi : pas de retard dans la course aux dégâts.
	undo = fight(0, [leek(100, { life: 500 })])
	try {
		assert.deepEqual(situationsOf(hurt), ["solo", "blesse"])
		assert.deepEqual(situationsOf(leek(1, { life: 501 })), ["solo"])
	} finally { undo() }
	// Mêlées générales et colosse : pas de compte des camps (chacun est seul, ou tous contre un) ; blessé vaut partout.
	undo = fight(3, foes(8))
	try { assert.deepEqual(situationsOf(hurt), ["battleRoyale", "blesse"]) } finally { undo() }
	undo = fight(7, foes(1), [leek(2), leek(3)])
	try { assert.deepEqual(situationsOf(me), ["colosse"]) } finally { undo() }
	// Tournoi d'IA : aucune situation de type, les moments seuls (ici, blessé et en retard dans la course aux dégâts).
	undo = fight(0, foes(1), [], 4)
	try { assert.deepEqual(situationsOf(hurt), ["retard", "blesse"]) } finally { undo() }
})

test("moments : un écart déclaré change en cours de combat ; une déclaration réunie passe après les simples", () => {
	const profile = new LeekProfile({ defense: DEFENSE.normal, selfHeal: SELF_HEAL.accessoire })
		.when([SITUATION.solo, SITUATION.blesse], { selfHeal: SELF_HEAL.vital })
		.when(SITUATION.blesse, { selfHeal: SELF_HEAL.prioritaire, defense: DEFENSE.prudent })
		.when(SITUATION.inferiorite, { defense: DEFENSE.leger })
	const body = leek(1)
	let undo = fight(0, foes(1))
	try {
		assert.equal(situationProfile(profile, body), profile)
		body.life = 400
		const hurt = situationProfile(profile, body)
		assert.equal(hurt.weights.selfHeal, SELF_HEAL.vital, "solo + blessé l'emporte sur blessé seul")
		assert.equal(hurt.weights.defense, DEFENSE.prudent)
		body.life = 800
		assert.equal(situationProfile(profile, body), profile, "soigné : profil de l'IA")
	} finally { undo() }
	body.life = 400
	undo = fight(1, foes(3), [leek(2)])
	try {
		const played = situationProfile(profile, body)
		assert.equal(played.weights.selfHeal, SELF_HEAL.prioritaire, "hors solo, la déclaration réunie ne vaut pas")
		assert.equal(played.weights.defense, DEFENSE.prudent, "blessé passe après l'infériorité")
	} finally { undo() }
})

// Manche Guerre du tournoi d'IA (18 décembre 2026, 304 combats à 8 contre 8) : hors situation `equipe`, la carte comptait les 8 ennemis
// (0,8 à 1 M d'opérations sur 4 M) et nos frappeurs passaient 28 % de leurs tours sans puce ni tir, contre 4 % au top 10.
test("règles d'équipe : situations equipe et eleveur au potager ; en tournoi d'IA, frappeur, renfort et invocations, pas le soigneur", async () => {
	const { playsTeamRules } = await import("../dist/Classes/SituationProfile.js")
	const { resetFightProfiles } = await import("../dist/Classes/ImposedProfile.js")
	const heal = { id: 1, name: "heal", features: [{ type: Effect.HEAL, targets: 2, minValue: 1, maxValue: 1, turns: 0, modifiers: 0 }] }
	const hitter = leek(1, { strength: 297, magic: 134, wisdom: 60, science: 20, chips: [] })
	const healer = leek(2, { strength: 166, magic: 0, wisdom: 293, science: 258, chips: [heal] })
	const bulb = leek(3, { summoned: true, strength: 0, magic: 0, wisdom: 100, science: 0, chips: [heal] })
	const cases = [
		[5, 2, hitter, true], [2, 2, healer, true], [1, 2, hitter, true], [1, 2, healer, true], [0, 2, hitter, false],
		[5, 4, hitter, true], [2, 4, hitter, true], [5, 4, bulb, true], [5, 4, healer, false], [1, 4, hitter, false], [0, 4, hitter, false]
	]
	for (const [type, context, who, expected] of cases) {
		const undo = fight(type, foes(8), [leek(9)], context)
		resetFightProfiles()
		try { assert.equal(playsTeamRules(who), expected, `type ${type}, contexte ${context}, ${who.id}`) } finally { undo(); resetFightProfiles() }
	}
})

// Essai A/B du tournoi d'IA (décision de l'éleveur du 19 décembre 2026) : l'IA B corrige son profil à chaque tour selon la marche du combat.
test("moments : allié tombé et retard dans la course aux dégâts, relus à chaque tour", () => {
	// Un allié mort, mais assez de vie de mon camp : allié tombé seul (ma part 2 000 / 3 000 = 0,67, la leur 1 500 / 2 000 = 0,75).
	let undo = fight(1, [leek(100), leek(101, { life: 500 })], [leek(2), leek(3, { life: 0 })])
	try { assert.deepEqual(situationsOf(me), ["eleveur", "allieTombe"]) } finally { undo() }
	// Personne de mort, mais ma part de vie a 0,15 de retard ou plus : retard (0,575 contre 0,75 compte, 0,65 contre 0,75 non).
	undo = fight(1, [leek(100), leek(101, { life: 500 })], [leek(2, { life: 150 })])
	try { assert.deepEqual(situationsOf(me), ["eleveur", "retard"]) } finally { undo() }
	undo = fight(1, [leek(100), leek(101, { life: 500 })], [leek(2, { life: 300 })])
	try { assert.deepEqual(situationsOf(me), ["eleveur"]) } finally { undo() }
	// Invocations et tourelles hors de la course (un bulbe adverse à pleine vie ne compte pas).
	undo = fight(1, [leek(100, { life: 400 }), leek(102, { summoned: true })], [])
	try { assert.deepEqual(situationsOf(leek(1, { life: 520 })), ["eleveur"]) } finally { undo() }
})

// Manche Battle royale du tournoi d'IA (26 décembre 2026) : seul mode du tournoi où chacun joue seul contre tous ; l'entrée du tournoi y déclare
// ses poids comme nos autres IA. Avant, le poireau imposé y gardait son profil de frappeur de duel et mourait dans les deux premiers 37 fois sur 100.
test("tournoi d'IA : la battle royale garde ses situations battleRoyale et finale", () => {
	let undo = fight(3, foes(9), [], 4)
	try { assert.deepEqual(situationsOf(me), ["battleRoyale"]) } finally { undo() }
	undo = fight(3, foes(4), [], 4)
	try {
		assert.deepEqual(situationsOf(me), ["battleRoyale", "finale"])
		const book = new LeekProfile({ kill: KILL.fort }).when(SITUATION.battleRoyale, { kill: KILL.normal }).when(SITUATION.finale, { kill: KILL.prioritaire })
		assert.equal(situationProfile(book, me).weights.kill, KILL.prioritaire)
	} finally { undo() }
})

test("tournoi d'IA : les moments seuls, et seule une entrée qui les déclare change de jeu", () => {
	const undo = fight(2, foes(4), [leek(2), leek(3, { life: 0 }), leek(4)], 4)
	try {
		assert.deepEqual(situationsOf(me), ["inferiorite", "allieTombe", "retard"])
		const plain = new LeekProfile({ kill: KILL.fort })
		assert.equal(situationProfile(plain, me), plain)
		const adaptive = new LeekProfile({ kill: KILL.fort }).when(SITUATION.retard, { kill: KILL.prioritaire })
		assert.equal(situationProfile(adaptive, me).weights.kill, KILL.prioritaire)
	} finally { undo() }
})

// Décision de l'éleveur (20 décembre 2026) : contre LeekWaled, Kassbi sautait au contact sous 204 de bouclier absolu frais, pour 280 dégâts et
// 920 reçus ensuite. Le moment `protege` vaut dès qu'un poireau ennemi vivant porte `PROTECTED_SHIELD` de bouclier absolu, invocations à part.
test("moment protégé : un poireau ennemi sous gros bouclier absolu, relu à chaque tour", async () => {
	const { PROTECTED_SHIELD } = await import("../dist/Classes/SituationProfile.js")
	assert.equal(PROTECTED_SHIELD, 150)
	let undo = fight(0, [leek(100, { absoluteShield: 204 })])
	try { assert.deepEqual(situationsOf(me), ["solo", "protege"]) } finally { undo() }
	undo = fight(0, [leek(100, { absoluteShield: 149 }), leek(101, { summoned: true, absoluteShield: 300 })])
	try { assert.deepEqual(situationsOf(me), ["solo"]) } finally { undo() }
	undo = fight(0, [leek(100, { absoluteShield: 204, life: 0 })])
	try { assert.deepEqual(situationsOf(me), ["solo"]) } finally { undo() }
	const profile = new LeekProfile({ defense: DEFENSE.leger }).when(["solo", "protege"], { defense: DEFENSE.normal })
	undo = fight(0, [leek(100, { absoluteShield: 204 })])
	try { assert.equal(situationProfile(profile, me).weights.defense, DEFENSE.normal) } finally { undo() }
	undo = fight(0, [leek(100, { absoluteShield: 0 })])
	try { assert.equal(situationProfile(profile, me).weights.defense, DEFENSE.leger) } finally { undo() }
})

// Décision de l'éleveur (21 décembre 2026), combat 56185523 : Poireaujectile attend 11 tours hors de portée pendant que BernardLeSuperPoireau,
// qui ne tire pas, pose ses boucliers et invoque deux bulbes soigneurs. Le moment `renforce` vaut quand mon camp n'a perdu aucun PV depuis
// `QUIET_TURNS` de mes tours et qu'un poireau ennemi porte un bouclier ou a une invocation vivante ; le premier PV perdu l'arrête.
test("moment renforcé : ennemi sous bouclier ou avec bulbe, mon camp intact depuis 3 tours", async () => {
	const { QUIET_TURNS } = await import("../dist/Classes/SituationProfile.js")
	assert.equal(QUIET_TURNS, 3)
	const shielded = leek(100, { relativeShield: 10 })
	const undo = fight(0, [shielded])
	const savedTurn = Fight.turn
	const mine = { ...me }
	try {
		const at = (turn) => { Fight.turn = turn; return situationsOf(mine) }
		assert.deepEqual(at(1), ["solo"])
		assert.deepEqual(at(2), ["solo"])
		assert.deepEqual(at(3), ["solo", "renforce"])
		// Le premier PV perdu par mon camp l'arrête pour 3 tours.
		mine.life = 990
		assert.deepEqual(at(4), ["solo"])
		assert.deepEqual(at(6), ["solo"])
		assert.deepEqual(at(7), ["solo", "renforce"])
		// Sans bouclier ni invocation ennemie : rien.
		shielded.relativeShield = 0
		assert.deepEqual(at(8), ["solo"])
	} finally { Fight.turn = savedTurn; undo() }
})

test("Poireaujectile : en solo face à un ennemi qui se renforce, le danger ne compte plus", async () => {
	const { DEFENSE: levelsDefense } = levels
	const profile = new LeekProfile({ defense: DEFENSE.normal }).when(["solo", "renforce"], { defense: levelsDefense.indifferent })
	const undo = fight(0, [leek(100, { summoned: true }), leek(101)])
	const savedTurn = Fight.turn
	try {
		Fight.turn = 1
		assert.equal(situationProfile(profile, me).weights.defense, DEFENSE.normal)
		Fight.turn = 3
		assert.equal(situationProfile(profile, me).weights.defense, DEFENSE.indifferent)
	} finally { Fight.turn = savedTurn; undo() }
})
