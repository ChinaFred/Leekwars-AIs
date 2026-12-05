import assert from "node:assert/strict"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { replayLeek } from "../scripts/bench/run-fight.mjs"

// Combat 55129193 (J4, 8423fa7, Kassbi seul contre Nonoch, nul en 64 tours), rejoué par le banc du dépôt (`scripts/bench/`, état reconstruit de
// `fight.json` archivé, vrai `turn()` du poireau) avec le build testé (`dist/`). Table des items du combat : `data/items-55129193.json`,
// extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`, `/api/summon/get-templates`, 30 novembre 2026).
// Tour 14 : Kassbi sur 217, en (-4,-1), à 8 cases du coffre de fer en (3,-2) (portée retenue 7, danger forfaitaire 3 x 694 = 2082) ; Nonoch
// en (14,0). Chaque pas qui rapproche à pied de sa zone de tir entre dans celle du coffre. Avant (fiche 127) : la route du progrès traversait
// le coffre, chaque pas du détour avait un progrès nul ou négatif, et Kassbi restait sur 217 (64 tours sur la même case, sans dégât).
// Après : le détour hors de la zone du coffre a un progrès positif ; Kassbi y marche, à danger 0.
const fight = readFight("55129193")
const leek = fight.leeks.find((entry) => entry.name === "Kassbi")
const CHEST = { x: 3, y: -2 }
const CHEST_STEPS = 7

test("fight 55129193, turn 14 of Kassbi: the walk goes around the zone of the iron chest instead of staying on cell 217", async () => {
	const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === 14)
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const run = await replayLeek({
		dist: fileURLToPath(new URL("../dist/", import.meta.url)), fight: fight.file, items: fileURLToPath(new URL("./data/items-55129193.json", import.meta.url)),
		entries: entriesOf(leek.name), leek: leek.id, depths, full: real.start
	})
	assert.equal(run.unplayable, undefined, run.unplayable)
	const turn = run.turns.find((entry) => entry.round === 14)
	assert.deepEqual(turn.causes, [], "turn 14 starts from a certain state")
	const lines = turn.lines
	// Même terrain que le combat : zone atteignable, carte de danger (le coffre la porte), case de départ.
	for (const prefix of ["[Reachable]", "[Threat]"]) {
		assert.equal(lines.find((line) => line.startsWith(prefix)), real.lines.find((line) => line.startsWith(prefix)), prefix)
	}
	assert.ok(real.lines.some((line) => line.startsWith("[Book] chosen: [217>217 ")), "the fight stayed on 217")
	const chosen = lines.find((line) => line.startsWith("[Book] chosen:"))
	assert.ok(chosen !== undefined, "the book plays")
	assert.doesNotMatch(chosen, /^\[Book\] chosen: \[217>217 /, `it leaves cell 217: ${chosen}`)
	assert.match(chosen, / dmg 0\.0 .* danger 0 /, `no shot yet, no danger on its cell: ${chosen}`)
	const plan = JSON.parse(lines.find((line) => line.startsWith("[Tactical] plan before execution ")).slice("[Tactical] plan before execution ".length))
	assert.deepEqual(plan.origin, { x: -4, y: -1 })
	const crow = (cell) => Math.abs(cell.x - CHEST.x) + Math.abs(cell.y - CHEST.y)
	assert.ok(crow(plan.destination) > CHEST_STEPS, `its cell is out of the chest reach: ${JSON.stringify(plan.destination)}`)
	assert.match(lines.find((line) => line.startsWith("[History] T14")), /^\[History\] T14 TP \d+\/10 MP 5\/5 /, "its 5 MP walk (before: 0 / 5)")
})
