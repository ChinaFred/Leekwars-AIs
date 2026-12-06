// Copie de scripts/bench/run-fight.mjs qui rend aussi les tours des bulbes (entité, tour, lignes [Book] chosen / [Team] objective, appels).
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const BENCH = process.env.BENCH_DIR
const { tablesFrom } = await import(pathToFileURL(join(BENCH, "items.mjs")).href)
const { createMeter, installBuiltinCharges } = await import(pathToFileURL(join(BENCH, "ops-model.mjs")).href)
const { causesOf, createReplay, nextTurn } = await import(pathToFileURL(join(BENCH, "replay-state.mjs")).href)
const { installWorld } = await import(pathToFileURL(join(BENCH, "world.mjs")).href)

const KEPT = ["[Book] chosen", "[Team] objective", "[Book] profile", "[History]", "[Bulb]"]

export async function replayLeek(job) {
	const fight = JSON.parse(readFileSync(job.fight, "utf8"))
	const replay = createReplay(fight, tablesFrom(JSON.parse(readFileSync(job.items, "utf8"))))
	let lines = []
	let searches = 0
	let depths = []
	const world = installWorld(replay, (text) => {
		if (text.startsWith("[Book] profile")) searches++
		lines.push(text)
	}, null)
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
	const raw = JSON.parse(readFileSync(job.items, "utf8"))
	const chipList = Array.isArray(raw.chips) ? raw.chips : Object.values(raw.chips.chips ?? raw.chips)
	const helmetIds = new Set(chipList.filter((chip) => chip.name === "helmet").flatMap((chip) => [chip.id, chip.template]))
	const turns = []
	for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
		const ai = now.entity === job.leek ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		lines = []
		searches = 0
		depths = job.depths?.[now.start] ?? []
		let error = null
		let reset = false
		if (job.resetHelmet && now.entity !== job.leek) {
			const entity = replay.state.entities.get(now.entity)
			for (const id of [...entity.cooldowns.keys()]) if (helmetIds.has(id)) { entity.cooldowns.delete(id); reset = true }
		}
		const played = world.play(now.entity, () => {
			try { ai() }
			catch (thrown) { error = String(thrown?.stack ?? thrown).split("\n").slice(0, 3).join(" | ") }
		})
		turns.push({
			entity: now.entity, bulb: now.entity !== job.leek, reset, start: now.start, round: now.round, error, calls: played.calls, diverged: played.diverged,
			lines: (job.full === now.start || (job.fullSet ?? []).includes(now.start)) ? lines : lines.filter((line) => KEPT.some((prefix) => line.startsWith(prefix)))
		})
	}
	return { turns }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const job = JSON.parse(readFileSync(0, "utf8"))
	const result = await replayLeek(job)
	process.stdout.write(JSON.stringify(result))
}
