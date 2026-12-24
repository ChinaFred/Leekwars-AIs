import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { instrumentBuild } from "../scripts/bench/instrument.mjs"
import { replayLeek } from "../scripts/bench/run-fight.mjs"
import { captureLines } from "./helpers/turn-world.mjs"
import { BookBudget } from "../dist/Classes/Plannification/BookBudget.js"
import { openTimeGuard, timeGuardCeiling } from "../dist/Classes/Plannification/ExecutionBudget.js"
import { logSearchCut } from "../dist/Toolbox/Logger.js"
import { OPS_BUDGET } from "../dist/Toolbox/Budgets.js"

// Fiche 147 : garde de temps par tour. Le moteur coupe une exécution (tour d'un poireau, tour d'un bulbe) au-delà de 5 s de temps réel
// (`too_much_ops`, tour perdu, module rechargé ; IA neutralisée au 3e dépassement) ; le compteur d'opérations ne suit pas le temps. En J9
// (`de569fe`), 12 tours de GrosPoivreau (maximum 20 M) coupés entre 4,7 M et 13,6 M d'opérations. La garde borne chaque exécution à
// `OPS_BUDGET.TIME_GUARD` (30 M depuis le 16 décembre ; 20 M depuis le 5 décembre, 8 M le même jour, 4 M à la question 29, 3 M à la fiche 147) depuis son début,
// `OPS_BUDGET.TIME_GUARD` × `TIME_GUARD_COLD_SHARE` (50 %, soit 15 M ; 2,3 M avant le 5 décembre) à la première exécution d'un contexte (code froid),
// quel que soit le maximum du poireau : le livre s'arrête à la garde moins sa marge de fin, la carte de danger à 0,60 de la garde. Après une
// coupure du jeu (module rechargé après le tour 1), la garde du contexte descend à `OPS_BUDGET.TIME_GUARD_AFTER_CUT` (4 M) jusqu'à la fin du combat.

const withSystem = (system, run) => {
	globalThis.System = system
	try { return run() } finally { delete globalThis.System }
}
/** Opérations où le livre coupe, pour un compteur à `operations` : `remainingOps` + compteur. */
const bookLimit = (maximum, operations = 0) => withSystem({ operations, maxOperations: maximum }, () => new BookBudget().remainingOps() + operations)

/** Joue `run` avec une garde de `guard` opérations (les tests du mécanisme gardent 8 M : à 20 M, la garde ne borne plus un poireau à 20 M). */
const withGuard = (guard, run) => {
	const current = OPS_BUDGET.TIME_GUARD
	OPS_BUDGET.TIME_GUARD = guard
	try { return run() } finally { OPS_BUDGET.TIME_GUARD = current }
}

test("time guard: 30 M (breeder, 16 December); the book stops at 13 750 000 on the first turn of a context, then at the cap of the maximum of the leek", () => {
	assert.equal(OPS_BUDGET.TIME_GUARD, 30000000, "breeder, 16 December: 30 M in total, instead of 20 M")
	assert.equal(OPS_BUDGET.TIME_GUARD_COLD_SHARE, 0.5, "breeder: the first turn gets half of the guard, 15 M since 16 December")
	assert.equal(OPS_BUDGET.TIME_GUARD_AFTER_CUT, 4000000, "breeder, 5 December: 4 M for the rest of the fight after a cut by the game")
	const kassbi = 7000000 - 7000000 / 12
	const leek20 = 20000000 - 20000000 / 12
	// Première exécution du contexte (tour 1) : 15 M − max(100 000 ; 15 M / 12) ; à 3 M et à 7 M (Kassbi) de maximum, leur plafond.
	assert.equal(openTimeGuard(0), 0, "first execution of the module")
	const cold = 15000000 - 15000000 / 12
	assert.equal(bookLimit(3000000), 2750000, "cold, maximum 3 M: its own cap")
	assert.ok(Math.abs(bookLimit(7000000) - kassbi) < 1e-6, "cold, maximum 7 M: its own cap, under the cold guard")
	assert.ok(Math.abs(bookLimit(20000000) - cold) < 1e-6, "cold, maximum 20 M: the cold guard")
	assert.equal(withSystem({ operations: 0, maxOperations: 20000000 }, () => timeGuardCeiling(OPS_BUDGET.THREAT_MAP)), 0.6 * 15000000, "threat map")
	// Exécutions suivantes : la garde (30 M) ne passe sous aucun maximum ; le plafond du maximum (0,9167) borne le livre.
	assert.equal(openTimeGuard(0), 1)
	assert.equal(bookLimit(3000000), 2750000, "warm, maximum 3 M: its own cap")
	assert.ok(Math.abs(bookLimit(7000000) - kassbi) < 1e-6, "warm, maximum 7 M: its own cap")
	assert.ok(Math.abs(bookLimit(20000000) - leek20) < 1e-6, "warm, maximum 20 M: its own cap, the guard no longer bounds it")
	assert.equal(bookLimit(1000000), 800000, "maximum 1 M: the global cap of the book (0.80)")
	assert.equal(withSystem({ operations: 0, maxOperations: 20000000 }, () => timeGuardCeiling(OPS_BUDGET.THREAT_MAP)), 18000000, "threat map")
	// Tour d'un bulbe : la garde part de son compteur d'entrée (report hôte de l'invocateur) ; à 30 M, le maximum du poireau reste le plus bas.
	openTimeGuard(1200000)
	assert.equal(withSystem({ operations: 1200000, maxOperations: 20000000 }, () => timeGuardCeiling()), 31200000, "bulb, entry 1.2 M")
	assert.ok(Math.abs(bookLimit(20000000, 1200000) - leek20) < 1e-6, "bulb of a 20 M leek: the maximum of the leek")
	assert.ok(Math.abs(bookLimit(7000000, 1200000) - kassbi) < 1e-6, "bulb of a 7 M leek: the maximum of the leek")
	// Mécanisme, garde à 8 M : sous le maximum d'un poireau à 20 M, elle borne le livre depuis le début de l'exécution (bulbe : son entrée).
	withGuard(8000000, () => {
		const warm = 8000000 - 8000000 / 12
		openTimeGuard(0)
		assert.ok(Math.abs(bookLimit(20000000) - warm) < 1e-6, "guard 8 M, maximum 20 M: the guard")
		assert.ok(Math.abs(bookLimit(7000000) - kassbi) < 1e-6, "guard 8 M, maximum 7 M: its own cap")
		openTimeGuard(1200000)
		assert.ok(Math.abs(bookLimit(20000000, 1200000) - (1200000 + warm)) < 1e-6, "guard 8 M, bulb, entry 1.2 M")
	})
	// Hors jeu (tests, banc de décisions) : aucune garde.
	assert.equal(timeGuardCeiling(), Number.POSITIVE_INFINITY)
})

// Demande de l'éleveur (3 décembre) : « quand on coupe, un message clair en rouge, quelle que soit la raison de la coupe ». Chaque coupure écrit
// une ligne en clair (`COUPURE [origine] : raison — opérations, garde de temps si elle limitait ; détail`), puis la ligne technique `SEARCH CUT`
// que lisent le banc et l'analyse ; une coupure du jeu (module rechargé après un tour coupé) écrit aussi une ligne rouge en clair.
test("cut log: every cut writes a clear line, with the time guard when it was the limit, then the technical SEARCH CUT line", () => {
	openTimeGuard(0)
	// Garde à 8 M (mécanisme) : à 20 M, elle n'est plus sous le maximum d'un poireau à 20 M et la note ne sort qu'au premier tour ou après une coupure du jeu.
	const guarded = withGuard(8000000, () => { openTimeGuard(0); return withSystem({ operations: 7400000, maxOperations: 20000000 }, () => captureLines(() =>
		logSearchCut("livre", "operations reserve (time guard)", "ops=7400000/20000000 profondeur=2 niveau_atteint=1"))) })
	assert.equal(guarded.length, 2, guarded.join("\n"))
	assert.match(guarded[0], /^COUPURE \[livre\] : garde de temps atteinte — 7 400 000 opérations utilisées sur 20 000 000 permises, limitées à 8 000 000 par la garde de temps \(pour rester sous les 5 s par tour du jeu\) ; ops=/)
	assert.match(guarded[1], /^SEARCH CUT \[livre\] cause=operations reserve \(time guard\) ops=7400000\/20000000/)
	// Maximum sous la garde (1 M) : la garde ne limite pas, la ligne ne la cite pas.
	const plain = withSystem({ operations: 900000, maxOperations: 1000000 }, () => captureLines(() =>
		logSearchCut("carte de danger", "operations ceiling", "paires=10/20")))
	assert.match(plain[0], /^COUPURE \[carte de danger\] : plafond d'opérations de cette recherche atteint — 900 000 opérations utilisées sur 1 000 000 permises ; paires=10\/20$/)
	// Borne de volume (pas d'opérations) : raison en clair, sans note de garde.
	const bound = withSystem({ operations: 100, maxOperations: 20000000 }, () => captureLines(() =>
		logSearchCut("plan B", "candidate bound (300)", "repli=candidats retenus seuls")))
	assert.match(bound[0], /^COUPURE \[plan B\] : trop de candidats — 100 opérations utilisées sur 20 000 000 permises ; repli=candidats retenus seuls$/)
	// Borne de structure de la carte de danger (combat de GrosPoivreau contre LeekWaled, 16 décembre) : `BORNE`, jamais `COUPURE`, et la
	// ligne dit que ce n'est pas un manque d'opérations.
	const structure = withSystem({ operations: 134682, maxOperations: 22000000 }, () => captureLines(() =>
		logSearchCut("carte de danger", "threat boosts bound (5 > 4)", "ops=134557/22000000 repli=puces en trop ignorées")))
	assert.equal(structure.length, 2, structure.join("\n"))
	assert.match(structure[0], /^BORNE \[carte de danger\] : trop de puces de boost ennemies, les suivantes sont ignorées \(5 > 4\), borne de structure et non manque d'opérations \(134 682 opérations utilisées sur 22 000 000 permises\) ; ops=/)
	assert.match(structure[1], /^SEARCH CUT \[carte de danger\] cause=threat boosts bound \(5 > 4\) ops=134557\/22000000/)
	// Cause inconnue : gardée telle quelle.
	assert.match(withSystem({ operations: 1, maxOperations: 2 }, () => captureLines(() => logSearchCut("x", "something new", "")))[0], /^COUPURE \[x\] : something new/)
})

test("time guard (fiche 147): a cut by the guard names it, a cut by the maximum keeps its cause", () => {
	withGuard(8000000, () => {
		openTimeGuard(0)
		withSystem({ operations: 7400000, maxOperations: 20000000 }, () => {
			assert.throws(() => new BookBudget().guard(), /operations reserve \(time guard\)/)
		})
	})
	// Garde en vigueur (30 M) : le même compteur ne coupe plus le livre d'un poireau à 20 M.
	openTimeGuard(0)
	withSystem({ operations: 7400000, maxOperations: 20000000 }, () => assert.doesNotThrow(() => new BookBudget().guard()))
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
		"[Guard] context reloaded at turn 7: an earlier execution was cut (too_much_ops) or the module rebuilt; guard 2000000, then 4000000 until the end of the fight"
	])
	// Coupure par le jeu, en clair et en rouge (demande de l'éleveur, 3 décembre) : une ligne, au tour du rechargement seulement.
	const red = lines.filter((line) => line.startsWith("COUPURE [jeu]"))
	assert.equal(red.length, 1, lines.join("\n"))
	assert.match(red[0], /a dépassé les 5 s du jeu \(too_much_ops, tour perdu\).*module rechargé au tour 7\. Au 3e dépassement du combat, le jeu neutralise l'IA\./)
	const fresh = await import(`../dist/Classes/Plannification/ExecutionBudget.js?fresh=${Date.now()}`)
	const first = withSystem({ operations: 0, maxOperations: 20000000 }, () => captureLines(() => fresh.openTurnGuard(0, 1)))
	assert.deepEqual(first.filter((line) => line.startsWith("[Guard]") || line.startsWith("COUPURE")), [])
})

// Décision de l'éleveur (5 décembre) : repli après coupure. Un module rechargé après le tour 1 (le jeu a coupé une exécution) garde
// `TIME_GUARD_AFTER_CUT` (4 M) pour cette exécution (× part du code froid) et toutes les suivantes, bulbes compris ; une garde haute ne coûte
// alors qu'un tour au pire. Chaque import daté est un contexte neuf, comme après un rechargement par le moteur.
test("time guard: a context reloaded after turn 1 falls back to TIME_GUARD_AFTER_CUT for this execution and the next ones, bulbs included; turn 1 does not", async () => {
	const leek = (operations = 0) => ({ operations, maxOperations: 20000000 })
	// Tour 1 du combat : pas de repli, ni pour les tours suivants ni pour les bulbes.
	const first = await import(`../dist/Classes/Plannification/ExecutionBudget.js?first=${Date.now()}`)
	withSystem(leek(), () => {
		first.openTurnGuard(0, 1)
		assert.equal(first.timeGuardCeiling(), 15000000, "turn 1: cold share of the guard")
		first.openTurnGuard(0, 2)
		assert.equal(first.timeGuardCeiling(), 30000000, "turn 2: the guard")
		first.openTurnGuard(1200000, 2)
		assert.equal(first.timeGuardCeiling(), 31200000, "bulb at turn 2: its entry plus the guard")
	})
	// Garde déjà sous le repli : le repli ne la relève pas.
	const low = await import(`../dist/Classes/Plannification/ExecutionBudget.js?low=${Date.now()}`)
	withGuard(3000000, () => withSystem(leek(), () => {
		low.openTurnGuard(0, 5)
		assert.equal(low.timeGuardCeiling(), 1500000, "guard 3 M, reloaded: cold share of 3 M")
		low.openTurnGuard(0, 6)
		assert.equal(low.timeGuardCeiling(), 3000000, "guard 3 M, after the reload: 3 M, not 4 M")
	}))
	// Module rechargé au tour 7 (importé en dernier : sa note de garde est celle des lignes COUPURE).
	const cut = await import(`../dist/Classes/Plannification/ExecutionBudget.js?cut=${Date.now()}`)
	const fallback = OPS_BUDGET.TIME_GUARD_AFTER_CUT
	withSystem(leek(), () => {
		cut.openTurnGuard(0, 7)
		assert.equal(cut.timeGuardCeiling(), fallback * OPS_BUDGET.TIME_GUARD_COLD_SHARE, "reloading execution: cold share of the fallback, 2 M")
		assert.ok(Math.abs(cut.timeGuardBookCap() - (2000000 - OPS_BUDGET.BOOK_END_MARGIN)) < 1e-6, "book cap of the reloading execution (200 000 > 2 M / 12)")
		cut.openTurnGuard(0, 8)
		assert.equal(cut.timeGuardCeiling(), fallback, "next turn of the leek: 4 M")
		assert.ok(Math.abs(cut.timeGuardBookCap() - (fallback - fallback / 12)) < 1e-6, "book cap of the next turn")
		assert.equal(cut.timeGuardCeiling(OPS_BUDGET.THREAT_MAP), 0.6 * fallback, "threat map of the next turn")
		assert.equal(cut.searchGlobalCap(), fallback / 20000000, "global cap of the searches (frozen fallback, plan B)")
	})
	withSystem(leek(1200000), () => {
		cut.openTurnGuard(1200000, 8)
		assert.equal(cut.timeGuardCeiling(), 1200000 + fallback, "bulb after the reload: its entry plus 4 M")
		assert.ok(Math.abs(cut.timeGuardBookCap() - (1200000 + fallback - fallback / 12)) < 1e-6, "book cap of the bulb")
	})
	withSystem(leek(), () => {
		cut.openTurnGuard(0, 30)
		assert.equal(cut.timeGuardCeiling(), fallback, "until the end of the fight")
	})
	// La ligne rouge d'une coupure cite la garde en vigueur : le repli.
	const lines = withSystem(leek(3700000), () => captureLines(() => logSearchCut("livre", "operations reserve (time guard)", "ops=3700000/20000000")))
	assert.match(lines[0], /3 700 000 opérations utilisées sur 20 000 000 permises, limitées à 4 000 000 par la garde de temps/)
})

// Combat 55238171 (J9, `de569fe`, GrosPoivreau, maximum 20 M, contre Aleksix) : tours 1 à 3 coupés par le moteur (6,3 M d'opérations par tour
// en moyenne à la coupure), 4e neutralisé. Rejoué comme le banc de coût (`npm run bench:ops` : copie instrumentée du build testé, compteur
// modélisé, état reconstruit de `fight.json`). Table des items : `data/items-55238171.json`, extraite de la table publique du jeu
// (`chip/get-all`, `weapon/get-all`, `summon/get-templates`) ; coûts : `data/functions-operations.json` (`function/get-all`, champ
// `operations`, relevé du 30 novembre 2026). Avant la garde, le tour 1 rejoué coûtait 6,45 M d'opérations modélisées, le tour 2 11,1 M.
// Garde à 30 M (16 décembre ; 20 M depuis le 5) : ces coûts sont sous la garde (15 M au tour 1), qui ne coupe donc plus ce rejeu ; le test ne fige
// plus que le plafond écrit au journal et un tour joué sans erreur.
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
			const guard = turn.round === 1 ? OPS_BUDGET.TIME_GUARD * OPS_BUDGET.TIME_GUARD_COLD_SHARE : OPS_BUDGET.TIME_GUARD
			assert.ok(turn.ops.end.total <= guard, `turn ${turn.round}: ${turn.ops.end.total} modeled operations, guard ${guard}`)
		}
		const lines = run.turns[0].lines
		assert.ok(lines.some((line) => /^\[Guard\] search at \d+ ops, guard ceiling 15000000$/.test(line)), lines.join("\n"))
		assert.ok(lines.some((line) => /^\[Guard\] level 1 at \d+ ops$/.test(line)), "ops reached after level 1")
		assert.ok(lines.some((line) => line.startsWith("[Book] chosen")), "a plan is chosen")
	} finally {
		rmSync(out, { recursive: true, force: true })
	}
})

// Demande de l'éleveur (5 décembre) : la garde du premier tour d'un contexte est une part de la garde totale, pas un nombre à part. En fin de fichier : le module rechargé
// s'inscrit auprès du journal (note de garde des lignes COUPURE).
test("time guard: the first turn of a context gets TIME_GUARD_COLD_SHARE of the guard, and follows it when the guard changes", async () => {
	const fresh = await import(`../dist/Classes/Plannification/ExecutionBudget.js?share=${Date.now()}`)
	const guard = OPS_BUDGET.TIME_GUARD
	const firstCeiling = () => {
		fresh.openTimeGuard(0)
		return withSystem({ operations: 0, maxOperations: 20000000 }, () => fresh.timeGuardCeiling())
	}
	try {
		OPS_BUDGET.TIME_GUARD = 6000000
		assert.equal(firstCeiling(), 6000000 * OPS_BUDGET.TIME_GUARD_COLD_SHARE, "first execution: share of the guard")
		assert.equal(withSystem({ operations: 0, maxOperations: 20000000 }, () => { fresh.openTimeGuard(0); return fresh.timeGuardCeiling() }), 6000000,
			"next executions: the whole guard")
	} finally {
		OPS_BUDGET.TIME_GUARD = guard
	}
})
