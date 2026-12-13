import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { readFight } from "./helpers/fixture-fights.mjs"
import { tablesFrom } from "../scripts/bench/items.mjs"
import { causesOf, createReplay, nextTurn } from "../scripts/bench/replay-state.mjs"
import { installWorld } from "../scripts/bench/world.mjs"

// Fiche 322 : combat d'équipe 55408667 (version 20), rejoué par le banc du dépôt (`scripts/bench/`) avec le build testé (`dist/`) ; table des
// items `data/items-55408667.json` (table publique du jeu, 5 décembre 2026). Au tour 3, 4 poireaux ennemis (#5, #6, #7, #9) et leur tourelle
// (#10) étaient 5 cibles : la tourelle comptait comme un poireau, le livre de GrosPoivreau rendait null (`enemies bound (5 > 4)`) et le plan B
// avançait de 3 PM sans employer un PT sur 14. Tuer les 4 poireaux gagne (règle de la tourelle) : elle s'écarte du plafond, source de danger
// seulement. Son équipement n'est pas dans `fight.json` : sa part du danger vaut 0 dans le rejeu.
const items = tablesFrom(JSON.parse(readFileSync(new URL("./data/items-55408667.json", import.meta.url), "utf8")))

/** Lignes du tour `round` de `name` (IA `Main/<entry>.js`), rejoué avec ses bulbes ; les alliés suivent le combat. */
async function leekTurn(id, name, entry, round) {
	const fight = readFight(id)
	const leek = fight.leeks.find((candidate) => candidate.name === name)
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	const world = installWorld(replay, (text) => lines.push(text), null)
	const { turn } = await import(pathToFileURL(`${fileURLToPath(new URL("../dist/", import.meta.url))}Main/${entry}.js`).href)
	let played = null
	for (let now = nextTurn(replay); now !== null && now.round <= round; now = nextTurn(replay)) {
		const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		const causes = causesOf(replay.state)
		lines = []
		world.play(now.entity, ai)
		if (now.entity === leek.id && now.round === round) played = { causes, lines: [...lines] }
	}
	assert.ok(played !== null, `${name} plays turn ${round} of ${id}`)
	assert.deepEqual(played.causes, [], `turn ${round} of ${id} starts from a certain state`)
	return played.lines
}

test("fight 55408667, turn 3, four leeks and their turret: GrosPoivreau's book plays, the nearer turret keeps its place", async () => {
	const lines = await leekTurn("55408667", "GrosPoivreau", "GrosPoivreau_Book", 3)
	assert.ok(!lines.some((line) => line.includes("enemies bound")), "avant : enemies bound (5 > 4), plan B, 0 PT sur 14")
	const capped = lines.filter((line) => line.startsWith("[Book] targets"))
	assert.equal(capped.length, 1)
	// Tourelle à prix (13 décembre) : plus proche que le poireau le plus lointain (#6), elle garde sa place dans l'état, #6 attend dehors.
	assert.match(capped[0], /^\[Book\] targets beyond 4: kept RAAAAAAAAAAAAAAA #5, PoireauDeVieLaine #7, EnderBot #9, turret #10; danger sources only: Alaptsaptsa #6 \d+\.\d; 1 outside the state \(no win without them\)$/)
	assert.ok(lines.some((line) => line.startsWith("[Book] chosen")), "the book chooses a plan")
	assert.ok(lines.includes("[Book] planning ops: 0, plan found"))
	const shots = lines.filter((line) => /^\[Tactical\] phase before action \{"phase":"(weapon shot|offensive chip)"/.test(line))
		.map((line) => JSON.parse(line.slice(line.indexOf("{"))).details.target)
	assert.ok(shots.length > 0, "the plan strikes")
	assert.ok(shots.every((target) => [5, 7, 9, 10].includes(target)), `shots on the kept targets only: ${shots}`)
})
