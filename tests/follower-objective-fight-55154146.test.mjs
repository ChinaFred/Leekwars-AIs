import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 312, monde de combat. Combat 55154146 (J5.2, bc1df04, combat d'éleveur, nul : Kassbi #0 et Poireautecteur #1 contre la soigneuse
// GudrunePrurt #2, bouclier absolu de 156 à son tour 22), rejoué comme le banc du dépôt (`scripts/bench/` : état reconstruit de `fight.json`
// archivé, vrai `turn()` de Poireautecteur) avec le build testé (`dist/`), et ce que le banc ne fait pas : chaque tour de Poireautecteur reçoit
// les messages d'équipe que le journal du combat lui a affichés (`[Team] message from …` : ordre et profil de Kassbi) et les entités portent
// leur éleveur (`farmerID`, absent du simulacre). Table des items : `data/items-55154146.json`, extraite de la table publique du jeu
// (`/api/chip/get-all`, `/api/weapon/get-all`, `/api/summon/get-templates`, 1er décembre 2026).
// Tour 22 : Kassbi blessé (217 PV manquants) à 18 cases ; aucun tir de Poireautecteur n'entame le bouclier de Gudrun. Combat (J5.2) et J6 :
// sa marche vise la zone la plus proche, zone de tir comprise ; rien n'y rapporte sans danger : il reste en 433 (`[433>433 … s 0.0]`), 0 PT.
// Après : son objectif est le bandage de Kassbi (2 x min(217, 25,5 x 2) = 102 ; × 1,012 de critique espéré à son agilité 40 depuis la fiche
// 142 : 103,2) ; la marche du tour joué vise la seule zone de soutien.
const fight = readFight("55154146")
const leek = fight.leeks.find((entry) => entry.name === "Poireautecteur")
const kassbi = fight.leeks.find((entry) => entry.name === "Kassbi")
const itemsFile = fileURLToPath(new URL("./data/items-55154146.json", import.meta.url))
const ROUND = 22
const MESSAGE = /^\[Team\] message from #(\d+) type (\d+): (.*)$/

test("fight 55154146, turn 22 of Poireautecteur: Kassbi wounded far away, Gudrun shielded: its objective is the bandage, it walks toward him (fiche 312)", async () => {
	const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === ROUND)
	assert.ok(real.lines.includes("[Book] support walk: Kassbi #0 missing 217"), "the fight: Kassbi wounded")
	assert.ok(real.lines.includes("[Book] chosen: [433>433 - dmg 0.0 heal 0.0 danger 0 s 0.0]"), "the fight: it stayed in 433")
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const inbox = new Map(fight.turns.filter((turn) => turn.entity === leek.id).map((turn) => [turn.start, turn.lines.map((line) => MESSAGE.exec(line))
		.filter((match) => match !== null).map((match) => ({ author: { id: Number(match[1]) }, type: Number(match[2]), params: JSON.parse(match[3]) }))]))
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), tablesFrom(JSON.parse(readFileSync(itemsFile, "utf8"))))
	let lines = []
	let searches = 0
	let horizon = []
	let box = []
	const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
	Object.defineProperty(Object.getPrototypeOf(globalThis.Bulb.prototype), "farmerID", {
		configurable: true, get() { return replay.state.entities.get(this.id)?.farmer ?? null }
	})
	globalThis.Network.getMessages = () => box
	const dist = (path) => import(new URL(`../dist/${path}`, import.meta.url).href)
	// Horizon de chaque recherche imposé par le journal du combat, comme le banc.
	const { BookBudget } = await dist("Classes/Plannification/BookBudget.js")
	if (typeof BookBudget.prototype.deepenOk === "function") BookBudget.prototype.deepenOk = () => horizon[searches] !== false
	let turn
	for (const entry of entriesOf(leek.name)) {
		try { ({ turn } = await dist(`Main/${entry}.js`)) } catch (error) { if (error.code === "ERR_MODULE_NOT_FOUND") continue; throw error }
		break
	}
	const cellOf = (id) => replay.grid.cells[replay.state.entities.get(id).cell]
	const gap = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
	let found = null
	for (let now = nextTurn(replay); now !== null && found === null; now = nextTurn(replay)) {
		if (now.entity !== leek.id || replay.state.entities.get(now.entity)?.alive !== true) continue
		lines = []
		searches = 0
		horizon = depths[now.start] ?? []
		box = inbox.get(now.start) ?? []
		const start = cellOf(leek.id)
		const patient = cellOf(kassbi.id)
		world.play(now.entity, turn)
		if (now.round === ROUND) found = { lines, start, patient }
	}
	assert.ok(found !== null, "the turn is replayed")
	const { lines: played, start, patient } = found
	assert.equal(start.id, 433)
	assert.ok(played.includes("[Team] objective #1: heal:bandage #0 value 103.2"), played.filter((line) => line.startsWith("[Team]")).join("\n"))
	const chosen = played.find((line) => line.startsWith("[Book] chosen:")) ?? assert.fail(played.join("\n"))
	const final = replay.grid.cells[Number(/^\[Book\] chosen: \[\d+>(\d+) /.exec(chosen)[1])]
	assert.ok(gap(final, patient) < gap(start, patient), `it walks toward Kassbi (${gap(start, patient)} cells): ${chosen}`)
})
