// Mondes « Kassbi » pour la sonde budget-recherche : carte 18 x 18 du jeu, obstacles de combats archivés (fight.json, lecture seule),
// équipement réel de Kassbi (fight.json 55085491 + caractéristiques officielles lues par GET chip/get-all et weapon/get-all),
// états tirés au hasard (graine). Danger : plateaux par objet ennemi (portée + PM), parts par ennemi. Simplifications dites dans le rapport.
import { readFileSync, readdirSync } from "node:fs"
export const EFFECT = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8,
	POISON: 13, RAW_BUFF_MP: 31, RAW_BUFF_TP: 32, RAW_BUFF_STRENGTH: 38, RAW_BUFF_AGILITY: 39, RAW_BUFF_RESISTANCE: 40, RAW_BUFF_WISDOM: 41 }
export function rng(seed) {
	let a = seed >>> 0
	return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}
const WIDTH = 18, HEIGHT = 18
const DATA = "/home/user/Leekwars-AIs/LWGarden/Data/fights/"
export function loadMaps(count = 40) {
	const maps = []
	for (const id of readdirSync(DATA).sort().reverse()) {
		if (maps.length >= count) break
		try {
			const fight = JSON.parse(readFileSync(`${DATA}${id}/fight.json`, "utf8"))
			const map = fight.data.map
			if (map.width !== 18 || map.height !== 18) continue
			maps.push({ id, obstacles: map.obstacles })
		} catch { /* combat illisible : ignoré */ }
	}
	return maps
}
export function buildGrid(obstacles) {
	const rows = WIDTH * 2 - 1
	const cells = []
	for (let id = 0; id < rows * HEIGHT - (WIDTH - 1); id++) {
		const column = id % rows, line = Math.floor(id / rows)
		const y = line - (column % WIDTH)
		cells.push({ id, x: (id - (WIDTH - 1) * y) / WIDTH, y, obstacle: false, empty: true, entity: null,
			north: !(line === 0 && column < WIDTH) && column + 1 !== WIDTH, south: !(line + 1 === HEIGHT && column >= WIDTH) && column !== 0,
			west: !(line === 0 && column < WIDTH) && column !== 0, east: !(line + 1 === HEIGHT && column >= WIDTH) && column + 1 !== WIDTH })
	}
	const byXY = new Map(cells.map((cell) => [`${cell.x},${cell.y}`, cell]))
	const at = (x, y) => byXY.get(`${x},${y}`) ?? null
	const neighbor = (cell, dir) => dir === "N" && cell.north ? cells[cell.id - WIDTH + 1] : dir === "W" && cell.west ? cells[cell.id - WIDTH] :
		dir === "E" && cell.east ? cells[cell.id + WIDTH] : dir === "S" && cell.south ? cells[cell.id + WIDTH - 1] : null
	for (const [anchor, size] of Object.entries(obstacles)) {
		const cell = cells[Number(anchor)]
		if (!cell) continue
		cell.obstacle = true; cell.empty = false
		if (size === 2) {
			const south = neighbor(cell, "S")
			for (const covered of [neighbor(cell, "E"), south, south && neighbor(south, "E")]) if (covered) { covered.obstacle = true; covered.empty = false }
		}
	}
	return { cells, at }
}
/** Ligne de vue du moteur (Map.verifyLoS), obstacles seulement, comme les rejeux des tests. */
export const sightOf = (at) => (start, end) => {
	const a = Math.abs(start.y - end.y), b = Math.abs(start.x - end.x)
	const dx = start.x > end.x ? -1 : 1, dy = start.y < end.y ? 1 : -1
	const path = []
	if (b === 0) path.push(0, a + 1)
	else {
		const d = a / b / 2
		let h = 0
		for (let i = 0; i < b; i++) { const y = 0.5 + (i * 2 + 1) * d; path.push(h, Math.ceil(y - 0.00001) - h); h = Math.floor(y + 0.00001) }
		path.push(h, a + 1 - h)
	}
	for (let p = 0; p < path.length; p += 2) for (let i = 0; i < path[p + 1]; i++) {
		const cell = at(start.x + (p / 2) * dx, start.y + (path[p] + i) * dy)
		if (!cell || cell.obstacle) return false
	}
	return true
}
const feature = (type, min, max, turns = 0) => ({ type, minValue: min, maxValue: max, turns, targets: 31, modifiers: 0 })
const chip = (id, name, cost, cooldown, minRange, maxRange, features, extra = {}) => ({ id, name, cost, cooldown, currentCooldown: 0, minRange, maxRange,
	launchType: 7, maxUses: -1, needsLos: true, area: 1, features, ...extra })
const weapon = (id, name, cost, minRange, maxRange, maxUses, features) => ({ id, name, cost, minRange, maxRange, needsLos: true, launchType: 7, maxUses, area: 1, features })
// Caractéristiques officielles (GET du 2026-11-29) : min = value1, max = value1 + value2.
export const ITEMS = {
	magnum: () => weapon(45, "magnum", 5, 1, 8, 2, [feature(1, 25, 40)]),
	broadsword: () => weapon(108, "broadsword", 5, 1, 1, 2, [feature(1, 39, 41)]), // effet 2 (force +40 sur moi, 2 tours) omis
	flame: () => chip(5, "flame", 4, 0, 2, 7, [feature(1, 29, 31)], { maxUses: 3 }),
	flash: () => chip(6, "flash", 3, 1, 1, 10, [feature(1, 32, 35)]), // lancer en ligne et zone du jeu simplifiés : case simple
	spark: () => chip(18, "spark", 3, 0, 0, 10, [feature(1, 8, 16)], { needsLos: false, maxUses: 5 }),
	protein: () => chip(8, "protein", 3, 3, 0, 4, [feature(38, 80, 100, 2)]),
	motivation: () => chip(15, "motivation", 4, 6, 0, 5, [feature(32, 2, 2, 3)]),
	leather_boots: () => chip(14, "leather_boots", 3, 5, 0, 5, [feature(31, 2, 2, 2)]),
	bandage: () => chip(3, "bandage", 2, 1, 0, 6, [feature(2, 23, 28)]),
	helmet: () => chip(21, "helmet", 3, 3, 0, 4, [feature(6, 15, 15, 2)])
}
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
/** Spécification (pure donnée) tirée de la graine. */
export function spec(seed, maps) {
	const r = rng(seed * 2654435761 + 97)
	const pick = (list) => list[Math.floor(r() * list.length)]
	const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1))
	const map = pick(maps)
	const { cells } = buildGrid(map.obstacles)
	const free = cells.filter((cell) => !cell.obstacle)
	const me = pick(free)
	const want = pick([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22])
	let foe = null
	for (let tries = 0; tries < 400 && foe === null; tries++) { const c = pick(free); if (c !== me && Math.abs(dist(c, me) - want) <= 1) foe = c }
	if (foe === null) foe = free.find((c) => c !== me)
	const enemies = [{ cell: foe.id, life: Math.round(627 * pick([1, 1, 0.8, 0.6, 0.45, 0.3, 0.18, 0.08])), maxLife: 627, mp: pick([4, 5, 5, 6]),
		absoluteShield: pick([0, 0, 0, 15]), items: [{ range: pick([5, 6, 7]), damage: pick([120, 195, 260]) }, { range: pick([8, 10]), damage: pick([0, 60, 110, 185]) }] }]
	if (r() < 0.12) {
		let bulb = null
		for (let tries = 0; tries < 200 && bulb === null; tries++) { const c = pick(free); if (c !== me && c !== foe && dist(c, foe) <= 4) bulb = c }
		if (bulb !== null) enemies.push({ cell: bulb.id, life: pick([60, 90, 150]), maxLife: 150, mp: 3, absoluteShield: 0, items: [{ range: 5, damage: pick([20, 40]) }] })
	}
	const loadout = r() < 0.65 ? "current" : "older"
	return { seed, map: map.id, obstacles: map.obstacles, me: me.id, distance: dist(me, foe), enemies, loadout,
		life: Math.round(567 * pick([1, 1, 1, 0.8, 0.6, 0.4, 0.25, 0.12])), tp: 10, mp: 5,
		cooldowns: { protein: r() < 0.5 ? 0 : int(1, 3), motivation: r() < 0.35 ? 0 : int(1, 5), flash: r() < 0.6 ? 0 : 1, leather_boots: r() < 0.4 ? 0 : int(1, 4),
			bandage: r() < 0.7 ? 0 : 1, helmet: r() < 0.5 ? 0 : int(1, 2) },
		held: pick(["magnum", "magnum", "magnum", "magnum", "broadsword", null]), still: r() < 0.4, heal: r() < 0.3 ? pick([60, 111.6]) : 0, turn: int(2, 25) }
}
/** Construit le monde sur les modules `M` d'un dist (planBeam, resetBookCache, computeReachableCells, ThreatMap, LeekProfile). */
export function world(M, s) {
	delete globalThis.System
	globalThis.Effect = EFFECT
	M.resetBookCache()
	const { cells, at } = buildGrid(s.obstacles)
	const lineOfSight = sightOf(at)
	const names = s.loadout === "current" ? ["flame", "flash", "spark", "protein", "motivation"]
		: ["flame", "flash", "spark", "protein", "motivation", "leather_boots", "bandage", "helmet"]
	const chips = names.map((name) => ITEMS[name]())
	for (const item of chips) item.currentCooldown = s.cooldowns[item.name] ?? 0
	const weapons = [ITEMS.magnum(), ITEMS.broadsword()]
	const me = { id: 1, name: "Kassbi", level: 50, life: s.life, maxLife: 567, mp: s.mp, tp: s.tp, strength: 160, magic: 0, agility: 10, wisdom: 0, science: 0, resistance: 10,
		absoluteShield: 0, relativeShield: 0, weapon: weapons.find((w) => w.name === s.held) ?? null, weapons, chips, effects: [], launchedEffects: [], cell: cells[s.me],
		distance(other) { return dist(this.cell, other.cell) } }
	me.cell.entity = me; me.cell.empty = false
	const foes = s.enemies.map((e, i) => {
		const enemy = { id: 2 + i, name: `enemy${i}`, life: e.life, maxLife: e.maxLife, mp: e.mp, tp: 10, weapon: { maxRange: e.items[0].range }, weapons: [], chips: [],
			absoluteShield: e.absoluteShield, relativeShield: 0, effects: [], launchedEffects: [], cell: cells[e.cell] }
		enemy.cell.entity = enemy; enemy.cell.empty = false
		return enemy
	})
	globalThis.Fight = { turn: s.turn, me, getAliveEnemies: () => foes.filter((e) => e.life > 0), getNearestEnemy: () => foes[0], getEnemies: () => foes, getAllies: () => [me] }
	globalThis.Field = { cellFromXY: at, lineOfSight }
	const parts = (cell) => s.enemies.map((e, i) => {
		const d = dist(cell, cells[e.cell])
		return { enemyId: 2 + i, damage: e.items.reduce((sum, item) => sum + (d <= e.mp + item.range ? item.damage : 0), 0) }
	}).filter((part) => part.damage > 0)
	const threatOf = (reachable) => new M.ThreatMap(me.id, s.turn, new Map([...reachable.entries()].map(({ cell, cost }) => {
		const breakdown = parts(cell)
		return [cell.x * 4096 + cell.y, { cell, mpCost: cost, danger: breakdown.reduce((sum, p) => sum + p.damage, 0), breakdown }]
	})), { candidateCells: reachable.size, truncated: false, inputsTruncated: false, enemyCount: foes.length, pairsEvaluated: 0, lineOfSight: 0, lineOfSightCalls: 0 })
	const reachable = M.computeReachableCells(me, me.mp, s.turn)
	const context = { reachable, threat: threatOf(reachable),
		mpZone: (gain) => { const zone = M.computeReachableCells(me, me.mp + gain, s.turn); return { reachable: zone, threat: threatOf(zone) } } }
	const profile = new M.LeekProfile({ attack: 1, kill: 0.5, defense: 0.5, shield: 0, selfHeal: 0.5, allyHeal: 0.5, allyBoost: 0.5, progress: 1.25, survival: 1 })
	const options = { ...(s.still ? { approaching: () => false } : {}), ...(s.heal > 0 ? { healOf: (id) => id === 2 ? s.heal : 0 } : {}) }
	return { me, foes, cells, context, profile, options }
}
export async function load(dir) {
	const P = await import(dir + "/Classes/Plannification/BookPlanner.js")
	const B = await import(dir + "/Classes/Plannification/BookBeam.js")
	const C = await import(dir + "/Classes/Plannification/BookCatalog.js")
	const R = await import(dir + "/Classes/Context/ReachableCells.js")
	const T = await import(dir + "/Classes/Context/ThreatMap.js")
	const L = await import(dir + "/Classes/LeekProfile.js")
	const G = await import(dir + "/Toolbox/Logger.js")
	const config = new G.LogConfig(); config.setAll(false); G.initLeekLogging(config)
	return { ...P, ...B, ...C, ...R, ...T, ...L, ...G }
}
export const actionOf = (run, step) => JSON.stringify([step.target?.enemy.id ?? null, step.combo.items.map((i) => run.catalog.book.items[i].ref.name),
	step.boosts.map((b) => b.chip.name).sort(), step.supports.map((x) => x.chip.name).sort(), step.summon !== null,
	step.follow === null ? null : step.follow.combo.items])
export const describe = (run, node) => node.steps.map((step) => `[${step.shotCell.id}>${step.finalCell.id} ${step.combo.items.map((i) => run.catalog.book.items[i].ref.name).join("+") || "-"}` +
	`${step.boosts.length ? " boost:" + step.boosts.map((b) => b.chip.name).join("+") : ""}${step.supports.length ? " support:" + step.supports.map((x) => x.chip.name).join("+") : ""}` +
	` dmg ${step.outcome.damage.toFixed(1)} danger ${step.danger} s ${step.score.toFixed(1)}]`).join(" ")
