import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 324, monde de combat. Combat 55446392 (test, version 29, 6fc2e34 : GrosPoivreau #0 et ses bulbes contre Betalpha #1, qui invoque des
// bulbes glacés et du maïs), rejoué par le banc du dépôt (`scripts/bench/`) avec le build testé (`dist/`) ; table des items
// `data/items-55446392.json` (table publique du jeu lue par le banc, réduite aux puces, armes et invocations du combat). Manche 4, tour du glacé
// #2 : le chef désigne Betalpha #1 ; le glacé ennemi #3 n'a pas touché GrosPoivreau (la règle des cibles l'écarte) mais a une part du danger
// sur la case du bulbe (150,6 sur 428,1 au journal). Au combat (et avec le build de départ, e165f70), l'objectif du bulbe est le tir sur #1
// (39,9) et il reste sur place. Fiche 324 : l'ordre de chaque bulbe est choisi par son score parmi les ennemis dont ses dégâts comptent ; le
// tir sur #3 vaut plus, le bulbe lance sa stalactite sur #3.
const BULB_TURN = 109
const fight = readFight("55446392")
const leek = fight.leeks.find((entry) => entry.name === "GrosPoivreau")
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55446392.json", import.meta.url), "utf8")))

test("fight 55446392, round 4, bulb #2: the order goes to the enemy iced bulb #3 that threatens it, and the bulb casts its stalactite on it (fiche 324)", async () => {
	const real = fight.turns.find((turn) => turn.start === BULB_TURN)
	assert.ok(real.lines.includes("[Team] objective #2: attack #1 value 39.9"), "the fight: order on Betalpha #1")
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
		const bulb = replay.state.entities.get(3)
		const target = bulb?.alive ? bulb.cell : null
		const played = world.play(now.entity, ai)
		if (now.start === BULB_TURN) found = { entity: now.entity, round: now.round, causes, lines, calls: played.calls, target }
	}
	assert.ok(found !== null, "the bulb turn is replayed")
	// État reconstruit avec deux doutes connus (actions 17 et 18 du maïs ennemi, non gérées par le banc) ; avec le build qui a joué le combat
	// (6fc2e34), ce tour redonne le choix du journal (banc des bulbes de la fiche 324).
	assert.deepEqual([found.entity, found.round, found.causes], [2, 4, ["action 17 non gérée", "action 18 non gérée"]], "bulb #2, round 4")
	const objective = found.lines.find((line) => line.startsWith("[Team] objective #2: ")) ?? assert.fail(found.lines.join("\n"))
	assert.match(objective, /^\[Team\] objective #2: attack #3 value /)
	assert.ok(found.calls.includes(`stalactite@${found.target}`), `${found.calls.join(", ")}\n${found.lines.join("\n")}`)
})
