import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 174. Combat 55428082 (version 29, 6fc2e34, Kassbi et ses bulbes contre LeekBaume), rejoué par le banc du dépôt (`scripts/bench/`) avec le
// build testé (`dist/`) ; table des items `data/items-55428082.json` (table publique du jeu lue par le banc le 5 décembre 2026, réduite aux puces,
// armes et invocations du combat). Tour 1 : Kassbi saute en 431 et invoque, sur la promesse d'une stalactite de 289 depuis 445 au tour 2. Au
// combat, elle n'a pas porté : 0 PT employé aux tours 2 et 3 (saut en recharge), premier dégât au tour 4. Avant mon
// premier dégât et sans saut prêt au tour simulé 2, la promesse compte à sa part tenue (0,595 de 0,6). Avec les profils de référence des
// tests, Kassbi garde le saut sans tir promis au tour 2 ; avec son profil de la version 29, le banc donne protéine et invocation en 380, saut
// au tour 2.
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55428082.json", import.meta.url), "utf8")))

/** Lignes du tour `round` de `name` (IA `Main/<entry>.js`), rejoué avec ses bulbes. */
async function leekTurn(id, name, entry, round) {
	const fight = readFight(id)
	const leek = fight.leeks.find((candidate) => candidate.name === name)
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	const { turn } = await import(pathToFileURL(`${fileURLToPath(new URL("../dist/", import.meta.url))}Main/${entry}.js`).href)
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

/** Étapes `[case>case actions …]` d'une ligne `[Book] beam`. */
const stepsOf = (line) => [...line.matchAll(/\[(\d+>\d+ [^\]]*)\]/g)].map((match) => match[1])

test("fight 55428082, turn 1 of Kassbi: no shot promised at turn 2 right after spending the jump, before any damage", async () => {
	const fight = readFight("55428082")
	const leek = fight.leeks.find((entry) => entry.name === "Kassbi")
	const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === 1).lines
	assert.ok(real.includes("[History] T1 TP 10/10 MP 7/7 dealt 0 taken 0 passive 0 | move:7:-; jump:1:-; puny_bulb:1:-"))
	assert.match(real.find((line) => line.startsWith("[Book] beam ")),
		/^\[Book\] beam [\d.]+: \[431>431 - leap:jump@380>431 summon:puny_bulb@377 [^\]]*\] \[445>445 stalactite boost:protein dmg 289\.1 /)
	const lines = await leekTurn("55428082", "Kassbi", "Kassbi_Book", 1)
	const beams = lines.filter((line) => line.startsWith("[Book] beam "))
	assert.ok(beams.length > 0)
	// Avant : la ligne du combat en tête (saut et invocation, stalactite promise au tour 2 depuis 445).
	for (const line of beams) {
		const [first, second] = stepsOf(line)
		if (first.includes("leap:")) assert.match(second, / dmg 0\.0 /, `jump spent at turn 1, shot promised at turn 2: ${line}`)
	}
	const chosen = lines.find((line) => line.startsWith("[Book] chosen: "))
	assert.doesNotMatch(chosen, /^\[Book\] chosen: \[431>431 - leap:jump@380>431 summon:puny_bulb@377 /)
})
