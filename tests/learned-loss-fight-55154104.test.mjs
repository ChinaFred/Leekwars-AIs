import assert from "node:assert/strict"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { replayLeek } from "../scripts/bench/run-fight.mjs"

// Fiche 131. Combat 55154104 (J5.2, bc1df04, Kassbi seul contre ILOVEYOU), rejoué par le banc du dépôt (`scripts/bench/`, état reconstruit de
// `fight.json` archivé, vrai `turn()` de Kassbi et tours de ses bulbes) avec le build testé (`dist/`). Table des items : `data/items-55154104.json`,
// extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`, `/api/summon/get-templates`, 1er décembre 2026).
// Tour 10 : au combat, Kassbi tire double_gun x3 (243 PV), ce qui permet la mise à mort du tour 12. Avec la perte apprise (fiche 116), ILOVEYOU
// vaut 0,602 (il a pris 382 PV sur 426 annoncés) : le tour 11 de la chaîne qui tire (danger 282,4 sur 148,6 PV simulés, mortel) payait
// 0,602 x 282,4 = 170 PV attendus, plus que mes PV, en plus du coût de mort ; le nœud (−470,5) passait au 6e rang du niveau 2, sous quatre
// suites de la fuite sans tir (−466,1), et le faisceau (5 nœuds) le jetait avant son tour 12 gagnant. Depuis, la perte attendue ne dépasse
// pas mes PV à la fin de mon tour (le reste est la mort, `deathCost`).
// Fiche 138 (un repli après le tir paie le progrès qu'il perd) : au tour 7, en duel au risque × 0, le rejeu reste sur sa case de tir 25
// (danger 193,9) au lieu du repli d'un pas sur 24 du combat, où Kassbi n'a rien pris. La mémoire du rejeu apprend donc 0,516 au tour 10
// (0,602 avant) : 0,516 × 282,4 = 145,7 PV attendus au tour 11, sous les 148,6 PV simulés, le plafond de la fiche 131 n'y joue plus (il
// reste vérifié par tests/combat-book-beam.test.mjs, « expected loss capped at my HP »). La décision du tour 10 et la chaîne gagnante sont inchangées.
// Fiche 221 (réécrit) : la fraction s'apprend en rapport de PV, (382 + 1 000 × 0,503) / (annoncé + 1 000) : 0,587 au tour 10 (0,516 avant) ;
// pertes de sortie du repli × 1,14 (75 : 55,6 -> 63,2 ; 58 : 144,2 -> 164,0). Même tir, même repli en 75.
const fight = readFight("55154104")
const leek = fight.leeks.find((entry) => entry.name === "Kassbi")
const itemsFile = fileURLToPath(new URL("./data/items-55154104.json", import.meta.url))

/** Rejeu de Kassbi avec le build testé, journal complet du tour `round`. */
async function replayed(round) {
	const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === round)
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const run = await replayLeek({
		dist: fileURLToPath(new URL("../dist/", import.meta.url)), fight: fight.file, items: itemsFile, entries: entriesOf(leek.name), leek: leek.id, depths,
		full: real.start
	})
	assert.equal(run.unplayable, undefined, run.unplayable)
	const turn = run.turns.find((entry) => entry.round === round)
	assert.deepEqual(turn.causes, [], `turn ${round} starts from a certain state`)
	assert.equal(turn.error, null, turn.error)
	return { real, turn }
}

test("fight 55154104, turn 10 of Kassbi, learned loss in force: the chain that fires double_gun x3 is kept and chosen (fiche 131)", async () => {
	const { real, turn: tenth } = await replayed(10)
	assert.ok(real.lines.some((line) => line.startsWith("[Book] chosen: [8>58 double_gun+double_gun+double_gun dmg 329.1 ")), "the fight fired double_gun x3")
	// La perte apprise est en vigueur : sans elle, le tour ne dirait rien de la fiche 116 (0,587 depuis la fiche 221, voir plus haut).
	assert.ok(tenth.lines.some((line) => /^\[EnemyMemory\] losses since my turn: 382 HP .*ILOVEYOU #1 announced 426\.4 share 382\.0 fraction 0\.587$/.test(line)),
		tenth.lines.filter((line) => line.startsWith("[EnemyMemory]")).join("\n"))
	const chosen = tenth.lines.find((line) => line.startsWith("[Book] chosen:"))
	assert.match(chosen, /^\[Book\] chosen: \[8>\d+ double_gun\+double_gun\+double_gun dmg 329\.1 /, `Kassbi fires double_gun x3: ${chosen}`)
	// Fiche 150 : le tour 11 mortel ne coûtait plus 1 000 mais sa chance d'y mourir × (1 000 + excès) ; avant la fiche 158, les 5 nœuds du
	// niveau 2 tiraient tous double_gun x3 de 8 et reculaient en 58, d'où le tour 11 était mortel (40>20, danger 279,4, chance 0,55 : chaîne
	// -176,8, 3e tour sauté). Fiche 158 (attente changée) : 58 et 75 sont au même danger (193,0) ; la sortie de 75 au tour suivant coûte
	// 63,2 PV attendus contre 164,0 depuis 58 (fiche 221), 75 devient le 2e candidat du groupe et les tours simulés le préfèrent : tour 11 non mortel
	// (75>2, danger 107,7), chaîne 245,7. Le tir du tour 10 (double_gun x3 de 8, 329,1) est le même.
	assert.match(chosen, /^\[Book\] chosen: \[8>75 /, chosen)
	assert.ok(tenth.lines.some((line) => /^\[Book\] retreat exit: chosen 75 danger 193\.0 exit loss 63\.2; retreat 58 danger 193\.0 exit loss 164\.0;/.test(line)),
		tenth.lines.filter((line) => line.startsWith("[Book] retreat exit")).join("\n"))
	const beams = tenth.lines.filter((line) => line.startsWith("[Book] beam "))
	assert.match(beams[0], /^\[Book\] beam [\d.]+: \[8>75 double_gun\+double_gun\+double_gun [^\]]*\] \[[^\]]*\]/, beams[0])
	assert.doesNotMatch(beams[0], /lethal/, `the chain is not lethal at turn 11: ${beams[0]}`)
})

// Fiche 138, sur un état réel : tour 7, duel au risque × 0 (le danger ne coûte rien), Kassbi avance de 2 cases sur 25, tire 3 étincelles et
// recule d'un pas sur 24 (danger 0 contre 193,9) ; l'ennemi ne le frappe pas ensuite. Le repli et la case de tir avaient le même score, le
// départage par le danger rendait le repli ; il paie maintenant le pas qu'il perd vers la zone de tir (− 1,25).
test("fight 55154104, turn 7 of Kassbi, duel at risk x0: the sparks are fired from 25 and Kassbi stays there, no retreat on 24 (fiche 138)", async () => {
	const { real, turn } = await replayed(7)
	assert.ok(real.lines.some((line) => line.startsWith("[Book] chosen: [25>24 spark+spark+spark dmg 75.6 heal 0.0 danger 0 ")), "the fight retreated on 24")
	assert.ok(real.lines.some((line) => / duel \+1 \(accept 1\.25, risk x0\)$/.test(line)), "duel at risk x0")
	const chosen = turn.lines.find((line) => line.startsWith("[Book] chosen:"))
	assert.match(chosen, /^\[Book\] chosen: \[25>25 spark\+spark\+spark dmg 75\.6 /, chosen)
})
