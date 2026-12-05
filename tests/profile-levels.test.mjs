import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import test from "node:test"

import { BULB_WEIGHTS, DEFAULT_PLAN_WEIGHTS } from "../dist/Classes/Plannification/BookObjective.js"
import { declaredProfile, declaredWeights } from "./helpers/declared-profile.mjs"

// Fiche 310 : les poids des profils s'écrivent par des niveaux nommés (`WeightLevels.ts`). Les poids par défaut et ceux des bulbes, constantes
// du code, sont figés ci-dessous : en changer un est un choix de stratégie, à faire dans un commit qui met ce test à jour. Les profils des
// fichiers de `Main/` sont réglés par l'éleveur (tickets « profil » de HQ, appliqués par le workflow « Ticket automatique ») : on vérifie leur
// forme, pas leurs valeurs.
const levels = await import("../dist/Classes/Plannification/WeightLevels.js").catch(() => ({}))
const LEVEL_NAMES = ["ATTACK", "KILL", "DEFENSE", "SHIELD", "SELF_HEAL", "ALLY_HEAL", "ALLY_BOOST", "PROGRESS", "SURVIVAL"]
const KASSBI = { attack: 1, kill: 0.5, defense: 1, shield: 0, selfHeal: 0.5, allyHeal: 0.5, allyBoost: 0.5, progress: 1.25, survival: 1 }
// Fiche 132 : survie des bulbes 0 -> 1 (`SURVIVAL.important`) : leur mort coûte ce qu'ils valent encore × le risque d'en mourir.
const BULB = { attack: 0.4, kill: 0.2, defense: 0, shield: 0, selfHeal: 0, allyHeal: 2, allyBoost: 1.5, progress: 1.25, survival: 1 }
const MAIN_FILES = readdirSync(new URL("../src/Main/", import.meta.url)).filter((name) => name.endsWith(".ts")).map((name) => `src/Main/${name}`)

test("weight levels: one named set per weight, each level a finite number >= 0; the breeder's example kamikaze 0, important 1", () => {
	for (const name of LEVEL_NAMES) {
		const set = levels[name]
		assert.ok(set !== undefined && Object.keys(set).length > 0, `${name} : aucun niveau nommé`)
		for (const [level, value] of Object.entries(set)) {
			assert.ok(typeof value === "number" && Number.isFinite(value) && value >= 0, `${name}.${level} = ${value}`)
		}
	}
	assert.equal(levels.SURVIVAL?.kamikaze, 0)
	assert.equal(levels.SURVIVAL?.important, 1)
	// Chaque valeur employée par un profil du dépôt a son niveau nommé, dans le groupe de son poids.
	const keys = Object.keys(DEFAULT_PLAN_WEIGHTS)
	for (const profile of [KASSBI, BULB, ...MAIN_FILES.map((file) => declaredWeights(file, levels))]) {
		for (const [key, value] of Object.entries(profile)) {
			const name = LEVEL_NAMES[keys.indexOf(key)]
			assert.ok(Object.values(levels[name] ?? {}).includes(value), `${key} ${value} : aucun niveau de ${name}`)
		}
	}
})

// Fiche 319 : de quoi régler finement un profil. Chaque groupe a au moins 2 niveaux, triés par valeur croissante dans le fichier (l'ordre
// qu'affiche HQ), chacun un nombre fini >= 0.
test("weight levels: every group has at least 2 levels, finite and >= 0, sorted by increasing value", () => {
	const groups = Object.entries(levels)
	assert.ok(groups.length >= LEVEL_NAMES.length, "groupes de niveaux absents")
	for (const [name, set] of groups) {
		const values = Object.values(set)
		assert.ok(values.length >= 2, `${name} : ${values.length} niveau(x)`)
		for (const value of values) assert.ok(typeof value === "number" && Number.isFinite(value) && value >= 0, `${name} : ${value}`)
		assert.deepEqual(values, [...values].sort((a, b) => a - b), `${name} : niveaux hors de l'ordre croissant`)
	}
})

// Lecture de `WeightLevels.ts` par Kassleek HQ, sans exécuter le code : expressions régulières recopiées de `parseLevels` et `clean`
// (dépôt Kassleek-HQ, `functions/src/aiSource.ts`, commit 7717460). Une forme qu'elles ne lisent pas rend un niveau invisible dans HQ.
const clean = (c) => c.replace(/^\/\*\*|\*\/$/g, "").split("\n").map((l) => l.replace(/^\s*\*\s?/, "").trim()).join(" ").trim()
function parseLevels(src) {
	const groups = []
	const re = /(\/\*\*[\s\S]*?\*\/)\s*export const ([A-Z_]+) = \{([\s\S]*?)\} as const/g
	for (const m of src.matchAll(re)) {
		const parsed = []
		for (const l of m[3].matchAll(/(\/\*\*[\s\S]*?\*\/)\s*([A-Za-z_]\w*)\s*:\s*(-?\d+(?:\.\d+)?)/g)) {
			parsed.push({ name: l[2], value: Number(l[3]), doc: clean(l[1]) })
		}
		const doc = m[1].slice(m[1].lastIndexOf("/**"))
		groups.push({ name: m[2], doc: clean(doc), levels: parsed })
	}
	return groups
}

test("weight levels as HQ reads them: the same groups, levels and values as the module, each with a non-empty comment", () => {
	const source = readFileSync(new URL("../src/Classes/Plannification/WeightLevels.ts", import.meta.url), "utf8")
	const parsed = parseLevels(source)
	// Les exports d'un module se listent par ordre alphabétique : on compare les noms triés.
	assert.deepEqual(parsed.map((group) => group.name).sort(), Object.keys(levels).sort())
	for (const group of parsed) {
		assert.ok(group.doc.length > 0, `${group.name} : commentaire de groupe vide`)
		assert.deepEqual(group.levels.map((level) => [level.name, level.value]), Object.entries(levels[group.name]), `${group.name} : lu par HQ`)
		for (const level of group.levels) assert.ok(level.doc.length > 0, `${group.name}.${level.name} : commentaire vide`)
	}
})

// Texte simple de chaque groupe et de chaque niveau, affiché par HQ (le texte technique derrière « détails ») : dernière ligne du commentaire,
// `@simple` puis une phrase de 90 caractères au plus, en français courant, sans nom de code (ni `code`, ni identifiant, ni constante).
const SIMPLE_LINE = /^\t? \* @simple (.+?)(?: \*\/)?$/
test("weight levels as HQ reads them: every group and level ends with one @simple line, plain French of 90 characters at most", () => {
	const source = readFileSync(new URL("../src/Classes/Plannification/WeightLevels.ts", import.meta.url), "utf8")
	const lines = source.split("\n")
	const written = []
	lines.forEach((line, index) => {
		if (!line.includes("* @simple")) return
		const match = SIMPLE_LINE.exec(line)
		assert.ok(match, `ligne ${index + 1} : « ${line} »`)
		// Une ligne seule, la dernière du commentaire : elle le ferme, ou la ligne suivante le ferme.
		assert.ok(line.endsWith(" */") || /^\t? \*\/$/.test(lines[index + 1]), `ligne ${index + 1} : @simple n'est pas la dernière ligne du commentaire`)
		written.push(match[1])
	})
	const docs = parseLevels(source).flatMap((group) => [[group.name, group.doc], ...group.levels.map((level) => [`${group.name}.${level.name}`, level.doc])])
	assert.equal(written.length, docs.length, "une ligne @simple par groupe et par niveau")
	for (const [name, doc] of docs) {
		const parts = doc.split(" @simple ")
		assert.equal(parts.length, 2, `${name} : une ligne @simple, après le texte technique`)
		const simple = parts[1]
		assert.ok(written.includes(simple), `${name} : @simple sur une seule ligne`)
		assert.ok(simple.length > 0 && simple.length <= 90, `${name} : ${simple.length} caractères`)
		assert.doesNotMatch(simple, /[`_]|[a-z][A-Z]|\b[A-Z]{3,}\b/, `${name} : nom de code dans « ${simple} »`)
	}
})

test("the default weights and the bulbs' keep their values", () => {
	assert.deepEqual({ ...DEFAULT_PLAN_WEIGHTS }, KASSBI)
	assert.deepEqual({ ...BULB_WEIGHTS }, BULB)
})

test("declared profiles write named levels only, one per weight, in the order of the default weights", () => {
	assert.ok(MAIN_FILES.length >= 6, MAIN_FILES.join(", "))
	for (const file of MAIN_FILES) {
		const profile = declaredProfile(file)
		assert.deepEqual(Object.keys(profile), Object.keys(DEFAULT_PLAN_WEIGHTS), file)
		for (const [key, text] of Object.entries(profile)) {
			const expected = LEVEL_NAMES[Object.keys(DEFAULT_PLAN_WEIGHTS).indexOf(key)]
			assert.match(text, new RegExp(`^${expected}\\.\\w+$`), `${file} : ${key} s'écrit ${text}, pas un niveau de ${expected}`)
		}
	}
})
