import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 157 : combat 55352224 (version 2, 4dde5ee), rejoué par le banc du dépôt (`scripts/bench/`) avec le build testé (`dist/`) ; table des
// items `data/items-55352224.json` (table publique du jeu, 4 décembre 2026). Au tour 24 du combat, WaffleWrath (#1) et ses 5 bulbes (#3, #5,
// #7, #9, #11), tous suspects, étaient 6 cibles : au-delà du plafond (`TACTICAL_LIMITS.enemies` = 4), le livre rendait null (`enemies bound`)
// et le plan B tirait double_gun x2 sur le bulbe #3 puis reculait. Ici les 5 bulbes sont rendus suspects avant le tour 24, comme dans le combat
// (la suspicion de la fiche 157 ne les y rendrait plus) : le livre garde les 4 cibles les plus dangereuses sur moi, les 2 autres restent des
// sources de danger.
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55352224.json", import.meta.url), "utf8")))
const BULBS = [3, 5, 7, 9, 11]

/** Lignes du tour `round` de Kassbi ; `before` est appelé juste avant ce tour (sa mémoire est celle du combat rejoué). */
async function kassbiTurn(id, round, before) {
	const fight = readFight(id)
	const kassbi = fight.leeks.find((entry) => entry.name === "Kassbi")
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	const dist = fileURLToPath(new URL("../dist/", import.meta.url))
	let turn
	for (const entry of entriesOf(kassbi.name)) {
		try { ({ turn } = await import(pathToFileURL(`${dist}Main/${entry}.js`).href)); break }
		catch (error) { if (error.code !== "ERR_MODULE_NOT_FOUND") throw error }
	}
	let played = null
	for (let now = nextTurn(replay); now !== null && now.round <= round; now = nextTurn(replay)) {
		const ai = now.entity === kassbi.id ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		const causes = causesOf(replay.state)
		lines = []
		if (now.entity === kassbi.id && now.round === round) await before()
		world.play(now.entity, ai)
		if (now.entity === kassbi.id && now.round === round) played = { causes, lines: [...lines] }
	}
	assert.ok(played !== null, `Kassbi plays turn ${round} of ${id}`)
	assert.deepEqual(played.causes, [], `turn ${round} of ${id} starts from a certain state`)
	return played.lines
}

test("fight 55352224, turn 24, six targets: the book keeps WaffleWrath and the three bulbs most dangerous to me, and strikes only them", async () => {
	const { enemyMemory } = await import("../dist/Brain/TurnObservation.js")
	const lines = await kassbiTurn("55352224", 24, () => {
		for (const id of BULBS) enemyMemory.getProfile(id).suspectedHit = true
	})
	assert.ok(!lines.some((line) => line.includes("enemies bound")), "avant : enemies bound (6 > 4), plan B sur le bulbe #3")
	assert.ok(lines.some((line) => line.startsWith("[Book] chosen")), "the book chooses a plan")
	assert.deepEqual(lines.filter((line) => line.startsWith("[Book] targets")),
		["[Book] targets beyond 4: kept WaffleWrath #1, puny_bulb #3, puny_bulb #5, puny_bulb #7; danger sources only: puny_bulb #9 22.5, puny_bulb #11 22.5"])
	const shots = lines.filter((line) => /^\[Tactical\] phase before action \{"phase":"(weapon shot|offensive chip)"/.test(line))
		.map((line) => JSON.parse(line.slice(line.indexOf("{"))).details.target)
	assert.ok(shots.length > 0, "the plan strikes")
	// Le score choisit parmi les cibles gardées (ici sword sur le bulbe #3 puis spark sur #5) ; jamais une source de danger écartée.
	assert.ok(shots.every((target) => [1, 3, 5, 7].includes(target)), `shots on kept targets only: ${shots}`)
})
