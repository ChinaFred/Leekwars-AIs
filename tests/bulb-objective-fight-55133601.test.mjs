import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "../scripts/bench/bench.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 308, monde de combat. Combat 55133601 (J5.1, ad5441b, combat d'éleveur : Kassbi #0 et Poireautecteur #1), rejoué comme le banc du dépôt
// (`scripts/bench/` : état reconstruit de `fight.json` archivé, vrai `turn()` de Kassbi et l'IA que `me.summon` donne à ses bulbes) avec le
// build testé (`dist/`). Table des items du combat : `data/items-55133601.json`, extraite de la table publique du jeu (`/api/chip/get-all`,
// `/api/weapon/get-all`, `/api/summon/get-templates`). Tour du bulbe #12 à la manche 40 : le plan de Kassbi se lance sa propre protéine à son
// tour suivant. Combat et build de départ (a44b1be) : le bulbe lançait la sienne sur Kassbi (72,8, empilement supposé). Après : sa protéine ne
// vaut rien ce tour-là ; son objectif est le bandage de Kassbi blessé (2 x 31,6 = 63,2) et il le lance.
const fight = readFight("55133601")
const kassbi = fight.leeks.find((entry) => entry.name === "Kassbi")
const itemsFile = fileURLToPath(new URL("./data/items-55133601.json", import.meta.url))
const BULB_TURN = 1590

test("fight 55133601, round 40, bulb #12: Kassbi plans his own protein: the bulb's objective is his bandage, and it casts it (fiche 308)", async () => {
	const real = fight.turns.find((turn) => turn.start === BULB_TURN)
	assert.ok(real.lines.some((line) => line.startsWith("[Book] chosen:") && line.includes("ally boost:protein>#0 72.8")), "the fight: protein on Kassbi")
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === kassbi.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), tablesFrom(JSON.parse(readFileSync(itemsFile, "utf8"))))
	let lines = []
	let searches = 0
	let horizon = []
	const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
	const dist = (path) => import(new URL(`../dist/${path}`, import.meta.url).href)
	// Horizon de chaque recherche imposé par le journal du combat, comme le banc.
	const { BookBudget } = await dist("Classes/Plannification/BookBudget.js")
	if (typeof BookBudget.prototype.deepenOk === "function") BookBudget.prototype.deepenOk = () => horizon[searches] !== false
	const { plannedDamageOf } = await dist("Classes/Plannification/AllySupport.js")
	let turn
	for (const entry of entriesOf(kassbi.name)) {
		try { ({ turn } = await dist(`Main/${entry}.js`)) } catch (error) { if (error.code === "ERR_MODULE_NOT_FOUND") continue; throw error }
		break
	}
	let found = null
	for (let now = nextTurn(replay); now !== null && found === null; now = nextTurn(replay)) {
		const ai = now.entity === kassbi.id ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		lines = []
		searches = 0
		horizon = depths[now.start] ?? []
		const planned = now.start === BULB_TURN ? plannedDamageOf(kassbi.id) : null
		world.play(now.entity, ai)
		if (now.start === BULB_TURN) found = { entity: now.entity, round: now.round, lines, planned }
	}
	assert.ok(found !== null, "the bulb turn is replayed")
	assert.deepEqual([found.entity, found.round], [12, 40])
	assert.ok(found.planned?.[0]?.own?.includes("strength"), `Kassbi's plan boosts his strength at his next turn: ${JSON.stringify(found.planned)}`)
	assert.ok(found.lines.includes("[Team] objective #12: heal:bandage #0 value 63.2"), found.lines.join("\n"))
	const chosen = found.lines.find((line) => line.startsWith("[Book] chosen:")) ?? assert.fail(found.lines.join("\n"))
	assert.match(chosen, / ally heal:bandage>#0 31\.6 /, "the bandage on Kassbi, not the protein")
})
