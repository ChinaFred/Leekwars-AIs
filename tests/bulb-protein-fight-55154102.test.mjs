import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 311, monde de combat. Combat 55154102 (J5.2, bc1df04, Kassbi seul contre un poireau), rejoué comme le banc du dépôt (`scripts/bench/` :
// état reconstruit de `fight.json` archivé, vrai `turn()` de Kassbi et l'IA que `me.summon` donne à ses bulbes) avec le build testé (`dist/`).
// Table des items du combat : `data/items-55154102.json`, extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`,
// `/api/summon/get-templates`, 1er décembre 2026). Tour 1 : Kassbi lance motivation et invoque le bulbe #2 ; son plan se lance sa propre
// protéine à son tour suivant (`PlannedTurn.own`, coût 3 PT). Au combat (J5.2), le bulbe lançait la sienne sur Kassbi. J6 (fiche 308) : elle ne
// valait rien (pas d'empilement) et le bulbe se la lançait à lui-même. Après (fiche 311) : elle vaut les 3 PT qu'elle épargne à Kassbi (ses dégâts
// prévus ÷ ses PT × 3) ; le bulbe la lance sur Kassbi. Fiche 188 (une mise à mort des tours simulés compte à c_k) : le plan de Kassbi au tour 2
// tire encore, mais sans sa propre protéine (motivation seule, `own` : PT) ; le bulbe lance toujours la sienne sur Kassbi (objectif 121,3 contre
// 80,3 avant), lue sur ces dégâts prévus. Les PT épargnés (fiche 311) restent vérifiés par `team-support` et `team-bulbs`.
const fight = readFight("55154102")
const kassbi = fight.leeks.find((entry) => entry.name === "Kassbi")
const itemsFile = fileURLToPath(new URL("./data/items-55154102.json", import.meta.url))
const BULB = 2

test("fight 55154102, turn 1, bulb #2: Kassbi plans to fire next turn: the bulb casts its protein on Kassbi (fiche 311, fiche 188)", async () => {
	const real = fight.turns.find((turn) => turn.entity === BULB && turn.round === 1)
	assert.ok(real.lines.some((line) => line.startsWith("[Book] chosen:") && line.includes("ally boost:protein>#0 ")), "the fight: protein on Kassbi")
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
	let second = null
	for (let now = nextTurn(replay); now !== null && second === null; now = nextTurn(replay)) {
		const ai = now.entity === kassbi.id ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		lines = []
		searches = 0
		horizon = depths[now.start] ?? []
		const bulbTurn = now.entity === BULB && now.round === 1
		const planned = bulbTurn ? plannedDamageOf(kassbi.id) : null
		const effects = [...replay.state.effects.values()].filter((effect) => effect.target === kassbi.id && effect.caster === BULB)
		world.play(now.entity, ai)
		if (bulbTurn) found = { lines, planned }
		if (now.entity === kassbi.id && now.round === 2) second = { effects: effects.map((effect) => effect.type), lines }
	}
	assert.ok(found !== null, "the bulb turn is replayed")
	const next = found.planned?.[0]
	assert.ok(next !== undefined && next.damage > 0 && !next.own?.includes("strength"),
		`Kassbi's plan fires next turn, without his own protein (fiche 188): ${JSON.stringify(found.planned)}`)
	const chosen = found.lines.find((line) => line.startsWith("[Book] chosen:")) ?? assert.fail(found.lines.join("\n"))
	assert.match(chosen, / ally boost:protein>#0 /, `the protein on Kassbi, not on itself: ${chosen}`)
	// Étape 2 : au tour 2 de Kassbi, la protéine du bulbe (posée au combat) est sur lui : la sienne reste bloquée (`bestReadyBoost`), pas doublée.
	assert.ok(second !== null, "Kassbi's turn 2 is replayed")
	assert.deepEqual(second.effects, [38], "the bulb's protein (strength buff, effect 38 of fight.json) is on Kassbi")
	const next2 = second.lines.find((line) => line.startsWith("[Book] chosen:")) ?? assert.fail(second.lines.join("\n"))
	assert.doesNotMatch(next2, /boost:protein/, `Kassbi does not cast his own protein on top: ${next2}`)
})
