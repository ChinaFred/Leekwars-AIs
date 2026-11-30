import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { readFight } from "../scripts/bench/bench.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Combat 55121536 (J3, f877e74, combat d'éleveur, défaite), état reconstruit de `fight.json` archivé par le banc (`scripts/bench/`).
// Table des items du combat : `data/items-55121536.json`, extraite de la table publique du jeu (`/api/chip/get-all`,
// `/api/weapon/get-all`, `/api/summon/get-templates`, 30 novembre 2026). Ordre de jeu : Kassbi (#0), son bulbe (#4, invoqué au tour 1),
// KrazyKlick (#2), Poireautecteur (#1), KrazyKeel (#3).
const fight = readFight("55121536")
const tables = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55121536.json", import.meta.url), "utf8")))
const KASSBI = 0, POIREAUTECTEUR = 1, KRAZYKLICK = 2, KRAZYKEEL = 3, BULB = 4

/** Monde du jeu au début du tour `round` de l'entité `entity` : `play(fn)` exécute `fn` dans ce tour. */
function worldAt(entity, round) {
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), tables)
	let turn = nextTurn(replay)
	while (turn !== null && (turn.entity !== entity || turn.round !== round)) turn = nextTurn(replay)
	assert.ok(turn !== null, `turn ${round} of #${entity}`)
	const log = console.log
	const world = installWorld(replay, () => {})
	console.log = log
	return { replay, play: (fn) => { let result; world.play(entity, () => { result = fn() }); return result } }
}

test("replayed game API: turn order of the engine, a bulb right after its summoner, a dead leek leaves the order", () => {
	const orderOf = (ids) => ids.map((id) => Fight.getAllies().concat(Fight.getEnemies()).find((entity) => entity.id === id).turnOrder)
	const second = worldAt(POIREAUTECTEUR, 2)
	assert.deepEqual(second.play(() => orderOf([KASSBI, BULB, KRAZYKLICK, POIREAUTECTEUR, KRAZYKEEL])), [1, 2, 3, 4, 5])
	assert.deepEqual(second.play(() => Fight.getAllies().concat(Fight.getEnemies()).map((entity) => entity.isStatic)), [false, false, false, false, false])
	// Poireautecteur meurt au tour 4 de KrazyKlick : il sort de l'ordre, les suivants avancent d'un rang.
	const fifth = worldAt(KASSBI, 5)
	assert.deepEqual(fifth.play(() => orderOf([KASSBI, BULB, KRAZYKLICK, POIREAUTECTEUR, KRAZYKEEL])), [1, 2, 3, null, 4])
})
