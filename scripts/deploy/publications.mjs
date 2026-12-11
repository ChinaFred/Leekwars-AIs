// Versions publiées, portage de l'ancien `FightArchive.py` de Garden (read_git_state, numérotation, record_publication, prune) :
// `data/publications.json` garde le même schéma, le même ordre de champs et le même format (JSON indenté d'un espace,
// UTF-8 sans échappement, sans fin de ligne finale), car Kass'leek HQ le lit. Chaque nouvelle entrée se termine par son origine
// (`deploymentOrigin`) ; les entrées déjà écrites ne sont jamais réécrites.
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { dirname, extname, join } from "node:path"

import { compareCodePoints } from "./sources.mjs"

export const DEFAULT_RETENTION = 1000
export const PUBLICATIONS_FILE = "publications.json"
export const MAX_DIRTY_FILES = 50

/** `git -C folder ...` ; lève une erreur si git échoue ou est absent. */
export function git(folder, ...args) {
	return execFileSync("git", ["-C", folder, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 })
}

const asInt = (value) => {
	if (typeof value === "boolean") return null
	const number = Number(String(value).trim())
	return Number.isInteger(number) && String(value).trim() !== "" ? number : null
}

/** HEAD vu des sources (dernier commit qui touche ce dossier) et fichiers d'IA modifiés depuis (hors archive). */
export function readGitState(sourceFolder) {
	const state = { commit: null, committed_at: null, subject: "", message: "", dirty: true, dirty_files: [] }
	let head
	let porcelain
	try {
		head = git(sourceFolder, "log", "-1", "--format=%H%x00%ct%x00%s%x00%B", "--", ".")
		porcelain = git(sourceFolder, "status", "--porcelain=v1", "-z", "--untracked-files=all", "--", ".")
	} catch {
		return state
	}
	const fields = head.split("\0")
	if (fields.length < 4) return state
	const [commit, committedAt, subject] = fields
	const message = fields.slice(3).join("\0")
	const entries = porcelain.split("\0")
	const paths = []
	for (let index = 0; index < entries.length; index++) {
		const entry = entries[index]
		if (!entry) continue
		paths.push(entry.slice(3))
		if (/[RC]/.test(entry.slice(0, 2))) paths.push(entries[++index])
	}
	const dirtyFiles = paths.filter((path) => path !== undefined && [".ts", ".leek"].includes(extname(path).toLowerCase())
		&& !path.replace(/\\/g, "/").split("/").includes("_oldLeekScript"))
	return {
		commit: commit.trim(),
		committed_at: asInt(committedAt),
		subject: subject.trim(),
		message: message.trim(),
		dirty: dirtyFiles.length > 0,
		dirty_files: dirtyFiles.slice(0, MAX_DIRTY_FILES),
	}
}

/** Vrai si le message a une ligne « Stratégie: » d'au moins 3 caractères. */
export function messageHasStrategySection(message) {
	return String(message ?? "").split(/\r\n|\r|\n/).some((line) => {
		const at = line.indexOf(":")
		if (at < 0) return false
		const label = line.slice(0, at).trim().toLowerCase()
		return (label === "stratégie" || label === "strategie") && line.slice(at + 1).trim().length >= 3
	})
}

/** Empreinte stable des paires (chemin distant, empreinte du contenu) d'un déploiement. */
export function hashSources(fileHashes) {
	const sorted = [...fileHashes].sort(([pathA, hashA], [pathB, hashB]) => compareCodePoints(pathA, pathB) || compareCodePoints(hashA, hashB))
	const digest = createHash("sha256")
	for (const [path, hash] of sorted) digest.update(`${path}:${hash}\n`, "utf8")
	return digest.digest("hex")
}

export function buildVersionId(gitState, sourceHash) {
	const commit = gitState.commit
	if (!commit) return `nogit-${sourceHash.slice(0, 6)}`
	const short = commit.slice(0, 7)
	return gitState.dirty ? `${short}-dirty-${sourceHash.slice(0, 6)}` : short
}

function readJson(path, fallback) {
	try {
		return JSON.parse(readFileSync(path, "utf8"))
	} catch (error) {
		if (error.code === "ENOENT") return fallback
		throw error
	}
}

/** Même rendu que `json.dump(..., ensure_ascii=False, indent=1)` de Python. */
export function serializePublications(publications) {
	return JSON.stringify(publications, null, 1)
}

function writeJson(path, payload) {
	mkdirSync(dirname(path), { recursive: true })
	const temporary = `${path}.tmp`
	writeFileSync(temporary, serializePublications(payload), "utf8")
	renameSync(temporary, path)
}

/** Publications triées par date (tri stable, comme `sorted` de Python). */
export function loadPublications(dataDir) {
	const publications = readJson(join(dataDir, PUBLICATIONS_FILE), [])
	return [...publications].sort((a, b) => a.published_at - b.published_at)
}

/**
 * Fichiers de réglage (chemins relatifs à `src/`) : profils des livres, répliques, IA de test, fichier de version. Une publication qui
 * ne change qu'eux garde le numéro de logique de la précédente et prend un build (46.1, 46.2…) : HQ compte ses combats avec la logique.
 */
export const TUNING_FILES = [/^Main\/[^/]+_Book\.ts$/, /^Toolbox\/Speeches\.ts$/, /^Tests\//, /^DEPLOYED(\.[a-z]+)?$/i]

/** Vrai pour un fichier de réglage (`TUNING_FILES`), chemin relatif à `src/` (un préfixe `src/` est accepté). */
export const isTuningFile = (path) => {
	const relative = String(path).replace(/\\/g, "/").replace(/^src\//, "")
	return TUNING_FILES.some((pattern) => pattern.test(relative))
}

const buildOf = (record) => (Number.isInteger(record.build) && record.build > 0 ? record.build : 0)

/** `46` ou `46.1` (build) ; null sans numéro. */
export const versionLabel = (version) =>
	version && Number.isInteger(version.number) ? (version.build > 0 ? `${version.number}.${version.build}` : String(version.number)) : null

/** Fichiers de `src/` (relatifs à ce dossier) changés entre deux commits, ou null si git échoue. */
export function changedSourceFiles(sourceFolder, from, to) {
	try {
		return git(sourceFolder, "diff", "--name-only", "--relative", from, to, "--", ".").split("\n").map((line) => line.trim()).filter(Boolean)
	} catch {
		return null
	}
}

/**
 * Version d'un commit publié, `{number, build}` : celle déjà donnée à ce commit sur n'importe quel compte ; sinon, si `changedSince(commit
 * de la dernière publication)` ne rend que des fichiers de réglage (`isTuningFile`), le numéro de la dernière publication et le build suivant
 * de ce numéro ; sinon un numéro de plus que le plus grand jamais donné (`former_number` compris : un numéro rangé avec un autre n'est pas
 * redonné), build 0. `changedSince` rend null si les fichiers sont inconnus : nouveau numéro. Null sans commit.
 */
export function nextVersion(publications, commit, changedSince = () => null) {
	if (!commit) return null
	for (const record of publications) {
		if (record.commit === commit && Number.isInteger(record.number)) return { number: record.number, build: buildOf(record) }
	}
	const numbered = publications.filter((record) => Number.isInteger(record.number))
	const used = numbered.flatMap((record) => [record.number, ...(Number.isInteger(record.former_number) ? [record.former_number] : [])])
	const last = numbered.filter((record) => record.commit).at(-1)
	if (last) {
		const files = changedSince(last.commit)
		if (Array.isArray(files) && files.every(isTuningFile)) {
			const builds = numbered.filter((record) => record.number === last.number).map(buildOf)
			return { number: last.number, build: Math.max(0, ...builds) + 1 }
		}
	}
	return { number: (used.length ? Math.max(...used) : 0) + 1, build: 0 }
}

/** Numéro de logique de `nextVersion` (sans le build). */
export function nextVersionNumber(publications, commit, changedSince) {
	return nextVersion(publications, commit, changedSince)?.number ?? null
}

/** Version `{number, build}` déjà enregistrée pour ce commit, sinon null. */
export function recordedVersion(dataDir, commit) {
	if (!commit) return null
	for (const record of loadPublications(dataDir)) {
		if (record.commit === commit && Number.isInteger(record.number)) return { number: record.number, build: buildOf(record) }
	}
	return null
}

/** Numéro de logique déjà enregistré pour ce commit, sinon null. */
export function versionNumber(dataDir, commit) {
	return recordedVersion(dataDir, commit)?.number ?? null
}

/** Numéros de tickets d'une liste « 12, 34 » (entrée `tickets` du workflow) ; les éléments illisibles sont ignorés. */
export function parseTickets(text) {
	const numbers = String(text ?? "").split(/[\s,;]+/).map((part) => part.replace(/^#/, "")).filter((part) => /^\d+$/.test(part)).map(Number)
	return [...new Set(numbers)].filter((number) => number > 0)
}

/**
 * Origine d'un déploiement, ajoutée à la fin de chaque publication : `origin` (« ticket », « workflow » ou « local »), puis, sous GitHub
 * Actions seulement, `actor`, `run_id`, `tag` (si le workflow vient d'un tag `leek-*` poussé), `head_commit` (commit de tête déployé et
 * contrôlé ; `commit` reste le dernier commit qui touche src/) et `tickets` (origine « ticket »). Un champ inconnu est omis.
 * Variables : GITHUB_ACTIONS, GITHUB_ACTOR, GITHUB_RUN_ID, GITHUB_REF_TYPE, GITHUB_REF_NAME, GITHUB_SHA, DEPLOY_TICKETS (entrée `tickets`).
 */
export function deploymentOrigin(environ = process.env) {
	if (environ.GITHUB_ACTIONS !== "true") return { origin: "local" }
	const tickets = parseTickets(environ.DEPLOY_TICKETS)
	const text = (name) => String(environ[name] ?? "").trim() || null
	const origin = { origin: tickets.length ? "ticket" : "workflow" }
	if (text("GITHUB_ACTOR")) origin.actor = text("GITHUB_ACTOR")
	const runId = asInt(environ.GITHUB_RUN_ID ?? "")
	if (runId !== null) origin.run_id = runId
	if (environ.GITHUB_REF_TYPE === "tag" && text("GITHUB_REF_NAME")) origin.tag = text("GITHUB_REF_NAME")
	if (/^[0-9a-f]{40}$/i.test(text("GITHUB_SHA") ?? "")) origin.head_commit = text("GITHUB_SHA").toLowerCase()
	if (tickets.length) origin.tickets = tickets
	return origin
}

const iso = (epoch) => new Date(epoch * 1000).toISOString().replace(/\.\d{3}Z$/, "Z")

/**
 * Construit l'enregistrement d'une publication ; null si la dernière publication du compte a déjà cette version. `changedSince` : fichiers de
 * `src/` changés depuis un commit (`nextVersion`).
 */
export function buildPublication(publications, account, gitState, sourceHash, changes, now, origin = deploymentOrigin({}), changedSince = () => null) {
	const publishedAt = Math.trunc(now)
	const versionId = buildVersionId(gitState, sourceHash)
	const previous = publications.filter((record) => record.account === account)
	if (previous.length && previous.at(-1).id === versionId) return null
	const version = nextVersion(publications, gitState.commit, changedSince)
	return {
		id: versionId,
		number: version?.number ?? null,
		build: version?.build ?? 0,
		account,
		published_at: publishedAt,
		published_at_iso: iso(publishedAt),
		commit: gitState.commit ?? null,
		committed_at: gitState.committed_at ?? null,
		subject: gitState.subject ?? "",
		message: gitState.message ?? "",
		has_strategy_section: messageHasStrategySection(gitState.message ?? ""),
		dirty: Boolean(gitState.dirty),
		dirty_files: gitState.dirty_files ?? [],
		changes,
		...origin,
	}
}

/** Enregistre un PUSH. Retourne l'enregistrement, ou null si la version n'a pas changé. */
export function recordPublication(dataDir, account, gitState, sourceHash, changes, { now = Date.now() / 1000, retention = DEFAULT_RETENTION, environ = {}, changedSince } = {}) {
	const publications = loadPublications(dataDir)
	const record = buildPublication(publications, account, gitState, sourceHash, changes, now, deploymentOrigin(environ), changedSince)
	if (!record) return null
	publications.push(record)
	writeJson(join(dataDir, PUBLICATIONS_FILE), publications)
	prune(dataDir, retention)
	return record
}

const publicationKey = (record) => JSON.stringify([record.account, record.id, record.published_at])

/**
 * Fusion pour l'enregistrement sur la branche par défaut (workflow « Déploiement Leek Wars ») : les entrées de `ours` (fichier après le
 * déploiement) absentes de `before` (fichier repris avant) sont ajoutées à `base` (fichier actuel de la branche), sans doublon ; les entrées
 * de `base`, y compris celles ajoutées entre-temps par un autre run, sont gardées telles quelles. Tri stable par date.
 */
export function mergePublications(base, before, ours) {
	const known = new Set([...before, ...base].map(publicationKey))
	const added = ours.filter((record) => !known.has(publicationKey(record)))
	return { publications: [...base, ...added].sort((a, b) => a.published_at - b.published_at), added: added.length }
}

/**
 * `mergePublications` sur des fichiers (absent : liste vide) ; s'il y a des entrées nouvelles, écrit `target` (un `publications.json`) au format
 * de HQ puis applique la rétention. Rend le nombre d'entrées ajoutées.
 */
export function mergePublicationFiles(beforePath, oursPath, target, retention = DEFAULT_RETENTION) {
	const { publications, added } = mergePublications(readJson(target, []), readJson(beforePath, []), readJson(oursPath, []))
	if (added === 0) return 0
	writeJson(target, publications)
	prune(dirname(target), retention)
	return added
}

/** Garde les `retention` dernières publications de chaque compte. */
export function prune(dataDir, retention = DEFAULT_RETENTION) {
	const keep = Math.max(1, Math.trunc(retention))
	const publications = loadPublications(dataDir)
	const dropped = new Set()
	for (const account of new Set(publications.map((record) => record.account))) {
		const mine = publications.filter((record) => record.account === account)
		for (const record of mine.slice(0, Math.max(0, mine.length - keep))) dropped.add(record)
	}
	if (dropped.size) writeJson(join(dataDir, PUBLICATIONS_FILE), publications.filter((record) => !dropped.has(record)))
	return { publications: dropped.size }
}
