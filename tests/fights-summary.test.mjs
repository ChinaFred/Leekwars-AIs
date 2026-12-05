import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"

import { recordPublication } from "../scripts/deploy/publications.mjs"
import { fightFolderIn, fightOutcome, fightsFolder, listArchivedFights, versionForFight, writeFightFiles } from "../scripts/fights/archive.mjs"
import { cellDistance, fixed0, printFight, timeline, waste, writeSummary } from "../scripts/fights/summary.mjs"

// Résumé des combats copiés de HQ (`scripts/fights/summary.mjs`, portage de `FightSummary.py`) : bilan par version et par poireau,
// pics d'ops, déroulé tour par tour. Les combats sont écrits sous <data>/hq-fights : aucun KASSBI_FIGHTS du shell n'est lu (ENV vide).

const ENV = {}

function withData(run) {
	const data = mkdtempSync(join(tmpdir(), "fights-summary-"))
	try {
		return run(data)
	} finally {
		rmSync(data, { recursive: true, force: true })
	}
}

function publish(data, message = "feat: x", account = "me", commit = "a".repeat(40), now = 100) {
	recordPublication(data, account, { commit, committed_at: 1, subject: "feat: x", message, dirty: false, dirty_files: [] }, "ab".repeat(20), { updated: 1 }, { now })
}

/** Un combat de l'éleveur `farmer` (camp 1), avec les noms de ses poireaux dans `mine`. */
function archiveFight(data, fightId, winner, mine, { farmer = 7, logs = [], account = "me", test = false } = {}) {
	const folder = fightFolderIn(fightsFolder(data, ENV), fightId, farmer, account)
	writeFightFiles(folder, {
		id: fightId, date: 200, winner, report: { duration: 9 }, farmers1: { [farmer]: {} }, farmers2: { 8: {} },
		leeks1: mine.map((name) => ({ name })), leeks2: [{ name: "Rival" }],
	}, logs, { fight_id: fightId, date: 200, account, farmer_id: farmer, logs_status: "ok", ...(test ? { test: true } : {}) })
	return folder
}

const summary = (data) => readFileSync(writeSummary(data, ENV), "utf8")

test("fights summary: outcomes and operation peaks per version", () => withData((data) => {
	publish(data, "feat: x\n\nStratégie: repli à 30 %")
	archiveFight(data, 1, 1, ["Kassbi"], { logs: ["Operations: 100/1000 (10.0%)", "Scan - # Operations: 999"] })
	archiveFight(data, 2, 2, ["Kassbi"], { logs: [[0, "Operations: 850/1000 (85.0%)"]] })
	const text = summary(data)
	assert.match(text, /Stratégie : repli à 30 %/)
	assert.match(text, /2 — 1 victoires, 1 défaites, 0 nuls \(50 % de victoires\)/)
	assert.match(text, /pic maximal 85 % \(combat 2\), médiane des pics 48 %/)
	assert.match(text, /- 2 : 9 tours · vs Rival · pic ops 85 %/)
}))

test("fights summary: test fights are counted apart from the version figures", () => withData((data) => {
	publish(data, "feat: x\n\nStratégie: y")
	archiveFight(data, 1, 1, ["Kassbi"])
	archiveFight(data, 2, 2, ["Kassbi"], { test: true })
	const text = summary(data)
	assert.match(text, /Combats : 1 — 1 victoires, 0 défaites, 0 nuls/)
	assert.match(text, /Combats de test \(hors des chiffres de cette version\) : 1 combats — 0 victoires, 1 défaites, 0 nuls \(0 % de victoires\)\. Combats 2\./)
}))

test("fights summary: one record per leek, a team fight filed under both names", () => withData((data) => {
	publish(data)
	archiveFight(data, 1, 2, ["Kassbi"])
	archiveFight(data, 2, 1, ["Poireautecteur"])
	archiveFight(data, 3, 1, ["Kassbi", "Poireautecteur"])
	archiveFight(data, 4, 2, ["Poireautecteur", "Kassbi"])
	const text = summary(data)
	assert.match(text, /Combats : 4 — 2 victoires, 2 défaites, 0 nuls \(50 % de victoires\), 0 sans logs\./)
	assert.match(text, /- Kassbi : 1 combats — 0 victoires, 1 défaites, 0 nuls \(0 % de victoires\)\.\n- Kassbi \+ Poireautecteur : 2 combats — 1 victoires, 1 défaites/)
	assert.match(text, /- Poireautecteur : 1 combats — 1 victoires, 0 défaites, 0 nuls \(100 % de victoires\)/)
}))

test("fights summary: the peak counts the end of a bulb turn, which the engine limits", () => withData((data) => {
	publish(data)
	archiveFight(data, 1, 1, ["Kassbi"], { logs: [
		"Operations: 600000/3000000 (20.0%)",
		"[Bulb] #4 ops: entry 1400000, end 2700000/3000000 (90.0 %), leader ended at 1500000"] })
	assert.match(summary(data), /pic maximal 90 % \(combat 1\)/)
}))

test("fights summary: no fight, and a fight without publication, are reported", () => withData((data) => {
	assert.match(summary(data), /Aucun combat : lancer `npm run fights:copy`/)
	archiveFight(data, 5, 0, ["Kassbi"])
	assert.match(summary(data), /## unknown-version — version inconnue\nCombats : 1 — 0 victoires, 0 défaites, 1 nuls/)
}))

test("fights summary: a fight belongs to the latest publication of its account before it; a shared fight is read per account", () => withData((data) => {
	publish(data, "feat: x", "first", "a".repeat(40), 100)
	publish(data, "feat: x", "second", "b".repeat(40), 100)
	const first = archiveFight(data, 10, 1, ["Kassbi"], { farmer: 7, account: "first" })
	const second = archiveFight(data, 10, 1, ["Kassbi"], { farmer: 8, account: "second" })
	assert.deepEqual([first, second].map((folder) => folder.split(/[\\/]/).at(-1)), ["10", "10--8"])
	assert.deepEqual(listArchivedFights(data, ENV).map((meta) => meta.account), ["first", "second"])
	assert.equal(fightOutcome({ farmers1: { 7: {} }, farmers2: { 8: {} }, winner: 1 }, 8), "loss")
	assert.equal(versionForFight([{ account: "a", published_at: 300, id: "late" }, { account: "a", published_at: 100, id: "early" }], "a", 200).id, "early")
	const text = summary(data)
	assert.match(text, /## aaaaaaa — feat: x\nCompte first/)
	assert.match(text, /## bbbbbbb — feat: x\nCompte second/)
}))

test("fights summary: --fight prints the result, operations and turns; an absent fight returns 1", () => withData((data) => {
	archiveFight(data, 3, 1, ["Kassbi"], { logs: { 7: { 1: [[0, 1, "Operations: 50/100 (50.0%)"], [0, 1, "[Book] ops phase"]] } } })
	const lines = []
	assert.equal(printFight(data, 3, { pattern: "\\[book\\]", log: (line) => lines.push(line), environ: ENV }), 0)
	assert.deepEqual(lines, ["Combat 3 (me) : win, 9 tours, vs Rival", "Ops par tour (%) : 50", "[Book] ops phase"])
	const absent = []
	assert.equal(printFight(data, 4, { log: (line) => absent.push(line), environ: ENV }), 1)
	assert.match(absent[0], /^Combat 4 absent de .*hq-fights : lancer `npm run fights:copy`/)
}))

test("fights summary: Python rounding of percentages (ties to even)", () => {
	assert.deepEqual([47.5, 2.5, 3.5, 0.4, 99.6].map(fixed0), ["48", "2", "4", "0", "100"])
})

test("fights summary: turns report distance, unused resources and a questionable retreat", () => {
	const fight = { data: {
		leeks: [{ id: 0, farmer: 7, team: 1, name: "Kassbi", cellPos: 35 }, { id: 1, farmer: 8, team: 2, name: "Rival", cellPos: 125 }],
		actions: [
			[0],
			[7, 0], [10, 0, 71, [53, 71]], [16, 125, 1], [101, 1, 40, 0], [8, 0, 10, 5],
			[7, 1], [10, 1, 143, [143]], [8, 1, 10, 4],
			[6, 2],
			[7, 0], [10, 0, 53, [53]], [8, 0, 10, 5],
		] } }
	const logs = { 7: {
		1: [[0, 1, "Enemy: Rival, HP: 1/1, Distance: 5"], [0, 4, [35], "ff", 1]],
		5: [[0, 1, "[History] T1 TP 6/10 MP 2/5 dealt 40 taken 0 passive 0 | gun:1:40"], [0, 1, "=== KASSBI TURN END ==="], [0, 1, "Operations: 50/100 (50.0%)"]],
	} }
	const [first, second] = timeline(fight, logs, 7)
	assert.deepEqual([first.distance_start, first.distance_end], [5, 3])
	assert.deepEqual([first.mp_used, first.mp_total, first.shots, first.dealt], [2, 5, 1, 40])
	assert.deepEqual([first.flags, first.operations], [["PT inutilisés : 4", "PM inutilisés"], 50])
	assert.deepEqual([first.tp_used, first.tp_available, second.tp_used], [6, 10, null])
	assert.equal(first.logs[0], "Enemy: Rival, HP: 1/1, Distance: 5")
	assert.equal(second.enemy_shift, 1)
	assert.deepEqual(second.flags, ["aucune action payante : PT tous perdus", "PM inutilisés", "recule alors que l'ennemi s'éloignait"])
})

test("fights summary: summons count only while alive, poison is taken", () => {
	// Comme les combats 55080661 / 55080653 : un bulbe listé dès le début, invoqué plus tard, tué par moi ([5, victime, tueur]) ;
	// poison ([110, cible, vie, érosion]) au début de mon tour.
	const fight = { data: {
		leeks: [
			{ id: 0, farmer: 7, team: 1, name: "Kassbi", cellPos: 35 },
			{ id: 1, farmer: 8, team: 2, name: "Rival", cellPos: 215 },
			{ id: 2, farmer: 8, team: 2, name: "puny_bulb", cellPos: 89, summon: true, owner: 1 }],
		actions: [
			[0],
			[7, 0], [8, 0, 10, 5],
			[7, 1], [9, 1, 2, 89, 1], [8, 1, 10, 5],
			[6, 2],
			[7, 0], [110, 0, 48, 5], [12, 7, 89, 1], [101, 2, 91, 2], [5, 2, 0], [8, 0, 10, 5],
		] } }
	const [first, second] = timeline(fight, {}, 7)
	const far = cellDistance(35, 215)
	const near = cellDistance(35, 89)
	assert.ok(near < far)
	assert.equal(first.distance_start, far, "bulb not summoned yet")
	assert.equal(second.distance_start, near, "bulb summoned")
	assert.equal(second.distance_end, far, "dead bulb")
	assert.deepEqual([second.taken, second.dealt], [48, 91])
})

// Combat d'un chef (id 0) qui invoque un bulbe (id 2) ; le bulbe joue juste après son invocateur. Les lignes de log sont rangées
// sous l'index de la dernière action poussée quand elles sont écrites.
const BULB_LEEKS = [
	{ id: 0, farmer: 7, team: 1, name: "Kassbi", cellPos: 35 },
	{ id: 1, farmer: 8, team: 2, name: "Rival", cellPos: 125 },
	{ id: 2, farmer: 7, team: 1, name: "puny_bulb", cellPos: 40, summon: true, owner: 0 }]
const BULB_ACTIONS = [[0],
	[7, 0], [9, 0, 2, 40, 1], [8, 0, 10, 5], // chef : début 1, fin 3
	[7, 2], [10, 2, 41, [41]], [8, 2, 10, 3], // bulbe : début 4, fin 6
	[7, 1], [8, 1, 10, 4]]
const BULB_LINE = "[Bulb] #2 ops: entry 1400000, end 2082103/3000000 (69.4 %), leader ended at 2160000"

function bulbFight(bulbLines, leaderExtra = [], actions = BULB_ACTIONS) {
	const fight = { data: { leeks: BULB_LEEKS, actions } }
	const logs = { 7: {
		2: [[0, 1, "=== KASSBI TURN END ==="], [0, 1, "Operations: 2160000/3000000 (72.0%)"]],
		4: [...leaderExtra, ...bulbLines].map((text) => [0, 1, text]),
	} }
	return { fight, logs }
}

test("fights summary: a bulb turn reads its own operations and keeps the leader's turn apart", () => {
	const { fight, logs } = bulbFight(["[Team] bulb #2: leader #0, leader plan", BULB_LINE])
	const [leader, bulb] = timeline(fight, logs, 7)
	assert.ok(Math.abs(leader.operations - 72) < 0.05)
	assert.ok(Math.abs(bulb.operations - 69.4) < 0.1)
	assert.ok(!leader.logs.some((line) => /bulb/i.test(line)))
	assert.equal(bulb.logs.length, 2)
	assert.ok(!bulb.flags.includes("tour interrompu ou erreur d'IA"))
	assert.ok(!leader.flags.includes("tour interrompu ou erreur d'IA"))
	assert.deepEqual([waste([leader, bulb]).turns, waste([leader, bulb]).broken], [2, 0])
})

test("fights summary: a line written right after the leader's end is not the leader's operations", () => {
	const { fight, logs } = bulbFight([BULB_LINE], ["Operations: 111111/3000000 (3.7%)"])
	const [leader, bulb] = timeline(fight, logs, 7)
	assert.ok(Math.abs(leader.operations - 72) < 0.05)
	assert.ok(Math.abs(bulb.operations - 69.4) < 0.1)
})

test("fights summary: bulb turn without its line, AI error, leek turn without TURN END", () => {
	const old = bulbFight(["[Team] bulb #2: leader #0, leader plan"])
	const [, oldBulb] = timeline(old.fight, old.logs, 7)
	assert.equal(oldBulb.operations, null)
	assert.ok(!oldBulb.flags.includes("tour interrompu ou erreur d'IA"))

	const actions = BULB_ACTIONS.map((action) => [...action])
	actions.splice(5, 0, [1002, 2])
	const failed = bulbFight(["[Team] bulb #2: leader #0, leader plan"], [], actions)
	assert.ok(timeline(failed.fight, failed.logs, 7)[1].flags.includes("tour interrompu ou erreur d'IA"))

	const cut = bulbFight([BULB_LINE])
	cut.logs[7][2] = [[0, 1, "[Team] role: leader"]]
	assert.ok(timeline(cut.fight, cut.logs, 7)[0].flags.includes("tour interrompu ou erreur d'IA"))
})

test("fights summary: plan lines are compacted like the Python summary", () => {
	const fight = { data: { leeks: BULB_LEEKS.slice(0, 2), actions: [[0], [7, 0], [8, 0, 10, 5]] } }
	const plan = `[Tactical] plan before execution ${JSON.stringify({ tp: 7, chips: [], weapon: "pistol", extra: 1, score: 12.5, danger: null })}`
	const [turn] = timeline(fight, { 7: { 1: [[0, 1, plan], [0, 1, `${"x ".repeat(130)}  end`]] } }, 7)
	assert.equal(turn.logs[0], '[Tactical] plan {"tp": 7, "weapon": "pistol", "score": 12.5}')
	assert.equal([...turn.logs[1]].length, 241)
	assert.ok(turn.logs[1].endsWith("…"))
})
