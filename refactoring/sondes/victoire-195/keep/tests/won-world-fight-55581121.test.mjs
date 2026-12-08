import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { depthsOf } from "../scripts/bench/analysis.mjs"
import { FIXTURE_FIGHTS, readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

const { playBookTurn } = await import("../dist/Brain/BookTurn.js")
const { BookBudget } = await import("../dist/Classes/Plannification/BookBudget.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
const { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } = await import("../dist/Classes/Plannification/WeightLevels.js")

// Fiche 195, tour réel. Combat 55581121 (version 40, Poireautecteur #1 seul contre un poireau #0), rejoué par le banc du dépôt (`scripts/bench/`)
// avec le build testé (`dist/`), table des items `data/items-55581121.json`, profil de Poireautecteur à ce combat, horizon du combat (niveau 1).
// Manche 7 : l'ennemi, dernier, n'a plus que 125 PV ; mitrailleuse, éclair et étincelle depuis la case 14 le tuent avec P = 0,99. Le combat
// (v40) et la version 41 soignent (connaissance et soin, s 352,3) : le monde gagné ne valait que le tir (267,5), pondéré par P, 265,3. Avec la
// victoire valant « aucune perte » (mes PV manquants comptés comme rendus dans le monde gagné), il vaut 795,0 et le tir passe devant le soin.
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55581121.json", import.meta.url), "utf8")))
const PROFILE = "attack offensif, kill normal, defense normal, shield inclus, selfHeal prioritaire, allyHeal prioritaire, allyBoost accessoire, " +
	"progress presse, survival important"
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif, kill: KILL.normal, defense: DEFENSE.normal, shield: SHIELD.inclus, selfHeal: SELF_HEAL.prioritaire,
	allyHeal: ALLY_HEAL.prioritaire, allyBoost: ALLY_BOOST.accessoire, progress: PROGRESS.presse, survival: SURVIVAL.important
})
const bulbProfile = new LeekProfile(BULB_WEIGHTS)
const ROUND = 7

test("fight 55581121, turn 7 of Poireautecteur: a nearly sure kill of the last enemy (P 0.99) beats the heal", () => {
	const fight = readFight("55581121")
	const leek = fight.leeks.find((entry) => entry.name === "Poireautecteur")
	assert.ok(readFileSync(join(FIXTURE_FIGHTS, "55581121", "logs.json"), "utf8").includes(`Profil Poireautecteur_Book : ${PROFILE}`), "the profile of the fight")
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	let searches = 0
	let horizon = []
	const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
	const deepenOk = BookBudget.prototype.deepenOk
	if (typeof deepenOk === "function") BookBudget.prototype.deepenOk = () => horizon[searches] !== false
	let played = null
	try {
		for (let now = nextTurn(replay); now !== null && played === null && now.round <= ROUND; now = nextTurn(replay)) {
			const ai = now.entity === leek.id ? () => playBookTurn(leekProfile, bulbProfile) : world.bulbAIs.get(now.entity)
			if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
			lines = []
			searches = 0
			horizon = depths[now.start] ?? []
			const causes = causesOf(replay.state)
			const { calls } = world.play(now.entity, ai)
			if (now.entity === leek.id && now.round === ROUND) played = { causes, lines, calls }
		}
	} finally {
		if (typeof deepenOk === "function") BookBudget.prototype.deepenOk = deepenOk
	}
	assert.ok(played !== null, "Poireautecteur's turn 7 is replayed")
	assert.deepEqual(played.causes, [], "state without known doubt")
	const chosen = played.lines.findLast((line) => line.startsWith("[Book] chosen: ")) ?? assert.fail(played.lines.join("\n"))
	// Avant : « [14>103 - boost:knowledge support:cure dmg 0.0 heal 225.3 danger 162.56 s 352.3] ».
	assert.match(chosen, /^\[Book\] chosen: \[14>\d+ machine_gun\+flash\+spark .* win 0\.99\]$/)
	assert.ok(played.calls.includes("machine_gun>#0"), `shot on the last enemy: ${played.calls.join(" ")}`)
	assert.ok(!played.calls.some((call) => call.startsWith("cure")), `no heal: ${played.calls.join(" ")}`)
})
