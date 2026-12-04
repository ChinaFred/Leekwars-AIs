import assert from "node:assert/strict"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { replayLeek } from "../scripts/bench/run-fight.mjs"

// Fiche 141. Combat 55183452 (J8, 00680a7, compte Kassbinette : GrosPoivreau, niveau 118, 747 PV, contre Maignant), rejoué par le banc du dépôt
// (état reconstruit de `fight.json` archivé, vrai `turn()` du poireau) avec le build testé (`dist/`). Table des items : `data/items-55183452.json`,
// extraite de la table publique du jeu (`chip/get-all`, `weapon/get-all`, `summon/get-templates`).
// Tour 3 : le plan retenu `spark+stalactite support:rampart` (case 60, danger 840) comptait sur moi 14 % de bouclier relatif : Rempart (portée
// 2-7) additionnait ses deux effets (9-10 % pour les invocations alliées, cibles 22 ; 4-5 %, cibles 14) et se lançait sur ma case. Danger exposé
// 722 < 747 PV : la case passait pour non mortelle. Le jeu a refusé Rempart (« chip unavailable »), Maignant a infligé 747. Désormais Rempart ne
// se lance pas sur moi (portée min 2) : la case 60 est mortelle, le plan n'est plus `support:rampart`.
const fight = readFight("55183452")
const leek = fight.leeks.find((entry) => entry.name === "GrosPoivreau")
const itemsFile = fileURLToPath(new URL("./data/items-55183452.json", import.meta.url))
const STEP = /\[(\d+)>(\d+) (\S+(?: [^\]]*?)?) dmg ([\d.]+) heal ([\d.]+) danger ([\d.e+-]+) s (-?[\d.]+)/

test("fight 55183452, turn 3 of GrosPoivreau: rampart is no shield on me, the danger-840 cell is lethal for 747 HP (fiche 141)", async () => {
	const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === 3)
	assert.ok(real.lines.includes("[Book] chosen: [60>60 spark+stalactite support:rampart dmg 365.6 heal 0.0 danger 839.9999999999999 s 2.0]"),
		"the fight chose rampart on a danger-840 cell")
	assert.ok(real.lines.includes("[Tactical] execution: chip unavailable: rampart"), "and the game refused rampart")
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const run = await replayLeek({
		dist: fileURLToPath(new URL("../dist/", import.meta.url)), fight: fight.file, items: itemsFile, entries: entriesOf(leek.name), leek: leek.id, depths,
		full: real.start
	})
	assert.equal(run.unplayable, undefined, run.unplayable)
	const third = run.turns.find((turn) => turn.round === 3)
	assert.deepEqual(third.causes, [], "turn 3 starts from a certain state")
	const chosen = STEP.exec(third.lines.find((line) => line.startsWith("[Book] chosen:")))
	assert.ok(!/rampart/.test(chosen[0]), `no rampart in the plan: ${chosen[0]}`)
	assert.ok(Number(chosen[6]) < 747, `a cell whose danger my 747 HP survive: ${chosen[0]}`)
	// Aucun enchaînement du faisceau ne pose Rempart sur moi, ni ne garde la case 60 comme non mortelle grâce à lui.
	for (const line of third.lines.filter((text) => text.startsWith("[Book] beam "))) assert.ok(!/support:[^ \]]*rampart/.test(line), line)
	assert.ok(!third.lines.some((line) => line.includes("chip unavailable")), "no cast refused by the game")
})
