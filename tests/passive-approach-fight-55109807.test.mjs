import assert from "node:assert/strict"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { replayLeek } from "../scripts/bench/run-fight.mjs"

// Combat 55109807 (J2, 37e41a9, combat d'éleveur, défaite), rejoué par le banc du dépôt (`scripts/bench/`, état reconstruit de
// `fight.json` archivé, vrai `turn()` du poireau) avec le build testé (`dist/`). Table des items du combat : `data/items-55109807.json`,
// extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`, `/api/summon/get-templates`, 30 novembre 2026).
// Tour 9 de Poireautecteur (324 PV) : ses trois tours « passifs » étaient des soins (bandage, le compteur ne repart à zéro que sur un
// dégât infligé). Avant (fiche 307) : `[Tactical] passive approach … book search skipped`, marche de 4 PM vers une case de danger 229,6
// (sous la garde de 0,75 × 324 PV), 0 PT sur 12 ; puis 56 et 180 PV perdus, mort au tour 12. Après : le livre est lancé et joue son plan.
const fight = readFight("55109807")
const leek = fight.leeks.find((entry) => entry.name === "Poireautecteur")

test("fight 55109807, turn 9 of Poireautecteur: after 3 passive turns the book plays its plan; no forced walk into the danger", async () => {
	const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === 9)
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const run = await replayLeek({
		dist: fileURLToPath(new URL("../dist/", import.meta.url)), fight: fight.file, items: fileURLToPath(new URL("./data/items-55109807.json", import.meta.url)),
		entries: entriesOf(leek.name), leek: leek.id, depths, full: real.start
	})
	assert.equal(run.unplayable, undefined, run.unplayable)
	const at = (round) => run.turns.find((turn) => turn.round === round)
	// Depuis la fiche 210 (corps tués d'abord, puces de PM ennemies), la carte de danger des tours 6 à 8 n'est plus celle du combat :
	// le build y marche ailleurs (le rejeu reprend l'état réel au tour suivant). Le compteur passif ne lit que les dégâts infligés,
	// nuls dans les deux cas : la précondition porte sur l'état certain et sur ce compteur, pas sur des tours 6 à 8 identiques.
	const eighth = at(8)
	assert.deepEqual(eighth.causes, [], "turn 8 starts from a certain state")
	assert.ok(eighth.lines.some((line) => /^\[History\] T8 .* dealt 0 .* passive 2 \|.*bandage/.test(line)), eighth.lines.join("\n"))
	const ninth = at(9)
	assert.deepEqual(ninth.causes, [], "turn 9 starts from a certain state")
	const history = ninth.lines.find((line) => line.startsWith("[History] T9"))
	assert.match(history, / passive 3 /, "three passive turns: the old rule would have skipped the book")
	assert.ok(!ninth.lines.some((line) => line.includes("passive approach") || line.includes("book search skipped")), ninth.lines.join("\n"))
	const chosen = ninth.lines.find((line) => line.startsWith("[Book] chosen:"))
	assert.ok(chosen !== undefined, "the book plays")
	assert.match(chosen, / danger 0 /, "its turn 1 stays out of the danger (before: walk to a cell of danger 229.6)")
	assert.match(history, /^\[History\] T9 TP [1-9]\d*\/12 /, "its TP serve (before: 0 / 12)")
})
