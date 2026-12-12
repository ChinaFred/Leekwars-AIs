import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import test from "node:test"

// Les hooks du jeu (`beforeFight`, `afterFight`) sont retirés depuis les versions 49 et 50 : leur seule présence dans une IA de `Main/`
// a coïncidé avec des `too_much_ops` dès le chargement (7 combats sur 52, IA muette tout le combat 2 fois). Lecture des sources : le
// moteur détecte un hook à son nom dans le texte de l'IA.
test("aucune IA de Main/ ne déclare de hook du jeu", () => {
	const dir = new URL("../src/Main/", import.meta.url)
	const files = readdirSync(dir).filter((name) => name.endsWith(".ts"))
	assert.ok(files.length >= 7)
	for (const name of files) {
		const source = readFileSync(new URL(name, dir), "utf8")
		assert.ok(!/\b(beforeFight|afterFight)\b/.test(source), `${name} ne doit nommer ni beforeFight ni afterFight`)
	}
})
