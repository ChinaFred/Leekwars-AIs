import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 326, monde de combat. Combat 55489057 (classé, équipe, version 35, 95d0d4d : GrosPoivreau #0 et son bulbe glacé #6, AIcoleek #1 et
// PsyKeDiLeek #2 contre Pomdeter #3, Romarin #4 et Rixenfibre #5), rejoué par le banc du dépôt (`scripts/bench/`) avec le build testé
// (`dist/`) ; table des items `data/items-55489057.json` (table publique du jeu lue par le banc, réduite aux puces, armes et invocations du
// combat). Manche 2, tour du glacé #6 : le chef désigne Romarin #4 ; le chétif ennemi #7 (invoqué par Romarin) n'a touché personne et n'a aucune
// part du danger, mais il soutient Romarin (bouclier de 18 encore actif, soin de 30,5 par tour : `[Book] enemy bulbs: support puny_bulb #7`).
// Au combat (et avec le build de départ, fb8cd00), l'objectif du bulbe est le tir sur Rixenfibre #5, hors de portée (33,9) ; son livre garde #7
// en bulbe de soutien, où un tir sans mise à mort vaut 0 : il reste sur la case 446 sans tirer. Fiche 326 : #7 compte parmi les cibles de
// l'ordre (sa mort a une valeur au livre) ; l'objectif passe sur #7 et le bulbe lance ice sur lui (42,5 prévus, comme le rejeu du stratège).
const BULB_TURN = 82
const fight = readFight("55489057")
const leek = fight.leeks.find((entry) => entry.name === "GrosPoivreau")
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55489057.json", import.meta.url), "utf8")))

test("fight 55489057, round 2, bulb #6: the enemy puny bulb #7 that supports Romarin is counted by its order, and it casts ice on it (fiche 326)", async () => {
	const real = fight.turns.find((turn) => turn.start === BULB_TURN)
	assert.ok(real.lines.includes("[Team] objective #6: attack #5 value 33.9"), "the fight: order on Rixenfibre #5")
	assert.ok(real.lines.some((line) => line.startsWith("[Book] chosen: [446>446 - dmg 0.0 ")), "the fight: the bulb stays on cell 446 without a shot")
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	let searches = 0
	let horizon = []
	const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
	const dist = (path) => import(new URL(`../dist/${path}`, import.meta.url).href)
	// Le tour 1 de GrosPoivreau doit redonner celui du combat (invocation du glacé #6) : courbe de mort de la version jouée (demi 1,6, pente 1,14),
	// avant son recalage du 18 décembre 2026 (`LEEK_DEATH`), le temps de ce rejeu.
	const { LEEK_DEATH } = await dist("Classes/Plannification/BookObjective.js")
	const recalibrated = { ...LEEK_DEATH }
	Object.assign(LEEK_DEATH, { half: 1.6, slope: 1.14 })
	try {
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
		const bulb = replay.state.entities.get(7)
		const target = bulb?.alive ? bulb.cell : null
		const played = world.play(now.entity, ai)
		if (now.start === BULB_TURN) found = { entity: now.entity, round: now.round, causes, lines, calls: played.calls, target }
	}
	assert.ok(found !== null, "the bulb turn is replayed")
	assert.deepEqual([found.entity, found.round], [6, 2], "bulb #6, round 2")
	assert.deepEqual(found.causes, [], "state without known doubt")
	assert.match(found.lines.find((line) => line.startsWith("[Team] objective #6: ")) ?? assert.fail(found.lines.join("\n")), /^\[Team\] objective #6: attack #7 value /)
	assert.ok(found.target !== null && found.calls.includes(`ice@${found.target}`), `${found.calls.join(", ")}\n${found.lines.join("\n")}`)
	} finally {
		Object.assign(LEEK_DEATH, recalibrated)
	}
})
