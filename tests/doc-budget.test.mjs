import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { BUDGETS, check } from "../scripts/check-doc-budget.mjs"
import { BULB_WEIGHTS, DEFAULT_PLAN_WEIGHTS } from "../dist/Classes/Plannification/BookObjective.js"
import * as LEVELS from "../dist/Classes/Plannification/WeightLevels.js"
import { declaredWeights } from "./helpers/declared-profile.mjs"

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
	assert.equal(budgetOf("docs/strategies.md").maxLines, 250)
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

test("le tableau des poids correspond au code", () => {
	const table = weightTable()
	assert.deepEqual(table.Kassbi, { ...DEFAULT_PLAN_WEIGHTS })
	assert.deepEqual(table.Bulbe, { ...BULB_WEIGHTS })
	assert.deepEqual(table.Kassbi, declaredWeights("src/Main/Kassbi_Book.ts", LEVELS))
	assert.deepEqual(table.Poireautecteur, declaredWeights("src/Main/Poireautecteur_Book.ts", LEVELS))
})

test("les IA des autres poireaux déclarent les poids que dit la stratégie", () => {
	const table = weightTable()
	assert.deepEqual(declaredWeights("src/Main/Kassbi_Subordinate.ts", LEVELS), table.Kassbi)
	assert.deepEqual(declaredWeights("src/Main/GrosPoivreau_Book.ts", LEVELS), table.Kassbi)
	assert.deepEqual(declaredWeights("src/Main/Alcoleek_Book.ts", LEVELS), table.Poireautecteur)
	assert.deepEqual(declaredWeights("src/Main/Psykedeleek_Book.ts", LEVELS), { ...table.Kassbi, attack: LEVELS.ATTACK.appoint, allyHeal: LEVELS.ALLY_HEAL.prioritaire, allyBoost: LEVELS.ALLY_BOOST.prioritaire })
})
