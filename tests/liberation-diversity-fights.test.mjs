import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 152 (suite) : la libération ne chasse plus du faisceau l'étape que le tour 1 gardait sans elle. Combats rejoués par le banc du dépôt
// (`scripts/bench/` : état reconstruit de `fight.json` archivé, vrai `turn()` de Kassbi et de ses bulbes) avec le build testé (`dist/`).
// Tables des items : `data/items-<combat>.json`, extraites de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`,
// `/api/summon/get-templates`, 3 décembre 2026). Banc de la fiche (J9, de569fe) : au tour 9 de 55265605 (Bragon 45 de bouclier absolu),
// chaque variante de libération formait son groupe de diversité ; deux prenaient deux des cinq places du niveau 1 et chassaient spark x3
// en 316 (2e membre de son groupe, gardé par la 2e passe de `selectTop`), qui portait le meilleur enchaînement : Kassbi tirait double_gun
// x2 en 525. Depuis : les réductions d'effets ne forment qu'un groupe (`releaseGroupOf`) et le tour 1 a une place de plus quand il en lit.
// Le groupe unique seul ne suffit pas (vérifié : le tour 9 échoue encore sans la place de plus).
const items = (id) => tablesFrom(JSON.parse(readFileSync(new URL(`./data/items-${id}.json`, import.meta.url), "utf8")))

/** Lignes du tour `round` de Kassbi dans le combat `id`, ses tours d'avant et ceux de ses bulbes rejoués (sa mémoire est celle du combat). */
async function kassbiTurn(id, round) {
	const fight = readFight(id)
	const kassbi = fight.leeks.find((entry) => entry.name === "Kassbi")
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items(id))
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

const chosenOf = (lines) => lines.find((line) => line.startsWith("[Book] chosen")) ?? assert.fail("the book chooses a plan")

// Fiche 119, commit 2 : le tour 7 rejoué change (laser x 2, danger 540, pour une mise à mort au tour 3 simulé à la chance 0,30, au lieu de
// double_gun x 2) ; l'exposition annoncée, lue par la mémoire, abaisse la fraction apprise du tour 9 (0,611 → 0,425 ; combat : 0,475) et les
// trois étincelles sur Bragon partent de 351 (fin en 315) au lieu de 316. L'intention reste : les variantes de libération ne les chassent pas.
// Courbe de mort recalée (18 décembre 2026) : double_gun x 2 (danger 192) passe devant ; aucune variante de libération n'est jouée.
test("fight 55265605, turn 9: the liberation variants are candidates and stay out of the played turn", async () => {
	const { lines, real } = await kassbiTurn("55265605", 9)
	assert.match(real, /^\[Book\] chosen: \[316>316 spark\+spark\+spark /, "the fight cast spark x3 from 316")
	assert.ok(lines.some((line) => /^\[Book\] release rejected: /.test(line)), "a liberation was a candidate and was not chosen")
	assert.match(chosenOf(lines), /^\[Book\] chosen: \[\d+>\d+ double_gun\+double_gun /)
	assert.doesNotMatch(chosenOf(lines), /release:/)
})

test("guard, fight 55324925, turn 3: the liberation is still cast when its chain is the best (Radio 103 absolute shield)", async () => {
	const { lines, real } = await kassbiTurn("55324925", 3)
	assert.match(real, /^\[Book\] chosen: \[169>169 sword boost:motivation/, "the fight boosted and struck through the shield")
	assert.match(chosenOf(lines), / release:liberation>#1 103\/0>60\.9\/0 /)
	assert.ok(lines.some((line) => /^\[Book\] release kept: /.test(line)))
})
