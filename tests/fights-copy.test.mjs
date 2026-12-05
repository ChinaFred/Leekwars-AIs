import assert from "node:assert/strict"
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, join, resolve } from "node:path"
import test from "node:test"

import { fightsFolder, listArchivedFightsIn, redactSecrets } from "../scripts/fights/archive.mjs"
import { archiveCopies, BATCH, parseArguments, parseSince, pull, RETRIES, targetFolder } from "../scripts/fights/copy.mjs"

// Copie des combats depuis l'export de HQ (`scripts/fights/copy.mjs`, portage de `HqCopy.py`) sur des réponses figées : aucun réseau.

const KASSBI = 98285
const KASSBINETTE = 17875

/** logs.json de la copie pour un éleveur : {farmer: {index d'action: [[entité, type, texte]]}}. */
const journal = (farmer, text) => ({ [String(farmer)]: { 1: [[0, 1, text]] } })

/** Une entrée de `?fights=` : logs[farmer] est le logs.json entier de la copie (un niveau de plus). */
function hqFight(fightId, farmers, accounts, logs, status = "ok", fetchedAt = "2026-12-04T17:51:37.465Z") {
	return {
		id: fightId,
		fight: { id: fightId, date: 1796404845, status: 2, winner: 1, views: 2, data: { leeks: [], actions: [[0]] } },
		logs,
		meta: { fight_id: fightId, date: 1796404845, farmer_ids: farmers, accounts, fetched_at: fetchedAt, logs_status: status },
		version: { number: 8, commit: "a428f29", title: "wrong since version 9" },
	}
}

const FIGHTS = {
	10: hqFight(10, [KASSBI], ["Kassbi"], { [KASSBI]: journal(KASSBI, "Version : 9 (38834d2)") }),
	// Deux de nos comptes dans un combat : HQ liste Kassbinette d'abord, la copie range le compte principal sous <id>.
	11: hqFight(11, [KASSBINETTE, KASSBI], ["Kassbinette", "Kassbi"], { [KASSBINETTE]: journal(KASSBINETTE, "bulb"), [KASSBI]: journal(KASSBI, "book") }),
	// Lu sans journal (combat récent) : sauté et compté, rien n'est écrit.
	12: hqFight(12, [], [], {}, "absent"),
}
const LISTING = { truncated: false, fights: [
	{ id: 10, date: 1796404845, type: 0, context: 2, logsFarmers: [KASSBI], version: null },
	{ id: 11, date: 1796404900, type: 0, context: 2, logsFarmers: [KASSBINETTE, KASSBI], version: null },
	{ id: 12, date: 1796405000, type: 0, context: 2, logsFarmers: [KASSBI], version: null },
	{ id: 13, date: 1796405100, type: 1, context: 2, logsFarmers: [], version: null },
] }

/** GET de l'export : `?list=1`, puis `?fights=a,b` (5 au plus). Les `failures` premières requêtes échouent (réseau). */
function fakeExport(failures = 0) {
	const exporter = (params) => {
		exporter.calls.push({ ...params })
		if (exporter.failures > 0) {
			exporter.failures--
			throw new Error("connection reset")
		}
		if (params.list === "1") return LISTING
		const ids = params.fights.split(",").map(Number)
		assert.ok(ids.length <= BATCH)
		return { fights: ids.filter((id) => id in FIGHTS).map((id) => FIGHTS[id]) }
	}
	exporter.calls = []
	exporter.failures = failures
	return exporter
}

const read = (folder, name) => JSON.parse(readFileSync(join(folder, name), "utf8"))

function withFolder(run) {
	const folder = mkdtempSync(join(tmpdir(), "fights-copy-"))
	return Promise.resolve(run(folder)).finally(() => rmSync(folder, { recursive: true, force: true }))
}

const copy = (exporter, folder, options = {}) => pull(exporter, folder, { sleep: () => {}, ...options })

test("fights copy: logs and meta take the archive format", () => {
	const copies = archiveCopies(FIGHTS[10])
	assert.equal(copies.length, 1)
	const { farmer, account, fight, logs, meta } = copies[0]
	assert.deepEqual([farmer, account], [KASSBI, "Kassbi"])
	assert.deepEqual(logs, journal(KASSBI, "Version : 9 (38834d2)"), "logs[farmer] is the whole logs.json")
	assert.deepEqual(meta, { fight_id: 10, date: 1796404845, account: "Kassbi", farmer_id: KASSBI, fetched_at: 1796406697, logs_status: "ok" })
	assert.equal(fight, FIGHTS[10].fight)
	assert.deepEqual(Object.keys(meta), ["fight_id", "date", "account", "farmer_id", "fetched_at", "logs_status"], "same key order as the Python copy")
})

test("fights copy: a test fight (export mark, or context 0) is marked in meta", () => {
	assert.equal(archiveCopies({ ...FIGHTS[10], test: true })[0].meta.test, true)
	assert.equal(archiveCopies({ ...FIGHTS[10], fight: { ...FIGHTS[10].fight, context: 0 } })[0].meta.test, true)
})

test("fights copy: the second account comes after the primary one; a fight without journal gives no copy", () => {
	const copies = archiveCopies(FIGHTS[11], KASSBI)
	assert.deepEqual(copies.map((c) => [c.farmer, c.account]), [[KASSBI, "Kassbi"], [KASSBINETTE, "Kassbinette"]])
	assert.deepEqual(copies[1].logs, journal(KASSBINETTE, "bulb"))
	assert.equal(copies[1].meta.farmer_id, KASSBINETTE)
	assert.deepEqual(archiveCopies(FIGHTS[12]), [])
	assert.deepEqual(archiveCopies(hqFight(14, [KASSBI], ["Kassbi"], {})), [], "an account listed without its logs is not copied")
})

test("fights copy: --since reads a date (UTC) or seconds; --ids a list", () => {
	assert.equal(parseSince("2026-12-04"), 1796342400)
	assert.equal(parseSince("1796342400"), 1796342400)
	assert.equal(parseSince("2026-12-04T02:00:00+02:00"), 1796342400)
	assert.throws(() => parseSince("hier"))
	assert.deepEqual(parseArguments(["--ids", "11, 12,", "--since", "2026-12-04"]), { since: 1796342400, ids: [11, 12], to: null, help: false })
	assert.throws(() => parseArguments(["--ids", "a,b"]))
})

test("fights copy: archive layout, fights without journal skipped", () => withFolder(async (folder) => {
	const exporter = fakeExport()
	const stats = await copy(exporter, folder)
	assert.deepEqual(readdirSync(folder).sort(), ["10", "11", "11--17875"])
	assert.equal(read(join(folder, "11"), "meta.json").account, "Kassbi")
	assert.deepEqual(read(join(folder, "11--17875"), "logs.json"), journal(KASSBINETTE, "bulb"))
	assert.deepEqual(read(join(folder, "10"), "fight.json"), FIGHTS[10].fight)
	assert.deepEqual([stats.copied, stats.without_logs, stats.present], [3, 2, 0])
	// 13 n'a pas de journal dans la liste : jamais demandé.
	assert.deepEqual(exporter.calls.slice(1), [{ fights: "10,11,12" }])
	assert.deepEqual(listArchivedFightsIn(folder).map((meta) => meta.fight_id), [10, 11, 11])
	assert.equal(readFileSync(join(folder, "10", "meta.json"), "utf8"), JSON.stringify(read(join(folder, "10"), "meta.json"), null, 1), "JSON indented by one space, as json.dump(indent=1)")
}))

test("fights copy: a second run writes only what is missing", () => withFolder(async (folder) => {
	await copy(fakeExport(), folder)
	const exporter = fakeExport()
	const stats = await copy(exporter, folder)
	assert.deepEqual(exporter.calls.slice(1), [{ fights: "12" }], "only the fight still without journal is asked again")
	assert.deepEqual([stats.copied, stats.present], [0, 3])
}))

test("fights copy: filters by ids and date", () => withFolder(async (folder) => {
	let exporter = fakeExport()
	const stats = await copy(exporter, folder, { ids: [11, 99] })
	assert.deepEqual(exporter.calls.slice(1), [{ fights: "11" }])
	assert.deepEqual(stats.absent, [99], "an id HQ does not list is reported")
	exporter = fakeExport()
	await copy(exporter, folder, { since: 1796404900 })
	assert.deepEqual(exporter.calls.slice(1), [{ fights: "12" }], "11 is copied already, 10 is older")
}))

test("fights copy: a network error is retried; a persistent one stops and keeps what was written", () => withFolder(async (folder) => {
	const lines = []
	const stats = await copy(fakeExport(2), folder, { ids: [10], log: (line) => lines.push(line) })
	assert.equal(stats.copied, 1)
	assert.equal(stats.interrupted, false)
	assert.match(lines[0], /^HQ : Error \(connection reset\), essai 1\/4$/)
	rmSync(join(folder, "10"), { recursive: true })
	const failed = await copy(fakeExport(1 + RETRIES), folder)
	assert.equal(failed.interrupted, true)
	assert.deepEqual(readdirSync(folder), [])
}))

test("fights copy: batches of five, and the listing follows `next` pages", () => withFolder(async (folder) => {
	const listing = { truncated: false, fights: Array.from({ length: 12 }, (_, i) => ({ id: 20 + i, date: 1, logsFarmers: [KASSBI] })) }
	const calls = []
	const answer = (params) => ({ fights: params.fights.split(",").map((id) => hqFight(Number(id), [KASSBI], ["Kassbi"], { [KASSBI]: journal(KASSBI, "x") })) })
	const stats = await copy((params) => {
		calls.push(params)
		return params.list === "1" ? listing : answer(params)
	}, folder)
	assert.deepEqual(calls.slice(1).map((call) => call.fights.split(",").length), [5, 5, 2])
	assert.equal(stats.copied, 12)

	const pages = {
		undefined: { truncated: false, next: "41", fights: [{ id: 40, date: 1, logsFarmers: [KASSBI] }, { id: 41, date: 1, logsFarmers: [KASSBI] }] },
		41: { truncated: false, fights: [{ id: 42, date: 1, logsFarmers: [KASSBI] }] },
	}
	const paged = []
	const second = await copy(async (params) => {
		paged.push({ ...params })
		return params.list === "1" ? pages[params.after] : answer(params)
	}, folder)
	assert.deepEqual(paged.slice(0, 2), [{ list: "1" }, { list: "1", after: "41" }], "`next` is passed back as `after`")
	assert.deepEqual([second.listed, second.copied], [3, 3])
}))

test("fights copy: KASSBI_FIGHTS replaces the default folder data/hq-fights", () => {
	assert.equal(fightsFolder("data", {}), join("data", "hq-fights"))
	assert.equal(fightsFolder("data", { KASSBI_FIGHTS: "copy" }), resolve("copy"))
	assert.equal(targetFolder({ KASSBI_FIGHTS: "copy" }), resolve("copy"))
	assert.equal(basename(targetFolder({})), "hq-fights")
	assert.equal(basename(join(targetFolder({}), "..")), "data")
})

test("fights copy: secrets are masked in error excerpts", () => {
	assert.equal(redactSecrets("password=hunter2&x=1"), 'password="[redacted]"&x=1')
	assert.equal(redactSecrets("got Bearer abc.def-1"), "got Bearer [redacted]")
	assert.equal(redactSecrets('{"token": "s3cr3t", "x": 1}'), '{"token": "[redacted]", "x": 1}')
	assert.equal(redactSecrets("jwt eyJhbGc.eyJzdWI.sig"), "jwt [redacted-jwt]")
})
