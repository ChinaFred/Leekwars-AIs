import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { replayLeek } from "../scripts/bench/run-fight.mjs"

// Manche Battle royale du tournoi d'IA, combat 56503663 (26 décembre 2026, 10 poireaux imposés identiques, magie 541, 27 puces ; le nôtre est
// Kassbinette), rejoué par le banc du dépôt sur ses 5 premiers tours. Dans le combat, notre poireau jouait son profil de frappeur de duel : la
// carte de danger comptait les 9 adversaires sur chaque case et s'arrêtait à son plafond, et au tour 4 le livre échouait sur une cible que son
// poison tuait déjà (`TypeError` dans la suite sur une seconde cible) ; le plan B tirait alors trois coups de Double gun à force nulle.
const file = fileURLToPath(new URL("./fixtures/fights/56503663/fight.json", import.meta.url))
const fight = JSON.parse(readFileSync(file, "utf8"))
const me = fight.data.leeks.find((leek) => leek.name === "Kassbinette")
const starts = fight.data.actions.flatMap((action, index) => action[0] === 7 && action[1] === me.id ? [index] : [])

test("fight 56503663, turn 4: in a tournament battle royale the book plays its survival weights on a map of the enemies that aim at it", async () => {
	const run = await replayLeek({
		dist: fileURLToPath(new URL("../dist/", import.meta.url)), fight: file, items: fileURLToPath(new URL("./data/items-56503663.json", import.meta.url)),
		entries: ["Tournoi_Book"], leek: me.id, depths: {}, full: starts[3]
	})
	assert.equal(run.unplayable, undefined, run.unplayable)
	const lines = run.turns.find((turn) => turn.round === 4).lines
	const failures = lines.filter((line) => line.includes('"level":"ERROR"'))
	assert.deepEqual(failures.map((line) => line.slice(0, 300)), [], "the book does not fail on a target its poison already kills")
	// La carte : la règle des deux poireaux les plus proches écarte un ennemi sur 9 et la plupart des paires ; elle tient dans son budget
	// (dans le combat réel, 9 ennemis sur chaque case, sauts et attractions compris : plus de 2 000 paires pour les mêmes 134 cases).
	assert.ok(lines.includes("[Threat] aimed at me: 8/9 enemies (rank 2, per cell)"), lines.filter((line) => line.startsWith("[Threat]")).join("\n"))
	const map = /^\[Threat\] (\d+)\/(\d+) cells, danger max [\d.]+ min ([\d.]+), .* (\d+) pairs, \d+ LoS(, TRUNCATED)?$/.exec(lines.find((line) => line.startsWith("[Threat] 1")) ?? "")
	assert.ok(map !== null, lines.filter((line) => line.startsWith("[Threat]")).join("\n"))
	assert.deepEqual([map[1], map[2], map[3], map[5]], ["134", "134", "0.0", undefined], "every cell is read, and one of them is aimed at by nobody")
	assert.ok(Number(map[4]) < 300, `${map[4]} pairs`)
	// Les poids de battle royale de l'entrée du tournoi, puis ce qu'ils choisissent : la case sans danger, le soin et les boosts, aucun tir
	// (dans le combat réel : trois tirs de Double gun à force nulle depuis une case à 1 910 de danger).
	const profile = lines.find((line) => line.startsWith("[Book] profile weights"))
	assert.ok(profile.startsWith("[Book] profile weights attack 0.7, kill 0.5, defense 2, shield 0, selfHeal 2, allyHeal 0, allyBoost 0, progress 0, survival 4:"), profile)
	assert.match(lines.find((line) => line.startsWith("[Book] planning ops")), /plan found$/)
	const chosen = lines.find((line) => line.startsWith("[Book] chosen:"))
	const read = /^\[Book\] chosen: \[\d+>\d+ - .*support:.* dmg 0\.0 heal ([\d.]+) danger 0 s /.exec(chosen)
	assert.ok(read !== null && Number(read[1]) > 1000, chosen)
})
