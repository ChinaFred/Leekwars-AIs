// @version:5.8
// file version: 12
import type { GuardFacts } from "./AllyGuard.js"
import { aidServed } from "../Context/AidShare.js"
import { NO_CARE } from "../Context/ItemCare.js"
import { livingTargets } from "../Context/Targets.js"
import type { ThreatMap } from "../Context/ThreatMap.js"
import type { LeekProfile } from "../LeekProfile.js"
import type { AllyAid, AllyTarget, SimEnemy } from "./BeamTypes.js"
import { allyAidsOf } from "./BeamVariants.js"
import { type BulbModel, type SimBulb, bulbModelOfEntity } from "./BookSummon.js"
import {
	type BulbWorth, type LivingBulb, type SummonFacts, type ValueWeights, bulbLifeValue, bulbWorthOf, lifeWeights, livingBulbOf, summonValue, valueWeights
} from "./BookSummonValue.js"
import type { FriendBody } from "./BookFriendlyFire.js"
import { currentChiefExit } from "../../Team/ChiefExit.js"
import { isAllySummon } from "../../Team/TeamRoles.js"
import { allyTp, allyTurnDamage } from "./AllySupport.js"
import { type Catalog, reservedForSummons, shieldBuffsOf } from "./BookCatalog.js"
import type { BookObjective, LifeValue, TurnOutcome } from "./BookObjective.js"
import type { TacticalContext } from "./TacticalTypes.js"

/**
 * Entités du tour réel lues pour l'état initial du faisceau : cibles (`bookTargets`), invocateurs et poison des ennemis, entités amies
 * (`friendsOf` : bulbes et poireaux alliés, valeur de leur vie), cibles des soutiens d'allié (`alliesOf`, `bulbAidTargets`, ce qu'une protection
 * lit d'elles : `guardFactsOf`) et soutiens d'allié vers qui ma marche mène (`needyAids`).
 */

/**
 * Ennemis vivants de l'état du livre (`eligible`) : règle des cibles commune (`livingTargets`, invocations qui n'ont pas pu me toucher
 * écartées).
 */
export function bookTargets(context: TacticalContext): { living: Entity[]; eligible: Entity[] } {
	const { living, targets: eligible } = livingTargets(context.hitMe)
	return { living, eligible }
}

/**
 * Invocateur connu de chaque ennemi de l'état (`Entity.summoner`, `getSummoner` : 15 opérations par lecture ; null ou absent : inconnu,
 * pas d'entrée) : le faisceau tue une invocation avec son invocateur (`BeamEnv.summoners`). Rien à lire avec un seul ennemi.
 */
export function summonersOf(enemies: readonly Entity[]): Map<number, number> {
	const summoners = new Map<number, number>()
	if (enemies.length < 2) return summoners
	for (const enemy of enemies) {
		const summoner = enemy.summoner
		if (summoner !== undefined && summoner !== null) summoners.set(enemy.id, summoner.id)
	}
	return summoners
}

/**
 * Poison déjà posé sur l'ennemi au tour réel (`effects` : `enemy.effects`, lus une fois, type `POISON`, quel que soit le lanceur) : un tick
 * de `value` au début de chacun de ses `turns` prochains tours (moteur `EffectPoison.applyStartTurn`) ; il entre dans `SimEnemy.poisoned`.
 */
export function poisonedOf(enemy: SimEnemy, effects: readonly Effect[]): SimEnemy {
	let ticks: number[] | null = null
	for (const effect of effects) {
		if (effect.type !== Effect.POISON || !(effect.value > 0) || !(effect.turns > 0)) continue
		ticks ??= []
		for (let i = 0; i < effect.turns; i++) ticks[i] = (ticks[i] ?? 0) + effect.value
	}
	return ticks === null ? enemy : { ...enemy, poisoned: ticks }
}

/**
 * Entités amies que mes coups de zone peuvent toucher (fiche 128, `BeamEnv.friends`) : alliés vivants du combat (`Fight.getAllies`, mon camp,
 * jamais moi) à leur case, leurs PV et leurs boucliers du tour réel. Prix d'un PV perdu, en points de mon score : poireau, le poids du soin
 * d'un allié de mon objectif (`allyHeal`, Kassbi 0,5) ; bulbe (le mien ou celui d'un allié), sa valeur moyenne avec mes poids (`summonValue`,
 * `BookSummonValue.ts`) divisée par ses PV, sur les faits du tour réel : mes PV manquants, la perte attendue de ma case (`danger`, à sa
 * fraction apprise `rate`, fiche 116 ; au plus mes PV, fiche 131), ma force et ses boosts actifs, mes dégâts par tour à cette force
 * (`damageAt`), les autres bulbes vivants du même invocateur (rendements décroissants, fiche 133 : `livingBulbOfEntity`), les PV des ennemis
 * visés (`enemyLife`). Mes bulbes gardent le modèle de l'état (`rootBulbs`).
 */
export function friendsOf(
	me: Me, objective: BookObjective, catalog: Catalog, rootBulbs: readonly SimBulb[], danger: number, rate: number | undefined, enemyLife: number,
	damageAt: (force: number) => number
): FriendBody[] {
	const friends = Fight.getAllies().filter((ally) => ally.id !== me.id && ally.life > 0)
	if (friends.length === 0) return []
	const none = { damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }
	const allyPrice = Math.max(0, objective.score({ ...none, allyHeal: 1 }))
	let weights: ValueWeights | null = null
	let force = catalog.base.strength
	for (const buff of catalog.buffs) if (buff.stat === "strength") force += buff.value
	const summoned = friends.filter(isAllySummon)
	// Fiche 315 : chaque bulbe lu une fois (invocateur, modèle ; recharge de sa protéine au premier bulbe qui le compte), mes faits du tour réel une
	// fois ; avant, chaque bulbe refaisait le modèle des autres bulbes de son invocateur (n² modèles pour n bulbes : 348 000 opérations modélisées
	// à 8 bulbes, combat 55324901).
	const bulbs = new Map(summoned.map((entity) => [entity.id, {
		owner: entity.summoner?.id, worth: bulbWorthOf(rootBulbs.find((own) => own.id === entity.id)?.model ?? bulbModelOfEntity(entity)), living: null as LivingBulb | null
	}]))
	const livingOf = (entity: Entity): LivingBulb => { const bulb = bulbs.get(entity.id)!; return bulb.living ??= livingBulbOfEntity(entity, rootBulbs, bulb.worth) }
	let facts: SummonFacts | null = null
	return friends.map((entity) => {
		const bulb = bulbs.get(entity.id)
		let price = allyPrice
		if (bulb !== undefined) {
			weights ??= valueWeights(objective)
			// Lecture d'un bulbe vivant (fiche 132, `bulbLifeValue`) : un bonus de force actif sur moi ne retire rien de la protéine (`boosted` 0 ; V̄ en
			// compte une par cycle de sa recharge : le bonus actif est celle du cycle en cours, ou tombe avant la fin de l'horizon). Avant (fiche 170) :
			// infini dès qu'un bonus de force était actif, protéine hors du prix sur tout l'horizon, même quand ce bonus était la sienne.
			facts ??= {
				missing: Math.max(0, me.maxLife - me.life), taken: Math.min(me.life, objective.expectedLoss(danger, rate)), force, boosted: 0, damage: damageAt(force),
				enemyLife
			}
			const others = bulb.owner === undefined ? [] : summoned.filter((other) => other.id !== entity.id && bulbs.get(other.id)!.owner === bulb.owner)
			const value = summonValue(bulb.worth, weights, others.length > 0 ? { ...facts, bulbs: others.map(livingOf) } : facts)
			price = entity.life > 0 ? Math.max(0, value.total) / entity.life : 0
		}
		return {
			id: entity.id, cell: entity.cell, summoned: bulb !== undefined, life: entity.life,
			shield: { relative: entity.relativeShield || 0, absolute: entity.absoluteShield || 0 }, price
		}
	})
}

/**
 * Ce que vaut la vie d'un bulbe de modèle `model` (fiche 132, `BeamEnv.death`, `SimBulb.death`) : ce qu'il vaut encore avec les poids de SON
 * objectif (`lifeWeights`), lu sur son invocateur `summoner` (`bulbLifeValue` : ses PV manquants, sa force et ses dégâts par tour à cette force,
 * les autres bulbes vivants du même invocateur `others`, fiche 133, les PV des ennemis `enemies`) ; sa chance d'en mourir sur une case mortelle
 * est lue au coût de mort (`BookObjective.BULB_DEATH`, fiche 150). Même règle à son vrai tour (je suis le bulbe) et à son tour simulé par son invocateur (je suis l'invocateur).
 * Invocateur mort ou inconnu : rien de lui (il reste le caillou).
 */
export function bulbLifeOf(
	model: BulbModel, summoner: Entity | null, objective: BookObjective, enemies: readonly Entity[], others: readonly LivingBulb[]
): LifeValue {
	const owner = summoner !== null && summoner.life > 0 ? summoner : null
	const force = owner === null ? 0 : owner.strength || 0
	const value = bulbLifeValue(bulbWorthOf(model), lifeWeights(objective), {
		missing: owner === null ? 0 : Math.max(0, owner.maxLife - owner.life), force,
		damage: owner === null ? 0 : allyTurnDamage(owner, force, allyTp(owner), owner.agility || 0),
		...(owner !== null && others.length > 0 ? { bulbs: others } : {}), enemyLife: enemies.reduce((sum, enemy) => sum + Math.max(0, enemy.life), 0)
	})
	return { value }
}

/**
 * Les autres bulbes vivants de l'invocateur du bulbe `me` (fiche 133), tels que ma valeur les lit (`livingBulbOfEntity` ; mes bulbes de l'état
 * `rootBulbs` avec leur modèle) ; aucun sans invocateur.
 */
export function siblingsOf(me: Entity, rootBulbs: readonly SimBulb[] = []): LivingBulb[] {
	const owner = me.summoner?.id
	if (owner === undefined) return []
	return Fight.getAllies().filter((other) => other.id !== me.id && other.life > 0 && isAllySummon(other) && other.summoner?.id === owner)
		.map((other) => livingBulbOfEntity(other, rootBulbs))
}

/**
 * Bulbe vivant `entity` tel que la valeur d'un autre bulbe du même invocateur le lit (fiche 133) : le mien, son modèle et ses recharges de
 * l'état (`rootBulbs`) ; sinon son modèle (`bulbModelOfEntity`) et la recharge de sa puce de boost lue sur lui (`currentCooldownOf`, 30
 * opérations), comme `simBulbOf` : 0 ou 1 lue hors de son tour = prête à son prochain tour. `known` : ce que vaut son modèle, déjà lu.
 */
function livingBulbOfEntity(entity: Entity, rootBulbs: readonly SimBulb[], known?: BulbWorth): LivingBulb {
	const own = rootBulbs.find((bulb) => bulb.id === entity.id)
	if (own !== undefined) return livingBulbOf(known ?? bulbWorthOf(own.model), own.cooldowns)
	const worth = known ?? bulbWorthOf(bulbModelOfEntity(entity))
	const chip = worth.boostAid?.chip
	const left = chip !== undefined && typeof chip.currentCooldownOf === "function" ? chip.currentCooldownOf(entity) : 0
	return { worth, ready: Math.max(0, (Number.isFinite(left) ? left : 0) - 1) }
}

/** Issue vide : le prix d'une sortie fermée se lit par `objective.score` (fiche 317). */
const NOTHING: TurnOutcome = { damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }

/**
 * Écart à mes entités amies (fiche 308) : perte attendue (`expectedLoss`) des PV que les coups des ennemis qui me visent sur `cell` leur
 * ôteraient (`ThreatMap.collateralAt`, fiche 215 : zone de leurs items, cibles, boucliers, plafond à leurs PV), au prix d'un de leurs PV
 * (`FriendBody.price`, fiche 128, lus par `pricesOf` à la première case qui en a), en points de mon score. Mémoïsée par case. Éclair (cercle 1) :
 * deux entités à 2 cases sont touchées par la case du milieu, à 3 non ; l'écart vient de la zone des items ennemis, sans constante.
 * S'y ajoute la sortie que ma case fermerait à mon chef (fiche 317, tour réel d'un bulbe, posée par `playBulbTurn` : `ChiefExit.ts`) : la hausse
 * de sa perte attendue, au prix que mon objectif donne aux PV d'un allié protégé (`allyHeal`, comme `AllyGuard.guardCredit`).
 */
export function collateralOf(threat: ThreatMap, pricesOf: () => readonly FriendBody[], objective: BookObjective): (cell: Cell) => number {
	const memo = new Map<number, number>()
	let bodies: readonly FriendBody[] | null = null
	const exit = currentChiefExit()
	return (cell) => {
		let value = memo.get(cell.id)
		if (value === undefined) {
			value = 0
			if (threat.collateralAt(cell) > 0) {
				bodies ??= pricesOf()
				for (const body of bodies) if (body.price > 0) value += body.price * objective.expectedLoss(threat.collateralAt(cell, body.id))
			}
			const closed = exit === null ? 0 : exit.closed(cell)
			if (closed > 0) value += objective.score({ ...NOTHING, allyHeal: closed })
			memo.set(cell.id, value)
		}
		return value
	}
}

/**
 * Poireaux alliés vivants (jamais moi) : PV manquants (0 si le profil interdit le soin), cibles possibles du tour 1 ; avec ce qu'une protection
 * lit de chacun (`guardFactsOf`) si une de mes puces protège un poireau allié (fiche 146) ; `leader` : le chef élu et le facteur de sa protection
 * (`LeekProfile.leaderGuardFactor`).
 */
export function alliesOf(
	me: Me, allies: readonly Entity[] | undefined, healing: boolean, catalog?: Catalog, objective?: BookObjective, enemies: readonly Entity[] = [],
	leader?: { readonly id: number; readonly factor: number }
): AllyTarget[] {
	const guards = catalog !== undefined && objective !== undefined && catalog.aids.some((aid) => aid.leek.guard !== NO_CARE)
	return (allies ?? []).filter((ally) => ally.id !== me.id && ally.life > 0).map((ally) => ({
		entity: ally, cell: ally.cell, missing: healing ? Math.max(0, ally.maxLife - ally.life) : 0,
		...(guards ? { guard: guardFactsOf(ally, me, objective!, enemies) } : {}),
		...(guards && leader !== undefined && leader.id === ally.id && leader.factor !== 1 ? { guardFactor: leader.factor } : {})
	}))
}

/**
 * Bulbes vivants de mon camp comme cibles des soutiens du tour 1 (`BeamEnv.aidTargets`, PV manquants 0 : aucun soin de bulbe) : les miens
 * (invoqués par moi) si une de mes puces porte un boost réservé aux invocations (`reservedForSummons`, fiche 141) ; tous si une de mes puces
 * les protège (fiche 146), chacun avec ce qu'une protection lit de lui (`guardFactsOf`), le bulbe d'un autre pour ses seules protections
 * (`guardOnly`). Sans l'une ou l'autre puce, aucune lecture des alliés.
 */
export function bulbAidTargets(
	me: Me, catalog: Catalog, objective: BookObjective, enemies: readonly Entity[], rootBulbs: readonly SimBulb[] = []
): AllyTarget[] {
	const boosts = catalog.aids.some(reservedForSummons)
	const guards = catalog.aids.some((aid) => aid.summon.guard !== NO_CARE)
	if (!boosts && !guards) return []
	const targets: AllyTarget[] = []
	for (const bulb of Fight.getAllies()) {
		if (bulb.id === me.id || !(bulb.life > 0) || !isAllySummon(bulb)) continue
		const mine = boosts && bulb.summoner?.id === me.id
		if (!mine && !guards) continue
		targets.push({
			entity: bulb, cell: bulb.cell, missing: 0, ...(guards ? { guard: guardFactsOf(bulb, me, objective, enemies, rootBulbs) } : {}),
			...(mine ? {} : { guardOnly: true as const })
		})
	}
	return targets
}

/**
 * Ce qu'une protection lit d'un allié au tour réel (fiche 146, `AllyGuard.GuardFacts`) : ses PV, ses boucliers actifs (`shieldBuffsOf`, effets
 * lus une fois ; mon bulbe joue juste après moi, avant la phase adverse : ce qu'il s'est posé perd un tour avant elle) et, pour un bulbe, ce que
 * vaut sa vie en points de MON objectif (`bulbLifeOf`, fiche 132 : son invocateur, les autres bulbes vivants du même invocateur, les PV des
 * ennemis `enemies`), lue seulement si une phase lui est mortelle (une lecture : modèles de bulbe, `summonValue`) ; mes bulbes de l'état
 * (`rootBulbs`) gardent leur modèle ; pour un poireau, la part servie de ses gardes (fiche 153, `AidShare.aidServed`). `me` : l'entité qui planifie.
 */
export function guardFactsOf(
	entity: Entity, me: Entity, objective: BookObjective, enemies: readonly Entity[], rootBulbs: readonly SimBulb[] = []
): GuardFacts {
	const bulb = isAllySummon(entity)
	const shields = shieldBuffsOf(entity.effects ?? [], entity.id, bulb && entity.summoner?.id === me.id)
	if (!bulb) return { life: entity.life, shields, served: aidServed(entity.id).guard }
	let life: LifeValue | null = null
	return {
		life: entity.life, shields,
		death: () => life ??= bulbLifeOf(rootBulbs.find((own) => own.id === entity.id)?.model ?? bulbModelOfEntity(entity), entity.summoner ?? null, objective,
			enemies, siblingsOf(entity, rootBulbs))
	}
}

/**
 * Aides des zones de soutien de ma marche (fiches 126, 130 et 137, `BeamEnv.needy`) : les soutiens d'allié que le tour 1 sait noter
 * (`allyAidsOf` : puce de soin pur × poireau allié blessé, puce de boost × allié de gain positif, mon bulbe compris), recharges ignorées comme pour la zone
 * de tir, chacun si mon profil note son terme (`allyHeal`, `allyBoost` > 0). Un allié indemne seulement exposé n'y entre pas : ses protections
 * (fiche 146) sont des options du tour 1 depuis les cases que la marche atteint, pas une zone de la marche. Chaque zone pèse ce que son aide
 * rapporte (`walkOf`, fiche 137) : un boost de faible gain ne détourne pas un tireur.
 */
export function needyAids(me: Me, catalog: Catalog, allies: readonly AllyTarget[], weights: LeekProfile["weights"]): AllyAid[] {
	if (allies.length === 0 || (weights.allyHeal <= 0 && weights.allyBoost <= 0)) return []
	return allyAidsOf(catalog, allies, { bulb: isAllySummon(me) }, () => true,
		(_ally, kind) => (kind === "heal" ? weights.allyHeal : weights.allyBoost) > 0)
}
