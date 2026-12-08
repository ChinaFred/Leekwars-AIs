// Rejoue les tours d'UN de nos poireaux dans UN combat, avec UN build (copie de scripts/bench/run-fight.mjs, plus les tours des bulbes).
// Travail en JSON sur l'entrée standard, résultat en JSON sur la sortie standard. `costs` : banc de coût (build instrumenté).
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
const REPO = "/home/user/Leekwars-AIs/.claude/worktrees/wf_d0ec223c-ac2-1"
const { tablesFrom } = await import(`${REPO}/scripts/bench/items.mjs`)
const { createMeter, installBuiltinCharges } = await import(`${REPO}/scripts/bench/ops-model.mjs`)
const { causesOf, createReplay, nextTurn } = await import(`${REPO}/scripts/bench/replay-state.mjs`)
const { installWorld } = await import(`${REPO}/scripts/bench/world.mjs`)

const KEPT = ["[Reachable]", "[Threat]", "[Book] profile", "[Book] beam", "[Book] chosen", "[Book] planning ops", "[History]", "SEARCH CUT", "COUPURE"]
const KEPT_OPS = [...KEPT, "[Observe] ops", "[Book] ops", "Operations:", "[Bulb] #"]

export async function replayLeek(job) {
	const fight = JSON.parse(readFileSync(job.fight, "utf8"))
	const replay = createReplay(fight, tablesFrom(JSON.parse(readFileSync(job.items, "utf8"))))
	const meter = job.costs === undefined ? null : createMeter(JSON.parse(readFileSync(job.costs, "utf8")))
	let lines = []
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
		try { ({ turn } = await load(`Main/${entry}.js`)) }
		catch (error) {
			if (error.code === "ERR_MODULE_NOT_FOUND") continue
			return { unplayable: `Main/${entry}.js : ${error.message.split("\n")[0]}` }
		}
		break
	}
	if (typeof turn !== "function") return { unplayable: "IA absente" }
	if (meter !== null) meter.active = false
	const turns = [], bulbs = []
	let first = true
	const kept = meter === null ? KEPT : KEPT_OPS
	for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
		const ai = now.entity === job.leek ? turn : world.bulbAIs.get(now.entity)
		if (ai === undefined || replay.state.entities.get(now.entity)?.alive !== true) continue
		lines = []
		const causes = causesOf(replay.state)
		let error = null
		if (meter !== null) {
			if (now.entity !== job.leek) meter.resetJs()
			else if (!first) meter.reset()
			first = false
			meter.active = true
		}
		let hook = null
		globalThis.__chosen119 = (step) => {
			const t = step.target, f = step.follow
			hook = {
				target: t?.enemy.id ?? null, life: t?.life ?? null, net: step.net, kills: step.outcome.kills, won: step.outcome.won, certain: step.certain,
				damage: step.outcome.damage, lethal: step.lethal, score: step.score, k: step.plan.k,
				follow: f === null ? null : { target: f.target.enemy.id, life: f.target.life, net: f.net },
				chance: step.win?.chance ?? null, alive: step.plan.state.enemies.filter((e) => e.life > 0).length
			}
		}
		const played = world.play(now.entity, () => {
			try { ai() }
			catch (thrown) { error = String(thrown?.stack ?? thrown).split("\n").slice(0, 3).join(" | ") }
		})
		if (meter !== null) meter.active = false
		const row = {
			start: now.start, round: now.round, causes, error, calls: played.calls, diverged: played.diverged,
			lines: lines.filter((line) => kept.some((prefix) => line.startsWith(prefix))),
			...(meter === null ? {} : { ops: meter.snapshot().total }), hook
		}
		if (now.entity !== job.leek) bulbs.push({ entity: now.entity, ...row })
		else turns.push(row)
	}
	return { turns, bulbs }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const job = JSON.parse(readFileSync(0, "utf8"))
	const result = await replayLeek(job)
	process.stdout.write(JSON.stringify(result))
}
