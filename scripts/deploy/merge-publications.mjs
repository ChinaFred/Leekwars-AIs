// Enregistrement de la publication sur la branche par défaut (workflow « Déploiement Leek Wars ») : ajoute au `publications.json` actuel de la
// branche les entrées écrites par ce déploiement, sans écraser celles ajoutées entre-temps (`mergePublications`).
//   node scripts/deploy/merge-publications.mjs <fichier avant le déploiement> <fichier après le déploiement> <data/publications.json>
import { mergePublicationFiles } from "./publications.mjs"

const [before, ours, target] = process.argv.slice(2)
if (!before || !ours || !target) {
	console.error("Usage : node scripts/deploy/merge-publications.mjs <avant> <après> <data/publications.json>")
	process.exit(2)
}
console.log(`${mergePublicationFiles(before, ours, target)} publication(s) ajoutée(s) à ${target}.`)
