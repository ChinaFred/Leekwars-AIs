import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { instrumentBuild } from "../scripts/bench/instrument.mjs"
import { replayLeek } from "../scripts/bench/run-fight.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"

// Fiche 203 : combat 55580286 (version 40, f3c318f, tournoi : Kassbi et Poireautecteur contre Xahard, Nihel, Xeki et Neeki). Poireautecteur a
// 1 cœur, 1 000 000 d'opérations par tour. Au tour 2 du combat, son tour s'est arrêté sans journal : « tour interrompu », PT tous perdus,
// 639 PV pris ensuite. Rejoué comme le banc de coût (`npm run bench:ops` : copie instrumentée du build testé, compteur modélisé, état
// reconstruit de `fight.json`) ; table des items `data/items-55580286.json`, extraite de la table publique du jeu (`chip/get-all`,
// `weapon/get-all`, `summon/get-templates`, 8 décembre 2026) ; coûts `data/functions-operations.json`.
// Avant : le plafond de la carte de danger (`OPS_BUDGET.THREAT_MAP`, 600 000) n'était contrôlé qu'entre deux cases ; la 1re case de la
// carte, contre quatre ennemis à 16 à 20 puces (l'un pose une vulnérabilité : `vulnerablePlan`), menait le compteur à 930 412 : tour à
// 1 049 254 opérations modélisées, au-delà du maximum, livre sans plan. Après : contrôlé aussi avant chaque ennemi d'une case, la carte
// s'arrête dans la 1re case (abandonnée) et le tour finit sous le maximum (821 764) en jouant le repli (un déplacement).
test("fight 55580286, Poireautecteur (1 M): turn 2 stays under its maximum, the danger map stops before the next enemy of a cell", async () => {
	const fight = readFight("55580286")
	const leek = fight.leeks.find((entry) => entry.name === "Poireautecteur")
	const second = fight.turns.find((turn) => turn.entity === leek.id && turn.round === 2)
	const out = mkdtempSync(join(tmpdir(), "kassbi-map-ceiling-"))
	try {
		instrumentBuild(fileURLToPath(new URL("../dist/", import.meta.url)), out)
		const run = await replayLeek({
			dist: out, fight: fight.file, items: fileURLToPath(new URL("./data/items-55580286.json", import.meta.url)), entries: entriesOf(leek.name),
			leek: leek.id, full: second.start, costs: fileURLToPath(new URL("./data/functions-operations.json", import.meta.url))
		})
		assert.equal(run.unplayable, undefined, run.unplayable)
		const turn = run.turns.find((entry) => entry.round === 2)
		assert.ok(turn !== undefined, "turn 2 of Poireautecteur is replayed")
		assert.equal(turn.error, null, turn.error)
		const cut = turn.lines.find((line) => line.startsWith("SEARCH CUT [carte de danger] cause=operations ceiling"))
		assert.ok(cut !== undefined, "the danger map is cut at its ceiling")
		const ops = Number(/ops=(\d+)\//.exec(cut)[1])
		assert.ok(ops < 700000, `map cut at ${ops} modeled operations (before: 930 412, after the 1st cell)`)
		// Un ennemi compté par cœur (`ENEMIES_PER_CORE`) : à 1 cœur, la carte lit 19 cases sur 39 avant sa borne, au lieu de 0.
		assert.match(cut, /cases=(\d+)\/\d+$/, "the cell in progress is dropped")
		assert.ok(Number(/cases=(\d+)\//.exec(cut)[1]) > 0, `one enemy counted: cells are read before the ceiling (${cut})`)
		assert.ok(turn.ops.end.total < 1000000, `turn 2: ${turn.ops.end.total} modeled operations for 1 000 000 (before: 1 049 254)`)
		// Carte lue sur 19 cases : le livre essaie, puis le plafond du tour coupe le plan B, qui ne bouge pas. Ce tour reste sous son maximum ; sur
		// les 219 tours de Poireaujectile (1 cœur) en combat d'éleveur des 18 et 19 décembre 2026, les tours immobiles passent de 25 à 19.
		assert.deepEqual(turn.calls.filter((call) => !call.startsWith("say")), [], `the turn: ${turn.calls.join(", ")}`)
	} finally {
		rmSync(out, { recursive: true, force: true })
	}
})
