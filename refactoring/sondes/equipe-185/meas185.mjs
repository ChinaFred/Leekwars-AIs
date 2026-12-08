// Fiche 185, mesure (hors dépôt) : rejoue tous les tours d'UN de nos poireaux et de ses bulbes avec le build instrumenté (`dist-meas` :
// crochet `__team185` dans `planBeam`) ; au tour de chaque planificateur, part de chaque ennemi sur la case de chacune de nos AUTRES entités,
// lue comme le faisceau la lirait (`env.partsAt(case, 0, ennemis)` : case connue la plus proche de la carte du planificateur), et fraction
// apprise de chaque ennemi. Écrit aussi les événements du combat (dégâts par attaquant, morts, débuts de tour) pour la jointure (`fit185.py`).
// Entrée standard : { dist, fight, items, entries, leek, bench } ; sortie standard : JSON.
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
const { causesOf, createReplay, nextTurn, step } = await import(pathToFileURL(join(job.bench, "replay-state.mjs")).href)
const { installWorld } = await import(pathToFileURL(join(job.bench, "world.mjs")).href)
const raw = JSON.parse(readFileSync(job.fight, "utf8"))
const tables = tablesFrom(JSON.parse(readFileSync(job.items, "utf8")))
const owners = new Map(raw.data.leeks.map((leek) => [leek.id, leek.owner ?? leek.id]))
const replay = createReplay(raw, tables)
const world = installWorld(replay, () => {}, null)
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
const rows = []
let dump = null
globalThis.__team185 = ({ env, root, me, lossRateOf }) => {
	if (dump !== null || env.partsAt === undefined) return
	const enemies = root.enemies
	const partsOf = (cell) => env.partsAt(cell, 0, enemies).map((part) => [part.enemyId, Math.round(part.damage * 10) / 10])
	const friends = []
	for (const ally of Fight.getAllies()) {
		if (!(ally.life > 0) || ally.id === me.id) continue
		friends.push({ id: ally.id, cell: ally.cell.id, summoned: ally.summoned === true, life: ally.life, parts: partsOf(ally.cell) })
	}
	const rates = {}
	for (const enemy of enemies) if (enemy.life > 0 && lossRateOf !== undefined) rates[enemy.enemy.id] = Math.round(lossRateOf(enemy.enemy.id) * 1000) / 1000
	dump = { me: me.id, cell: me.cell.id, self: partsOf(me.cell), friends, rates, enemies: enemies.filter((e) => e.life > 0).map((e) => [e.enemy.id, e.life]) }
}
for (let now = nextTurn(replay); now !== null; now = nextTurn(replay)) {
	if (replay.state.entities.get(now.entity)?.alive !== true) continue
	let ai = now.entity === job.leek ? turn : world.bulbAIs.get(now.entity)
	if (ai === undefined && now.entity !== job.leek && owners.get(now.entity) === job.leek) world.bulbAIs.set(now.entity, ai = () => playBulbTurn(bulbProfile))
	if (ai === undefined) continue
	const causes = causesOf(replay.state)
	dump = null
	let error = null
	world.play(now.entity, () => { try { ai() } catch (thrown) { error = String(thrown?.message ?? thrown).slice(0, 120) } })
	rows.push({ start: now.start, entity: now.entity, round: now.round, bulb: now.entity !== job.leek, causes: causes.length, error, dump })
}
// Événements du combat : débuts de tour, dégâts par attaquant (poison réparti sur ses lanceurs au prorata), morts.
const events = []
const second = createReplay(raw, tables)
while (second.index < second.actions.length) {
	const from = second.index
	const state = second.state
	const before = new Map()
	// Poison posé sur chaque entité avant l'action (lanceur, valeur), pour attribuer un tick (110).
	for (const effect of state.effects.values()) if (effect.type === 13) {
		const list = before.get(effect.target) ?? []
		list.push([effect.caster, effect.value]); before.set(effect.target, list)
	}
	const applied = step(second)
	applied.forEach((action, j) => {
		const at = from + j
		const kind = action[0]
		if (kind === 7) events.push(["T", at, action[1], second.state.round])
		else if (kind === 5) events.push(["D", at, action[1]])
		else if (kind === 101 || kind === 109 || kind === 111) events.push(["H", at, second.state.current, action[1], action[2]])
		else if (kind === 110) {
			const casters = before.get(action[1]) ?? []
			const total = casters.reduce((sum, [, value]) => sum + value, 0)
			if (total > 0) for (const [caster, value] of casters) events.push(["P", at, caster, action[1], action[2] * value / total])
			else events.push(["P", at, -1, action[1], action[2]])
		}
	})
}
const entities = raw.data.leeks.map((leek) => ({ id: leek.id, team: leek.team, summon: leek.summon === true, owner: leek.owner ?? null, name: leek.name, farmer: leek.farmer }))
process.stdout.write(JSON.stringify({ rows, events, entities }))
