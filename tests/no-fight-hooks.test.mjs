import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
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
// combat (55755635, Poireautecteur : codes 101 puis 113 dès le chargement, aucun tour joué). Plus aucune exception.
test("aucun fichier déployé ne nomme un hook du jeu", () => {
	const files = sources(SRC)
	assert.ok(files.length >= 100)
	for (const path of files) {
		assert.ok(!/\b(beforeFight|afterFight)\b/.test(readFileSync(path, "utf8")), `${path} ne doit nommer ni beforeFight ni afterFight`)
	}
})
