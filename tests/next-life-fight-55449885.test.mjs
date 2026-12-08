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

// Fiche 176. Combat 55449885 (classé, version 32, fc603c3, GrosPoivreau et ses bulbes contre Ramdamm, gagné), rejoué par le banc du dépôt
// (`scripts/bench/`) avec le build testé (`dist/`) ; table des items `data/items-55449885.json` (table publique du jeu lue par le banc, réduite
// aux puces, armes et invocations du combat). Tour 12, 605 PV : le tir stalactite + rockfall de 419 dégâts depuis 533 était écarté par le coût
// de mort du tour simulé 2, joué à 605 − 0,8 × 574 ≈ 158 PV (perte « s'il tire ») ; GrosPoivreau a joué soin et invocation, sans dégât. Ramdamm
// touche un tour exposé sur deux : sa fraction apprise vaut 0,31 au tour 12 (perte 64,7 pour 210,3 exposés). Mes PV simulés retranchent
// désormais la perte attendue du score (fraction apprise × exposition) : le tour 2 n'est plus aussi mortel et le tir de 419 passe devant.
// Le tour joue le livre avec le profil de GrosPoivreau écrit au journal du combat (version 32), pas celui de `Main/` (réglé par l'éleveur,
// remplacé par un profil de référence pendant les tests) : avec le profil de référence (attack 1 au lieu de 1,3), le tir reste écarté.
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55449885.json", import.meta.url), "utf8")))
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
const firstStep = (line) => /\[(\d+)>(\d+) [^\]]*? dmg ([\d.]+) [^\]]*\]/.exec(line)

test("fight 55449885, turn 12 of GrosPoivreau: the simulated turn 2 loses the expected loss, the 419 shot is played", () => {
	const fight = readFight("55449885")
	const leek = fight.leeks.find((entry) => entry.name === "GrosPoivreau")
	const turns = fight.turns.filter((turn) => turn.entity === leek.id)
	assert.ok(turns[0].lines.includes(`Profil GrosPoivreau_Book : ${PROFILE}`), "the profile of the fight")
	const real = turns.find((turn) => turn.round === 12).lines
	// Avant : soin et invocation sans dégât ; le tir de 419,2 depuis 533 existait.
	assert.match(real.find((line) => line.startsWith("[Book] chosen: ")), /^\[Book\] chosen: \[590>590 - support:cure summon:rocky_bulb@572 .* dmg 0\.0 /)
	assert.match(real.find((line) => line.startsWith("[Book] unchosen")), /^\[Book\] unchosen with more damage: \[533>586 stalactite\+rockfall dmg 419\.2 /)
	const lines = leekTurn("55449885", "GrosPoivreau", () => playBookTurn(leekProfile, bulbProfile), 12)
	const chosen = lines.find((line) => line.startsWith("[Book] chosen: "))
	assert.ok(chosen !== undefined)
	// Fiche 119 : le tir tue Ramdamm à la chance p (` win p`) ; dmg est alors celui du monde où il survit, sous la moyenne.
	assert.match(chosen, /^\[Book\] chosen: \[533>\d+ stalactite\+rockfall /, "the 419 shot is played")
	assert.ok(/ win 0\.\d\d/.test(chosen) || Number(firstStep(chosen)[3]) >= 400, `the played plan shoots at least 400: ${chosen}`)
})
