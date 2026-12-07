import assert from "node:assert/strict"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { replayLeek } from "../scripts/bench/run-fight.mjs"

// Fiche 158. Combat 55154104 (J5.2, bc1df04, Kassbi seul contre ILOVEYOU), rejoué par le banc du dépôt avec le build testé (`dist/`), table des
// items `data/items-55154104.json` (voir tests/learned-loss-fight-55154104.test.mjs). Fichier à part : les modules du build gardent leur état
// d'un rejeu à l'autre dans un même processus (le tour 9 rejoué après le tour 10 n'a plus le même état), `node --test` isole chaque fichier.
// Au tour 9, la recherche profonde préfère la chaîne 26>8 double_gun+stalactite puis double_gun x3 (219,5 ; 215,7 depuis la fiche 218, vol de vie ennemi et a priori de soin 0,55) ; la fiche 155, qui remplaçait la
// case de repli par la case de meilleure sortie, la sortait du faisceau (chaîne jouée : 183,3). Le 2e candidat (26>42, même groupe de
// diversité) s'ajoute sans chasser d'enchaînement : la chaîne reste en tête et choisie (avant la fiche : idem).
const fight = readFight("55154104")
const leek = fight.leeks.find((entry) => entry.name === "Kassbi")
const itemsFile = fileURLToPath(new URL("./data/items-55154104.json", import.meta.url))

test("fight 55154104, turn 9 of Kassbi: the deep chain (208.5 since fiche 183) stays at the head of the beam and is chosen (fiche 158)", async () => {
	const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === 9)
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const run = await replayLeek({
		dist: fileURLToPath(new URL("../dist/", import.meta.url)), fight: fight.file, items: itemsFile, entries: entriesOf(leek.name), leek: leek.id, depths,
		full: real.start
	})
	assert.equal(run.unplayable, undefined, run.unplayable)
	const turn = run.turns.find((entry) => entry.round === 9)
	assert.deepEqual(turn.causes, [], "turn 9 starts from a certain state")
	assert.equal(turn.error, null, turn.error)
	const beams = turn.lines.filter((line) => line.startsWith("[Book] beam "))
	// Fiche 221 (réécrit) : même chaîne en tête, 215,7 -> 205,1 (perte apprise en rapport de PV, plus haute). Fiche 171 : 205,1 -> 204,4
	// (prochaine invocation au-delà de l'horizon 8,7 -> 8,0 : caillou du bulbe chétif à 0,04 au lieu de 0,13), puis 208,7 (8,0 -> 12,3 : soin du
	// bulbe 0,75 au lieu de 0,48), même chaîne. Fiche 183 : 208,5 (12,3 -> 12,2 : contact du bulbe à venir mesuré), même chaîne.
	assert.match(beams[0], /^\[Book\] beam 208\.5: \[26>8 double_gun\+stalactite dmg 356\.5 [^\]]*\] \[8>5 double_gun\+double_gun\+double_gun /, beams[0])
	assert.match(turn.lines.find((line) => line.startsWith("[Book] chosen:")), /^\[Book\] chosen: \[26>8 double_gun\+stalactite dmg 356\.5 /)
})
