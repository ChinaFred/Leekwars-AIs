import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 132. Combat 55154091 (J5.2, bc1df04, Kassbi seul contre Rakambda), rejoué par le banc du dépôt (`scripts/bench/`, état reconstruit
// de `fight.json` archivé, vrai `turn()` de Kassbi et tour de son bulbe, module partagé) avec le build testé (`dist/`). Table des items du
// combat : `data/items-55154091.json`, extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`,
// `/api/summon/get-templates`, 1er décembre 2026). Tour 1 : Kassbi invoque le bulbe #2 (bulbe chétif) en 550, qui lance sa protéine sur lui.
// Tour 2 : rien à soigner ni à booster (Kassbi à PV pleins, sa protéine encore active), aucun ennemi à portée du caillou. Au combat, le
// bulbe a marché 3 cases jusqu'en 517 (danger 454, bien au-delà de ses PV) pour un progrès de 3,8 points, sans rien lancer, et il y est
// mort. Survie des bulbes à 0 (`SURVIVAL.kamikaze`) : sa mort ne coûtait rien. Depuis, elle coûte ce qu'il vaut encore pour Kassbi (sa
// protéine d'un cycle sur deux, avec SES poids) × le risque mesuré d'en mourir sur une case mortelle (0,24) : plus qu'un pas.
const fight = readFight("55154091")
const leek = fight.leeks.find((entry) => entry.name === "Kassbi")
const BULB = 2

test("fight 55154091, turn 2, bulb #2: it no longer walks onto the lethal cell 517 (danger 454) without acting (fiche 132)", async () => {
	const real = fight.turns.find((turn) => turn.entity === BULB && turn.round === 2)
	assert.match(real.lines.find((line) => line.startsWith("[Book] chosen")), /^\[Book\] chosen: \[517>517 - dmg 0\.0 heal 0\.0 danger 453\.[0-9]+ s 3\.8\]$/,
		"the fight walked to 517 without acting")
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")),
		tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55154091.json", import.meta.url), "utf8"))))
	let lines = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	const dist = fileURLToPath(new URL("../dist/", import.meta.url))
	let turn
	for (const entry of entriesOf(leek.name)) {
		try { ({ turn } = await import(pathToFileURL(`${dist}Main/${entry}.js`).href)); break }
		catch (error) { if (error.code !== "ERR_MODULE_NOT_FOUND") throw error }
	}
	let played = null
	for (let now = nextTurn(replay); now !== null && now.round <= 2; now = nextTurn(replay)) {
		const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined) continue
		const causes = causesOf(replay.state)
		const life = replay.state.entities.get(now.entity).life
		lines = []
		world.play(now.entity, ai)
		if (now.entity === BULB && now.round === 2) played = { causes, life, lines: [...lines] }
	}
	assert.ok(played !== null, "Kassbi summoned the bulb as in the fight: it plays turn 2")
	assert.deepEqual(played.causes, [], "turn 2 of the bulb starts from a certain state")
	const chosen = played.lines.find((line) => line.startsWith("[Book] chosen"))
	assert.ok(chosen !== undefined, "the bulb plays its book")
	const [, cell, items, danger] = /^\[Book\] chosen: \[\d+>(\d+) (\S+).* danger ([\d.]+) s /.exec(chosen)
	assert.notEqual(cell, "517", `not on 517: ${chosen}`)
	const acts = items !== "-" || / ally (heal|boost):/.test(chosen) || / support:/.test(chosen)
	assert.ok(Number(danger) < played.life || acts, `a lethal final cell (${danger} >= ${played.life} HP) only to act: ${chosen}`)
})
