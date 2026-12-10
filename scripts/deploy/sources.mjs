// Sources locales à déployer, portage de `get_local_ais` et `normalize_ai_path` (ancien `Garden.py`, retiré) :
// fichiers `.leek` et `.ts` (extension sans casse) de tout `src/`, sauf `src/_oldLeekScript/` (archive) ; tous les dossiers,
// même vides ; UTF-8 (BOM gardé), sinon Windows-1252 ; fins de ligne ramenées à LF (le fichier local n'est pas réécrit).
// Le fichier de version `src/DEPLOYED.ts` (valeur locale « non déployée ») n'est pas une source ordinaire : il est rendu à part
// (`release`), et le site ne reçoit que le contenu écrit par `release.mjs`, avec la vraie version.
import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { extname, join, resolve } from "node:path"

export const SUPPORTED_EXTENSIONS = new Set([".leek", ".ts"])
export const ARCHIVED_SOURCE_FOLDER = "_oldLeekScript"
export const RELEASE_FILE = "DEPLOYED.ts"

/** Vrai pour le fichier de version à la racine, quelle que soit la casse ou l'extension donnée à la main (`deployed.ts`, `DEPLOYED`…). */
export function isReleaseFile(path) {
	const name = String(path).replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").toLowerCase()
	return name === RELEASE_FILE.toLowerCase() || name === RELEASE_FILE.replace(/\.[^.]*$/, "").toLowerCase()
}

const sha512 = (text) => createHash("sha512").update(text, "utf8").digest("hex")
// Octets que Python refuse en cp1252 (non définis) : le déploiement échoue plutôt que d'envoyer un caractère de contrôle.
const CP1252_UNDEFINED = new Set([0x81, 0x8d, 0x8f, 0x90, 0x9d])

/** Chemin relatif à la racine des IA du site, validé : ni vide, ni `.`, ni `..`, `\` ramené à `/`. */
export function normalizeAiPath(path) {
	const normalized = String(path).replace(/\\/g, "/").replace(/^\/+|\/+$/g, "")
	const parts = normalized.split("/")
	if (!normalized || parts.some((part) => part === "" || part === "." || part === "..")) {
		throw new Error(`Invalid AI path: ${path}`)
	}
	return parts.join("/")
}

export function decodeSource(bytes, displayPath, log = console.log) {
	try {
		return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)
	} catch {
		const bad = bytes.findIndex((byte) => CP1252_UNDEFINED.has(byte))
		if (bad >= 0) throw new Error(`${displayPath}: neither UTF-8 nor Windows-1252 (byte 0x${bytes[bad].toString(16)} at ${bad})`)
		log(`Info: ${displayPath} uses Windows-1252; decoding for API upload.`)
		return new TextDecoder("windows-1252").decode(bytes)
	}
}

/**
 * Dossiers et fichiers d'IA sous `rootFolder`, triés (dossiers par profondeur puis chemin, fichiers par chemin) ; le fichier de version
 * local (racine) est rendu à part dans `release` (null s'il n'existe pas), jamais dans `files`.
 * @returns {{ folders: string[], files: { relativePath: string, name: string, extension: string, content: string, hash: string }[], release: object | null }}
 */
export function getLocalAis(rootFolder, log = console.log) {
	const root = resolve(rootFolder)
	if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`AI source folder does not exist: ${root}`)
	const folders = []
	const files = []
	const walk = (dir, relativeDir) => {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const full = join(dir, entry.name)
			const relative = relativeDir ? `${relativeDir}/${entry.name}` : entry.name
			// Comme os.walk : un lien vers un dossier est listé comme dossier mais pas parcouru ; un lien vers un fichier est lu.
			const isLink = entry.isSymbolicLink()
			let isDir = entry.isDirectory()
			let isFile = entry.isFile()
			if (isLink) {
				try {
					const target = statSync(full)
					isDir = target.isDirectory()
					isFile = target.isFile()
				} catch {
					continue
				}
			}
			if (isDir) {
				if (!relativeDir && entry.name === ARCHIVED_SOURCE_FOLDER) continue
				folders.push(relative)
				if (!isLink) walk(full, relative)
			} else if (isFile) {
				const extension = extname(entry.name).toLowerCase()
				if (!SUPPORTED_EXTENSIONS.has(extension)) continue
				const content = decodeSource(readFileSync(full), relative, log).replace(/\r\n/g, "\n").replace(/\r/g, "\n")
				files.push({
					relativePath: relativeDir,
					name: entry.name.slice(0, entry.name.length - extname(entry.name).length),
					extension,
					content,
					hash: sha512(content),
				})
			}
		}
	}
	walk(root, "")
	const release = files.find((file) => isReleaseFile(remotePathOf(file))) ?? null
	if (release) files.splice(files.indexOf(release), 1)
	folders.sort((a, b) => depth(a) - depth(b) || compareCodePoints(a, b))
	files.sort((a, b) => compareCodePoints(remotePathOf(a), remotePathOf(b)))
	return { folders, files, release }
}

/** Chemin distant d'un fichier : `.leek` retiré, `.ts` gardé (en minuscules) car il désigne le langage. */
export function remotePathOf(file) {
	const remoteName = file.extension === ".ts" ? `${file.name}.ts` : file.name
	return [file.relativePath, remoteName].filter(Boolean).join("/")
}

export const depth = (path) => path.split("/").length - 1

/** Ordre de Python (points de code), indépendant des paires de substitution UTF-16. */
export function compareCodePoints(a, b) {
	return Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"))
}
