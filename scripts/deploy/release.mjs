// `DEPLOYED.ts`, écrit à la racine des IA du site à chaque déploiement, portage de l'ancien `ReleaseFile.py` de Garden (même contenu) :
// commentaires (version, date et origine du déploiement, ligne `Stratégie:`) et la constante `DEPLOYED_VERSION` lue par l'IA.
// Au mieux : un échec est signalé et ne fait jamais échouer le déploiement.
import { git, readGitState, versionNumber } from "./publications.mjs"

export const RELEASE_FILE = "DEPLOYED.ts"
const DEFAULT_BRANCHES = ["master", "main"]
const STRATEGY_LINE = /^Strat[eé]gie[ \t]*:[ \t]*(.+)$/im
const VERSION_LINE = /^Version[ \t]*:[ \t]*(.+)$/im

/** Vrai pour le fichier de version à la racine, quelle que soit la casse ou l'extension donnée à la main (`deployed.ts`, `DEPLOYED`…). */
export function isReleaseFile(path) {
	const name = String(path).replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").toLowerCase()
	return name === RELEASE_FILE.toLowerCase() || name === RELEASE_FILE.replace(/\.[^.]*$/, "").toLowerCase()
}

function gitLines(folder, ...args) {
	try {
		return git(folder, ...args).split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
	} catch {
		return []
	}
}

/** HEAD du dépôt (pas seulement des sources). */
export function readHead(folder) {
	try {
		const output = git(folder, "log", "-1", "--format=%H%x00%s%x00%B")
		const fields = output.split("\0")
		if (fields.length < 3) throw new Error("format")
		return { commit: fields[0].trim(), subject: fields[1].trim(), message: fields.slice(2).join("\0").trim() }
	} catch {
		return { commit: null, subject: "", message: "" }
	}
}

/** Branche du commit déployé ; HEAD détaché (tag de la CI) : les branches distantes qui le contiennent, branche par défaut d'abord. */
export function readBranch(folder, environ = process.env) {
	if (environ.GITHUB_REF_TYPE === "branch" && environ.GITHUB_REF_NAME) return environ.GITHUB_REF_NAME
	const current = gitLines(folder, "rev-parse", "--abbrev-ref", "HEAD")
	if (current.length && current[0] !== "HEAD") return current[0]
	const branches = []
	for (let name of gitLines(folder, "branch", "-r", "--contains", "HEAD", "--format=%(refname:short)")) {
		name = name.includes("/") ? name.slice(name.indexOf("/") + 1) : name
		if (name !== "HEAD" && !branches.includes(name)) branches.push(name)
	}
	const rank = (name) => (DEFAULT_BRANCHES.includes(name) ? 0 : 1)
	branches.sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0))
	return branches.join(", ") || "inconnue (HEAD détaché)"
}

export function readTag(folder, environ = process.env) {
	if (environ.GITHUB_REF_TYPE === "tag" && environ.GITHUB_REF_NAME) return environ.GITHUB_REF_NAME
	return gitLines(folder, "tag", "--points-at", "HEAD").join(", ")
}

/** `3 (5b353d5) — <ligne Version:>` (sinon le sujet) ; le commit seul avant la numérotation ; null sans commit. */
export function describeVersion(sourceState, number = null) {
	const commit = sourceState.commit
	if (!commit) return null
	const written = VERSION_LINE.exec(sourceState.message || "")
	const text = written ? written[1].trim() : sourceState.subject ?? ""
	const label = Number.isInteger(number) ? `${number} (${commit.slice(0, 7)})` : commit.slice(0, 7)
	return `${label} — ${text}`.replace(/^[ —]+|[ —]+$/g, "")
}

const squash = (text) => text.split(/\s+/).filter(Boolean).join(" ")

function utcStamp(epochSeconds) {
	const date = new Date(epochSeconds * 1000)
	const pad = (value) => String(value).padStart(2, "0")
	return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`
}

/** JSON d'une chaîne sans échappement des non-ASCII, comme `json.dumps(..., ensure_ascii=False)`. */
const jsonString = (text) => JSON.stringify(text)

/** Contenu du fichier : uniquement des commentaires et la constante, rien d'exécutable d'autre. */
export function buildContent(sourceState, branch, tag, { now = Date.now() / 1000, number = null } = {}) {
	const strategy = STRATEGY_LINE.exec(sourceState.message || "")
	const origin = (branch || "branche inconnue") + (tag ? `, tag ${tag}` : "")
	const lines = [
		"Généré par LWGarden à chaque PUSH : ne pas modifier. Seule la constante DEPLOYED_VERSION est lue par l'IA.",
		"",
		`Version : ${describeVersion(sourceState, number) || "inconnue (git indisponible)"}`,
		`Déployée le : ${utcStamp(now)} depuis ${origin}`,
		`Stratégie : ${strategy ? strategy[1].trim() : "non renseignée"}`,
	]
	if (sourceState.dirty) {
		lines.push(`ATTENTION : sources modifiées localement, différentes de ce commit : ${(sourceState.dirty_files ?? []).join(", ") || "?"}`)
	}
	const body = lines.map((line) => `// ${squash(line)}`.trimEnd()).join("\n")
	const version = describeVersion(sourceState, number) || "inconnue"
	return `// @version:5.8\n${body}\nexport const DEPLOYED_VERSION = ${jsonString(squash(version))}\n`
}

/** Ce que `publish` écrirait : contenu et numéro de version. */
export function releaseOf(sourceFolder, dataFolder, environ, now) {
	const sourceState = readGitState(sourceFolder)
	const number = dataFolder ? versionNumber(dataFolder, sourceState.commit) : null
	const branch = readBranch(sourceFolder, environ)
	return { content: buildContent(sourceState, branch, readTag(sourceFolder, environ), { now, number }), number, branch }
}

/** Écrit le fichier de version sur le compte connecté. Retourne false (avec un avertissement) en cas d'échec. */
export async function publishRelease(api, sourceFolder, { environ = process.env, now, dataFolder, log = console.log } = {}) {
	const head = readHead(sourceFolder)
	const { content, branch } = releaseOf(sourceFolder, dataFolder, environ, now)
	try {
		const tree = await api.getAiTree()
		const files = tree !== null && typeof tree === "object" ? tree.files : null
		if (!Array.isArray(files)) throw new Error("could not read the remote AI tree")
		let path = files.map((ai) => String(ai?.path ?? "")).find(isReleaseFile)?.replace(/^\/+|\/+$/g, "")
		if (path === undefined) {
			const created = await api.createAi("", RELEASE_FILE, 4)
			if (!created.ok) {
				throw new Error(`could not create it (${created.text}); create an AI named ${RELEASE_FILE} at the root of the Leek Wars editor once, the deployment will then keep it up to date`)
			}
			path = String(created.body?.path || RELEASE_FILE).replace(/^\/+|\/+$/g, "")
		}
		const written = await api.writeAi(path, content)
		if (!written.ok) throw new Error(`could not write it (${written.text})`)
	} catch (error) {
		log(`Warning: release file ${RELEASE_FILE} not updated: ${error.message}`)
		if (environ.GITHUB_ACTIONS === "true") log(`::warning title=${RELEASE_FILE}::not updated on Leek Wars: ${error.message}`)
		return false
	}
	log(`Release file ${RELEASE_FILE} updated: ${(head.commit || "unknown").slice(0, 12)} on ${branch}`)
	return true
}
