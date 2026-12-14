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
// combat (55755635, Poireautecteur : codes 101 puis 113 dès le chargement, aucun tour joué).
// Essai minimal du 14 décembre 2026 (demande de l'éleveur, versions 79 à 82) : `Hook/hooks.ts` et un réexport par entrée. 6 combats,
// 2 perdus sans jouer (55826501 AIcoleek, 55826700 Kassbi : erreurs 101 puis 113 avant le tour 1, aucune ligne `[Hook]`, 0 opération).
// Décision de l'éleveur : désactiver sans supprimer. Le code reste dans `Hook/hooks.ts` sous un autre nom (suffixe `Off`) ; un commentaire
// qui nommerait un hook suffirait à relancer le chargement d'avant-combat de toutes les IA du compte.
const HOOK = /\b(beforeFight|afterFight)\b/

test("aucun fichier déployé ne nomme un hook du jeu, commentaires compris", () => {
	const files = sources(SRC)
	assert.ok(files.length >= 100)
	for (const path of files) {
		assert.ok(!HOOK.test(readFileSync(path, "utf8")), `${path} ne doit nommer ni beforeFight ni afterFight`)
	}
})

test("hooks désactivés : le code est gardé sous un autre nom, sans import, et aucune entrée ne le réexporte", () => {
	const hooks = readFileSync(join(SRC, "Hook/hooks.ts"), "utf8")
	assert.ok(!/^import /m.test(hooks), "Hook/hooks.ts ne doit rien importer")
	assert.match(hooks, /export function beforeFightOff\(\): void \{/)
	assert.match(hooks, /export function afterFightOff\(\): void \{/)
	for (const name of readdirSync(join(SRC, "Main"))) {
		assert.ok(!readFileSync(join(SRC, "Main", name), "utf8").includes("Hook/hooks.js"), `${name} ne doit plus importer les hooks`)
	}
})
