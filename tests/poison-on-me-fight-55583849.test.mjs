import assert from "node:assert/strict"
import test from "node:test"
import { chosenOf, journalTurn } from "./helpers/journal-turn.mjs"

// Fiche 196. Combat 55583849 (version 41, GrosPoivreau seul contre PoirUwU et son bulbe), tour 2 : GrosPoivreau commence à 791 PV avec trois
// poisons de PoirUwU sur lui (lance-flammes 118, venin 85, toxine 131 : 334 au début de son tour 3). Le combat a joué flash + iceberg depuis
// 480 (saut), danger 502,4, soin 25,4 : sans marque létale (502,4 < 816,4). PoirUwU lui a retiré 477 PV, le poison les 314 restants : mort
// au tour 3. Le poison posé, perte sûre, baisse désormais la limite létale : 816,4 − 334 = 482,4 ≤ 502,4 ; l'étape est mortelle (chance
// 0,38) et n'est plus jouée (rockfall + soin depuis 409, fin en 426, danger 48,8).
// Tour 1 : la version courante tire deux grenades sur une case voisine de PoirUwU (arme de zone visée à côté, 16 décembre 2026) au lieu
// d'Éboulement et Stéroïde ; le tour 2 part de l'état du combat.
test("fight 55583849, turn 2 of GrosPoivreau: the 334 poison already on him makes flash + iceberg from 480 lethal", () => {
	const lines = journalTurn("55583849", "GrosPoivreau", 2, { 1: "388>388 grenade_launcher*+grenade_launcher*" })
	const steps = lines.flatMap((line) => line.startsWith("[Book] beam ") || line.startsWith("[Book] unchosen ")
		? [...line.matchAll(/\[(480>480 flash\+iceberg leap:jump@496>480 [^\]]*)\]/g)].map((match) => match[1]) : [])
	assert.ok(steps.length > 0, "the turn played in the fight is still read")
	for (const step of steps) assert.match(step, / danger 502\.405 s -?[\d.]+ lethal 0\.\d+ poison 334\.0$/, step)
	const chosen = chosenOf(lines)
	assert.doesNotMatch(chosen, /^\[Book\] chosen: \[480>480 flash\+iceberg leap:jump@496>480 /, chosen)
})
