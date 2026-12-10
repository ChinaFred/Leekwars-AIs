// Construction de la table de compatibilité (`data/compatibilite.json`, lue par Kass'leek HQ) à partir de trois sources :
//   - le catalogue figé du jeu (`catalogue.mjs`) : types d'effet et objets ;
//   - la sonde (`sonde.mjs`) : ce que le code compilé de l'IA exploite, objet par objet ;
//   - la déclaration (`declaration.mjs`) : niveau et explication là où la sonde ne peut pas trancher seule.
// Toute divergence entre la sonde, le code source et la déclaration est une erreur : la table n'est pas écrite.
import { readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"

import { VOIES } from "./sonde.mjs"

export const SCHEMA = 1
export const NIVEAUX = ["joue", "partiel", "ignore"]
const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src")

/**
 * Sonde chaque objet du catalogue (`items`, forme `catalogue.itemsOf`) : par type d'effet porté, les objets où il est exploité (`oui`), ceux
 * où il ne l'est pas (`non`), les voies des objets où il l'est, et s'il n'est porté qu'en passif ; les objets sans aucune voie (`exclus`).
 */
export function observe(items, sonde) {
	const effets = new Map()
	const exclus = []
	for (const item of items) {
		const result = sonde(item)
		const ref = { type: item.kind, id: item.id, nom: item.name }
		if (result.voies.length === 0) exclus.push({ ...ref, effets: [...result.effets.keys()] })
		const actifs = new Set(item.features.map((feature) => feature.type))
		for (const [type, exploite] of result.effets) {
			let entry = effets.get(type)
			if (entry === undefined) effets.set(type, entry = { oui: [], non: [], voies: new Set(), passif: true })
			;(exploite ? entry.oui : entry.non).push(ref)
			if (exploite) for (const voie of result.voies) entry.voies.add(voie)
			if (actifs.has(type)) entry.passif = false
		}
	}
	return { effets, exclus }
}

/** Fichiers `.ts` de l'IA active (`src/`, sans l'archive `_oldLeekScript`). */
function sourceFiles(dir = SRC) {
	const files = []
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.name === "_oldLeekScript") continue
		const path = join(dir, entry.name)
		if (entry.isDirectory()) files.push(...sourceFiles(path))
		else if (entry.name.endsWith(".ts")) files.push(path)
	}
	return files
}

/**
 * Types d'effet que le code source de l'IA nomme (identifiant → fichiers) : `Effect.X` (nom officiel `EFFECT_X`), constantes `…_ID = n`
 * et lignes de la table des effets de caractéristique (`[n, line(`, `StatEffects.ts`). Lecture textuelle, sans compiler.
 */
export function referencedEffects(effectNames, files = sourceFiles()) {
	const byName = new Map(Object.entries(effectNames).map(([id, name]) => [name, Number(id)]))
	const found = new Map()
	const add = (id, file) => {
		if (!(id in effectNames)) return
		const list = found.get(id) ?? found.set(id, []).get(id)
		const name = relative(join(SRC, ".."), file).replaceAll("\\", "/")
		if (!list.includes(name)) list.push(name)
	}
	for (const file of files) {
		const text = readFileSync(file, "utf8")
		for (const [, name] of text.matchAll(/\bEffect\.([A-Z][A-Z_]*)\b/g)) {
			const id = byName.get(`EFFECT_${name}`)
			if (id !== undefined) add(id, file)
		}
		for (const [, value] of text.matchAll(/\b[A-Z][A-Z_]*_ID\s*=\s*(\d+)\b/g)) add(Number(value), file)
		for (const [, value] of text.matchAll(/\[(\d+),\s*line\(/g)) add(Number(value), file)
	}
	return found
}

const byName = (a, b) => a.nom.localeCompare(b.nom) || a.id - b.id

/**
 * Table (forme du contrat, `schema` 1) et erreurs de cohérence. Niveau d'un effet :
 *   - exploité sur aucun objet qui le porte : `ignore` ;
 *   - exploité sur tous : `joue` (la déclaration peut le baisser à `partiel`, avec `detail`) ;
 *   - exploité sur certains seulement : la déclaration est OBLIGATOIRE, `joue` ou `partiel`, avec `detail`, et `sauf` doit nommer
 *     exactement les objets où il ne l'est pas.
 * Un effet `ignore` que le code source nomme (`referenced`) doit avoir un `detail` déclaré (où et pourquoi il est lu sans être joué).
 */
export function buildTable({ effectNames, observation, declaration, referenced, notes }) {
	const errors = []
	const effets = []
	for (const id of [...observation.effets.keys()].sort((a, b) => a - b)) {
		const seen = observation.effets.get(id)
		const nom = effectNames[id] ?? `EFFECT_${id}`
		const declared = declaration[id]
		const sauf = seen.non.map((ref) => ref.nom).sort()
		const auto = seen.oui.length === 0 ? "ignore" : seen.non.length === 0 ? "joue" : "mixte"
		const where = `${nom} (${id})`
		let niveau = auto === "mixte" ? "partiel" : auto
		if (declared === undefined) {
			if (auto === "mixte") {
				errors.push(`${where} : exploité sur ${seen.oui.map((ref) => ref.nom).join(", ")} mais pas sur ${sauf.join(", ")} : à déclarer (niveau, sauf, detail)`)
			}
		} else if (!NIVEAUX.includes(declared.niveau)) {
			errors.push(`${where} : niveau déclaré inconnu « ${declared.niveau} »`)
		} else if (auto === "ignore" && declared.niveau !== "ignore") {
			errors.push(`${where} : déclaré « ${declared.niveau} », mais le code ne l'exploite sur aucun objet`)
		} else if (auto !== "ignore" && declared.niveau === "ignore") {
			errors.push(`${where} : déclaré « ignore », mais le code l'exploite (${seen.oui.map((ref) => ref.nom).join(", ")})`)
		} else {
			const declaredSauf = [...(declared.sauf ?? [])].sort()
			if (auto !== "ignore" && JSON.stringify(declaredSauf) !== JSON.stringify(sauf)) {
				errors.push(`${where} : exceptions déclarées [${declaredSauf.join(", ")}] ≠ objets où le code ne l'exploite pas [${sauf.join(", ")}]`)
			}
			if ((auto === "mixte" || declared.niveau === "partiel") && !declared.detail) errors.push(`${where} : « detail » requis`)
			niveau = declared.niveau
		}
		if (niveau === "ignore" && referenced.has(id) && !declared?.detail) {
			errors.push(`${where} : nommé par le code (${referenced.get(id).join(", ")}) mais exploité sur aucun objet : « detail » à déclarer`)
		}
		const entry = { id, nom, niveau }
		if (declared?.detail) entry.detail = declared.detail
		const voies = VOIES.filter((voie) => seen.voies.has(voie))
		if (voies.length > 0) entry.voies = voies
		if (niveau !== "ignore" && seen.non.length > 0) entry.nonExploiteSur = [...seen.non].sort(byName)
		if (seen.passif) entry.passif = true
		effets.push(entry)
	}
	for (const id of Object.keys(declaration).map(Number)) {
		if (!observation.effets.has(id)) errors.push(`déclaration de l'effet ${id} : aucun objet du catalogue ne le porte`)
	}
	const niveauOf = new Map(effets.map((entry) => [entry.id, entry]))
	const objetsExclus = observation.exclus.map((item) => {
		const parts = item.effets.map((type) => {
			const effet = niveauOf.get(type)
			return `${effet.nom} (${effet.niveau === "ignore" ? "ignoré" : "non exploité sur cet objet"})`
		})
		return { type: item.type, id: item.id, nom: item.nom, raison: `Aucune voie de lancer : ${parts.join(", ")}.` }
	}).sort((a, b) => a.type.localeCompare(b.type) || a.id - b.id)
	return { table: { schema: SCHEMA, effets, objetsExclus, notes: [...notes] }, errors }
}

/** Texte du fichier suivi (stable : aucune date, ordre fixe). */
export const tableText = (table) => `${JSON.stringify(table, null, "\t")}\n`
