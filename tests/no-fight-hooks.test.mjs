import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"

// Hooks du jeu (`beforeFight`, `afterFight`). Dès que le nom d'un hook apparaît dans l'entrée OU dans n'importe quel fichier du compte
// (`sourceMentionsIdentifier`, même en commentaire), le moteur charge toute l'IA avant le combat, sous l'horloge de 5 s. Seuls le
// fichier des hooks et les entrées peuvent donc les nommer, et un fichier retiré du dépôt doit aussi être supprimé du site.
const SRC = fileURLToPath(new URL("../src/", import.meta.url))

function sources(dir) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name)
		if (entry.isDirectory()) return entry.name === "_oldLeekScript" ? [] : sources(path)
		return entry.name.endsWith(".ts") ? [path] : []
	})
}

// Second retrait (version 57) : le hook des entrées légères `Entry/<Nom>.ts` (versions 55 et 56) a encore coupé une IA pour tout un
// combat (55755635, Poireautecteur : codes 101 puis 113 dès le chargement, aucun tour joué).
// Essai minimal du 14 décembre 2026 (versions 79 à 82) : 6 combats, 2 perdus sans jouer (55826501, 55826700). Cause mesurée sur le
// moteur officiel : la traduction du TypeScript par le serveur, à froid, sous l'horloge de 5 s du chargement d'avant-combat.
// Rallumés depuis que le déploiement envoie les bibliothèques en JavaScript compilé : `Hook/hooks.ts` définit les deux hooks et les
// entrées `Main/<Nom>_Book.ts` les réexportent, car le moteur ne cherche un hook que sur l'entrée. Nulle part ailleurs.
const ALLOWED = /^(Hook\/hooks|Main\/[A-Za-z]+_Book)\.ts$/
const HOOK = /\b(beforeFight|afterFight)\b/

test("seuls le fichier des hooks et les entrées des poireaux nomment un hook du jeu", () => {
	const files = sources(SRC)
	assert.ok(files.length >= 100)
	for (const path of files) {
		if (ALLOWED.test(relative(SRC, path).replaceAll("\\", "/"))) continue
		assert.ok(!HOOK.test(readFileSync(path, "utf8")), `${path} ne doit nommer ni beforeFight ni afterFight`)
	}
})

test("hooks : lignes de mise au point, bilan après le combat, plus de registre d'essai, sans import, réexportés par chaque entrée", () => {
	const hooks = readFileSync(join(SRC, "Hook/hooks.ts"), "utf8")
	assert.deepEqual(hooks.match(/^import .*$/gm), ['import { closeFight } from "../Brain/FightRecord.js"'], "Hook/hooks.ts n'importe que le bilan de fin de combat")
	assert.match(hooks, /export function beforeFight\(\): void \{\n\ttrace\("before start"\)\n\ttrace\("before end"\)\n\}/)
	assert.match(hooks, /export function afterFight\(\): void \{\n\ttrace\("after start"\)\n\tcloseFight\(\)\n\ttrace\("after end"\)\n\}/)
	assert.match(hooks, /^trace\("module loaded"\)$/m)
	assert.ok(!hooks.includes("Registers"), "les registres d'essai Before et After restent retirés (demande de l'éleveur, 15 décembre)")
	const books = readdirSync(join(SRC, "Main")).filter((name) => name.endsWith("_Book.ts"))
	assert.ok(books.length >= 7)
	for (const name of books) {
		assert.ok(readFileSync(join(SRC, "Main", name), "utf8").includes('export { afterFight, beforeFight } from "../Hook/hooks.js"'), `${name} doit réexporter les hooks`)
	}
})

test("hooks actifs : les bibliothèques partent compilées, jamais en TypeScript", async () => {
	const { COMPILED_FOLDERS } = await import("../scripts/deploy/sources.mjs")
	for (const folder of ["Brain", "Classes", "Team", "Toolbox"]) assert.ok(COMPILED_FOLDERS.has(folder), `${folder} doit partir en JavaScript`)
})
