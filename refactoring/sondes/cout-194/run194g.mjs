// Fiche 194 (hors dépôt, copie de f189/run189.mjs : ouverture o, estimation e, niveau 1 compris). Fiche 186 : run185.mjs + lignes de recherche ([Book] ops, [Book] profile, skipped) et profil par fonction (__P, posé par prof186.py).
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
	const maximum = Number(process.env.MAXOPS ?? 0) || 1000000 * replay.state.entities.get(job.leek).cores
	globalThis.__meter = meter
	globalThis.System = {
		get operations() { return meter.total() },
		get maxOperations() { meter.call("getMaxOperations"); return maximum },
		get usedRAM() { meter.call("getUsedRAM"); return 0 },
		get maxRAM() { meter.call("getMaxRAM"); return 0 }
	}
	meter.active = true
}
globalThis.__P = {}
// Fiche 189 : événements de la garde par parent (diag189.py) : p début de parent, w garde déclenchée, q fin de parent, c coupure ; z zone lue.
let g189 = []
let z189 = null
globalThis.__g189 = {
	open(k, remaining, nodeOps) { g189.push(["o", k, Math.round(remaining), Math.round(nodeOps)]) },
	est(k, estimate, remaining) { g189.push(["e", k, Math.round(estimate), Math.round(remaining)]) },
	pre(k, complete, dearest, remaining, ops, node) {
		z189 = null
		const st = node.state
		g189.push(["p", k, complete, Math.round(dearest), Math.round(remaining), Math.round(ops),
			[st.mp, st.tp, st.enemies.filter((e) => e.life > 0).length, st.cell?.id ?? null, node.steps.length]])
	},
	would(k, complete) { if (k >= 1) g189.push(["w", k, complete]) },
	post(k, complete, cost, sink, next) { g189.push(["q", k, complete, Math.round(cost), sink, next, z189]) },
	cut(k, complete, ops, cause) { g189.push(["c", k, complete, Math.round(ops), cause, z189]) }
}
globalThis.__z189 = (cells, variants, alive, k) => { if (z189 === null) z189 = [cells, variants, alive, k] }
// Diagnostic de la chance de tuer (diag186.py) : par tranche de 0,05 du rapport dégâts moyens / PV, [lectures, P > 0, somme de P, P max].
globalThis.__d186 = (ratio, odds, where) => {
	const D = globalThis.__D186 ??= {}
	const e = D[where + Math.min(30, Math.floor(ratio * 20))] ??= [0, 0, 0, 0]
	e[0]++
	if (odds !== null && odds.chance > 0) { e[1]++; e[2] += odds.chance; e[3] = Math.max(e[3], odds.chance) }
}
globalThis.__prof = (name, fn, self, args, wrapret) => {
	const P = globalThis.__P
	const e = P[name] ??= [0, 0, 0]
	if (e[2] > 0 || meter === null) return fn.apply(self, args)
	e[2]++
	const s = meter.total()
	try {
		const out = fn.apply(self, args)
		if (wrapret === 1 && typeof out === "function") {
			const inner = name + (args[4] === true ? "(killed)" : "()")
			return (...b) => globalThis.__prof(inner, out, null, b, 0)
		}
		return out
	} finally { e[2]--; e[0] += meter.total() - s; e[1]++ }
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
let chain = null
globalThis.__chain186 = (node, items) => {
	const name = (combo) => combo.items.map((i) => items[i]?.ref?.name ?? `#${i}`)
	chain = node.steps.map((s) => ({
		t: s.target?.enemy.id ?? null, life: s.target?.life ?? null, p: s.win?.chance ?? null, last: s.win?.last ?? null, kills: s.outcome.kills,
		won: s.outcome.won, dmg: s.outcome.damage, combo: name(s.combo), alive: s.plan.state.alive ?? 1, lethal: s.lethal, missed: s.win?.missed ?? null,
		f: s.follow === null ? null : { t: s.follow.target.enemy.id, life: s.follow.target.life, combo: name(s.follow.combo) },
		lives: s.plan.state.enemies.map((e) => [e.enemy.id, e.life])
	}))
}
const KEEP = /^\[Book\] (ops|profile|planning ops)|skipped|SEARCH CUT|COUPURE/
const turns = []
for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
	if (replay.state.entities.get(now.entity)?.alive !== true) continue
	let ai = now.entity === job.leek ? turn : world.bulbAIs.get(now.entity)
	if (ai === undefined && now.entity !== job.leek && owners.get(now.entity) === job.leek) world.bulbAIs.set(now.entity, ai = () => playBulbTurn(bulbProfile))
	if (ai === undefined) continue
	lines = []
	hook = null
	chain = null
	globalThis.__P = {}
	globalThis.__D186 = undefined
	g189 = []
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
	if (String(now.start) === process.env.DUMP_START) {
		const re = new RegExp(process.env.DUMP_RE ?? ".")
		for (const line of lines) if (re.test(line)) process.stderr.write(line.slice(0, 1500) + "\n")
		process.stderr.write(`ops ${ops} calls ${played.calls.join(", ")}\n`)
	}
	turns.push({
		entity: now.entity, team: me?.team ?? null, bulb: now.entity !== job.leek, round: now.round, start: now.start, causes: causes.length, error,
		diverged: played.diverged, calls: played.calls, chosen: lines.filter((line) => line.startsWith("[Book] chosen")).at(-1) ?? null, hook, ops,
		cuts: lines.filter((line) => /COUPURE|SEARCH CUT/.test(line)).length, positions,
		objective: lines.find((line) => line.startsWith("[Team] objective")) ?? null,
		search: lines.filter((line) => KEEP.test(line)).map((line) => line.slice(0, 600)),
		...(Object.keys(globalThis.__P).length > 0 ? { prof: globalThis.__P } : {}), ...(chain === null ? {} : { chain }), ...(globalThis.__D186 === undefined ? {} : { diag: globalThis.__D186 }), ...(g189.length === 0 ? {} : { g189 })
	})
}
process.stdout.write(JSON.stringify({ turns }))
