// Fiche 190 : rejoue chaque poireau d'un combat des fixtures du dépôt comme les tests de tour réel (sans compteur d'ops, horizon imposé par le
// journal, profil lu au journal), avec deux builds, et liste les tours où l'étape choisie diffère.
//   node unl.mjs <dist A> <dist B> <combat> [poireau]
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
const W = "/home/user/Leekwars-AIs/.claude/worktrees/wf_21f20d6d-875-1"
const [distA, distB, id, only] = process.argv.slice(2)
const { readFight } = await import(pathToFileURL(join(W, "tests/helpers/fixture-fights.mjs")).href)
const { depthsOf } = await import(pathToFileURL(join(W, "scripts/bench/analysis.mjs")).href)
const { tablesFrom } = await import(pathToFileURL(join(W, "scripts/bench/items.mjs")).href)
const { causesOf, createReplay, nextTurn } = await import(pathToFileURL(join(W, "scripts/bench/replay-state.mjs")).href)
const { installWorld } = await import(pathToFileURL(join(W, "scripts/bench/world.mjs")).href)
const fight = readFight(id)
let itemsFile = join(W, "tests/data", `items-${id}.json`)
try { readFileSync(itemsFile) } catch { itemsFile = join(W, "tests/data/items.json") }
const items = tablesFrom(JSON.parse(readFileSync(itemsFile, "utf8")))

async function run(dist, leek) {
	const load = (path) => import(pathToFileURL(join(dist, path)).href)
	const { playBookTurn } = await load("Brain/BookTurn.js")
	const { BookBudget } = await load("Classes/Plannification/BookBudget.js")
	const { LeekProfile } = await load("Classes/LeekProfile.js")
	const { BULB_WEIGHTS } = await load("Classes/Plannification/BookObjective.js")
	const L = await load("Classes/Plannification/WeightLevels.js")
	const line = fight.turns.find((turn) => turn.entity === leek.id)?.lines.find((l) => l.startsWith(`Profil ${leek.name}`))
	if (line === undefined) return null
	const levels = Object.fromEntries(line.split(" : ")[1].split(", ").map((part) => part.split(" ")))
	const LEVELS = { attack: L.ATTACK, kill: L.KILL, defense: L.DEFENSE, shield: L.SHIELD, selfHeal: L.SELF_HEAL, allyHeal: L.ALLY_HEAL, allyBoost: L.ALLY_BOOST, progress: L.PROGRESS, survival: L.SURVIVAL }
	const weights = {}
	for (const [key, table] of Object.entries(LEVELS)) { if (table[levels[key]] === undefined) return null; weights[key] = table[levels[key]] }
	const leekProfile = new LeekProfile(weights)
	const bulbProfile = new LeekProfile(BULB_WEIGHTS)
	const depths = Object.fromEntries(fight.turns.filter((turn) => fight.owners.get(turn.entity) === leek.id).map((turn) => [turn.start, depthsOf(turn.lines)]))
	const replay = createReplay(JSON.parse(readFileSync(fight.file, "utf8")), items)
	let lines = []
	let searches = 0
	let horizon = []
	const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, null)
	const deepenOk = BookBudget.prototype.deepenOk
	if (typeof deepenOk === "function") BookBudget.prototype.deepenOk = () => horizon[searches] !== false
	const out = new Map()
	try {
		for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
			const ai = now.entity === leek.id ? () => playBookTurn(leekProfile, bulbProfile) : world.bulbAIs.get(now.entity)
			if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
			lines = []
			searches = 0
			horizon = depths[now.start] ?? []
			const causes = causesOf(replay.state)
			let played
			try { played = world.play(now.entity, ai) } catch (error) { out.set(now.start, { round: now.round, error: String(error) }); continue }
			if (now.entity === leek.id) out.set(now.start, { round: now.round, causes: causes.length, chosen: lines.findLast((l) => l.startsWith("[Book] chosen: ")) ?? null, calls: played.calls })
		}
	} finally {
		if (typeof deepenOk === "function") BookBudget.prototype.deepenOk = deepenOk
	}
	return out
}

for (const leek of fight.leeks) {
	if (only !== undefined && leek.name !== only) continue
	const a = await run(distA, leek)
	const b = await run(distB, leek)
	if (a === null || b === null) { console.log(`${id} ${leek.name} : profil illisible`); continue }
	let n = 0
	for (const [start, ta] of a) {
		const tb = b.get(start)
		n++
		if (tb === undefined || ta.chosen === tb.chosen) continue
		process.stderr.write(`${id} T${ta.round} ${leek.name} (causes ${ta.causes})\n   A ${ta.chosen}\n   B ${tb.chosen}` + "\n")
	}
	process.stderr.write(`${id} ${leek.name} : ${n} tours` + "\n")
}
