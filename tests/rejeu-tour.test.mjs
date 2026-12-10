import assert from "node:assert/strict"
import test from "node:test"
import { execFileSync } from "node:child_process"
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { bound, divergenceOf, FORMAT, parseArgs } from "../scripts/bench/rejeu-tour.mjs"

// Rejeu d'un tour pour HQ (`scripts/bench/rejeu-tour.mjs`, workflow `rejeu-tour.yml`). Combat 55487810 des fixtures (GrosPoivreau,
// AIcoleek, PsyKeDiLeek contre trois poireaux et leurs bulbes) et sa table des items (`tests/data/items-55487810.json`), rejoués par
// le build testé (`dist/`) : ni réseau ni compilation.
const ROOT = fileURLToPath(new URL("..", import.meta.url))
const SCRIPT = join(ROOT, "scripts", "bench", "rejeu-tour.mjs")
const FIGHT = join(ROOT, "tests", "fixtures", "fights", "55487810", "fight.json")

function run(...args) {
	const cache = mkdtempSync(join(tmpdir(), "rejeu-tour-"))
	try {
		copyFileSync(join(ROOT, "tests", "data", "items-55487810.json"), join(cache, "items.json"))
		const out = join(cache, "resultat.json")
		execFileSync(process.execPath, [SCRIPT, "--fight", "55487810", "--file", FIGHT, "--ref", join(ROOT, "dist"), "--cache", cache, "--out", out, ...args],
			{ stdio: "pipe" })
		const text = readFileSync(out, "utf8")
		return { text, result: JSON.parse(text) }
	} finally {
		rmSync(cache, { recursive: true, force: true })
	}
}

test("a replayed turn sets the played and the replayed decisions side by side, with the limits in the output", () => {
	const { result } = run("--turns", "11", "--leek", "0")
	assert.equal(result.format, FORMAT)
	assert.equal(result.combat.id, 55487810)
	assert.equal(result.tronque, null)
	assert.ok(result.limites.length >= 5 && result.limites.some((line) => line.includes("fight/get-logs")))
	assert.equal(result.poireaux.length, 1)
	const [leek] = result.poireaux
	assert.deepEqual([leek.poireau.nom, leek.poireau.entite, leek.ia], ["GrosPoivreau", 0, "GrosPoivreau_Book"])
	const [row] = leek.tours
	assert.equal(row.tour, 11)
	assert.deepEqual([row.etat.case, row.etat.fidele], [330, true])
	// Combat (v34) : stalactite puis destructeur sur Bulbe l'Éponge #11, sans déplacement ; le build tue de même puis recule en 399
	// (tests/kill-certainty-fight-55487810.test.mjs).
	assert.deepEqual(row.joue.actions.filter((action) => !action.startsWith("parole")),
		["puce stalactite>Bulbe l’Éponge#11@261 (6 PT)", "tir destroyer>Bulbe l’Éponge#11@261 (6 PT)"])
	assert.match(row.rejoue.choix, /^\[Book\] chosen: \[330>399 destroyer\+stalactite /)
	assert.equal(typeof row.rejoue.score, "number")
	assert.ok(row.rejoue.actions.some((action) => action.startsWith("déplacement 330>399 ")), row.rejoue.actions.join(" | "))
	assert.equal(row.rejoue.pm, row.divergence.pm.rejoue)
	assert.equal(row.divergence.identique, false)
	assert.ok(row.divergence.enQuoi.includes("deplacement"), row.divergence.enQuoi.join(" "))
	assert.deepEqual(row.divergence.caseFinale, { joue: 330, rejoue: 399 })
})

test("a whole team fight stays under the size bound, truncation flagged", () => {
	const full = run()
	assert.deepEqual(full.result.poireaux.map((leek) => leek.poireau.nom), ["GrosPoivreau", "AIcoleek", "PsyKeDiLeek"])
	assert.ok(Buffer.byteLength(full.text) <= 60001)
	assert.ok(full.result.poireaux.every((leek) => leek.tours.length >= 13))
	assert.ok(full.result.poireaux.flatMap((leek) => leek.tours).some((row) => row.divergence?.identique === true))
	const small = run("--max-bytes", "8000")
	assert.ok(Buffer.byteLength(small.text) <= 8001, `${Buffer.byteLength(small.text)} octets`)
	assert.ok(small.result.tronque.reductions.includes("tours retirés"))
	assert.ok(small.result.tronque.toursOmis.length > 0)
	assert.ok(small.result.limites.length > 0, "limits are never dropped")
})

test("inputs from HQ are validated before anything runs", () => {
	assert.deepEqual(parseArgs(["--fight", "55193168", "--turns", "7,3,7", "--leek", "136559", "--ref", "leek-20261208-2127"]).turns, [3, 7])
	assert.equal(parseArgs(["--fight", "55193168", "--turns", ""]).turns, "all")
	assert.equal(parseArgs(["--fight", "55193168", "--all"]).ref, "HEAD")
	const rejected = [
		["--fight", "1;ls"], ["--fight", "0"], ["--fight", "55193168", "--turns", "3,x"], ["--fight", "55193168", "--turns", "0"],
		["--fight", "55193168", "--leek", "-1"], ["--fight", "55193168", "--ref", "$(id)"], ["--fight", "55193168", "--ref", "a..b"],
		["--fight", "55193168", "--ref", "-x"], ["--fight", "55193168", "--unknown", "1"]
	]
	for (const argv of rejected) assert.throws(() => parseArgs(argv), Error, argv.join(" "))
	// L'erreur est rendue en JSON dans --out : HQ la lit dans l'artefact.
	const cache = mkdtempSync(join(tmpdir(), "rejeu-tour-"))
	try {
		const out = join(cache, "resultat.json")
		assert.throws(() => execFileSync(process.execPath, [SCRIPT, "--fight", "12x", "--out", out], { stdio: "pipe" }))
		assert.deepEqual(JSON.parse(readFileSync(out, "utf8")), { format: FORMAT, erreur: "--fight : identifiant de combat entier attendu (reçu « 12x »)" })
	} finally {
		rmSync(cache, { recursive: true, force: true })
	}
})

test("divergence names what changed: order, target, item, move, TP and MP", () => {
	const move = (from, to, mp) => ({ type: "move", from, to, mp })
	const shot = (cell) => ({ type: "weapon", item: "magnum", cell, target: null, tp: 5 })
	const chip = { type: "chip", item: "spark", cell: 9, target: null, tp: 3 }
	const turn = (actions, tp, mp) => ({ cell: 1, tp: 10, mp: 3, actions, spent: { tp, mp } })
	const played = turn([move(1, 2, 1), shot(9), chip], 8, 1)
	assert.deepEqual(divergenceOf(played, turn([move(1, 2, 1), shot(9), { type: "say", tp: 1 }, chip], 8, 1)), { identique: true })
	assert.deepEqual(divergenceOf(played, turn([move(1, 2, 1), chip, shot(9)], 8, 1)).enQuoi, ["ordre"])
	assert.deepEqual(divergenceOf(played, turn([move(1, 2, 1), shot(8), chip], 8, 1)).enQuoi, ["cible"])
	const stayed = divergenceOf(played, turn([shot(9)], 5, 0))
	assert.deepEqual(stayed.enQuoi, ["objet", "deplacement", "pt", "pm"])
	assert.deepEqual(stayed.premierEcart, { rang: 1, joue: "déplacement 1>2 (1 PM)", rejoue: "tir magnum>@9 (5 PT)" })
	assert.deepEqual(stayed.caseFinale, { joue: 2, rejoue: 1 })
})

test("bounding drops detail before turns and keeps the format", () => {
	const row = (tour, identique) => ({ tour, etat: { case: 1 }, joue: { actions: ["x".repeat(200)] },
		rejoue: { actions: [], alternatives: ["a".repeat(300), "b".repeat(300)], nonRetenu: "n".repeat(300), score: 1 },
		divergence: identique ? { identique } : { identique, resume: "r" } })
	const result = { format: FORMAT, poireaux: [{ poireau: { nom: "K" }, tours: [row(1, true), row(2, false), row(3, true)] }], limites: ["l"], tronque: null }
	assert.equal(bound(result, 1e6), result)
	const reduced = bound(result, 2000)
	assert.equal(reduced.tours, undefined)
	assert.ok(Buffer.byteLength(JSON.stringify(reduced)) <= 2000)
	assert.deepEqual(reduced.poireaux[0].tours[0].rejoue, { identiqueAuJoue: true, score: 1 })
	const tiny = bound(result, 700)
	assert.deepEqual(tiny.tronque.toursOmis, ["K:3", "K:1"], "identical turns go first")
	assert.deepEqual(tiny.poireaux[0].tours.map((kept) => kept.tour), [2])
})

test("the workflow takes no ref, no cache, no secret and reads contents only", () => {
	const yml = readFileSync(join(ROOT, ".github", "workflows", "rejeu-tour.yml"), "utf8")
	const code = yml.split("\n").filter((line) => !line.trimStart().startsWith("#")).join("\n")
	assert.doesNotMatch(code, /^\s+ref:/m, "pas d'entrée ref")
	assert.doesNotMatch(code, /inputs\.ref|\bREF\b|--ref/, "ni lecture ni passage de ref")
	assert.doesNotMatch(code, /^\s+cache:/m, "pas de cache npm")
	assert.doesNotMatch(code, /fetch-depth/, "profondeur par défaut")
	assert.doesNotMatch(code, /secrets\./, "aucun secret")
	assert.match(code, /^permissions:\n  contents: read\n(?:\n|\S)/m, "permissions : contents: read seulement")
	assert.equal((code.match(/^\s*permissions:/gm) ?? []).length, 1, "une seule déclaration de permissions")
})
