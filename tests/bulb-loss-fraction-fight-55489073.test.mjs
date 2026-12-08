import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { depthsOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

const { playBookTurn } = await import("../dist/Brain/BookTurn.js")
const { BookBudget } = await import("../dist/Classes/Plannification/BookBudget.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
const { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } = await import("../dist/Classes/Plannification/WeightLevels.js")

// Fiche 179, monde de combat. Combat 55489073 (classé, équipe, version 35, 95d0d4d : GrosPoivreau #0 et son glacé #5, AIcoleek #1 et PsyKeDiLeek
// #2 contre AuroraRicochet #3 et ReverseFury #4), rejoué par le banc du dépôt (`scripts/bench/`) avec le build testé (`dist/`) ; table des items
// `data/items-55489073.json` (table publique du jeu lue par le banc, réduite aux puces, armes et invocations du combat). Profil de GrosPoivreau à
// ce combat (`src/Main/GrosPoivreau_Book.ts` en 95d0d4d ; écrit ici : les tests ne dépendent pas des réglages de l'éleveur), ses bulbes au profil
// des bulbes. Manche 3, tour du glacé #5 (objectif : attaquer AuroraRicochet #3) : son lancer de glace sur #3 depuis 272 (42,7) payait le
// collatéral de ses amis (coups de zone ennemis qui le visent sur cette case) à la fraction 0,5 de son objectif ; au combat (et avec le build de
// départ, fde0853), il restait en 340 sans tirer. Fiche 179 : la perte attendue d'un bulbe suit la fraction mesurée sur nos bulbes (0,051) : le
// collatéral ne vaut plus le tir, il lance sa glace. Fiche 185 (une mise à mort vaut aussi les PV que la cible n'ôtera plus à mes poireaux
// alliés) : depuis 341, il lance sa glace sur le chétif de #3 (#6, 212 PV) aux tours 1 et 2 et l'achève au tour simulé 3 (stalactite, 126,9) ;
// ce que #6 n'ôtera plus à mes trois poireaux vaut 33,3 à ce tour (enchaînement 48,8, contre 42,1 pour la glace sur #3 depuis 272, choisie
// avant). Fiche 188 : cette mise à mort du tour simulé 3 ne compte plus qu'à c_2 = 0,49 (part réalisée mesurée) : la glace sur #3 depuis 272,
// l'objectif de l'équipe, repasse devant (étape 13,5 contre 4,9 depuis 341). Le tir reste joué.
const BULB_TURN = 103
const fight = readFight("55489073")
const leek = fight.leeks.find((entry) => entry.name === "GrosPoivreau")
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55489073.json", import.meta.url), "utf8")))
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif, kill: KILL.fort, defense: DEFENSE.normal, shield: SHIELD.inclus, selfHeal: SELF_HEAL.accessoire,
	allyHeal: ALLY_HEAL.indifferent, allyBoost: ALLY_BOOST.indifferent, progress: PROGRESS.presse, survival: SURVIVAL.important
})
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

test("fight 55489073, round 3, iced bulb #5: its collateral is priced at the loss fraction measured on our bulbs, and it casts ice on #3 (fiche 179; fiche 188: finishing #6 on turn 3 counts at c_2)", () => {
	const real = fight.turns.find((turn) => turn.start === BULB_TURN)
	assert.ok(real.lines.includes("[Team] objective #5: attack #3 value 17.1"), "the fight: order on AuroraRicochet #3")
	assert.ok(real.lines.some((line) => line.startsWith("[Book] chosen: [340>340 - dmg 0.0 ")), "the fight: the bulb stays on cell 340 without a shot")
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	let searches = 0
	let horizon = []
	const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
	// Horizon de chaque recherche imposé par le journal du combat, comme le banc.
	if (typeof BookBudget.prototype.deepenOk === "function") BookBudget.prototype.deepenOk = () => horizon[searches] !== false
	let found = null
	for (let now = nextTurn(replay); now !== null && found === null; now = nextTurn(replay)) {
		const ai = now.entity === leek.id ? () => playBookTurn(leekProfile, bulbProfile) : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		lines = []
		searches = 0
		horizon = depths[now.start] ?? []
		const causes = causesOf(replay.state)
		const target = replay.state.entities.get(3).cell
		const played = world.play(now.entity, ai)
		if (now.start === BULB_TURN) found = { entity: now.entity, round: now.round, causes, lines, calls: played.calls, target }
	}
	assert.ok(found !== null, "the bulb turn is replayed")
	assert.deepEqual([found.entity, found.round], [5, 3], "bulb #5, round 3")
	assert.deepEqual(found.causes, [], "state without known doubt")
	assert.ok(found.lines.includes("[Team] objective #5: attack #3 value 17.1"), found.lines.join("\n"))
	const chosen = found.lines.findLast((line) => line.startsWith("[Book] chosen: ")) ?? assert.fail(found.lines.join("\n"))
	assert.match(chosen, /^\[Book\] chosen: \[272>272 ice dmg 42\.7 /, `${found.calls.join(", ")}\n${chosen}`)
	assert.ok(found.calls.includes(`ice@${found.target}`), `${found.calls.join(", ")}\n${chosen}`)
	assert.match(chosen, / lethal 0\.\d+\]$/, "an exposed cell: the bulb accepts a chance of death")
})
