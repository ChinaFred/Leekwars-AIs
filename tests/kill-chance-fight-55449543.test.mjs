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

// Fiche 119, test 4. Combat 55449543 (test, GrosPoivreau #0 et ses bulbes contre Domingo #1 et son maïs), rejoué par le banc du dépôt
// (`scripts/bench/`) avec le build testé (`dist/`) ; table des items `data/items-55449543.json` (table publique du jeu lue par le banc, réduite
// aux puces, armes et invocations du combat). Tour 9 : hache + caillou sur Domingo, dernier poireau ennemi à 222 PV (222 dégâts moyens, son
// maïs meurt avec lui). Au combat, la mise à mort tenait sur la moyenne sans la marge : l'étape n'était pas `won` et payait tout le danger de
// Domingo (584,35, perte 233,5) ; le jet a fait 195, Domingo a survécu à 27 PV et a rendu 491. Fiche 119 : elle tue au jet avec la chance P
// (près de 0,5) ; sa note vaut P × monde gagné (sans danger) + (1 − P) × monde raté (dégâts de ce monde, danger entier, mélange vérifié par
// `combat-book-beam`) ; le monde raté continue l'enchaînement (fiche 180). Le rang ne change pas (P < 1 : pas `won`).
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55449543.json", import.meta.url), "utf8")))
const PROFILE = "attack offensif, kill fort, defense normal, shield inclus, selfHeal accessoire, allyHeal indifferent, allyBoost indifferent, " +
	"progress presse, survival important"
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif, kill: KILL.fort, defense: DEFENSE.normal, shield: SHIELD.inclus, selfHeal: SELF_HEAL.accessoire,
	allyHeal: ALLY_HEAL.indifferent, allyBoost: ALLY_BOOST.indifferent, progress: PROGRESS.presse, survival: SURVIVAL.important
})
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

/** Lignes et appels du tour `round` de `name`, rejoué avec ses bulbes ; le poireau joue `turn`. */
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
		const { calls } = world.play(now.entity, ai)
		if (now.entity === leek.id && now.round === round) played = { causes, lines: [...lines], calls }
	}
	assert.ok(played !== null, `${name} plays turn ${round} of ${id}`)
	assert.deepEqual(played.causes, [], `turn ${round} of ${id} starts from a certain state`)
	return played
}

/** Étapes `[case>case actions …]` d'une ligne du livre. */
const stepsOf = (line) => [...line.matchAll(/\[(\d+)>(\d+) ([^\]]*)\]/g)].map((match) => match[3])

test("fight 55449543, turn 9 of GrosPoivreau: axe + pebble kills Domingo with its roll's chance, the exposed world alone pays the danger", () => {
	const fight = readFight("55449543")
	const leek = fight.leeks.find((entry) => entry.name === "GrosPoivreau")
	const turns = fight.turns.filter((turn) => turn.entity === leek.id)
	assert.ok(turns[0].lines.includes(`Profil GrosPoivreau_Book : ${PROFILE}`), "the profile of the fight")
	const real = turns.find((turn) => turn.round === 9).lines
	// Au combat : mise à mort sur la moyenne, sans `won`, danger entier payé.
	assert.equal(real.find((line) => line.startsWith("[Book] chosen: ")),
		"[Book] chosen: [452>452 axe+pebble leap:jump@398>452 dmg 222.0 heal 6.7 danger 584.35 s 272.9]")
	const played = leekTurn("55449543", "GrosPoivreau", () => playBookTurn(leekProfile, bulbProfile), 9)
	const chosen = played.lines.find((line) => line.startsWith("[Book] chosen: ")) ?? assert.fail(played.lines.join("\n"))
	const [first] = stepsOf(chosen)
	assert.match(chosen, /^\[Book\] chosen: \[452>452 axe\+pebble /)
	assert.ok(played.calls.includes("axe>#1"), `the axe hits Domingo #1: ${played.calls.join(" ")}`)
	const win = / win (\d\.\d\d)/.exec(first) ?? assert.fail(`the kill is valued with its chance: ${chosen}`)
	const chance = Number(win[1])
	assert.ok(chance > 0 && chance < 1, `0 < P < 1: ${chance}`)
	assert.doesNotMatch(first, / won/, "P < 1: no victory rank (breeder's decision of 30 November)")
	// Le danger de la case reste celui du monde raté (P n'agit que sur la note) ; son enchaînement continue au tour suivant (fiche 180).
	assert.match(played.lines.find((line) => line.startsWith("[Book] danger by enemy at 452: ")) ?? "", /Domingo #1 leek 584\.4; danger 584\.4, exposed /)
	const beam = played.lines.find((line) => line.startsWith("[Book] beam ") && line.includes(`[452>452 ${first}]`))
	assert.ok(beam !== undefined && stepsOf(beam).length > 1, `the failed world goes on: ${beam}`)
})
