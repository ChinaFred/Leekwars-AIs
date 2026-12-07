import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

const { playBookTurn } = await import("../dist/Brain/BookTurn.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
const { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } = await import("../dist/Classes/Plannification/WeightLevels.js")

// Fiche 178. Combat 55452070 (classé, version 33, 151eb40, GrosPoivreau et ses bulbes contre SpaceGame), rejoué par le banc du dépôt
// (`scripts/bench/`) avec le build testé (`dist/`) ; table des items `data/items-55452070.json` (table publique du jeu lue par le banc, réduite
// aux puces, armes et invocations du combat). Tour 10, 367 PV : tous les enchaînements sont condamnés (tour 2 mortel à 0,47 à 0,65, tour 3 à
// 0,78 à 0,95). Avant la fiche, un tour simulé qui suit un tour mortel comptait en entier : casque et invocation sans dégât (tour 2 mortel crédité
// comme si j'étais sûr d'y être). Chaque tour pesé par ma chance d'y arriver vivant (produit des 1 − P d'avant), son coût de mort compris : le tir
// iceberg (281 dégâts) passe devant. Le rejeu quitte le combat avant ce tour (sa perte apprise diffère dès le tour 4) : le tour 10 est joué sur
// l'état réel, avec la mémoire du rejeu.
// Le tour joue le livre avec le profil de GrosPoivreau écrit au journal du combat (version 33), pas celui de `Main/` (réglé par l'éleveur,
// remplacé par un profil de référence pendant les tests).
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55452070.json", import.meta.url), "utf8")))
const PROFILE = "attack offensif, kill fort, defense normal, shield inclus, selfHeal accessoire, allyHeal indifferent, allyBoost indifferent, " +
	"progress presse, survival important"
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif, kill: KILL.fort, defense: DEFENSE.normal, shield: SHIELD.inclus, selfHeal: SELF_HEAL.accessoire,
	allyHeal: ALLY_HEAL.indifferent, allyBoost: ALLY_BOOST.indifferent, progress: PROGRESS.presse, survival: SURVIVAL.important
})
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

/** Lignes du tour `round` de `name`, rejoué avec ses bulbes ; le poireau joue `turn`. */
function leekTurn(id, name, turn, round) {
	const fight = readFight(id)
	const leek = fight.leeks.find((candidate) => candidate.name === name)
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	let played = null
	for (let now = nextTurn(replay); now !== null && now.round <= round; now = nextTurn(replay)) {
		const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		const causes = causesOf(replay.state)
		lines = []
		world.play(now.entity, ai)
		if (now.entity === leek.id && now.round === round) played = { causes, lines: [...lines] }
	}
	assert.ok(played !== null, `${name} plays turn ${round} of ${id}`)
	assert.deepEqual(played.causes, [], `turn ${round} of ${id} starts from a certain state`)
	return played.lines
}

/** Premier tour `[case>case actions … dmg <d> …]` d'une ligne du livre. */
const firstStep = (line) => /\[(\d+)>(\d+) ([^\]]*?) dmg ([\d.]+) [^\]]*\]/.exec(line)

test("fight 55452070, turn 10 of GrosPoivreau: every chain is doomed, each simulated turn weighs my chance of reaching it alive, the shot is played (fiche 178)", () => {
	const fight = readFight("55452070")
	const leek = fight.leeks.find((entry) => entry.name === "GrosPoivreau")
	const turns = fight.turns.filter((turn) => turn.entity === leek.id)
	assert.ok(turns[0].lines.includes(`Profil GrosPoivreau_Book : ${PROFILE}`), "the profile of the fight")
	const lines = leekTurn("55452070", "GrosPoivreau", () => playBookTurn(leekProfile, bulbProfile), 10)
	const chosen = lines.find((line) => line.startsWith("[Book] chosen: "))
	assert.ok(chosen !== undefined, lines.join("\n"))
	const step = firstStep(chosen)
	assert.ok(Number(step[4]) >= 250 && !/summon:/.test(step[3]), `the played plan shoots at least 250, no summon: ${chosen}`)
	// Chaînes condamnées : chaque enchaînement retenu a un tour simulé mortel après le tour joué.
	const beams = lines.filter((line) => line.startsWith("[Book] beam "))
	assert.ok(beams.length > 0 && beams.every((line) => /\] \[[^\]]* lethal 0\.\d+\]/.test(line)), beams.join("\n"))
})
