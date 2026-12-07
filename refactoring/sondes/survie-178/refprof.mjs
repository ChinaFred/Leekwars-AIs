// Écrit les profils de référence des tests dans une copie de dist (hors dépôt) : node refprof.mjs <repo> <dist>
import { readFileSync, writeFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const [repo, dist] = process.argv.slice(2)
const { REFERENCE_PROFILES } = await import(pathToFileURL(join(repo, "tests/helpers/reference-profiles-hooks.mjs")).href)
const LITERAL = /const leekProfile = new LeekProfile\(\{([^}]*)\}\)/
for (const file of readdirSync(join(dist, "Main"))) {
	if (!file.endsWith(".js")) continue
	const profile = REFERENCE_PROFILES[file.slice(0, -3)]
	if (profile === undefined) continue
	const path = join(dist, "Main", file)
	const source = readFileSync(path, "utf8")
	const literal = LITERAL.exec(source)
	if (literal === null) continue
	const body = Object.entries(profile).map(([key, level]) => `    ${key}: ${level}`).join(",\n")
	writeFileSync(path, source.replace(literal[1], `\n${body}\n`))
}
