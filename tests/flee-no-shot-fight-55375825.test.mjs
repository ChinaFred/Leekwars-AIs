import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 162 : combat 55375825 (version 9, 38834d2, Kassbi seul contre LeekBaume), rejoué par le banc du dépôt (`scripts/bench/`) avec le
// build testé (`dist/`, profil de référence) ; table des items `data/items-55375825.json` (table publique du jeu, 4 décembre 2026, armes,
// puces et bulbe du combat). Au tour 3, Kassbi en (2,6) atteint la case (-2,6) à danger 0 ; le meilleur tir non létal (double_gun x 3,
// 81,1 dégâts) vaut −114,0 au score d'étape, l'approche sans tir en 499 (danger 151,2) −72,4 et le recul à l'abri −5,0. La pénalité de fuite
// retranchait 81,1 au recul (et pas à l'approche, qui ne tire pas non plus) : l'approche était jouée (combat : −149 PV à la phase de
// LeekBaume). Depuis la fiche 162, la fuite ne paie le tempo perdu que si le tir valait au moins l'étape sans tir qui ne recule pas.
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55375825.json", import.meta.url), "utf8")))

/** Lignes du tour `round` de Kassbi, son état de départ certain (rejeu des tours précédents, sa mémoire est celle du combat rejoué). */
async function kassbiTurn(id, round) {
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
		world.play(now.entity, ai)
		if (now.entity === kassbi.id && now.round === round) played = { causes, lines: [...lines] }
	}
	assert.ok(played !== null, `Kassbi plays turn ${round} of ${id}`)
	assert.deepEqual(played.causes, [], `turn ${round} of ${id} starts from a certain state`)
	return played.lines
}

test("fight 55375825, turn 3: with the best non-lethal shot below the step that stays without shooting, the retreat to a safe cell is not penalized and is chosen", async () => {
	const lines = await kassbiTurn("55375825", 3)
	const book = lines.filter((line) => line.startsWith("[Book]")).join("\n")
	assert.ok(lines.some((line) => /^\[Threat\] .* min 0\.0, safest \(-2,6\)/.test(line)), "a cell at danger 0 is reachable")
	assert.ok(lines.some((line) => line.startsWith("[Book] unchosen with more damage: [447>429 double_gun+double_gun+double_gun dmg 81.1") &&
		line.includes(" s -114.0]")), `the best non-lethal shot: 81.1 damage at -114.0\n${book}`)
	const chosen = lines.find((line) => line.startsWith("[Book] chosen")) ?? assert.fail(book)
	// Avant : [499>499 - dmg 0.0 heal 0.0 danger 151.2 s -72.4], approche sans tir sur une case à danger 151,2.
	assert.match(chosen, /^\[Book\] chosen: \[372>372 - dmg 0\.0 heal 0\.0 danger 0 s -5\.0\]$/, book)
	const plan = lines.find((line) => line.startsWith("[Tactical] plan before execution")) ?? assert.fail("plan line")
	assert.deepEqual(JSON.parse(plan.slice(plan.indexOf("{"))).destination, { x: -2, y: 6 }, "the safest cell")
})
