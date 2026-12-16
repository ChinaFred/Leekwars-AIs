// État d'un combat archivé, reconstruit en rejouant `data.actions` de `fight.json`. Module pur : ni affichage, ni API du jeu, ni
// code de l'IA. Il sert au banc de rejeu des décisions (`bench.mjs`) et au banc de coût en opérations.
// Codes et formats des actions : `action/Action.java` et `action/Action*.java` du moteur officiel (leek-wars-generator).
// Ce que l'état ne sait pas reproduire est écrit dans `state.causes` (voir `doubt`) : les tours qui suivent sont « non reproduits ».

/** Effet → caractéristique modifiée et signe (`effect/Effect*.java` : `stats.setStat`). */
const STAT_OF_EFFECT = {
	3: ["strength", 1], 38: ["strength", 1], 19: ["strength", -1], 65: ["strength", -1],
	4: ["agility", 1], 41: ["agility", 1], 47: ["agility", -1],
	5: ["relativeShield", 1], 54: ["relativeShield", 1], 26: ["relativeShield", -1],
	6: ["absoluteShield", 1], 37: ["absoluteShield", 1], 27: ["absoluteShield", -1],
	7: ["mp", 1], 31: ["mp", 1], 17: ["mp", -1], 8: ["tp", 1], 32: ["tp", 1], 18: ["tp", -1],
	21: ["resistance", 1], 42: ["resistance", 1], 22: ["wisdom", 1], 44: ["wisdom", 1], 48: ["wisdom", -1],
	39: ["magic", 1], 24: ["magic", -1], 40: ["science", 1]
}
/** Effets périodiques (soin sur la durée, poison, séquelle) : leur durée se décompte au début du tour de leur CIBLE (`PeriodicEffect`). */
const PERIODIC = new Set([2, 13, 25])
/** Effets qui déplacent une entité sans action 10 : attraction, poussée, répulsion. Positions inconnues ensuite. */
const UNTRACKED_MOVES = new Set([46, 51, 53])
const TELEPORT = 10
/** Effet du colosse (`Effect.TYPE_MULTIPLY_STATS`, `EffectMultiplyStats.java`) : caractéristiques de base × sa valeur, vie comprise. */
const MULTIPLY_STATS = 62
const MULTIPLIED = new Set(["strength", "agility", "resistance", "wisdom", "science", "magic", "tp", "mp"])
const PERMUTATION = 11
const SUMMON = 14
/** Recharge « une fois par combat » (`cooldown` −1) : `State.MAX_TURNS + 2` dans le moteur. */
const FOREVER = 66
/** Actions faites par l'entité qui joue (ou bornes de tour) ; tout le reste est la conséquence de l'action qui précède. */
const OWN = new Set([4, 6, 7, 8, 10, 12, 13, 16, 201, 203, 205, 1002])

/**
 * Grille du combat (`maps/Cell.java`, `maps/Map.java`) : cases numérotées, coordonnées de l'API (`getCellX` = x du moteur − largeur + 1),
 * obstacles de `map.obstacles` (case d'ancrage → taille : 1 case, ou 2 × 2 vers l'est et le sud).
 */
export function buildGrid(map) {
	const { width, height } = map
	const rows = width * 2 - 1
	const cells = []
	const byXY = new Map()
	for (let id = 0; id < rows * height - (width - 1); id++) {
		const column = id % rows, line = Math.floor(id / rows)
		const y = line - (column % width)
		const cell = { id, x: (id - (width - 1) * y) / width - width + 1, y, obstacle: false,
			east: !(line + 1 === height && column >= width) && column + 1 !== width, south: !(line + 1 === height && column >= width) && column !== 0 }
		cells.push(cell)
		byXY.set(cell.x * 4096 + cell.y, cell)
	}
	const unknownObstacles = []
	for (const [key, size] of Object.entries(map.obstacles ?? {})) {
		const anchor = cells[Number(key)]
		if (anchor === undefined) continue
		if (size === 1 || size === true) { anchor.obstacle = true; continue }
		if (size !== 2) { unknownObstacles.push(size); continue }
		const east = anchor.east ? cells[anchor.id + width] : undefined
		const south = anchor.south ? cells[anchor.id + width - 1] : undefined
		const southEast = south?.east ? cells[south.id + width] : undefined
		// Moteur : un obstacle qui déborde de la grille n'est pas posé du tout.
		if (east === undefined || south === undefined || southEast === undefined) continue
		for (const cell of [anchor, east, south, southEast]) cell.obstacle = true
	}
	return { width, height, cells, at: (x, y) => byXY.get(x * 4096 + y) ?? null, unknownObstacles }
}

/** Met `id` dans l'ordre de jeu juste après `owner` s'il y est (et `id` absent) ; vrai si fait. */
function insertAfter(state, owner, id) {
	const at = owner === null || owner === undefined ? -1 : state.order.indexOf(owner)
	if (at < 0 || state.order.includes(id)) return false
	state.order.splice(at + 1, 0, id)
	return true
}

/** Note une action ou une donnée que le banc ne sait pas reproduire : l'état n'est plus sûr jusqu'à la fin du combat. */
function doubt(state, cause) {
	if (!state.causes.includes(cause)) state.causes.push(cause)
}

function place(state, entity, cellId) {
	if (entity.cell !== null && state.occupants.get(entity.cell) === entity.id) state.occupants.delete(entity.cell)
	entity.cell = cellId
	if (cellId !== null) state.occupants.set(cellId, entity.id)
}

function entityOf(leek) {
	return {
		id: leek.id, name: leek.name, team: leek.team, farmer: leek.farmer, type: leek.type ?? 0, summon: leek.summon === true,
		owner: leek.owner ?? null, level: leek.level, alive: leek.summon !== true, cell: null, life: leek.life, maxLife: leek.life,
		base: { tp: leek.tp, mp: leek.mp, strength: leek.strength, agility: leek.agility, wisdom: leek.wisdom, resistance: leek.resistance,
			science: leek.science, magic: leek.magic, relativeShield: 0, absoluteShield: 0 },
		frequency: leek.frequency, cores: leek.cores, ram: leek.ram, usedTp: 0, usedMp: 0, weapon: null,
		weapons: [...(leek.equipment?.weapons ?? [])], chips: [...(leek.equipment?.chips ?? [])],
		cooldowns: new Map(), uses: new Map(), birthTurn: 1, drift: false
	}
}

/**
 * Ordre de jeu du départ (moteur `State.computeStartOrder`, tirage non rejouable) : les entités de la première manche, dans l'ordre de
 * leurs actions 7 ; une invocation y entre par son action 9 (`initialState` ne la met pas). Une entité morte avant son premier tour en
 * manque : les rangs des suivantes diffèrent du moteur, pas leur ordre.
 */
function startOrderOf(data) {
	const summons = new Set(data.leeks.filter((leek) => leek.summon === true).map((leek) => leek.id))
	const order = []
	for (const action of data.actions) {
		if (action[0] === 6) break
		if (action[0] === 7 && !summons.has(action[1]) && !order.includes(action[1])) order.push(action[1])
	}
	return order
}

/** État du début du combat : entités de `data.leeks` (les invocations attendent leur action 9), recharges initiales, ordre de jeu. */
function initialState(data, grid, tables) {
	const order = startOrderOf(data)
	const state = {
		round: 1, current: null, entities: new Map(), occupants: new Map(), effects: new Map(), teamCooldowns: new Map(),
		lastChip: null, causes: [], order, startOrder: [...order]
	}
	if (grid.unknownObstacles.length > 0) doubt(state, `obstacle de taille inconnue (${[...new Set(grid.unknownObstacles)].join(", ")})`)
	for (const leek of data.leeks) {
		const entity = entityOf(leek)
		state.entities.set(entity.id, entity)
		if (entity.summon) continue
		place(state, entity, leek.cellPos)
		if (entity.type === 0 && leek.equipment === undefined) doubt(state, "équipement absent de fight.json")
		for (const id of entity.weapons) if (!tables.weaponById.has(id)) doubt(state, `arme ${id} absente de la table`)
		for (const id of entity.chips) {
			const chip = tables.chipById.get(id)
			if (chip === undefined) doubt(state, `puce ${id} absente de la table`)
			// Moteur (`State.init`) : utilisable à partir du tour `initial_cooldown + 1`, le compteur baisse au début de chaque tour.
			else if (chip.initialCooldown > 0 && !chip.teamCooldown) entity.cooldowns.set(id, chip.initialCooldown + 1)
		}
	}
	return state
}

/** `Entity.decrementOrRemove` du moteur : une recharge à 1 disparaît, les autres perdent un tour. */
function decrement(cooldowns) {
	for (const [id, left] of cooldowns) {
		if (left <= 1) cooldowns.delete(id)
		else cooldowns.set(id, left - 1)
	}
}

/** Caractéristique courante : base + effets actifs sur l'entité (`Entity.getStat`). `tp` et `mp` : les TOTAUX. */
export function totalOf(state, entity, stat) {
	let value = entity.base[stat] ?? 0
	for (const effect of state.effects.values()) {
		if (effect.target !== entity.id) continue
		// Colosse (`EffectMultiplyStats`) : la caractéristique de base × le facteur (le moteur ajoute base × (facteur − 1)).
		if (effect.type === MULTIPLY_STATS) { if (MULTIPLIED.has(stat) && effect.value > 1) value += (entity.base[stat] ?? 0) * (effect.value - 1); continue }
		const change = STAT_OF_EFFECT[effect.type]
		if (change !== undefined && change[0] === stat) value += change[1] * effect.value
	}
	return value
}

/** PT et PM disponibles : le total moins ce que l'entité a dépensé pendant son tour (0 hors de son tour). */
export const tpOf = (state, entity) => totalOf(state, entity, "tp") - entity.usedTp
export const mpOf = (state, entity) => totalOf(state, entity, "mp") - entity.usedMp

/** Recharge restante d'une puce pour une entité ; une recharge d'équipe (invocation) est tenue par équipe (`State.getCooldown`). */
export function cooldownOf(state, entity, chip) {
	return (chip.teamCooldown ? state.teamCooldowns.get(entity.team)?.get(chip.id) : entity.cooldowns.get(chip.id)) ?? 0
}

function startCooldown(state, entity, chip) {
	if (chip.cooldown === 0) return
	const turns = chip.cooldown < 0 ? FOREVER : chip.cooldown
	if (!chip.teamCooldown) { entity.cooldowns.set(chip.id, turns); return }
	if (!state.teamCooldowns.has(entity.team)) state.teamCooldowns.set(entity.team, new Map())
	state.teamCooldowns.get(entity.team).set(chip.id, turns)
}

const used = (entity, item) => entity.uses.set(`${item.kind}${item.id}`, (entity.uses.get(`${item.kind}${item.id}`) ?? 0) + 1)

/** Déplacements portés par l'item lui-même : téléportation et permutation se lisent sur la case visée, le reste est inconnu. */
function moveByItem(state, caster, item, cellId) {
	for (const feature of item.features) {
		if (feature.type === TELEPORT) place(state, caster, cellId)
		else if (feature.type === PERMUTATION) {
			const other = state.entities.get(state.occupants.get(cellId))
			if (other === undefined || other.id === caster.id) continue
			const from = caster.cell
			state.occupants.delete(from)
			state.occupants.delete(cellId)
			place(state, caster, cellId)
			place(state, other, from)
		} else if (UNTRACKED_MOVES.has(feature.type)) doubt(state, `${item.name} déplace une entité sans action de déplacement`)
	}
}

/** Applique UNE action du combat à l'état. */
export function applyAction(state, action, tables) {
	const current = state.entities.get(state.current)
	switch (action[0]) {
		case 6:
			// Nouvelle manche : les recharges d'équipe baissent (`State` : `t.applyCoolDown()` à chaque manche).
			state.round = action[1]
			for (const cooldowns of state.teamCooldowns.values()) decrement(cooldowns)
			break
		case 7: {
			// Début du tour d'une entité (`Entity.startTurn`) : ses recharges baissent ; un effet perd un tour au début du tour de son
			// lanceur, un effet périodique au début du tour de sa cible. La disparition à 0 arrive par l'action 303 qui suit.
			state.current = action[1]
			const entity = state.entities.get(action[1])
			if (entity === undefined) { doubt(state, `entité ${action[1]} absente de data.leeks`); break }
			decrement(entity.cooldowns)
			entity.uses.clear()
			for (const effect of state.effects.values()) {
				if (effect.turns === -1) continue
				if (PERIODIC.has(effect.type) ? effect.target === entity.id : effect.caster === entity.id) effect.turns--
			}
			break
		}
		case 8: {
			// Fin de tour : l'action porte les PT et PM totaux de l'entité, contrôle de ceux que l'état a reconstruits.
			const entity = state.entities.get(action[1])
			if (entity === undefined) break
			entity.usedTp = 0
			entity.usedMp = 0
			entity.uses.clear()
			entity.drift = totalOf(state, entity, "tp") !== action[2] || totalOf(state, entity, "mp") !== action[3]
			break
		}
		case 9: {
			// Invocation [9, invocateur, bulbe, case, résultat] : ses puces viennent du modèle de la puce lancée juste avant.
			const bulb = state.entities.get(action[2])
			if (bulb === undefined) { doubt(state, `invocation ${action[2]} absente de data.leeks`); break }
			bulb.alive = true
			bulb.birthTurn = state.round
			place(state, bulb, action[3])
			// Ordre de jeu (`Order.addSummon`) : juste après son invocateur, dans la manche en cours.
			insertAfter(state, action[1], bulb.id)
			const template = tables.summons.get(state.lastChip?.features.find((feature) => feature.type === SUMMON)?.minValue)
			if (template === undefined) { doubt(state, `modèle de l'invocation ${bulb.name} inconnu`); break }
			bulb.chips = [...template.chips]
			for (const id of bulb.chips) {
				const chip = tables.chipById.get(id)
				if (chip === undefined) doubt(state, `puce ${id} absente de la table`)
				// `State.applyInitialCooldowns` : recharge initiale comptée depuis le début du combat.
				else if (!chip.teamCooldown && chip.initialCooldown >= state.round) bulb.cooldowns.set(id, chip.initialCooldown + 2 - state.round)
			}
			break
		}
		case 10: {
			const entity = state.entities.get(action[1])
			if (entity === undefined) break
			place(state, entity, action[2])
			if (entity.id === state.current) entity.usedMp += action[3].length
			break
		}
		case 12: {
			// Puce [12, modèle, case, résultat] : PT, recharge (`State.useChip`).
			const chip = tables.chipByTemplate.get(action[1])
			state.lastChip = chip ?? null
			if (chip === undefined) { doubt(state, `puce de modèle ${action[1]} absente de la table`); break }
			if (current === undefined) break
			current.usedTp += chip.cost
			startCooldown(state, current, chip)
			used(current, chip)
			moveByItem(state, current, chip, action[2])
			break
		}
		case 13: {
			// Arme prise en main [13, modèle] : 1 PT (`State.setWeapon`).
			const weapon = tables.weaponByTemplate.get(action[1])
			if (weapon === undefined) { doubt(state, `arme de modèle ${action[1]} absente de la table`); break }
			if (current === undefined) break
			current.weapon = weapon.id
			current.usedTp += 1
			break
		}
		case 16: {
			const weapon = current === undefined ? undefined : tables.weaponById.get(current.weapon)
			if (weapon === undefined) { doubt(state, "tir sans arme en main connue"); break }
			current.usedTp += weapon.cost
			used(current, weapon)
			moveByItem(state, current, weapon, action[1])
			break
		}
		case 203:
			// `say` : 1 PT (`EntityClass.say`).
			if (current !== undefined) current.usedTp += 1
			break
		case 5: {
			// Mort : les effets posés SUR l'entité partent sans action 303 (`Entity.die`) ; ceux qu'elle a lancés partent par 303.
			const entity = state.entities.get(action[1])
			if (entity === undefined) break
			entity.alive = false
			entity.life = 0
			place(state, entity, null)
			// `Order.removeEntity` : un mort quitte l'ordre de jeu.
			if (state.order.includes(entity.id)) state.order.splice(state.order.indexOf(entity.id), 1)
			for (const [id, effect] of state.effects) if (effect.target === entity.id) state.effects.delete(id)
			break
		}
		case 101: case 107: case 108: case 109: case 110: case 111: {
			// Dégâts [type, cible, PV, érosion] (`Entity.removeLife`) : l'érosion baisse les PV maximaux. Nova (107, `EffectNovaDamage`) :
			// `ActionDamage(NOVA, cible, valeur, 0)` puis `removeLife(0, valeur)` : la valeur baisse les PV maximaux seulement.
			const entity = state.entities.get(action[1])
			if (entity === undefined) break
			const [lost, erosion] = action[0] === 107 ? [0, action[2]] : [action[2], action[3] ?? 0]
			entity.life -= Math.min(entity.life, lost)
			entity.maxLife = Math.max(1, entity.maxLife - erosion)
			break
		}
		case 103: case 104: case 112: {
			// Soin (PV), vitalité (PV et PV maximaux), vitalité nova (PV maximaux seulement).
			const entity = state.entities.get(action[1])
			if (entity === undefined) break
			if (action[0] !== 103) entity.maxLife += action[2]
			if (action[0] !== 112) entity.life += action[2]
			break
		}
		case 105: {
			// Résurrection [105, lanceur, cible, case, PV, PV max] : l'état complet de la cible (recharges, effets) n'est pas dans l'action.
			const entity = state.entities.get(action[2])
			if (entity !== undefined) {
				entity.alive = true; entity.life = action[4]; entity.maxLife = action[5]; place(state, entity, action[3])
				// `State.resurrect` : après son invocateur vivant, sinon devant le premier vivant qui la suivait au départ, sinon en fin.
				if (!insertAfter(state, entity.owner, entity.id) && !state.order.includes(entity.id)) {
					const next = state.startOrder.slice(state.startOrder.indexOf(entity.id) + 1).find((id) => state.order.includes(id))
					if (state.startOrder.includes(entity.id) && next !== undefined) state.order.splice(state.order.indexOf(next), 0, entity.id)
					else state.order.push(entity.id)
				}
			}
			doubt(state, "résurrection (action 105)")
			break
		}
		case 301: case 302:
			// Effet posé [type, item, id, lanceur, cible, effet, valeur, tours, modificateurs].
			state.effects.set(action[2], {
				id: action[2], item: action[1], caster: action[3], target: action[4], type: action[5], value: action[6], turns: action[7],
				modifiers: action[8] ?? 0
			})
			// Colosse : la vie max monte de (facteur − 1) × la vie de base à la pose, d'une vie de base à chaque palier ; le ratio de vie est gardé.
			if (action[5] === MULTIPLY_STATS && action[6] > 1) {
				const entity = state.entities.get(action[4])
				if (entity !== undefined) {
					entity.baseLife ??= entity.maxLife
					const ratio = entity.maxLife > 0 ? entity.life / entity.maxLife : 1
					entity.maxLife += entity.maxLife <= entity.baseLife ? entity.baseLife * (action[6] - 1) : entity.baseLife
					entity.life = Math.max(entity.life, Math.round(entity.maxLife * ratio))
				}
			}
			break
		case 303:
			state.effects.delete(action[1])
			break
		case 304: case 14: case 309: {
			// Valeur remplacée (304), empilée (14 : la part ajoutée) ou durée remplacée (309).
			const effect = state.effects.get(action[1])
			if (effect === undefined) break
			if (action[0] === 304) effect.value = action[2]
			else if (action[0] === 14) effect.value += action[2]
			else effect.turns = action[2]
			break
		}
		// Début et fin de combat, coffre ouvert, lama, case montrée, messages d'affichage (306 à 308 : les effets changent par 303 et 304),
		// erreur d'une IA : rien à changer dans l'état.
		case 0: case 4: case 15: case 201: case 205: case 306: case 307: case 308: case 1002:
			break
		default:
			doubt(state, `action ${action[0]} non gérée`)
	}
}

/** Rejeu d'un combat : la grille, l'état courant et la position dans `data.actions`. */
export function createReplay(fight, tables) {
	const grid = buildGrid(fight.data.map)
	return { grid, tables, type: fight.type, context: fight.context, actions: fight.data.actions, state: initialState(fight.data, grid, tables), index: 0 }
}

/** Applique l'action courante et ses conséquences (tout ce qui suit jusqu'à la prochaine action propre). Renvoie les actions appliquées. */
export function step(replay) {
	const from = replay.index
	do applyAction(replay.state, replay.actions[replay.index++], replay.tables)
	while (replay.index < replay.actions.length && !OWN.has(replay.actions[replay.index][0]))
	return replay.actions.slice(from, replay.index)
}

/**
 * Avance jusqu'au début du prochain tour d'une entité : son action 7 et ce que le moteur fait avant elle (poison, effets expirés)
 * sont appliqués, ses propres actions ne le sont pas encore. Renvoie `{ entity, round, start, end }` (`start` : indice de l'action 7,
 * `end` : indice du début de tour suivant), ou null à la fin du combat.
 */
export function nextTurn(replay) {
	while (replay.index < replay.actions.length) {
		const start = replay.index
		const action = replay.actions[start]
		step(replay)
		if (action[0] !== 7) continue
		let end = replay.index
		while (end < replay.actions.length && replay.actions[end][0] !== 7) end++
		return { entity: action[1], round: replay.state.round, start, end }
	}
	return null
}

/** Causes qui rendent l'état incertain à cet instant : celles notées par `doubt`, et les PT ou PM mal reconstruits d'une entité vivante. */
export function causesOf(state) {
	const causes = [...state.causes]
	for (const entity of state.entities.values()) {
		if (entity.alive && entity.drift) causes.push(`PT ou PM de ${entity.name} mal reconstruits`)
	}
	return causes
}

/**
 * État au début de chaque tour des entités retenues par `wanted` (une copie par tour, indépendante du rejeu). `causes` vide : l'état
 * est reproduit ; sinon le tour est « non reproduit » et ne doit pas servir à une comparaison.
 */
export function turnStates(fight, tables, wanted = () => true) {
	const replay = createReplay(fight, tables)
	const turns = []
	for (let turn = nextTurn(replay); turn !== null; turn = nextTurn(replay)) {
		const entity = replay.state.entities.get(turn.entity)
		if (entity === undefined || !entity.alive || !wanted(entity)) continue
		turns.push({ ...turn, causes: causesOf(replay.state), state: structuredClone(replay.state) })
	}
	return { grid: replay.grid, turns }
}
