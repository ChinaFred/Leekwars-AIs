import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 175. Combat 55449964 (classé, version 32, fc603c3, GrosPoivreau et ses bulbes contre Ramdamm, perdu), rejoué par le banc du dépôt
// (`scripts/bench/`) avec le build testé (`dist/`) ; table des items `data/items-55449964.json` (table publique du jeu lue par le banc, réduite
// aux puces, armes et invocations du combat). Tour 5, à PV pleins : GrosPoivreau recule en 159 (danger 0) et lance vaccine, soin crédité 0
// (aucun PV manquant), à −12,0 ; le recul seul paie la fuite sans tir (531,6, le tir non létal stalactite + iceberg depuis 165), le recul +
// vaccine en était exempté parce qu'il lançait un soutien. Un soutien crédité 0 laisse la pénalité entière : le plan joué tire.
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55449964.json", import.meta.url), "utf8")))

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

/** Premier tour `[case>case actions … dmg <d> …]` d'une ligne du livre. */
const firstStep = (line) => /\[(\d+)>(\d+) [^\]]*? dmg ([\d.]+) [^\]]*\]/.exec(line)

test("fight 55449964, turn 5 of GrosPoivreau: a retreat with a vaccine credited 0 pays the flee penalty, the played plan shoots", async () => {
	const fight = readFight("55449964")
	const leek = fight.leeks.find((entry) => entry.name === "GrosPoivreau")
	const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === 5).lines
	// Avant : recul + vaccine à PV pleins (soin 0,0) joué, sans pénalité ; un tir non létal de 531,6 existait.
	assert.ok(real.includes("[Book] chosen: [159>159 - support:vaccine dmg 0.0 heal 0.0 danger 0 s -12.0]"))
	assert.match(real.find((line) => line.startsWith("[Book] unchosen")), /^\[Book\] unchosen with more damage: \[165>165 stalactite\+iceberg dmg 531\.6 /)
	const lines = await leekTurn("55449964", "GrosPoivreau", "GrosPoivreau_Book", 5)
	const chosen = lines.find((line) => line.startsWith("[Book] chosen: "))
	assert.ok(chosen !== undefined)
	assert.ok(Number(firstStep(chosen)[3]) > 0, `the played plan shoots: ${chosen}`)
	assert.doesNotMatch(chosen, /support:vaccine/)
	// Aucun enchaînement retenu ne s'ouvre sur un recul sans tir exempté : sans dégâts au tour 1, il porte la pénalité de fuite.
	for (const line of lines.filter((entry) => entry.startsWith("[Book] beam "))) {
		const step = firstStep(line)
		if (Number(step[3]) === 0) assert.match(step[0], /\(flee no shot -531\.6\)/, line)
	}
	assert.match(lines.find((line) => line.startsWith("[History] T5 ")), /stalactite:1:/)
})
