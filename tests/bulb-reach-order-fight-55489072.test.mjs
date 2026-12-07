import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 327, monde de combat. Combat 55489072 (classé, équipe, version 35, 95d0d4d : GrosPoivreau #0 et son bulbe glacé #8, AIcoleek #1 et
// PsyKeDiLeek #2 contre Pomdeter #3, Romarin #4 et Rixenfibre #5), rejoué par le banc du dépôt (`scripts/bench/`) avec le build testé (`dist/`) ; table
// des items `data/items-55489072.json` (table publique du jeu lue par le banc, réduite aux puces, armes et invocations du combat). Manche 16, tour
// du glacé #8 (case 110) : le chef désigne Romarin #4 (case 161, 188 PV), touchable ce tour. Au combat : objectif `attack #4 value 23.3`,
// stalactite sur Romarin. Avec la fiche 326, le chétif ennemi #11 (case 255, invoqué par Pomdeter, soutien compté par la 326) entre dans les cibles de l'ordre ; noté à
// la meilleure distance (62,1), il prend l'ordre, mais aucune case de la zone du bulbe ne le touche ce tour : l'ordre ne vaut rien au tour joué,
// Romarin perd le facteur de l'ordre et le bulbe reste sans tirer (signal rouge de la version 37, banc de la fiche 326). Fiche 327 : le tir de
// l'objectif vaut ce que le bulbe peut tirer ce tour depuis sa zone atteignable ; l'ordre revient sur Romarin et la stalactite part sur lui.
const BULB_TURN = 1039
const fight = readFight("55489072")
const leek = fight.leeks.find((entry) => entry.name === "GrosPoivreau")
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55489072.json", import.meta.url), "utf8")))

test("fight 55489072, round 16, bulb #8: the order stays on Romarin #4, hit this turn, not on the support bulb #11 out of reach (fiche 327)", async () => {
	const real = fight.turns.find((turn) => turn.start === BULB_TURN)
	assert.ok(real.lines.includes("[Team] objective #8: attack #4 value 23.3"), "the fight: order on Romarin #4")
	assert.ok(real.lines.some((line) => line.startsWith("[Book] chosen: [58>58 stalactite ")), "the fight: stalactite from cell 58")
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	let searches = 0
	let horizon = []
	const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
	const dist = (path) => import(new URL(`../dist/${path}`, import.meta.url).href)
	// Horizon de chaque recherche imposé par le journal du combat, comme le banc.
	const { BookBudget } = await dist("Classes/Plannification/BookBudget.js")
	if (typeof BookBudget.prototype.deepenOk === "function") BookBudget.prototype.deepenOk = () => horizon[searches] !== false
	let turn
	for (const entry of entriesOf(leek.name)) {
		try { ({ turn } = await dist(`Main/${entry}.js`)) } catch (error) { if (error.code === "ERR_MODULE_NOT_FOUND") continue; throw error }
		break
	}
	let found = null
	for (let now = nextTurn(replay); now !== null && found === null; now = nextTurn(replay)) {
		const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		lines = []
		searches = 0
		horizon = depths[now.start] ?? []
		const causes = causesOf(replay.state)
		const romarin = replay.state.entities.get(4)
		const target = romarin?.alive ? romarin.cell : null
		const played = world.play(now.entity, ai)
		if (now.start === BULB_TURN) found = { entity: now.entity, round: now.round, causes, lines, calls: played.calls, target }
	}
	assert.ok(found !== null, "the bulb turn is replayed")
	assert.deepEqual([found.entity, found.round], [8, 16], "bulb #8, round 16")
	assert.deepEqual(found.causes, [], "state without known doubt")
	assert.match(found.lines.find((line) => line.startsWith("[Team] objective #8: ")) ?? assert.fail(found.lines.join("\n")), /^\[Team\] objective #8: attack #4 value /)
	assert.ok(found.target !== null && found.calls.includes(`stalactite@${found.target}`), `${found.calls.join(", ")}\n${found.lines.join("\n")}`)
})
