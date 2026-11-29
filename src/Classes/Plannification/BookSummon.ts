// @version:5.8
// file version: 1
import { isCellInLaunchPattern } from "../Context/LaunchPattern.js"
import { BookItem, CombatBook, CombatTable, Combo, EMPTY_COMBO, NONE, bookItemOf, criticalFactorOf, shapeOf } from "./CombatBook.js"

/**
 * Le bulbe dans le faisceau du livre : son modèle (données officielles), son tour simulé (ce que joue `playBulbTurn`) et le choix
 * de la case d'invocation. Sources :
 * - caractéristiques : `Chip.bulbStats` (min et max du modèle, API officielle) et la formule du moteur (`BulbTemplate.createInvocation`) :
 *   c = min(300, niveau de l'invocateur) / 300, valeur = min + ⌊(max − min) × c⌋. Vérifiée sur les combats archivés : 55055182
 *   (invocateur niveau 50 : bulbe chétif 91 PV, force 16, 4 PT, 3 PM), 55005849 (niveau 105 : 137, 35, 5, 3), 54982229 (niveau 142 :
 *   168, 47, 5, 3). Kassbi niveau 49 : 90 PV, force 16, agilité 16, 4 PT, 3 PM ;
 * - puces : `Chip.bulbChips` (chétif : casque, caillou, bandage, protéine ; API `summon/get-templates`) ; `playBulbTurn` ne lance que
 *   les puces à dégâts (caillou : 2 à 34, 2 PT, portée 0-5, ligne de vue, cooldown 1 : un lancer par tour, ≈ 20,9 dégâts moyens) ;
 * - moment : le bulbe joue juste après son invocateur, dans le même tour de jeu (moteur `Order.addSummon` : inséré après lui), puis à
 *   chaque tour juste après lui ; ses cooldowns baissent au début de SON tour (`Entity.startTurn`).
 * Hypothèses (docs/strategies.md) : invocation critique (× 1,2 aux caractéristiques, chance = agilité de l'invocateur / 1000) non
 * comptée ; le bulbe survit à l'horizon et n'encaisse rien pour moi ; son déplacement suit les pas de `advanceTowardMe`.
 */

/** Indices de `Chip.bulbStats` : constantes `STAT_*` du moteur (`Entity.java`). */
const STAT = { LIFE: 0, TP: 1, MP: 2, STRENGTH: 3, AGILITY: 4, MAGIC: 13 } as const
/** Niveau de l'invocateur au-delà duquel le bulbe ne gagne plus rien (moteur `BulbTemplate.createInvocation`). */
const MAX_LEVEL = 300

export interface BulbModel {
	readonly name: string
	/** Table de combos des puces à DÉGÂTS du bulbe (celles que `playBulbTurn` lance) : l'item `i` est `chips[i]`. */
	readonly book: CombatBook
	readonly chips: readonly Chip[]
	readonly strength: number
	readonly magic: number
	/** Facteur des critiques espérés (agilité du bulbe). */
	readonly critical: number
	readonly tp: number
	readonly mp: number
	readonly life: number
	/** Table du bulbe par ennemi visé (ses boucliers ne changent pas pendant la planification). */
	readonly tables: Map<number, CombatTable>
}

interface BulbStats { life: number; tp: number; mp: number; strength: number; agility: number; magic: number }

function modelOf(name: string, chips: readonly Chip[], stats: BulbStats): BulbModel {
	const items: BookItem[] = []
	const refs: Chip[] = []
	for (const chip of chips) {
		if (!chip.features.some((feature) => feature.type === Effect.DAMAGE)) continue
		const item = bookItemOf(chip, true)
		if (item !== null) { items.push(item); refs.push(chip) }
	}
	return {
		name, book: new CombatBook(items, Math.max(1, stats.tp)), chips: refs, strength: stats.strength, magic: stats.magic,
		critical: criticalFactorOf(stats.agility), tp: stats.tp, mp: stats.mp, life: stats.life, tables: new Map()
	}
}

/** Bulbe que `chip` invoquerait pour un invocateur de niveau `level` ; null si la puce ne décrit pas son bulbe. */
export function bulbModelOf(chip: Chip, level: number): BulbModel | null {
	const stats = chip.bulbStats
	const chips = chip.bulbChips
	if (stats === null || stats === undefined || !Array.isArray(chips)) return null
	const c = Math.min(MAX_LEVEL, Math.max(0, Number.isFinite(level) ? level : 0)) / MAX_LEVEL
	const at = (stat: number): number | null => {
		const range = stats[stat]
		if (range === undefined || range === null) return null
		const min = Number(range[0])
		const max = Number(range[1])
		return Number.isFinite(min) && Number.isFinite(max) ? min + Math.floor((max - min) * c) : null
	}
	const life = at(STAT.LIFE)
	const tp = at(STAT.TP)
	const mp = at(STAT.MP)
	const strength = at(STAT.STRENGTH)
	if (life === null || tp === null || mp === null || strength === null) return null
	return modelOf(chip.name, chips, { life, tp, mp, strength, agility: at(STAT.AGILITY) ?? 0, magic: at(STAT.MAGIC) ?? 0 })
}

/** Bulbe déjà sur le terrain : ses caractéristiques réelles (boosts compris), PT et PM maximaux, puces. */
export function bulbModelOfEntity(entity: Entity): BulbModel {
	return modelOf(entity.name, entity.chips ?? [], {
		life: entity.maxLife, tp: Number.isFinite(entity.maxTP) ? entity.maxTP! : entity.tp, mp: Number.isFinite(entity.maxMP) ? entity.maxMP! : entity.mp,
		strength: entity.strength || 0, agility: entity.agility || 0, magic: entity.magic || 0
	})
}

export interface SimBulb {
	readonly model: BulbModel
	/** Id de l'entité pour un bulbe déjà invoqué ; -1 pour un bulbe simulé. */
	readonly id: number
	readonly cell: Cell
	/** Tours avant que `model.chips[i]` soit relançable au début de son prochain tour : 0 = prête. */
	readonly cooldowns: readonly number[]
}

/**
 * Bulbe déjà invoqué : son cooldown d'une puce lu à mon tour (`currentCooldownOf`) baisse de 1 au début de son tour, qui suit le
 * mien. Sans cette API : prête.
 */
export function simBulbOf(entity: Entity, model: BulbModel): SimBulb {
	const cooldowns = model.chips.map((chip) => {
		const left = typeof chip.currentCooldownOf === "function" ? chip.currentCooldownOf(entity) : 0
		return Math.max(0, (Number.isFinite(left) ? left : 0) - 1)
	})
	return { model, id: entity.id, cell: entity.cell, cooldowns }
}

/** Ce que lit un tour de bulbe simulé : ligne de vue (mémoïsée par le faisceau), déplacement mémoïsé, budget. */
export interface BulbWorld {
	lineOfSight(from: Cell, to: Cell): boolean
	tick(units: number): void
	/** Case atteinte par `moveToward(cible)` avec `mp` PM (mêmes pas que `advanceTowardMe`). */
	move(from: Cell, to: Cell, mp: number): Cell
}

/** Un ennemi tel que le bulbe le voit : entité (id, boucliers), case et PV du moment (0 : mort). */
export interface BulbFoe { readonly enemy: Entity; readonly cell: Cell; readonly life: number }

/** Cible de `playBulbTurn` (`focusEnemy`) : l'ennemi vivant le plus proche du chef, à égalité le plus petit id ; -1 sans ennemi. */
export function bulbTarget(foes: readonly BulbFoe[], leader: Cell): number {
	let best = -1
	let bestDistance = Number.POSITIVE_INFINITY
	for (let i = 0; i < foes.length; i++) {
		const foe = foes[i]!
		if (foe.life <= 0) continue
		const distance = Math.abs(foe.cell.x - leader.x) + Math.abs(foe.cell.y - leader.y)
		if (distance < bestDistance || (distance === bestDistance && best >= 0 && foe.enemy.id < foes[best]!.enemy.id)) {
			best = i
			bestDistance = distance
		}
	}
	return best
}

/** Combo des puces à dégâts prêtes du bulbe sur `foe` depuis `from` (portée, motif, ligne de vue : classes de la table). */
function strike(world: BulbWorld, bulb: SimBulb, from: Cell, foe: BulbFoe): Combo {
	const { model } = bulb
	const book = model.book
	const dx = from.x - foe.cell.x
	const dy = from.y - foe.cell.y
	const distance = Math.abs(dx) + Math.abs(dy)
	if (book.items.length === 0 || distance > book.maxDistance) return EMPTY_COMBO
	const shape = shapeOf(dx, dy)
	const los = book.usableAt(distance, true, shape) !== book.usableAt(distance, false, shape) && world.lineOfSight(from, foe.cell)
	let mask = 0
	for (let i = 0; i < bulb.cooldowns.length; i++) if (bulb.cooldowns[i] === 0) mask |= 1 << i
	world.tick(1)
	let table = model.tables.get(foe.enemy.id)
	if (table === undefined) {
		const shield = { relative: foe.enemy.relativeShield || 0, absolute: foe.enemy.absoluteShield || 0 }
		model.tables.set(foe.enemy.id, table = book.at({ strength: model.strength, magic: model.magic }, shield))
	}
	return table.read({ distance, los, shape, tp: model.tp, mask, held: -1, weapon: NONE })
}

export interface BulbTurn {
	readonly bulb: SimBulb
	/** Indice de la cible dans `foes`, -1 sans cible. */
	readonly target: number
	/** Dégâts moyens du tour (critiques espérés, nets des boucliers), NON plafonnés par les PV de la cible. */
	readonly damage: number
}

/**
 * Un tour du bulbe, comme `playBulbTurn` : cible `bulbTarget` du chef (`leader`, ma case finale), frappe depuis sa case si une puce
 * à dégâts prête porte ; sinon avance de ses PM vers la cible puis frappe. Sans cible : rien. La table donne le meilleur combo des
 * puces prêtes ; `playBulbTurn` les lance dans l'ordre de ses puces : identique avec une seule puce à dégâts (bulbe chétif : caillou).
 */
export function playSimBulb(world: BulbWorld, bulb: SimBulb, foes: readonly BulbFoe[], leader: Cell): BulbTurn {
	const target = bulbTarget(foes, leader)
	let cell = bulb.cell
	let combo = EMPTY_COMBO
	if (target >= 0) {
		combo = strike(world, bulb, cell, foes[target]!)
		if (combo.items.length === 0 && bulb.model.mp > 0) {
			cell = world.move(cell, foes[target]!.cell, bulb.model.mp)
			combo = strike(world, bulb, cell, foes[target]!)
		}
	}
	const cooldowns = bulb.cooldowns.map((left, i) =>
		combo.items.includes(i) ? Math.max(0, bulb.model.chips[i]!.cooldown - 1) : Math.max(0, left - 1))
	return { bulb: { ...bulb, cell, cooldowns }, target, damage: combo.total * bulb.model.critical }
}

/** Une puce d'invocation que le faisceau peut lancer : son bulbe modélisé. */
export interface SummonOption {
	readonly chip: Chip
	/** Indice de la puce dans `catalog.chips` (tableau des cooldowns de l'état simulé). */
	readonly chipIdx: number
	readonly model: BulbModel
}

/**
 * Cases où `chip` peut invoquer depuis `from`, comme le moteur (`State.summonEntity` : `Map.canUseAttack` = portée, motif de lancer ;
 * `Cell.available` = marchable et libre), dans un ordre fixe : dx puis dy croissants. La ligne de vue (`chip.needsLos`) n'est pas
 * vérifiée ici : `chooseSummonCell` ne la demande qu'aux cases retenues (elle ne change pas la valeur simulée d'une case).
 */
export function summonCells(chip: Chip, from: Cell, cellAt: (x: number, y: number) => Cell | null, free: (cell: Cell) => boolean): Cell[] {
	const cells: Cell[] = []
	const reach = chip.maxRange
	for (let dx = -reach; dx <= reach; dx++) {
		for (let dy = -reach; dy <= reach; dy++) {
			const range = Math.abs(dx) + Math.abs(dy)
			if (range < chip.minRange || range > reach || !isCellInLaunchPattern(chip.launchType, dx, dy)) continue
			const cell = cellAt(from.x + dx, from.y + dy)
			if (cell !== null && free(cell)) cells.push(cell)
		}
	}
	return cells
}

export interface SummonChoice {
	readonly cell: Cell
	/** Le bulbe après son premier tour, joué juste après le mien. */
	readonly bulb: SimBulb
	/** Sa cible à ce premier tour (indice dans les ennemis), -1 sans cible. */
	readonly target: number
	/** Dégâts moyens de ce premier tour, non plafonnés. */
	readonly damage: number
}

/**
 * Case d'invocation de plus grande valeur simulée sur l'horizon du faisceau : Σ `weights[j]` × dégâts moyens du j-ième tour du
 * bulbe (`rounds[0]` : ennemis du tour où j'invoque ; `rounds[j]` : leurs cases j tours plus tard, chef supposé sur `leader`). Le
 * même score que le faisceau (poids des tours), pas une règle de proximité. À valeur égale seulement (fréquent : toutes les cases
 * d'où le bulbe frappe aux mêmes tours), la plus petite distance du bulbe à sa cible à la fin de l'horizon (sa position pour la
 * suite, valeur au-delà de l'horizon non comptée), puis la première case de `cells`. `visible` (ligne de vue de l'invocation) n'est
 * demandée que dans cet ordre, jusqu'à la première case visible : même choix que filtrer d'abord. Null sans case.
 */
export function chooseSummonCell(
	world: BulbWorld, option: SummonOption, cells: readonly Cell[], rounds: ReadonlyArray<readonly BulbFoe[]>, weights: readonly number[], leader: Cell,
	visible: (cell: Cell) => boolean
): SummonChoice | null {
	const ranked: Array<{ readonly choice: SummonChoice; readonly value: number; readonly reach: number; readonly order: number }> = []
	const fresh = option.model.chips.map(() => 0)
	cells.forEach((cell, order) => {
		let bulb: SimBulb = { model: option.model, id: -1, cell, cooldowns: fresh }
		let first: BulbTurn | null = null
		let value = 0
		let reach = Number.POSITIVE_INFINITY
		for (let j = 0; j < rounds.length; j++) {
			const turn = playSimBulb(world, bulb, rounds[j]!, leader)
			if (first === null) first = turn
			value += (weights[j] ?? 0) * turn.damage
			bulb = turn.bulb
			const foe = turn.target >= 0 ? rounds[j]![turn.target]! : null
			reach = foe === null ? Number.POSITIVE_INFINITY : Math.abs(foe.cell.x - bulb.cell.x) + Math.abs(foe.cell.y - bulb.cell.y)
		}
		if (first !== null) ranked.push({ choice: { cell, bulb: first.bulb, target: first.target, damage: first.damage }, value, reach, order })
	})
	ranked.sort((a, b) => b.value - a.value || a.reach - b.reach || a.order - b.order)
	for (const entry of ranked) if (visible(entry.choice.cell)) return entry.choice
	return null
}
