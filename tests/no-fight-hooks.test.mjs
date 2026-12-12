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

// Exception à l'essai (12 décembre, sur demande de l'éleveur) : l'entrée légère `Entry/Kassbi.ts`, sans import statique
// (`tests/light-entries.test.mjs`), ce qui suppose TOUS les poireaux assignés à leur entrée légère (`scripts/deploy/assignations.json`).
const HOOK_ENTRIES = new Set([join(SRC, "Entry", "Kassbi.ts")])

test("aucun fichier déployé ne nomme un hook du jeu, hors l'entrée légère de Kassbi", () => {
	const files = sources(SRC).filter((path) => !HOOK_ENTRIES.has(path))
	assert.ok(files.length >= 100)
	for (const path of files) {
		assert.ok(!/\b(beforeFight|afterFight)\b/.test(readFileSync(path, "utf8")), `${path} ne doit nommer ni beforeFight ni afterFight`)
	}
})
