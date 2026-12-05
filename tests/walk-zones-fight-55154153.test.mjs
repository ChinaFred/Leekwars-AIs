import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 137, monde de combat. Combat 55154153 (J5.2, bc1df04, combat d'éleveur, nul : Kassbi #0 et Poireautecteur #1 contre la soigneuse
// GudrunePrurt #2, dont le bouclier absolu retire chaque coup, et HuguesBertrand #3), rejoué comme le banc du dépôt (`scripts/bench/` : état
// reconstruit de `fight.json` archivé, vrai `turn()` de Poireautecteur) avec le build testé (`dist/`), SANS message d'équipe : le profil seul,
// comme en J5.2 (aucun objectif de suiveur), ou quand Kassbi ne publie pas d'ordre. Les entités portent leur éleveur (`farmerID`, absent du
// simulacre). Table des items : celle de 55154146 (`data/items-55154146.json`, mêmes équipements des quatre poireaux).
// Tour 10 : Kassbi a 571 PV manquants, à 23 cases ; la zone de tir est à 1 pas mais n'y rapporte rien sous le bouclier de Gudrun (0,4), la zone
// du bandage de Kassbi (2 x 25,5 x 2 = 102 ; × 1,012 de critique espéré à l'agilité 40 depuis la fiche 142 : 103,2) est à 19 pas. Avant (zone la plus proche seule) : il marchait vers la zone de tir, en 249, à 24 cases
// de Kassbi (combat : de 12 à 32 cases du tour 7 au tour 17, Kassbi mort du poison). Après : chaque pas vers une zone pèse ce qu'elle rapporte,
// il va vers Kassbi.
const fight = readFight("55154153")
const leek = fight.leeks.find((entry) => entry.name === "Poireautecteur")
const kassbi = fight.leeks.find((entry) => entry.name === "Kassbi")
const itemsFile = fileURLToPath(new URL("./data/items-55154146.json", import.meta.url))
const ROUND = 10

test("fight 55154153, turn 10 of Poireautecteur without an order: the firing zone nearer but worthless, it walks toward wounded Kassbi (fiche 137)", async () => {
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), tablesFrom(JSON.parse(readFileSync(itemsFile, "utf8"))))
	let lines = []
	let searches = 0
	let horizon = []
	const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
	Object.defineProperty(Object.getPrototypeOf(globalThis.Bulb.prototype), "farmerID", {
		configurable: true, get() { return replay.state.entities.get(this.id)?.farmer ?? null }
	})
	globalThis.Network.getMessages = () => []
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
		const causes = causesOf(replay.state)
		const start = cellOf(leek.id)
		const patient = cellOf(kassbi.id)
		world.play(now.entity, turn)
		if (now.round === ROUND) found = { lines, start, patient, causes }
	}
	assert.ok(found !== null, "the turn is replayed")
	const { lines: played, start, patient, causes } = found
	assert.deepEqual(causes, [], "turn 10 starts from a certain state")
	assert.deepEqual([start.id, gap(start, patient)], [267, 23])
	assert.ok(played.includes("[Team] objective #1: none (no order)"), played.filter((line) => line.startsWith("[Team]")).join("\n"))
	assert.ok(played.includes("[Book] support walk: Kassbi #0 missing 571"), played.join("\n"))
	assert.ok(played.includes("[Book] walk zones: fire>#2 0.4 at 1, heal:bandage>#0 103.2 at 19"), played.filter((line) => line.startsWith("[Book]")).join("\n"))
	const chosen = played.find((line) => line.startsWith("[Book] chosen:")) ?? assert.fail(played.join("\n"))
	const final = replay.grid.cells[Number(/^\[Book\] chosen: \[\d+>(\d+) /.exec(chosen)[1])]
	assert.ok(gap(final, patient) < gap(start, patient), `it walks toward Kassbi (before: 249, 24 cells from him): ${chosen}`)
})
