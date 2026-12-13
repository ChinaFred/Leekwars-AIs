import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 328 (ticket HQ #103). Combat 55699324 (v46.1, fa3187a, Kassbi seul contre AIcoleek), rejoué par le banc du dépôt avec le build testé
// (`dist/`), table des items `data/items-55699324.json` (table publique du jeu). Kassbi est en 578 de T12 à T16 ; ses bulbes (#3, #4, puis #5
// invoqué en T13) le soignent au bandage (34,0) depuis les cases du couloir qui mène à son tir du tour 2 (saut en 423 ou 422, épée ou
// stalactite, 295 à 300 dégâts). Avant la fiche (2355540, le combat réel) : T12 #4 en 508 et #3 en 526 (à eux deux, les deux couloirs), T13 #4 en
// 561 et #3 en 473, T14 #3 en 509 (avec 508 et 544), T15 #3 en 473 : la route est fermée à chaque tour, Kassbi ne tire pas. Depuis : Kassbi
// publie sa route et les dégâts perdus par case (`[Book] route`) ; ses bulbes soignent autant depuis une case qui ne la ferme pas.
const fight = readFight("55699324")
const leek = fight.leeks.find((entry) => entry.name === "Kassbi")
const ROUTE_422 = "561>544>526>509>491>473>422"
const ROUTE_423 = "561>544>526>509>492>474>423"
/**
 * Route du tour 2 que Kassbi publie et ses cases qui la ferment seules, par tour. Dégâts de la route (et perdus par case fermante) : 299,7 par
 * 423, 295,2 par 422 au combat ; depuis la Perfusion jouable (13 décembre 2026), le rejeu diverge de T6 et Kassbi y relance la protéine en T13 :
 * ses dégâts prévus changent (356,9), pas ses cases. Le test lit les dégâts de la ligne `[Book] route` et les retrouve sur chaque case fermante.
 * `listed` : cases fermantes de la ligne, si elles diffèrent : en T12, le faisceau a désormais un tour 2 au même tour 1 qui évite 474 et 423.
 */
const ROUTES = {
	12: { route: ROUTE_423, closing: [561, 474, 423], listed: [561] },
	13: { route: ROUTE_422, closing: [561, 473, 422] },
	14: { route: ROUTE_422, closing: [561, 473, 422] },
	15: { route: ROUTE_423, closing: [561, 474, 423] }
}

test("fight 55699324, turns 12 to 15: Kassbi's bulbs heal him as much, from cells that leave his turn-2 route open (fiche 328)", async () => {
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")),
		tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55699324.json", import.meta.url), "utf8"))))
	let lines = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	const dist = fileURLToPath(new URL("../dist/", import.meta.url))
	const load = (path) => import(pathToFileURL(`${dist}${path}`).href)
	let turn
	for (const entry of entriesOf(leek.name)) {
		try { ({ turn } = await load(`Main/${entry}.js`)); break }
		catch (error) { if (error.code !== "ERR_MODULE_NOT_FOUND") throw error }
	}
	const { playBulbTurn } = await load("Team/BulbTurn.js")
	const { LeekProfile } = await load("Classes/LeekProfile.js")
	const { BULB_WEIGHTS } = await load("Classes/Plannification/BookObjective.js")
	const bulbProfile = new LeekProfile(BULB_WEIGHTS)
	const played = []
	const diverged = []
	for (let now = nextTurn(replay); now !== null && now.round <= 15; now = nextTurn(replay)) {
		if (replay.state.entities.get(now.entity)?.alive !== true) continue
		let ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
		// Bulbe de Kassbi dont l'invocation a divergé au rejeu : l'IA des bulbes du build.
		if (ai === undefined && fight.owners.get(now.entity) === leek.id) {
			diverged.push(now.entity)
			world.bulbAIs.set(now.entity, ai = () => playBulbTurn(bulbProfile))
		}
		if (ai === undefined) continue
		const causes = causesOf(replay.state)
		lines = []
		const run = world.play(now.entity, ai)
		if (now.round >= 12) played.push({ round: now.round, entity: now.entity, causes, lines: [...lines], calls: run.calls })
	}
	// Profils de référence des tests (`reference-profiles.mjs`) : une invocation diverge, son bulbe reçoit l'IA des bulbes du build. Avant la
	// Perfusion jouable sur moi (13 décembre 2026, `BeamAimedCare.ts`) : #3 (T5) ; depuis, Kassbi lance la Perfusion de T6 à T15 et, en T13,
	// la protéine avant son bulbe : c'est #5 (T13, même case 543) qui diverge. Les tours des bulbes de T12 à T15 sont les mêmes.
	assert.deepEqual(diverged, [5], "diverged summons")
	const bulbs = played.filter((entry) => entry.entity !== leek.id)
	assert.deepEqual(bulbs.map((entry) => `T${entry.round} #${entry.entity}`),
		["T12 #4", "T12 #3", "T13 #5", "T13 #4", "T13 #3", "T14 #5", "T14 #4", "T14 #3", "T15 #5", "T15 #4", "T15 #3"])
	for (const entry of played) assert.deepEqual(entry.causes, [], `T${entry.round} #${entry.entity} starts from a certain state`)
	for (const entry of bulbs) {
		const where = `T${entry.round} #${entry.entity}`
		const chosen = entry.lines.find((line) => line.startsWith("[Book] chosen"))
		assert.ok(chosen !== undefined, `${where}\n${entry.lines.join("\n")}`)
		assert.match(chosen, / ally heal:bandage>#0 34\.0 /, `${where}: the same bandage on Kassbi: ${chosen}`)
		const final = Number(/^\[Book\] chosen[^:]*: \[\d+>(\d+)/.exec(chosen)[1])
		assert.ok(!ROUTES[entry.round].closing.includes(final), `${where}: ${final} closes his route ${ROUTES[entry.round].route}`)
		// Avec les cases finales des bulbes qui ont joué avant lui dans la manche : sa case finale ne retire aucun dégât à Kassbi.
		for (const line of entry.lines.filter((text) => text.startsWith("[Bulb] exit: chief #0 turn-2 route"))) {
			assert.ok(line.startsWith(`[Bulb] exit: chief #0 turn-2 route ${ROUTES[entry.round].route} dmg `), `${where}: ${line}`)
			assert.match(line, /, final \d+ (off|on it \(-0\.0\));/, `${where}: ${line}`)
		}
	}
	for (const entry of played.filter((item) => item.entity === leek.id)) {
		const { route, closing, listed = closing } = ROUTES[entry.round]
		const line = entry.lines.find((text) => text.startsWith("[Book] route"))
		const lost = /^\[Book\] route: turn 2 via [\d>]+ dmg (\d+\.\d)/.exec(line ?? "")?.[1] ?? assert.fail(`T${entry.round}: ${line}`)
		assert.equal(line.replace(/; \d+ ops$/, ""), `[Book] route: turn 2 via ${route} dmg ${lost}; closing cells ${listed.map((id) => `${id} -${lost}`).join(", ")}`,
			`T${entry.round}`)
		assert.ok(entry.lines.some((text) => /^\[Book\] allies block: \d+ of 16 cells \(#3 #4( #5)?\); \d+ ops$/.test(text)), `T${entry.round}: allies block`)
	}
})
