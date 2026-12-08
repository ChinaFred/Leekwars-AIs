// Fiche 188 : rejoue 55487810 T11 de GrosPoivreau comme tests/kill-certainty-fight-55487810.test.mjs, avec le build <dist> ; imprime les
// lignes du tour qui passent <regex>. node replay810.mjs <worktree> <dist> [regex]
import { readFileSync } from "node:fs"
const [W, dist, grep] = process.argv.slice(2)
const re = new RegExp(grep ?? "chosen|chain|enchaîn")
const { readFight } = await import(`${W}/tests/helpers/fixture-fights.mjs`)
const { tablesFrom } = await import(`${W}/scripts/bench/items.mjs`)
const { causesOf, createReplay, nextTurn } = await import(`${W}/scripts/bench/replay-state.mjs`)
const { installWorld } = await import(`${W}/scripts/bench/world.mjs`)
const { playBookTurn } = await import(`${dist}/Brain/BookTurn.js`)
const { LeekProfile } = await import(`${dist}/Classes/LeekProfile.js`)
const { BULB_WEIGHTS } = await import(`${dist}/Classes/Plannification/BookObjective.js`)
const L = await import(`${dist}/Classes/Plannification/WeightLevels.js`)
const items = tablesFrom(JSON.parse(readFileSync(`${W}/tests/data/items-55487810.json`, "utf8")))
const leekProfile = new LeekProfile({
	attack: L.ATTACK.offensif, kill: L.KILL.fort, defense: L.DEFENSE.normal, shield: L.SHIELD.inclus, selfHeal: L.SELF_HEAL.accessoire,
	allyHeal: L.ALLY_HEAL.indifferent, allyBoost: L.ALLY_BOOST.indifferent, progress: L.PROGRESS.presse, survival: L.SURVIVAL.important
})
const bulbProfile = new LeekProfile(BULB_WEIGHTS)
const fight = readFight("55487810")
const leek = fight.leeks.find((candidate) => candidate.name === "GrosPoivreau")
const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
let lines = []
const world = installWorld(replay, (text) => lines.push(text), null)
const turn = () => playBookTurn(leekProfile, bulbProfile)
for (let now = nextTurn(replay); now !== null && now.round <= 11; now = nextTurn(replay)) {
	const ai = now.entity === leek.id ? turn : world.bulbAIs.get(now.entity)
	if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
	lines = []
	const { calls } = world.play(now.entity, ai)
	if (now.entity === leek.id && now.round === 11) {
		process.stderr.write(`causes ${JSON.stringify(causesOf(replay.state))} calls ${calls.join(" ")}\n`)
		for (const line of lines) if (re.test(line)) process.stderr.write(line + "\n")
	}
}
