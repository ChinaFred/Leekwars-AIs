import assert from "node:assert/strict"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { replayLeek } from "../scripts/bench/run-fight.mjs"

// Fiche 217. Combat 55167564 (J6.1, 64ad7bd, Kassbi seul contre WaffleWrath, gagné en 54 tours), rejoué par le banc du dépôt (`scripts/bench/`, état
// reconstruit de `fight.json` archivé, vrai `turn()` de Kassbi et tours de ses bulbes) avec le build testé (`dist/`). Table des items :
// `data/items-55167564.json`, extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`, `/api/summon/get-templates`).
// WaffleWrath recule les trois premières fois que Kassbi le presse (T5, T7, T9 ; 10 fois sur 24 dans le combat). Tour 7 : pressé une fois, reculé
// une fois, chance 0,54 ; dans le monde où il garde sa distance, le stalactite promis au tour 8 (209,6) n'y porte plus et attendre y vaut −3,8 ; la
// chaîne d'avance exposée (−41,8) vaut encore 61,9 au niveau 2 contre 1,3 pour rester : Kassbi avance comme au combat. Tour 9 : deux fois sur deux,
// chance 0,63 ; au combat, avance exposée en 356 sans tir (danger 245,7, −99,8), puis il recule et Kassbi perd 122 PV sans rien infliger (T10).
// Dans le monde où il garde sa distance, le tir promis du tour 10 (200,8) n'y porte plus (attendre : −1,3) : la chaîne tombe à 16,8 au niveau 2,
// sous les cinq nœuds où Kassbi reste à couvert (19,4 à 32,7), et n'est pas développée au tour 3.
const fight = readFight("55167564")
const leek = fight.leeks.find((entry) => entry.name === "Kassbi")
const itemsFile = fileURLToPath(new URL("./data/items-55167564.json", import.meta.url))

test("fight 55167564, turns 7 and 9 of Kassbi: the enemy that keeps its distance is weighed, the exposed advance without a shot is dropped at turn 9", async () => {
	const real = (round) => fight.turns.find((turn) => turn.entity === leek.id && turn.round === round)
	assert.ok(real(9).lines.some((line) => line.startsWith("[Book] chosen: [356>356 - dmg 0.0 heal 0.0 danger 245.7 ")), "the fight advanced exposed")
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const run = await replayLeek({
		dist: fileURLToPath(new URL("../dist/", import.meta.url)), fight: fight.file, items: itemsFile, entries: entriesOf(leek.name), leek: leek.id, depths
	})
	assert.equal(run.unplayable, undefined, run.unplayable)
	const turn = (round) => run.turns.find((entry) => entry.round === round)
	for (const round of [5, 6, 7, 8]) {
		assert.deepEqual(turn(round).causes, [], `turn ${round} starts from a certain state`)
		assert.equal(turn(round).diverged, null, `turn ${round} plays as the fight: memory of turn 9 is the fight's`)
	}
	const best = (round) => turn(round).lines.find((line) => line.startsWith("[Book] beam "))
	// Tour 7 : pressé une fois, reculé une fois (chance 0,54) ; son tour 8 est noté dans les deux mondes, celui où il recule vaut bien moins.
	const [, second] = /^\[Book\] beam [\d.]+: \[319>319 - [^\]]*\] (\[252>252 [^\]]*\])/.exec(best(7)) ?? []
	assert.ok(second !== undefined, best(7))
	const [, score, kept] = / s (-?[\d.]+) keep #1 0\.54:(-?[\d.]+)\]$/.exec(second) ?? []
	assert.ok(Number(kept) < Number(score), second)
	const chosen = turn(9).lines.find((line) => line.startsWith("[Book] chosen:"))
	assert.doesNotMatch(chosen, /^\[Book\] chosen: \[356>356 - dmg 0\.0 /, chosen)
	assert.match(chosen, / danger 0 /, `turn 9 under cover: ${chosen}`)
})
