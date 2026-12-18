import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { BUDGETS, CURRENT_STATE, check, historyRefs } from "../scripts/check-doc-budget.mjs"
import { BULB_WEIGHTS, DEFAULT_PLAN_WEIGHTS } from "../dist/Classes/Plannification/BookObjective.js"
import * as LEVELS from "../dist/Classes/Plannification/WeightLevels.js"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const read = (file) => readFileSync(join(root, file), "utf8")
const budgetOf = (file) => BUDGETS.find((budget) => budget.file === file)

test("le document de stratégie, son annexe et le document du faisceau ont une longueur de ligne bornée", () => {
	for (const file of ["docs/strategies.md", "docs/repli-gele.md", "docs/observation-et-faisceau.md"]) {
		const budget = budgetOf(file)
		assert.ok(budget, `${file} n'a pas de budget`)
		assert.ok(budget.maxLines > 0, `${file} : maxLines`)
		assert.ok(budget.maxLineLength > 0, `${file} : maxLineLength`)
	}
	assert.equal(budgetOf("docs/strategies.md").maxLines, 320)
})

test("check signale une ligne trop longue et laisse passer une ligne de titre", () => {
	const budget = { file: "essai.md", maxLines: 10, maxLineLength: 20 }
	const errors = check(budget, `# ${"titre ".repeat(10)}\ncourte\n${"x".repeat(21)}\n`)
	assert.equal(errors.length, 1)
	assert.match(errors[0], /essai\.md:3 : 21 caractères/)
	assert.deepEqual(check(budget, `## ${"t".repeat(40)}\n${"x".repeat(20)}\n`), [])
})

test("les documents du dépôt tiennent leur budget", () => {
	for (const budget of BUDGETS) assert.deepEqual(check(budget, read(budget.file)), [], budget.file)
})

test("la doc décrit l'état actuel : aucun renvoi à une fiche, une PR ou au plan de bataille", () => {
	assert.equal(historyRefs("essai.md", "Le saut (fiche 144) est lu.\nVoir refactoring/144.md et la PR 12.\nLigne saine : 144 PV.\n").length, 3)
	for (const file of CURRENT_STATE) assert.deepEqual(historyRefs(file, read(file)), [], file)
})

/** Groupe de niveaux nommés d'un poids (`WeightLevels.ts`) : `selfHeal` → `SELF_HEAL`. */
const groupOf = (weight) => weight.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase()

/**
 * Tableau des poids de `docs/strategies.md` : { colonne : { poids : valeur } }. Chaque cellule s'écrit « niveau valeur » (`principal 1`) ;
 * le niveau nommé doit valoir la valeur écrite.
 */
function weightTable() {
	const lines = read("docs/strategies.md").split(/\r?\n/)
	const start = lines.findIndex((line) => /^\| Poids \|/.test(line))
	assert.ok(start >= 0, "tableau des poids absent")
	const cells = (line) => line.split("|").slice(1, -1).map((cell) => cell.trim())
	const header = cells(lines[start])
	const table = {}
	for (const column of header.slice(2)) table[column] = {}
	for (const line of lines.slice(start + 2)) {
		if (!line.startsWith("|")) break
		const row = cells(line)
		const name = /^`(\w+)`$/.exec(row[0])?.[1]
		assert.ok(name, `ligne sans nom de poids : ${line}`)
		header.slice(2).forEach((column, index) => {
			const cell = /^(\w+) ([\d,]+)$/.exec(row[index + 2])
			assert.ok(cell, `${name}, ${column} : « ${row[index + 2]} » n'est pas « niveau valeur »`)
			const value = Number(cell[2].replace(",", "."))
			assert.equal(LEVELS[groupOf(name)]?.[cell[1]], value, `${name}, ${column} : ${groupOf(name)}.${cell[1]} ne vaut pas ${cell[2]}`)
			table[column][name] = value
		})
	}
	return table
}

// Les poids de chaque IA de `Main/` sont réglés par l'éleveur (tickets « profil » de HQ) : la table ne donne que les constantes du code.
test("le tableau des poids correspond au code", () => {
	const table = weightTable()
	assert.deepEqual(Object.keys(table), ["Défaut", "Bulbe"])
	assert.deepEqual(table.Défaut, { ...DEFAULT_PLAN_WEIGHTS })
	assert.deepEqual(table.Bulbe, { ...BULB_WEIGHTS })
})

test("le document des paliers d'entraves et de buffs suit le catalogue du jeu (npm run paliers)", async () => {
	const { DOC_FILE, render } = await import("../scripts/compat/paliers.mjs")
	const catalogue = JSON.parse(read("scripts/compat/catalogue-du-jeu.json"))
	assert.equal(readFileSync(DOC_FILE, "utf8"), render(catalogue))
	assert.match(render(catalogue), /\| Cible au centre, sans critique \| 25 \/ 67 \| 275 \/ 400 \|/, "Ralentissement : 1 PM possible dès 25 de magie, sûr dès 67")
})
