// Sources locales à déployer, portage de `get_local_ais` et `normalize_ai_path` (ancien `Garden.py`, retiré) :
// fichiers `.leek` et `.ts` (extension sans casse) de tout `src/`, sauf `src/_oldLeekScript/` (archive) ; tous les dossiers,
// même vides ; UTF-8 (BOM gardé), sinon Windows-1252 ; fins de ligne ramenées à LF (le fichier local n'est pas réécrit).
// Le fichier de version `src/DEPLOYED.ts` (valeur locale « non déployée ») n'est pas une source ordinaire : il est rendu à part
// (`release`), et le site ne reçoit que le contenu écrit par `release.mjs`, avec la vraie version.
//
// Bibliothèques compilées (14 décembre 2026) : les `.ts` des dossiers `COMPILED_FOLDERS` partent sur le site en JavaScript (`.js`),
// traduits ici par TypeScript (`transpileModule`, options de `tsconfig.json`). Raison, mesurée sur le moteur officiel : le serveur
// traduit le TypeScript à chaque chargement à froid (~150 fichiers, 1,8 Mo) ; avec un hook d'avant-combat, cette traduction tombe
// sous l'horloge de 5 s et l'IA est éteinte pour tout le combat (55826501, 55826700). Un `.js` est lu tel quel. Les entrées
// (`Main/`), les IA de test (`Tests/`), `Hook/` et le fichier de version restent en `.ts` : HQ, les tickets et les assignations les
// désignent par ce nom, et leurs imports (`../Brain/X.js`) trouvent le `.js` réel.
import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, extname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"

export const SUPPORTED_EXTENSIONS = new Set([".leek", ".ts"])
export const ARCHIVED_SOURCE_FOLDER = "_oldLeekScript"
export const RELEASE_FILE = "DEPLOYED.ts"
/** Dossiers de premier niveau dont les `.ts` sont envoyés compilés en `.js` (les bibliothèques : tout le poids de l'IA). */
// La liste vit dans `compilation.json` : HQ la lit dans le commit qu'il déploie lui-même, pour compiler les mêmes dossiers.
export const COMPILED_FOLDERS = new Set(JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "compilation.json"), "utf8")).dossiers)

let compilerOptions = null
/** Options de `tsconfig.json` du dépôt (cible, modules), lues une fois : le JavaScript envoyé suit celui des tests (`dist/`). */
function tsOptions() {
	if (compilerOptions === null) {
		const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
		const config = ts.readConfigFile(join(root, "tsconfig.json"), ts.sys.readFile)
		if (config.error) throw new Error(`tsconfig.json: ${ts.flattenDiagnosticMessageText(config.error.messageText, "\n")}`)
		const parsed = ts.convertCompilerOptionsFromJson(config.config?.compilerOptions ?? {}, root)
		compilerOptions = { ...parsed.options, noEmit: false, sourceMap: false, declaration: false }
	}
	return compilerOptions
}

/** JavaScript d'un fichier TypeScript (fichier par fichier, comme le serveur) ; une erreur de syntaxe arrête le déploiement. */
export function compileSource(content, displayPath) {
	const out = ts.transpileModule(content, { compilerOptions: tsOptions(), fileName: displayPath, reportDiagnostics: true })
	const error = out.diagnostics?.find((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)
	if (error) throw new Error(`${displayPath}: ${ts.flattenDiagnosticMessageText(error.messageText, "\n")}`)
	const js = out.outputText.replace(/\r\n/g, "\n")
	// L'en-tête (`// @version`, `// file version`) disparaît quand il précède un `import type` effacé : on le remet.
	const header = content.replace(/\r\n/g, "\n").match(/^(?:\/\/[^\n]*\n)+/)?.[0] ?? ""
	return header && !js.startsWith(header.split("\n")[0]) ? header + js : js
}

/** Vrai si ce `.ts` part compilé : sous un dossier de `COMPILED_FOLDERS`. */
export const isCompiled = (relativeDir, extension) => extension === ".ts" && COMPILED_FOLDERS.has(String(relativeDir).split("/")[0])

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
 * local (racine) est rendu à part dans `release` (null s'il n'existe pas), jamais dans `files`. `compile` (défaut vrai) : les `.ts` des
 * `COMPILED_FOLDERS` sont rendus en JavaScript, extension `.js`.
 * @returns {{ folders: string[], files: { relativePath: string, name: string, extension: string, content: string, hash: string }[], release: object | null }}
 */
export function getLocalAis(rootFolder, log = console.log, { compile = true } = {}) {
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
				const text = decodeSource(readFileSync(full), relative, log).replace(/\r\n/g, "\n").replace(/\r/g, "\n")
				const compiled = compile && isCompiled(relativeDir, extension)
				const content = compiled ? compileSource(text, relative) : text
				files.push({
					relativePath: relativeDir,
					name: entry.name.slice(0, entry.name.length - extname(entry.name).length),
					extension: compiled ? ".js" : extension,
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

/** Chemin distant d'un fichier : `.leek` retiré, `.ts` et `.js` gardés (en minuscules) car ils désignent le langage. */
export function remotePathOf(file) {
	const remoteName = file.extension === ".ts" || file.extension === ".js" ? `${file.name}${file.extension}` : file.name
	return [file.relativePath, remoteName].filter(Boolean).join("/")
}

export const depth = (path) => path.split("/").length - 1

/** Ordre de Python (points de code), indépendant des paires de substitution UTF-16. */
export function compareCodePoints(a, b) {
	return Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"))
}
