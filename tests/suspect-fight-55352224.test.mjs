import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 157 : combat 55352224 (version 2, 4dde5ee, défaite contre WaffleWrath), rejoué par le banc du dépôt (`scripts/bench/` : état
// reconstruit de `fight.json` archivé, vrai `turn()` de Kassbi et de ses bulbes) avec le build testé (`dist/`). Table des items :
// `data/items-55352224.json`, extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`, `/api/summon/get-templates`,
// 4 décembre 2026). Au tour 24, WaffleWrath (#1), magnum en main à 2 cases, venait de toucher Kassbi pour 248 ; ses 5 bulbes (#3, #5, #7, #9,
// #11) à portée devenaient suspects, donc cibles : 6 > 4, le livre rendait la main au plan B (double_gun x2 sur un bulbe, puis recul).
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55352224.json", import.meta.url), "utf8")))

/** Lignes du tour `round` de Kassbi, ses tours d'avant et ceux de ses bulbes rejoués (sa mémoire est celle du combat). */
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

test("fight 55352224, turn 24: the magnum WaffleWrath holds explains the 248 HP lost, none of its bulbs becomes a suspect, the book plays", async () => {
	const lines = await kassbiTurn("55352224", 24)
	assert.deepEqual(lines.filter((line) => line.includes("may have hit me")), [], "avant : 5 bulbes suspects")
	assert.ok(!lines.some((line) => line.includes("enemies bound")), "avant : enemies bound (6 > 4), plan B")
	assert.ok(lines.includes("[EnemyMemory] loss 248 explained by WaffleWrath #1 (magnum): no other enemy becomes suspect"))
	assert.match(lines.find((line) => line.startsWith("[Book] chosen")) ?? assert.fail("the book chooses a plan"), /^\[Book\] chosen: \[/)
	const shots = lines.filter((line) => /^\[Tactical\] phase before action \{"phase":"(weapon shot|offensive chip)"/.test(line))
		.map((line) => JSON.parse(line.slice(line.indexOf("{"))).details.target)
	// Fiche 160 : le bulbe #3 a posé un bouclier sur WaffleWrath, il entre dans l'état du livre comme bulbe de soutien (`[Book] enemy bulbs`) et
	// le score peut le viser (avant la 160 : toutes les frappes sur #1). Intention gardée : le livre frappe ses propres cibles, pas le plan B.
	const support = (lines.find((line) => line.startsWith("[Book] enemy bulbs: support")) ?? "").split("; not targeted")[0]
	const kept = [...support.matchAll(/#(\d+) \(death/g)].map((match) => Number(match[1]))
	assert.ok(shots.length > 0 && shots.every((target) => target === 1 || kept.includes(target)),
		`the plan strikes WaffleWrath #1 or a support bulb ${kept} (avant la 157 : plan B sur le bulbe #3) : ${shots}`)
})
