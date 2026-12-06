import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"
import { actionHistory } from "../dist/Classes/Context/StagnationTracker.js"

// Fiche 160 : les étapes qui visent d'abord un bulbe de soutien ne forment qu'un groupe de diversité (`supportGroupOf`), comme les réductions
// d'effets de la fiche 152. Combat 55360498 (version 3, Kassbi contre CowReforged), rejoué par le banc du dépôt (`scripts/bench/` : état
// reconstruit de `fight.json` archivé, vrai `turn()` de Kassbi et de ses bulbes) avec le build testé (`dist/`). Table des items :
// `data/items-55360498.json`, extraite du cache du banc (table publique du jeu, `/api/chip/get-all`, `/api/weapon/get-all`,
// `/api/summon/get-templates`). Au tour 3, le bulbe #2 porte un bouclier et un boost de force sur CowReforged : il entre dans l'état. Chaque
// tir sur lui (spark x3, spark x4, suite) formait son groupe ; notés -75 à -92, trois prenaient trois des cinq places du niveau 1 et
// chassaient l'attente en 134, qui porte le meilleur enchaînement (double_gun x3 au tour 2, 181,8 de dégâts, total 52,4) : le livre jouait
// spark x4 en 187 (total 37,3). Fiche 171 (caillou du bulbe chétif à 0,04 au lieu de 0,13) : même enchaînement, total 52,2 (prochaine
// invocation 0,1), relevé de nouveau. Fiche 174 : Kassbi n'a encore infligé aucun dégât et n'a pas de saut ; avec sa vraie mémoire, le
// double_gun x3 promis au tour 4 compte à sa part tenue (0,595) et le tour 3 joue spark x4 en 187 (37,2 ; au combat, la promesse a tenu :
// 177 dégâts au tour 4). Ce test garde les groupes de diversité : sa mémoire dit « déjà frappé » (`ActionHistory.struck`), score d'avant
// au bit près.
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55360498.json", import.meta.url), "utf8")))
Object.defineProperty(actionHistory, "struck", { get: () => true })

/** Lignes du tour `round` de Kassbi dans le combat `id`, ses tours d'avant et ceux de ses bulbes rejoués (sa mémoire est celle du combat). */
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
	const real = fight.turns.find((entry) => entry.entity === kassbi.id && entry.round === round)
	return { lines: played.lines, real: real.lines.find((line) => line.startsWith("[Book] chosen")) }
}

test("fight 55360498, turn 3: shots on the support bulb no longer push the wait in 134 out of the beam (the fight's decision is kept)", async () => {
	const { lines, real } = await kassbiTurn("55360498", 3)
	assert.match(real, /^\[Book\] chosen: \[134>134 - /, "the fight waited in 134")
	assert.ok(lines.some((line) => /^\[Book\] enemy bulbs: support puny_bulb #2 \(death: CowReforged #1 shield /.test(line)), "bulb #2 is a support")
	const chosen = lines.find((line) => line.startsWith("[Book] chosen")) ?? assert.fail("the book chooses a plan")
	assert.match(chosen, /^\[Book\] chosen: \[134>134 - /, "avant : spark x4 en 187, enchaînement 37,3 au lieu de 52,4")
	assert.ok(lines.some((line) => /^\[Book\] beam 52\.2: \[134>134 - .*\[14>14 double_gun\+double_gun\+double_gun dmg 181\.8 /.test(line)))
})
