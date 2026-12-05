// Copie locale des combats depuis l'export de Kass'leek HQ (HQ les archive toutes les 2 h), dans la disposition lue par le
// résumé (summary.mjs) et les bancs (portage de `HqCopy.py`, ancien LWGarden).
//
//     npm run fights:copy                                 tous les combats de HQ avec journal, seulement ceux qui manquent
//     npm run fights:copy -- --since 2026-12-04           combats depuis cette date (UTC) ou cette seconde
//     npm run fights:copy -- --ids 55375825,55375826      ces combats
//     npm run fights:copy -- --to <dossier>               un autre dossier (défaut : KASSBI_FIGHTS, sinon data/hq-fights)
//
// La copie n'est jamais commitée (data/hq-fights/ est ignoré par Git). GET seulement. Le jeton est injecté par le proxy de la
// session (Node : NODE_USE_ENV_PROXY=1) : l'en-tête envoyé est un substitut, aucun jeton n'est lu, affiché ni écrit.
//
// Écarts entre l'export et la copie, mesurés sur le combat 55375825 : logs[farmer] est le logs.json entier de la copie (un niveau
// de plus), meta liste farmer_ids et accounts et date fetched_at en ISO, fight est lu plus tard (talent, vues). Le numéro de
// version de l'export est faux depuis la version 9 : la version d'un combat se lit dans son journal (`Version : N`).
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

import { asInt, DATA_FOLDER, fightFolderIn, fightsFolder, isObject, MAX_ERROR_EXCERPT, readJson, redactSecrets, writeFightFiles } from "./archive.mjs"

export const EXPORT_URL = "https://leekwars-ais-prod.web.app/api/export"
/** Combats demandés par requête (demandé par HQ : lots de 5). */
export const BATCH = 5
/** Reprises d'une requête en échec (réseau, HTTP), à 1, 2 puis 4 s ; ensuite la copie s'arrête, ce qui est écrit reste. */
export const RETRIES = 3
export const REQUEST_TIMEOUT_MS = 120_000

/** Dossier lu par les bancs et le résumé : KASSBI_FIGHTS si posée, sinon data/hq-fights. */
export const targetFolder = (environ = process.env) => fightsFolder(DATA_FOLDER, environ)

/** Seconde epoch de `--since` : un entier, ou une date ISO (UTC sans décalage). */
export function parseSince(value) {
	const text = String(value).trim()
	if (/^\d+$/.test(text)) return Number.parseInt(text, 10)
	let iso = text.replace(" ", "T")
	if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) iso += "T00:00:00"
	const offset = /([+-])(\d{2}):?(\d{2})?$/.exec(iso.slice(10))
	if (offset) iso = iso.slice(0, iso.length - offset[0].length) + `${offset[1]}${offset[2]}:${offset[3] ?? "00"}`
	else if (!/Z$/i.test(iso)) iso += "Z"
	const ms = /^\d{4}-\d{2}-\d{2}T\d{2}(:\d{2}){0,2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/i.test(iso) ? Date.parse(iso) : Number.NaN
	if (Number.isNaN(ms)) throw new Error(`Invalid isoformat string: '${text}'`)
	return Math.floor(ms / 1000)
}

/** fetched_at de la copie (secondes) depuis la date ISO de l'export ; un nombre est gardé. */
function epoch(value) {
	if (typeof value === "number") return asInt(value)
	try {
		return parseSince(value === null || value === undefined ? "None" : String(value))
	} catch {
		return null
	}
}

/**
 * [{farmer, account, fight, logs, meta}] d'une entrée de l'export, une par compte avec journal, `primary` d'abord : la première
 * copie va sous <id>, les suivantes sous <id>--<farmer>. Un combat sans journal donne [].
 */
export function archiveCopies(entry, primary = null) {
	const meta = isObject(entry.meta) ? entry.meta : {}
	const logs = isObject(entry.logs) ? entry.logs : {}
	const fight = entry.fight
	if (meta.logs_status !== "ok" || !isObject(fight)) return []
	const farmerIds = Array.isArray(meta.farmer_ids) ? meta.farmer_ids : []
	const names = Array.isArray(meta.accounts) ? meta.accounts : []
	const accounts = farmerIds.slice(0, names.length).map((farmer, index) => [farmer, names[index]])
	accounts.sort((a, b) => Number(asInt(a[0]) !== primary) - Number(asInt(b[0]) !== primary))
	// Combat de test : marque posée par HQ dans l'export, ou contexte 0 du combat (hors classement, contre des robots).
	const isTest = entry.test === true || meta.test === true || asInt(fight.context) === 0
	const copies = []
	for (const [rawFarmer, account] of accounts) {
		const farmer = asInt(rawFarmer)
		const journal = logs[String(farmer)]
		if (farmer === null || !isObject(journal)) continue
		copies.push({
			farmer, account, fight, logs: journal,
			meta: {
				fight_id: asInt("id" in entry ? entry.id : meta.fight_id),
				date: asInt("date" in meta ? meta.date : fight.date),
				account,
				farmer_id: farmer,
				fetched_at: epoch(meta.fetched_at),
				logs_status: "ok",
				...(isTest ? { test: true } : {}),
			},
		})
	}
	return copies
}

function hasCopy(folder, fightId, farmerId) {
	for (const name of [String(fightId), `${fightId}--${farmerId}`]) {
		const meta = readJson(join(folder, name, "meta.json"), null)
		if (isObject(meta) && asInt(meta.farmer_id) === farmerId && meta.logs_status === "ok") return true
	}
	return false
}

const errorText = (error) => {
	const cause = error?.cause?.message ? ` (${error.cause.message})` : ""
	return `${error?.message ?? error}${cause}`
}

/** Réponse de l'export, reprise RETRIES fois ; null si tous les essais ont échoué. */
async function get(exporter, params, sleep, log) {
	for (let attempt = 0; attempt <= RETRIES; attempt++) {
		try {
			return await exporter(params)
		} catch (error) {
			log(`HQ : ${error?.name ?? "Error"} (${redactSecrets(errorText(error)).slice(0, MAX_ERROR_EXCERPT)}), essai ${attempt + 1}/${RETRIES + 1}`)
			if (attempt < RETRIES) await sleep(2 ** attempt)
		}
	}
	return null
}

const truthy = (value) => Array.isArray(value) ? value.length > 0 : isObject(value) ? Object.keys(value).length > 0 : Boolean(value)

/**
 * Copie dans `folder` les combats de l'export qui y manquent. `exporter(params)` est un GET de l'export.
 * Comptes par copie de compte : `copied` écrites, `present` déjà là ; par combat : `without_logs` sautés (pas encore de journal),
 * `absent` ids que HQ n'a pas. `interrupted` : une requête a échoué après ses reprises (relancer : seul ce qui manque est demandé).
 */
export async function pull(exporter, folder, { since = null, ids = null, sleep = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000)), log = () => {} } = {}) {
	folder = resolve(folder)
	const stats = { listed: 0, selected: 0, copied: 0, present: 0, without_logs: 0, absent: [], truncated: false, interrupted: false }
	// Liste par pages : HQ rend `next` quand une page est pleine, à repasser en `after` (pagination de l'export, 4 décembre 2026).
	const entries = new Map()
	let params = { list: "1" }
	for (;;) {
		const listing = await get(exporter, params, sleep, log)
		if (!isObject(listing) || !Array.isArray(listing.fights)) {
			stats.interrupted = true
			return stats
		}
		stats.truncated = stats.truncated || truthy(listing.truncated)
		for (const entry of listing.fights) if (isObject(entry)) entries.set(asInt(entry.id), entry)
		const following = listing.next
		if (following === null || following === undefined || following === "" || String(following) === params.after) break
		params = { list: "1", after: String(following) }
	}
	stats.listed = entries.size
	let selected
	if (ids !== null) {
		stats.absent = ids.filter((id) => !entries.has(id))
		selected = ids.filter((id) => entries.has(id)).map((id) => entries.get(id))
	} else {
		selected = [...entries.keys()].filter((id) => id !== null).sort((a, b) => a - b).map((id) => entries.get(id))
	}
	if (since !== null) selected = selected.filter((entry) => (asInt(entry.date) || 0) >= since)
	stats.selected = selected.length
	const farmers = new Map()
	for (const entry of entries.values()) for (const farmer of Array.isArray(entry.logsFarmers) ? entry.logsFarmers : []) farmers.set(farmer, (farmers.get(farmer) ?? 0) + 1)
	let primary = null
	let best = 0
	for (const [farmer, count] of farmers) if (count > best) [primary, best] = [farmer, count]

	const wanted = []
	for (const entry of selected) {
		const fightId = asInt(entry.id)
		const listed = (Array.isArray(entry.logsFarmers) ? entry.logsFarmers : []).map(asInt)
		if (!listed.length) {
			stats.without_logs++
			continue
		}
		const present = listed.filter((farmer) => hasCopy(folder, fightId, farmer)).length
		stats.present += present
		if (present < listed.length) wanted.push(fightId)
	}

	for (let start = 0; start < wanted.length; start += BATCH) {
		const batch = wanted.slice(start, start + BATCH)
		const answer = await get(exporter, { fights: batch.join(",") }, sleep, log)
		if (!isObject(answer) || !Array.isArray(answer.fights)) {
			stats.interrupted = true
			break
		}
		const returned = new Map(answer.fights.filter(isObject).map((entry) => [asInt(entry.id), entry]))
		for (const fightId of batch) {
			if (!returned.has(fightId)) {
				stats.absent.push(fightId)
				continue
			}
			const copies = archiveCopies(returned.get(fightId), primary)
			if (!copies.length) stats.without_logs++
			for (const { farmer, account, fight, logs, meta } of copies) {
				if (hasCopy(folder, fightId, farmer)) continue
				writeFightFiles(fightFolderIn(folder, fightId, farmer, account), fight, logs, meta)
				stats.copied++
			}
		}
		log(`HQ : ${Math.min(start + BATCH, wanted.length)}/${wanted.length} combats lus`)
	}
	return stats
}

/** Extrait court du corps d'une réponse en échec (jamais les en-têtes), identifiants masqués avant la coupe. */
function errorExcerpt(body) {
	let payload = body
	try {
		payload = JSON.parse(body)
	} catch {
		// texte brut
	}
	if (payload === null || payload === "") return ""
	return redactSecrets(typeof payload === "string" ? payload : JSON.stringify(payload)).slice(0, MAX_ERROR_EXCERPT)
}

/** GET de l'export par le proxy de la session, qui injecte le jeton à la place du substitut. */
export function httpExport(timeout = REQUEST_TIMEOUT_MS) {
	return async (params) => {
		const url = `${EXPORT_URL}?${new URLSearchParams(params)}`
		const response = await fetch(url, { headers: { Authorization: "Bearer proxy-injected" }, signal: AbortSignal.timeout(timeout) })
		const body = await response.text()
		if (response.status !== 200) throw new Error(`HTTP ${response.status}: ${errorExcerpt(body)}`)
		return JSON.parse(body)
	}
}

const USAGE = "usage: copy.mjs [-h] [--since SINCE] [--ids IDS] [--to TO]"

/** Options de la ligne de commande ; lève une erreur d'usage. */
export function parseArguments(argv) {
	const options = { since: null, ids: null, to: null, help: false }
	for (let index = 0; index < argv.length; index++) {
		const [flag, inline] = argv[index].startsWith("--") && argv[index].includes("=") ? argv[index].split(/=(.*)/s) : [argv[index], undefined]
		if (flag === "-h" || flag === "--help") {
			options.help = true
			continue
		}
		if (!["--since", "--ids", "--to"].includes(flag)) throw new Error(`unrecognized arguments: ${argv[index]}`)
		const value = inline ?? argv[++index]
		if (value === undefined) throw new Error(`argument ${flag}: expected one argument`)
		if (flag === "--since") {
			try {
				options.since = parseSince(value)
			} catch {
				throw new Error(`argument --since: invalid parse_since value: '${value}'`)
			}
		} else if (flag === "--ids") {
			const parts = value.split(",").filter((part) => part.trim())
			if (parts.some((part) => !/^\s*[+-]?\d+\s*$/.test(part))) throw new Error(`argument --ids: invalid <lambda> value: '${value}'`)
			options.ids = parts.map((part) => Number.parseInt(part, 10))
		} else {
			options.to = value
		}
	}
	return options
}

export async function main(argv = process.argv.slice(2), { exporter = httpExport(), log = console.log } = {}) {
	let options
	try {
		options = parseArguments(argv)
	} catch (error) {
		console.error(`${USAGE}\ncopy.mjs: error: ${error.message}`)
		return 2
	}
	if (options.help) {
		log(`${USAGE}\n\nCopie locale des combats depuis l'export de Kass'leek HQ.\n\n  --since  combats depuis cette date (UTC) ou cette seconde\n  --ids    seulement ces combats : a,b,c\n  --to     dossier de la copie (défaut : KASSBI_FIGHTS, sinon data/hq-fights)`)
		return 0
	}
	const folder = options.to ? resolve(options.to) : targetFolder()
	const stats = await pull(exporter, folder, { since: options.since, ids: options.ids, log })
	log(`${stats.listed} combats dans HQ, ${stats.selected} retenus : ${stats.copied} copies écrites, ${stats.present} déjà là, ${stats.without_logs} combats sans journal (sautés).`)
	if (stats.absent.length) log(`Absents de HQ : ${stats.absent.join(", ")}`)
	if (stats.truncated) log("Attention : la liste de HQ est tronquée (truncated) : des combats manquent.")
	if (stats.interrupted) log("Copie interrompue (erreur réseau) : relancer, seul ce qui manque sera demandé.")
	log(`Copie : ${folder}${folder === targetFolder() ? "" : ` (à lire avec KASSBI_FIGHTS=${folder})`}`)
	return stats.interrupted ? 1 : 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exitCode = await main()
