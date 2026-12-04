import assert from "node:assert/strict"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { replayLeek } from "../scripts/bench/run-fight.mjs"

// Fiche 130. Combat 55133602 (J5.1, ad5441b, combat d'éleveur : Kassbi et Poireautecteur), rejoué par le banc du dépôt (`scripts/bench/`, état
// reconstruit de `fight.json` archivé, vrai `turn()` du poireau) avec le build testé (`dist/`). Table des items : `data/items-55133602.json`,
// extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`, `/api/summon/get-templates`, 30 novembre 2026).
// Poireautecteur (bandage, casque) reste en 428 sans dépenser un PT du tour 2 au tour 31 : Kassbi, indemne mais « exposé » (un ennemi peut
// atteindre sa case), mettait dans la zone de sa marche les cases d'où le casque l'atteint (`[Book] support walk: Kassbi #0 exposed`), alors
// que le tour 1 ne lance aucun bouclier sur un allié. Dans cette zone le progrès vaut 0, rien n'y rapporte : chosen `[428>428 - … s 0.0]`.
// Depuis, la zone ne garde que l'aide que le tour 1 note (un soin sur un blessé) : sans blessé, la marche va vers la zone de tir.
const fight = readFight("55133602")
const leek = fight.leeks.find((entry) => entry.name === "Poireautecteur")
const itemsFile = fileURLToPath(new URL("./data/items-55133602.json", import.meta.url))

test("fight 55133602, turn 10 of Poireautecteur: Kassbi unhurt, no support walk without an action, it walks (fiche 130)", async () => {
	const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === 10)
	assert.ok(real.lines.includes("[Book] support walk: Kassbi #0 exposed"), "the fight walked toward the helmet range of Kassbi")
	assert.ok(real.lines.includes("[Book] chosen: [428>428 - dmg 0.0 heal 0.0 danger 0 s 0.0]"), "and stayed in 428")
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const run = await replayLeek({
		dist: fileURLToPath(new URL("../dist/", import.meta.url)), fight: fight.file, items: itemsFile, entries: entriesOf(leek.name), leek: leek.id, depths,
		full: real.start
	})
	assert.equal(run.unplayable, undefined, run.unplayable)
	const tenth = run.turns.find((turn) => turn.round === 10)
	assert.deepEqual(tenth.causes, [], "turn 10 starts from a certain state")
	assert.ok(!tenth.lines.some((line) => line.startsWith("[Book] support walk")), tenth.lines.find((line) => line.startsWith("[Book] support walk")))
	const chosen = tenth.lines.find((line) => line.startsWith("[Book] chosen:"))
	const [, shot, final] = /^\[Book\] chosen: \[(\d+)>(\d+) /.exec(chosen).map(Number)
	assert.ok(shot !== 428 || final !== 428, `it leaves 428: ${chosen}`)
	assert.ok(Number(/ s (-?[\d.]+)/.exec(chosen)[1]) > 0, `the walk pays: ${chosen}`)
})
