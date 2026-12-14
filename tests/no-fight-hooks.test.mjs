import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"

// Hooks du jeu (`beforeFight`, `afterFight`) retirés depuis les versions 49 et 50. Cause lue dans le moteur officiel et reproduite en
// local : dès que le nom d'un hook apparaît dans l'entrée OU dans n'importe quel fichier du compte (`sourceMentionsIdentifier`, même
// en commentaire), le moteur charge toute l'IA DANS le hook, sous l'horloge de 5 s et sans opérations pour payer ce chargement ;
// l'IA est alors coupée (`too_much_ops`) ou neutralisée pour tout le combat. Aucun fichier déployé ne doit donc nommer un hook, et un
// fichier retiré du dépôt doit aussi être supprimé du site (déploiement avec la case « supprimer »).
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
// Essai minimal du 14 décembre 2026 (demande de l'éleveur) : `Hook/hooks.ts` définit les deux hooks (un registre chacun) et les sept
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

test("essai minimal : les hooks écrivent un registre et des lignes de mise au point, sans import, et chaque entrée les réexporte", () => {
	const hooks = readFileSync(join(SRC, "Hook/hooks.ts"), "utf8")
	assert.ok(!/^import /m.test(hooks), "Hook/hooks.ts ne doit rien importer")
	assert.match(hooks, /export function beforeFight\(\): void \{\n\ttrace\("beforeFight start"\)\n\tRegisters\.set\("Before", "Ok"\)\n\ttrace\("beforeFight end"\)\n\}/)
	assert.match(hooks, /export function afterFight\(\): void \{\n\ttrace\("afterFight start"\)\n\tRegisters\.set\("After", "ok"\)\n\ttrace\("afterFight end"\)\n\}/)
	assert.match(hooks, /^trace\("module loaded"\)$/m)
	const books = readdirSync(join(SRC, "Main")).filter((name) => name.endsWith("_Book.ts"))
	assert.ok(books.length >= 7)
	for (const name of books) {
		assert.ok(readFileSync(join(SRC, "Main", name), "utf8").includes('export { afterFight, beforeFight } from "../Hook/hooks.js"'), `${name} doit réexporter les hooks`)
	}
})
