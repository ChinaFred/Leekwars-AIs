import assert from "node:assert/strict"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { replayLeek } from "../scripts/bench/run-fight.mjs"

// Fiche 130. Combat 55133604 (J5.1, ad5441b, combat d'éleveur : Kassbi et Poireautecteur), rejoué par le banc du dépôt (`scripts/bench/`, état
// reconstruit de `fight.json` archivé, vrai `turn()` du poireau) avec le build testé (`dist/`). Table des items : `data/items-55133604.json`.
// Tour 10 de Poireautecteur (465 PV sur 465, soigneur : selfHeal 2) : il entre dans un danger de 151,2 sans rien faire (étape -70,6 : progrès
// vers Kassbi blessé moins 0,5 x 151,2), parce que l'état simulé suivant perd 0,8 x 151,2 PV et que son bandage de soi aux tours simulés était
// crédité sur cette perte (0,6 x 97 + 0,4 x 102 : enchaînement 28,4 contre 0 pour rester). Depuis, le soin de soi n'est crédité que sur les
// PV manquants au tour réel (la perte simulée est déjà payée par la défense) : l'enchaînement ne gagne plus à entrer dans le danger pour se
// soigner, le tour retenu n'est plus « rien, danger 151 ».
const fight = readFight("55133604")
const leek = fight.leeks.find((entry) => entry.name === "Poireautecteur")
const itemsFile = fileURLToPath(new URL("./data/items-55133604.json", import.meta.url))
const STEP = /\[(\d+)>(\d+) (\S+(?: [^\]]*?)?) dmg ([\d.]+) heal ([\d.]+) danger ([\d.e+-]+) s (-?[\d.]+)/

test("fight 55133604, turn 10 of Poireautecteur, full HP: no step into the danger to heal it back at the simulated turns (fiche 130)", async () => {
	const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === 10)
	assert.ok(real.lines.includes("[Book] chosen: [444>444 - dmg 0.0 heal 0.0 danger 151.20000000000002 s -70.6]"), "the fight did nothing in a danger of 151")
	assert.match(real.lines.find((line) => line.startsWith("[Book] beam ")), /^\[Book\] beam 28\.4: .*support:bandage dmg 0\.0 heal 51\.0 /, "its chain healed it back")
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const run = await replayLeek({
		dist: fileURLToPath(new URL("../dist/", import.meta.url)), fight: fight.file, items: itemsFile, entries: entriesOf(leek.name), leek: leek.id, depths,
		full: real.start
	})
	assert.equal(run.unplayable, undefined, run.unplayable)
	const tenth = run.turns.find((turn) => turn.round === 10)
	assert.deepEqual(tenth.causes, [], "turn 10 starts from a certain state")
	const chosen = STEP.exec(tenth.lines.find((line) => line.startsWith("[Book] chosen:")))
	const idle = chosen[3] === "-" && Number(chosen[4]) === 0 && Number(chosen[5]) === 0 && !/ ally /.test(chosen[0])
	assert.ok(!(idle && Number(chosen[6]) > 0), `not « nothing in the danger » any more: ${chosen[0]}`)
	// Aucun tour simulé de l'enchaînement retenu ne crédite de soin de soi : il a tous ses PV au tour réel.
	const best = tenth.lines.find((line) => line.startsWith("[Book] beam "))
	for (const step of best.matchAll(new RegExp(STEP.source, "g"))) assert.equal(Number(step[5]), 0, `self heal credited at full HP: ${best}`)
})
