import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..")

/**
 * Profil du poireau déclaré dans un fichier de `src/Main/` (`const leekProfile = new LeekProfile({ ... })`), tel qu'il s'écrit :
 * `{ poids: "NIVEAU.nom" }` pour un niveau nommé (`WeightLevels.ts`), `{ poids: "1.25" }` pour un nombre nu. null si introuvable.
 */
export function declaredProfile(file) {
	const literal = /const leekProfile = new LeekProfile\(\{([^}]*)\}\)/.exec(readFileSync(join(root, file), "utf8"))?.[1]
	if (literal === undefined) return null
	return Object.fromEntries([...literal.matchAll(/(\w+):\s*([\w.]+)/g)].map(([, key, value]) => [key, value]))
}

/** Valeurs d'un profil déclaré : chaque niveau `NIVEAU.nom` lu dans `levels` (le module `WeightLevels.js`), un nombre nu tel quel. */
export function declaredWeights(file, levels) {
	const profile = declaredProfile(file)
	if (profile === null) return null
	return Object.fromEntries(Object.entries(profile).map(([key, text]) => {
		const level = /^([A-Z_]+)\.(\w+)$/.exec(text)
		return [key, level === null ? Number(text) : levels[level[1]]?.[level[2]]]
	}))
}
