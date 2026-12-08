import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 159 : la ligne `[Book] fight end` (fiche 156) sort sous le quota du journal (fiche 313). Combat 55360495 (version 3, Kassbi seul et ses
// bulbes contre WaffleWrath, 64 manches), rejoué en entier par le banc du dépôt (`scripts/bench/`) avec le build testé (`dist/`) ; table des items
// `data/items-55360495.json`, extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`, `/api/summon/get-templates`,
// 4 décembre 2026). En combat, le journal était au quota dès la manche 61 (498 793 caractères à la fin) : de T61 à T64, seules les lignes
// essentielles du tour de Kassbi sortaient, et `[Book] fight end` manquait aux trois derniers tours. Le rejeu écrit un peu moins : avant
// chacun de ses tours 62 à 64, des lignes essentielles de remplissage portent le journal du module à la réserve de la manche qui s'ouvre (une
// ligne ordinaire ne tient plus), sous la part de l'éleveur (le moteur garde tout). Fiche 185 : avant, le remplissage ne laissait qu'une
// manche de réserve pour les trois ; il ne tenait que si ce remplissage grossissait lui-même la plus grosse manche essentielle (14 801 au
// départ), plus quand le rejeu, qui s'écarte du combat dès la manche 13, écrit davantage avant (482 896 caractères à la manche 61 au lieu de
// 463 285) : 4 401 de place pour 5 949 de lignes essentielles (dont 14 tours de bulbes au lieu de 11), 501 548 à la fin.
const fight = readFight("55360495")
const kassbi = fight.leeks.find((entry) => entry.name === "Kassbi")
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55360495.json", import.meta.url), "utf8")))
const FILLED = 61

/** Lignes des tours 62 à 64 de Kassbi et de ses bulbes, journal porté au quota après le tour 61 de Kassbi. */
async function lastTurns() {
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	const dist = fileURLToPath(new URL("../dist/", import.meta.url))
	let turn
	for (const entry of entriesOf(kassbi.name)) {
		try { ({ turn } = await import(pathToFileURL(`${dist}Main/${entry}.js`).href)); break }
		catch (error) { if (error.code !== "ERR_MODULE_NOT_FOUND") throw error }
	}
	const { LOG_CONTEXT, journalState, log } = await import("../dist/Toolbox/Logger.js")
	const leek = new Map()
	const bulbs = []
	let filled = null
	for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
		const ai = now.entity === kassbi.id ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		if (now.entity === kassbi.id && now.round > FILLED) {
			// Avant chacun des tours 62 à 64 de Kassbi, journal porté à la réserve de la manche qu'il ouvre : ses manches restantes, elle
			// comprise (64 - manche + 1), × la plus grosse manche essentielle (`reserve` de la manche encore ouverte / ses manches restantes).
			const open = 64 - now.round + 2
			const reserve = () => journalState().reserve / open * (open - 1)
			while (journalState().written + reserve() < journalState().share) log("x".repeat(980), LOG_CONTEXT.PLANNING, { essential: true })
			filled ??= journalState()
		}
		const causes = causesOf(replay.state)
		lines = []
		world.play(now.entity, ai)
		if (now.round <= FILLED) continue
		if (now.entity === kassbi.id) leek.set(now.round, { causes, lines: [...lines] })
		else bulbs.push({ round: now.round, id: now.entity, lines: [...lines] })
	}
	return { leek, bulbs, filled, end: journalState() }
}

test("fight 55360495, turns 62 to 64 under the journal quota: Kassbi's [Book] fight end line is written, not a bulb's", async () => {
	const { leek, bulbs, filled, end } = await lastTurns()
	assert.ok(filled !== null && filled.written < filled.share, `journal filled under the share: ${JSON.stringify(filled)}`)
	assert.ok(end.written < end.share, `the engine keeps every line: ${JSON.stringify(end)}`)
	for (const round of [62, 63, 64]) {
		const played = leek.get(round)
		assert.ok(played !== undefined, `Kassbi plays turn ${round}`)
		assert.deepEqual(played.causes, [], `turn ${round} starts from a certain state`)
		const lines = played.lines
		// Sous le quota : aucune ligne ordinaire (zone, carte, profil du livre), les lignes essentielles sortent.
		assert.ok(!lines.some((line) => /^\[(Reachable|Threat)\]|^\[Book\] profile/.test(line)), `turn ${round}: no ordinary line\n${lines.join("\n")}`)
		assert.ok(lines.some((line) => line.startsWith("[Book] chosen")), `turn ${round}: [Book] chosen`)
		const ends = lines.filter((line) => line.startsWith("[Book] fight end"))
		assert.equal(ends.length, 1, `turn ${round}: one [Book] fight end line (before: none)\n${lines.join("\n")}`)
		assert.match(ends[0], new RegExp(`^\\[Book\\] fight end: turn ${round}/64, ${65 - round} simulated turns?, played before me: WaffleWrath #1, `))
	}
	// Tour d'un bulbe : journal réduit (fiche 309), la ligne de fin n'y est pas essentielle. Le banc ne rejoue un bulbe que si l'invocation de
	// Kassbi suit le combat archivé ; depuis la fiche 160 (bulbes de soutien de WaffleWrath dans l'état, égalité de score au tour 9), il s'en
	// écarte plus tôt : 11 tours de bulbes rejoués aux manches 62 à 64 (avant : 20). Intention gardée : des tours de bulbes sont vérifiés.
	assert.ok(bulbs.length > 0, `bulb turns replayed: ${bulbs.length}`)
	assert.ok(!bulbs.some(({ lines }) => lines.some((line) => line.startsWith("[Book] fight end"))), "no bulb writes [Book] fight end")
})
