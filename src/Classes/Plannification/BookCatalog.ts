// @version:5.8
// file version: 12
import {
	MODIFIER_NOT_REPLACEABLE, MODIFIER_STACKABLE, agilityBoostOf, agilityBoostTurns, isAgilityBoostType, isMpBoostType, isResistanceBoostType, isStrengthBoostType, isTpBoostType,
	isWisdomBoostType, mpBoostOf, mpBoostTurns, resistanceBoostOf, resistanceBoostTurns, shieldTurnsOf, strengthBoostOf,
	strengthBoostTurns, tpBoostOf, tpBoostTurns, wisdomBoostOf, wisdomBoostTurns
} from "../Context/ShotPlan.js"
import { BookItem, CombatBook, bookItemOf, inertOf, withSplashItems } from "./CombatBook.js"
import { validCost } from "./TacticalTypes.js"

/**
 * Boost actif sur moi : `turns` = tours restants, le tour courant compte (1 = dernier tour). `item` : arme (indice dans `book.items`) dont
 * les tirs simulés ont posé ce bonus de force (`BookItem.self`, `nextState`) ; ce n'est pas une puce de boost déjà lancée (le moteur cumule
 * les effets d'items différents). Absent : puce de boost, bulbe, ou effet lu au tour réel (`catalogFor`).
 */
export interface Buff {
	readonly stat: "strength" | "tp" | "agility" | "mp" | "resistance" | "wisdom"; readonly value: number; readonly turns: number; readonly item?: number
}

/**
 * Bouclier actif sur moi : `absolute` = points retirés de chaque coup (moteur : jamais consommés), `relative` = % de réduction, `turns` =
 * tours restants (comme `Buff.turns` : le tour courant compte, 1 = dernier tour : il protège la phase adverse qui suit). `item` :
 * identifiant de la puce qui l'a posé (relance : `SupportItem.stacks`) ; absent : inconnu, jamais remplacé.
 */
export interface ShieldBuff { readonly absolute: number; readonly relative: number; readonly turns: number; readonly item?: number }

export interface BoostItem {
	readonly chip: Chip
	readonly stat: Buff["stat"]
	/** Force, PT ou PM (par tour d'effet, entiers) ou agilité ajoutés. */
	readonly gain: number
	/** Durée de l'effet en tours, le tour du lancer compris : PARAMÈTRE non vérifié en combat (`docs/strategies.md`, « Limites connues »). */
	readonly turns: number
	readonly cost: number
}

export interface SupportItem {
	readonly chip: Chip
	readonly cost: number
	/** Soin moyen de BASE : × (1 + sagesse / 100) au moment du tour simulé (la sagesse peut être boostée, Connaissance). */
	readonly heal: number
	/** Bouclier absolu moyen de BASE : × (1 + résistance / 100) au moment du tour simulé (Solidification). */
	readonly absolute: number
	readonly relative: number
	/** Durée du bouclier en tours, le tour du lancer compris (1 sans durée). */
	readonly turns: number
	readonly heals: boolean
	readonly shields: boolean
	/**
	 * Relance pendant son effet (moteur `Effect.createEffect`) : cumulable (`STACKABLE` sur ses effets de bouclier), le nouveau bouclier
	 * s'ajoute ; sinon il REMPLACE celui de la même puce. `locked` (`NOT_REPLACEABLE`, `Attack.applyOnCell`) : tant qu'un effet de la
	 * puce est sur moi, son bouclier n'est pas posé.
	 */
	readonly stacks: boolean
	readonly locked: boolean
}

export interface Catalog {
	readonly book: CombatBook
	/** Toutes mes puces (sans doublon) : l'indice sert aux tableaux de cooldowns. */
	readonly chips: readonly Chip[]
	readonly chipIndex: ReadonlyMap<Chip, number>
	readonly boosts: readonly BoostItem[]
	readonly supports: readonly SupportItem[]
	/** Statistiques SANS les boosts actifs, et les boosts actifs à part (ils expirent). */
	readonly base: {
		readonly strength: number; readonly magic: number; readonly agility: number; readonly tp: number; readonly mp: number
		readonly resistance: number; readonly wisdom: number
	}
	readonly buffs: readonly Buff[]
	/** Boucliers déjà actifs au début du tour. */
	readonly shields: readonly ShieldBuff[]
}

function featureMean(chip: Chip, type: number): number {
	let value = 0
	for (const feature of chip.features) if (feature.type === type) value += (feature.minValue + feature.maxValue) / 2
	return Math.max(0, value)
}

/**
 * Boosts d'une puce lancée par un lanceur de science `science` : force, PT, PM, résistance, sagesse, agilité (gains par tour d'effet,
 * PT et PM entiers ; durée `turns` ≥ 1). Mes boosts (`catalogFor`) et ceux d'un bulbe simulé (`BookSummon.ts`).
 */
export function boostItemsOf(chip: Chip, science: number): BoostItem[] {
	const boosts: BoostItem[] = []
	const strength = strengthBoostOf(chip, science)
	const tp = tpBoostOf(chip, science)
	const agility = agilityBoostOf(chip, science)
	if (strength > 0) boosts.push({ chip, stat: "strength", gain: strength, turns: Math.max(1, strengthBoostTurns(chip)), cost: chip.cost })
	if (tp > 0) boosts.push({ chip, stat: "tp", gain: Math.floor(tp), turns: Math.max(1, tpBoostTurns(chip)), cost: chip.cost })
	const mp = Math.floor(mpBoostOf(chip, science))
	if (mp >= 1) boosts.push({ chip, stat: "mp", gain: mp, turns: Math.max(1, mpBoostTurns(chip)), cost: chip.cost })
	const resistance = resistanceBoostOf(chip)
	const wisdom = wisdomBoostOf(chip)
	if (resistance > 0) boosts.push({ chip, stat: "resistance", gain: resistance, turns: Math.max(1, resistanceBoostTurns(chip)), cost: chip.cost })
	if (wisdom > 0) boosts.push({ chip, stat: "wisdom", gain: wisdom, turns: Math.max(1, wisdomBoostTurns(chip)), cost: chip.cost })
	if (agility > 0) boosts.push({ chip, stat: "agility", gain: agility, turns: Math.max(1, agilityBoostTurns(chip)), cost: chip.cost })
	return boosts
}

/**
 * Livre de chaque entité planifiée dans ce module, par identifiant : moi, un bulbe (il exécute le module de son invocateur), un allié
 * dont le chef calcule le plan (`Team/TeamPlans.ts`). Un bulbe mort laisse son livre ici (quelques tables).
 */
const books = new Map<number, { items: ReadonlySet<Weapon | Chip>; book: CombatBook; science: number | null }>()

/** PT du tour : `maxTP` (boosts actifs compris), jamais moins que ce qu'il reste (`tp`) ; sans `maxTP`, `tp`. Les tours simulés en partent. */
const turnTp = (me: Me): number => Math.max(me.tp, me.maxTP ?? me.tp)

/** Plafond de PT de la table : PT du tour + meilleur boost de PT, arrondi à 5, au plus 30 (`TACTICAL_LIMITS.tp`). */
function bookTp(me: Me, tpGain: number): number {
	return Math.min(30, Math.ceil(Math.max(1, turnTp(me) + tpGain) / 5) * 5)
}

/**
 * Livre du combat de `me` (items d'éclaboussure des puces de zone compris, `withSplashItems`) : gardé par entité, reconstruit seulement
 * si l'ensemble de ses armes et puces change, si son plafond de PT ne suffit plus, ou si sa science change quand une arme pose un bonus
 * de force amplifié sur son lanceur (`SelfBoost.science`). L'arme en main n'en fait pas partie (elle se lit
 * avec `held`) : un livre gardé garde l'ordre de sa construction (arme alors en main d'abord), qui départage les combos de même total.
 * Chaque item est lu contre un poireau et contre une invocation (cibles de ses features, `bookItemOf`) ; sans effet sur l'une des deux
 * sortes, il y est inerte (`inertOf`) ; la liste contre les invocations n'est gardée que si elle diffère (`CombatBook.summonItems`).
 */
export function bookFor(me: Me, tpGain = 0, science = Number.isFinite(me.science) ? me.science : 0): CombatBook {
	const refs = [...new Set([...(me.weapon ? [me.weapon] : []), ...me.weapons, ...me.chips])]
	const need = Math.min(30, Math.max(1, turnTp(me) + tpGain))
	const kept = books.get(me.id)
	if (kept !== undefined && kept.book.maxTp >= need && (kept.science === null || kept.science === science) && kept.items.size === refs.length &&
		refs.every((ref) => kept.items.has(ref))) return kept.book
	const weapons = new Set<Weapon | Chip>([...(me.weapon ? [me.weapon] : []), ...me.weapons])
	const leeks: BookItem[] = []
	const summons: BookItem[] = []
	let differs = false
	for (const ref of refs) {
		if (!validCost(ref.cost)) continue
		const leek = bookItemOf(ref, !weapons.has(ref), science)
		const summon = bookItemOf(ref, !weapons.has(ref), science, true)
		if (leek === null && summon === null) continue
		leeks.push(leek ?? inertOf(summon!))
		summons.push(summon ?? inertOf(leek!))
		differs ||= leek === null || summon === null || CombatBook.keyOf([leek], 0) !== CombatBook.keyOf([summon], 0)
	}
	const book = new CombatBook(withSplashItems(leeks), bookTp(me, tpGain), differs ? withSplashItems(summons) : undefined)
	books.set(me.id, { items: new Set(refs), book, science: book.items.some((item) => item.self?.science === true) ? science : null })
	return book
}

/**
 * Recharge d'une puce au début du tour simulé qui suit son lancer (tours avant qu'elle soit relançable, 0 = prête). Moteur
 * (`Entity.addCooldown`) : une recharge de base négative (une fois par combat) devient `MAX_TURNS + 2`, plus que le combat : la puce ne
 * revient pas (Infinity). Sinon la recharge de base moins le tour qui commence, au moins 0.
 */
export function cooldownAfterCast(base: number): number {
	return base < 0 ? Number.POSITIVE_INFINITY : Math.max(0, base - 1)
}

/**
 * Recharge d'une puce au tour réel (`Chip.currentCooldown`) : une puce une fois par combat déjà lancée (recharge de base négative, recharge
 * courante > 0) ne revient pas avant la fin du combat (Infinity, comme `cooldownAfterCast`).
 */
export function currentCooldownOf(chip: Chip): number {
	return chip.cooldown < 0 && chip.currentCooldown > 0 ? Number.POSITIVE_INFINITY : chip.currentCooldown
}

/** Oublie les livres (tests ; un nouveau combat repart d'un module neuf). */
export function resetBookCache(): void { books.clear() }

/** Inventaire du tour : le livre d'attaque, les boosts, les puces de soin et de bouclier, et les boosts déjà actifs. */
export function catalogFor(me: Me): Catalog {
	const chips = [...new Set(me.chips)]
	const science = Number.isFinite(me.science) ? me.science : 0
	const boosts: BoostItem[] = []
	const supports: SupportItem[] = []
	let bestTp = 0
	for (const chip of chips) {
		if (!validCost(chip.cost)) continue
		for (const boost of boostItemsOf(chip, science)) {
			boosts.push(boost)
			if (boost.stat === "tp") bestTp = Math.max(bestTp, boost.gain)
		}
		const heal = featureMean(chip, Effect.HEAL)
		const absolute = featureMean(chip, Effect.ABSOLUTE_SHIELD)
		const relative = featureMean(chip, Effect.RELATIVE_SHIELD)
		const heals = chip.features.some((feature) => feature.type === Effect.HEAL)
		const shields = chip.features.some((feature) => feature.type === Effect.ABSOLUTE_SHIELD || feature.type === Effect.RELATIVE_SHIELD)
		if (chip.features.length > 0 && (heals || shields) && chip.features.every((feature) =>
			feature.type === Effect.HEAL || feature.type === Effect.ABSOLUTE_SHIELD || feature.type === Effect.RELATIVE_SHIELD)) {
			const guards = chip.features.filter((feature) => feature.type === Effect.ABSOLUTE_SHIELD || feature.type === Effect.RELATIVE_SHIELD)
			const modifiers = (feature: Feature): number => Number.isInteger(feature.modifiers) ? feature.modifiers : 0
			supports.push({
				chip, cost: chip.cost, heal, absolute, relative: Math.min(100, relative), turns: shieldTurnsOf(chip), heals, shields,
				stacks: guards.length > 0 && guards.every((feature) => (modifiers(feature) & MODIFIER_STACKABLE) !== 0),
				locked: guards.some((feature) => (modifiers(feature) & MODIFIER_NOT_REPLACEABLE) !== 0)
			})
		}
	}
	const buffs: Buff[] = []
	const shieldBuffs: ShieldBuff[] = []
	const removed = { strength: 0, tp: 0, agility: 0, mp: 0, resistance: 0, wisdom: 0 }
	for (const effect of me.effects ?? []) {
		if (!(effect.turns > 0)) continue
		// Puce qui l'a posé (objet ou identifiant selon l'API, `Effect.item`) : une relance non cumulable de la même puce le remplace.
		const source = typeof effect.item === "number" ? effect.item : effect.item?.id
		const item = typeof source === "number" ? { item: source } : {}
		if (effect.type === Effect.ABSOLUTE_SHIELD && effect.value > 0) { shieldBuffs.push({ absolute: effect.value, relative: 0, turns: effect.turns, ...item }); continue }
		if (effect.type === Effect.RELATIVE_SHIELD && effect.value > 0) { shieldBuffs.push({ absolute: 0, relative: effect.value, turns: effect.turns, ...item }); continue }
		const stat = isStrengthBoostType(effect.type) ? "strength" : isTpBoostType(effect.type) ? "tp" :
			isAgilityBoostType(effect.type) ? "agility" : isMpBoostType(effect.type) ? "mp" :
			isResistanceBoostType(effect.type) ? "resistance" : isWisdomBoostType(effect.type) ? "wisdom" : null
		if (stat === null) continue
		buffs.push({ stat, value: effect.value, turns: effect.turns })
		removed[stat] += effect.value
	}
	return {
		book: bookFor(me, bestTp, science), chips, chipIndex: new Map(chips.map((chip, i) => [chip, i])), boosts, supports,
		base: {
			strength: Math.max(0, me.strength - removed.strength), magic: me.magic || 0,
			agility: Math.max(0, (me.agility || 0) - removed.agility), tp: Math.max(0, turnTp(me) - removed.tp),
			mp: Math.max(0, Math.max(me.mp, me.maxMP ?? me.mp) - removed.mp),
			resistance: Math.max(0, (me.resistance || 0) - removed.resistance), wisdom: Math.max(0, (me.wisdom || 0) - removed.wisdom)
		},
		buffs, shields: shieldBuffs
	}
}
