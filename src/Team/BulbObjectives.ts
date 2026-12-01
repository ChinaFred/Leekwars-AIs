// @version:5.8
// file version: 1
import { reachesAlly } from "../Classes/Context/ShotPlan.js"
import { isSummon } from "../Classes/Context/Targets.js"
import { allyBoostValue } from "../Classes/Plannification/AllySupport.js"
import { boostItemsOf, bookFor, currentCooldownOf } from "../Classes/Plannification/BookCatalog.js"
import type { BookObjective, TurnOutcome } from "../Classes/Plannification/BookObjective.js"
import { ANY, SHAPE, criticalChanceOf } from "../Classes/Plannification/CombatBook.js"
import { isAllySummon } from "./TeamRoles.js"

/**
 * OBJECTIF D'UN BULBE (fiche 308, demande de l'éleveur : « booste-moi », « soigne-moi », « soigne ou booste Poireautecteur », « tire sur
 * l'ennemi ») : à chaque tour, l'action qui vaut le plus selon le score du bulbe (ses poids, `objectiveOf`), sans plan ni seuil de distance
 * ou de PV. Calculé au tour du bulbe, sur l'état réel (fiche : « au tour du bulbe, avec les mêmes données ») : les PV et les effets laissés
 * par le chef et par les bulbes qui ont joué avant lui ; seulement si le chef a publié son ordre sur le tableau du module ce tour ou le
 * précédent (`TeamOrders.boardOrders`), sinon aucun. Les bulbes d'une manche jouent l'un après l'autre : une protéine déjà posée par l'un vaut
 * 0 pour le suivant, un soin déjà reçu baisse les PV manquants. Valeurs, termes du score existant, à portée (la distance est le travail de la
 * marche) :
 * - soigner un poireau allié : puce de soin pur prête et payable dont un effet l'atteint (`reachesAlly`), min(PV manquants, soin moyen ×
 *   (1 + sagesse / 100)), au poids `allyHeal` ; même crédit que le soin d'allié du livre (`TurnOutcome.allyHeal`) ;
 * - le booster : puce de boost prête et payable dont un effet l'atteint, gain de ses dégâts prévus (`allyBoostValue` : rien sur une
 *   caractéristique déjà boostée, ni les tours où son plan se la booste lui-même, `PlannedTurn.own`), au poids `allyBoost` ;
 * - tirer sur la cible désignée : dégâts du meilleur combo du bulbe sur elle à la meilleure distance (table de son livre, ses PT, ses puces
 *   prêtes, ses boucliers), plafonnés à ses PV, au poids `attack` (et la prime de mise à mort s'il la tue).
 * Le bouclier d'un allié n'est pas un objectif : le livre ne lance aucun bouclier sur un allié (fiche 126, question 4).
 */
export type ObjectiveKind = "heal" | "boost" | "attack"

export interface BulbObjective {
	readonly kind: ObjectiveKind
	/** Poireau allié soigné ou boosté, ou ennemi visé. */
	readonly target: Entity
	/** Puce qui remplit l'objectif (soin, boost) ; null pour le tir (le livre choisit son combo). */
	readonly chip: Chip | null
	/** Valeur en points du score du bulbe (ses poids), avant le facteur de l'ordre. */
	readonly value: number
}

const NOTHING: TurnOutcome = { damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }

/** Soin moyen d'une puce de soin pur (tous ses effets sont des soins, la règle du soin d'allié du livre) ; 0 sinon. */
function pureHealOf(chip: Chip): number {
	const features = chip.features ?? []
	if (features.length === 0 || !features.every((feature) => feature.type === Effect.HEAL)) return 0
	return features.reduce((sum, feature) => sum + (feature.minValue + feature.maxValue) / 2, 0)
}

/** Dégâts du meilleur combo de `me` sur `target` à portée : table de son livre, lue à chaque distance, en ligne, avec vue. */
function contactDamage(me: Me, target: Entity): number {
	const book = bookFor(me)
	if (book.items.length === 0) return 0
	const mask = book.maskOf((item) => item.isWeapon || currentCooldownOf(item.ref as Chip) === 0)
	const table = book.at({ strength: me.strength || 0, magic: me.magic || 0, critical: criticalChanceOf(me.agility || 0) },
		{ relative: target.relativeShield || 0, absolute: target.absoluteShield || 0, ...(isSummon(target) ? { summoned: true } : {}) })
	let best = 0
	for (let distance = 0; distance <= book.maxDistance; distance++) {
		best = Math.max(best, table.read({ distance, los: true, shape: SHAPE.LINE, tp: me.tp, mask, held: -1, weapon: ANY }).total)
	}
	return best
}

/**
 * Objectif du bulbe `me` à son tour : le meilleur des objectifs de valeur > 0 sur les poireaux alliés `allies` et la cible désignée
 * `focus` ; à valeur égale le premier trouvé (puces dans leur ordre, alliés dans leur ordre, le tir en dernier). Null si aucun ne vaut rien.
 * `healing` : soin permis par le profil (`LeekProfile.allowHealing`).
 */
export function bulbObjective(me: Me, allies: readonly Entity[], focus: Entity | null, objective: BookObjective, healing: boolean): BulbObjective | null {
	let best: BulbObjective | null = null
	const consider = (kind: ObjectiveKind, target: Entity, chip: Chip | null, outcome: Partial<TurnOutcome>): void => {
		const value = objective.score({ ...NOTHING, ...outcome })
		if (value > 0 && (best === null || value > best.value)) best = { kind, target, chip, value }
	}
	const wisdom = Number.isFinite(me.wisdom) ? Math.max(0, me.wisdom) : 0
	const science = Number.isFinite(me.science) ? me.science : 0
	const caster = { bulb: isAllySummon(me) }
	for (const chip of me.chips ?? []) {
		if (currentCooldownOf(chip) !== 0 || !(chip.cost <= me.tp)) continue
		const heal = pureHealOf(chip)
		const boosts = heal > 0 ? [] : boostItemsOf(chip, science)
		if (heal <= 0 && boosts.length === 0) continue
		for (const ally of allies) {
			if (!(ally.life > 0) || !chip.features.some((feature) => reachesAlly(feature, isAllySummon(ally)))) continue
			if (heal > 0) {
				const credit = Math.min(healing ? Math.max(0, ally.maxLife - ally.life) : 0, heal * (1 + wisdom / 100))
				if (credit > 0) consider("heal", ally, chip, { allyHeal: credit })
			} else {
				const credit = allyBoostValue(ally, boosts, caster)
				if (credit > 0) consider("boost", ally, chip, { allyBoost: credit })
			}
		}
	}
	if (focus !== null && focus.life > 0) {
		const damage = Math.min(focus.life, contactDamage(me, focus))
		if (damage > 0) consider("attack", focus, null, { damage, kills: damage >= focus.life })
	}
	return best
}

/** Objectif pour le journal : `heal:bandage #0 value 59.2`, `attack #2 value 8.4`. */
export function objectiveText(objective: BulbObjective): string {
	return `${objective.kind}${objective.chip === null ? "" : `:${objective.chip.name}`} #${objective.target.id} value ${objective.value.toFixed(1)}`
}
