// Fiche 193 : rejoue un tour de poireau comme les tests du dépôt (sans compteur d'ops, horizon du journal), avec le build `dist` donné.
//   node replay843.mjs <dist> <dossier des combats> <combat> <poireau> <manche> "<profil : attack offensif, kill fort, ...>"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const W = "/home/user/Leekwars-AIs/.claude/worktrees/wf_918d3ebc-88b-1"
const S = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad"
const [dist, dir, id, name, roundText, profileText] = process.argv.slice(2)
const ROUND = Number(roundText)
const out = (...parts) => process.stdout.write(parts.join(" ") + "\n")
const imp = (path) => import(pathToFileURL(join(W, path)).href)
const { depthsOf } = await imp("scripts/bench/analysis.mjs")
const { readFight } = await imp("scripts/bench/bench.mjs")
const { tablesFrom } = await imp("scripts/bench/items.mjs")
const { causesOf, createReplay, nextTurn } = await imp("scripts/bench/replay-state.mjs")
const { installWorld } = await imp("scripts/bench/world.mjs")
const load = (path) => import(pathToFileURL(join(dist, path)).href)
const { playBookTurn } = await load("Brain/BookTurn.js")
const { BookBudget } = await load("Classes/Plannification/BookBudget.js")
const { LeekProfile } = await load("Classes/LeekProfile.js")
const { BULB_WEIGHTS } = await load("Classes/Plannification/BookObjective.js")
const levels = await load("Classes/Plannification/WeightLevels.js")
const GROUPS = { attack: "ATTACK", kill: "KILL", defense: "DEFENSE", shield: "SHIELD", selfHeal: "SELF_HEAL", allyHeal: "ALLY_HEAL", allyBoost: "ALLY_BOOST", progress: "PROGRESS", survival: "SURVIVAL" }
const weights = Object.fromEntries(profileText.split(", ").map((pair) => { const [key, level] = pair.split(" "); return [key, levels[GROUPS[key]][level]] }))
const items = tablesFrom(JSON.parse(readFileSync(`${S}/f185/bcache/items.json`, "utf8")))
const fight = readFight(id, dir)
const leek = fight.leeks.find((entry) => entry.name === name)
const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
const real = fight.turns.find((turn) => turn.entity === leek.id && turn.round === ROUND)
out("combat :", real?.lines.find((line) => line.startsWith("[Book] chosen")))
const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
let lines = []
let searches = 0
let horizon = []
const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
const deepenOk = BookBudget.prototype.deepenOk
if (typeof deepenOk === "function") BookBudget.prototype.deepenOk = () => horizon[searches] !== false
const leekProfile = new LeekProfile(weights)
const bulbProfile = new LeekProfile(BULB_WEIGHTS)
for (let now = nextTurn(replay); now !== null && now.round <= ROUND; now = nextTurn(replay)) {
	const ai = now.entity === leek.id ? () => playBookTurn(leekProfile, bulbProfile) : world.bulbAIs.get(now.entity)
	if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
	lines = []
	searches = 0
	horizon = depths[now.start] ?? []
	const causes = causesOf(replay.state)
	const { calls } = world.play(now.entity, ai)
	if (now.entity === leek.id && now.round === ROUND) {
		out("causes", causes.length, "calls", calls.join(" "))
		for (const line of lines) if (/^\[Book\] (chosen|beam |profile|unchosen)|^\[Book\] .*depth/.test(line)) out(line.slice(0, 400))
		break
	}
}
