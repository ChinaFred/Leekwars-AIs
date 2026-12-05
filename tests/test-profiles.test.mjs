import assert from "node:assert/strict"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import test from "node:test"

import { getLocalAis, remotePathOf } from "../scripts/deploy/sources.mjs"
import { DEFAULT_PLAN_WEIGHTS } from "../dist/Classes/Plannification/BookObjective.js"
import * as levels from "../dist/Classes/Plannification/WeightLevels.js"
import { declaredProfile, declaredWeights } from "./helpers/declared-profile.mjs"
import { captureLines, installGlobals, makeTurnWorld } from "./helpers/turn-world.mjs"

// IA de test (`src/Tests/`) : livre de Kassbi avec un profil typé, proposées par Kassleek HQ pour les combats de test. Chaque fichier
// compile dans `dist/`, exporte `turn`, s'ouvre sur une phrase simple (affichée par HQ), écrit ses poids par niveaux nommés seulement,
// et deux profils ne sont jamais identiques.
installGlobals()
const LEVEL_NAMES = ["ATTACK", "KILL", "DEFENSE", "SHIELD", "SELF_HEAL", "ALLY_HEAL", "ALLY_BOOST", "PROGRESS", "SURVIVAL"]
const KEYS = Object.keys(DEFAULT_PLAN_WEIGHTS)
const NAMES = readdirSync(new URL("../src/Tests/", import.meta.url)).filter((name) => name.endsWith(".ts")).map((name) => name.slice(0, -3))

test("test AIs: about ten files with simple ASCII names, each compiled in dist/ and exporting turn()", async () => {
	assert.ok(NAMES.length >= 8, NAMES.join(", "))
	for (const name of NAMES) {
		assert.match(name, /^Test_[A-Za-z]+$/)
		assert.ok(existsSync(new URL(`../dist/Tests/${name}.js`, import.meta.url)), `dist/Tests/${name}.js absent`)
		const entry = await import(`../dist/Tests/${name}.js`)
		assert.equal(typeof entry.turn, "function", name)
	}
})

test("test AIs: one simple sentence first, then named levels only, one per weight, in the order of the default weights", () => {
	for (const name of NAMES) {
		const file = `src/Tests/${name}.ts`
		const lines = readFileSync(new URL(`../${file}`, import.meta.url), "utf8").split("\n")
		assert.equal(lines[0], "// @version:5.8", file)
		assert.match(lines[1], /^\/\/ file version: \d+$/, file)
		const sentence = /^\/\*\* (.+) \*\/$/.exec(lines[2])?.[1]
		assert.ok(sentence !== undefined, `${file} : ligne 3, une phrase en commentaire /** … */`)
		assert.match(sentence, /^[A-ZÀ-Ý][^`_.]*\.$/, `${file} : une seule phrase, sans nom de code`)
		const profile = declaredProfile(file)
		assert.deepEqual(Object.keys(profile), KEYS, file)
		for (const [key, text] of Object.entries(profile)) {
			const group = LEVEL_NAMES[KEYS.indexOf(key)]
			assert.match(text, new RegExp(`^${group}\\.\\w+$`), `${file} : ${key} s'écrit ${text}, pas un niveau de ${group}`)
			assert.ok(Object.hasOwn(levels[group], text.split(".")[1]), `${file} : ${text} n'existe pas`)
		}
	}
})

test("test AIs: profiles differ two by two", () => {
	const seen = new Map()
	for (const name of NAMES) {
		const key = JSON.stringify(declaredWeights(`src/Tests/${name}.ts`, levels))
		assert.ok(!seen.has(key), `${name} et ${seen.get(key)} ont le même profil`)
		seen.set(key, name)
	}
})

test("test AIs: each plays a turn of the book in a simulated world", async () => {
	for (const name of NAMES) {
		const { turn } = await import(`../dist/Tests/${name}.js`)
		makeTurnWorld({ turnNumber: 4 })
		const lines = captureLines(turn)
		assert.ok(lines.some((text) => text.includes("BOOK TURN END")), `${name} : tour du livre non terminé`)
	}
})

test("test AIs: the deployment sends the Tests folder and every test AI", () => {
	const { folders, files } = getLocalAis(new URL("../src", import.meta.url).pathname, () => {})
	assert.ok(folders.includes("Tests"))
	const remote = files.map(remotePathOf)
	for (const name of NAMES) assert.ok(remote.includes(`Tests/${name}.ts`), `Tests/${name}.ts absent du déploiement`)
})
