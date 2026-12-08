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

// Fiche 193, tour réel. Combat 55487843 (Kassbi #0, Poireautecteur #1 et leurs bulbes contre Humble #2, MoneyTrees #3 et leurs bulbes), rejoué
// par le banc du dépôt (`scripts/bench/`) avec le build testé (`dist/`), table des items `data/items-55487843.json`, profil de Kassbi à ce combat.
// Manche 4 : MoneyTrees #3 n'a plus que 91 PV. Le combat (v34), la version 40 et l'état de départ (fiche 190) tirent au laser sur Humble #2
// (918 PV) après un saut : sa prime ne valait que les 91 PV de MoneyTrees, l'enchaînement qui le tue restait 30 points derrière. Avec la base
// mesurée (fiches 191 et 192 : 434 + 0,19 × sa part du danger de nos cases, ici 516 au lieu de 91), Kassbi le tue à coup sûr au laser et à
// l'étincelle depuis la case 534, sans danger. Même choix au banc de la fiche 192 (variante c, ops modélisées).
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55487843.json", import.meta.url), "utf8")))
const PROFILE = "attack offensif, kill fort, defense normal, shield inclus, selfHeal normal, allyHeal accessoire, allyBoost indifferent, " +
	"progress presse, survival important"
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif, kill: KILL.fort, defense: DEFENSE.normal, shield: SHIELD.inclus, selfHeal: SELF_HEAL.normal,
	allyHeal: ALLY_HEAL.accessoire, allyBoost: ALLY_BOOST.indifferent, progress: PROGRESS.presse, survival: SURVIVAL.important
})
const bulbProfile = new LeekProfile(BULB_WEIGHTS)
const ROUND = 4
const CHOSEN = "[Book] chosen: [534>534 laser+flash dmg 91.0 heal 0.0 team 20.2 danger 0 s 654.6]"

test("fight 55487843, turn 4 of Kassbi: the measured kill base makes the sure kill of MoneyTrees (91 HP) beat a laser on Humble", () => {
	const fight = readFight("55487843")
	const leek = fight.leeks.find((entry) => entry.name === "Kassbi")
	assert.ok(readFileSync(join(FIXTURE_FIGHTS, "55487843", "logs.json"), "utf8").includes(`Profil Kassbi_Book : ${PROFILE}`), "the profile of the fight")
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
	assert.ok(played !== null, "Kassbi's turn 4 is replayed")
	assert.deepEqual(played.causes, [], "state without known doubt")
	const chosen = played.lines.findLast((line) => line.startsWith("[Book] chosen: ")) ?? assert.fail(played.lines.join("\n"))
	assert.equal(chosen, CHOSEN)
	assert.ok(played.calls.includes("move>534") && played.calls.includes("laser>#3"), `laser on MoneyTrees from cell 534: ${played.calls.join(" ")}`)
})
