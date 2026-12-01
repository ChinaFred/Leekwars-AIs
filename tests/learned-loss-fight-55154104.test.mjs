import assert from "node:assert/strict"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "../scripts/bench/bench.mjs"
import { replayLeek } from "../scripts/bench/run-fight.mjs"

// Fiche 131. Combat 55154104 (J5.2, bc1df04, Kassbi seul contre ILOVEYOU), rejoué par le banc du dépôt (`scripts/bench/`, état reconstruit de
// `fight.json` archivé, vrai `turn()` de Kassbi et tours de ses bulbes) avec le build testé (`dist/`). Table des items : `data/items-55154104.json`,
// extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`, `/api/summon/get-templates`, 1er décembre 2026).
// Tour 10 : au combat, Kassbi tire double_gun x3 (243 PV), ce qui permet la mise à mort du tour 12. Avec la perte apprise (fiche 116), ILOVEYOU
// vaut 0,602 (il a pris 382 PV sur 426 annoncés) : le tour 11 de la chaîne qui tire (danger 282,4 sur 148,6 PV simulés, mortel) payait
// 0,602 x 282,4 = 170 PV attendus, plus que mes PV, en plus du coût de mort ; le nœud (−470,5) passait au 6e rang du niveau 2, sous quatre
// suites de la fuite sans tir (−466,1), et le faisceau (5 nœuds) le jetait avant son tour 12 gagnant. Depuis, la perte attendue ne dépasse
// pas mes PV à la fin de mon tour (le reste est la mort, `deathCost`).
const fight = readFight("55154104")
const leek = fight.leeks.find((entry) => entry.name === "Kassbi")
const itemsFile = fileURLToPath(new URL("./data/items-55154104.json", import.meta.url))

test("fight 55154104, turn 10 of Kassbi, learned loss 0.602: the chain that fires double_gun x3 is kept and chosen (fiche 131)", async () => {
	const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === 10)
	assert.ok(real.lines.some((line) => line.startsWith("[Book] chosen: [8>58 double_gun+double_gun+double_gun dmg 329.1 ")), "the fight fired double_gun x3")
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const run = await replayLeek({
		dist: fileURLToPath(new URL("../dist/", import.meta.url)), fight: fight.file, items: itemsFile, entries: entriesOf(leek.name), leek: leek.id, depths,
		full: real.start
	})
	assert.equal(run.unplayable, undefined, run.unplayable)
	const tenth = run.turns.find((turn) => turn.round === 10)
	assert.deepEqual(tenth.causes, [], "turn 10 starts from a certain state")
	assert.equal(tenth.error, null, tenth.error)
	// La perte apprise est en vigueur : sans elle, le tour ne dirait rien de la fiche 116.
	assert.ok(tenth.lines.some((line) => /^\[EnemyMemory\] losses since my turn: 382 HP .*ILOVEYOU #1 announced 426\.4 share 382\.0 fraction 0\.602$/.test(line)),
		tenth.lines.filter((line) => line.startsWith("[EnemyMemory]")).join("\n"))
	const chosen = tenth.lines.find((line) => line.startsWith("[Book] chosen:"))
	assert.match(chosen, /^\[Book\] chosen: \[8>58 double_gun\+double_gun\+double_gun dmg 329\.1 /, `Kassbi fires double_gun x3: ${chosen}`)
	// La chaîne retenue gagne au tour 12 (3e tour simulé).
	const best = tenth.lines.find((line) => line.startsWith("[Book] beam "))
	assert.match(best, /^\[Book\] beam [^:]*: \[8>58 double_gun\+double_gun\+double_gun .* won\]/, best)
})
