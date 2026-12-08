// Fiche 185 (hors dépôt) : rejoue TOUS les tours d'un de nos poireaux et de ses bulbes avec UN build (repris de refactoring/sondes/fraction-179/
// run179.mjs et chance-119/run-fight119.mjs) ; un bulbe dont l'invocation a divergé reçoit l'IA des bulbes du même build. Build instrumenté
// (banc de coût) et table de coûts : compteur modélisé, `System` posé (coupures par le budget modélisé). Par tour : appels, ligne choisie, étape
// choisie (crochet `__chosen119` après la ligne `[Book] chosen`), ops modélisées, lignes COUPURE, positions avant le tour.
// Entrée standard : { dist, fight, items, entries, leek, bench, costs } ; sortie standard : JSON.
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

const job = JSON.parse(readFileSync(0, "utf8"))
let seed = 185
Math.random = () => {
	seed = (seed + 0x6D2B79F5) | 0
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const { tablesFrom } = await import(pathToFileURL(join(job.bench, "items.mjs")).href)
const { causesOf, createReplay, nextTurn } = await import(pathToFileURL(join(job.bench, "replay-state.mjs")).href)
const { installWorld } = await import(pathToFileURL(join(job.bench, "world.mjs")).href)
const { createMeter, installBuiltinCharges } = await import(pathToFileURL(join(job.bench, "ops-model.mjs")).href)
const raw = JSON.parse(readFileSync(job.fight, "utf8"))
const owners = new Map(raw.data.leeks.map((leek) => [leek.id, leek.owner ?? leek.id]))
const replay = createReplay(raw, tablesFrom(JSON.parse(readFileSync(job.items, "utf8"))))
let lines = []
const meter = job.costs === undefined ? null : createMeter(JSON.parse(readFileSync(job.costs, "utf8")))
const world = installWorld(replay, (text) => { lines.push(text) }, meter)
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
let hook = null
globalThis.__chosen119 = (step) => {
	const t = step.target, f = step.follow
	hook = {
		target: t?.enemy.id ?? null, life: t?.life ?? null, kills: step.outcome.kills, won: step.outcome.won, damage: step.outcome.damage,
		lethal: step.lethal, death: step.death ?? 0, score: step.score, chance: step.win?.chance ?? null, last: step.win?.last ?? null,
		spared: step.outcome.spared ?? 0, follow: f === null ? null : { target: f.target.enemy.id, life: f.target.life }
	}
}
const turns = []
for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
	if (replay.state.entities.get(now.entity)?.alive !== true) continue
	let ai = now.entity === job.leek ? turn : world.bulbAIs.get(now.entity)
	if (ai === undefined && now.entity !== job.leek && owners.get(now.entity) === job.leek) world.bulbAIs.set(now.entity, ai = () => playBulbTurn(bulbProfile))
	if (ai === undefined) continue
	lines = []
	hook = null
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
	turns.push({
		entity: now.entity, team: me?.team ?? null, bulb: now.entity !== job.leek, round: now.round, start: now.start, causes: causes.length, error,
		diverged: played.diverged, calls: played.calls, chosen: lines.filter((line) => line.startsWith("[Book] chosen")).at(-1) ?? null, hook, ops,
		cuts: lines.filter((line) => /COUPURE|SEARCH CUT/.test(line)).length, positions,
		objective: lines.find((line) => line.startsWith("[Team] objective")) ?? null
	})
}
process.stdout.write(JSON.stringify({ turns }))
