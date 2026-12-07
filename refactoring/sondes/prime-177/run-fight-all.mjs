// Copie de scripts/bench/run-fight.mjs (fiche 182) : rejoue un poireau d'un combat avec un build et rend, pour CHAQUE tour rejoué (le
// poireau ET ses bulbes), toutes les lignes du journal et les actions appelées, sans filtre. Sert à comparer deux builds octet pour octet.
// usage : echo '<job JSON>' | node run-fight-all.mjs <dossier scripts/bench du dépôt>
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const benchDir = process.argv[2]
// Hasard rejouable (même graine pour les deux builds) : le salut `[Speech] Greeting` et tout autre tirage deviennent comparables.
let seed = 182
Math.random = () => {
	seed = (seed + 0x6D2B79F5) | 0
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const { tablesFrom } = await import(pathToFileURL(join(benchDir, "items.mjs")).href)
const { causesOf, createReplay, nextTurn } = await import(pathToFileURL(join(benchDir, "replay-state.mjs")).href)
const { installWorld } = await import(pathToFileURL(join(benchDir, "world.mjs")).href)

async function replayAll(job) {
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
	const turns = []
	for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
		const ai = now.entity === job.leek ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		lines = []
		searches = 0
		depths = job.depths?.[now.start] ?? []
		const causes = causesOf(replay.state)
		let error = null
		const played = world.play(now.entity, () => {
			try { ai() }
			catch (thrown) { error = String(thrown?.stack ?? thrown).split("\n").slice(0, 3).join(" | ") }
		})
		turns.push({ entity: now.entity, bulb: now.entity !== job.leek, start: now.start, round: now.round, causes, error, calls: played.calls, diverged: played.diverged, lines })
	}
	return { turns }
}

const job = JSON.parse(readFileSync(0, "utf8"))
process.stdout.write(JSON.stringify(await replayAll(job)))
