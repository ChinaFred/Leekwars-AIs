import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 140. Combat 55176457 (J7, b473dad, Kassbi seul contre Evoleektion, soigneur qui n'attaque jamais ; nul), rejoué comme le banc du
// dépôt (`scripts/bench/` : état reconstruit de `fight.json` archivé, vrai `turn()` de Kassbi et tours de ses bulbes) avec le build testé
// (`dist/`), chaque recherche de Kassbi bornée à la profondeur que le journal du combat a atteinte (coupée par les opérations : depth 1 dès
// le tour 14). Table des items : `data/items-55176457.json`, extraite de la table publique du jeu (`/api/chip/get-all`, `/api/weapon/get-all`,
// `/api/summon/get-templates`, 1er décembre 2026).
// Tour 25, en duel au risque × 0 : Kassbi avance de 378 à 432, tire 3 étincelles sur Evoleektion #1 (à 10 cases de 432, 13 de 378) et revient
// sur 378 (41 allers-retours de T24 à T64). La fiche 138 (le repli paie les pas qu'il perd depuis sa case de tir) n'y changeait rien : la zone
// de tir était unique pour tous les visés, et le bulbe #5 d'Evoleektion (9 PV), à portée d'étincelle de 378, mettait 378 dans la zone (progrès
// 0 à 432 comme à 378). Une zone par ennemi visé, pesée par le meilleur tir sur lui : celle d'Evoleektion vaut 287,5, celles des bulbes #5 et
// #6 13,5 et 4,5 (9 et 3 PV, prime de mise à mort) ; le repli perd 3 pas vers Evoleektion, 2,84 pas pesés (− 3,55 points) : Kassbi reste
// sur une case de tir.
const fight = readFight("55176457")
const leek = fight.leeks.find((entry) => entry.name === "Kassbi")
const itemsFile = fileURLToPath(new URL("./data/items-55176457.json", import.meta.url))
const ROUND = 25

/** Rejoue le combat jusqu'au tour `round` de Kassbi, profondeur du journal ; rend le journal de ce tour et sa case de départ. */
async function replayTurn(round) {
	const depthsAt = new Map(fight.turns.filter((turn) => turn.entity === leek.id).map((turn) => [turn.start,
		turn.lines.filter((line) => line.startsWith("[Book] profile")).map((line) => Number(/: depth (\d+),/.exec(line)[1]))]))
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), tablesFrom(JSON.parse(readFileSync(itemsFile, "utf8"))))
	let lines = []
	let searches = 0
	let depths = []
	const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
	Object.defineProperty(Object.getPrototypeOf(globalThis.Bulb.prototype), "farmerID", {
		configurable: true, get() { return replay.state.entities.get(this.id)?.farmer ?? null }
	})
	globalThis.Network.getMessages = () => []
	const dist = (path) => import(new URL(`../dist/${path}`, import.meta.url).href)
	// Profondeur du journal : hors du jeu rien ne coupe la recherche ; la garde du premier parent d'un niveau (`runBeam`, `remainingOps()` comparé
	// au coût d'un nœud) répond « plus d'opérations » au niveau qui suit la profondeur atteinte en combat. Ses autres appels gardent leur valeur.
	const beamFile = fileURLToPath(new URL("../dist/Classes/Plannification/BookBeam.js", import.meta.url))
	const guardLine = readFileSync(beamFile, "utf8").split("\n").findIndex((line) => line.includes("remainingOps() < Math.max(1, nodeOps")) + 1
	assert.ok(guardLine > 0, "the level guard of runBeam is found in the build")
	const { BookBudget } = await dist("Classes/Plannification/BookBudget.js")
	const remaining = BookBudget.prototype.remainingOps
	let level = { search: -1, k: 0 }
	BookBudget.prototype.remainingOps = function () {
		if (new Error().stack.includes(`BookBeam.js:${guardLine}:`)) {
			if (level.search !== searches) level = { search: searches, k: 0 }
			level.k++
			if (depths[searches] !== undefined && level.k >= depths[searches]) return -1
		}
		return remaining.call(this)
	}
	let turn
	for (const entry of entriesOf(leek.name)) {
		try { ({ turn } = await dist(`Main/${entry}.js`)) } catch (error) { if (error.code === "ERR_MODULE_NOT_FOUND") continue; throw error }
		break
	}
	for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
		const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		lines = []
		searches = 0
		depths = depthsAt.get(now.start) ?? []
		const causes = causesOf(replay.state)
		const start = replay.state.entities.get(now.entity).cell
		world.play(now.entity, ai)
		if (now.entity === leek.id && now.round === round) return { lines, start, causes, real: fight.turns.find((entry) => entry.start === now.start) }
	}
	return null
}

test("fight 55176457, turn 25 of Kassbi, duel at risk x0: one firing zone per target, the sparks are fired and Kassbi no longer goes back to 378 (fiche 140)", async () => {
	const found = await replayTurn(ROUND)
	assert.ok(found !== null, "the turn is replayed")
	const { lines, start, causes, real } = found
	assert.deepEqual(causes, [], "turn 25 starts from a certain state")
	assert.equal(start, 378)
	assert.ok(real.lines.some((line) => line.startsWith("[Book] chosen: [432>378 spark+spark+spark dmg 63.6 heal 0.0 danger 0 ")), "the fight went back to 378")
	const profile = lines.find((line) => line.startsWith("[Book] profile")) ?? assert.fail(lines.join("\n"))
	assert.match(profile, /: depth 1, .* duel \+2 \(accept 1\.5, risk x0\)$/, "journal depth, duel at risk x0")
	const chosen = lines.find((line) => line.startsWith("[Book] chosen:")) ?? assert.fail(lines.join("\n"))
	assert.match(chosen, /^\[Book\] chosen: \[430>430 spark\+spark\+spark dmg 63\.6 /, `the sparks are fired and Kassbi stays on his firing cell (before: 432>378): ${chosen}`)
	assert.ok(lines.includes("[Book] walk zones: fire>#1 287.5 at 3, fire>#5 13.5 at 0, fire>#6 4.5 at 1"), lines.filter((line) => line.startsWith("[Book]")).join("\n"))
})
