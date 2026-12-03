import assert from "node:assert/strict"
import { readdirSync, statSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

// Fiches 134 et 216 : les fichiers actifs de src/ sont découpés en modules de 50 Ko au plus ; ce test garde la limite (50 000 octets).
// Un nouveau fichier est permis (CLAUDE.md) quand il clarifie la structure.
const LIMIT = 50000
// Repli gelé : corrections de bug seulement, jamais découpé (59,7 Ko au 3 décembre 2026).
const FROZEN = new Set(["src/Classes/Plannification/TacticalPlanner.ts"])

const root = join(dirname(fileURLToPath(import.meta.url)), "..")

function sourcesOf(dir) {
	const files = []
	for (const name of readdirSync(dir)) {
		const path = join(dir, name)
		if (statSync(path).isDirectory()) files.push(...sourcesOf(path))
		else if (name.endsWith(".ts")) files.push(path)
	}
	return files
}

test("aucun fichier actif de src/ ne dépasse 50 000 octets (repli gelé excepté)", () => {
	const over = sourcesOf(join(root, "src"))
		.map((path) => relative(root, path).split("\\").join("/"))
		.filter((file) => !file.startsWith("src/_oldLeekScript/") && !FROZEN.has(file))
		.map((file) => ({ file, size: statSync(join(root, file)).size }))
		.filter(({ size }) => size > LIMIT)
	assert.deepEqual(over, [], `à découper : ${over.map(({ file, size }) => `${file} (${size} o)`).join(", ")}`)
})

test("le repli gelé exempté existe encore (sinon retirer l'exception)", () => {
	for (const file of FROZEN) assert.ok(statSync(join(root, file)).isFile(), file)
})
