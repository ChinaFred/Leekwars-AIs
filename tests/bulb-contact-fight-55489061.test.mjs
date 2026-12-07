import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { depthsOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

const { playBookTurn } = await import("../dist/Brain/BookTurn.js")
const { BookBudget } = await import("../dist/Classes/Plannification/BookBudget.js")
const { bulbReadingOf } = await import("../dist/Classes/Plannification/BookEntities.js")
const { LeekProfile } = await import("../dist/Classes/LeekProfile.js")
const { BULB_WEIGHTS } = await import("../dist/Classes/Plannification/BookObjective.js")
const { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } = await import("../dist/Classes/Plannification/WeightLevels.js")
/** Lecture du contact (fiche 183) : absente du build de départ, le test lit alors null. */
const contactReader = await import("../dist/Classes/Plannification/BulbContact.js").catch(() => null)

// Fiche 183, monde de combat. Combat 55489061 (classé, équipe, version 35, 95d0d4d : GrosPoivreau #0 et ses bulbes glacés #6 et #7, AIcoleek
// #1 et PsyKeDiLeek #2 contre SuperPippin #3, SuperNuage #4 et SuperSoleil #5), rejoué par le banc du dépôt (`scripts/bench/`) avec le build
// testé (`dist/`) ; table des items `data/items-55489061.json` (table publique du jeu lue par le banc, réduite aux puces, armes et invocations
// du combat). Profil de GrosPoivreau à ce combat (`src/Main/GrosPoivreau_Book.ts` en 95d0d4d ; écrit ici : les tests ne dépendent pas des
// réglages de l'éleveur), ses bulbes au profil des bulbes. Manche 8, tour du glacé #7 (objectif : attaquer SuperSoleil #5), invoqué ce tour :
// aucun tir possible à son prochain tour depuis sa case. Au combat (et avec le build de départ, 3561f0d), sa vie comptait son caillou dès ce
// tour (contact 0) : elle valait trop pour une case exposée et il allait en 373, hors de tir. Fiche 183 : son contact est lu depuis sa case
// (forme mesurée, `livingContactOf`) ; il vaut 2, sa vie ne compte que S(2) + S(3) de son caillou, et il va sur une case de tir exposée au
// lieu de 373 (338 au rejeu : danger 472, chance de mort 0,07). Au contact 1 (essai hors dépôt), il va encore en 373.
const BULB_TURN = 456
const fight = readFight("55489061")
const leek = fight.leeks.find((entry) => entry.name === "GrosPoivreau")
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55489061.json", import.meta.url), "utf8")))
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif, kill: KILL.fort, defense: DEFENSE.normal, shield: SHIELD.inclus, selfHeal: SELF_HEAL.accessoire,
	allyHeal: ALLY_HEAL.indifferent, allyBoost: ALLY_BOOST.indifferent, progress: PROGRESS.presse, survival: SURVIVAL.important
})
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

test("fight 55489061, round 8, iced bulb #7: its life reads its contact from its cell (2), and it no longer goes to cell 373 (fiche 183)", () => {
	const real = fight.turns.find((turn) => turn.start === BULB_TURN)
	assert.ok(real.lines.includes("[Team] objective #7: attack #5 value 21.4"), "the fight: order on SuperSoleil #5")
	assert.ok(real.lines.some((line) => line.startsWith("[Book] chosen: [373>373 - dmg 0.0 ")), "the fight: the bulb goes to cell 373 without a shot")
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	let searches = 0
	let horizon = []
	const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
	// Horizon de chaque recherche imposé par le journal du combat, comme le banc.
	if (typeof BookBudget.prototype.deepenOk === "function") BookBudget.prototype.deepenOk = () => horizon[searches] !== false
	// Contact du bulbe lu comme sa vie le lit (`BookPlanner` : `bulbReadingOf`, `livingContactOf`), à l'état du début de son tour.
	const contactOf = (id) => {
		if (contactReader === null || bulbReadingOf === undefined) return null
		let contact = null
		world.play(id, () => { contact = contactReader.livingContactOf(bulbReadingOf(Fight.me, []).body, Fight.getAliveEnemies()) })
		return contact
	}
	let found = null
	for (let now = nextTurn(replay); now !== null && found === null; now = nextTurn(replay)) {
		const ai = now.entity === leek.id ? () => playBookTurn(leekProfile, bulbProfile) : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		const contact = now.start === BULB_TURN ? contactOf(now.entity) : null
		lines = []
		searches = 0
		horizon = depths[now.start] ?? []
		const causes = causesOf(replay.state)
		const start = replay.state.entities.get(now.entity).cell
		const played = world.play(now.entity, ai)
		if (now.start === BULB_TURN) found = { entity: now.entity, round: now.round, causes, lines, calls: played.calls, start, contact }
	}
	assert.ok(found !== null, "the bulb turn is replayed")
	assert.deepEqual([found.entity, found.round], [7, 8], "bulb #7, round 8")
	assert.deepEqual(found.causes, [], "state without known doubt")
	// Fiche 327 : SuperSoleil #5 est hors d'atteinte ce tour, son tir vaut 0 : plus d'ordre de tir (avant : « attack #5 value 21.4 »), même coup joué.
	assert.ok(found.lines.includes("[Team] objective #7: none (no value)"), found.lines.join("\n"))
	const chosen = found.lines.findLast((line) => line.startsWith("[Book] chosen: ")) ?? assert.fail(found.lines.join("\n"))
	const cell = Number(/^\[Book\] chosen: \[(\d+)>/.exec(chosen)?.[1])
	assert.notEqual(cell, 373, `${found.calls.join(", ")}\n${chosen}`)
	assert.notEqual(cell, found.start, "it moves")
	assert.ok(found.calls.includes(`move>${cell}`), found.calls.join(", "))
	assert.match(chosen, / lethal 0\.\d+\]$/, "an exposed cell: the bulb accepts a chance of death")
	assert.equal(found.contact, 2, "its life reads contact 2 from its cell")
})
