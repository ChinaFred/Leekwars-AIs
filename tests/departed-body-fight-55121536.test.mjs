import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { readFight } from "./helpers/fixture-fights.mjs"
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
	// Fiche 213 : camp (`side`, getSide) = équipe du combat ; le bulbe a celle de son invocateur.
	const sideOf = (ids) => ids.map((id) => Fight.getAllies().concat(Fight.getEnemies()).find((entity) => entity.id === id).side)
	assert.deepEqual(second.play(() => sideOf([KASSBI, BULB, POIREAUTECTEUR, KRAZYKLICK, KRAZYKEEL])), [1, 1, 1, 2, 2])
})

test("fight 55121536, turn 2 of Poireautecteur: Kassbi, who plays before KrazyKlick, no longer hides cell 127 from 234", async () => {
	// Combat : Poireautecteur finit en 127, danger annoncé 153,6 (4 étincelles depuis 305, sans ligne de vue). Kassbi, en 145 sur la ligne
	// de 234 à 127, joue avant KrazyKlick (145 → 197 → 214) ; KrazyKlick va en 234, lance protéine, flamme (107) et stalactite (264) :
	// 371 PV, Poireautecteur meurt au tour 4. Carte du même état (observation réelle du tour, vrai `observeTurn`) avec le build testé.
	const second = worldAt(POIREAUTECTEUR, 2)
	const { initLeekLogging, LogConfig } = await import("../dist/Toolbox/Logger.js")
	const { observeTurn, enemyMemory } = await import("../dist/Brain/TurnObservation.js")
	initLeekLogging(new LogConfig().setAll(false))
	const part = second.play(() => {
		assert.equal(Fight.getAllies().find((ally) => ally.id === KASSBI).cell.id, 145, "Kassbi on the line 234 → 127")
		observeTurn(Fight.me)
		const entry = [...enemyMemory.getThreatMap().entries()].find((cell) => cell.cell.id === 127)
		const threat = entry.breakdown.find((threat) => threat.enemyId === KRAZYKLICK)
		return { damage: Math.round(threat.damage * 10) / 10, from: threat.shotCell.id, chips: threat.chips.map((chip) => chip.name), boost: threat.boostTp }
	})
	assert.deepEqual(part, { damage: 391.5, from: 234, chips: ["stalactite", "flame"], boost: 3 },
		"avant : 153,6 depuis 305 (4 étincelles), le corps de Kassbi bouchait la vue de 234")
})
