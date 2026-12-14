// @version:5.8
// file version: 21
import type { GuardFacts } from "./AllyGuard.js"
import { aidServed } from "../Context/AidShare.js"
import { NO_CARE } from "../Context/ItemCare.js"
import { idOf } from "../Context/HitAttribution.js"
import { signedValueOf, statEffectOf } from "../Context/StatEffects.js"
import { isTurret, livingTargets } from "../Context/Targets.js"
import { poisonLossOf } from "../Context/PoisonOn.js"
import type { ThreatMap } from "../Context/ThreatMap.js"
import type { LeekProfile } from "../LeekProfile.js"
import type { AllyAid, AllyTarget, PendingPoison, SimEnemy } from "./BeamTypes.js"
import { allyAidsOf } from "./BeamVariants.js"
import { type SimBulb, bulbModelOfEntity } from "./BookSummon.js"
import { type BulbBody, livingContactOf } from "./BulbContact.js"
import {
	type BulbLifeFacts, type LivingBulb, type ValueWeights, bulbLifeValue, bulbWorthOf, lifeWeights, livingBulbOf, valueWeights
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

/** Tourelles d'équipe parmi `enemies` (`BeamEnv.turrets`) ; null : aucune (duel, solo, tourelle hors de l'état). */
export function turretsOf(enemies: readonly Entity[]): Set<number> | null {
	let turrets: Set<number> | null = null
	for (const enemy of enemies) if (isTurret(enemy)) (turrets ??= new Set()).add(enemy.id)
	return turrets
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

/** Soin sur la durée posé sur moi (`effects` : `me.effects`) : type `HEAL`, valeur et durée positives (un soin sans durée n'est pas un effet). */
const isLastingHeal = (effect: Effect): boolean => effect.type === Effect.HEAL && effect.value > 0 && effect.turns > 0

/**
 * Poison posé sur moi au tour réel (`effects` : `me.effects`, type `POISON`), par lanceur (fiche 196) : un tick de `value` au début de chacun
 * de mes `turns` prochains tours (moteur `EffectPoison.applyStartTurn`, puis `Entity.loseEffectTurn`), `ticks[0]` au début de mon prochain
 * tour ; il tombe avec son lanceur (`Entity.die`). Un tick qui tombe pendant mon invincibilité (`invincible` : mes tours simulés k < cette
 * fin, `RareEffects.invincibleEnd`) ne retire rien (`EffectPoison` : 0 dégât), le décompte continue. Fiche 201 : soin sur la durée posé avant
 * le premier poison du lanceur dans la liste (`isLastingHeal`, ordre des ticks du moteur, `Entity.startTurn`), par tour : `PendingPoison.cover`.
 * Undefined : aucun.
 */
export function myPoisonOf(effects: readonly Effect[], invincible: number): PendingPoison[] | undefined {
	let pending: Array<{ enemyId: number; ticks: number[]; posed: true; cover?: number[] }> | undefined
	let healed: number[] | null = null
	for (const effect of effects) {
		if (isLastingHeal(effect)) {
			healed ??= []
			for (let i = 0; i < effect.turns; i++) healed[i] = (healed[i] ?? 0) + effect.value
			continue
		}
		if (effect.type !== Effect.POISON || !(effect.value > 0) || !(effect.turns > 0)) continue
		// Lanceur objet ou identifiant selon l'API (`idOf`) ; inconnu : -1, jamais retiré.
		const enemyId = idOf(effect.caster) ?? -1
		let entry = (pending ??= []).find((other) => other.enemyId === enemyId)
		if (entry === undefined) pending.push(entry = { enemyId, ticks: [], posed: true, ...(healed === null ? {} : { cover: healed.slice() }) })
		for (let i = 0; i < effect.turns; i++) entry.ticks[i] = (entry.ticks[i] ?? 0) + (i < invincible ? 0 : effect.value)
	}
	return pending
}

/**
 * Soin sur la durée posé sur moi au tour réel (fiche 201, `effects` : `me.effects`, `isLastingHeal`), par tour à venir : un tick de `value` au début
 * de chacun de mes `turns` prochains tours (moteur `EffectHeal.applyStartTurn`, plafonné à mes PV manquants), `[0]` au début de mon prochain
 * tour : l'état de départ du faisceau le porte (`SimState.healing`). Undefined : aucun.
 */
export function myHealingOf(effects: readonly Effect[]): number[] | undefined {
	let ticks: number[] | undefined
	for (const effect of effects) {
		if (!isLastingHeal(effect)) continue
		ticks ??= []
		for (let i = 0; i < effect.turns; i++) ticks[i] = (ticks[i] ?? 0) + effect.value
	}
	return ticks
}

/**
 * Entités amies que mes coups de zone peuvent toucher (fiche 128, `BeamEnv.friends`) : alliés vivants du combat (`Fight.getAllies`, mon camp,
 * jamais moi) à leur case, leurs PV et leurs boucliers du tour réel. Prix d'un PV perdu, en points de mon score : poireau, le poids du soin
 * d'un allié de mon objectif (`allyHeal`, Kassbi 0,5) ; bulbe (le mien ou celui d'un allié), ce que vaut sa vie (`bulbLifeValue`, la lecture de
 * sa mort, fiche 172 : faits de son invocateur `summonerFactsOf`, sa puce de boost, les autres bulbes vivants du même invocateur, moi compris si
 * je suis l'un d'eux, fiche 133, les PV des ennemis visés `enemyLife`, son contact depuis sa case sur les ennemis visés `foes`, fiche 183, absents :
 * 0) divisé par ses PV, aux poids de sa mort (`ownerReadingOf`, fiche 173). Mes bulbes gardent le modèle et les recharges de l'état (`rootBulbs`).
 */
export function friendsOf(
	me: Me, objective: BookObjective, rootBulbs: readonly SimBulb[], enemyLife: number, foes?: readonly Entity[]
): FriendBody[] {
	const alive = Fight.getAllies().filter((ally) => ally.life > 0)
	const friends = alive.filter((ally) => ally.id !== me.id)
	if (friends.length === 0) return []
	const none = { damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }
	const allyPrice = Math.max(0, objective.score({ ...none, allyHeal: 1 }))
	const summoned = alive.filter(isAllySummon)
	// Fiche 315 : chaque bulbe lu une fois (modèle, recharge de sa protéine), les faits de chaque invocateur une fois ; avant, chaque bulbe
	// refaisait le modèle des autres bulbes de son invocateur (n² modèles pour n bulbes : 348 000 opérations modélisées à 8 bulbes, combat
	// 55324901).
	const living = new Map<number, BulbReading | null>(summoned.map((bulb) => [bulb.id, null]))
	const readingOf = (entity: Entity): BulbReading => {
		let bulb = living.get(entity.id)
		if (bulb == null) living.set(entity.id, bulb = bulbReadingOf(entity, rootBulbs))
		return bulb
	}
	const livingOf = (entity: Entity): LivingBulb => readingOf(entity).living
	// Lecture de chaque invocateur (faits et poids), une fois ; -1 : mort ou inconnu.
	const owners = new Map<number, OwnerReading>()
	return friends.map((entity) => {
		if (!living.has(entity.id)) return bodyOf(entity, false, allyPrice)
		const summoner = entity.summoner ?? null
		const owner = summoner !== null && summoner.life > 0 ? summoner : null
		let reading = owners.get(owner === null ? -1 : owner.id)
		if (reading === undefined) owners.set(owner === null ? -1 : owner.id, reading = ownerReadingOf(owner, me.id, objective))
		const self = readingOf(entity)
		const others = owner === null ? [] : summoned.filter((other) => other.id !== entity.id && other.summoner?.id === owner.id)
		const contact = foes === undefined ? 0 : livingContactOf(self.body, foes)
		const value = bulbLifeValue(self.living.worth, reading.weights, {
			...reading.facts, ready: self.living.ready, ...(others.length > 0 ? { bulbs: others.map(livingOf) } : {}), enemyLife,
			...(contact > 0 ? { bulbContact: contact } : {})
		})
		return bodyOf(entity, true, entity.life > 0 ? Math.max(0, value) / entity.life : 0)
	})
}

function bodyOf(entity: Entity, summoned: boolean, price: number): FriendBody {
	return {
		id: entity.id, cell: entity.cell, summoned, life: entity.life, shield: { relative: entity.relativeShield || 0, absolute: entity.absoluteShield || 0 },
		price
	}
}

/** Ce que la valeur d'un bulbe vivant lit de son invocateur (`summonerFactsOf`). */
type SummonerFacts = Pick<BulbLifeFacts, "missing" | "force" | "damage" | "boosted">

/** Faits d'un invocateur mort ou inconnu : rien de lui (il reste le caillou). */
const NO_SUMMONER: SummonerFacts = { missing: 0, force: 0, damage: 0, boosted: 0 }

/**
 * Ce que la valeur d'un bulbe vivant lit de son invocateur, pour l'entité `planner` qui la chiffre aux poids de son objectif `objective` (fiche
 * 173 : la seule règle des poids, pour sa mort et pour le prix d'un de ses PV dans mes coups de zone). Faits : `summonerFactsOf` ; invocateur
 * `owner` mort ou inconnu (null), rien de lui. Poids selon ce que le faisceau crédite des tours du bulbe : invoqué par `planner`, ses poids
 * (`valueWeights` : son soin, ses dégâts, comme `BeamSummon.bulbValue` et `summonValue` à l'invocation ; le leurre reste hors de la valeur
 * d'un bulbe vivant, `bulbLifeValue`) ; le bulbe d'un autre, soin et boost d'un allié (`lifeWeights`), y compris quand `planner` est un bulbe qui
 * chiffre sa propre vie ou celle d'un bulbe du même invocateur. Avant : `lifeWeights` dans la mort de mon bulbe (chez Kassbi, boost d'allié
 * indifférent : protéine à 0, chétif 0,427 par PV au lieu de 1,891).
 */
function ownerReadingOf(owner: Entity | null, planner: number, objective: BookObjective): OwnerReading {
	return {
		facts: owner === null ? NO_SUMMONER : summonerFactsOf(owner),
		weights: owner !== null && owner.id === planner ? valueWeights(objective) : lifeWeights(objective)
	}
}

/** Ce que la valeur d'un bulbe vivant lit de son invocateur (`ownerReadingOf`). */
interface OwnerReading { readonly facts: SummonerFacts; readonly weights: ValueWeights }

/**
 * Ce que la valeur d'un bulbe vivant lit de son invocateur vivant `owner` (fiches 132 et 172) : ses PV manquants, sa force (bonus actifs
 * compris), ses dégâts par tour à cette force (`allyTurnDamage`, ses PT `allyTp`) et les tours restants de son bonus de force (`boosted`, règle
 * de la fiche 168 : le plus long de ses effets de force positifs actifs, lus par la table du moteur comme mes bonus, `StatEffects.ts`), quelle
 * qu'en soit la source (ma puce, un autre bulbe, la protéine de ce bulbe) : aucune protéine ne s'empile tant qu'il dure.
 */
function summonerFactsOf(owner: Entity): SummonerFacts {
	const force = owner.strength || 0
	let boosted = 0
	for (const effect of owner.effects ?? []) {
		if (effect.turns > boosted && statEffectOf(effect.type)?.stat === "strength" && signedValueOf(effect) > 0) boosted = effect.turns
	}
	return { missing: Math.max(0, owner.maxLife - owner.life), force, damage: allyTurnDamage(owner, force, allyTp(owner), owner.agility || 0), boosted }
}

/**
 * Ce que vaut la vie du bulbe vivant `bulb` (fiche 132, `BeamEnv.death`, `SimBulb.death`) pour l'entité `planner`, aux poids de son objectif
 * `objective` et lu sur l'invocateur `summoner` du bulbe (`ownerReadingOf`, fiche 173 : mon bulbe à mes poids, un autre aux poids d'un allié ;
 * `bulbLifeValue`), les autres bulbes vivants du même invocateur `others` (fiche 133), les PV des ennemis `enemies` et son contact depuis sa case
 * `body` sur eux (fiche 183, `livingContactOf` : 0 s'il tire à son prochain tour, sinon son caillou commence plus tard ; absent : 0, la lecture
 * d'avant) ; sa chance d'en mourir sur une case mortelle est lue au coût de mort (`BookObjective.BULB_DEATH`, fiche 150). Même lecture à son vrai
 * tour (`planner` : le bulbe), à son tour simulé par son invocateur (le bulbe aussi, objectif des bulbes), pour une protection (`planner` : le
 * lanceur) et pour le prix d'un de ses PV dans mes coups de zone (`friendsOf`, fiche 172). Invocateur mort ou inconnu : rien de lui (il reste le
 * caillou).
 */
export function bulbLifeOf(
	bulb: LivingBulb, summoner: Entity | null, planner: number, objective: BookObjective, enemies: readonly Entity[], others: readonly LivingBulb[],
	body?: BulbBody
): LifeValue {
	const owner = summoner !== null && summoner.life > 0 ? summoner : null
	const { facts, weights } = ownerReadingOf(owner, planner, objective)
	const contact = body === undefined ? 0 : livingContactOf(body, enemies)
	const value = bulbLifeValue(bulb.worth, weights, {
		...facts, ready: bulb.ready, ...(owner !== null && others.length > 0 ? { bulbs: others } : {}),
		enemyLife: enemies.reduce((sum, enemy) => sum + Math.max(0, enemy.life), 0), ...(contact > 0 ? { bulbContact: contact } : {})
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
 * Bulbe vivant `entity` tel que sa valeur et celle d'un autre bulbe du même invocateur le lisent (fiches 133 et 172) : le mien, son modèle et
 * ses recharges de l'état (`rootBulbs`) ; sinon son modèle (`bulbModelOfEntity`) et la recharge de sa puce de boost lue sur lui
 * (`currentCooldownOf`, 30 opérations), comme `simBulbOf` : 0 ou 1 lue hors de son tour = prête à son prochain tour (à son propre tour, 1 :
 * prête au suivant, même lecture).
 */
export function livingBulbOfEntity(entity: Entity, rootBulbs: readonly SimBulb[]): LivingBulb {
	return bulbReadingOf(entity, rootBulbs).living
}

/** Un bulbe vivant lu une fois : ce que sa valeur lit (`livingBulbOfEntity`) et ce que son contact lit (fiche 183 : id, case, modèle). */
export interface BulbReading { readonly living: LivingBulb; readonly body: BulbBody }

/** `livingBulbOfEntity` avec le modèle qu'il lit et sa case : son contact se lit sur le même modèle (`livingContactOf`). */
export function bulbReadingOf(entity: Entity, rootBulbs: readonly SimBulb[]): BulbReading {
	const own = rootBulbs.find((bulb) => bulb.id === entity.id)
	if (own !== undefined) return { living: livingBulbOf(bulbWorthOf(own.model), own.cooldowns), body: own }
	const model = bulbModelOfEntity(entity)
	const worth = bulbWorthOf(model)
	const chip = worth.boostAid?.chip
	const left = chip !== undefined && typeof chip.currentCooldownOf === "function" ? chip.currentCooldownOf(entity) : 0
	return { living: { worth, ready: Math.max(0, (Number.isFinite(left) ? left : 0) - 1) }, body: { id: entity.id, cell: entity.cell, model } }
}

/** Issue vide : le prix d'une sortie fermée se lit par `objective.score` (fiche 317). */
const NOTHING: TurnOutcome = { damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }

/**
 * Écart à mes entités amies (fiche 308) : perte attendue (`expectedLoss`) des PV que les coups des ennemis qui me visent sur `cell` leur
 * ôteraient (`ThreatMap.collateralAt`, fiche 215 : zone de leurs items, cibles, boucliers, plafond à leurs PV), au prix d'un de leurs PV
 * (`FriendBody.price`, fiche 128, lus par `pricesOf` à la première case qui en a), en points de mon score. Mémoïsée par case. Éclair (cercle 1) :
 * deux entités à 2 cases sont touchées par la case du milieu, à 3 non ; l'écart vient de la zone des items ennemis, sans constante.
 * S'y ajoute la sortie que ma case fermerait à mon chef (fiche 317, tour réel d'un bulbe, posée par `playBulbTurn` : `ChiefExit.ts`) : la hausse
 * de sa perte attendue, au prix que mon objectif donne aux PV d'un allié protégé (`allyHeal`, comme `AllyGuard.guardCredit`) ; et le tir qu'elle
 * lui boucherait (fiche 328) : les dégâts de son prochain tour qu'il perd, ma case sur sa route publiée, au prix que mon objectif donne aux dégâts
 * d'un allié (`allyBoost`, comme `AllySupport.allyBoostValue`).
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
			const blocked = exit === null ? 0 : exit.blocked(cell)
			if (blocked > 0) value += objective.score({ ...NOTHING, allyBoost: blocked })
			memo.set(cell.id, value)
		}
		return value
	}
}

/** Poids plancher du soin et de l'antidote lancés sur notre tourelle empoisonnée (`AllyTarget.careFloor`) : celui d'un PV de soin normal. */
export const BASE_CARE_WEIGHT = 1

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
	return (allies ?? []).filter((ally) => ally.id !== me.id && ally.life > 0).map((ally) => {
		// Poison posé sur lui (14 décembre 2026) : ce qu'un antidote lui épargne. Notre tourelle empoisonnée : soin et antidote au poids plancher
		// `BASE_CARE_WEIGHT`, même pour un profil qui ne soigne pas ses alliés (sa mort perd le combat).
		const base = isTurret(ally)
		const poison = healing || base ? poisonLossOf(ally) : 0
		const floored = base && poison > 0
		return {
		entity: ally, cell: ally.cell, missing: healing || floored ? Math.max(0, ally.maxLife - ally.life) : 0,
		...(poison > 0 ? { poison } : {}), ...(floored ? { careFloor: BASE_CARE_WEIGHT } : {}),
		...(guards ? { guard: guardFactsOf(ally, me, objective!, enemies) } : {}),
		...(guards && leader !== undefined && leader.id === ally.id && leader.factor !== 1 ? { guardFactor: leader.factor } : {})
		}
	})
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
 * ennemis `enemies` et son contact sur eux, fiche 183 ; mon bulbe à mes poids, fiche 173), lue seulement si une phase lui est mortelle (une
 * lecture : modèles de bulbe) ; mes bulbes de l'état (`rootBulbs`) gardent leur modèle ; pour un poireau, la part servie de ses gardes (fiche 153, `AidShare.aidServed`). `me` : l'entité qui planifie.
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
		death: () => {
			if (life !== null) return life
			const reading = bulbReadingOf(entity, rootBulbs)
			return life = bulbLifeOf(reading.living, entity.summoner ?? null, me.id, objective, enemies, siblingsOf(entity, rootBulbs), reading.body)
		}
	}
}

/**
 * Aides des zones de soutien de ma marche (fiches 126, 130 et 137, `BeamEnv.needy`) : les soutiens d'allié que le tour 1 sait noter
 * (`allyAidsOf` : puce de soin pur × poireau allié blessé, puce de boost × allié de gain positif, mon bulbe compris), recharges ignorées comme pour la zone
 * de tir, chacun si mon profil note son terme (`allyHeal`, `allyBoost` > 0). Un allié indemne seulement exposé n'y entre pas : ses protections
 * (fiche 146) sont des options du tour 1 depuis les cases que la marche atteint, pas une zone de la marche. Chaque zone pèse ce que son aide
 * rapporte (`walkOf`, fiche 137) : un boost de faible gain ne détourne pas un tireur. `lossOf` : PV qu'un poireau allié s'attend encore à
 * perdre (`BookOptions.expectedLossOf`, le chef qui l'annonce) : la zone de son soin compte ses PV manquants PRÉVUS (manquants + perte
 * attendue), elle existe donc avant le premier coup ; le soin du tour joué (`BeamEnv.allies`) garde ses PV réels.
 */
export function needyAids(
	me: Me, catalog: Catalog, allies: readonly AllyTarget[], weights: LeekProfile["weights"], lossOf?: (allyId: number) => number
): AllyAid[] {
	// Notre tourelle empoisonnée (`AllyTarget.careFloor`) : sa zone de soin existe quel que soit mon poids `allyHeal`.
	const floored = allies.some((ally) => ally.careFloor !== undefined)
	if (allies.length === 0 || (weights.allyHeal <= 0 && weights.allyBoost <= 0 && !floored)) return []
	const targets = lossOf === undefined || weights.allyHeal <= 0 ? allies : allies.map((ally) => {
		const loss = isAllySummon(ally.entity) ? 0 : lossOf(ally.entity.id)
		return loss > 0 ? { ...ally, missing: ally.missing + loss } : ally
	})
	return allyAidsOf(catalog, targets, { bulb: isAllySummon(me) }, () => true,
		(ally, kind) => (kind === "heal" ? weights.allyHeal : weights.allyBoost) > 0 || (kind === "heal" && ally.careFloor !== undefined))
}
