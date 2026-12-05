import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 308, monde de combat. Combat 55133601 (J5.1, ad5441b, combat d'éleveur : Kassbi #0 et Poireautecteur #1), rejoué comme le banc du dépôt
// (`scripts/bench/` : état reconstruit de `fight.json` archivé, vrai `turn()` de Kassbi et l'IA que `me.summon` donne à ses bulbes) avec le
// build testé (`dist/`). Table des items du combat : `data/items-55133601.json`, extraite de la table publique du jeu (`/api/chip/get-all`,
// `/api/weapon/get-all`, `/api/summon/get-templates`). Tour du bulbe #12 à la manche 40 : le plan de Kassbi se lance sa propre protéine à son
// tour suivant (3 PT sur 12, 278,5 dégâts prévus). Combat et build de départ (a44b1be) : le bulbe lançait la sienne sur Kassbi (72,8, empilement
// supposé). Fiche 308 : sa protéine ne valait rien ce tour-là ; son objectif était le bandage de Kassbi blessé (2 x 31,6 = 63,2). Fiche 311
// (réécrit, décision de l'éleveur, question 17 : compter les PT épargnés) : sans empilement, elle vaut les 3 PT qu'elle épargne à Kassbi,
// 0,88 x 278,5 / 12 x 3 = 61,3, plus le modèle de contact au 2e tour couvert : 80,6, devant le bandage ; le bulbe la lance sur Kassbi.
// Fiche 217 (réécrit) : avec l'ennemi qui peut garder sa distance, le Kassbi rejoué ne suit plus le chemin du rejeu de c2ecc0a (autres choix
// dès le T6 ; combat d'éleveur, messages absents : ce chemin quittait déjà le combat) et son plan de la manche 40 n'est plus celui-là. Le plan
// que donnait c2ecc0a est posé tel quel avant le tour du bulbe (`notePlannedDamage`) : le test juge la protéine du bulbe pour ce plan.
// Fiche 153 (réécrit) : la protéine vaut ce gain à la part servie des boosts de dégâts de Kassbi. Ce que le Kassbi rejoué en a appris est
// effacé avant le tour du bulbe (`resetAidShare`) : son chemin quitte le combat dès le T6, ses tirs y sont joués à blanc (aucun dégât infligé),
// sa mémoire ne dirait rien de vrai. À l'a priori mesuré (0,587) : objectif 121,0 x 0,587 = 71,0, encore devant le bandage (63,2) ; étape
// 80,6 x 0,587 = 47,3. Fiche 321 (réécrit) : au faisceau, son 2e tour couvert (modèle de contact, 19,3 sur 80,6) au poids de son tour relatif
// au lancer (0,6) : (61,3 + 0,6 x 19,3) x 0,587 = 42,8 ; l'objectif (hors faisceau, sans poids) reste 71,0.
const PLAN_ROUND_40 = [{ damage: 278.51624999999996, strength: 310, tp: 12, own: ["strength"], cast: [{ stat: "strength", cost: 3 }] }]
const fight = readFight("55133601")
const kassbi = fight.leeks.find((entry) => entry.name === "Kassbi")
const itemsFile = fileURLToPath(new URL("./data/items-55133601.json", import.meta.url))
const BULB_TURN = 1590

test("fight 55133601, round 40, bulb #12: Kassbi plans his own protein: the bulb's protein is worth the PT it saves him (fiches 308, 311)", async () => {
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
	const { notePlannedDamage, plannedDamageOf } = await dist("Classes/Plannification/AllySupport.js")
	const { resetAidShare } = await dist("Classes/Context/AidShare.js")
	let turn
	for (const entry of entriesOf(kassbi.name)) {
		try { ({ turn } = await dist(`Main/${entry}.js`)) } catch (error) { if (error.code === "ERR_MODULE_NOT_FOUND") continue; throw error }
		break
	}
	let found = null
	for (let now = nextTurn(replay); now !== null && found === null; now = nextTurn(replay)) {
		// Fiche 133 : le bulbe suivant vaut aussi son soin ; manche 31, le Kassbi rejoué invoque #12 en 566 depuis 565 (au combat : en 549
		// depuis 601), le monde ne lui donne donc pas d'IA. Tous les bulbes de Kassbi reçoivent la même (`BookTurn.ts`, `playBulbTurn`) :
		// celle d'un autre de ses bulbes.
		const own = replay.state.entities.get(now.entity)?.owner === kassbi.id ? world.bulbAIs.values().next().value : undefined
		const ai = now.entity === kassbi.id ? turn : world.bulbAIs.get(now.entity) ?? own
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		lines = []
		searches = 0
		horizon = depths[now.start] ?? []
		if (now.start === BULB_TURN) { notePlannedDamage(kassbi.id, PLAN_ROUND_40); resetAidShare() }
		const planned = now.start === BULB_TURN ? plannedDamageOf(kassbi.id) : null
		world.play(now.entity, ai)
		if (now.start === BULB_TURN) found = { entity: now.entity, round: now.round, lines, planned }
	}
	assert.ok(found !== null, "the bulb turn is replayed")
	assert.deepEqual([found.entity, found.round], [12, 40])
	assert.ok(found.planned?.[0]?.own?.includes("strength"), `Kassbi's plan boosts his strength at his next turn: ${JSON.stringify(found.planned)}`)
	assert.deepEqual(found.planned[0].cast, [{ stat: "strength", cost: 3 }], "he casts it at that turn: 3 PT")
	assert.ok(found.lines.includes("[Team] objective #12: boost:protein #0 value 71.0"), found.lines.join("\n"))
	const chosen = found.lines.find((line) => line.startsWith("[Book] chosen:")) ?? assert.fail(found.lines.join("\n"))
	assert.match(chosen, / ally boost:protein>#0 42\.8 x0\.59 /, "the protein on Kassbi, at the value of the PT it saves him, at its served share")
})
