import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 156 : le combat s'arrête après la manche 64 (moteur leek-wars-generator : `Fight.startFight` tourne tant que le compteur ne dépasse
// pas `State.MAX_TURNS`, `Order.next` l'avance quand l'ordre revient à la première entité ; toutes les entités jouent la manche 64). Le
// faisceau ne simule aucun tour après mon dernier, la phase adverse qui suit mon dernier tour ne compte que les ennemis qui jouent après moi,
// et l'étape de ce dernier tour vaut l'issue (victoire à sa chance, ma mort à la sienne). Combats rejoués par le banc du dépôt (`scripts/bench/` :
// état reconstruit de `fight.json` archivé, vrai `turn()` de Kassbi et de ses bulbes) avec le build testé (`dist/`). Tables des items :
// `data/items-<combat>.json`, extraites de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`, `/api/summon/get-templates`).
// 55352226 (version 2, nul) : BulbiwanKenobi joue avant Kassbi dans chaque manche ; 55352174 (version 2, nul) : AIcoleek joue après Kassbi ;
// 55335912 (J9.2) : Mangeur joue après Kassbi, 545 PV environ, hors de portée d'une victoire au tour 64.
const items = (id) => tablesFrom(JSON.parse(readFileSync(new URL(`./data/items-${id}.json`, import.meta.url), "utf8")))
const dist = fileURLToPath(new URL("../dist/", import.meta.url))

/** Lignes des tours `rounds` de Kassbi dans le combat `id` (un seul rejeu ; ses tours d'avant et ceux de ses bulbes rejoués). */
async function kassbiTurns(id, rounds) {
	const fight = readFight(id)
	const kassbi = fight.leeks.find((entry) => entry.name === "Kassbi")
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items(id))
	let lines = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	let turn
	for (const entry of entriesOf(kassbi.name)) {
		try { ({ turn } = await import(pathToFileURL(`${dist}Main/${entry}.js`).href)); break }
		catch (error) { if (error.code !== "ERR_MODULE_NOT_FOUND") throw error }
	}
	const last = Math.max(...rounds)
	const played = new Map()
	for (let now = nextTurn(replay); now !== null && now.round <= last; now = nextTurn(replay)) {
		const ai = now.entity === kassbi.id ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		const causes = causesOf(replay.state)
		lines = []
		world.play(now.entity, ai)
		if (now.entity === kassbi.id && rounds.includes(now.round)) {
			assert.deepEqual(causes, [], `turn ${now.round} of ${id} starts from a certain state`)
			const real = fight.turns.find((entry) => entry.entity === kassbi.id && entry.round === now.round)
			played.set(now.round, { lines: [...lines], real: real.lines })
		}
	}
	for (const round of rounds) assert.ok(played.has(round), `Kassbi plays turn ${round} of ${id}`)
	return played
}

const lineOf = (lines, prefix) => lines.find((line) => line.startsWith(prefix)) ?? assert.fail(`no line ${prefix}`)
const beamSteps = (line) => (line.match(/\[\d+>\d+ /g) ?? []).length
/** Danger de la case finale de l'étape choisie (`describe` : ` danger <d> s `). */
const dangerOf = (chosen) => Number(/ danger ([\d.]+) s /.exec(chosen)[1])

const fight55352226 = kassbiTurns("55352226", [10, 62, 63, 64])

test("fight 55352226, turn 64 (Bulbiwan played before Kassbi): one simulated turn, no danger after the end, damage without a win is worth 0", async () => {
	const { lines, real } = (await fight55352226).get(64)
	assert.match(lineOf(real, "[Book] profile"), /: depth 3,/, "the fight simulated turns 65 and 66")
	assert.match(lineOf(lines, "[Book] profile"), /: depth 1,/)
	assert.match(lineOf(lines, "[Book] fight end:"), /^\[Book\] fight end: turn 64\/64, 1 simulated turn, played before me: BulbiwanKenobi #1; last turn win chance 0\.0$/)
	for (const line of lines.filter((entry) => entry.startsWith("[Book] beam "))) {
		assert.equal(beamSteps(line), 1, line)
		assert.doesNotMatch(line, /next summon|beyond/, "no credit after the last turn")
	}
	// Bulbiwan à 181 PV, 153,3 de dégâts prévus (x = 0,85 < 1) : pas de victoire possible. Sa case de tir n'a plus de danger : il a joué.
	assert.match(lineOf(real, "[Book] chosen"), /^\[Book\] chosen: \[195>195 spark\+spark\+spark dmg 153\.3 heal [\d.]+ danger 182\.\d+ s 156\.3\]$/,
		"the fight counted Bulbiwan's danger after turn 64 and credited the damage")
	assert.ok(lines.some((line) => /\[195>195 spark\+spark\+spark dmg 153\.3 heal [\d.]+ danger 0 s 0\.0\]/.test(line)), "same shot: no danger, no credit")
	assert.equal(dangerOf(lineOf(lines, "[Book] chosen")), 0)
})

test("fight 55352226, turns 62 and 63: the chain stops at turn 64, without credit after it", async () => {
	const turns = await fight55352226
	const t63 = turns.get(63)
	assert.match(lineOf(t63.real, "[Book] profile"), /skipped level 3: unanimous turn 1/, "the fight would have opened turn 65 without unanimity")
	assert.match(lineOf(t63.lines, "[Book] profile"), /: depth 2,/)
	assert.doesNotMatch(lineOf(t63.lines, "[Book] profile"), /skipped level 3/, "no level after turn 64 is considered")
	assert.match(lineOf(t63.lines, "[Book] fight end:"), /^\[Book\] fight end: turn 63\/64, 2 simulated turns, played before me: BulbiwanKenobi #1; /)
	const t62 = turns.get(62)
	assert.match(lineOf(t62.real, "[Book] beam "), / next summon /, "the fight credited a summon after turn 64")
	for (const { lines, round } of [{ ...t62, round: 62 }, { ...t63, round: 63 }]) {
		for (const line of lines.filter((entry) => entry.startsWith("[Book] beam "))) {
			assert.ok(beamSteps(line) <= 65 - round, `turn ${round}: ${line}`)
			assert.doesNotMatch(line, /next summon|beyond/, `turn ${round}: no credit after turn 64`)
		}
	}
	// Bulbiwan sous 59 de bouclier absolu au tour 62 : spark n'y fait rien (2 lancers à 0 au tour 61) ; attendre reste le meilleur plan.
	assert.match(lineOf(t62.lines, "[Book] chosen"), /^\[Book\] chosen: \[177>177 - dmg 0\.0 /)
})

test("guard, fight 55352226, turn 10: far from the end, nothing changes (same plan, no fight end line)", async () => {
	const { lines, real } = (await fight55352226).get(10)
	assert.equal(lines.find((line) => line.startsWith("[Book] fight end:")), undefined)
	// Plan et profondeur du combat (le score du rejeu peut différer d'un dixième : table des items du jour).
	const plan = (line) => line.replace(/ s -?[\d.]+\]$/, "]")
	assert.equal(plan(lineOf(lines, "[Book] chosen")), plan(lineOf(real, "[Book] chosen")))
	assert.match(lineOf(lines, "[Book] profile"), /: depth 3,/)
})

test("fight 55352174, turn 64 (AIcoleek plays after Kassbi): no enemy leaves the last phase, its danger stays", async () => {
	const { lines, real } = (await kassbiTurns("55352174", [64])).get(64)
	assert.match(lineOf(lines, "[Book] profile"), /: depth 1,/)
	assert.match(lineOf(lines, "[Book] fight end:"), /^\[Book\] fight end: turn 64\/64, 1 simulated turn, played before me: none; /)
	for (const line of lines.filter((entry) => entry.startsWith("[Book] beam "))) assert.equal(beamSteps(line), 1, line)
	assert.match(lineOf(real, "[Book] chosen"), /^\[Book\] chosen: \[322>233 spark\+spark\+spark .* s 111\.4\]$/, "the fight shot then stepped out of reach")
	// Rester à portée pour tirer garde le danger d'AIcoleek (307,85 à la case 322 rejouée seule ; la cellule d'égalité peut varier).
	const stay = lineOf(lines, "[Book] unchosen")
	assert.match(stay, /^\[Book\] unchosen with more damage: \[(\d+)>\1 spark\+spark\+spark /)
	assert.ok(dangerOf(stay) > 100, `AIcoleek still plays after Kassbi's last turn: ${stay}`)
	assert.equal(dangerOf(lineOf(lines, "[Book] chosen")), 0)
})

test("fight 55335912, turn 64: a win out of reach is worth nothing, the safe cell wins the tie (no infinitesimal chance before the danger)", async () => {
	const { lines, real } = (await kassbiTurns("55335912", [64])).get(64)
	assert.match(lineOf(real, "[Book] chosen"), / danger 0 s 113\.7\]$/, "the fight shot from a safe cell")
	assert.match(lineOf(lines, "[Book] fight end:"), /; last turn win chance 0\.0$/)
	// Sans coupure sous 1, double_gun+spark (130,9 sur 545 PV environ, chance 1e-23) passait devant, sur une case à 153,6 de danger.
	assert.equal(dangerOf(lineOf(lines, "[Book] chosen")), 0)
})

const end = await import(pathToFileURL(`${dist}Classes/Plannification/BeamEnd.js`).href)

test("kill chance in one turn: measured curve, half at 1.04 times the target's HP (J9 to version 2, 2 005 turns)", () => {
	assert.deepEqual(end.KILL_CHANCE, { half: 1.04, slope: 35 })
	assert.equal(end.killChance(0), 0)
	assert.equal(end.killChance(Number.POSITIVE_INFINITY), 1)
	assert.ok(Math.abs(end.killChance(1.04) - 0.5) < 1e-12)
	assert.ok(end.killChance(1) > 0.1 && end.killChance(1.2) > 0.99)
	assert.equal(end.killChance(0.99), 0, "0 below 1 (0 kills measured on 1 825 turns): a tiny chance no longer outranks a safer cell")
})

test("fight end: read only when the horizon reaches the last turn; enemies ranked before me no longer play after my last turn", () => {
	const me = { id: 0, life: 100, turnOrder: 2 }
	const enemies = [{ id: 1, life: 50, turnOrder: 1 }, { id: 2, life: 50, turnOrder: 3 }, { id: 3, life: 0, turnOrder: null }, { id: 4, life: 9 }]
	assert.equal(end.fightEndOf(me, enemies, 61, 64, 3), null)
	assert.deepEqual(end.fightEndOf(me, enemies, 62, 64, 3), { last: 2, before: new Set([1]) })
	assert.deepEqual(end.fightEndOf(me, enemies, 64, 64, 3), { last: 0, before: new Set([1]) })
	assert.equal(end.fightEndOf(me, enemies, 65, 64, 3), null, "no turn after the last one in the engine (a mock's arbitrary turn number): no end")
	// Mon rang illisible (mock) : tout ennemi est compté après moi.
	assert.deepEqual(end.fightEndOf({ id: 0, life: 100 }, enemies, 63, 64, 3), { last: 1, before: new Set() })
})

test("fight end: the enemy phase after my last turn reads only the enemies that play after me", () => {
	const parts = [{ enemyId: 1, damage: 120, later: [5] }, { enemyId: 2, damage: 80 }]
	const env = {
		dangerAt: () => 200 + 7, partAt: (cell, id) => parts.find((part) => part.enemyId === id)?.damage ?? 0, partsAt: () => parts,
		poisonAt: () => [{ enemyId: 1, later: [5] }], lossRateAt: (cell, k, enemies, removed) => removed.length,
		freedAt: () => ({ gain: 30, parts: [{ enemyId: 1, damage: 150 }, { enemyId: 2, damage: 110 }] })
	}
	const ended = end.endedEnv(env, { last: 1, before: new Set([1]) })
	assert.equal(ended.dangerAt(null, 0, []), 207, "turns before the last: unchanged")
	assert.equal(ended.dangerAt(null, 1, []), 87, "last turn: enemy #1 played before me (a chest's 7 stays)")
	assert.equal(ended.partAt(null, 1, 1, []), 0)
	assert.equal(ended.partAt(null, 2, 1, []), 80)
	assert.deepEqual(ended.partsAt(null, 1, []), [{ enemyId: 2, damage: 80 }])
	assert.deepEqual(ended.poisonAt(null, 1, []), [])
	assert.equal(ended.lossRateAt(null, 1, [], [9]), 2, "enemy #1 removed from the loss rate")
	assert.deepEqual(ended.freedAt(null, 1, [9], []), { gain: 30, parts: [{ enemyId: 2, damage: 110 }] })
	assert.equal(end.endedEnv(env, null), env)
	assert.equal(end.endedEnv(env, { last: 0, before: new Set() }).dangerAt(null, 0, []), 207, "everyone plays after me: same danger")
})
