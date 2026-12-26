// Simulacre de l'API du jeu (`Fight`, `Field`, entités, armes, puces, `Network`, `Debug`) posé sur l'état rejoué d'un combat
// (`replay-state.mjs`). Formes et règles reprises du moteur officiel (leek-wars-generator : `polyglot/objects.js`, `maps/Map.java`,
// `state/State.java`, `classes/*.java`). `System` reste absent : hors du jeu, aucune recherche n'est coupée par les opérations (seul
// le banc de coût, `run-fight.mjs` avec une table de coûts, pose un `System` qui lit le compteur modélisé).
//
// Les actions de l'IA suivent le combat réel : un appel qui correspond à l'action suivante de `fight.json` reçoit son résultat exact
// (jet de dégâts, critique, effets posés). Au premier appel qui ne correspond pas, le tour « diverge » : le reste du tour est joué à
// blanc sur une copie de l'état (PT, PM, position, arme et recharges seulement), puis l'état reprend la suite réelle du combat.
import { engineLineOfSight } from "../../tests/helpers/engine-sight.mjs"
import { cooldownOf, mpOf, step, totalOf, tpOf } from "./replay-state.mjs"

/** Constantes `Effect.*` du jeu (`FightConstants.java`, préfixe `EFFECT_`). */
const EFFECT = {
	DAMAGE: 1, HEAL: 2, FORCE: 3, AGILITY: 4, RELATIVE_SHIELD: 5, ABSOLUTE_SHIELD: 6, MP: 7, TP: 8, TELEPORT: 10, INVERT: 11, RESURRECT: 15,
	BUFF_DAMAGE: 1, BUFF_HEAL: 2, BUFF_FORCE: 3, BUFF_STRENGTH: 3, BUFF_AGILITY: 4, BUFF_RELATIVE_SHIELD: 5, BUFF_ABSOLUTE_SHIELD: 6,
	BUFF_MP: 7, BUFF_TP: 8, BUFF_DEBUFF: 9, BUFF_TELEPORTATION: 10, BOOST_MAX_LIFE: 12, POISON: 13, SUMMON: 14, DEBUFF: 9, KILL: 16,
	SHACKLE_MP: 17, SHACKLE_TP: 18, SHACKLE_STRENGTH: 19, DAMAGE_RETURN: 20, BUFF_RESISTANCE: 21, BUFF_WISDOM: 22, SHACKLE_MAGIC: 24,
	ANTIDOTE: 23, AFTEREFFECT: 25, VULNERABILITY: 26, ABSOLUTE_VULNERABILITY: 27, LIFE_DAMAGE: 28, STEAL_ABSOLUTE_SHIELD: 29,
	NOVA_DAMAGE: 30, RAW_BUFF_MP: 31, RAW_BUFF_TP: 32, POISON_TO_SCIENCE: 33, DAMAGE_TO_ABSOLUTE_SHIELD: 34, DAMAGE_TO_STRENGTH: 35,
	NOVA_DAMAGE_TO_MAGIC: 36, RAW_ABSOLUTE_SHIELD: 37, RAW_BUFF_STRENGTH: 38, RAW_BUFF_MAGIC: 39, RAW_BUFF_SCIENCE: 40,
	RAW_BUFF_AGILITY: 41, RAW_BUFF_RESISTANCE: 42, PROPAGATION: 43, RAW_BUFF_WISDOM: 44, NOVA_VITALITY: 45, SLIDE_TO: 46, ATTRACT: 46,
	SHACKLE_AGILITY: 47, SHACKLE_WISDOM: 48, REMOVE_SHACKLES: 49, MOVED_TO_MP: 50, PUSH: 51, RAW_BUFF_POWER: 52, REPEL: 53,
	RAW_RELATIVE_SHIELD: 54, ALLY_KILLED_TO_AGILITY: 55, KILL_TO_TP: 56, RAW_HEAL: 57, CRITICAL_TO_HEAL: 58, ADD_STATE: 59,
	TOTAL_DEBUFF: 60, STEAL_LIFE: 61, MULTIPLY_STATS: 62, DAMAGE_TO_RESISTANCE: 63, SUPERINFECTION: 64, RAW_SHACKLE_STRENGTH: 65
}
/** Codes de retour d'un tir ou d'un lancer (`attack/Attack.java`). */
const USE = { SUCCESS: 1, INVALID_TARGET: -1, NOT_ENOUGH_TP: -2, INVALID_COOLDOWN: -3, INVALID_POSITION: -4, MAX_USES: -7 }
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const LAUNCH_LINE = 1

/**
 * Pose les objets globaux du jeu sur `replay` et renvoie le monde : `play(entité, ia)` joue un tour, `world.bulbAIs` garde l'IA que
 * `me.summon` a donnée à chaque bulbe. `onLog(texte)` reçoit chaque ligne de journal (`console.log` et `Debug.log`).
 * `meter` (banc de coût, `ops-model.mjs`) : chaque accesseur ou fonction de l'API appelé par l'IA y facture la fonction du jeu que le
 * moteur appelle (`polyglot/objects.js` : `cell.x` → `getCellX`, `me.life` → `getEntity` + `getLife`…) ; ce que le simulacre fait
 * pendant l'appel n'est pas facturé.
 */
export function installWorld(replay, onLog, meter = null) {
	const { grid, tables } = replay
	const world = { replay, scratch: null, current: null, calls: [], done: [], diverged: null, bulbAIs: new Map() }
	const state = () => world.scratch ?? replay.state
	const record = (id) => state().entities.get(id)
	const self = () => record(world.current)
	/** Entité sur la case `cellId` à cet instant (`Nom#id`), ou null. */
	const occupantOf = (cellId) => {
		const entity = state().entities.get(state().occupants.get(cellId))
		return entity === undefined ? null : `${entity.name}#${entity.id}`
	}
	/**
	 * `fn` facturé : `names` est un nom de fonction du jeu, ou rend ceux d'un appel d'après ses arguments. `readsId` : l'accesseur lit
	 * `this.id`, qui coûte un `getEntity` sur `me`. Sans compteur : `fn`.
	 */
	const billed = (names, fn, readsId = false) => meter === null ? fn : function (...args) {
		const called = typeof names === "function" ? names(...args) : names
		if (readsId && this === me) meter.call("getEntity")
		for (const name of Array.isArray(called) ? called : [called]) meter.call(name)
		meter.depth++
		try { return Reflect.apply(fn, this, args) } finally { meter.depth-- }
	}
	/** Remplace chaque accesseur ou méthode de `owner` nommé dans `names` (propriété → fonction du jeu) par sa version facturée. */
	const bill = (owner, names, readsId = false) => {
		for (const [property, name] of Object.entries(names)) {
			const descriptor = Object.getOwnPropertyDescriptor(owner, property)
			if (descriptor.get !== undefined) descriptor.get = billed(name, descriptor.get, readsId)
			else descriptor.value = billed(name, descriptor.value, readsId)
			Object.defineProperty(owner, property, descriptor)
		}
	}
	/** Fonction du jeu que facture la conversion d'un argument en case (`cid` du moteur : une entité coûte un `getCell`). */
	const cellCost = (target) => target instanceof Cell ? [] : ["getCell"]

	// ---- Cases ----
	class Cell {
		#raw
		constructor(raw) { this.id = raw.id; this.#raw = raw; Object.freeze(this) }
		get x() { return this.#raw.x }
		get y() { return this.#raw.y }
		get obstacle() { return this.#raw.obstacle }
		get entity() { return entityOf(state().occupants.get(this.id)) }
		get empty() { return !this.obstacle && !state().occupants.has(this.id) }
	}
	bill(Cell.prototype, { x: "getCellX", y: "getCellY", obstacle: "isObstacle", entity: "getEntityOnCell", empty: "isEmptyCell" })
	const cells = grid.cells.map((raw) => new Cell(raw))
	const cellAt = (x, y) => { const raw = grid.at(x, y); return raw === null ? null : cells[raw.id] }
	const cellOf = (target) => target instanceof Cell ? target : target?.cell ?? null
	const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
	const free = (cell) => !cell.obstacle && !state().occupants.has(cell.id)

	// ---- Armes et puces : une enveloppe par item, comparable par référence ----
	const items = new Map()
	const defs = new Map()
	const itemOf = (def) => {
		if (def === undefined) return null
		let item = items.get(def)
		if (item !== undefined) return item
		// Accesseur de l'item, facturé à la fonction du jeu `name` (`getWeaponCost`, `getChipCost`…).
		const read = (name, get) => ({ get: billed(name, get), enumerable: true })
		const constant = (name, value) => read(name, () => value)
		const of = def.kind === "chip" ? "getChip" : "getWeapon"
		item = Object.defineProperties({ id: def.id }, {
			name: constant(`${of}Name`, def.name), cost: constant(`${of}Cost`, def.cost), minRange: constant(`${of}MinRange`, def.minRange),
			maxRange: constant(`${of}MaxRange`, def.maxRange), needsLos: constant(def.kind === "chip" ? "chipNeedLos" : "weaponNeedLos", def.los),
			launchType: constant(`${of}LaunchType`, def.launchType), area: constant(`${of}Area`, def.area),
			maxUses: constant(`${of}MaxUses`, def.maxUses), features: constant(`${of}Effects`, Object.freeze([...def.features]))
		})
		if (def.kind === "chip") {
			const template = tables.summons.get(def.features.find((feature) => feature.type === EFFECT.SUMMON)?.minValue)
			Object.defineProperties(item, {
				cooldown: constant("getChipCooldown", def.cooldown),
				currentCooldown: read("getCooldown", () => cooldownOf(state(), self(), def)),
				currentCooldownOf: { value: billed("getCooldown", (entity) => cooldownOf(state(), record(entity.id), def)) },
				bulbChips: read("getBulbChips", () => template === undefined ? [] : template.chips.map((id) => itemOf(tables.chipById.get(id)))),
				bulbStats: constant("getBulbStats", template === undefined ? null : template.stats)
			})
		}
		items.set(def, Object.freeze(item))
		defs.set(item, def)
		return item
	}
	const weaponOf = (id) => itemOf(tables.weaponById.get(id))
	const chipOf = (id) => itemOf(tables.chipById.get(id))

	// ---- Entités ----
	const effectOf = (effect) => Object.freeze({
		type: effect.type, value: effect.value, caster: entityOf(effect.caster), turns: effect.turns, critical: false,
		item: itemOf(tables.chipById.get(effect.item) ?? tables.weaponById.get(effect.item)), target: entityOf(effect.target),
		modifiers: effect.modifiers
	})
	const effectsWhere = (test) => [...state().effects.values()].filter(test).map(effectOf)
	class Entity {
		constructor(id) { this.id = id }
		get name() { return record(this.id).name }
		get level() { return record(this.id).level }
		get life() { return record(this.id).life }
		get maxLife() { return record(this.id).maxLife }
		// Hors de son tour, une entité n'a rien dépensé : `tp` et `mp` valent alors ses totaux (moteur : `Entity.getTP`).
		get tp() { return tpOf(state(), record(this.id)) }
		get mp() { return mpOf(state(), record(this.id)) }
		get maxTP() { return totalOf(state(), record(this.id), "tp") }
		get maxMP() { return totalOf(state(), record(this.id), "mp") }
		get strength() { return totalOf(state(), record(this.id), "strength") }
		get agility() { return totalOf(state(), record(this.id), "agility") }
		get wisdom() { return totalOf(state(), record(this.id), "wisdom") }
		get resistance() { return totalOf(state(), record(this.id), "resistance") }
		get science() { return totalOf(state(), record(this.id), "science") }
		get magic() { return totalOf(state(), record(this.id), "magic") }
		get absoluteShield() { return totalOf(state(), record(this.id), "absoluteShield") }
		get relativeShield() { return totalOf(state(), record(this.id), "relativeShield") }
		get frequency() { return record(this.id).frequency }
		get cores() { return record(this.id).cores }
		get ram() { return record(this.id).ram }
		get cell() { const id = record(this.id).cell; return id === null ? null : cells[id] }
		get weapon() { return weaponOf(record(this.id).weapon) }
		get weapons() { return record(this.id).weapons.map(weaponOf).filter((weapon) => weapon !== null) }
		get chips() { return record(this.id).chips.map(chipOf).filter((chip) => chip !== null) }
		get effects() { return effectsWhere((effect) => effect.target === this.id) }
		get launchedEffects() { return effectsWhere((effect) => effect.caster === this.id) }
		get summoned() { return record(this.id).summon }
		get summoner() { return entityOf(record(this.id).owner) }
		get alive() { return record(this.id).alive }
		get dead() { return !record(this.id).alive }
		get birthTurn() { return record(this.id).birthTurn }
		// Rang dans l'ordre de jeu (`Order.getEntityTurnOrder`, `replay-state.mjs`) ; mort : null (`FightClass.getEntityTurnOrder`).
		get turnOrder() { const at = state().order.indexOf(this.id); return record(this.id).alive && at >= 0 ? at + 1 : null }
		// Doc officielle d'`isStatic` : tourelle (2), coffre (3).
		get isStatic() { const type = record(this.id).type; return type === 2 || type === 3 }
		// Camp (`EntityClass.getSide`) : l'équipe du combat archivée (`leeks[].team`, celle de l'invocateur pour une invocation).
		get side() { return record(this.id).team }
		// Éleveur (`getFarmerID`) : celui de `leeks[].farmer` archivé ; absent : null, comme le moteur pour un combat anonyme.
		get farmerID() { return record(this.id).farmer ?? null }
		distance(target) { return distance(this.cell, cellOf(target)) }
	}
	bill(Entity.prototype, {
		name: "getName", level: "getLevel", life: "getLife", maxLife: "getTotalLife", tp: "getTP", mp: "getMP", maxTP: "getTotalTP",
		maxMP: "getTotalMP", strength: "getStrength", agility: "getAgility", wisdom: "getWisdom", resistance: "getResistance",
		science: "getScience", magic: "getMagic", absoluteShield: "getAbsoluteShield", relativeShield: "getRelativeShield",
		frequency: "getFrequency", cores: "getCores", ram: "getRAM", cell: "getCell", weapon: "getWeapon", weapons: "getWeapons",
		chips: "getChips", effects: "getEffects", launchedEffects: "getLaunchedEffects", summoned: "isSummon", summoner: "getSummoner",
		alive: "isAlive", dead: "isDead", birthTurn: "getBirthTurn", turnOrder: "getEntityTurnOrder", isStatic: "isStatic", side: "getSide",
		farmerID: "getFarmerID", distance: (target) => ["getCell", "getCellDistance", ...cellCost(target)]
	}, true)
	class Leek extends Entity {}
	class Bulb extends Entity {}
	class Chest extends Entity {}
	// Tourelle d'équipe (`fight.json` : type 2 ; pont `objects.js` : classe `Turret`, fiche 322). Son équipement n'est pas dans `fight.json`.
	class Turret extends Entity {}
	const CLASSES = { 0: Leek, 1: Bulb, 2: Turret, 3: Chest }
	const pool = new Map()
	function entityOf(id) {
		if (id === null || id === undefined) return null
		let entity = pool.get(id)
		if (entity === undefined) {
			const type = replay.state.entities.get(id)?.type
			if (type === undefined) return null
			// Moteur : une enveloppe par entité, créée au premier passage par un `getType` (`ent()` d'`objects.js`).
			meter?.call("getType", true)
			pool.set(id, entity = Object.freeze(new (CLASSES[type] ?? Entity)(id)))
		}
		return entity
	}
	/** Entités triées par équipe puis par identifiant (ordre du moteur supposé) ; une invocation morte quitte les listes. */
	const listed = (test) => [...state().entities.values()].filter((entity) => (entity.alive || !entity.summon) && test(entity))
		.sort((a, b) => a.team - b.team || a.id - b.id).map((entity) => entityOf(entity.id))

	// ---- Portée, ligne de vue, chemins (`Map.verifyRange`, `Map.verifyLoS`, `Map.getPossibleCastCellsForTarget`) ----
	const sight = engineLineOfSight(cellAt, () => self().cell === null ? null : cells[self().cell], (id) => entityOf(id)?.cell ?? null)
	const idsOf = (ignored) => Array.isArray(ignored) ? ignored.map((entry) => entry?.id ?? entry) : ignored?.id ?? ignored
	const lineOfSight = (from, to, ignored) => sight(from, to, ignored === undefined ? undefined : idsOf(ignored))
	const inRange = (def, from, to) => {
		const dx = from.x - to.x, dy = from.y - to.y
		const far = Math.abs(dx) + Math.abs(dy)
		if (far > def.maxRange || far < def.minRange) return false
		if (from === to) return true
		if ((def.launchType & 1) === 0 && (dx === 0 || dy === 0)) return false
		if ((def.launchType & 2) === 0 && Math.abs(dx) === Math.abs(dy)) return false
		return !((def.launchType & 4) === 0 && Math.abs(dx) !== Math.abs(dy) && dx !== 0 && dy !== 0)
	}
	const canUse = (def, from, to) => from !== null && to !== null && inRange(def, from, to) && (!def.los || sight(from, to))
	/** Cases libres (ou la mienne) d'où `def` atteint `target`, dans l'ordre du moteur. */
	const castCells = (def, target) => {
		const mine = self().cell
		const available = (cell) => cell !== null && (free(cell) || cell.id === mine)
		const found = []
		if (target === null || target.obstacle) return found
		if (def.launchType === LAUNCH_LINE) {
			const open = [true, true, true, true]
			if (def.minRange === 0 && available(target)) found.push(target)
			for (let i = 1; i <= def.maxRange; i++) {
				for (let dir = 0; dir < 4; dir++) {
					if (!open[dir]) continue
					const cell = cellAt(target.x + i * STEPS[dir][0], target.y + i * STEPS[dir][1])
					if (cell === null) { open[dir] = false; continue }
					const ok = available(cell)
					if (def.los && (!ok || cell.obstacle)) open[dir] = false
					else if (def.minRange <= i && ok) found.push(cell)
				}
			}
			return found
		}
		const reach = (def.launchType & 1) !== 0 ? def.maxRange : (def.launchType & 4) !== 0 ? def.maxRange - 1 : Math.floor(def.maxRange / 2)
		for (let dx = -reach; dx <= reach; dx++) {
			for (let dy = -reach; dy <= reach; dy++) {
				const cell = cellAt(target.x + dx, target.y + dy)
				if (available(cell) && inRange(def, cell, target) && (!def.los || sight(cell, target))) found.push(cell)
			}
		}
		return found
	}
	/** Plus court chemin (cases après le départ) vers `goal`, sans traverser obstacle ni entité ; vers une case occupée : jusqu'à sa voisine. */
	const pathTo = (from, goal) => {
		const previous = new Map([[from.id, null]])
		const queue = [from]
		for (let head = 0; head < queue.length; head++) {
			const cell = queue[head]
			for (const [dx, dy] of STEPS) {
				const next = cellAt(cell.x + dx, cell.y + dy)
				if (next === null || previous.has(next.id)) continue
				if (next !== goal && !free(next)) continue
				previous.set(next.id, cell)
				if (next === goal) {
					const path = []
					for (let at = free(goal) ? goal : cell; at !== from; at = previous.get(at.id)) path.unshift(at)
					return path
				}
				queue.push(next)
			}
		}
		return null
	}

	// ---- Actions : suivre le combat réel, ou jouer à blanc après une divergence ----
	/** Consomme l'action suivante du combat si `match` la reconnaît (son résultat exact s'applique) ; sinon le tour diverge. */
	const follow = (label, match) => {
		world.calls.push(label)
		if (world.scratch === null) {
			const next = replay.actions[replay.index]
			if (next !== undefined && match(next)) return step(replay)
			world.diverged = label
			world.scratch = structuredClone(replay.state)
		}
		return null
	}
	const spend = (def) => {
		const me = self()
		me.usedTp += def.cost
		me.uses.set(`${def.kind}${def.id}`, usesOf(me, def) + 1)
		if (def.kind !== "chip" || def.cooldown === 0) return
		const turns = def.cooldown < 0 ? 66 : def.cooldown
		if (!def.teamCooldown) me.cooldowns.set(def.id, turns)
		else state().teamCooldowns.set(me.team, new Map(state().teamCooldowns.get(me.team) ?? []).set(def.id, turns))
	}
	const usesOf = (entity, def) => entity.uses.get(`${def.kind}${def.id}`) ?? 0
	const move = (label, goal, limit, matches) => {
		const me = self()
		if (!me.alive || !(limit > 0) || goal === null || goal.id === me.cell) return 0
		const from = cells[me.cell]
		const path = pathTo(from, goal)
		const steps = path === null ? 0 : Math.min(limit, path.length)
		if (steps === 0) return 0
		const applied = follow(label, (next) => next[0] === 10 && next[1] === me.id && matches(next, steps, path))
		if (applied !== null) {
			world.done.push({ type: "move", from: from.id, to: applied[0][2], mp: applied[0][3].length })
			return applied[0][3].length
		}
		world.done.push({ type: "move", from: from.id, to: path[steps - 1].id, mp: steps })
		const scratch = self()
		state().occupants.delete(scratch.cell)
		scratch.cell = path[steps - 1].id
		state().occupants.set(scratch.cell, scratch.id)
		scratch.usedMp += steps
		return steps
	}
	const cast = (chip, target, summonAI) => {
		const me = self()
		const def = defs.get(chip)
		if (def === undefined || !me.alive || target === null || !me.chips.includes(def.id)) return USE.INVALID_TARGET
		if (def.cost > tpOf(state(), me)) return USE.NOT_ENOUGH_TP
		if (cooldownOf(state(), me, def) > 0) return USE.INVALID_COOLDOWN
		if (def.maxUses !== -1 && usesOf(me, def) >= def.maxUses) return USE.MAX_USES
		if (target.obstacle || !canUse(def, cells[me.cell], target) || (summonAI !== undefined && !free(target))) return USE.INVALID_POSITION
		const label = `${def.name}@${target.id}`
		world.done.push({ type: "chip", item: def.name, cell: target.id, target: occupantOf(target.id), tp: def.cost })
		const applied = follow(label, (next) => next[0] === 12 && next[1] === def.template && next[2] === target.id)
		if (applied === null) { spend(def); return USE.SUCCESS }
		const summoned = applied.find((action) => action[0] === 9)
		if (summonAI !== undefined && summoned !== undefined) world.bulbAIs.set(summoned[2], summonAI)
		return applied[0][3]
	}
	const fire = (target) => {
		const me = self()
		const def = tables.weaponById.get(me.weapon)
		const cell = cellOf(target)
		if (def === undefined || !me.alive || cell === null) return USE.INVALID_TARGET
		if (def.cost > tpOf(state(), me)) return USE.NOT_ENOUGH_TP
		if (def.maxUses !== -1 && usesOf(me, def) >= def.maxUses) return USE.MAX_USES
		if (!canUse(def, cells[me.cell], cell)) return USE.INVALID_POSITION
		world.done.push({ type: "weapon", item: def.name, cell: cell.id, target: occupantOf(cell.id), tp: def.cost })
		const applied = follow(`${def.name}>#${target.id}`, (next) => next[0] === 16 && next[1] === cell.id)
		if (applied === null) { spend(def); return USE.SUCCESS }
		return applied[0][2]
	}
	class Me extends Entity {
		constructor() { super(-1); Object.defineProperty(this, "id", { get: billed("getEntity", () => world.current), set() {}, enumerable: true }) }
		moveToward(target, mp) {
			const goal = cellOf(target)
			const limit = Math.min(mp ?? Infinity, mpOf(state(), self()))
			const exact = target instanceof Cell
			return move(`move>${exact ? goal?.id : `#${target?.id}`}`, goal, limit, (next, steps, path) =>
				next[3].length === steps && (!exact || steps < path.length || next[2] === goal.id))
		}
		// Le chemin de fuite du moteur n'est pas refait : seul le déplacement réel du combat est repris.
		moveAwayFrom(target, mp) {
			const limit = Math.min(mp ?? Infinity, mpOf(state(), self()))
			if (!self().alive || !(limit > 0)) return 0
			const from = self().cell
			const applied = follow(`away#${target?.id}`, (next) => next[0] === 10 && next[1] === world.current && next[3].length <= limit)
			if (applied === null) return 0
			world.done.push({ type: "move", from, to: applied[0][2], mp: applied[0][3].length })
			return applied[0][3].length
		}
		setWeapon(weapon) {
			const me = self()
			const def = defs.get(weapon)
			if (def === undefined || !me.weapons.includes(def.id) || tpOf(state(), me) < 1) return false
			world.done.push({ type: "equip", item: def.name, tp: 1 })
			if (follow(`equip:${def.name}`, (next) => next[0] === 13 && next[1] === def.template) === null) { self().weapon = def.id; self().usedTp += 1 }
			return true
		}
		useWeapon(target) { return fire(target) }
		useChip(chip, target) { return cast(chip, cellOf(target ?? this)) }
		useChipOnCell(chip, cell) { return cast(chip, cell) }
		useWeaponOnCell(cell) { return fire(cell) }
		summon(chip, cell, ai) { return typeof ai === "function" ? cast(chip, cell, ai) : USE.INVALID_TARGET }
		say() {
			if (tpOf(state(), self()) < 1) return false
			world.done.push({ type: "say", tp: 1 })
			if (follow("say", (next) => next[0] === 203) === null) self().usedTp += 1
			return true
		}
		canUseWeapon(target, weapon) {
			const def = weapon === undefined || weapon === null ? tables.weaponById.get(self().weapon) : defs.get(weapon)
			return def !== undefined && canUse(def, this.cell, cellOf(target))
		}
		canUseChip(chip, target) { return defs.has(chip) && canUse(defs.get(chip), this.cell, cellOf(target)) }
		canUseChipOnCell(chip, cell) { return defs.has(chip) && canUse(defs.get(chip), this.cell, cell) }
		canUseWeaponOnCell(cell, weapon) {
			const def = weapon === undefined || weapon === null ? tables.weaponById.get(self().weapon) : defs.get(weapon)
			return def !== undefined && canUse(def, this.cell, cell)
		}
		chipCells(chip, target) { return castCells(defs.get(chip), cellOf(target)) }
		weaponCells(target, weapon) { return Fight.weaponCells(target, weapon) }
	}
	const onCell = (cellName, entityName) => (target) => target instanceof Cell ? cellName : entityName
	bill(Me.prototype, {
		moveToward: onCell("moveTowardCell", "moveToward"), moveAwayFrom: onCell("moveAwayFromCell", "moveAwayFrom"), setWeapon: "setWeapon",
		useWeapon: "useWeapon", useWeaponOnCell: (cell) => ["useWeaponOnCell", ...cellCost(cell)], useChip: "useChip", useChipOnCell: (chip, cell) => ["useChipOnCell", ...cellCost(cell)], summon: "summon",
		say: "say", canUseWeapon: "canUseWeapon", canUseWeaponOnCell: (cell) => ["canUseWeaponOnCell", ...cellCost(cell)], canUseChip: "canUseChip", canUseChipOnCell: (chip, cell) => ["canUseChipOnCell", ...cellCost(cell)],
		chipCells: (chip, target) => target instanceof Cell ? "getCellsToUseChipOnCell" : "getCellsToUseChip",
		weaponCells: onCell("getCellsToUseWeaponOnCell", "getCellsToUseWeapon")
	})
	const me = new Me()

	const Fight = {
		get me() { return me },
		get turn() { return state().round },
		SUMMON_LIMIT: 8,
		// Type du combat rejoué (`fight.type` du rapport : 7 colosse), lu par `Classes/ColossusMode.ts`.
		get type() { return replay.type },
		// Contexte du combat rejoué (`fight.context` du rapport : 4 tournoi d'IA), lu par `Classes/ImposedProfile.ts` ; `Context` : constantes du jeu.
		get context() { return replay.context },
		Context: { AI_TOURNAMENT: 4 },
		getAllies: () => listed((entity) => entity.team === self().team),
		getEnemies: () => listed((entity) => entity.team !== self().team),
		getAliveEnemies: () => listed((entity) => entity.team !== self().team && entity.alive),
		getNearestEnemy: () => {
			const mine = me.cell
			let nearest = null, best = Infinity
			for (const enemy of Fight.getAliveEnemies()) {
				const far = (enemy.cell.x - mine.x) ** 2 + (enemy.cell.y - mine.y) ** 2
				if (far < best) { best = far; nearest = enemy }
			}
			return nearest
		},
		weaponCells: (target, weapon) => {
			const def = weapon === undefined || weapon === null ? tables.weaponById.get(self().weapon) : defs.get(weapon)
			return def === undefined ? [] : castCells(def, cellOf(target))
		}
	}
	bill(Fight, { turn: "getTurn", getAllies: "getAllies", getEnemies: "getEnemies", getAliveEnemies: "getAliveEnemies",
		getNearestEnemy: "getNearestEnemy", weaponCells: onCell("getCellsToUseWeaponOnCell", "getCellsToUseWeapon") })
	const log = (value) => onLog(String(value))
	/** Ligne de journal facturée : `debug` (`debugC` en couleur) plus 1 par caractère. */
	const logged = (value, color) => {
		if (meter === null) return log(value)
		meter.log(value, color !== undefined)
		meter.depth++
		try { log(value) } finally { meter.depth-- }
	}
	const Field = { cellFromXY: cellAt, lineOfSight }
	bill(Field, { cellFromXY: "getCellFromXY", lineOfSight: (a, b) => ["lineOfSight", ...cellCost(a), ...cellCost(b)] })
	// Messages d'équipe : `fight.json` ne les contient pas. Le canal existe, rien n'y arrive.
	const Network = { sendAll() {}, sendTo: () => true, getMessages: () => [] }
	bill(Network, { sendAll: "sendAll", sendTo: "sendTo", getMessages: "getMessages" })
	const Debug = { log: logged, mark: () => true, markText: () => true, show() {}, clearMarks() {}, pause() {} }
	bill(Debug, { mark: "mark", markText: "markText", show: "show", clearMarks: "clearMarks", pause: "pause" })
	const Color = { rgb: (r, g, b) => (r << 16) | (g << 8) | b }
	bill(Color, { rgb: "getColor" })
	Object.assign(globalThis, { Fight, Chest, Bulb, Turret, Effect: EFFECT, Color, Field, Message: { Type: { CUSTOM: 13 } }, Network, Debug })
	console.log = (value) => logged(value)

	/**
	 * Joue le tour de `entityId` avec `ai`. Renvoie les appels d'action faits et, si le tour a divergé du combat, le premier appel en
	 * cause (`fin de tour` : l'IA s'est arrêtée alors que le combat avait encore une action de cette entité).
	 * Option `realEnd` (absente par défaut : rien ne change) : mémoire alignée sur le combat réel. Après l'IA, le reste des actions réelles
	 * du tour est appliqué (jusqu'à sa fin de tour, action 8, non appliquée), puis `realEnd()` est appelée, l'entité encore courante, sur cet état : l'appelant
	 * y refait la clôture de son tour (`recordMyTurnEnd` du build : PV, case et exposition annoncée de la case réellement occupée, au lieu de
	 * la case finale du plan rejoué quand le tour a divergé). Ses appels d'action ne sont pas comptés.
	 * Rend aussi `actions` (actions faites, réelles ou à blanc : `{ type: move|equip|weapon|chip|say, … }`, cible lue sur la case au moment
	 * de l'action) et `spent` (PT et PM dépensés par l'IA pendant le tour, lus avant la fin de tour).
	 */
	world.play = (entityId, ai, { realEnd } = {}) => {
		world.current = entityId
		world.calls = []
		world.done = []
		world.diverged = null
		let spent = null
		try { ai() }
		finally {
			const me = self()
			spent = me === undefined ? null : { tp: me.usedTp, mp: me.usedMp }
			world.scratch = null
		}
		// Paroles de fin de tour que le build ne dit plus (une phrase de récit par tour, deux dans les combats d'avant) : sans effet tactique,
		// consommées sans divergence.
		while (world.diverged === null && replay.actions[replay.index]?.[0] === 203) step(replay)
		if (world.diverged === null && [10, 12, 13, 16, 203].includes(replay.actions[replay.index]?.[0])) world.diverged = "fin de tour"
		const played = { calls: world.calls, diverged: world.diverged, actions: world.done, spent }
		if (realEnd !== undefined) {
			while (replay.index < replay.actions.length && replay.actions[replay.index][0] !== 7 && replay.actions[replay.index][0] !== 8) step(replay)
			world.calls = []
			world.done = []
			realEnd()
		}
		return played
	}
	return world
}
