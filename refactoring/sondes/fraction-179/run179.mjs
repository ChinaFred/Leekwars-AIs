// Fiche 179 (hors dépôt) : rejoue TOUS les tours d'un poireau invocateur et de ses bulbes avec un build (repris de `f183/run183.mjs`, lui-même
// copie de refactoring/sondes/decoupage-182/run-fight-all.mjs) ; un bulbe dont l'invocation a divergé reçoit l'IA des bulbes du même build.
// Par tour : appels, ligne choisie, objectif, ops modélisées (build instrumenté), lignes COUPURE, dégâts et chance de mort de la ligne choisie,
// positions avant le tour (mises à mort prévues : `ordre-327/kills.py`).
// usage : echo '<job JSON>' | node run179.mjs <dossier scripts/bench du dépôt>
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const [benchDir] = process.argv.slice(2)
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
const { createMeter, installBuiltinCharges } = await import(pathToFileURL(join(benchDir, "ops-model.mjs")).href)

const job = JSON.parse(readFileSync(0, "utf8"))
const raw = JSON.parse(readFileSync(job.fight, "utf8"))
const owners = new Map(raw.data.leeks.map((leek) => [leek.id, leek.owner ?? leek.id]))
const replay = createReplay(raw, tablesFrom(JSON.parse(readFileSync(job.items, "utf8"))))
let lines = []
let searches = 0
let depths = []
const meter = job.costs === undefined ? null : createMeter(JSON.parse(readFileSync(job.costs, "utf8")))
const world = installWorld(replay, (text) => { if (text.startsWith("[Book] profile")) searches++; lines.push(text) }, meter)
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
	try { ({ turn } = await load(`Main/${entry}.js`)) } catch (error) { if (error.code === "ERR_MODULE_NOT_FOUND") continue; throw error }
	break
}
const { playBulbTurn } = await load("Team/BulbTurn.js")
const { LeekProfile } = await load("Classes/LeekProfile.js")
const { BULB_WEIGHTS } = await load("Classes/Plannification/BookObjective.js")
const bulbProfile = new LeekProfile(BULB_WEIGHTS)
if (meter !== null) meter.active = false
let first = true
const chosenOf = (ls) => ls.filter((line) => line.startsWith("[Book] chosen")).at(-1) ?? null
const num = (re, text) => { const m = re.exec(text ?? ""); return m === null ? null : Number(m[1]) }
const turns = []
for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
	if (replay.state.entities.get(now.entity)?.alive !== true) continue
	let ai = now.entity === job.leek ? turn : world.bulbAIs.get(now.entity)
	let fallback = false
	if (ai === undefined && now.entity !== job.leek && owners.get(now.entity) === job.leek) {
		world.bulbAIs.set(now.entity, ai = () => playBulbTurn(bulbProfile))
		fallback = true
	}
	if (ai === undefined) continue
	lines = []
	searches = 0
	depths = job.depths?.[now.start] ?? []
	const causes = causesOf(replay.state)
	const me = replay.state.entities.get(now.entity)
	const positions = []
	for (const entity of replay.state.entities.values()) {
		if (entity.alive && entity.cell !== null && entity.cell !== undefined) positions.push([String(entity.cell), { id: entity.id, team: entity.team, life: entity.life, summon: entity.summon === true }])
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
	const played = world.play(now.entity, () => { try { ai() } catch (thrown) { error = String(thrown?.stack ?? thrown).split("\n").slice(0, 2).join(" | ") } })
	const ops = meter === null ? null : meter.total() - opsStart
	if (meter !== null) meter.active = false
	const cut = lines.filter((line) => /COUPURE|SEARCH CUT/.test(line)).length
	const chosen = chosenOf(lines)
	turns.push({
		entity: now.entity, name: me?.name ?? null, team: me?.team ?? null, bulb: now.entity !== job.leek, round: now.round, start: now.start,
		causes: causes.length, error, fallback, diverged: played.diverged, calls: played.calls, chosen, ops, cut, positions,
		objective: lines.find((line) => line.startsWith("[Team] objective")) ?? null,
		dmg: num(/ dmg ([\d.]+) /, chosen), lethal: num(/ lethal ([\d.]+)\]$/, chosen) ?? 0, lines: now.entity === job.leek ? [] : lines.filter((line) => /COUPURE|SEARCH CUT|\[Bulb\] exit/.test(line))
	})
}
process.stdout.write(JSON.stringify({ turns }))
