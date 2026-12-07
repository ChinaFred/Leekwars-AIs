import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 325, monde de combat. Combat 55451385 (test, version 33, 151eb40 : GrosPoivreau #0 et ses bulbes rocheux #2 et glacé #4 contre Domingo
// #1, qui invoque le glacé #3 et du maïs), rejoué par le banc du dépôt (`scripts/bench/`) avec le build testé (`dist/`) ; table des items
// `data/items-55451385.json` (table publique du jeu lue par le banc, réduite aux puces, armes et invocations du combat). Manche 3, tour du glacé
// #4 : le chef désigne Domingo #1, hors de portée ; au combat, l'ordre du bulbe reste sur #1 (`attack #1 value 61.3` : la cible du chef passe d'abord). Le
// glacé ennemi #3 n'a pas touché GrosPoivreau (la règle des cibles l'écarte) mais menace notre camp : il est parmi les cibles de l'ordre
// (`orderTargets`, fiche 324). Au combat, le livre du bulbe ne le voyait pas (cibles : règle des cibles et cible ordonnée) : le bulbe restait
// sur place sans tirer. Fiche 325 : le livre voit toutes les cibles de l'ordre ; le bulbe lance sa stalactite sur #3
// (au combat, possible sans bouger : 151 prévus selon le stratège ; le score choisit sa case, ici la case 30). Fiche 327 (comportement attendu
// changé) : le tir de l'objectif est lu depuis la zone du bulbe ; Domingo #1, hors d'atteinte, ne vaut rien ce tour, l'ordre va sur #3 (61,3).
const BULB_TURN = 54
const fight = readFight("55451385")
const leek = fight.leeks.find((entry) => entry.name === "GrosPoivreau")
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55451385.json", import.meta.url), "utf8")))

test("fight 55451385, round 3, bulb #4: its book sees the enemy iced bulb #3 its order counts, and it casts its stalactite on it (fiche 325)", async () => {
	const real = fight.turns.find((turn) => turn.start === BULB_TURN)
	assert.ok(real.lines.includes("[Team] objective #4: attack #1 value 61.3"), "the fight: order on Domingo #1")
	assert.ok(real.lines.some((line) => line.startsWith("[Book] chosen: [82>82 - dmg 0.0 ")), "the fight: the bulb stays on cell 82 without a shot")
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
	assert.deepEqual([found.entity, found.round], [4, 3], "bulb #4, round 3")
	assert.deepEqual(found.causes, [], "state without known doubt")
	// Fiche 327 : l'ordre va sur la cible touchable ce tour, #3 (avant : Domingo #1, hors d'atteinte, au même 61,3 à la meilleure distance).
	assert.ok(found.lines.includes("[Team] objective #4: attack #3 value 61.3"), found.lines.join("\n"))
	assert.ok(found.calls.includes(`stalactite@${found.target}`), `${found.calls.join(", ")}\n${found.lines.join("\n")}`)
})
