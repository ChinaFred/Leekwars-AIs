import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 317. Combat 55324909 (J9-v2, d4edf84, Kassbi seul), rejoué par le banc du dépôt avec le build testé (`dist/`), table des items
// `data/items-55324909.json` (table publique du jeu). Au tour 8, Kassbi finit en 378, dont 3 voisines sur 4 sont des obstacles ; son bulbe #2
// finissait en 395, la 4e : aux tours 9 et 10 Kassbi n'atteint que sa case (`[Threat] 1/1 cells`), mort au tour 11. Au rejeu, l'invocation du
// bulbe #2 a divergé au tour 1 : il reçoit l'IA du build (`playBulbTurn`, profil des bulbes). Son aide du tour est le bandage sur Kassbi (au
// combat, sous d4edf84 : un casque ; depuis la fiche 153, la part servie le fait passer derrière le bandage). Avant la fiche (bba642a) : bandage
// en 395 (s 73,1 ; 395 ferme 37,4 PV de la meilleure sortie de Kassbi : 499 perte 0 -> 378 perte 37,4) ; depuis : le même bandage d'une case
// qui ne ferme rien (446, s 71,9), aucune ligne `[Bulb] exit`.
const fight = readFight("55324909")
const leek = fight.leeks.find((entry) => entry.name === "Kassbi")
const BULB = 2

test("fight 55324909, turn 8, bulb #2: the same bandage on Kassbi, not from 395, the only exit of his dead end (fiche 317)", async () => {
	const real = fight.turns.find((turn) => turn.entity === BULB && turn.round === 8)
	assert.match(real.lines.find((line) => line.startsWith("[Book] chosen")), /^\[Book\] chosen: \[395>395 /, "the fight ended in 395")
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")),
		tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55324909.json", import.meta.url), "utf8"))))
	let lines = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	const dist = fileURLToPath(new URL("../dist/", import.meta.url))
	const load = (path) => import(pathToFileURL(`${dist}${path}`).href)
	let turn
	for (const entry of entriesOf(leek.name)) {
		try { ({ turn } = await load(`Main/${entry}.js`)); break }
		catch (error) { if (error.code !== "ERR_MODULE_NOT_FOUND") throw error }
	}
	const { playBulbTurn } = await load("Team/BulbTurn.js")
	const { LeekProfile } = await load("Classes/LeekProfile.js")
	const { BULB_WEIGHTS } = await load("Classes/Plannification/BookObjective.js")
	const bulbProfile = new LeekProfile(BULB_WEIGHTS)
	let played = null
	for (let now = nextTurn(replay); now !== null && now.round <= 8; now = nextTurn(replay)) {
		if (replay.state.entities.get(now.entity)?.alive !== true) continue
		let ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
		// Bulbe de Kassbi dont l'invocation a divergé au rejeu : l'IA des bulbes du build.
		if (ai === undefined && fight.owners.get(now.entity) === leek.id) world.bulbAIs.set(now.entity, ai = () => playBulbTurn(bulbProfile))
		if (ai === undefined) continue
		const causes = causesOf(replay.state)
		lines = []
		const run = world.play(now.entity, ai)
		if (now.entity === BULB && now.round === 8) played = { causes, lines: [...lines], calls: run.calls }
	}
	assert.ok(played !== null, "bulb #2 plays turn 8")
	assert.deepEqual(played.causes, [], "turn 8 of the bulb starts from a certain state")
	assert.ok(played.lines.some((line) => line === "[Team] objective #2: heal:bandage #0 value 64.2"), played.lines.join("\n"))
	const chosen = played.lines.find((line) => line.startsWith("[Book] chosen"))
	assert.ok(chosen !== undefined, played.lines.join("\n"))
	assert.match(chosen, / ally heal:bandage>#0 32\.1 /, `the same bandage on Kassbi: ${chosen}`)
	const final = Number(/^\[Book\] chosen[^:]*: \[\d+>(\d+)/.exec(chosen)[1])
	assert.notEqual(final, 395, `not from 395: ${chosen}`)
	assert.deepEqual(played.calls.filter((call) => call.startsWith("move>")), [`move>${final}`])
	assert.deepEqual(played.lines.filter((line) => line.startsWith("[Bulb] exit")), [], "its final cell closes nothing")
})
