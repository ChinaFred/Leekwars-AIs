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

// Fiche 183, monde de combat. Combat 55489062 (classé, équipe, version 35, 95d0d4d : GrosPoivreau #0, AIcoleek #1 et PsyKeDiLeek #2 contre
// Plouar #3, Fairinor #4 et FLeekEnHerbe #5), rejoué par le banc du dépôt (`scripts/bench/`) avec le build testé (`dist/`) ; table des items
// `data/items-55489062.json` (table publique du jeu lue par le banc, réduite aux puces, armes et invocations du combat). Profil de GrosPoivreau
// à ce combat (`src/Main/GrosPoivreau_Book.ts` en 95d0d4d ; écrit ici : les tests ne dépendent pas des réglages de l'éleveur). Manche 6, tour du
// chef GrosPoivreau : au combat, cure + vaccine en 40. Avec le build de départ (3561f0d), le rejeu lance cure et le rocheux en 94, à 14 cases
// de l'ennemi le plus proche : sa valeur comptait son caillou dès son 2e tour (contact 1 : écart 14 − 7 − 2 = 5, fermé en un tour par ses 2 PM
// et les 3 de l'ennemi). Fiche 183 : aucun tir possible à ce tour, un tour de retard mesuré : contact 2, son caillou compte S(2) + S(3) au lieu
// de S(1) à S(3) ; le chef ne lance pas le rocheux et prend cure + vaccine.
// Soutien visé (13 décembre 2026, `BeamAimedCare.ts`) : GrosPoivreau porte la Perfusion, désormais jouable sur lui. Le rocheux en 94 reste
// valu au contact 2 (caillou 11,3), mais l'enchaînement cure + rocheux, puis Perfusion + vaccin au tour 2 (346,3) passe devant cure + vaccin
// (343,1, toujours au faisceau) : le chef lance cure et le rocheux, le vaccin attend le tour suivant.
const CHIEF_TURN = 314
const fight = readFight("55489062")
const leek = fight.leeks.find((entry) => entry.name === "GrosPoivreau")
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55489062.json", import.meta.url), "utf8")))
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif, kill: KILL.fort, defense: DEFENSE.normal, shield: SHIELD.inclus, selfHeal: SELF_HEAL.accessoire,
	allyHeal: ALLY_HEAL.indifferent, allyBoost: ALLY_BOOST.indifferent, progress: PROGRESS.presse, survival: SURVIVAL.important
})
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

test("fight 55489062, round 6, chief: rocky bulb on cell 94 valued at contact 2 (fiche 183); cure + vaccine is played, as in the fight", () => {
	const real = fight.turns.find((turn) => turn.start === CHIEF_TURN)
	assert.ok(real.lines.some((line) => line.startsWith("[Book] chosen: [40>40 - support:cure+vaccine ")), "the fight: cure + vaccine")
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
		const played = world.play(now.entity, ai)
		if (now.start === CHIEF_TURN) found = { entity: now.entity, round: now.round, causes, lines, calls: played.calls }
	}
	assert.ok(found !== null, "the chief's turn is replayed")
	assert.deepEqual([found.entity, found.round], [0, 6], "GrosPoivreau, round 6")
	assert.deepEqual(found.causes, [], "state without known doubt")
	const chosen = found.lines.findLast((line) => line.startsWith("[Book] chosen: ")) ?? assert.fail(found.lines.join("\n"))
	// Courbe de mort recalée (18 décembre 2026) : la suite cure + vaccine, drip, puis b_laser + rockfall au tour simulé 3 (danger 1 015) paie une
	// chance de mort plus basse et passe devant (400,3) : le rejeu joue cure + vaccine en 40, comme le combat.
	assert.match(chosen, /^\[Book\] chosen: \[40>40 - support:cure\+vaccine /, chosen)
	const beam = found.lines.filter((line) => line.startsWith("[Book] beam "))
	assert.match(beam[0], /^\[Book\] beam 400\.3: \[40>40 - support:cure\+vaccine /, beam[0])
	// Fiche 183 : caillou du rocheux en 94 au contact 2 (11,3), valeur inchangée dans sa suite.
	assert.ok(beam.some((line) => /^\[Book\] beam 346\.3: \[40>40 - support:cure summon:rocky_bulb@94 bulb 35\.4 \(3\.14 x 11\.3: heal 0\.0, boost 0\.0, pebble 11\.3, decoy 0\.0\) .*\] \[144>144 - support:drip\+vaccine /.test(line)), beam.join("\n"))
	assert.deepEqual(found.calls.filter((call) => !call.startsWith("move>") && call !== "say"), ["cure@40", "vaccine@40"])
})
