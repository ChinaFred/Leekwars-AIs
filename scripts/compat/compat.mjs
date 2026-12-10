// Table de compatibilité armes et puces de l'IA, lue par Kass'leek HQ sur GitHub (`data/compatibilite.json`, suivi par Git).
//
//     npm run compat                 build, puis réécrit data/compatibilite.json
//     npm run compat -- --check      build, puis échoue si le fichier suivi n'est pas à jour (ou si la déclaration diverge du code)
//     npm run compat -- --refresh    relit d'abord le catalogue du jeu sur l'API publique (session cloud : NODE_USE_ENV_PROXY=1)
//
// Sources : catalogue figé du jeu (`catalogue-du-jeu.json`), code compilé de l'IA (`dist/`, sondé par `sonde.mjs`), code source (types
// d'effet nommés) et déclaration à la main (`declaration.mjs`), vérifiée contre les deux.
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { itemsOf, readCatalogue, refreshCatalogue } from "./catalogue.mjs"
import { DECLARATION, NOTES } from "./declaration.mjs"
import { loadSonde } from "./sonde.mjs"
import { buildTable, observe, referencedEffects, tableText } from "./table.mjs"

export const TABLE_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "data", "compatibilite.json")

/** Ce que lit la table : noms des effets, sonde de chaque objet du catalogue figé (code compilé), types d'effet nommés par le source. */
export async function observeAll(catalogue = readCatalogue()) {
	const { sonde } = await loadSonde(catalogue.effets)
	return { effectNames: catalogue.effets, observation: observe(itemsOf(catalogue), sonde), referenced: referencedEffects(catalogue.effets) }
}

/** Table et erreurs ; `declaration` et `notes` remplaçables (tests de divergence). */
export async function generate({ observed, declaration = DECLARATION, notes = NOTES } = {}) {
	return buildTable({ ...(observed ?? await observeAll()), declaration, notes })
}

async function main(args) {
	if (args.includes("--refresh")) await refreshCatalogue()
	const { table, errors } = await generate()
	if (errors.length > 0) {
		console.error(`Table de compatibilité : la déclaration (scripts/compat/declaration.mjs) diverge du code.\n- ${errors.join("\n- ")}`)
		return 1
	}
	const text = tableText(table)
	if (args.includes("--check")) {
		if (!existsSync(TABLE_FILE) || readFileSync(TABLE_FILE, "utf8") !== text) {
			console.error("data/compatibilite.json n'est pas à jour : lancer `npm run compat` et le commiter.")
			return 1
		}
		console.log("data/compatibilite.json est à jour.")
		return 0
	}
	writeFileSync(TABLE_FILE, text)
	const count = (niveau) => table.effets.filter((effet) => effet.niveau === niveau).length
	console.log(`data/compatibilite.json : ${table.effets.length} effets (${count("joue")} joue, ${count("partiel")} partiel, ${count("ignore")} ignore), ${table.objetsExclus.length} objets exclus.`)
	return 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = await main(process.argv.slice(2))
