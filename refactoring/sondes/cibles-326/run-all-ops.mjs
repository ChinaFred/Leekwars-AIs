// Copie de refactoring/sondes/decoupage-182/run-fight-all.mjs avec le compteur modélisé (scripts/bench/run-fight.mjs) : rejoue un poireau
// d'un combat (lui et ses bulbes) et rend, pour CHAQUE tour, journal, actions, positions des entités avant le tour, et ops modélisées
// au début et à la fin du tour (un bulbe garde les ops hôte de son invocateur, comme le moteur).
// usage : echo '<job JSON>' | node run-all-ops.mjs <dossier scripts/bench du dépôt>
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const benchDir = process.argv[2]
let seed = 182
Math.random = () => {
	seed = (seed + 0x6D2B79F5) | 0
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const { tablesFrom } = await import(pathToFileURL(join(benchDir, "items.mjs")).href)
const { createMeter, installBuiltinCharges } = await import(pathToFileURL(join(benchDir, "ops-model.mjs")).href)
const { causesOf, createReplay, nextTurn } = await import(pathToFileURL(join(benchDir, "replay-state.mjs")).href)
const { installWorld } = await import(pathToFileURL(join(benchDir, "world.mjs")).href)

async function replayAll(job) {
	const fight = JSON.parse(readFileSync(job.fight, "utf8"))
	const replay = createReplay(fight, tablesFrom(JSON.parse(readFileSync(job.items, "utf8"))))
	const meter = job.costs === undefined ? null : createMeter(JSON.parse(readFileSync(job.costs, "utf8")))
	let lines = []
	let searches = 0
	let depths = []
	const world = installWorld(replay, (text) => {
		if (text.startsWith("[Book] profile")) searches++
		lines.push(text)
	}, meter)
	if (meter !== null) {
		installBuiltinCharges(meter)
		const maximum = 1000000 * replay.state.entities.get(job.leek).cores
		globalThis.System = {
			get operations() { return meter.total() },
			get maxOperations() { meter.call("getMaxOperations"); return maximum },
			get usedRAM() { meter.call("getUsedRAM"); return 0 },
			get maxRAM() { meter.call("getMaxRAM"); return 0 }
		}
		meter.active = true
	}
	const load = (path) => import(pathToFileURL(join(job.dist, path)).href)
	const budget = await load("Classes/Plannification/BookBudget.js").catch(() => null)
	if (typeof budget?.BookBudget?.prototype?.deepenOk === "function") budget.BookBudget.prototype.deepenOk = () => depths[searches] !== false
	let turn
	for (const entry of job.entries) {
		try { ({ turn } = await load(`Main/${entry}.js`)) }
		catch (error) {
			if (error.code === "ERR_MODULE_NOT_FOUND") continue
			return { unplayable: `Main/${entry}.js : ${error.message.split("\n")[0]}` }
		}
		break
	}
	if (typeof turn !== "function") return { unplayable: "IA absente" }
	if (meter !== null) meter.active = false
	const turns = []
	let first = true
	for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
		const ai = now.entity === job.leek ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		lines = []
		searches = 0
		depths = job.depths?.[now.start] ?? []
		const causes = causesOf(replay.state)
		const me = replay.state.entities.get(now.entity)
		const positions = {}
		for (const [id, entity] of replay.state.entities) {
			if (entity.alive) positions[entity.cell] = { id, team: entity.team, summon: entity.summon === true, name: entity.name, life: entity.life }
		}
		let error = null
		let opsStart = 0
		if (meter !== null) {
			if (now.entity !== job.leek) meter.resetJs()
			else if (!first) meter.reset()
			first = false
			opsStart = meter.total()
			meter.active = true
		}
		const played = world.play(now.entity, () => {
			try { ai() }
			catch (thrown) { error = String(thrown?.stack ?? thrown).split("\n").slice(0, 3).join(" | ") }
		})
		let opsEnd = 0
		if (meter !== null) { meter.active = false; opsEnd = meter.total() }
		turns.push({ entity: now.entity, bulb: now.entity !== job.leek, team: me.team, start: now.start, round: now.round, causes, error,
			calls: played.calls, diverged: played.diverged, lines, positions, opsStart, opsEnd })
	}
	return { turns }
}

const job = JSON.parse(readFileSync(0, "utf8"))
process.stdout.write(JSON.stringify(await replayAll(job)))
