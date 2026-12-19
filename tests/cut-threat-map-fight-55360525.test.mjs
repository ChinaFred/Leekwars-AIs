import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 159 : combat 55360525 (version 3, 1a77a01, Kassbi #0 et Poireautecteur #1 contre PoyPoyLeek et PoyPoyLeekMini), rejoué par le banc du
// dépôt (`scripts/bench/`) avec le build testé (`dist/`), et ce que le banc ne fait pas : chaque tour de Poireautecteur reçoit les messages
// d'équipe que le journal du combat lui a affichés (profil et ordre de Kassbi) et les entités portent leur éleveur (`farmerID`), comme
// tests/follower-objective-fight-55154146.test.mjs. Table des items `data/items-55360525.json`, extraite de la table publique du jeu
// (`/api/chip/get-all`, `/api/weapon/get-all`, `/api/summon/get-templates`, 4 décembre 2026).
// Au tour 2, la carte de danger de Poireautecteur (1 M d'opérations) a été coupée au plafond (`OPS_BUDGET.THREAT_MAP`) après 43 de ses 61 cases :
// le livre rendait la main (`truncated data`), le plan B avançait à l'aveugle de 6 PM sur (1,0) (case 324, non lue ; 411 de danger sur la carte
// complète), 0 PT sur 12 ; 609 -> 215 PV au tour suivant. Hors du jeu la carte n'est pas coupée : le test la coupe comme le combat, aux 43
// premières cases de son parcours (coût croissant). Après : le livre joue, les 18 cases non lues lues au plus fort danger de l'anneau (439,2 sans
// coffre). Il recule sur une case lue plus sûre ; il ne dépense pas ses PT : son score n'y trouve rien qui vaille (PoyPoyLeek porte 73 de bouclier
// absolu, PoyPoyLeekMini est à 10 PM, Kassbi n'est pas menacé là où le casque l'atteindrait). Le brief demandait des PT dépensés : ce serait une
// règle à côté du score, non faite.
const fight = readFight("55360525")
const leek = fight.leeks.find((entry) => entry.name === "Poireautecteur")
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55360525.json", import.meta.url), "utf8")))
const READ = 43
const MESSAGE = /^\[Team\] message from #(\d+) type (\d+): (.*)$/

/** Lignes des tours 1 et 2 de Poireautecteur ; au tour 2, sa carte de danger est coupée après `READ` cases (`unread`, `dangers` : carte complète). */
async function turns() {
	const inbox = new Map(fight.turns.filter((turn) => turn.entity === leek.id).map((turn) => [turn.start, turn.lines.map((line) => MESSAGE.exec(line))
		.filter((match) => match !== null).map((match) => ({ author: { id: Number(match[1]) }, type: Number(match[2]), params: JSON.parse(match[3]) }))]))
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	let box = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	Object.defineProperty(Object.getPrototypeOf(globalThis.Bulb.prototype), "farmerID", {
		configurable: true, get() { return replay.state.entities.get(this.id)?.farmer ?? null }
	})
	globalThis.Network.getMessages = () => box
	const dist = fileURLToPath(new URL("../dist/", import.meta.url))
	let turn
	for (const entry of entriesOf(leek.name)) {
		try { ({ turn } = await import(pathToFileURL(`${dist}Main/${entry}.js`).href)); break }
		catch (error) { if (error.code !== "ERR_MODULE_NOT_FOUND") throw error }
	}
	const { enemyMemory } = await import("../dist/Brain/TurnObservation.js")
	const played = new Map()
	const unread = []
	const dangers = new Map()
	for (let now = nextTurn(replay); now !== null && now.round <= 2; now = nextTurn(replay)) {
		const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		const causes = causesOf(replay.state)
		lines = []
		box = now.entity === leek.id ? inbox.get(now.start) ?? [] : []
		const original = enemyMemory.getThreatMap
		if (now.entity === leek.id && now.round === 2) {
			// La carte du tour, coupée comme en combat : les entrées au-delà des `READ` premières sont retirées de la table que lisent aussi ses
			// relectures (`withoutBodies`, `collateralAt`), et elle se dit coupée.
			enemyMemory.getThreatMap = function () {
				const map = original.call(this)
				if (map !== null && !map.truncated) {
					for (const entry of map.byKey.values()) dangers.set(entry.cell.id, entry.danger)
					for (const [key, entry] of [...map.byKey].slice(READ)) { unread.push({ id: entry.cell.id, cost: entry.mpCost }); map.byKey.delete(key) }
					map.truncated = true
					map.cachedMax = null
					map.cachedMin = null
				}
				return map
			}
		}
		try { world.play(now.entity, ai) }
		finally { enemyMemory.getThreatMap = original }
		if (now.entity === leek.id) played.set(now.round, { causes, lines: [...lines] })
	}
	return { played, unread, dangers }
}

test("fight 55360525, Poireautecteur: complete map on turn 1, same turn; map cut after 43 of 61 cells on turn 2, the book plays a read, safer cell", async () => {
	const { played, unread, dangers } = await turns()
	const one = played.get(1)
	const two = played.get(2)
	assert.ok(one !== undefined && two !== undefined, "turns 1 and 2 of Poireautecteur are played")
	assert.deepEqual(one.causes, [], "turn 1 starts from a certain state")
	assert.deepEqual(two.causes, [], "turn 2 starts from a certain state")
	// Poireautecteur avait 1 cœur : sa carte ne compte que l'ennemi le plus proche (`ENEMIES_PER_CORE`), anneau 439,2 -> 415,8.
	// Garde : carte complète, le tour du combat (boots, puis 6 PM), aucune lecture de carte coupée.
	assert.ok(!one.lines.some((line) => line.startsWith("[Book] cut threat map")), "complete map: no cut-map reading")
	assert.equal(one.lines.find((line) => line.startsWith("[Book] chosen")), "[Book] chosen: [321>321 - boost:leather_boots dmg 0.0 heal 0.0 danger 0 s 7.5]")
	// Tour 2 : 18 cases non lues, dont celles à 6 PM ; avant la fiche, le livre rendait la main et le plan B allait sur (1,0), l'une d'elles.
	assert.equal(unread.length, 18)
	const far = new Set(unread.filter((cell) => cell.cost === 6).map((cell) => cell.id))
	assert.ok(far.has(324), "(1,0), the plan B cell of the fight, is an unread cell at 6 MP")
	const lines = two.lines
	// Fiche 221 (réécrit) : même objectif, valeur 17,7 -> 26,8 : la perte attendue de Kassbi à deux poireaux (a priori 0,252 -> 0,381, n^-0,4).
	assert.ok(lines.includes("[Team] objective #1: protect:helmet #0 value 26.8"), "follower of Kassbi, as in the fight")
	assert.ok(!lines.some((line) => line.includes("cause=truncated data")), "avant : SEARCH CUT [livre] cause=truncated data (carte de danger), plan B")
	assert.ok(!lines.some((line) => line.startsWith("[Reserve] start")), "no plan B")
	assert.ok(lines.includes("[Book] cut threat map: 43/61 cells read; 18 unread read at the ring max 415.8 (13 ring cells)"),
		lines.filter((line) => line.startsWith("[Book]")).join("\n"))
	const chosen = /^\[Book\] chosen: \[(\d+)>(\d+) /.exec(lines.find((line) => line.startsWith("[Book] chosen")) ?? "")
	assert.ok(chosen !== null, "the book chooses a plan")
	const final = Number(chosen[2])
	assert.ok(!far.has(final), `the plan does not end on an unread cell at 6 MP: ${chosen[0]}`)
	assert.ok(dangers.get(final) < dangers.get(324), `complete map: its final cell (${dangers.get(final)}) is safer than the plan B cell (${dangers.get(324)})`)
	assert.ok(lines.some((line) => /^\[History\] T2 TP \d+\/12 MP \d+\/6 /.test(line)), "the book plan is executed")
})
