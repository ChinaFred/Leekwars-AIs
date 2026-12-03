import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "../scripts/bench/bench.mjs"
import { instrumentBuild } from "../scripts/bench/instrument.mjs"
import { replayLeek } from "../scripts/bench/run-fight.mjs"
import { captureLines } from "./helpers/turn-world.mjs"
import { BookBudget } from "../dist/Classes/Plannification/BookBudget.js"
import { logTimeGuardCut, openTimeGuard, timeGuardCeiling } from "../dist/Classes/Plannification/ExecutionBudget.js"
import { OPS_BUDGET } from "../dist/Toolbox/Budgets.js"

// Fiche 147 : garde de temps par tour. Le moteur coupe une exécution (tour d'un poireau, tour d'un bulbe) au-delà de 5 s de temps réel
// (`too_much_ops`, tour perdu, module rechargé ; IA neutralisée au 3e dépassement) ; le compteur d'opérations ne suit pas le temps. En J9
// (`de569fe`), 12 tours de GrosPoivreau (maximum 20 M) coupés entre 4,7 M et 13,6 M d'opérations. La garde borne chaque exécution à
// `OPS_BUDGET.TIME_GUARD` (3 M) depuis son début, `OPS_BUDGET.TIME_GUARD_COLD` (2,3 M) à la première exécution d'un contexte (code froid),
// quel que soit le maximum du poireau : le livre s'arrête à la garde moins sa marge de fin, la carte de danger à 0,60 de la garde.

const withSystem = (system, run) => {
	globalThis.System = system
	try { return run() } finally { delete globalThis.System }
}
/** Opérations où le livre coupe, pour un compteur à `operations` : `remainingOps` + compteur. */
const bookLimit = (maximum, operations = 0) => withSystem({ operations, maxOperations: maximum }, () => new BookBudget().remainingOps() + operations)

test("time guard (fiche 147): the book stops at 2 108 333 on the first turn of a context and at 2 750 000 after, whatever the maximum", () => {
	assert.equal(OPS_BUDGET.TIME_GUARD, 3000000)
	assert.equal(OPS_BUDGET.TIME_GUARD_COLD, 2300000)
	// Première exécution du contexte (tour 1, ou tour qui recharge le module) : 2,3 M − max(100 000 ; 2,3 M / 12).
	assert.equal(openTimeGuard(0), 0, "first execution of the module")
	const cold = 2300000 - 2300000 / 12
	for (const maximum of [3000000, 7000000, 20000000]) assert.equal(bookLimit(maximum), cold, `cold, maximum ${maximum}`)
	assert.equal(withSystem({ operations: 0, maxOperations: 20000000 }, () => timeGuardCeiling(OPS_BUDGET.THREAT_MAP)), 0.6 * 2300000, "threat map")
	// Exécutions suivantes : 3 M − 250 000 ; sous 3 M de maximum, le plafond du maximum reste le plus bas.
	assert.equal(openTimeGuard(0), 1)
	for (const maximum of [3000000, 7000000, 20000000]) assert.equal(bookLimit(maximum), 2750000, `warm, maximum ${maximum}`)
	assert.equal(bookLimit(1000000), 900000, "maximum 1 M: the global cap of the book (0.90) is lower than the guard")
	assert.equal(withSystem({ operations: 0, maxOperations: 20000000 }, () => timeGuardCeiling(OPS_BUDGET.THREAT_MAP)), 1800000, "threat map")
	// Tour d'un bulbe : la garde part de son compteur d'entrée (report hôte de l'invocateur).
	openTimeGuard(1200000)
	assert.equal(bookLimit(20000000, 1200000), 1200000 + 2750000, "bulb, entry 1.2 M")
	assert.equal(bookLimit(7000000, 1200000), 1200000 + 2750000)
	// Hors jeu (tests, banc de décisions) : aucune garde.
	assert.equal(timeGuardCeiling(), Number.POSITIVE_INFINITY)
})

// Demande de l'éleveur (3 décembre) : quand la garde coupe, un message clair en rouge (contexte ERROR, toujours écrit) ; une ligne par
// recherche et par exécution ; hors jeu, rien.
test("time guard (fiche 147): a cut by the guard writes one clear red line per search and per execution", () => {
	openTimeGuard(0)
	openTimeGuard(0)
	const lines = withSystem({ operations: 2750000, maxOperations: 20000000 }, () => captureLines(() => {
		logTimeGuardCut("le livre", "coupé pendant le niveau 2 sur 3 (4 parents complets)")
		logTimeGuardCut("le livre", "encore")
		logTimeGuardCut("la carte de danger", "40 cases lues sur 113")
	}))
	const red = lines.filter((line) => line.includes("GARDE DE TEMPS"))
	assert.equal(red.length, 2, lines.join("\n"))
	assert.match(red[0], /GARDE DE TEMPS : le livre s'arrête à 2 750 000 opérations sur 20 000 000 permises \(garde de 3 000 000 par tour pour rester sous les 5 s du jeu\) ; coupé pendant le niveau 2 sur 3/)
	assert.match(red[1], /la carte de danger s'arrête .* ; 40 cases lues sur 113/)
	// Exécution suivante : la recherche coupée est signalée de nouveau.
	openTimeGuard(0)
	const again = withSystem({ operations: 2750000, maxOperations: 20000000 }, () => captureLines(() => logTimeGuardCut("le livre", "")))
	assert.equal(again.filter((line) => line.includes("GARDE DE TEMPS : le livre")).length, 1)
	// Hors jeu : aucune ligne.
	assert.deepEqual(captureLines(() => logTimeGuardCut("le livre", "")).filter((line) => line.includes("GARDE DE TEMPS")), [])
})

test("time guard (fiche 147): a cut by the guard names it, a cut by the maximum keeps its cause", () => {
	openTimeGuard(0)
	withSystem({ operations: 2750000, maxOperations: 20000000 }, () => {
		assert.throws(() => new BookBudget().guard(), /operations reserve \(time guard\)/)
	})
	withSystem({ operations: 900000, maxOperations: 1000000 }, () => {
		assert.throws(() => new BookBudget().guard(), /operations reserve \(global cap\)/)
	})
})

test("time guard (fiche 147): a module reloaded after turn 1 writes one [Guard] line, the first turn of the fight none", async () => {
	const reloaded = await import(`../dist/Classes/Plannification/ExecutionBudget.js?reloaded=${Date.now()}`)
	const lines = withSystem({ operations: 0, maxOperations: 20000000 }, () => captureLines(() => {
		reloaded.openTurnGuard(0, 7)
		reloaded.openTurnGuard(0, 8)
	}))
	assert.deepEqual(lines.filter((line) => line.startsWith("[Guard]")), [
		"[Guard] context reloaded at turn 7: an earlier execution was cut (too_much_ops) or the module rebuilt; guard 2300000"
	])
	const fresh = await import(`../dist/Classes/Plannification/ExecutionBudget.js?fresh=${Date.now()}`)
	const first = withSystem({ operations: 0, maxOperations: 20000000 }, () => captureLines(() => fresh.openTurnGuard(0, 1)))
	assert.deepEqual(first.filter((line) => line.startsWith("[Guard]")), [])
})

// Combat 55238171 (J9, `de569fe`, GrosPoivreau, maximum 20 M, contre Aleksix) : tours 1 à 3 coupés par le moteur (6,3 M d'opérations par tour
// en moyenne à la coupure), 4e neutralisé. Rejoué comme le banc de coût (`npm run bench:ops` : copie instrumentée du build testé, compteur
// modélisé, état reconstruit de `fight.json`). Table des items : `data/items-55238171.json`, extraite de la table publique du jeu
// (`chip/get-all`, `weapon/get-all`, `summon/get-templates`) ; coûts : `data/functions-operations.json` (`function/get-all`, champ
// `operations`, relevé du 30 novembre 2026). Avant la garde, le tour 1 rejoué coûtait 6,45 M d'opérations modélisées, le tour 2 11,1 M.
test("fight 55238171: every turn of GrosPoivreau stays under the time guard, the first under the cold guard (fiche 147)", async () => {
	const fight = readFight("55238171")
	const leek = fight.leeks.find((entry) => entry.name === "GrosPoivreau")
	const first = fight.turns.find((turn) => turn.entity === leek.id && turn.round === 1)
	const out = mkdtempSync(join(tmpdir(), "kassbi-time-guard-"))
	try {
		instrumentBuild(fileURLToPath(new URL("../dist/", import.meta.url)), out)
		const run = await replayLeek({
			dist: out, fight: fight.file, items: fileURLToPath(new URL("./data/items-55238171.json", import.meta.url)), entries: entriesOf(leek.name),
			leek: leek.id, full: first.start, costs: fileURLToPath(new URL("./data/functions-operations.json", import.meta.url))
		})
		assert.equal(run.unplayable, undefined, run.unplayable)
		assert.ok(run.turns.length >= 3, `${run.turns.length} turns replayed`)
		for (const turn of run.turns) {
			assert.equal(turn.error, null, `turn ${turn.round}: ${turn.error}`)
			const guard = turn.round === 1 ? OPS_BUDGET.TIME_GUARD_COLD : OPS_BUDGET.TIME_GUARD
			assert.ok(turn.ops.end.total <= guard, `turn ${turn.round}: ${turn.ops.end.total} modeled operations, guard ${guard}`)
		}
		const lines = run.turns[0].lines
		assert.ok(lines.some((line) => /^\[Guard\] search at \d+ ops, guard ceiling 2300000$/.test(line)), lines.join("\n"))
		assert.ok(lines.some((line) => /^\[Guard\] level 1 at \d+ ops$/.test(line)), "ops reached after level 1")
		assert.ok(lines.some((line) => line.startsWith("[Book] chosen")), "a plan is chosen")
	} finally {
		rmSync(out, { recursive: true, force: true })
	}
})
