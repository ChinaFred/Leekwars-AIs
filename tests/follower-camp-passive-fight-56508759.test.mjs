import assert from "node:assert/strict"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { depthsOf, entriesOf } from "../scripts/bench/analysis.mjs"
import { readFight } from "./helpers/fixture-fights.mjs"
import { replayLeek } from "../scripts/bench/run-fight.mjs"

// Combat d'éleveur 56508759 (26 décembre 2026, Kassbi, Poireautecteur, Poireaujectile et Poireaudige contre trois poireaux), rejoué par le
// banc du dépôt avec les messages d'équipe relus du journal. Poireautecteur, suiveur, apparaît à l'autre bout de la carte et n'y fait rien
// pendant 10 tours (0 dégât, 0 soin d'allié). Au tour 7, l'ordre du chef lui demande de soigner Poireaujectile à 20 pas ; toute approche est
// exposée, et le camp passif (prix de la perte attendue qui fond après 3 tours secs) ne s'appliquait pas sous un ordre : il reculait de
// 3 cases vers la case la plus sûre, plus loin encore de ses alliés. Le camp passif s'applique maintenant aussi au suiveur sous un ordre.
const fight = readFight("56508759")
const leek = fight.leeks.find((entry) => entry.name === "Poireautecteur")
const itemsFile = fileURLToPath(new URL("./data/items-56508759.json", import.meta.url))
const MESSAGE = /^\[Team\] message from #(\d+) type (\d+): (.*)$/

test("fight 56508759, turn 7 of Poireautecteur: under the leader's order, the passive camp sends the dry follower toward his allies", async () => {
	const own = fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id)
	const depths = Object.fromEntries(own.map((turn) => [turn.start, depthsOf(turn.lines)]))
	const messages = Object.fromEntries(fight.turns.filter((turn) => turn.entity === leek.id).map((turn) => [turn.start, turn.lines.flatMap((line) => {
		const found = MESSAGE.exec(line)
		return found === null ? [] : [{ author: Number(found[1]), type: Number(found[2]), params: JSON.parse(found[3]) }]
	})]))
	const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === 7)
	const run = await replayLeek({
		dist: fileURLToPath(new URL("../dist/", import.meta.url)), fight: fight.file, items: itemsFile, entries: entriesOf(leek.name), leek: leek.id,
		depths, messages, full: real.start
	})
	assert.equal(run.unplayable, undefined, run.unplayable)
	const seventh = run.turns.find((turn) => turn.round === 7)
	const lines = seventh.lines
	assert.ok(lines.some((line) => line === "[Team] objective #4: heal:vaccine #5 value 620.0"), "the leader's order is read, as in the fight")
	const profile = lines.find((line) => line.startsWith("[Book] profile"))
	assert.match(profile, /, lead x0:/, "six dry turns in a camp at even life: the expected loss is free")
	const chosen = lines.find((line) => line.startsWith("[Book] chosen:"))
	const final = Number(/^\[Book\] chosen: \[\d+>(\d+) /.exec(chosen)?.[1])
	// Coordonnées d'une case de cette carte (18 de large) ; Poireaujectile est en 542, (15, -2), Poireautecteur part de 217, (-4, -1).
	const cell = (id) => { const row = Math.floor(id / 35), col = id % 35; return col < 18 ? [col + row - 17, row - col] : [col - 18 + row - 16, row - col + 18] }
	const ally = cell(542)
	const steps = (id) => { const [x, y] = cell(id); return Math.abs(x - ally[0]) + Math.abs(y - ally[1]) }
	assert.deepEqual([cell(217), steps(217)], [[-4, -1], 20])
	assert.ok(steps(final) < steps(217), `closer to Poireaujectile (fight: 163, 3 cells farther, the safest cell): ${chosen}`)
})
