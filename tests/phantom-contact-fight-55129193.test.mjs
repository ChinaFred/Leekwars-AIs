import assert from "node:assert/strict"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { replayLeek } from "../scripts/bench/run-fight.mjs"

// Combat 55129193 (J4, 8423fa7, Kassbi seul, nul en 64 tours), rejoué par le banc du dépôt (`scripts/bench/`, état reconstruit de
// `fight.json` archivé, vrai `turn()` du poireau) avec le build testé (`dist/`). Table des items du combat : `data/items-55129193.json`,
// extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`, `/api/summon/get-templates`, 30 novembre 2026).
// Nonoch alterne à chacun de ses tours : approche de 3 cases (à 16 de Kassbi), recul de 3 (à 19). Tour 9 de Kassbi, juste après une
// approche. Avant (fiche 214) : l'ennemi simulé marchait de ses 3 PM vers Kassbi (il s'était approché à son dernier tour), protéine
// lancée sur place pour quatre étincelles promises au tour 3 (enchaînement 80,3, dont 42,7 au-delà de l'horizon) ; il recule au tour 10.
// Après : avance nette des deux derniers tours nulle, il tient sa distance aux tours simulés, aucun tir promis, pas de protéine perdue.
const fight = readFight("55129193")
const leek = fight.leeks.find((entry) => entry.name === "Kassbi")

test("fight 55129193, turn 9 of Kassbi: an enemy alternating approach and retreat is not awaited, no protein for a phantom contact", async () => {
	const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === 9)
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const run = await replayLeek({
		dist: fileURLToPath(new URL("../dist/", import.meta.url)), fight: fight.file, items: fileURLToPath(new URL("./data/items-55129193.json", import.meta.url)),
		entries: entriesOf(leek.name), leek: leek.id, depths, full: real.start
	})
	assert.equal(run.unplayable, undefined, run.unplayable)
	const ninth = run.turns.find((turn) => turn.round === 9)
	assert.deepEqual(ninth.causes, [], "turn 9 starts from a certain state")
	assert.ok(real.lines.some((line) => /^\[Book\] chosen: \[217>217 - boost:protein /.test(line)), "the fight: protein cast in place")
	const chosen = ninth.lines.find((line) => line.startsWith("[Book] chosen:"))
	assert.ok(chosen !== undefined, "the book plays")
	assert.doesNotMatch(chosen, /protein/, chosen)
	const best = ninth.lines.find((line) => line.startsWith("[Book] beam"))
	assert.ok(!/ dmg [1-9]/.test(best), `no shot promised at turns 2 and 3 while it holds its distance: ${best}`)
	const history = ninth.lines.find((line) => line.startsWith("[History] T9"))
	assert.doesNotMatch(history, /protein/, history)
})
