// Monde instrumenté du vérificateur : reproduit polyglot/objects.js du moteur officiel (chaque accesseur = un appel natif
// facturé à son coût officiel, `me.id` = getEntity à chaque lecture, objets poolés), sur la carte réelle d'un combat archivé
// (fight.json : obstacles, positions, caractéristiques, équipement). Total modélisé du tour :
//   natif (coûts officiels) + floor(0,6 × événements JS)   (événements comptés par la copie instrumentée de dist/).
import { readFileSync } from "node:fs"
import { engineLineOfSight } from "/home/user/Leekwars-AIs/tests/helpers/engine-sight.mjs"
const HERE = "/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/etude/verif-accesseurs-ops"
const fns = JSON.parse(readFileSync(`${HERE}/functions.json`, "utf8")).functions
export const COST = Object.fromEntries(fns.map((f) => [f.name, f.operations]))
const CHIPS = Object.values(JSON.parse(readFileSync(`${HERE}/chips.json`, "utf8")).chips)
const WEAPONS = Object.values(JSON.parse(readFileSync(`${HERE}/weapons.json`, "utf8")).weapons)

globalThis.__J ??= { n: 0 }
export const meter = {
	ops: 0, counts: {}, sites: null,
	reset() { this.ops = 0; this.counts = {}; globalThis.__J.n = 0; if (this.sites) this.sites = new Map() },
	js() { return globalThis.__J.n },
	total() { return this.ops + Math.floor(0.6 * globalThis.__J.n) }
}
const siteOf = () => {
	const lines = new Error().stack.split("\n")
	for (let i = 3; i < lines.length; i++) {
		const m = /at (?:(\S+) \()?.*\/(dist[^/]*)\/(.*?\.js):(\d+)/.exec(lines[i])
		if (m) return `${m[3].split("/").pop()}:${m[1] ?? "?"}`
	}
	return "?"
}
const itemSeen = new Set()
/** Mode `meter.snapshotItems` : simule une couche « données fixes » pour les items (chaque caractéristique lue une fois par combat). */
function chargeItem(item, name) {
	if (meter.snapshotItems && (meter.snapshotItems === true || /Effects$|getChipCooldown$/.test(name))) { const key = `${item.constructor.name}${item.id}:${name}`; if (itemSeen.has(key)) return; itemSeen.add(key) }
	charge(name)
}
export function charge(name) {
	if (meter.freeCoords && (name === "getCellX" || name === "getCellY")) return
	const cost = COST[name]
	if (cost === undefined) throw new Error("coût inconnu : " + name)
	meter.counts[name] = (meter.counts[name] ?? 0) + 1
	const c = Math.max(0, cost)
	meter.ops += c
	if (meter.sites) { const key = `${siteOf()} ${name}`; meter.sites.set(key, (meter.sites.get(key) ?? 0) + c) }
}
// Identifiants officiels des effets (Effect.java du générateur ; chips.json : 38 force brute, 32 PT bruts, 31 PM bruts, 41 agilité brute, 14 invocation).
export const EFFECT = { DAMAGE: 1, HEAL: 2, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, BUFF_MP: 7, BUFF_TP: 8, DEBUFF: 9,
	POISON: 13, SUMMON: 14, RAW_BUFF_MP: 31, RAW_BUFF_TP: 32, RAW_BUFF_STRENGTH: 38, RAW_BUFF_RESISTANCE: 40, RAW_BUFF_AGILITY: 41, RAW_BUFF_WISDOM: 42 }

class Cell {
	constructor(id, x, y) { this.id = id; this._x = x; this._y = y; this._obstacle = false; this._entity = null }
	get x() { charge("getCellX"); return this._x }
	get y() { charge("getCellY"); return this._y }
	get obstacle() { charge("isObstacle"); return this._obstacle }
	get empty() { charge("isEmptyCell"); return !this._obstacle && this._entity === null }
	get entity() { charge("getEntityOnCell"); return wrapEntity(this._entity) }
}
const feats = (list) => list.map((e) => Object.freeze({ type: e.id, minValue: e.value1, maxValue: e.value1 + e.value2, turns: e.turns, targets: e.targets, modifiers: e.modifiers }))
class Weapon {
	constructor(d) { this.id = d.item; this._ = d }
	get cost() { chargeItem(this, "getWeaponCost"); return this._.cost }
	get minRange() { chargeItem(this, "getWeaponMinRange"); return this._.min_range }
	get maxRange() { chargeItem(this, "getWeaponMaxRange"); return this._.max_range }
	get name() { chargeItem(this, "getWeaponName"); return this._.name }
	get area() { chargeItem(this, "getWeaponArea"); return this._.area }
	get launchType() { chargeItem(this, "getWeaponLaunchType"); return this._.launch_type }
	get maxUses() { chargeItem(this, "getWeaponMaxUses"); return this._.max_uses }
	get needsLos() { chargeItem(this, "weaponNeedLos"); return this._.los }
	get features() { chargeItem(this, "getWeaponEffects"); return feats(this._.effects) }
}
// Bulbe chétif (API summon/get-templates, repris de tests/team-bulbs.test.mjs) : casque, caillou, bandage, protéine.
const PUNY_STATS = { 0: [50, 300], 1: [4, 7], 2: [3, 5], 3: [0, 100], 4: [0, 100], 6: [0, 100], 11: [0, 100], 12: [0, 100], 13: [0, 0] }
class Chip {
	constructor(d) { this.id = d.id; this._ = d }
	get cost() { chargeItem(this, "getChipCost"); return this._.cost }
	get cooldown() { chargeItem(this, "getChipCooldown"); return this._.cooldown }
	get currentCooldown() { charge("getCooldown"); return world.current.cooldowns.get(this.id) ?? 0 }
	get minRange() { chargeItem(this, "getChipMinRange"); return this._.min_range }
	get maxRange() { chargeItem(this, "getChipMaxRange"); return this._.max_range }
	get name() { chargeItem(this, "getChipName"); return this._.name }
	get area() { chargeItem(this, "getChipArea"); return this._.area }
	get launchType() { chargeItem(this, "getChipLaunchType"); return this._.launch_type }
	get maxUses() { chargeItem(this, "getChipMaxUses"); return this._.max_uses }
	get needsLos() { chargeItem(this, "chipNeedLos"); return this._.los }
	get features() { chargeItem(this, "getChipEffects"); return feats(this._.effects) }
	currentCooldownOf(entity) { charge("getCooldown"); return world.states.get(entity.id)?.cooldowns.get(this.id) ?? 0 }
	get bulbChips() { chargeItem(this, "getBulbChips"); return this._.name === "puny_bulb" ? [21, 19, 3, 8].map(chipById) : null }
	get bulbStats() { chargeItem(this, "getBulbStats"); return this._.name === "puny_bulb" ? PUNY_STATS : null }
	get bulbCharacteristics() { chargeItem(this, "getBulbCharacteristics"); return null }
}
const weaponPool = new Map(), chipPool = new Map()
export const weaponByItem = (item) => { if (!weaponPool.has(item)) { const d = WEAPONS.find((w) => w.item === item); if (!d) throw new Error("arme inconnue " + item); weaponPool.set(item, Object.freeze(new Weapon(d))) } return weaponPool.get(item) }
export const chipById = (id) => { if (!chipPool.has(id)) { const d = CHIPS.find((c) => c.id === id); if (!d) throw new Error("puce inconnue " + id); chipPool.set(id, Object.freeze(new Chip(d))) } return chipPool.get(id) }
export const chipByName = (name) => chipById(CHIPS.find((c) => c.name === name).id)
export const weaponByName = (name) => weaponByItem(WEAPONS.find((w) => w.name === name).item)

let world = null
/** Accesseurs d'une entité. `self` : objet `me` (chaque lecture passe par `this.id` = getEntity, 5 ops de plus). */
function defineEntity(proto, self) {
	const state = (o) => self ? world.current : o._
	const g = (prop, fn, read) => Object.defineProperty(proto, prop, { get() { if (self) charge("getEntity"); charge(fn); return read(state(this)) }, enumerable: true, configurable: true })
	g("life", "getLife", (s) => s.life); g("maxLife", "getTotalLife", (s) => s.maxLife)
	g("tp", "getTP", (s) => s.tp); g("mp", "getMP", (s) => s.mp); g("maxTP", "getTotalTP", (s) => s.maxTP); g("maxMP", "getTotalMP", (s) => s.maxMP)
	g("strength", "getStrength", (s) => s.strength); g("agility", "getAgility", (s) => s.agility); g("wisdom", "getWisdom", (s) => s.wisdom)
	g("resistance", "getResistance", (s) => s.resistance); g("science", "getScience", (s) => s.science); g("magic", "getMagic", (s) => s.magic)
	g("power", "getPower", () => 0); g("level", "getLevel", (s) => s.level); g("name", "getName", (s) => s.name)
	g("absoluteShield", "getAbsoluteShield", (s) => s.absoluteShield ?? 0); g("relativeShield", "getRelativeShield", (s) => s.relativeShield ?? 0)
	g("frequency", "getFrequency", (s) => s.frequency ?? 100); g("cores", "getCores", (s) => s.cores ?? 1); g("ram", "getRAM", (s) => s.ram ?? 6)
	g("cell", "getCell", (s) => s.cell); g("weapon", "getWeapon", (s) => s.weapon); g("weapons", "getWeapons", (s) => [...s.weapons]); g("chips", "getChips", (s) => [...s.chips])
	g("effects", "getEffects", (s) => [...s.effects]); g("launchedEffects", "getLaunchedEffects", (s) => [...s.launchedEffects])
	g("summoned", "isSummon", (s) => s.summoned === true); g("summoner", "getSummoner", (s) => wrapEntity(s.summoner ?? null))
	g("alive", "isAlive", (s) => s.life > 0); g("dead", "isDead", (s) => s.life <= 0); g("isStatic", "isStatic", () => false)
	g("turnOrder", "getEntityTurnOrder", (s) => s.id); g("birthTurn", "getBirthTurn", (s) => s.birthTurn ?? 1); g("side", "getSide", (s) => s.team)
	g("teamID", "getTeamID", (s) => s.team); g("entityType", "getType", (s) => s.summoned ? 2 : 1)
}
class Entity { constructor(s) { this.id = s.id; this._ = s } distance(target) { charge("getCell"); charge("getCellDistance"); const a = this._.cell, b = target._?.cell ?? target; return Math.abs(a._x - b._x) + Math.abs(a._y - b._y) } isAlly() { charge("isAlly"); return this._.team === world.current.team } isEnemy() { charge("isEnemy"); return this._.team !== world.current.team } }
defineEntity(Entity.prototype, false)
class Leek extends Entity {}
class Bulb extends Entity {}
class Chest extends Entity {}
/** `Fight.me` : singleton, `id` = getEntity (5 ops) à chaque lecture ; tous ses accesseurs lisent `this.id`. */
class Me { distance(target) { charge("getEntity"); charge("getCell"); charge("getCellDistance"); const a = world.current.cell, b = target._?.cell ?? target; return Math.abs(a._x - b._x) + Math.abs(a._y - b._y) } }
defineEntity(Me.prototype, true)
Object.defineProperty(Me.prototype, "id", { get() { charge("getEntity"); return world.current.id }, enumerable: true, configurable: true })
const wrappers = new Map()
/** Enveloppe poolée d'une entité (`ent()` d'objects.js : un getType de 15 ops à la première fois). */
function wrapEntity(state) {
	if (state === null || state === undefined) return null
	let e = wrappers.get(state.id)
	if (!e) { charge("getType"); e = Object.freeze(new (state.summoned ? Bulb : Leek)(state)); wrappers.set(state.id, e) }
	return e
}
export const CLASSES = { Cell, Weapon, Chip, Entity, Leek, Bulb, Chest, Me }

/** Combat archivé → monde : carte du moteur (Cell.java : x, y ; FieldClass.getCellX : x − largeur + 1), obstacles, poireaux. */
export function makeFightWorld(fightId, { maxOperations = null, mutate = null } = {}) {
	const fight = JSON.parse(readFileSync(`/home/user/Leekwars-AIs/LWGarden/Data/fights/${fightId}/fight.json`, "utf8"))
	const { map, leeks } = fight.data
	const W = map.width, H = map.height
	const cells = [], byXY = new Map()
	for (let id = 0; id < (W * 2 - 1) * H - (W - 1); id++) {
		const rx = id % (W * 2 - 1), ry = Math.floor(id / (W * 2 - 1))
		const y = ry - rx % W, x = (id - (W - 1) * y) / W
		const cell = new Cell(id, x - W + 1, y)
		cells.push(cell); byXY.set(cell._x * 4096 + cell._y, cell)
	}
	for (const [key, size] of Object.entries(map.obstacles)) {
		const id = Number(key)
		for (const c of size === 2 ? [id, id + W, id + W - 1, id + 2 * W - 1] : [id]) if (cells[c]) cells[c]._obstacle = true
	}
	const at = (x, y) => byXY.get(x * 4096 + y) ?? null
	wrappers.clear()
	world = { cells, at, turn: 1, states: new Map(), fight, said: 0 }
	for (const l of leeks) {
		const s = { id: l.id, name: l.name, level: l.level, life: l.life, maxLife: l.life, tp: l.tp, mp: l.mp, maxTP: l.tp, maxMP: l.mp, strength: l.strength, agility: l.agility,
			wisdom: l.wisdom, resistance: l.resistance, science: l.science, magic: l.magic, frequency: l.frequency, cores: l.cores, ram: l.ram, team: l.team, summoned: l.summon,
			cell: cells[l.cellPos], weapons: l.equipment.weapons.map(weaponByItem), chips: l.equipment.chips.map(chipById), weapon: null, effects: [], launchedEffects: [], cooldowns: new Map() }
		s.cell._entity = s
		world.states.set(s.id, s)
	}
	if (mutate) mutate(world)
	world.current = world.states.get(0)
	const me = new Me()
	world.me = me
	const cur = () => world.current
	const cellOf = (t) => t instanceof Cell ? t : (t instanceof Me ? cur().cell : t._.cell)
	const man = (a, b) => Math.abs(a._x - b._x) + Math.abs(a._y - b._y)
	const sight = engineLineOfSight((x, y) => { const c = at(x, y); return c === null ? null : { x: c._x, y: c._y, obstacle: c._obstacle, entity: c._entity } },
		() => ({ x: cur().cell._x, y: cur().cell._y }), (id) => { const s = world.states.get(id); return s ? { x: s.cell._x, y: s.cell._y } : null })
	const los = (a, b, ignored) => sight({ x: a._x, y: a._y }, { x: b._x, y: b._y }, ignored)
	const canHit = (item, from, to) => { const d = man(from, to); return d >= item._.min_range && d <= item._.max_range && (item._.launch_type === 7 || from._x === to._x || from._y === to._y) && (!item._.los || los(from, to)) }
	const alive = (team, same) => [...world.states.values()].filter((s) => s.life > 0 && (s.team === team) === same)
	Object.assign(me, {
		canUseWeapon(target, w = cur().weapon) { charge("canUseWeapon"); return !!w && cur().tp >= w._.cost && target._.life > 0 && canHit(w, cur().cell, cellOf(target)) },
		canUseChip(c, target) { charge("canUseChip"); return (cur().cooldowns.get(c.id) ?? 0) === 0 && cur().tp >= c._.cost && canHit(c, cur().cell, cellOf(target)) },
		canUseChipOnCell(c, cell) { charge("canUseChipOnCell"); return (cur().cooldowns.get(c.id) ?? 0) === 0 && cur().tp >= c._.cost && canHit(c, cur().cell, cell) },
		chipCells(c, target) { charge("getCellsToUseChip"); return cells.filter((cell) => !cell._obstacle && cell._entity === null && canHit(c, cell, cellOf(target))) },
		weaponCells(target, w = cur().weapon) { charge("getCellsToUseWeapon"); return cells.filter((cell) => !cell._obstacle && cell._entity === null && canHit(w, cell, cellOf(target))) },
		setWeapon(w) { charge("setWeapon"); cur().weapon = w; cur().tp -= 1; return true },
		moveToward(dest, max = cur().mp) { charge(dest instanceof Cell ? "moveTowardCell" : "moveToward"); const to = cellOf(dest); const d = man(cur().cell, to); if (d <= Math.min(max, cur().mp) && to._entity === null) { cur().cell._entity = null; cur().cell = to; to._entity = cur(); cur().mp -= d; return d } return 0 },
		moveAwayFrom() { charge("moveAwayFrom"); return 0 },
		useWeapon(target) { charge("useWeapon"); const w = cur().weapon; if (!w || cur().tp < w._.cost) return -1; cur().tp -= w._.cost; target._.life -= 20; return 1 },
		useChip(c, target) { charge("useChip"); if (cur().tp < c._.cost) return -2; cur().tp -= c._.cost; cur().cooldowns.set(c.id, c._.cooldown); return 1 },
		useChipOnCell(c) { charge("useChipOnCell"); cur().tp -= c._.cost; cur().cooldowns.set(c.id, c._.cooldown); return 1 },
		say() { charge("say"); if (world.said++ < 2) cur().tp -= 1 },
		summon() { charge("summon"); return -1 }
	})
	globalThis.Effect = EFFECT
	globalThis.Chest = Chest; globalThis.Bulb = Bulb; globalThis.Leek = Leek
	globalThis.Color = { rgb: () => 0 }
	globalThis.Message = { Type: {} }
	globalThis.Debug = { log(v, c) { charge(c === undefined ? "debug" : "debugC") }, pause() { charge("pause") }, mark() { charge("mark") }, markText() { charge("markText") }, clearMarks() { charge("clearMarks") }, show() {} }
	globalThis.Network = { getMessages() { return [] }, sendAll() { charge("sendAll"); return true }, sendTo() { charge("sendTo"); return true } }
	globalThis.Registers = { get() { charge("getRegister"); return null }, set() { charge("setRegister"); return true }, all() { charge("getRegisters"); return {} } }
	globalThis.Field = {
		cellFromXY: (x, y) => { charge("getCellFromXY"); return at(x, y) },
		lineOfSight: (a, b, ignored) => { charge("lineOfSight"); return los(a, b, ignored) },
		distance: (a, b) => { charge("getCellDistance"); return man(cellOf(a), cellOf(b)) },
		pathLength: (a, b) => { charge("getPathLength"); return man(cellOf(a), cellOf(b)) },
		getObstacles: () => { charge("getObstacles"); return cells.filter((c) => c._obstacle) }
	}
	globalThis.Fight = {
		get me() { return me },
		get turn() { charge("getTurn"); return world.turn },
		SUMMON_LIMIT: 8,
		getAliveEnemies: () => { charge("getAliveEnemies"); return alive(cur().team, false).map(wrapEntity) },
		getEnemies: () => { charge("getEnemies"); return [...world.states.values()].filter((s) => s.team !== cur().team).map(wrapEntity) },
		getAllies: () => { charge("getAllies"); return [...world.states.values()].filter((s) => s.team === cur().team).map(wrapEntity) },
		getAliveAllies: () => { charge("getAliveAllies"); return alive(cur().team, true).map(wrapEntity) },
		getNearestEnemy: () => { charge("getNearestEnemy"); return wrapEntity(alive(cur().team, false)[0] ?? null) },
		weaponCells: (target, w) => me.weaponCells(target, w), weaponTargets: () => { charge("getWeaponTargets"); return [] }
	}
	installBuiltinCharges()
	const max = maxOperations ?? 1000000 * (world.current.cores ?? 1)
	// System.operations : lecture côté invité (aucun coût natif), total hôte + 0,6 × événements JS (PolyglotEntityAI.getOperations).
	globalThis.System = { get operations() { return meter.total() }, get maxOperations() { charge("getMaxOperations"); return max }, get usedRAM() { charge("getUsedRAM"); return 0 }, get maxRAM() { charge("getMaxRAM"); return 1 } }
	return world
}

// Facturation des builtins natifs (JS_CHARGE_GUARD de PolyglotEntityAI) : 1 op par élément du receveur (sort, fill, reverse, join,
// copyWithin, splice) ou du résultat (slice, concat, flat, Array.from, JSON.stringify, repeat, padStart, padEnd), JSON.parse par caractère.
let builtinsInstalled = false
export function installBuiltinCharges() {
	if (builtinsInstalled) return
	builtinsInstalled = true
	const add = (n) => { if (n > 0) { meter.ops += n; meter.counts.__builtin = (meter.counts.__builtin ?? 0) + n } }
	COST.__builtin = 1
	const wrapLen = (P, name) => { const o = P[name]; Object.defineProperty(P, name, { value: function (...a) { add(this?.length ?? 0); return Reflect.apply(o, this, a) }, writable: true, configurable: true }) }
	const wrapRes = (P, name) => { const o = P[name]; Object.defineProperty(P, name, { value: function (...a) { const r = Reflect.apply(o, this, a); add(r == null ? 0 : r.length ?? 0); return r }, writable: true, configurable: true }) }
	for (const n of ["sort", "fill", "reverse", "join", "copyWithin", "splice"]) wrapLen(Array.prototype, n)
	for (const n of ["slice", "concat", "flat"]) wrapRes(Array.prototype, n)
	wrapRes(Array, "from"); wrapRes(JSON, "stringify")
	for (const n of ["repeat", "padStart", "padEnd"]) wrapRes(String.prototype, n)
}

/** Une ligne de journal : `debug` (100 ops officielles) + 1 op par caractère (leekscript SystemClass.debug : ai.ops(message.length())). */
export function chargeLog(text) {
	charge("debug")
	const n = String(text).length
	meter.ops += n; meter.counts.__logchars = (meter.counts.__logchars ?? 0) + n
}
COST.__logchars = 1
