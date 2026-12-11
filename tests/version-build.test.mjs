import assert from "node:assert/strict"
import test from "node:test"

import { describeVersion } from "../scripts/deploy/release.mjs"
import { isTuningFile, nextVersion, versionLabel } from "../scripts/deploy/publications.mjs"

// Numéro de logique et build (46, 46.1…) : une publication qui ne change que des fichiers de réglage (profils des livres, répliques, IA
// de test) garde le numéro de la précédente, pour que HQ compte ses combats avec la même logique.

const pubs = [
	{ commit: "a".repeat(40), number: 45, build: 0 },
	{ commit: "b".repeat(40), number: 46 },
]

test("fichiers de réglage : profils des livres, répliques, IA de test, fichier de version", () => {
	for (const path of ["Main/Kassbi_Book.ts", "src/Main/Alcoleek_Book.ts", "Toolbox/Speeches.ts", "Tests/Test_Tank.ts", "DEPLOYED.ts"]) {
		assert.equal(isTuningFile(path), true, path)
	}
	for (const path of ["Main/Kassbi_Subordinate.ts", "Brain/BookTurn.ts", "Classes/Plannification/WeightLevels.ts", "Toolbox/Debug.ts"]) {
		assert.equal(isTuningFile(path), false, path)
	}
})

test("réglage seul : même numéro, build suivant", () => {
	assert.deepEqual(nextVersion(pubs, "c".repeat(40), () => ["Toolbox/Speeches.ts"]), { number: 46, build: 1 })
	const after = [...pubs, { commit: "c".repeat(40), number: 46, build: 1 }]
	assert.deepEqual(nextVersion(after, "d".repeat(40), () => ["Main/Kassbi_Book.ts"]), { number: 46, build: 2 })
})

test("logique changée, ou fichiers inconnus : nouveau numéro, build 0", () => {
	assert.deepEqual(nextVersion(pubs, "c".repeat(40), () => ["Toolbox/Speeches.ts", "Brain/BookTurn.ts"]), { number: 47, build: 0 })
	assert.deepEqual(nextVersion(pubs, "c".repeat(40), () => null), { number: 47, build: 0 })
	assert.deepEqual(nextVersion(pubs, "c".repeat(40)), { number: 47, build: 0 })
})

test("un numéro rangé avec un autre (former_number) n'est pas redonné", () => {
	const renamed = [...pubs, { commit: "c".repeat(40), number: 46, build: 1, former_number: 47 }]
	assert.deepEqual(nextVersion(renamed, "d".repeat(40), () => ["Brain/BookTurn.ts"]), { number: 48, build: 0 })
})

test("commit déjà publié : sa version, quel que soit le compte", () => {
	const renamed = [...pubs, { commit: "c".repeat(40), number: 46, build: 1 }]
	assert.deepEqual(nextVersion(renamed, "c".repeat(40), () => ["Brain/BookTurn.ts"]), { number: 46, build: 1 })
})

test("libellé : 46, 46.1 ; ligne Version du journal", () => {
	assert.equal(versionLabel({ number: 46, build: 0 }), "46")
	assert.equal(versionLabel({ number: 46, build: 1 }), "46.1")
	assert.equal(versionLabel(null), null)
	const state = { commit: "fa3187a9bcd8".padEnd(40, "0"), message: "x\n\nVersion: Trois répliques", subject: "x" }
	assert.equal(describeVersion(state, "46.1"), "46.1 (fa3187a) — Trois répliques")
	assert.equal(describeVersion(state, 46), "46 (fa3187a) — Trois répliques")
})
