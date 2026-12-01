// @version:5.8
// file version: 5
import { areaOffsets, countsEntity, infoOf, multipliedTargets, reachesAlly } from "../Classes/Context/ShotPlan.js"
import { aliveEnemies, isSummon } from "../Classes/Context/Targets.js"
import type { LeekProfile } from "../Classes/LeekProfile.js"
import { allyBoostValue } from "../Classes/Plannification/AllySupport.js"
import { boostItemsOf, bookFor, currentCooldownOf } from "../Classes/Plannification/BookCatalog.js"
import { objectiveOf, type BookObjective, type OrderKind, type TurnOutcome } from "../Classes/Plannification/BookObjective.js"
import type { BookOptions } from "../Classes/Plannification/BookPlanner.js"
import { ANY, type CombatBook, NONE, SHAPE } from "../Classes/Plannification/CombatBook.js"
import { criticalChanceOf } from "../Classes/Plannification/BookDamage.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { boardOrders, designatedFocus } from "./TeamOrders.js"
import { isAllySummon } from "./TeamRoles.js"

/**
 * OBJECTIF D'UN ALLIÉ QUI SUIT LE CHEF, une seule règle pour un bulbe (fiche 308, demande de l'éleveur : « booste-moi », « soigne-moi »,
 * « soigne ou booste Poireautecteur », « tire sur l'ennemi ») et pour un poireau suiveur (fiche 312 : Poireautecteur soigne ou tire) : à
 * chaque tour, l'action qui vaut le plus selon son score (ses poids, `objectiveOf`), sans plan ni seuil de distance ou de PV. Calculé à son
 * tour, sur l'état réel (fiche : « au tour du bulbe, avec les mêmes données ») : les PV et les effets laissés par ceux qui ont joué avant lui ;
 * seulement si le chef a publié son ordre sur le tableau du module ce tour ou le précédent (`TeamOrders.boardOrders` : le chef l'y pose pour
 * ses bulbes, un suiveur y recopie celui qu'il reçoit), sinon aucun. Les bulbes d'une manche jouent l'un après l'autre : une protéine déjà
 * posée par l'un vaut 0 pour le suivant, un soin déjà reçu baisse les PV manquants. Valeurs, termes du score existant, à portée (la distance
 * est le travail de la marche) :
 * - soigner un poireau allié : puce de soin pur prête et payable dont un effet l'atteint (`reachesAlly`), min(PV manquants, soin moyen ×
 *   (1 + sagesse / 100)), au poids `allyHeal` ; même crédit que le soin d'allié du livre (`TurnOutcome.allyHeal`) ;
 * - le booster : puce de boost prête et payable dont un effet l'atteint, gain de ses dégâts prévus (`allyBoostValue` : rien sur une
 *   caractéristique déjà boostée ; les tours où son plan se la lance lui-même, les PT qu'elle lui épargne), au poids `allyBoost` ;
 * - tirer sur la cible désignée : dégâts du meilleur combo sur elle à la meilleure distance, nets de ses boucliers (`contactDamage`), plafonnés
 *   à ses PV, au poids `attack` (et la prime de mise à mort s'il la tue). Sous un bouclier qui absorbe chaque coup, le tir ne vaut rien.
 * Le bouclier d'un allié n'est pas un objectif : le livre ne lance aucun bouclier sur un allié (fiche 126, question 4).
 */
export type ObjectiveKind = OrderKind

export interface FollowerObjective {
	readonly kind: ObjectiveKind
	/** Poireau allié soigné ou boosté, ou ennemi visé. */
	readonly target: Entity
	/** Puce qui remplit l'objectif (soin, boost) ; null pour le tir (le livre choisit son combo). */
	readonly chip: Chip | null
	/** Valeur en points de son score (ses poids), avant le facteur de l'ordre. */
	readonly value: number
}

const NOTHING: TurnOutcome = { damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }

/** Soin moyen d'une puce de soin pur (tous ses effets sont des soins, la règle du soin d'allié du livre) ; 0 sinon. */
function pureHealOf(chip: Chip): number {
	const features = chip.features ?? []
	if (features.length === 0 || !features.every((feature) => feature.type === Effect.HEAL)) return 0
	return features.reduce((sum, feature) => sum + (feature.minValue + feature.maxValue) / 2, 0)
}

/**
 * Cibles de la zone de chaque item du livre dont un coup est multiplié par leur nombre (`BookItem.multiplied`), lancé sur `target` : elle et
 * les autres entités vivantes de sa zone que ses features comptent (`countsEntity`), moi à part ; null si aucun n'en compte plus d'une. Même
 * règle que le faisceau (`BeamFacts.countsOf`), sur les cases réelles.
 */
function countsAround(book: CombatBook, me: Me, target: Entity): number[] | null {
	const allies = new Set(Fight.getAllies().map((ally) => ally.id))
	const others = [...aliveEnemies(), ...Fight.getAllies()].filter((entity) => entity.id !== me.id && entity.id !== target.id && entity.life > 0)
	let counts: number[] | null = null
	book.items.forEach((item, index) => {
		if (item.multiplied === undefined || item.splash !== undefined || item.ref === undefined) return
		const offsets = areaOffsets(infoOf(item.ref).area)
		let best = 1
		for (const mask of multipliedTargets(item.ref, isSummon(target))) {
			let count = 1
			for (const other of others) {
				const dx = other.cell.x - target.cell.x
				const dy = other.cell.y - target.cell.y
				if (offsets.some(([x, y]) => x === dx && y === dy) && countsEntity(mask, allies.has(other.id), isSummon(other))) count++
			}
			best = Math.max(best, count)
		}
		if (best > 1) (counts ??= new Array<number>(book.items.length).fill(1))[index] = best
	})
	return counts
}

/**
 * Dégâts du meilleur combo de `me` sur `target` à portée, exacts pour tout item (fiche 312) : table de son livre (`bookFor`, celui du
 * faisceau d'un tour précédent) à ses statistiques (force, magie, critique, PV pour un coup selon les PV), boucliers relatif et absolu de la
 * cible retirés à chaque coup (moteur `EffectDamage`), sa sorte (invocation) et, pour un coup multiplié, les cibles de sa zone
 * (`countsAround`) ; lue en ligne, avec vue, avec ses PT, ses puces prêtes et son arme en main (en changer coûte 1 PT), à chaque distance
 * dont les items utilisables ne sont pas tous utilisables à une autre (sinon le meilleur combo n'y fait pas mieux : lecture évitée, chaque
 * ensemble d'items lu coûte une ligne de la table).
 */
function contactDamage(me: Me, target: Entity): number {
	const book = bookFor(me)
	if (book.items.length === 0) return 0
	const mask = book.maskOf((item) => item.isWeapon || currentCooldownOf(item.ref as Chip) === 0)
	const counts = book.multiplies ? countsAround(book, me, target) : null
	const table = book.at({ strength: me.strength || 0, magic: me.magic || 0, critical: criticalChanceOf(me.agility || 0), life: me.life }, {
		relative: target.relativeShield || 0, absolute: target.absoluteShield || 0, ...(isSummon(target) ? { summoned: true } : {}),
		...(counts === null ? {} : { counts })
	})
	const held = me.weapon ? book.items.findIndex((item) => item.ref === me.weapon) : NONE
	const sets: number[] = []
	for (let distance = 0; distance <= book.maxDistance; distance++) sets.push(book.usableAt(distance, true, SHAPE.LINE) & mask)
	let best = 0
	sets.forEach((set, distance) => {
		if (set === 0 || sets.some((other, at) => at !== distance && (other & set) === set && (other !== set || at < distance))) return
		best = Math.max(best, table.read({ distance, los: true, shape: SHAPE.LINE, tp: me.tp, mask, held, weapon: ANY }).total)
	})
	return best
}

/**
 * Objectif de `me` à son tour : le meilleur des objectifs de valeur > 0 sur les poireaux alliés `allies` et la cible désignée `focus` ; à
 * valeur égale le premier trouvé (puces dans leur ordre, alliés dans leur ordre, le tir en dernier). Null si aucun ne vaut rien.
 * `healing` : soin permis par le profil (`LeekProfile.allowHealing`).
 */
export function followerObjective(me: Me, allies: readonly Entity[], focus: Entity | null, objective: BookObjective, healing: boolean): FollowerObjective | null {
	let best: FollowerObjective | null = null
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
export function objectiveText(objective: FollowerObjective): string {
	return `${objective.kind}${objective.chip === null ? "" : `:${objective.chip.name}`} #${objective.target.id} value ${objective.value.toFixed(1)}`
}

/**
 * Ordre du chef `leaderId` pour le tour de `me` : null sans ordre sur le tableau du module (chef mort, tableau absent ou périmé : pas
 * d'objectif, le profil seul joue) ; sinon `focus`, cible du tir de son objectif : celle de l'ordre si elle vit, sinon la règle locale
 * (`designatedFocus`), null sans ennemi.
 */
export function designatedOf(me: Me, leaderId: number): { readonly focus: Entity | null } | null {
	const orders = boardOrders(leaderId)
	if (orders === null) return null
	return { focus: designatedFocus(orders, Fight.getAllies().find((ally) => ally.id === leaderId), me.cell) }
}

/**
 * Objectif du tour d'un allié qui suit le chef (bulbe, `BulbTurn.ts` ; poireau suiveur, `Brain/BookTurn.ts`), avec l'ordre `designated`
 * (`designatedOf`, null : aucun) et ses poids ; ligne `[Team] objective #<moi>: …`. Rend l'ordre que son livre combine avec ses poids
 * (`BookOptions.order` : l'action vaut `profile.orderFactor` fois son poids au tour joué ; soin ou boost, la marche de ce tour vise la seule
 * zone d'où sa puce atteint l'allié) ; undefined sans ordre ou sans objectif qui vaille.
 */
export function followerOrder(me: Me, designated: { readonly focus: Entity | null } | null, allies: readonly Entity[], profile: LeekProfile): BookOptions["order"] {
	const objective = designated === null ? null : followerObjective(me, allies, designated.focus, objectiveOf(profile.weights), profile.allowHealing)
	log(() => `[Team] objective #${me.id}: ${designated === null ? "none (no order)" : objective === null ? "none (no value)" : objectiveText(objective)}`,
		LOG_CONTEXT.STRATEGY, { essential: true })
	return objective === null ? undefined : { kind: objective.kind, target: objective.target.id, chip: objective.chip, factor: profile.orderFactor }
}
