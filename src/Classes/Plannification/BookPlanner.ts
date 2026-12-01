// @version:5.8
// file version: 78
import { cutOperations, log, LOG_CONTEXT, logSearchCut } from "../../Toolbox/Logger.js"
import { chestDangerOf, chestZoneOf } from "../Context/ChestDanger.js"
import { isCellInLaunchPattern } from "../Context/LaunchPattern.js"
import { computeReachableCells } from "../Context/ReachableCells.js"
import { isLaser, laserBalance } from "../Context/LaserLine.js"
import { laserHitsFrom, laserKinds } from "../Context/LaserShot.js"
import {
	MODIFIER_NOT_REPLACEABLE, MODIFIER_ON_CASTER, MODIFIER_STACKABLE, TARGET_ALLIES, TARGET_CASTER, TARGET_NON_SUMMONS, TARGET_SUMMONS, areaFactor,
	areaOffsets, featuresOf, infoOf, toCandidate
} from "../Context/ShotPlan.js"
import { aliveChests, isSummon, livingTargets, sideOf } from "../Context/Targets.js"
import type { EnemyPart, ThreatMap } from "../Context/ThreatMap.js"
import { LeekProfile } from "../LeekProfile.js"
import {
	AllyAid, AllyTarget, BEAM_DEPTH, BEAM_WIDTH, BeamEnv, BeamMeter, BeamNode, BeamResult, BeamTrace, DuelState, FreedParts, REFINE_KEEP, SimEnemy,
	SimState, SummonEnv, TurnStep, Zone
} from "./BeamTypes.js"
import { allyAidsOf, bestReadyBoost } from "./BeamVariants.js"
import { runBeam } from "./BookBeam.js"
import { BulbAid, BulbModel, SimBulb, SummonOption, bulbModelOf, bulbModelOfEntity, simBulbOf } from "./BookSummon.js"
import {
	BULB_DEATH_RISK, LivingBulb, SummonValue, ValueWeights, bulbLifeValue, bulbWorthOf, lifeWeights, livingBulbOf, summonValue, valueWeights
} from "./BookSummonValue.js"
import { FriendBody, friendlyFireOf } from "./BookFriendlyFire.js"
import { isSummonChip, summonLimit } from "../../Team/BulbSummoning.js"
import { isAllySummon } from "../../Team/TeamRoles.js"
import { allyBoostGain, allyBoostValue, allyTp, allyTurnDamage, notePlannedDamage } from "./AllySupport.js"
import { bookAimer } from "./BookAim.js"
import { BOOK_DUEL_SEARCH_FRACTION, BookBudget } from "./BookBudget.js"
import { Buff, catalogFor, currentCooldownOf } from "./BookCatalog.js"
import { CRITICAL_FACTOR, MAX_BOOK_ITEMS, Shield, criticalChanceOf } from "./CombatBook.js"
import type { HealTp } from "../Context/EnemyMemory.js"
import type { BodyRef } from "../Context/ThreatMap.js"
import {
	EnemyMover, HealingPart, KnownDanger, MovedEnemy, ShieldCast, ShieldEffect, ShieldPart, ShieldReading, advanceToward, advanceTowardMe,
	advanceSteps, followedDangerOf, followedFreedOf, healingPartOf, moverByAdvance, nearestKnownOf, partOf, partsOf, poisonOf, shieldAt
} from "./BookEnemyModel.js"
import { BookObjective, LifeValue, OrderKind, objectiveOf } from "./BookObjective.js"
import { StandoffTracker } from "./BookStandoff.js"
import { hasExecutionRoom } from "./ExecutionBudget.js"
import { netDamage } from "./TacticalScore.js"
import { TACTICAL_LIMITS, TacticalContext, TacticalPlan, WeaponSegment, weaponSegmentsOf } from "./TacticalTypes.js"

/**
 * Plan du tour par faisceau sur la table de combos (`BookBeam.ts`), parallèle à `TacticalPlanner.ts` (qu'il ne modifie
 * ni n'appelle). Le tour 1 du meilleur enchaînement devient un `TacticalPlan` exécuté par `executeTacticalPlan`
 * (ordre : boost, protection, équipement, puces, tirs, suite, déplacement) ; on replanifie à chaque tour (horizon glissant).
 */
export interface BookOptions {
	readonly objective?: BookObjective
	readonly width?: number
	readonly depth?: number
	/** Hypothèse de déplacement de l'ennemi aux tours simulés (`BookEnemyModel.ts`). */
	readonly mover?: EnemyMover
	/**
	 * Avance nette moyenne observée de l'ennemi (`EnemyStanceReport.advance`, null sans tour observé) : sans `mover`, il avance d'autant à
	 * chaque tour simulé (`BookEnemyModel.moverByAdvance`). Absente : tous ses PM.
	 */
	readonly advanceOf?: (enemyId: number) => number | null
	/** Soin attendu par tour de l'ennemi (`EnemyMemory.expectedHeal`), appliqué à chaque phase adverse simulée ; défaut : aucun soin. */
	readonly healOf?: (enemyId: number) => number
	/**
	 * PT que ce soin prend à ses tirs (`EnemyMemory.healSpent`, même choix de lancers que `healOf`) : retirés de ses tirs aux tours simulés
	 * où il se soigne (`BeamEnv.healers`) ; défaut : soin sans coût en PT.
	 */
	readonly healSpentOf?: (enemyId: number) => readonly HealTp[]
	/**
	 * Fraction de ma perte attendue sous les coups de l'ennemi (fiche 116, `EnemyMemory.lossFraction`, apprise pendant le combat) : la fraction
	 * d'une case est la moyenne de celles des ennemis vivants qui la menacent, pondérée par leur part (`BeamEnv.lossRateAt`). Absente : la
	 * fraction de l'objectif partout (`DAMAGE_TAKEN_FRACTION`).
	 */
	readonly lossRateOf?: (enemyId: number) => number
	/**
	 * Poireaux alliés vivants (sans invocations ni moi) : au tour 1 du livre, chacun peut recevoir un soin (s'il est blessé et que le
	 * profil permet le soin) ou un boost (`BeamEnv.allies`) ; le score le compare aux tirs et à mon propre soin. Absent : aucun.
	 */
	readonly allies?: readonly Entity[]
	/**
	 * Objectif du bulbe pour ce tour (fiche 308, `Team/BulbObjectives.ts`) : l'action demandée (soin ou boost du poireau allié `target` avec la
	 * puce `chip`, tir sur l'ennemi `target`) ; son crédit au tour joué compte `factor` fois son poids (`LeekProfile.orderFactor`, `objectiveOf`),
	 * l'action reste jugée par le score avec les autres ; un soin ou un boost : la marche vise la zone d'où sa puce atteint l'allié (`BeamEnv.order`).
	 * Absent : le profil seul.
	 */
	readonly order?: { readonly kind: OrderKind; readonly target: number; readonly chip: Chip | null; readonly factor: number }
	/**
	 * Compter, au tour joué, la perte attendue de mes entités amies sous les coups de zone des ennemis qui me visent sur ma case finale (fiche
	 * 308, `BeamEnv.collateral`) : le tour d'un bulbe (`Team/BulbTurn.ts`). Absent : non comptée.
	 */
	readonly collateral?: boolean
	/**
	 * Profil des bulbes que j'invoque (`Main/`) : leurs poids choisissent leurs actions dans le faisceau (`BookSummon.ts`). Absent :
	 * mon profil.
	 */
	readonly bulbProfile?: LeekProfile
	/** Plafond d'unités de travail (tests) ; sans lui, seul le plafond d'opérations du jeu coupe. */
	readonly workLimit?: number
	/** Compteur de duel (`BookStandoff.ts`) : lu seulement en posture AGGRESSIVE. */
	readonly standoff?: StandoffTracker
	/** Impose ou interdit le niveau 2 (tests) ; sinon `worthDeepening`. */
	readonly deepen?: boolean
	/** Budget fourni (tests : opérations simulées) ; sinon créé ici avec la part de `BOOK_SEARCH_FRACTION` ou du duel. */
	readonly budget?: BookBudget
}

function describe(node: BeamNode, items: Catalog["book"]["items"]): string {
	// `*` : puce de zone lancée sur une case voisine de la cible (case dans la phase `offensive chip` de l'exécution). `allies h (-p)` : PV que
	// mes coups de zone retirent à mes entités amies et leur prix retranché du score (fiche 128). ` won` après le
	// score : l'étape tue le dernier ennemi avec la marge (`outcome.won`) ; au tour joué elle passe devant toute autre (`betterPlayedStep`).
	const namesOf = (combo: TurnStep["combo"]): string =>
		combo.items.map((i) => `${(items[i]!.ref as { name?: string } | undefined)?.name ?? `#${i}`}${items[i]!.splash ? "*" : ""}`).join("+")
	return node.steps.map((step) => {
		// Suite : `flame+spark>#2 puis magnum>#3` (la cible achevée, puis la cible de la suite).
		const follow = step.follow === null ? "" : `>#${step.target?.enemy.id ?? "-"} puis ${namesOf(step.follow.combo)}>#${step.follow.target.enemy.id}`
		return `[${step.shotCell.id}>${step.finalCell.id} ${namesOf(step.combo) || "-"}${follow}` +
			`${step.boosts.length ? ` boost:${step.boosts.map((b) => b.chip.name).join("+")}` : ""}` +
			`${step.supports.length ? ` support:${step.supports.map((s) => s.chip.name).join("+")}` : ""}` +
			`${step.allyAid !== null ? ` ally ${step.allyAid.kind}:${step.allyAid.chip.name}>#${step.allyAid.ally.entity.id} ` +
				`${(step.allyAid.kind === "heal" ? step.outcome.allyHeal ?? 0 : step.outcome.allyBoost ?? 0).toFixed(1)}` : ""}` +
			`${step.summon !== null ? ` summon:${step.summon.chip.name}@${step.summon.cell.id} ${bulbValueText(step.summon.value)}` : ""} ` +
			`dmg ${step.outcome.damage.toFixed(1)} heal ${step.outcome.heal.toFixed(1)}` +
			`${(step.outcome.allyHurt ?? 0) > 0 ? ` allies ${step.outcome.allyHurt!.toFixed(1)} (-${(step.outcome.allyLoss ?? 0).toFixed(1)})` : ""} danger ${step.danger} s ${step.score.toFixed(1)}${step.outcome.won ? " won" : ""}${step.fleePenalty > 0 ? ` (flee no shot -${step.fleePenalty.toFixed(1)})` : ""}]`
	}).join(" ")
}
type Catalog = ReturnType<typeof catalogFor>

/** Valeur moyenne du bulbe invoqué : `bulb <total> (<N_eff> x <V̄> : soin, protéine, caillou, leurre par tour de bulbe, avec mes poids)`. */
function bulbValueText(value: SummonValue): string {
	return `bulb ${value.total.toFixed(1)} (${value.turns.toFixed(2)} x ${value.perTurn.toFixed(1)}: heal ${value.heal.toFixed(1)}, ` +
		`boost ${value.boost.toFixed(1)}, pebble ${value.pebble.toFixed(1)}, decoy ${value.decoy.toFixed(1)})`
}

/**
 * Ennemis vivants de l'état du livre (`eligible`) : règle des cibles commune (`livingTargets`, invocations qui n'ont pas pu me toucher
 * écartées).
 */
function bookTargets(context: TacticalContext): { living: Entity[]; eligible: Entity[] } {
	const { living, targets: eligible } = livingTargets(context.hitMe)
	return { living, eligible }
}

/**
 * Invocateur connu de chaque ennemi de l'état (`Entity.summoner`, `getSummoner` : 15 opérations par lecture ; null ou absent : inconnu,
 * pas d'entrée) : le faisceau tue une invocation avec son invocateur (`BeamEnv.summoners`). Rien à lire avec un seul ennemi.
 */
function summonersOf(enemies: readonly Entity[]): Map<number, number> {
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
function poisonedOf(enemy: SimEnemy, effects: readonly Effect[]): SimEnemy {
	let ticks: number[] | null = null
	for (const effect of effects) {
		if (effect.type !== Effect.POISON || !(effect.value > 0) || !(effect.turns > 0)) continue
		ticks ??= []
		for (let i = 0; i < effect.turns; i++) ticks[i] = (ticks[i] ?? 0) + effect.value
	}
	return ticks === null ? enemy : { ...enemy, poisoned: ticks }
}

/** Identifiants officiels (`Effect.java`) des effets de bouclier que les objets factices ou d'anciennes API ne nomment pas. */
const RAW_ABSOLUTE_SHIELD_ID = 37
const RAW_RELATIVE_SHIELD_ID = 54
const STEAL_ABSOLUTE_SHIELD_ID = 29
const VULNERABILITY_ID = 26
const ABSOLUTE_VULNERABILITY_ID = 27
/** Zone « alliés » du moteur (`Area.TYPE_ALLIES`) : tous les alliés du lanceur, facteur 1, d'où qu'il la lance (`getPowerForCell`). */
const AREA_ALLIES = 15

/**
 * Part de bouclier d'un effet actif (moteur `stats.setStat`) : relatif ou absolu, signe (vulnérabilité : bouclier négatif) ; null pour un
 * autre effet. Bouclier, bouclier brut, bouclier volé (`STEAL_ABSOLUTE_SHIELD`).
 */
function shieldKindOf(type: number): { readonly relative: boolean; readonly sign: number } | null {
	if (type === Effect.ABSOLUTE_SHIELD || type === (Effect.RAW_ABSOLUTE_SHIELD ?? RAW_ABSOLUTE_SHIELD_ID) ||
		type === (Effect.STEAL_ABSOLUTE_SHIELD ?? STEAL_ABSOLUTE_SHIELD_ID)) return { relative: false, sign: 1 }
	if (type === Effect.RELATIVE_SHIELD || type === (Effect.RAW_RELATIVE_SHIELD ?? RAW_RELATIVE_SHIELD_ID)) return { relative: true, sign: 1 }
	if (type === (Effect.ABSOLUTE_VULNERABILITY ?? ABSOLUTE_VULNERABILITY_ID)) return { relative: false, sign: -1 }
	if (type === (Effect.VULNERABILITY ?? VULNERABILITY_ID)) return { relative: true, sign: -1 }
	return null
}

/**
 * Feature de bouclier qu'une puce pose (relance) : relatif ou absolu ; `raw` : brut (`EffectRawAbsoluteShield`, `EffectRawRelativeShield` :
 * sans la résistance du lanceur). Null pour une autre feature (un bouclier volé dépend des dégâts du lancer : pas de relance).
 */
function castKindOf(type: number): { readonly relative: boolean; readonly raw: boolean } | null {
	if (type === Effect.ABSOLUTE_SHIELD) return { relative: false, raw: false }
	if (type === Effect.RELATIVE_SHIELD) return { relative: true, raw: false }
	if (type === (Effect.RAW_ABSOLUTE_SHIELD ?? RAW_ABSOLUTE_SHIELD_ID)) return { relative: false, raw: true }
	if (type === (Effect.RAW_RELATIVE_SHIELD ?? RAW_RELATIVE_SHIELD_ID)) return { relative: true, raw: true }
	return null
}

/** Espérance de `Math.round(low + (high − low) × jet)`, jet uniforme sur [0, 1) (moteur : `Math.round`, la moitié vers le haut). */
function meanRound(low: number, high: number): number {
	if (!(high > low)) return Math.round(low)
	const from = low + 0.5
	const to = high + 0.5
	let sum = 0
	for (let n = Math.floor(from); n < to; n++) sum += n * (Math.min(to, n + 1) - Math.max(from, n))
	return sum / (to - from)
}

/**
 * Facteur de zone d'une puce que l'ennemi lance pour se protéger lui-même (moteur `Attack.getPowerForCell` : 1 − 0,2 × distance au centre) :
 * 1 s'il peut viser sa propre case (portée min 0) ou avec la zone « alliés » ; sinon la case la plus proche que portée et motif permettent
 * et dont la zone le couvre (`areaOffsets`, par distance croissante) ; 0 s'il n'y en a pas.
 */
function selfAreaFactor(chip: Chip): number {
	const { minRange: min, maxRange: max, area, launchType } = infoOf(chip)
	if (!(min > 0) || area === AREA_ALLIES) return 1
	for (const [dx, dy] of areaOffsets(area)) {
		const distance = Math.abs(dx) + Math.abs(dy)
		if (distance >= min && distance <= max && isCellInLaunchPattern(launchType, -dx, -dy)) return areaFactor(distance)
	}
	return 0
}

/**
 * La feature protège-t-elle `target` lancée par un allié à lui (moteur `Attack.filterTarget`) : alliés, le lanceur s'il se protège lui-même
 * (`self`), invocation ou non ? Cibles illisibles (objets factices) : oui.
 */
function protects(feature: Feature, self: boolean, summoned: boolean): boolean {
	const targets = feature.targets
	if (!Number.isInteger(targets)) return true
	return (targets & TARGET_ALLIES) !== 0 && (!self || (targets & TARGET_CASTER) !== 0) &&
		(targets & (summoned ? TARGET_SUMMONS : TARGET_NON_SUMMONS)) !== 0
}

/**
 * Relance de la puce de bouclier `chip` par `caster` sur `target` (fiche 118) : lui-même (`self`, lancée sur sa case ou la plus proche,
 * `selfAreaFactor`) ou un allié à lui (lancée sur la cible, facteur 1). Parts : ses features de bouclier qui l'atteignent (`protects` ; « sur
 * le lanceur », seulement sur lui-même), de durée non nulle, à la valeur espérée du moteur : jet × (1 + résistance du lanceur / 100) (bruts :
 * sans) × facteur de zone × critique (1,3, chance agilité / 1000), arrondi (`meanRound`). Recharge lue `chip.currentCooldownOf(lanceur)`
 * (30 opérations ; absente : 0, prête). Null sans part, si les PT du lanceur (hors de son tour : son total) ne la paient pas, ou si la puce
 * n'a pas été employée : ni son effet sur la cible (`seen`), ni recharge lue > 0 (un ennemi qui porte une puce de bouclier sans la lancer
 * n'est pas supposé la lancer : combat 54940819, aucun bouclier en 63 manches). Features et caractéristiques fixes de la puce : `featuresOf`,
 * `infoOf` (mémoïsées par instance pour le combat).
 */
function shieldCastOf(chip: Chip, caster: Entity, target: Entity, self: boolean, seen: boolean): ShieldCast | null {
	let parts: ShieldPart[] | null = null
	let locked = false
	let summoned: boolean | null = null
	let resistance = 0
	let critical = 0
	let factor = -1
	for (const feature of featuresOf(chip)) {
		const kind = castKindOf(feature.type)
		if (kind === null) continue
		const modifiers = Number.isInteger(feature.modifiers) ? feature.modifiers : 0
		const onCaster = (modifiers & MODIFIER_ON_CASTER) !== 0
		const turns = feature.turns
		summoned ??= target.summoned === true
		if (onCaster ? !self : !protects(feature, self, summoned)) continue
		if (turns === 0 || !Number.isFinite(turns)) continue
		if (parts === null) {
			const tp = caster.tp
			if (Number.isFinite(tp) && !(infoOf(chip).cost <= tp)) return null
			parts = []
			resistance = caster.resistance || 0
			critical = criticalChanceOf(caster.agility || 0)
		}
		if (!onCaster && factor < 0) factor = self ? selfAreaFactor(chip) : 1
		const scale = (kind.raw ? 1 : 1 + resistance / 100) * (onCaster ? 1 : factor)
		if (!(scale > 0)) continue
		const low = feature.minValue * scale
		const high = feature.maxValue * scale
		const value = (1 - critical) * meanRound(low, high) + critical * meanRound(low * CRITICAL_FACTOR, high * CRITICAL_FACTOR)
		if (!(value > 0)) continue
		parts.push({ type: feature.type, relative: kind.relative ? value : 0, absolute: kind.relative ? 0 : value, turns, stacks: (modifiers & MODIFIER_STACKABLE) !== 0 })
		locked ||= (modifiers & MODIFIER_NOT_REPLACEABLE) !== 0
	}
	if (parts === null || parts.length === 0) return null
	const left = typeof chip.currentCooldownOf === "function" ? chip.currentCooldownOf(caster) : 0
	if (!seen && !(left > 0)) return null
	const base = infoOf(chip).cooldown ?? 0
	return {
		item: chip.id, ready: Math.max(1, Number.isFinite(left) ? left : 0), every: base < 0 ? Number.POSITIVE_INFINITY : Number.isFinite(base) ? Math.max(1, base) : 1,
		locked, parts
	}
}

/**
 * Boucliers de l'ennemi `enemy` lus au tour réel pour les tours simulés (fiche 118, `BookEnemyModel.shieldAt`) : valeurs en direct
 * (`absoluteShield`, `relativeShield`, 15 opérations chacune), ses effets de bouclier et de vulnérabilité (`effects`, lus une fois par
 * l'appelant ; tours restants, item), ses puces de bouclier déjà employées qui le protègent (`shieldCastOf`) et, pour un bouclier posé par
 * un autre lanceur encore vivant de `foes` (son bulbe : casque) et de son camp (`sideOf`, fiche 213 : une feature « alliés » ne touche que le
 * camp du lanceur ; en battle royale, seules ses invocations ; camp illisible : tous), la puce de ce lanceur (`Effect.caster`, `Effect.item`
 * en objets). Hypothèse « relance dès que possible » : chacun la relance sur lui dès qu'elle est prête.
 */
export function shieldReadingOf(enemy: Entity, effects: readonly Effect[], foes: ReadonlySet<number>): ShieldReading {
	const read: ShieldEffect[] = []
	const others: Array<{ readonly caster: Entity; readonly chip: Chip }> = []
	for (const effect of effects) {
		const kind = shieldKindOf(effect.type)
		const turns = effect.turns
		if (kind === null || !(effect.value > 0) || !(turns > 0 || turns === -1)) continue
		const value = kind.sign * effect.value
		const item = effect.item as Weapon | Chip | number | null | undefined
		const id = typeof item === "number" ? item : item?.id
		read.push({ type: effect.type, relative: kind.relative ? value : 0, absolute: kind.relative ? 0 : value, turns, item: typeof id === "number" ? id : null })
		const caster = effect.caster
		if (kind.sign < 0 || typeof caster !== "object" || caster === null || caster.id === enemy.id || !foes.has(caster.id)) continue
		if (typeof item !== "object" || item === null || !("cooldown" in item)) continue
		const side = sideOf(caster)
		const own = side === null ? null : sideOf(enemy)
		if (own !== null && own !== side) continue
		if (!others.some((other) => other.caster.id === caster.id && other.chip.id === item.id)) others.push({ caster, chip: item })
	}
	const casts: ShieldCast[] = []
	for (const chip of enemy.chips ?? []) {
		const id = chip.id
		const cast = shieldCastOf(chip, enemy, enemy, true, read.some((effect) => effect.item === id))
		if (cast !== null) casts.push(cast)
	}
	for (const { caster, chip } of others) { const cast = shieldCastOf(chip, caster, enemy, false, true); if (cast !== null) casts.push(cast) }
	return { relative: enemy.relativeShield || 0, absolute: enemy.absoluteShield || 0, effects: read, casts }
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
function friendsOf(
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
	const boosted = catalog.buffs.some((buff) => buff.stat === "strength")
	const summoned = friends.filter(isAllySummon)
	return friends.map((entity) => {
		const bulb = isAllySummon(entity)
		let price = allyPrice
		if (bulb) {
			weights ??= valueWeights(objective)
			const model = rootBulbs.find((own) => own.id === entity.id)?.model ?? bulbModelOfEntity(entity)
			const owner = entity.summoner?.id
			const others = owner === undefined ? [] : summoned.filter((other) => other.id !== entity.id && other.summoner?.id === owner)
			const value = summonValue(bulbWorthOf(model), weights, {
				missing: Math.max(0, me.maxLife - me.life), taken: Math.min(me.life, objective.expectedLoss(danger, rate)), force, boosted, damage: damageAt(force),
				...(others.length > 0 ? { bulbs: others.map((other) => livingBulbOfEntity(other, rootBulbs)) } : {}), enemyLife
			})
			price = entity.life > 0 ? Math.max(0, value.total) / entity.life : 0
		}
		return {
			id: entity.id, cell: entity.cell, summoned: bulb, life: entity.life,
			shield: { relative: entity.relativeShield || 0, absolute: entity.absoluteShield || 0 }, price
		}
	})
}

/**
 * Ce que vaut la vie d'un bulbe de modèle `model` (fiche 132, `BeamEnv.death`, `SimBulb.death`) : ce qu'il vaut encore avec les poids de SON
 * objectif (`lifeWeights`), lu sur son invocateur `summoner` (`bulbLifeValue` : ses PV manquants, sa force et ses dégâts par tour à cette force,
 * les autres bulbes vivants du même invocateur `others`, fiche 133, les PV des ennemis `enemies`), et le risque mesuré d'en mourir sur une case
 * mortelle (`BULB_DEATH_RISK`). Même règle à son vrai tour (je suis le bulbe) et à son tour simulé par son invocateur (je suis l'invocateur).
 * Invocateur mort ou inconnu : rien de lui (il reste le caillou).
 */
function bulbLifeOf(
	model: BulbModel, summoner: Entity | null, objective: BookObjective, enemies: readonly Entity[], others: readonly LivingBulb[]
): LifeValue {
	const owner = summoner !== null && summoner.life > 0 ? summoner : null
	const force = owner === null ? 0 : owner.strength || 0
	const value = bulbLifeValue(bulbWorthOf(model), lifeWeights(objective), {
		missing: owner === null ? 0 : Math.max(0, owner.maxLife - owner.life), force,
		damage: owner === null ? 0 : allyTurnDamage(owner, force, allyTp(owner), owner.agility || 0),
		...(owner !== null && others.length > 0 ? { bulbs: others } : {}), enemyLife: enemies.reduce((sum, enemy) => sum + Math.max(0, enemy.life), 0)
	})
	return { value, risk: BULB_DEATH_RISK }
}

/** Les autres bulbes vivants de l'invocateur du bulbe `me` (fiche 133), tels que ma valeur les lit (`livingBulbOfEntity`) ; aucun sans invocateur. */
function siblingsOf(me: Entity): LivingBulb[] {
	const owner = me.summoner?.id
	if (owner === undefined) return []
	return Fight.getAllies().filter((other) => other.id !== me.id && other.life > 0 && isAllySummon(other) && other.summoner?.id === owner)
		.map((other) => livingBulbOfEntity(other, []))
}

/**
 * Bulbe vivant `entity` tel que la valeur d'un autre bulbe du même invocateur le lit (fiche 133) : le mien, son modèle et ses recharges de
 * l'état (`rootBulbs`) ; sinon son modèle (`bulbModelOfEntity`) et la recharge de sa puce de boost lue sur lui (`currentCooldownOf`, 30
 * opérations), comme `simBulbOf` : 0 ou 1 lue hors de son tour = prête à son prochain tour.
 */
function livingBulbOfEntity(entity: Entity, rootBulbs: readonly SimBulb[]): LivingBulb {
	const own = rootBulbs.find((bulb) => bulb.id === entity.id)
	if (own !== undefined) return livingBulbOf(bulbWorthOf(own.model), own.cooldowns)
	const worth = bulbWorthOf(bulbModelOfEntity(entity))
	const chip = worth.boostAid?.chip
	const left = chip !== undefined && typeof chip.currentCooldownOf === "function" ? chip.currentCooldownOf(entity) : 0
	return { worth, ready: Math.max(0, (Number.isFinite(left) ? left : 0) - 1) }
}

/**
 * Écart à mes entités amies (fiche 308) : perte attendue (`expectedLoss`) des PV que les coups des ennemis qui me visent sur `cell` leur
 * ôteraient (`ThreatMap.collateralAt`, fiche 215 : zone de leurs items, cibles, boucliers, plafond à leurs PV), au prix d'un de leurs PV
 * (`FriendBody.price`, fiche 128, lus par `pricesOf` à la première case qui en a), en points de mon score. Mémoïsée par case. Éclair (cercle 1) :
 * deux entités à 2 cases sont touchées par la case du milieu, à 3 non ; l'écart vient de la zone des items ennemis, sans constante.
 */
function collateralOf(threat: ThreatMap, pricesOf: () => readonly FriendBody[], objective: BookObjective): (cell: Cell) => number {
	const memo = new Map<number, number>()
	let bodies: readonly FriendBody[] | null = null
	return (cell) => {
		let value = memo.get(cell.id)
		if (value === undefined) {
			value = 0
			if (threat.collateralAt(cell) > 0) {
				bodies ??= pricesOf()
				for (const body of bodies) if (body.price > 0) value += body.price * objective.expectedLoss(threat.collateralAt(cell, body.id))
			}
			memo.set(cell.id, value)
		}
		return value
	}
}

/** Poireaux alliés vivants (jamais moi) : PV manquants (0 si le profil interdit le soin), cibles possibles du tour 1. */
function alliesOf(me: Me, allies: readonly Entity[] | undefined, healing: boolean): AllyTarget[] {
	return (allies ?? []).filter((ally) => ally.id !== me.id && ally.life > 0)
		.map((ally) => ({ entity: ally, cell: ally.cell, missing: healing ? Math.max(0, ally.maxLife - ally.life) : 0 }))
}

/**
 * Soutiens de la zone de soutien de ma marche (fiches 126 et 130, `BeamEnv.needy`) : les soins d'allié que le tour 1 sait noter (`allyAidsOf` :
 * puce de soin pur × poireau allié blessé), recharges ignorées comme pour la zone de tir, si mon profil note
 * le soin d'allié (`allyHeal` > 0). Un allié indemne seulement exposé n'y entre plus : aucun bouclier d'allié n'est une option. Les boosts
 * d'allié n'y sont pas : la zone la plus proche porterait la marche d'un tireur vers son allié au lieu de l'ennemi (progrès non pesé par zone).
 */
function needyAids(me: Me, catalog: Catalog, allies: readonly AllyTarget[], weights: LeekProfile["weights"]): AllyAid[] {
	if (allies.length === 0 || weights.allyHeal <= 0) return []
	return allyAidsOf(catalog, allies, { bulb: isAllySummon(me) }, () => true, (_ally, kind) => kind === "heal")
}

/** Aucun ennemi retiré d'une case (fraction de la perte attendue du tour réel, `rateOfEntry`). */
const NO_REMOVED: readonly number[] = []

export interface BeamRun {
	readonly result: BeamResult
	readonly catalog: Catalog
	readonly work: number
	readonly trace: BeamTrace
	readonly ops: { readonly prepare: number; readonly beam: number }
	/** Part du total d'opérations accordée au faisceau (`BOOK_SEARCH_FRACTION`, `BOOK_DUEL_SEARCH_FRACTION` en duel). */
	readonly budgetFraction: number
	/** Case visée d'un item d'éclaboussure lu pour ce couple (case de tir, case ennemie) pendant le faisceau ; null sinon. */
	readonly aimCell: (shot: Cell, enemy: Cell, index: number) => Cell | null
	/** Parts du danger par ennemi de la case connue de `cell` (`ThreatMap.breakdownAt`, zone du boost de PM comprise) : journal. */
	readonly partsAt: (cell: Cell) => readonly EnemyPart[]
	/** Objectif de la recherche (perte attendue de la case finale retenue : journal). */
	readonly objective: BookObjective
}

/** Faisceau du tour, ou null (données absentes ou périmées, budget épuisé d'entrée, aucun ennemi). */
export function planBeam(me: Me, context: TacticalContext, profile: LeekProfile, options: BookOptions = {}): BeamRun | null {
	const { reachable, threat } = context
	const { living, eligible: enemies } = bookTargets(context)
	if (enemies.length < living.length) {
		log(() => `[Book] summons not targeted (never hit me): ${living.filter((enemy) => !enemies.includes(enemy))
			.map((enemy) => `${enemy.name} #${enemy.id}`).join(", ")}`, LOG_CONTEXT.PLANNING)
	}
	// Bornes qui écartent le livre (repli : plan conjoint puis plan B) : une ligne rouge, avec la valeur et la borne. Ennemis visés au tour
	// réel : tous ceux de l'état.
	if (enemies.length > TACTICAL_LIMITS.enemies) {
		logSearchCut("livre", `enemies bound (${enemies.length} > ${TACTICAL_LIMITS.enemies})`, `${cutOperations()} repli=plan conjoint puis plan B`)
		return null
	}
	if (enemies.length > 0 && (reachable?.truncated || threat?.truncated || threat?.inputsTruncated)) {
		logSearchCut("livre", `truncated data (${reachable?.truncated ? "zone atteignable" : threat?.truncated ? "carte de danger" : "données de la carte de danger"})`,
			`${cutOperations()} repli=plan conjoint puis plan B`)
		return null
	}
	// Retours nuls sans plan : la cause est écrite (`[Book] no beam: ...`), le repli (plan conjoint puis plan B) joue. Les données tronquées
	// sont déjà refusées plus haut (ligne rouge) ; restent l'absence, la péremption et l'incohérence des données, et le budget.
	const refuse = (cause: string): null => {
		log(() => `[Book] no beam: ${cause}`, LOG_CONTEXT.PLANNING)
		return null
	}
	if (enemies.length === 0) return refuse("no enemy to target")
	if (!reachable) return refuse("reachable zone missing")
	if (!threat) return refuse("threat map missing")
	if (!reachable.isUpToDate(me.id, me.cell, me.mp, Fight.turn)) return refuse("reachable zone out of date (start cell, MP or turn changed)")
	if (threat.entityId !== me.id) return refuse("threat map of another entity")
	if (threat.turn !== Fight.turn) return refuse("threat map of another turn")
	if (threat.candidateCells !== reachable.size) return refuse(`threat map cells (${threat.candidateCells}) differ from the reachable zone (${reachable.size})`)
	if (!hasExecutionRoom()) return refuse("no room left to execute the plan")

	const order = options.order
	const objective = options.objective ?? objectiveOf(profile.weights, undefined, undefined, order === undefined ? undefined : { kind: order.kind, factor: order.factor })
	// Duel : actif dès que le compteur de duel (`BookStandoff.ts`) le constate.
	const duel: DuelState | null = options.standoff?.active
		? { accept: options.standoff.accept, riskScale: options.standoff.riskScale, beyond: options.standoff.beyond } : null
	const budget = options.budget ?? new BookBudget(options.workLimit, duel === null ? undefined : BOOK_DUEL_SEARCH_FRACTION)
	const opsStart = budget.ops()
	const catalog = catalogFor(me)
	if (catalog.book.items.length > MAX_BOOK_ITEMS) {
		logSearchCut("livre", `book items bound (${catalog.book.items.length} > ${MAX_BOOK_ITEMS})`, `${cutOperations()} repli=plan conjoint puis plan B`)
		return null
	}
	budget.link(catalog.book)
	const tablesStart = catalog.book.tablesBuilt
	// Invocation (`BookSummon.ts`) : seulement avec une puce d'invocation ; sans elle, aucun appel d'API et faisceau inchangé. Bulbe
	// modélisé par les données officielles de la puce (`bulbStats`, `bulbChips`) ; mes bulbes sur le terrain jouent dans l'état simulé.
	const summonChips = catalog.chips.filter(isSummonChip)
	// Objectif des bulbes (profil des bulbes, sinon le mien) : leurs tours simulés et ce que vaut leur vie ; seulement avec une puce d'invocation.
	const bulbObjective = summonChips.length === 0 ? objective : objectiveOf((options.bulbProfile ?? profile).weights)
	const summonOptions: SummonOption[] = []
	const summonNotes: string[] = []
	let rootBulbs: SimBulb[] = []
	let slots = 0
	// Limite du jeu (`Fight.SUMMON_LIMIT`, repli 8) : lue seulement avec une puce d'invocation.
	const limit = summonChips.length > 0 ? summonLimit() : 0
	if (summonChips.length > 0) {
		for (const chip of summonChips) {
			const model = typeof me.summon === "function" ? bulbModelOf(chip, me.level) : null
			if (model !== null) summonOptions.push({ chip, chipIdx: catalog.chipIndex.get(chip)!, model, worth: bulbWorthOf(model) })
			else summonNotes.push(`${chip.name} not modeled (${typeof me.summon !== "function" ? "summon() unavailable" : "bulbStats/bulbChips unavailable"})`)
		}
		// Limite du moteur : invocations vivantes de toute l'équipe (`isAllySummon`) ; seuls mes bulbes (`summoner`) jouent dans le modèle.
		const summons = Fight.getAllies().filter((ally) => isAllySummon(ally) && ally.life > 0)
		slots = limit - summons.length
		// Ce que vaut la vie de chacun (fiche 132), lu une fois sur mon état du tour réel avec les poids des bulbes : son coût de mort simulé.
		const mine = summons.filter((ally) => ally.summoner?.id === me.id).sort((a, b) => b.id - a.id).map((entity) => simBulbOf(entity, bulbModelOfEntity(entity)))
		const living = mine.map((bulb) => livingBulbOf(bulbWorthOf(bulb.model), bulb.cooldowns))
		rootBulbs = mine.map((bulb, i) => ({ ...bulb, death: bulbLifeOf(bulb.model, me, bulbObjective, enemies, living.filter((_, j) => j !== i)) }))
	}
	const rootCells = [...reachable.entries()]
	// Les coffres sont déjà dans la carte de danger du jeu (`ChestDanger.ts` via `EnemyMemory.updateThreatMap`) : `known` garde le
	// danger SANS coffre, le terme de coffre est rajouté à toute case (zone du tour 1 ou case simulée) par `dangerAt`. Les parts par
	// ennemi (`breakdownAt`, sans coffre) servent à retirer du danger un ennemi mort (`BeamEnv.partAt`). La même zone ferme la marche du
	// progrès (`BeamEnv.chestZone`, fiche 127).
	const chests = aliveChests()
	const chestDanger = chestDangerOf(chests, me.maxLife)
	const chestZone = chestZoneOf(chests)
	const known = new Map<number, KnownDanger>()
	for (const entry of rootCells) {
		const danger = threat.dangerAt(entry.cell)
		if (danger === null || !Number.isFinite(danger) || danger < 0) return refuse(`danger of a cell unknown, not finite or negative (${danger})`)
		const cell = entry.cell
		known.set(cell.id, { cell, x: cell.x, y: cell.y, danger: Math.max(0, danger - chestDanger(cell)), parts: threat.breakdownAt(cell), source: threat })
	}
	// Effets de chaque ennemi lus une fois (`getEffects`, 25 opérations) : son poison posé et ses boucliers des tours simulés (fiche 118 :
	// `shieldReadingOf`, relancés par lui ou par un autre ennemi vivant).
	const foeIds = new Set(living.map((enemy) => enemy.id))
	const shieldReadings = new Map<number, ShieldReading>()
	const rootEnemies = enemies.map((enemy) => {
		const effects = enemy.effects ?? []
		shieldReadings.set(enemy.id, shieldReadingOf(enemy, effects, foeIds))
		return poisonedOf({ enemy, cell: enemy.cell, life: enemy.life }, effects)
	})
	const root: SimState = {
		cell: me.cell, life: me.life, tp: me.tp, mp: me.mp, cooldowns: catalog.chips.map(currentCooldownOf),
		buffs: catalog.buffs, shields: catalog.shields, enemies: rootEnemies,
		held: me.weapon === null ? -1 : catalog.book.items.findIndex((item) => item.ref === me.weapon), bulbs: rootBulbs
	}
	// Bouclier de chaque ennemi par tour simulé (`shieldAt`, sans appel au jeu), mémoïsé par (ennemi, tour) ; tour 0 : la valeur lue.
	const shieldsByTurn = new Map<number, Shield[]>()
	const shieldsAt = (enemy: Entity, k: number): Shield => {
		let byTurn = shieldsByTurn.get(enemy.id)
		if (byTurn === undefined) shieldsByTurn.set(enemy.id, byTurn = [])
		let shield = byTurn[k]
		if (shield === undefined) {
			const reading = shieldReadings.get(enemy.id)
			byTurn[k] = shield = reading === undefined ? { relative: enemy.relativeShield || 0, absolute: enemy.absoluteShield || 0 } : shieldAt(reading, k)
		}
		return shield
	}
	const toZone = (cells: ReadonlyArray<{ cell: Cell; cost: number }>): Zone =>
		({ cells, byKey: new Map(cells.map((entry, i) => [entry.cell.x * 4096 + entry.cell.y, i])) })
	const rootZone = toZone(rootCells)
	// Boost de PM prêt : zone et carte de danger à PM + gain, demandées à l'observation (une fois). Indisponibles (tronquées, danger
	// inconnu, plafond d'opérations) : pas de boost de PM au tour 0, le reste du livre est inchangé. Les cases en plus entrent dans
	// `known` (le danger des tours simulés les voit) ; la carte de PM + gain n'a pas le danger des coffres, `dangerAt` l'ajoute.
	const mpGain = context.mpZone === undefined ? 0 : bestReadyBoost({ me, catalog }, root, "mp")?.gain ?? 0
	const boosted = mpGain > 0 ? context.mpZone!(mpGain) : null
	let boostedZone: Zone | null = null
	if (boosted !== null && !boosted.reachable.truncated && !boosted.threat.truncated && !boosted.threat.inputsTruncated) {
		const extra: KnownDanger[] = []
		const entries = [...boosted.reachable.entries()]
		for (const entry of entries) {
			const danger = boosted.threat.dangerAt(entry.cell)
			if (danger === null || !Number.isFinite(danger) || danger < 0) { extra.length = 0; break }
			const cell = entry.cell
			extra.push({ cell, x: cell.x, y: cell.y, danger, parts: boosted.threat.breakdownAt(cell), source: boosted.threat })
		}
		if (extra.length === entries.length) {
			for (const entry of extra) if (!known.has(entry.cell.id)) known.set(entry.cell.id, entry)
			boostedZone = toZone(entries)
		}
	}
	// Caches à clé numérique : identifiants de case < 4096, PM < 128.
	const zones = new Map<number, Zone>()
	const sight = new Map<number, boolean>()
	// Case connue d'une case (elle-même, sinon la plus proche) : danger et parts par ennemi se lisent sur la même entrée mémoïsée.
	const nearestKnown = nearestKnownOf(known)
	// Fiche 114 : aux tours simulés, un ennemi vivant que l'état a déplacé (case ≠ sa case du tour réel) menace par sa capacité depuis sa case
	// simulée (`followedDangerOf`) ; une entrée par (ennemis de l'état, case), que danger, parts, poison, corps et soin lisent tous.
	const realCells = new Map<number, number>()
	for (const enemy of root.enemies) realCells.set(enemy.enemy.id, enemy.cell.id)
	const followers = new WeakMap<readonly SimEnemy[], ((cell: Cell) => KnownDanger | null) | null>()
	const followerOf = (enemies: readonly SimEnemy[]): ((cell: Cell) => KnownDanger | null) | null => {
		let follower = followers.get(enemies)
		if (follower === undefined) {
			const moved: MovedEnemy[] = []
			for (const enemy of enemies) {
				if (!(enemy.life > 0)) continue
				const id = enemy.enemy.id
				const at = enemy.cell
				if (realCells.get(id) !== at.id) moved.push({ id, x: at.x, y: at.y })
			}
			follower = null
			if (moved.length > 0) {
				const memo = new Map<number, KnownDanger | null>()
				follower = (cell) => {
					let entry = memo.get(cell.id)
					if (entry === undefined) {
						const own = known.get(cell.id)
						memo.set(cell.id, entry = followedDangerOf(nearestKnown(cell), moved, own?.x ?? cell.x, own?.y ?? cell.y))
					}
					return entry
				}
			}
			followers.set(enemies, follower)
		}
		return follower
	}
	// Les lectures d'un même état se suivent (`expandTurn`, `nextState`) : son suiveur est gardé jusqu'à l'état suivant.
	let lastEnemies: readonly SimEnemy[] | null = null
	let lastFollower: ((cell: Cell) => KnownDanger | null) | null = null
	const entryAt = (cell: Cell, k: number, enemies: readonly SimEnemy[] | undefined): KnownDanger | null => {
		if (k === 0 || enemies === undefined) return nearestKnown(cell)
		if (enemies !== lastEnemies) { lastEnemies = enemies; lastFollower = followerOf(enemies) }
		return lastFollower === null ? nearestKnown(cell) : lastFollower(cell)
	}
	// Fraction de la perte attendue d'une case (fiche 116) : moyenne des fractions apprises (`lossRateOf`, lue une fois par ennemi) des ennemis de
	// son entrée, sans ceux de `removed`, pondérée par leur part de la carte ; le danger forfaitaire d'un coffre (`chest`) y garde la fraction de
	// l'objectif (`chestRate`). Sans part d'ennemi vivant, aucune : la fraction de l'objectif.
	const lossRateOf = options.lossRateOf
	const enemyRates = new Map<number, number>()
	const chestRate = lossRateOf === undefined ? 0 : objective.expectedLoss(1)
	const rateOfEntry = (entry: KnownDanger | null, removed: readonly number[], chest: number): number | undefined => {
		if (lossRateOf === undefined || entry === null || entry.parts === undefined) return undefined
		let total = 0
		let weighted = 0
		for (const part of entry.parts) {
			if (removed.length > 0 && removed.includes(part.enemyId)) continue
			let rate = enemyRates.get(part.enemyId)
			if (rate === undefined) enemyRates.set(part.enemyId, rate = lossRateOf(part.enemyId))
			total += part.damage
			weighted += part.damage * rate
		}
		return total > 0 ? (weighted + chest * chestRate) / (total + chest) : undefined
	}
	// Soin simulé payé en PT : ennemis de l'état dont le soin attendu prend des PT (`healSpentOf`), PV max lus une fois ; leur part relue à
	// PT réduits, une fois par case connue (`healingPartOf`).
	const healers = new Map<number, number>()
	const spent = new Map<number, readonly HealTp[]>()
	if (options.healOf !== undefined && options.healSpentOf !== undefined) {
		for (const enemy of enemies) {
			const paid = options.healSpentOf(enemy.id)
			const max = paid.some((entry) => entry.less > 0) && options.healOf(enemy.id) > 0 ? enemy.maxLife : Number.NaN
			if (!Number.isFinite(max)) continue
			healers.set(enemy.id, max)
			spent.set(enemy.id, paid)
		}
	}
	// Fiche 210 : corps des ennemis morts (de l'état, ou tués par l'étape) retirés des chemins et de la vue des survivants, relus sur la carte
	// de la case connue (`ThreatMap.withoutBodies`) aux positions du tour réel (le moteur les y bloque) ; mémoïsé par (case connue, morts).
	const bodyAt = new Map<number, BodyRef>()
	for (const enemy of living) { const cell = enemy.cell; bodyAt.set(enemy.id, { id: enemy.id, x: cell.x, y: cell.y }) }
	const freedParts = new Map<KnownDanger, Map<string, FreedParts | null>>()
	// Entrée suivie : sa case connue relue sans les corps, puis ses ennemis déplacés gardent leur capacité (`followedFreedOf`).
	const freedOf = (entry: KnownDanger, ids: readonly number[], key: string): FreedParts | null => {
		let memo = freedParts.get(entry)
		if (memo === undefined) freedParts.set(entry, memo = new Map())
		let found = memo.get(key)
		if (found === undefined) {
			if (entry.known !== undefined) found = followedFreedOf(entry, freedOf(entry.known, ids, key), ids)
			else {
				budget.tick(1)
				const bodies: BodyRef[] = []
				for (const id of ids) { const body = bodyAt.get(id); if (body !== undefined) bodies.push(body) }
				const parts = entry.source!.withoutBodies(entry.cell, bodies)
				found = null
				if (parts !== null) {
					// Danger en plus : parts relues des survivants moins leurs parts de la carte (jamais négatif : une relecture ne baisse pas une part).
					let gain = 0
					for (const part of parts) gain += part.damage
					for (const part of entry.parts ?? []) if (!ids.includes(part.enemyId)) gain -= part.damage
					found = { gain: Math.max(0, gain), parts }
				}
			}
			memo.set(key, found)
		}
		return found
	}
	const freedAt = (cell: Cell, k: number, gone: readonly number[], enemies?: readonly SimEnemy[]): FreedParts | null => {
		const entry = entryAt(cell, k, enemies)
		if (entry === null || entry.source === undefined) return null
		const ids = [...new Set(gone)].sort((a, b) => a - b)
		return freedOf(entry, ids, ids.join(","))
	}
	const healingParts = new Map<number, Map<KnownDanger, HealingPart | null>>()
	const healingAt = (cell: Cell, enemyId: number, k: number, enemies?: readonly SimEnemy[]): HealingPart | null => {
		const entry = entryAt(cell, k, enemies)
		if (entry === null) return null
		let parts = healingParts.get(enemyId)
		if (parts === undefined) healingParts.set(enemyId, parts = new Map())
		let found = parts.get(entry)
		if (found === undefined) {
			budget.tick(1)
			parts.set(entry, found = healingPartOf(entry, enemyId, spent.get(enemyId) ?? []))
		}
		return found
	}
	const trace: BeamTrace = { retreat: profile.allowHiding && me.mp > 0, candidates: [], groups: new Map() }
	const meter: BeamMeter = { candidates: 0, retreat: 0, support: 0, summon: 0, lineOfSight: 0 }
	const lineOfSight = (from: Cell, to: Cell): boolean => {
		const id = from.id * 4096 + to.id
		let seen = sight.get(id)
		if (seen === undefined) { budget.tick(1); meter.lineOfSight++; sight.set(id, seen = Field.lineOfSight(from, to)) }
		return seen
	}
	const aimer = bookAimer(catalog.book, {
		lineOfSight, cellAt: (x, y) => Field.cellFromXY(x, y), kindOf: laserKinds(me), tick: (units) => budget.tick(units)
	})
	// Cases d'invocation et pas du bulbe : une case de la zone du tour (déjà lue) évite l'appel natif ; sinon `Field.cellFromXY`, une
	// fois par case pour tout le faisceau. Déplacements du bulbe (`moveToward` : pas de `advanceTowardMe`) mémoïsés. `known` est indexé
	// par identifiant de case : sa table par coordonnées est bâtie au premier appel, sur les coordonnées rangées dans ses entrées.
	const summonCellsAt = new Map<number, Cell | null>()
	let knownAt: Map<number, Cell> | null = null
	const cellAt = (x: number, y: number): Cell | null => {
		if (knownAt === null) {
			knownAt = new Map()
			for (const entry of known.values()) knownAt.set(entry.x * 4096 + entry.y, entry.cell)
		}
		const zoned = knownAt.get(x * 4096 + y)
		if (zoned !== undefined) return zoned
		const id = (x + 2048) * 4096 + y + 2048
		let cell = summonCellsAt.get(id)
		if (cell === undefined) { budget.tick(1); summonCellsAt.set(id, cell = Field.cellFromXY(x, y)) }
		return cell
	}
	const bulbMoves = new Map<number, Cell>()
	// Boost d'une puce de bulbe sur moi (hors « déjà boosté », jugé sur l'état simulé) ou sur un poireau allié : une fois par puce et allié.
	const BULB_CASTER = { bulb: true }
	const leaderBoosts = new Map<Chip, number>()
	const allyBoosts = new Map<string, number>()
	// Mes dégâts par tour à PT pleins (D̂ de la valeur moyenne d'un bulbe invoqué, `BookSummonValue.ts`) : une fois par force.
	const turnDamages = new Map<number, number>()
	const summon: SummonEnv | null = summonChips.length === 0 ? null : {
		options: summonOptions, slots, rootBulbs: rootBulbs.length, cellAt, weights: valueWeights(objective),
		damageAt: (force: number) => {
			let value = turnDamages.get(force)
			if (value === undefined) { budget.tick(1); turnDamages.set(force, value = allyTurnDamage(me, force, catalog.base.tp, catalog.base.agility)) }
			return value
		},
		world: {
			lineOfSight, tick: (units) => budget.tick(units), objective: bulbObjective,
			move: (from, to, mp) => {
				const id = (from.id * 4096 + to.id) * 128 + mp
				let cell = bulbMoves.get(id)
				if (cell === undefined) { budget.tick(mp); bulbMoves.set(id, cell = advanceToward({ cell: from, mp }, to, cellAt)) }
				return cell
			}
		},
		// Lanceur : un bulbe. Sur moi, mes dégâts prévus ne sont pas encore connus (c'est cette recherche qui les donne) : modèle de contact.
		leaderBoost: (aid: BulbAid) => {
			let value = leaderBoosts.get(aid.chip)
			if (value === undefined) { budget.tick(1); leaderBoosts.set(aid.chip, value = allyBoostGain(me, aid.boosts, BULB_CASTER)) }
			return value
		},
		allyBoost: (ally: AllyTarget, aid: BulbAid) => {
			const id = `${ally.entity.id}:${aid.chip.id}`
			let value = allyBoosts.get(id)
			if (value === undefined) { budget.tick(1); allyBoosts.set(id, value = allyBoostValue(ally.entity, aid.boosts, BULB_CASTER)) }
			return value
		}
	}
	// Mes coups de zone sur mes entités amies (fiche 128) : seulement si un item de zone du livre peut en toucher une. Mêmes entités et prix pour
	// les coups de zone ennemis sur ma case finale qui les toucheraient (fiche 308, `BookOptions.collateral`).
	const fire = friendlyFireOf(catalog.book.items)
	const pricedFriends = (): FriendBody[] => friendsOf(me, objective, catalog, rootBulbs,
		(known.get(me.cell.id)?.danger ?? 0) + chestDanger(me.cell), rateOfEntry(known.get(me.cell.id) ?? null, NO_REMOVED, chestDanger(me.cell)),
		enemies.reduce((sum, enemy) => sum + Math.max(0, enemy.life), 0),
		(force) => summon?.damageAt(force) ?? allyTurnDamage(me, force, catalog.base.tp, catalog.base.agility))
	const bodies = fire.bits === 0 ? [] : pricedFriends()
	const friends = fire.bits !== 0 && (bodies.length > 0 || summon !== null) ? { fire, bodies } : null
	if (bodies.length > 0) {
		log(() => `[Book] friends in my zone shots: ${bodies.map((body) => `#${body.id} ${body.price.toFixed(2)}/HP`).join(", ")}`, LOG_CONTEXT.PLANNING)
	}
	// Prix lus seulement si une case a du collatéral (sans item de zone ennemi qui touche un ami avec moi : aucun).
	const collateral = options.collateral === true ? collateralOf(threat, fire.bits === 0 ? pricedFriends : () => bodies, objective) : null
	const allies = alliesOf(me, options.allies, profile.allowHealing)
	// Zone de soutien de ma marche (fiches 126 et 130) : les soins d'allié que le tour 1 note, si mon profil note le soin d'allié.
	const needy = needyAids(me, catalog, allies, profile.weights)
	// Objectif de soin ou de boost du bulbe (fiche 308) : sa marche vise la zone d'où sa puce atteint l'allié nommé (`walkOf`).
	const orderedAlly = order === undefined || order.chip === null ? undefined : allies.find((ally) => ally.entity.id === order.target)
	const advanceOf = options.advanceOf
	// Je suis un bulbe (fiche 132) : ma vie a un prix, ce que je vaux encore pour mon invocateur ; un tour mortel le paie une fois par enchaînement.
	// Ses autres bulbes vivants passent avant moi (fiche 133).
	const death = isAllySummon(me) ? bulbLifeOf(bulbModelOfEntity(me), me.summoner ?? null, objective, enemies, siblingsOf(me)) : undefined
	const env: BeamEnv = {
		me, catalog, objective, ...(death === undefined ? {} : { death }), budget, meter, rootMpGain: boostedZone === null ? 0 : mpGain,
		mover: options.mover ?? (advanceOf === undefined ? advanceTowardMe : moverByAdvance(advanceOf)),
		// Même hypothèse que `mover` (sans `mover` imposé) : PM dont il avance par tour simulé, lus par le crédit d'un boost sans tir.
		...(options.mover !== undefined || advanceOf === undefined ? {} : { stepsOf: (enemy: Entity) => advanceSteps(advanceOf(enemy.id), enemy.mp) }),
		allowRetreat: profile.allowHiding, duel, deepen: options.deepen, trace, summon,
		zone(state, k, mp) {
			if (k === 0) return mp > me.mp && boostedZone !== null ? boostedZone : rootZone
			const id = (k * 4096 + state.cell.id) * 128 + mp
			let zone = zones.get(id)
			if (zone === undefined) {
				const computed = computeReachableCells({ id: me.id, cell: state.cell }, mp, Fight.turn + k)
				budget.tick(computed.size * 4)
				zones.set(id, zone = toZone([...computed.entries()]))
			}
			return zone
		},
		shieldAt: shieldsAt,
		dangerAt: (cell, k, enemies) => (entryAt(cell, k, enemies)?.danger ?? 0) + chestDanger(cell),
		partAt: (cell, enemyId, k, enemies) => partOf(entryAt(cell, k, enemies), enemyId),
		poisonAt: (cell, k, enemies) => poisonOf(entryAt(cell, k, enemies)),
		partsAt: (cell, k, enemies) => partsOf(entryAt(cell, k, enemies)),
		...(lossRateOf === undefined ? {} : {
			lossRateAt: (cell: Cell, k: number, enemies: readonly SimEnemy[], removed: readonly number[]) => rateOfEntry(entryAt(cell, k, enemies), removed, chestDanger(cell))
		}),
		// Carte faite à la main (tests) : aucune relecture possible, le faisceau ne la demande pas.
		...(threat.rereadsBodies ? { freedAt } : {}),
		lineOfSight,
		aim: aimer.bits,
		enemyHeal: options.healOf ?? (() => 0),
		...(healers.size === 0 ? {} : { healers, healingAt }),
		supportAllowed: (state) => ({ heal: profile.allowHealing && state.life < me.maxLife, shield: profile.allowShielding }),
		allies, ...(needy.length === 0 ? {} : { needy }), ...(chestZone === null ? {} : { chestZone }), ...(friends === null ? {} : { friends }),
		...(collateral === null ? {} : { collateral }),
		...(order === undefined ? {} : {
			order: { kind: order.kind, target: order.target, ...(orderedAlly === undefined || order.chip === null ? {} : { zone: { ally: orderedAlly, chip: order.chip } }) }
		}),
		summoners: summonersOf(enemies)
	}
	if (needy.length > 0) {
		const patients = [...new Set(needy.map((aid) => aid.ally))]
		log(() => `[Book] support walk: ${patients.map((ally) => `${ally.entity.name} #${ally.entity.id} missing ${ally.missing}`).join(", ")}`, LOG_CONTEXT.PLANNING)
	}
	const healed = options.healOf === undefined ? [] : enemies.filter((enemy) => options.healOf!(enemy.id) > 0)
	if (healed.length > 0) {
		// PT moyens que le soin prend à ses tirs (`healSpentOf`), pour un ennemi dont le soin a un coût.
		const tpOf = (id: number): string => {
			const tp = spent.get(id)?.reduce((sum, entry) => sum + entry.less * entry.weight, 0)
			return tp === undefined ? "" : ` for ${tp.toFixed(1)} TP`
		}
		log(() => `[Book] enemy heal per simulated turn: ${healed.map((enemy) => `${enemy.name} #${enemy.id} ${options.healOf!(enemy.id).toFixed(1)}${tpOf(enemy.id)}`).join(", ")}`,
			LOG_CONTEXT.PLANNING)
	}
	const depth = options.depth ?? BEAM_DEPTH
	// Ennemis protégés à l'un des tours de la recherche : `absolu/relatif` à chacun (fiche 118 ; la ligne se compare au journal des tours suivants).
	const shielded = root.enemies.filter((enemy) => {
		const reading = shieldReadings.get(enemy.enemy.id)
		return reading !== undefined && (reading.absolute !== 0 || reading.relative !== 0 || reading.casts.length > 0)
	})
	if (shielded.length > 0) {
		const value = (amount: number): string => Number.isInteger(amount) ? `${amount}` : amount.toFixed(1)
		log(() => `[Book] enemy shields by turn: ${shielded.map(({ enemy }) => `${enemy.name} #${enemy.id} ` +
			Array.from({ length: depth }, (_, k) => { const shield = shieldsAt(enemy, k); return `${value(shield.absolute)}/${value(shield.relative)}` }).join(" > ")).join(", ")}`,
			LOG_CONTEXT.PLANNING)
	}
	const opsPrepared = budget.ops()
	const result = runBeam(env, root, options.width ?? BEAM_WIDTH, depth)
	log(() => `[Book] profile ${objective.name}: depth ${result.depth}, ${result.beam.length} plans, ${budget.work} work units, ` +
		`${catalog.book.tablesBuilt} tables${result.cut ? `, cut: ${result.cut}` : ""}${result.skipped ? `, skipped ${result.skipped}` : ""}` +
		`${duel ? `, duel +${duel.beyond} (accept ${duel.accept}, risk x${duel.riskScale})` : ""}`, LOG_CONTEXT.PLANNING)
	// ` tables <n>` : tables de mon livre construites pendant cette recherche (`tablesBuilt` est cumulé sur le combat ; fiche 118).
	log(() => `[Book] ops: prepare ${opsPrepared - opsStart}, beam ${budget.ops() - opsPrepared} (units are not ops)` +
		`, levels ${result.levels.map((level, i) => `${i + 1}:${level.nodes}n/${level.ops}${level.cut ? "!" : ""}` +
			` (cand ${level.candidates}, retreat ${level.retreat}, support ${level.support}${summon === null ? "" : `, summon ${level.summon}`}, rest ${level.rest}, LoS ${level.lineOfSight})`).join(" ")}` +
		`, tables ${catalog.book.tablesBuilt - tablesStart}`, LOG_CONTEXT.PLANNING)
	// ` beyond <b>` : crédit des bonus encore actifs après le dernier tour simulé, compris dans le total (`BeamNode.beyond`, fiche 123).
	// ` bulb now <v> (boost <b>)` : valeur du bulbe invoqué corrigée par les gains relus de sa protéine (`BeamNode.summoned`, fiche 124) ;
	// ` next summon <n>` : crédit de la prochaine invocation au-delà du dernier tour simulé (`BeamNode.nextSummon`, fiche 124).
	for (const node of result.beam) {
		const bulb = node.summoned !== undefined && node.summoned.planned.length > 0
			? ` bulb now ${node.summoned.value.total.toFixed(1)} (boost ${node.summoned.value.boost.toFixed(1)})` : ""
		log(() => `[Book] beam ${node.score.toFixed(1)}: ${describe(node, catalog.book.items)}${bulb}${node.beyond ? ` beyond ${node.beyond.toFixed(1)}` : ""}` +
			`${node.nextSummon ? ` next summon ${node.nextSummon.toFixed(1)}` : ""}`, LOG_CONTEXT.PLANNING)
	}
	if (summon !== null) log(() => summonLine(summon, limit, summonNotes, root, result, trace, catalog.book.items), LOG_CONTEXT.PLANNING)
	return {
		result, catalog, work: budget.work, trace, ops: { prepare: opsPrepared - opsStart, beam: budget.ops() - opsPrepared }, budgetFraction: budget.fraction,
		aimCell: aimer.cellOf, partsAt: (cell) => partsOf(nearestKnown(cell)), objective
	}
}

/**
 * Danger de la case finale du plan retenu, ennemi par ennemi (relevé de la perte attendue, fiche 116) : part de chaque ennemi (`partsAt`),
 * poireau ou invocation (`Entity.summoned`, classe `Bulb`), puis le danger retenu (`TurnStep.danger` : parts des morts retirées, coffres
 * compris), l'exposition (`TurnOutcome.exposed`, sous mes boucliers) et la perte attendue (`expectedLoss`, à la fraction apprise de la case,
 * `TurnOutcome.rate`, au plus mes PV : `TurnOutcome.lossCap`). Le jeu ne nomme pas l'auteur d'un coup instantané
 * (`EnemyMemory.attributeDamage`) : les dégâts subis par ennemi se relèvent hors ligne, dans `fight.json`.
 */
function dangerByEnemy(step: TurnStep, parts: readonly EnemyPart[], living: readonly Entity[], objective: BookObjective): string {
	const shares = parts.map((part) => {
		const enemy = living.find((entity) => entity.id === part.enemyId)
		const kind = enemy !== undefined && (enemy.summoned === true || isSummon(enemy)) ? "summon" : "leek"
		return `${enemy?.name ?? part.name} #${part.enemyId} ${kind} ${part.damage.toFixed(1)}`
	})
	return `[Book] danger by enemy at ${step.finalCell.id}: ${shares.length === 0 ? "none" : shares.join(", ")}; ` +
		`danger ${step.danger.toFixed(1)}, exposed ${step.outcome.exposed.toFixed(1)}, ` +
		`loss ${(step.outcome.lossCap ?? objective.expectedLoss(step.outcome.exposed, step.outcome.rate)).toFixed(1)}`
}

/**
 * Diagnostic de l'invocation (une ligne par tour, puce d'invocation équipée) : pourquoi elle n'était pas candidate (cooldown, PT,
 * limite de l'équipe, bulbe non modélisé), sinon la meilleure étape candidate du tour 1 et le nombre d'enchaînements du faisceau
 * qui l'ouvrent.
 */
function summonLine(
	summon: SummonEnv, limit: number, notes: readonly string[], root: SimState, result: BeamResult, trace: BeamTrace, items: Catalog["book"]["items"]
): string {
	const parts = [...notes]
	for (const { chip, chipIdx } of summon.options) {
		const cooldown = root.cooldowns[chipIdx]!
		let status: string
		if (cooldown > 0) status = Number.isFinite(cooldown) ? `cooldown ${cooldown}` : "used (once per fight)"
		else if (chip.cost > root.tp) status = `tp ${root.tp} < cost ${chip.cost}`
		else if (summon.slots <= 0) status = `team summons at the limit (${limit})`
		else {
			let best: TurnStep | null = null
			for (const step of trace.candidates) if (step.summon?.chip === chip && (best === null || step.score > best.score)) best = step
			const inBeam = result.beam.filter((node) => node.steps[0]?.summon?.chip === chip).length
			status = best === null ? "no candidate (no valid cell from a refined final cell)"
				: `best candidate ${describe({ state: root, score: best.score, steps: [best], key: "", group: "" }, items)}, in beam ${inBeam}/${result.beam.length}`
		}
		parts.push(`${chip.name}: ${status}`)
	}
	return `[Book] summon: ${parts.join("; ")}; my bulbs ${summon.rootBulbs}, team slots ${summon.slots}`
}

/**
 * Prévision du danger du tour 2 simulé de l'enchaînement retenu (fiche 114), par entité : le module est partagé par le poireau et ses
 * bulbes. Case finale de cette étape, danger que le faisceau lui donne (`TurnStep.danger` : carte, coffres compris, sans la part des
 * ennemis que l'enchaînement tue), ennemis morts dans l'état d'après ce tour 2. Relue au tour suivant de la même entité, puis oubliée ;
 * aucune décision ne la lit.
 */
interface Forecast { readonly turn: number; readonly cell: Cell; readonly danger: number; readonly kills: readonly number[] }
const forecasts = new Map<number, Forecast>()

/** Garde la prévision du tour 2 simulé de `node` pour l'entité `id` ; rien si l'enchaînement n'a qu'un tour. */
function noteForecast(id: number, node: BeamNode): void {
	const second = node.steps[1]
	if (second === undefined) return
	const after = node.steps[2]?.plan.state ?? node.state
	const kills = after.enemies.filter((enemy) => !(enemy.life > 0)).map((enemy) => enemy.enemy.id)
	forecasts.set(id, { turn: Fight.turn, cell: second.finalCell, danger: second.danger, kills })
}

/**
 * Prévision du tour précédent de l'entité `id` relue sur la carte de son tour (`ThreatMap.dangerAt`, coffres compris comme le danger du
 * faisceau) : ligne `[Book] turn-2 forecast`, puis oubliée. Une prévision plus ancienne est oubliée sans ligne ; une carte absente, d'une
 * autre entité ou d'un autre tour, ou une case hors de la carte, n'a pas de valeur réelle.
 */
function checkForecast(id: number, threat: TacticalContext["threat"]): void {
	const forecast = forecasts.get(id)
	if (forecast === undefined) return
	forecasts.delete(id)
	if (forecast.turn !== Fight.turn - 1) return
	log(() => {
		const map = threat !== null && threat !== undefined && threat.entityId === id && threat.turn === Fight.turn ? threat : null
		const actual = map === null ? null : map.dangerAt(forecast.cell)
		const kills = forecast.kills.length === 0 ? "none" : forecast.kills.map((enemy) => `#${enemy}`).join(" ")
		const error = actual === null ? 0 : actual - forecast.danger
		return `[Book] turn-2 forecast of turn ${forecast.turn} at cell ${forecast.cell.id}: predicted ${forecast.danger.toFixed(1)}, ` +
			(map === null ? "actual unknown (no threat map of this turn)" : actual === null ? "actual unknown (cell not on this turn's map)"
				: `actual ${actual.toFixed(1)}, error ${error >= 0 ? "+" : ""}${error.toFixed(1)}`) +
			` (chests in both; enemies the chain kills by then: ${kills})`
	}, LOG_CONTEXT.PLANNING)
}

/**
 * Plan du tour, ou null sans faisceau (données absentes ou périmées, budget, aucun ennemi) ou si tous ses plans sont écartés par le
 * contrôle du laser : l'appelant a alors un repli. Un tour 1 vide (rester sur place, ne rien dépenser) est le verdict du score : il est rendu.
 * Le plan rendu laisse les dégâts prévus de ses tours simulés suivants (`notePlannedDamage`) : la valeur d'un boost lancé sur moi ce tour
 * par mes bulbes les lit (`AllySupport.ts`). Pour l'entité qui joue (`Fight.me`), la prévision du danger de son tour 2 simulé est relue au
 * tour suivant (`checkForecast`) ; un plan calculé pour une autre entité n'en lit ni n'en garde.
 */
export function planWithBook(me: Me, context: TacticalContext, profile: LeekProfile, options: BookOptions = {}): TacticalPlan | null {
	const own = me.id === Fight.me?.id
	if (own) checkForecast(me.id, context.threat)
	const run = planBeam(me, context, profile, options)
	if (run === null || run.result.best === null) return null
	const { catalog } = run
	const result = run.result
	const { living, eligible: enemies } = bookTargets(context)
	// Le faisceau est classé du meilleur au moins bon : un plan laser écarté (`laserChecked`) cède au plan SUIVANT du faisceau, pas à un
	// autre planificateur. Les nœuds d'un même premier tour donnent le même plan : jugé une fois.
	const refused = new Set<string>()
	for (const [rank, node] of result.beam.entries()) {
		const first = node.steps[0]!
		if (refused.has(first.key)) continue
		const later = laterOf(catalog, node.steps)
		const plan = laserChecked(me, toPlan(me, catalog, first, enemies, result.depth, result.cut, node.score, later, run.aimCell))
		if (plan === null) { refused.add(first.key); continue }
		if (rank === 0) log(() => unchosen(node, result.beam, run.trace, catalog.book.items, me.mp), LOG_CONTEXT.PLANNING)
		log(() => `[Book] chosen${rank > 0 ? ` (beam rank ${rank + 1}, laser plans refused before)` : ""}: ${describe({ ...node, steps: [first] }, catalog.book.items)}`, LOG_CONTEXT.PLANNING,
			{ essential: true })
		log(() => dangerByEnemy(first, run.partsAt(first.finalCell), living, run.objective), LOG_CONTEXT.PLANNING)
		if (own) noteForecast(me.id, node)
		notePlannedDamage(me.id, later.planned)
		return plan
	}
	return null
}

/**
 * Laser : le faisceau ne simule pas la ligne. Le plan est écarté (`planWithBook` prend alors le plan suivant du faisceau) si la ligne
 * touche un coffre, ou si les alliés touchés coûtent plus que les ennemis ne rapportent ; sinon il note les alliés acceptés
 * pour la revérification avant tir. Pas d'optimisation de la visée dans le livre. Une suite (`followUp`) qui tire au laser est
 * écartée comme un plan à deux armes avec laser : sa ligne n'est pas vérifiée (sa cible peut changer à l'exécution).
 */
function laserChecked(me: Me, plan: TacticalPlan): TacticalPlan | null {
	const segments = weaponSegmentsOf(plan)
	// Plan à deux armes dont l'une est un laser : la ligne n'est vérifiée que pour une arme, le plan est écarté (il cède au plan suivant du faisceau).
	if (segments.length > 1 && segments.some((segment) => isLaser(segment.weapon))) {
		log(() => "[Book] multi-weapon plan with a laser: fallback", LOG_CONTEXT.PLANNING)
		return null
	}
	if (plan.followUp !== undefined && plan.followUp.weaponSegments.some((segment) => isLaser(segment.weapon))) {
		log(() => "[Book] follow-up with a laser: fallback", LOG_CONTEXT.PLANNING)
		return null
	}
	if (plan.weapon === null || plan.weaponShots === 0 || !isLaser(plan.weapon)) return plan
	const hits = laserHitsFrom(me, plan.shotCell, plan.target.cell, plan.weapon)
	const item = toCandidate(plan.weapon, false, me.strength)
	const balance = item === null ? 0 : laserBalance(hits, plan.weaponShots, (entity) => netDamage(item, entity), plan.target)
	// Dégâts de la cible du laser seulement : ceux de la suite ne compensent pas les alliés touchés par la ligne.
	if (hits.chests.length > 0 || plan.usefulDamage - (plan.followUp?.usefulDamage ?? 0) + balance <= 0) {
		log(() => `[Book] laser line ${hits.chests.length > 0 ? "hits a chest" : `costs more on allies (balance ${balance})`}: fallback`,
			LOG_CONTEXT.PLANNING)
		return null
	}
	return { ...plan, laserAllies: hits.allies.map((ally) => ally.id) }
}

/**
 * Diagnostic : le meilleur plan du tour 1 NON retenu qui inflige plus que le plan choisi (tour 1 du nœud `node`), son danger final et
 * pourquoi il n'a pas été retenu : létal avec la limite appliquée (pas de case de repli moins dangereuse à portée de PM, groupe hors des
 * `REFINE_KEEP` meilleurs donc sans repli essayé), ou les totaux d'enchaînement (le choix se fait sur eux, pas sur le score d'étape) :
 * celui du meilleur nœud du faisceau que le plan écarté ouvre, sinon son score d'étape, plan non gardé au faisceau.
 */
export function unchosen(node: BeamNode, beam: readonly BeamNode[], trace: BeamTrace, items: Catalog["book"]["items"], mp: number): string {
	const chosen = node.steps[0]!
	let alt: TurnStep | null = null
	for (const step of trace.candidates) {
		if (step.key === chosen.key || !(step.outcome.damage > chosen.outcome.damage + 1e-9)) continue
		if (alt === null || step.outcome.damage > alt.outcome.damage || (step.outcome.damage === alt.outcome.damage && step.score > alt.score)) alt = step
	}
	if (alt === null) return "[Book] unchosen with more damage: none"
	const record = trace.groups.get(alt.group)
	const key = alt.key
	const opened = beam.find((other) => other.steps[0]?.key === key)
	const total = node.score.toFixed(1)
	const reason = alt.lethal
		? `lethal (danger ${alt.danger.toFixed(1)} >= limit ${alt.limit.toFixed(1)})` + (record === undefined
			? `; group outside the ${REFINE_KEEP} best: no retreat tried`
			: !trace.retreat ? "; retreat disabled (no MP or hiding not allowed)"
			: record.retreat === null ? `; no cell with a lower danger within ${mp} MP (farthest reached: ${record.reachedMp} MP)` : "")
		: (chosen.outcome.won ? "the chosen turn wins the fight; " : "") + (opened === undefined
			? `not kept in the beam (step score ${alt.score.toFixed(1)}; chosen: step score ${chosen.score.toFixed(1)}, chain total ${total})`
			: `chain total ${opened.score.toFixed(1)} ${opened.score < node.score ? "<" : "vs"} ${total}`)
	return `[Book] unchosen with more damage: ${describe({ state: chosen.plan.state, score: alt.score, steps: [alt], key: "", group: "" }, items)} reason: ${reason}`
}

/**
 * Tours simulés après le tour 1 du meilleur enchaînement : leur nombre, la première arme qu'ils utilisent (suite comprise) et, pour
 * chacun, ses dégâts prévus (suite comprise), sa force (base, boosts actifs dont ceux de mes bulbes simulés, boosts lancés) et les
 * caractéristiques que je m'y booste moi-même (`own` : mes boosts lancés à ce tour ou avant, durée le tour du lancer compris, fiche 308), ses
 * PT (`tp` : début de tour + boost de PT lancé) et les boosts que je m'y lance (`cast` : caractéristique, coût en PT ; fiche 311) :
 * `TacticalPlan.later`.
 */
function laterOf(catalog: Catalog, steps: readonly TurnStep[]): NonNullable<TacticalPlan["later"]> {
	const items = catalog.book.items
	const planned = steps.slice(1).map((step, i) => {
		let strength = catalog.base.strength
		for (const buff of step.plan.state.buffs) if (buff.stat === "strength") strength += buff.value
		for (const buff of step.plan.variant.buffs) if (buff.stat === "strength") strength += buff.value
		const own = new Set<Buff["stat"]>()
		for (let j = 0; j <= i + 1; j++) for (const boost of steps[j]!.boosts) if (boost.turns > i + 1 - j) own.add(boost.stat)
		const cast = step.boosts.map((boost) => ({ stat: boost.stat, cost: boost.cost }))
		return {
			damage: step.outcome.damage, strength, tp: step.plan.state.tp + step.tpGain,
			...(own.size === 0 ? {} : { own: [...own] }), ...(cast.length === 0 ? {} : { cast })
		}
	})
	for (const step of steps.slice(1)) {
		const index = [...step.combo.items, ...(step.follow?.combo.items ?? [])].find((i) => items[i]!.isWeapon)
		if (index !== undefined) return { turns: steps.length - 1, weapon: items[index]!.ref as Weapon, planned }
	}
	return { turns: steps.length - 1, weapon: null, planned }
}

/** Segments d'arme d'un combo : les indices d'arme consécutifs (l'ordre du combo est l'ordre joué). */
function segmentsOf(items: Catalog["book"]["items"], combo: TurnStep["combo"]): WeaponSegment[] {
	const segments: WeaponSegment[] = []
	let previous = -1
	for (const i of combo.items) {
		if (!items[i]!.isWeapon) continue
		if (i === previous) segments[segments.length - 1] = { weapon: segments[segments.length - 1]!.weapon, shots: segments[segments.length - 1]!.shots + 1 }
		else segments.push({ weapon: items[i]!.ref as Weapon, shots: 1 })
		previous = i
	}
	return segments
}

/**
 * Plan du tour 1 d'un enchaînement. `enemies` : tous les ennemis de l'état (`state`, contrôle de l'exécution) ; cible d'un plan sans tir :
 * l'ennemi le plus proche.
 */
function toPlan(me: Me, catalog: Catalog, step: TurnStep, enemies: Entity[], depth: number, cut: string | null, score: number,
	later: NonNullable<TacticalPlan["later"]>, aimCell: BeamRun["aimCell"]): TacticalPlan {
	const items = catalog.book.items
	const segments = segmentsOf(items, step.combo)
	const nearest = [...enemies].sort((a, b) => me.distance(a) - me.distance(b))[0]!
	// Puce de zone visée sur une case voisine de la cible : la case retenue par le faisceau pour ce couple (case de tir, case ennemie).
	const chipsOn = (combo: TurnStep["combo"], target: Cell): { chips: Chip[]; aims: Array<Cell | null> | undefined } => {
		const chipItems = combo.items.filter((i) => !items[i]!.isWeapon)
		const aims = chipItems.map((i) => items[i]!.splash !== undefined ? aimCell(step.shotCell, target, i) : null)
		return { chips: chipItems.map((i) => items[i]!.ref as Chip), aims: aims.some((cell) => cell !== null) ? aims : undefined }
	}
	const own = step.target === null ? { chips: step.combo.items.filter((i) => !items[i]!.isWeapon).map((i) => items[i]!.ref as Chip), aims: undefined }
		: chipsOn(step.combo, step.target.cell)
	// Suite (cible achevée, puis un 2e ennemi depuis la même case) : ses puces, leurs cases visées et ses segments d'arme.
	const follow = step.follow === null ? null : { ...chipsOn(step.follow.combo, step.follow.target.cell), segments: segmentsOf(items, step.follow.combo) }
	const boostChips = step.boosts.filter((boost) => boost.stat !== "mp").map((boost) => boost.chip)
	const mpBoost = step.boosts.find((boost) => boost.stat === "mp")
	return {
		target: step.target?.enemy ?? nearest, shotCell: step.shotCell, destination: step.finalCell,
		beforeMp: step.beforeMp, afterMp: step.afterMp,
		weapon: segments[0]?.weapon ?? null, weaponShots: step.combo.weaponShots, weaponSegments: segments.length > 1 ? segments : undefined,
		chips: own.chips, chipAims: own.aims,
		followUp: step.follow === null || follow === null ? undefined : {
			target: step.follow.target.enemy, chips: follow.chips, chipAims: follow.aims, weaponSegments: follow.segments, usefulDamage: step.follow.damage
		},
		protection: step.supports.map((support) => support.chip),
		allySupports: step.allyAid === null ? undefined : [{ chip: step.allyAid.chip, ally: step.allyAid.ally.entity, kind: step.allyAid.kind }],
		boost: boostChips.length > 0 ? { chips: boostChips, tpGain: step.tpGain } : undefined,
		mpBoost: mpBoost === undefined ? undefined : { chip: mpBoost.chip, gain: mpBoost.gain },
		summon: step.summon === null ? undefined : { chip: step.summon.chip, cell: step.summon.cell },
		tpUsed: step.tpUsed, usefulDamage: step.outcome.damage, danger: step.danger, score,
		searchStatus: `book beam depth ${depth}${cut ? `; cut: ${cut}` : ""}`, later,
		state: { turn: Fight.turn, enemies: enemies.map((enemy) => ({ enemy, cell: enemy.cell })) }
	}
}
