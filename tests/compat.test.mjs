import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { observeAll, generate, TABLE_FILE } from "../scripts/compat/compat.mjs"
import { DECLARATION } from "../scripts/compat/declaration.mjs"
import { tableText } from "../scripts/compat/table.mjs"

// Table de compatibilité lue par Kass'leek HQ (`data/compatibilite.json`, `scripts/compat/`) : sondée sur le code compilé (`dist/`, construit
// par `npm test`), sans réseau (catalogue du jeu figé).

const observed = await observeAll()

test("le fichier suivi est à jour et la déclaration suit le code", async () => {
	const { table, errors } = await generate({ observed })
	assert.deepEqual(errors, [])
	assert.equal(readFileSync(TABLE_FILE, "utf8"), tableText(table), "lancer `npm run compat` et commiter data/compatibilite.json")
})

test("forme du contrat lu par HQ (schema 1)", () => {
	const table = JSON.parse(readFileSync(TABLE_FILE, "utf8"))
	assert.equal(table.schema, 1)
	assert.deepEqual(Object.keys(table).sort(), ["effets", "notes", "objetsExclus", "schema"])
	assert.ok(table.effets.length > 0)
	const ids = table.effets.map((effet) => effet.id)
	assert.deepEqual(ids, [...new Set(ids)].sort((a, b) => a - b))
	for (const effet of table.effets) {
		assert.ok(Number.isInteger(effet.id) && /^EFFECT_[A-Z_]+$/.test(effet.nom), JSON.stringify(effet))
		assert.ok(["joue", "partiel", "ignore"].includes(effet.niveau), JSON.stringify(effet))
		if (effet.niveau === "partiel") assert.ok(typeof effet.detail === "string" && effet.detail.length > 0, effet.nom)
	}
	for (const objet of table.objetsExclus) {
		assert.ok(["chip", "weapon"].includes(objet.type) && Number.isInteger(objet.id) && objet.nom && objet.raison, JSON.stringify(objet))
	}
	assert.ok(table.notes.length > 0 && table.notes.every((note) => typeof note === "string" && note.length > 0))
	assert.doesNotMatch(readFileSync(TABLE_FILE, "utf8"), /\d{4}-\d{2}-\d{2}/, "aucune date : le fichier doit être stable")
})

test("une déclaration qui diverge du code est refusée", async () => {
	const errorsWith = async (declaration) => (await generate({ observed, declaration })).errors.join("\n")
	const { 2: _heal, ...withoutHeal } = DECLARATION
	// Effet exploité sur une partie des objets seulement, non déclaré.
	assert.match(await errorsWith(withoutHeal), /EFFECT_HEAL \(2\).*à déclarer/)
	// Exceptions déclarées fausses.
	assert.match(await errorsWith({ ...DECLARATION, 1: { ...DECLARATION[1], sauf: [] } }), /EFFECT_DAMAGE \(1\).*exceptions/)
	// Effet nommé par le code mais jamais exploité, sans explication.
	const { 23: _antidote, ...withoutAntidote } = DECLARATION
	assert.match(await errorsWith(withoutAntidote), /EFFECT_ANTIDOTE \(23\).*nommé par le code/)
	// Niveau déclaré contraire à la sonde, dans les deux sens.
	assert.match(await errorsWith({ ...DECLARATION, 47: { niveau: "joue", detail: "x" } }), /EFFECT_SHACKLE_AGILITY \(47\).*aucun objet/)
	assert.match(await errorsWith({ ...DECLARATION, 13: { niveau: "ignore", detail: "x" } }), /EFFECT_POISON \(13\).*l'exploite/)
})
