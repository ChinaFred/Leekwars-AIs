import assert from "node:assert/strict"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { replayLeek } from "../scripts/bench/run-fight.mjs"

// Fiche 158 : repli à deux candidats. Combat 55324908 (J9.2, d4edf84, Kassbi contre Radio), rejoué par le banc du dépôt (`scripts/bench/` :
// état reconstruit de `fight.json` archivé, vrai `turn()` de Kassbi et tours de ses bulbes) avec le build testé (`dist/`). Table des items :
// `data/items-55324908.json` (fiche 155), extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`,
// `/api/summon/get-templates`) pour l'équipement des poireaux du combat, 4 décembre 2026.
// 55324915 T13 (l'autre coin de la fiche) reste au coin 368, et le doit : la case du coin y a la meilleure sortie de son groupe double_gun
// (perte 0 + 0,6 x 223,6 = 134,2 PV attendus) ; les cases ouvertes (475, 510) sont à 412,8 de danger dès le tour joué. Rejeu : décision et
// faisceau identiques avant et après la fiche (case 368, invocation).
const fight = readFight("55324908")
const leek = fight.leeks.find((entry) => entry.name === "Kassbi")
const itemsFile = fileURLToPath(new URL("./data/items-55324908.json", import.meta.url))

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

test("fight 55324908, turn 52 (Kassbi against Radio): same double_gun shots, the retreat ends on the open cell 229, not in the corner 0 (fiche 158)", async () => {
	// Combat : [35>0 double_gun+double_gun … danger 0], coin 0 (-17,0) d'où mes PM n'atteignent que 12 cases ; mort au tour 55. Le groupe
	// double_gun x2 + motivation atteint plusieurs cases sans danger : 0 (repli : moindre danger puis moindre coût) et 229 (-9,5), plus loin.
	// Sortie au tour suivant, Radio avancé vers la case : 133,8 PV attendus depuis 0 (courbe de mort recalée du 18 décembre 2026 ; 134,1 avant), 34,8 depuis 229 (149,5 et 38,8 avant que le duel garde
	// le danger entier d'une étape sans dégâts, `duelRiskOf` : le rejeu joue autrement les tours 8 (motivation en plus, en duel), 33 (deux tirs
	// au lieu de tir et invocation) et 45 (en duel : bottes et invocation sans tir), la perte apprise des tours suivants change ;
	// 135,5 et 35,2 avant la fiche 183 :
	// contact du bulbe mesuré, le rejeu n'invoque plus le bulbe chétif au tour 5 (valeur 2,2 au combat) et joue comme le combat les tours 45
	// et 48 ; la perte apprise des tours suivants change ; 132,5 et 34,4 avant la fiche 181 : tour
	// simulé suivant jugé sur deux mondes, le rejeu joue comme le combat les tours 33, 42 et 46, autrement le tour 47 ; la perte apprise des tours
	// suivants change ; 148,8 et 38,6 avant la fiche 178 : tours
	// simulés pesés par ma chance d'y arriver vivant, le rejeu joue autrement le tour 45 : bottes et invocation, sans le tir double_gun ; la
	// perte apprise des tours suivants change ;
	// 152,2 et 39,5 avant la fiche 176 : PV des
	// tours simulés à la perte attendue, le rejeu joue autrement les tours 40, 42, 46, 47 et 51, la perte apprise des tours suivants change ;
	// 153,3 et 39,8 avant la fiche 171 : au tour 8,
	// le caillou du bulbe chétif à 0,04 ajoute la motivation à l'épée comme le combat, le rejeu ne quitte plus le combat à ce tour et la perte apprise
	// des tours suivants change ; 148,9 et 38,7 avant la fiche 168 : le rejeu
	// quittait le combat aux tours 21 et 33, qu'il joue maintenant comme lui, une chaîne qui invoque après ma protéine valant la protéine du bulbe :
	// la perte apprise des tours suivants change ; 161,3 et 41,9 avant la fiche 221 : perte apprise avant les soins lus, en rapport de PV ; 156,2
	// et 40,6 avant la fiche 218 : l'ennemi regagne son vol de vie) ; 229 devient le 2e candidat du groupe,
	// au même score du tour joué (42,9). Les tours simulés tranchent : la chaîne de 229 vaut 61,3 ; avant la fiche, la meilleure chaîne (du coin)
	// valait -352,5 (tour 54 mortel à 0,64).
	const { real, turn } = await replayed(52)
	assert.ok(real.lines.some((line) => /^\[Book\] chosen: \[35>0 double_gun\+double_gun /.test(line)), "the fight retreated into the corner 0")
	const chosen = turn.lines.find((line) => line.startsWith("[Book] chosen:"))
	assert.match(chosen, /^\[Book\] chosen: \[\d+>229 double_gun\+double_gun boost:motivation dmg 42\.9 heal 0\.0 danger 0 s 42\.9\]/, chosen)
	const exit = turn.lines.filter((line) => line.startsWith("[Book] retreat exit"))
	assert.equal(exit.length, 1, turn.lines.join("\n"))
	assert.match(exit[0], /^\[Book\] retreat exit: chosen 229 danger 0\.0 exit loss 34\.8; retreat 0 danger 0\.0 exit loss 133\.8; \d+ groups, \d+ exits read, \d+ ops$/)
	const corner = turn.lines.filter((line) => /^\[Book\] beam -?[\d.]+: \[\d+>(0|1) /.test(line))
	assert.deepEqual(corner, [], "no chain of the beam ends its turn 1 in the corner")
})
