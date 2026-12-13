// @version:5.8
// file version: 1
import type { CombatBook } from "./CombatBook.js"
import type { SimEnemy } from "./BeamTypes.js"
import { PROPAGATION_ID } from "./BookItem.js"

/**
 * Contagion (Covid : `PROPAGATION` 43 puis `POISON`). Moteur (`Attack.applyOnCell`, `Entity.endTurn`, `Effect.createEffect`) : à la fin de
 * chaque tour de l'entité qui porte le poison, il est posé sur toute entité vivante à `radius` cases (Manhattan, `getEntitiesAround`) ou moins
 * de sa case, alliés du porteur, moi et mes alliés compris, sauf celle qui porte déjà un effet du même item (`NOT_REPLACEABLE`), avec la durée
 * et les valeurs d'origine et le lanceur d'origine (sa magie). Sur ma case finale, à `radius` ou moins d'un ennemi porteur de l'état simulé, je
 * le reçois à la fin de sa phase : son 1er tick tombe au début de mon tour suivant (dans le danger, `first`), les suivants après (`later`,
 * poison à venir, `BeamNext.nextPoison`), comme le poison d'un plan ennemi. Porteurs : mes lancers simulés (`ShackleMark` « contagion »,
 * `phaseEnemiesOf`) et les ennemis qui portent un poison propagé au tour réel (lu une fois, `Effect.item`). Approché : la case du porteur est
 * celle de l'état (il bouge pendant sa phase), un poison reçu n'est pas noté sur moi aux tours simulés suivants, mes alliés ne sont pas lus.
 */

export interface ContagionHit { readonly first: number; readonly later: readonly number[] }

/** Poison propagé que porte un ennemi au tour réel : clé de l'item, distance, valeur d'un tick, durée d'une copie, phases où il le porte encore. */
interface Carried { readonly key: number; readonly radius: number; readonly tick: number; readonly turns: number; readonly until: number }

/** Durée d'origine du Covid (catalogue du jeu, puce 152 : poison 7 tours) quand l'item de l'effet n'est qu'un identifiant inconnu du livre. */
const COVID_ID = 152
const COVID = { radius: 2, turns: 7 }

/** Distance de propagation et durée du poison propagé d'un item (features), ou null ; lu une fois par item (singletons du jeu). */
const spreads = new WeakMap<object, { readonly radius: number; readonly turns: number } | null>()
function spreadOf(item: Weapon | Chip): { readonly radius: number; readonly turns: number } | null {
	let found = spreads.get(item)
	if (found === undefined) {
		found = null
		let radius = 0
		for (const feature of item.features ?? []) {
			if (feature.type === PROPAGATION_ID) radius = Math.max(0, Math.floor(feature.minValue))
			else if (feature.type === Effect.POISON && radius > 0) { found = { radius, turns: Math.max(1, feature.turns) }; break }
		}
		spreads.set(item, found)
	}
	return found
}

/** Clé d'item d'un effet (objet ou identifiant selon l'API) ; null sans item. */
function keyOf(item: Effect["item"] | null | undefined): number | null {
	if (typeof item === "number") return item
	return item === null || item === undefined ? null : item.id
}

/**
 * Lecteur de la contagion sur une case (`ContagionHit`), ou null si rien ne se propage : aucun item du livre ne la porte (`CombatBook.contagious`)
 * et aucun ennemi vivant (`enemies`, effets `effectsOf`) ne porte un poison propagé dont je ne porte pas déjà un effet (`myEffects`). Le livre
 * donne la durée d'une copie de mes items (leurs `ticks`).
 */
export function contagionOf(
	book: CombatBook, enemies: readonly Entity[], effectsOf: (enemy: Entity) => readonly Effect[], myEffects: readonly Effect[]
): ((cell: Cell, k: number, state: readonly SimEnemy[]) => ContagionHit | null) | null {
	const carried = new Map<number, Carried[]>()
	for (const enemy of enemies) {
		for (const effect of effectsOf(enemy)) {
			if (effect.type !== Effect.POISON || !(effect.value > 0)) continue
			const item = effect.item
			const key = keyOf(item)
			if (key === null) continue
			const spread = typeof item === "object" && item !== null ? spreadOf(item) : key === COVID_ID ? COVID : null
			if (spread === null) continue
			// Il le porte encore à la fin de sa phase après mon tour simulé k si k < tours − 1 (un tick, un tour de moins, au début de son tour).
			const until = effect.turns < 0 ? Number.POSITIVE_INFINITY : effect.turns - 1
			if (!(until > 0)) continue
			const list = carried.get(enemy.id) ?? []
			list.push({ key, radius: spread.radius, tick: effect.value, turns: spread.turns, until })
			carried.set(enemy.id, list)
		}
	}
	if (carried.size === 0 && !book.contagious) return null
	// Items dont je porte déjà un effet : la propagation ne le remplace pas (`NOT_REPLACEABLE`).
	const mine = new Set<number>()
	for (const effect of myEffects) { const key = keyOf(effect.item); if (key !== null) mine.add(key) }
	for (const [id, list] of carried) {
		const kept = list.filter((source) => !mine.has(source.key))
		if (kept.length === 0) carried.delete(id)
		else carried.set(id, kept)
	}
	if (carried.size === 0 && !book.contagious) return null
	const items = book.items
	return (cell, k, state) => {
		let hits: Map<number, { tick: number; turns: number }> | null = null
		const keep = (key: number, tick: number, turns: number): void => {
			const known = (hits ??= new Map()).get(key)
			if (known === undefined || known.tick < tick) hits.set(key, { tick, turns })
		}
		for (const enemy of state) {
			if (!(enemy.life > 0)) continue
			const own = carried.get(enemy.enemy.id)
			const marks = enemy.shackled
			if (own === undefined && marks === undefined) continue
			const distance = Math.abs(cell.x - enemy.cell.x) + Math.abs(cell.y - enemy.cell.y)
			for (const source of own ?? []) if (k < source.until && distance <= source.radius) keep(source.key, source.tick, source.turns)
			for (const mark of marks ?? []) {
				if (mark.stat !== "contagion" || distance > (mark.radius ?? 0)) continue
				const item = (book.summonItems !== undefined && enemy.enemy.summoned === true ? book.summonItems : items)[mark.item]
				const key = item?.ref?.id
				if (key === undefined || mine.has(key)) continue
				keep(key, mark.value, Math.max(1, item!.ticks?.length ?? 1))
			}
		}
		if (hits === null) return null
		let first = 0
		const later: number[] = []
		for (const { tick, turns } of (hits as Map<number, { tick: number; turns: number }>).values()) {
			first += tick
			for (let i = 0; i < turns - 1; i++) later[i] = (later[i] ?? 0) + tick
		}
		return { first, later }
	}
}
