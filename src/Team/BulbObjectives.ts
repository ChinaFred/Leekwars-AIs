// @version:5.8
// file version: 16
import { type CareStats, NO_CARE } from "../Classes/Context/ItemCare.js"
import { allyBits } from "../Classes/Context/ItemReach.js"
import type { ReachableCells } from "../Classes/Context/ReachableCells.js"
import { areaOffsets, countsEntity, infoOf, multipliedTargets } from "../Classes/Context/ShotPlan.js"
import { aliveEnemies, isSummon } from "../Classes/Context/Targets.js"
import type { LeekProfile } from "../Classes/LeekProfile.js"
import { type GuardDanger, type GuardFacts, guardCredit } from "../Classes/Plannification/AllyGuard.js"
import { allyBoostValue } from "../Classes/Plannification/AllySupport.js"
import { aidServed } from "../Classes/Context/AidShare.js"
import { guardFactsOf } from "../Classes/Plannification/BookEntities.js"
import { boostItemsOf, bookFor, currentCooldownOf, guardCareOf, pureHealOf, relaunchOf } from "../Classes/Plannification/BookCatalog.js"
import { objectiveOf, type BookObjective, type OrderKind, type TurnOutcome } from "../Classes/Plannification/BookObjective.js"
import type { BookOptions } from "../Classes/Plannification/BookOptions.js"
import { ANY, type CombatBook, NONE, SHAPE, shapeOf } from "../Classes/Plannification/CombatBook.js"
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
 * posée par l'un vaut 0 pour le suivant, un soin déjà reçu baisse les PV manquants. Valeurs, termes du score existant ; soin, boost et protection à
 * portée (la distance est le travail de la marche), le tir d'un bulbe lu ce tour depuis sa zone (fiche 327) :
 * - soigner un poireau allié : puce de soin pur prête et payable, min(PV manquants, soin moyen de ses effets qui l'atteignent × (1 + sagesse /
 *   100), `pureHealOf`), au poids `allyHeal` ; même crédit que le soin d'allié du livre (`TurnOutcome.allyHeal`) ;
 * - le booster : puce de boost prête et payable, ses boosts qui l'atteignent (`boostItemsOf`), gain de ses dégâts prévus (`allyBoostValue` : rien sur une
 *   caractéristique déjà boostée ; les tours où son plan se la lance lui-même, les PT qu'elle lui épargne ; à la part servie de ses aides, fiche
 *   153), au poids `allyBoost` ;
 * - le protéger (fiche 146, décision de l'éleveur, question 26) : puce de bouclier ou de vie max prête et payable dont un effet l'atteint
 *   (`guardCareOf`), la perte attendue qu'elle lui évite au poids `allyHeal` (`AllyGuard.guardCredit`, danger de sa case lu sur ma carte du tour,
 *   `dangerOf` ; à la part servie de ses gardes, fiche 153), même valeur que la protection du livre au tour 1 (`TurnOutcome.allyGuard`) ; sans carte, aucune ;
 * - tirer sur la cible désignée, ou pour un bulbe sur tout ennemi que son score compte (fiche 324, `BulbTurn.ts` : poireau, ou invocation qui a
 *   touché son invocateur, a une part du danger sur lui ou son invocateur ou, fiche 326, soutient un ennemi compté) : dégâts du meilleur combo sur lui, nets de ses boucliers
 *   (`contactDamage`), depuis ma zone atteignable pour un bulbe (fiche 327 : 0 hors d'atteinte ce tour, l'ordre va à qui il peut toucher), à la
 *   meilleure distance pour un poireau suiveur, plafonnés à ses PV, au poids `attack` (et la prime de mise à mort s'il le tue). Sous un
 *   bouclier qui absorbe chaque coup, le tir ne vaut rien.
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
 * Dégâts du meilleur combo de `me` sur `target`, exacts pour tout item (fiche 312) : table de son livre (`bookFor`, celui du faisceau d'un
 * tour précédent) à ses statistiques (force, magie, critique, PV pour un coup selon les PV), boucliers relatif et absolu de la cible retirés à
 * chaque coup (moteur `EffectDamage`), sa sorte (invocation) et, pour un coup multiplié, les cibles de sa zone (`countsAround`) ; lue avec
 * ses PT, ses puces prêtes et son arme en main (en changer coûte 1 PT). Avec sa zone atteignable `reach` (bulbe, fiche 327) : ce qu'il peut
 * tirer ce tour, seul tour où son livre crédite l'ordre (`BookOptions.order`), lu comme le tour joué de son livre (`expandTurn` : `geometry`
 * puis `readClass`) à chaque case de la zone : distance, forme, ligne de vue lue seulement si elle change les items prêts utilisables, une
 * lecture par classe de case ; 0 si aucune case ne le touche. Sans zone (poireau suiveur) : en ligne, avec vue, à chaque distance dont les
 * items utilisables ne sont pas tous utilisables à une autre (sinon le meilleur combo n'y fait pas mieux : lecture évitée, chaque ensemble
 * d'items lu coûte une ligne de la table).
 */
function contactDamage(me: Me, target: Entity, reach?: ReachableCells | null): number {
	const book = bookFor(me)
	if (book.items.length === 0) return 0
	const mask = book.maskOf((item) => item.isWeapon || currentCooldownOf(item.ref as Chip) === 0)
	const counts = book.multiplies ? countsAround(book, me, target) : null
	const table = book.at({ strength: me.strength || 0, magic: me.magic || 0, critical: criticalChanceOf(me.agility || 0), life: me.life, wisdom: me.wisdom || 0 }, {
		relative: target.relativeShield || 0, absolute: target.absoluteShield || 0, ...(isSummon(target) ? { summoned: true } : {}),
		...(counts === null ? {} : { counts })
	})
	const held = me.weapon ? book.items.findIndex((item) => item.ref === me.weapon) : NONE
	let best = 0
	if (reach) {
		const to = target.cell
		const tx = to.x
		const ty = to.y
		const read = new Set<number>()
		for (const entry of reach.entries()) {
			const dx = tx - entry.x
			const dy = ty - entry.y
			const distance = Math.abs(dx) + Math.abs(dy)
			if (distance > book.maxDistance) continue
			const shape = shapeOf(dx, dy)
			const seen = book.usableAt(distance, true, shape) & mask
			if (seen === 0) continue
			const blind = book.usableAt(distance, false, shape) & mask
			const los = seen !== blind && Field.lineOfSight(entry.cell, to)
			if (!los && blind === 0) continue
			const key = (distance * 2 + (los ? 1 : 0)) * 3 + shape
			if (read.has(key)) continue
			read.add(key)
			best = Math.max(best, table.read({ distance, los, shape, tp: me.tp, mask, held, weapon: ANY }).total)
		}
		return best
	}
	const sets: number[] = []
	for (let distance = 0; distance <= book.maxDistance; distance++) sets.push(book.usableAt(distance, true, SHAPE.LINE) & mask)
	sets.forEach((set, distance) => {
		if (set === 0 || sets.some((other, at) => at !== distance && (other & set) === set && (other !== set || at < distance))) return
		best = Math.max(best, table.read({ distance, los: true, shape: SHAPE.LINE, tp: me.tp, mask, held, weapon: ANY }).total)
	})
	return best
}

/**
 * Objectif de `me` à son tour : le meilleur des objectifs de valeur > 0 sur les poireaux alliés `allies`, la cible désignée `focus` et les
 * autres ennemis `others` (fiche 324 : ceux que le score d'un bulbe compte) ; à valeur égale le premier trouvé (puces dans leur ordre, alliés
 * dans leur ordre ; pour une puce et un allié : soin, boost, protection ; le tir en dernier, la cible désignée d'abord). Null si aucun ne vaut
 * rien. `healing` : soin permis par le profil (`LeekProfile.allowHealing`) ; `dangerOf` : danger d'une case sur ma carte du tour
 * (`AllyGuard.mapGuardDanger`), absent : aucune protection. `reach` : ma zone atteignable du tour (bulbe, fiche 327) : le tir vaut ce que je
 * peux tirer ce tour depuis elle (`contactDamage`), seul tour où mon livre crédite l'ordre ; absente : à la meilleure distance.
 */
export function followerObjective(
	me: Me, allies: readonly Entity[], focus: Entity | null, objective: BookObjective, healing: boolean, dangerOf?: (cell: Cell) => GuardDanger | null,
	others: readonly Entity[] = [], reach?: ReachableCells | null
): FollowerObjective | null {
	let best: FollowerObjective | null = null
	const consider = (kind: ObjectiveKind, target: Entity, chip: Chip | null, outcome: Partial<TurnOutcome>): void => {
		const value = objective.score({ ...NOTHING, ...outcome })
		if (value > 0 && (best === null || value > best.value)) best = { kind, target, chip, value }
	}
	const wisdom = Number.isFinite(me.wisdom) ? Math.max(0, me.wisdom) : 0
	const science = Number.isFinite(me.science) ? me.science : 0
	const caster = { bulb: isAllySummon(me) }
	// Statistiques de mes protections (résistance, sagesse, critique : `ItemCare.careAt`), lues une fois ; danger et faits de chaque allié au premier besoin.
	let stats: CareStats | null = null
	const dangers = new Map<number, GuardDanger | null>()
	const facts = new Map<number, GuardFacts>()
	for (const chip of me.chips ?? []) {
		if (currentCooldownOf(chip) !== 0 || !(chip.cost <= me.tp)) continue
		for (const ally of allies) {
			if (!(ally.life > 0)) continue
			// Ses effets qui atteignent cet allié seuls, poireau ou bulbe (fiche 141).
			const bits = allyBits(isAllySummon(ally))
			const heal = pureHealOf(chip, wisdom, bits, me.agility || 0)
			if (heal > 0) {
				const credit = Math.min(healing ? Math.max(0, ally.maxLife - ally.life) : 0, heal)
				if (credit > 0) consider("heal", ally, chip, { allyHeal: credit })
				continue
			}
			const boosts = boostItemsOf(chip, science, bits)
			const credit = boosts.length === 0 ? 0 : allyBoostValue(ally, boosts, caster, aidServed(ally.id))
			if (credit > 0) consider("boost", ally, chip, { allyBoost: credit })
			const care = dangerOf === undefined ? NO_CARE : guardCareOf(chip, bits)
			if (care === NO_CARE) continue
			let danger = dangers.get(ally.id)
			if (danger === undefined) dangers.set(ally.id, danger = dangerOf!(ally.cell))
			if (danger === null) continue
			let known = facts.get(ally.id)
			if (known === undefined) facts.set(ally.id, known = guardFactsOf(ally, me, objective, aliveEnemies()))
			stats ??= { wisdom: me.wisdom || 0, resistance: me.resistance || 0, science, agility: me.agility || 0 }
			const guard = guardCredit({ chip, care, ...relaunchOf(chip, bits) }, known, danger, stats, objective, caster.bulb)
			if (guard > 0) consider("protect", ally, chip, { allyGuard: guard })
		}
	}
	for (const enemy of focus === null ? others : [focus, ...others.filter((other) => other.id !== focus.id)]) {
		if (!(enemy.life > 0)) continue
		const damage = Math.min(enemy.life, contactDamage(me, enemy, reach))
		if (damage > 0) consider("attack", enemy, null, { damage, kills: damage >= enemy.life })
	}
	return best
}

/** Objectif pour le journal : `heal:bandage #0 value 59.2`, `protect:helmet #0 value 31.0`, `attack #2 value 8.4`. */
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
 * (`BookOptions.order` : l'action vaut `profile.orderFactor` fois son poids au tour joué ; soin, boost ou protection, la marche de ce tour vise
 * la seule zone d'où sa puce atteint l'allié) ; undefined sans ordre ou sans objectif qui vaille. `dangerOf` : danger d'une case sur ma carte du
 * tour (protection, fiche 146). `others` : autres ennemis que mon tir peut viser (bulbe, fiche 324 ; poireau suiveur : aucun, la cible désignée seule).
 * `reach` : ma zone atteignable du tour (bulbe, fiche 327 ; poireau suiveur : aucune, tir à la meilleure distance). `minFactor` : facteur plancher
 * de l'ordre (défense de la base, `BaseDefense.BASE_ORDER_FACTOR`).
 */
export function followerOrder(
	me: Me, designated: { readonly focus: Entity | null } | null, allies: readonly Entity[], profile: LeekProfile, dangerOf?: (cell: Cell) => GuardDanger | null,
	others: readonly Entity[] = [], reach?: ReachableCells | null, minFactor = 0
): BookOptions["order"] {
	const objective = designated === null ? null
		: followerObjective(me, allies, designated.focus, objectiveOf(profile.weights), profile.allowHealing, dangerOf, others, reach)
	log(() => `[Team] objective #${me.id}: ${designated === null ? "none (no order)" : objective === null ? "none (no value)" : objectiveText(objective)}`,
		LOG_CONTEXT.STRATEGY, { essential: true })
	return objective === null ? undefined : { kind: objective.kind, target: objective.target.id, chip: objective.chip, factor: Math.max(profile.orderFactor, minFactor) }
}
