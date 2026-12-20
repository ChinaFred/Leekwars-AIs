import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { compareRuns, decisionOf, depthsOf, entriesOf, journalTurns, judge, versionOf } from "../scripts/bench/analysis.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { cooldownOf, createReplay, nextTurn, totalOf, tpOf, turnStates } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Banc de rejeu (`scripts/bench/`) sur le combat 55005067 (Kassbi contre Miroboss, 64 tours), déjà dans le dépôt. La table des armes
// et des puces est fournie ici, au format de l'API publique : ni réseau, ni cache. Valeurs attendues des tours 5 et 36 : celles
// relevées à la main dans tests/combat-book-standoff-fight-55005067.test.mjs (tableau `TURNS`), sauf la recharge de `motivation`.
const fight = JSON.parse(readFileSync(new URL("./data/fight-55005067.json", import.meta.url), "utf8"))
const effect = (id, value1, value2, turns = 0, targets = 31, modifiers = 0) => ({ id, value1, value2, turns, targets, modifiers })
const chip = (id, template, name, cost, cooldown, min_range, max_range, effects, extra = {}) => [id, { id, template, name, cost, cooldown,
	min_range, max_range, launch_type: 7, area: 1, los: true, max_uses: -1, initial_cooldown: 0, team_cooldown: false, effects, ...extra }]
const weapon = (id, item, name, cost, min_range, max_range, effects, extra = {}) => [id, { id, item, template: id, name, cost, min_range,
	max_range, launch_type: 7, area: 1, los: true, max_uses: 2, effects, ...extra }]
const RAW = {
	chips: { chips: Object.fromEntries([
		chip(2, 15, "ice", 4, 0, 0, 8, [effect(1, 17, 2)], { max_uses: 3 }), chip(3, 1, "bandage", 2, 1, 0, 6, [effect(2, 23, 5)]),
		chip(4, 2, "cure", 4, 2, 0, 5, [effect(2, 38, 8)]), chip(6, 7, "flash", 3, 1, 1, 10, [effect(1, 32, 3)], { launch_type: 1, area: 3 }),
		chip(7, 13, "rock", 5, 1, 2, 6, [effect(1, 38, 1)]), chip(8, 24, "protein", 3, 3, 0, 4, [effect(38, 80, 20, 2, 30)]),
		chip(14, 30, "leather_boots", 3, 5, 0, 5, [effect(31, 2, 0, 2, 30)]), chip(15, 33, "motivation", 4, 6, 0, 5, [effect(32, 2, 0, 3, 30)]),
		chip(18, 9, "spark", 3, 0, 0, 10, [effect(1, 8, 8)], { los: false, max_uses: 5 }), chip(21, 19, "helmet", 3, 3, 0, 4, [effect(6, 15, 0, 2, 30)]),
		chip(23, 21, "wall", 3, 3, 0, 3, [effect(5, 4, 1, 2, 30)])
	]) },
	weapons: { weapons: Object.fromEntries([
		weapon(4, 41, "shotgun", 5, 1, 5, [effect(1, 33, 10), effect(27, 25, 0, 1, 31, 1)], { launch_type: 1 }),
		weapon(5, 45, "magnum", 5, 1, 8, [effect(1, 25, 15)]), weapon(15, 108, "broadsword", 5, 1, 1, [effect(1, 39, 2), effect(38, 40, 0, 2, 31, 5)])
	]) },
	summons: { summon_templates: {} }
}
const tables = tablesFrom(RAW)
const chipNamed = (name) => [...tables.chipById.values()].find((item) => item.name === name)
const KASSBI = 0, MIROBOSS = 1
const kassbiTurns = (source = fight) => turnStates(source, tables, (entity) => entity.id === KASSBI).turns

test("replayed state at the start of Kassbi's turns 5 and 36 matches the fight", () => {
	const turns = kassbiTurns()
	assert.equal(turns.length, 64)
	// Aucune cause d'incertitude sur tout le combat : les PT et PM reconstruits valent ceux des 128 actions de fin de tour.
	assert.deepEqual(turns.flatMap((turn) => turn.causes), [])
	const expected = { 5: { tp: 10, enemyLife: 263, shield: 0 }, 36: { tp: 12, enemyLife: 209, shield: 15 } }
	for (const [round, want] of Object.entries(expected)) {
		const { state } = turns.find((turn) => turn.round === Number(round))
		const me = state.entities.get(KASSBI), enemy = state.entities.get(MIROBOSS)
		assert.deepEqual([me.cell, me.life, enemy.cell, enemy.life], [444, 244, 570, want.enemyLife], `turn ${round}: cells and life`)
		assert.equal(tpOf(state, me), want.tp, `turn ${round}: TP (motivation adds 2 at turn 36)`)
		assert.equal(totalOf(state, enemy, "absoluteShield"), want.shield, `turn ${round}: enemy absolute shield`)
	}
	const at = (round) => turns.find((turn) => turn.round === round).state
	assert.equal(cooldownOf(at(5), at(5).entities.get(KASSBI), chipNamed("protein")), 1, "protein cast at turn 3, cooldown 3")
	// Le tableau `TURNS` écrit 3 pour `motivation` au tour 36 : valeur posée à la main (« pas prête »). Moteur : lancée au tour 35,
	// recharge 6, moins 1 au début du tour 36 ; elle est relancée au tour 41 (35 + 6), ce que seule la valeur 5 explique.
	assert.equal(cooldownOf(at(36), at(36).entities.get(KASSBI), chipNamed("motivation")), 5)
	assert.equal(cooldownOf(at(41), at(41).entities.get(KASSBI), chipNamed("motivation")), 0)
	const boost = [...at(36).effects.values()].find((active) => active.target === KASSBI && active.type === 32)
	assert.deepEqual([boost.value, boost.turns], [2, 2], "motivation: 3 turns, one lost at the start of its caster's turn 36")
})

test("a turn the bench cannot reproduce is flagged and leaves the comparisons", () => {
	// Une résurrection (action 105) ajoutée avant le tour 30 : l'état d'une entité ressuscitée n'est pas dans l'action.
	const actions = [...fight.data.actions]
	actions.splice(actions.findIndex((action) => action[0] === 6 && action[1] === 30), 0, [105, MIROBOSS, MIROBOSS, 570, 100, 293])
	const turns = kassbiTurns({ ...fight, data: { ...fight.data, actions } })
	assert.deepEqual(turns.filter((turn) => turn.round < 30).flatMap((turn) => turn.causes), [])
	for (const turn of turns.filter((turn) => turn.round >= 30)) assert.deepEqual(turn.causes, ["résurrection (action 105)"])
	const complete = { lines: ["[Reachable] me:22 (5 MP)", "Operations: 1/2 (50.0%)"], aiError: false, team: false }
	const replayed = { causes: ["résurrection (action 105)"], error: null, lines: ["[Reachable] me:22 (5 MP)"], calls: [], diverged: null }
	assert.equal(judge(complete, replayed), "état non reproduit : résurrection (action 105)")
	// Un code d'action inconnu n'est jamais ignoré en silence.
	const unknown = kassbiTurns({ ...fight, data: { ...fight.data, actions: [[999], ...fight.data.actions] } })
	assert.deepEqual(unknown[0].causes, ["action 999 non gérée"])
})

// Fiche 221 : `EffectNovaDamage` écrit `ActionDamage(NOVA, cible, valeur, 0)` puis appelle `removeLife(0, valeur, …)` : la valeur passe en
// érosion, les PV courants ne bougent pas. Les autres dégâts (101) retirent des PV et leur érosion (4e champ) baisse les PV maximaux.
test("nova damage (action 107) lowers the maximum life only, other damage lowers the life", () => {
	const round = 36
	const withAction = (action) => {
		const actions = [...fight.data.actions]
		actions.splice(actions.findIndex((entry) => entry[0] === 6 && entry[1] === round), 0, action)
		return { ...fight, data: { ...fight.data, actions } }
	}
	const kassbiAt = (source) => {
		const entity = kassbiTurns(source).find((turn) => turn.round === round).state.entities.get(KASSBI)
		return [entity.life, entity.maxLife]
	}
	const [life, maxLife] = kassbiAt(fight)
	assert.ok(maxLife - life >= 30, "Kassbi is hurt at turn 36: a nova of 30 fits under its maximum life")
	assert.deepEqual(kassbiAt(withAction([107, KASSBI, 30, 0])), [life, maxLife - 30])
	assert.deepEqual(kassbiAt(withAction([101, KASSBI, 30, 5])), [life - 30, maxLife - 5])
})

test("the mocked game API follows the real fight, then plays a diverging turn on a copy", async () => {
	const { computeReachableCells } = await import("../dist/Classes/Context/ReachableCells.js")
	const replay = createReplay(fight, tables)
	let turn = nextTurn(replay)
	while (turn.entity !== KASSBI || turn.round !== 5) turn = nextTurn(replay)
	const log = console.log
	const world = installWorld(replay, () => {})
	console.log = log
	let seen = null
	const played = world.play(KASSBI, () => {
		const me = Fight.me, enemy = Fight.getAliveEnemies()[0]
		const spark = me.chips.find((item) => item.name === "spark")
		seen = { cell: [me.cell.id, me.cell.x, me.cell.y], zone: computeReachableCells(me, me.mp).size, reach: me.canUseChip(spark, enemy), results: [] }
		// Le combat : trois étincelles (26, 22 et 18 dégâts). Les deux premières reçoivent le jet réel.
		for (let shot = 0; shot < 2; shot++) seen.results.push([me.useChip(spark, enemy), enemy.life, me.tp])
		// Un déplacement que le combat n'a pas fait : le tour diverge, la suite est jouée à blanc (PT et PM seulement).
		seen.moved = [me.moveToward(Field.cellFromXY(2, 7), 1), me.cell.id, me.mp, me.useChip(spark, enemy), enemy.life, me.tp]
	})
	assert.deepEqual(seen.cell, [444, 2, 6], "cell 444 is (2,6) in the game API, as logged by the fight (safest (2,6))")
	assert.equal(seen.zone, 22, "reachable zone of the fight log: me:22 (5 MP)")
	assert.equal(seen.reach, true)
	assert.deepEqual(seen.results, [[1, 237, 7], [1, 215, 4]])
	assert.deepEqual(seen.moved, [1, 461, 4, 1, 215, 1])
	// Actions faites (réelles puis à blanc), cible lue sur la case, et PT, PM dépensés : la décision rejouée que rend `rejeu-tour.mjs`.
	const shot = { type: "chip", item: "spark", cell: 570, target: "Miroboss#1", tp: 3 }
	assert.deepEqual(played, {
		calls: ["spark@570", "spark@570", "move>461", "spark@570"], diverged: "move>461",
		actions: [shot, shot, { type: "move", from: 444, to: 461, mp: 1 }, shot], spent: { tp: 9, mp: 1 }
	})
	// L'état réel n'a pas suivi la copie : au tour suivant de Kassbi, il est celui du combat (trois étincelles, Kassbi resté en 444).
	turn = nextTurn(replay)
	while (turn.entity !== KASSBI) turn = nextTurn(replay)
	assert.deepEqual([turn.round, replay.state.entities.get(KASSBI).cell, replay.state.entities.get(MIROBOSS).life], [6, 444, 197 + 24])
})

test("self-validation: a turn is valid only when the replay gives the lines of the fight log", () => {
	const lines = ["[Reachable] me:22 (5 MP), enemy#1:42 (5 MP)", "[Threat] 22/22 cells, danger max 474.0 min 0.0",
		"[Book] profile weights attack 1: depth 3, 5 plans, 1621 work units, 4 tables", "[Book] beam 57.8: [444>444 spark dmg 19.0 s 57.8]",
		"[Book] chosen: [444>444 spark+spark+spark dmg 57.8 heal 0.0 danger 0 s 57.8]", "[Book] planning ops: 524366, plan found",
		"[History] T5 TP 9/10 MP 0/5 dealt 66 taken 0 passive 0 | spark:1:26", "Operations: 1269345/2000000 (63.5%)"]
	const real = { lines, aiError: false, team: false }
	const replayed = (changed = {}) => ({ causes: [], error: null, calls: ["spark@570", "say"], diverged: null, round: 5, start: 62,
		lines: lines.map((line) => changed[line.split(/[ :]/)[1]] ?? line.replace("planning ops: 524366", "planning ops: 0").replace(", 4 tables", ", 1 tables")) })
	assert.equal(judge(real, replayed()), null, "operations and table count are not compared, work units are")
	assert.equal(judge(real, replayed({ "profile": "[Book] profile weights attack 1: depth 3, 5 plans, 1700 work units" })), "écart : profil, profondeur ou unités de travail")
	// Les poids du profil ne sont pas comparés : leur unité change d'un build à l'autre (fiche 116 : `defense` 0,5 -> 1, même score).
	assert.equal(judge(real, replayed({ "profile": "[Book] profile weights attack 1, defense 1: depth 3, 5 plans, 1621 work units" })), null)
	assert.equal(judge(real, replayed({ "profile": "[Book] profile damage: depth 3, 5 plans, 1621 work units" })), "écart : profil, profondeur ou unités de travail")
	assert.equal(judge(real, replayed({ "chosen": "[Book] chosen: [444>444 rock dmg 38.0 s 38.0]" })), "écart : plan choisi")
	assert.equal(judge(real, replayed({ "chosen": "[Book] chosen: [444>444 rock dmg 38.0 s 38.0]" }), true), "mémoire du rejeu faussée par un tour précédent non reproduit")
	const cut = { ...real, lines: ["SEARCH CUT [livre] cause=operations reserve (global cap) ops=1900000/2000000 profondeur=3 niveau_atteint=2", ...lines] }
	assert.equal(judge(cut, replayed({ "profile": "[Book] profile weights attack 1: depth 3, 5 plans, 9000 work units" })),
		"recherche coupée par les opérations en combat ([livre] cause=operations reserve)")
	assert.equal(judge({ ...real, lines: lines.slice(0, 5) }, replayed()), "journal du combat absent ou tronqué pour ce tour")
	assert.equal(judge(real, undefined), "tour absent du rejeu")
	// Horizon : le 3e tour simulé n'est rouvert au rejeu que si le combat l'a atteint.
	assert.deepEqual(depthsOf(["[Book] profile a: depth 2, 5 plans, 9 work units, skipped level 3: budget", "[Book] profile b: depth 3, 5 plans, 9 work units"]), [false, true])
	// Décision comparée : la clé du tour 1 sans ses valeurs, et les actions appelées (sans les paroles).
	assert.deepEqual(decisionOf(replayed()), { key: "444>444 spark+spark+spark", actions: "spark@570", total: 57.8, depth: 3, work: 1621 })
	const other = replayed({ "chosen": "[Book] chosen: [444>444 rock dmg 38.0 s 38.0]" })
	const rows = compareRuns([62], { turns: [replayed()] }, { turns: [{ ...other, calls: ["rock@570"] }] })
	assert.deepEqual(rows.map((row) => [row.round, row.keyChanged, row.actionsChanged, row.faithful, row.after.key]), [[5, true, true, true, "444>444 rock"]])
})

test("fight log turns: lines of one entity between its turn start and the next one", () => {
	const data = { leeks: [{ id: 0, farmer: 7 }, { id: 1, farmer: 8 }, { id: 2, farmer: 7, summon: true, owner: 0 }],
		actions: [[0], [7, 0], [203, "a"], [8, 0, 10, 5], [7, 2], [1002, 2], [8, 2, 4, 3], [7, 1], [8, 1, 10, 5], [6, 2], [7, 0], [8, 0, 10, 5]] }
	// Le journal range les lignes d'un bulbe sous l'identifiant de son invocateur.
	const journal = { 1: [[0, 1, "first"]], 2: [[0, 1, "second"]], 4: [[0, 1, "bulb"]], 7: [[1, 1, "enemy"]], 10: [[0, 1, "third"]] }
	assert.deepEqual(journalTurns({ data }, journal, 7).map((turn) => [turn.entity, turn.round, turn.start, turn.end, turn.aiError, turn.lines]),
		[[0, 1, 1, 4, false, ["first", "second"]], [2, 1, 4, 7, true, ["bulb"]], [0, 2, 10, 12, false, ["third"]]])
})

// Numérotation des versions (demande de l'éleveur, 3 décembre 2026) : la ligne du tour 1 devient `Version : <numéro> (<commit>) — …` ; le banc
// lit toujours le commit, dans l'ancien format comme dans le nouveau.
test("versionOf: the commit of the fight, from the old `Version : <commit>` line and the numbered `Version : <n> (<commit>)` line", () => {
	const journal = (text) => ({ 1: [[0, 1, "=== KASSBI BOOK TURN START ==="], [0, 1, text]] })
	assert.equal(versionOf(journal("Version : 5b353d5 — Le soin des soigneurs ennemis est prévu comme le jeu")), "5b353d5")
	assert.equal(versionOf(journal("Version : 1 (5b353d5) — Le soin des soigneurs ennemis est prévu comme le jeu")), "5b353d5")
	assert.equal(versionOf(journal("Version : 12 (abcdef0) — x")), "abcdef0")
	assert.equal(versionOf(journal("Version : locale (non déployée)")), "locale")
	assert.equal(versionOf({ 1: [[0, 1, "[Book] chosen"]] }), null)
})

test("entriesOf: each leek is replayed with its own AI first, then Kassbi_Book", () => {
	assert.deepEqual(entriesOf("Kassbi"), ["Kassbi_Book"])
	assert.deepEqual(entriesOf("Poireautecteur"), ["Poireautecteur_Book", "Kassbi_Book"])
	assert.deepEqual(entriesOf("GrosPoivreau"), ["GrosPoivreau_Book", "Kassbi_Book"])
	assert.deepEqual(entriesOf("PsyKeDiLeek"), ["Psykedeleek_Book", "Kassbi_Book"])
	assert.deepEqual(entriesOf("AIcoleek"), ["Alcoleek_Book", "Kassbi_Book"])
	assert.deepEqual(entriesOf("Poireaujectile"), ["Poireaujectile_Book", "Kassbi_Book"])
	assert.deepEqual(entriesOf("Opioleek"), ["Opioleek_Book", "Kassbi_Book"])
	assert.deepEqual(entriesOf("Poireaudige"), ["Poireaudige_Book", "Kassbi_Book"])
	assert.deepEqual(entriesOf("Inconnu"), ["Kassbi_Book"])
})
