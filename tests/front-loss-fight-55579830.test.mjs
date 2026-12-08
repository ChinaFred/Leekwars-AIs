import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

const { playBookTurn } = await import("../dist/Brain/BookTurn.js")
const { recordMyTurnEnd } = await import("../dist/Brain/TurnObservation.js")
const { isAllySummon } = await import("../dist/Team/TeamRoles.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
const levels = await import("../dist/Classes/Plannification/WeightLevels.js")

// Part de la perte devant mes alliés (8 décembre 2026, `LossShare.ts`). Combat 55579830 (version 40, duo, défaite : Kassbi #0 et Poireautecteur
// #1 contre Carlson #2 et Karlson #3), rejoué par le banc du dépôt (`scripts/bench/`) avec le build testé (`dist/`), table des items
// `data/items-55579830.json`, profil de Kassbi lu au journal. Tour 4 : le combat (v40) tente Karlson (201 PV) au laser + éclair depuis la case
// 184, `kill 0.65`, exposition 813,1 ; Kassbi y est 5 cases devant Poireautecteur face à Carlson et 11 face à Karlson, perte prévue 310,2 à la
// part moyenne à deux (0,381), perte réelle 823 ; il meurt au tour 10. Le plan sûr : éclair depuis 95, protéine, recul en 27 hors de tout danger.
// La version 41 (fiches 190 et 193) joue déjà le plan sûr dans ce rejeu (enchaînement 393,8 ; la tentative, étape 330,1, n'entre pas dans le
// faisceau) : ce rejeu ne prouve donc pas à lui seul la part devant. Avec elle, la perte de la tentative suit ma place (facteurs 1,26 et 1,31,
// fraction 0,48 à 0,50) : son étape tombe à 273,5 (recul d'une case en 167), le plan sûr reste joué (393,2). Le test fige le plan sûr et le
// prix de la tentative. Mémoire des tours d'avant alignée sur le combat réel (option `realEnd` de `world.play`).
const ID = "55579830"
const ROUND = 4
const PLAYED = "[Book] chosen: [184>184 laser+flash dmg 188.9 heal 0.0 danger 813.1000000000001 s 147.9 kill 0.65]"
const WEIGHTS = { attack: "ATTACK", kill: "KILL", defense: "DEFENSE", shield: "SHIELD", selfHeal: "SELF_HEAL", allyHeal: "ALLY_HEAL",
	allyBoost: "ALLY_BOOST", progress: "PROGRESS", survival: "SURVIVAL" }
const items = tablesFrom(JSON.parse(readFileSync(new URL(`./data/items-${ID}.json`, import.meta.url), "utf8")))

/** Clôture du tour du poireau sur l'état réel de la fin de son tour (`BookTurn.ts` : mêmes alliés, poireaux seuls). */
const realEnd = () => recordMyTurnEnd(Fight.me, Fight.getAllies().filter((ally) => ally.id !== Fight.me.id && !isAllySummon(ally)))

test("fight 55579830, turn 4 of Kassbi: alone ahead of its ally, the safe plan is played and the 0.65 try pays the loss of its place", () => {
	const fight = readFight(ID)
	const leek = fight.leeks.find((entry) => entry.name === "Kassbi")
	const turns = fight.turns.filter((turn) => turn.entity === leek.id)
	assert.equal(turns.find((turn) => turn.round === ROUND).lines.find((line) => line.startsWith("[Book] chosen: ")), PLAYED, "the fight plays the try")
	const line = turns[0].lines.find((text) => text.startsWith("Profil Kassbi_Book : ")) ?? assert.fail("the profile of the fight")
	const weights = {}
	for (const part of line.slice(line.indexOf(" : ") + 3).split(", ")) {
		const [name, level] = part.split(" ")
		weights[name] = levels[WEIGHTS[name]][level]
		assert.ok(weights[name] !== undefined, `level ${part}`)
	}
	const profile = new LeekProfile(weights)
	const bulbProfile = new LeekProfile(BULB_WEIGHTS)
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	let played = null
	for (let now = nextTurn(replay); now !== null && now.round <= ROUND; now = nextTurn(replay)) {
		const ai = now.entity === leek.id ? () => playBookTurn(profile, bulbProfile) : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		const causes = causesOf(replay.state)
		lines = []
		const { calls } = world.play(now.entity, ai, now.entity === leek.id && now.round < ROUND ? { realEnd } : {})
		if (now.entity === leek.id && now.round === ROUND) played = { causes, lines: [...lines], calls }
	}
	assert.ok(played !== null, "Kassbi's turn 4 is replayed")
	assert.deepEqual(played.causes, [], "state without known doubt")
	const chosen = played.lines.findLast((text) => text.startsWith("[Book] chosen: ")) ?? assert.fail(played.lines.join("\n"))
	assert.match(chosen, /^\[Book\] chosen: \[95>27 flash\* leap:jump@146>95 boost:protein dmg 76\.6 heal 0\.0 danger 0 s /, chosen)
	assert.ok(!played.calls.some((call) => call.startsWith("laser>")), `no laser try: ${played.calls.join(" ")}`)
	// La tentative, hors du faisceau : son étape paie la perte de ma place devant (v41, part moyenne : 330,1 depuis la case finale 184).
	const unchosen = played.lines.find((text) => text.startsWith("[Book] unchosen with more damage: ")) ?? ""
	const tried = /\[184>(\d+) laser\+flash dmg 188\.9 heal 0\.0 danger 813\.1\d* s ([\d.]+) kill 0\.65\] reason: not kept in the beam/.exec(unchosen)
	assert.ok(tried !== null, unchosen)
	assert.deepEqual([tried[1], tried[2]], ["167", "273.5"], unchosen)
})
