// Fiche 183 (hors dépôt) : rejoue TOUS les tours d'un poireau invocateur et de ses bulbes avec un build (copie de
// refactoring/sondes/decoupage-182/run-fight-all.mjs), un bulbe dont l'invocation a divergé reçoit l'IA des bulbes du même build. Par tour : appels,
// ligne choisie, unités de travail ; tour de bulbe : distance de sa case finale à l'ennemi vivant le plus proche et tir possible au tour suivant
// depuis elle (ennemis immobiles : `contactTurn` du build de mesure = 0), mêmes mesures pour les deux builds.
// usage : echo '<job JSON>' | node run183.mjs <dossier scripts/bench du dépôt> <dist de mesure>
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const [benchDir, metricDist] = process.argv.slice(2)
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
const metric = (path) => import(pathToFileURL(join(metricDist, path)).href)
const { contactTurn } = await metric("Classes/Plannification/BulbContact.js")
const { bulbModelOfEntity } = await metric("Classes/Plannification/BookSummon.js")
const { WalkGrid } = await metric("Classes/Plannification/BookWalk.js")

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
let byId = null
const cellById = (id) => {
	if (byId === null) {
		byId = new Map()
		for (let x = -40; x <= 40; x++) for (let y = -40; y <= 40; y++) { const cell = Field.cellFromXY(x, y); if (cell !== null) byId.set(cell.id, cell) }
	}
	return byId.get(id) ?? null
}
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
	const units = lines.filter((line) => line.startsWith("[Book] profile")).reduce((sum, line) => sum + (num(/(\d+) work units/, line) ?? 0), 0)
	const rec = { entity: now.entity, name: replay.state.entities.get(now.entity)?.name ?? null, bulb: now.entity !== job.leek, round: now.round, start: now.start, causes: causes.length, error, fallback,
		calls: played.calls, chosen, units, ops, cut, lines: job.keep === now.round ? lines.filter((l) => /\[Book\] (ops|profile|summon|planning ops)|COUPURE|\[Observe\] ops|Operations/.test(l)) : undefined, dmg: num(/ dmg ([\d.]+) /, chosen), lethal: num(/ lethal ([\d.]+)\]$/, chosen) ?? 0 }
	if (rec.bulb && chosen !== null) {
		const final = num(/^\[Book\] chosen[^:]*: \[\d+>(\d+)/, chosen)
		world.play(now.entity, () => {
			const cell = final === null ? null : cellById(final)
			const foes = Fight.getAliveEnemies().filter((enemy) => enemy.life > 0 && enemy.cell != null)
			if (cell === null || foes.length === 0) return
			rec.final = final
			rec.dist = Math.min(...foes.map((enemy) => Math.abs(enemy.cell.x - cell.x) + Math.abs(enemy.cell.y - cell.y)))
			const id = now.entity
			const ground = { grid: new WalkGrid(id), lineOfSight: (a, b) => Field.lineOfSight(a, b, [id]), tick() {}, shots: new WeakMap() }
			rec.shotNext = contactTurn(bulbModelOfEntity(Fight.me), cell, foes.map((enemy) => ({ cell: enemy.cell, mp: enemy.mp })), 0, ground) === 0
		})
	}
	turns.push(rec)
}
process.stdout.write(JSON.stringify({ turns }))
