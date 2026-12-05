// Lecture et écriture de la copie locale des combats (portage de `FightArchive.py`, ancien LWGarden). Disposition, sous `data/` :
//     publications.json              une entrée par déploiement (scripts/deploy/), suivi par Git, lu par HQ
//     resume.md                      résumé par version (summary.mjs), généré, non suivi
//     hq-fights/<id>/fight.json      combat complet (fight/get)
//     hq-fights/<id>/logs.json       logs de debug de nos poireaux (fight/get-logs)
//     hq-fights/<id>/meta.json       date, compte, état des logs ; écrit en dernier
//     hq-fights/<id>--<farmer>/      copie d'un autre de nos comptes pour le même combat
// KASSBI_FIGHTS, si posée, remplace hq-fights/ par un autre dossier de même disposition (non suivi par Git).
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..")
export const DATA_FOLDER = join(ROOT, "data")
export const FIGHTS_FOLDER = "hq-fights"
export const UNKNOWN_VERSION = "unknown-version"
export const MAX_ERROR_EXCERPT = 200

export const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value)

/** Entier comme `int()` de Python (nombre tronqué, texte d'entier), sinon null ; un booléen donne null. */
export function asInt(value) {
	if (typeof value === "number") return Number.isFinite(value) ? Math.trunc(value) : null
	if (typeof value === "string" && /^\s*[+-]?\d+\s*$/.test(value)) return Number.parseInt(value, 10)
	return null
}

/** JSON d'un fichier, `fallback` s'il n'existe pas (ou si son dossier est un fichier) ; un JSON invalide lève une erreur. */
export function readJson(path, fallback) {
	try {
		return JSON.parse(readFileSync(path, "utf8"))
	} catch (error) {
		if (error?.code === "ENOENT" || error?.code === "ENOTDIR") return fallback
		throw error
	}
}

/** Écrit un JSON indenté d'un espace, sans échappement des accents, par un fichier temporaire (comme `json.dump(indent=1)`). */
export function writeJson(path, payload) {
	mkdirSync(dirname(path), { recursive: true })
	const temporary = `${path}.tmp`
	writeFileSync(temporary, JSON.stringify(payload, null, 1), "utf8")
	renameSync(temporary, path)
}

/** Dossier des combats copiés de HQ : KASSBI_FIGHTS si posée, sinon <data>/hq-fights. */
export function fightsFolder(dataDir, environ = process.env) {
	const chosen = String(environ.KASSBI_FIGHTS ?? "").trim()
	return chosen ? resolve(chosen) : join(dataDir, FIGHTS_FOLDER)
}

const isFile = (path) => existsSync(path)

/** Dossier de la copie d'un compte : <id>, ou <id>--<farmer> quand <id> tient la copie d'un autre compte. */
export function fightFolderIn(fightsRoot, fightId, farmerId, account) {
	const root = join(fightsRoot, String(asInt(fightId)))
	if (farmerId === null || farmerId === undefined) {
		const meta = readJson(join(root, "meta.json"), null)
		if (isObject(meta) && meta.account === account) return root
		throw new Error(`Fight archive has no farmer id: ${root}`)
	}
	const farmer = asInt(farmerId)
	const alternate = `${root}--${farmer}`
	for (const folder of [root, alternate]) {
		const meta = readJson(join(folder, "meta.json"), null)
		if (isObject(meta) && meta.account === account && [null, farmer].includes(asInt(meta.farmer_id))) return folder
	}
	if (!isFile(root)) return root
	if (!isFile(join(root, "meta.json"))) return root
	if (isFile(join(alternate, "meta.json"))) throw new Error(`Fight archive belongs to a different account: ${alternate}`)
	return alternate
}

/** meta.json de chaque copie d'un dossier de combats, dans l'ordre des noms de dossier. */
export function listArchivedFightsIn(root) {
	if (!existsSync(root) || !statSync(root).isDirectory()) return []
	const archived = []
	for (const name of readdirSync(root).sort()) {
		const meta = readJson(join(root, name, "meta.json"), null)
		if (isObject(meta) && "fight_id" in meta) archived.push(meta)
	}
	return archived
}

export const listArchivedFights = (dataDir, environ = process.env) => listArchivedFightsIn(fightsFolder(dataDir, environ))

/** Les trois fichiers d'une copie ; meta.json en dernier, pour qu'une coupure laisse la copie incomplète (recopiée). */
export function writeFightFiles(folder, fight, logs, meta) {
	writeJson(join(folder, "fight.json"), fight)
	writeJson(join(folder, "logs.json"), logs)
	writeJson(join(folder, "meta.json"), meta)
}

/** win, loss ou draw pour l'éleveur ; null si on ne peut pas le dire. */
export function fightOutcome(fight, farmerId) {
	const farmer = asInt(farmerId)
	if (farmer === null) return null
	let mine = null
	for (const side of [1, 2]) {
		const farmers = fight[`farmers${side}`]
		const ids = new Set(isObject(farmers) ? Object.keys(farmers).map(asInt) : [])
		ids.add(asInt(fight[`farmer${side}`]))
		if (mine === null && ids.has(farmer)) mine = side
	}
	const winner = asInt(fight.winner)
	if (mine === null || winner === null) return null
	if (winner === 0) return "draw"
	return winner === mine ? "win" : "loss"
}

/** Dernière publication du compte qui ne soit pas postérieure au combat. */
export function versionForFight(publications, account, fightDate) {
	let selected = null
	for (const record of [...publications].sort((a, b) => a.published_at - b.published_at)) {
		if (record.account === account && record.published_at <= fightDate) selected = record
	}
	return selected
}

const SECRET_PATTERNS = [
	[/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]"],
	[/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, "[redacted-jwt]"],
	// clé: valeur / clé=valeur pour les clés d'identifiants (JSON ou formulaire)
	[/(["']?(?:password|passwd|pwd|token|api[_-]?key|secret|authorization)["']?\s*[:=]\s*)("[^"]*"|'[^']*'|(?:(?:Bearer|Basic|Token)\s+)?[^\s,;&}\]]+)/gi, '$1"[redacted]"'],
]

/** Masque les jetons Bearer, les JWT et les paires clé/valeur d'identifiants d'un texte. */
export function redactSecrets(text) {
	let result = String(text)
	for (const [pattern, replacement] of SECRET_PATTERNS) result = result.replace(pattern, replacement)
	return result
}
