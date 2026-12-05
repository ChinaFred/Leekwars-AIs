// @version:5.8
// file version: 57
import { chestDangerOf, ChestView } from "./ChestDanger.js"
import { assessStance, describeEnemyTurn, EnemyStanceReport, keepDistanceRate, manhattan } from "./EnemyBehavior.js"
import { EnemyHit, EnemyProfile, healFraction, lossFraction } from "./EnemyProfile.js"
import { EntityProfile } from "./EntityProfile.js"
import { computeReachableCells, ReachableCells } from "./ReachableCells.js"
import { leapOf, pullOf } from "./Movement.js"
import { sideOf } from "./Targets.js"
import { featuresOf, infoOf, multipliesTargets, selfBoostOf, threatens } from "./ShotPlan.js"
import {
	buildTargetZone, buildThreatMap, CountedEntity, GeometricShotCells, ThreatBody, ThreatEnemy, ThreatMap, ThreatMapOptions
} from "./ThreatMap.js"
import { EnemyHeal, EnemySteal, HealChip, enemyStealOf, healChipsOf, meanHealOf, packetAt } from "./HealModel.js"
import {
	exposureOf, idOf, isChipItem, isCompatible, isNewEffect, Item, oldTicks, PoisonMark, poisonsOn, resolveItem
} from "./HitAttribution.js"
import {
	bodiesOf, countedOf, Departure, departureOf, livingCount, nextTurnStats, NO_DEPARTED, readyNextTurn, readyPhaseOf, sightKeyOf, totalMp, totalTp
} from "./ThreatInputs.js"
import { EffectChips, effectChipsOf } from "./StatEffects.js"

/**
 * Mémoire des ennemis (`EnemyMemory`) et point d'entrée de ses modules (fiche 216) : soin attendu `HealModel.ts` ; attribution des
 * coups et des pertes `HitAttribution.ts` ; entrées de la carte de danger lues sur les entités `ThreatInputs.ts`. Aucun de ces
 * modules n'importe ce fichier (pas de cycle).
 */
export { healChipsOf, meanHealOf, packetAt, phaseHealOf } from "./HealModel.js"
export type { EnemyHeal, EnemySteal, HealChip, HealPacket } from "./HealModel.js"
export { CRITICAL_FACTOR, DAMAGE_TOLERANCE } from "./HitAttribution.js"
export { nextTurnStats } from "./ThreatInputs.js"
export type { NextTurnStats } from "./ThreatInputs.js"

/**
 * Valeur de `aliveEnemies` pour `EnemyMemory.update` quand une perte de PV ne doit JAMAIS être imputée à l'entité
 * observée (un coffre) : elle reste journalisée « ambiguous », comme avec plusieurs ennemis vivants.
 */
export const NEVER_ATTRIBUTE_DAMAGE = Number.POSITIVE_INFINITY

export interface EnemyUpdate {
	/** Noms des armes/puces vues pour la première fois pendant cet appel. */
	newItems: string[]
	/** Dernier coup journalisé pendant cet appel (null si aucun). */
	hit: EnemyHit | null
	/** Devenu suspect pendant cet appel (`EnemyProfile.suspectedHit`). */
	suspected: boolean
}

export type EntitySide = "me" | "ally" | "enemy"

/** Résumé d'un calcul de cases atteignables (pour le journal). */
export interface ReachableUpdate {
	entityId: number
	name: string
	side: EntitySide
	/** PM utilisés pour le calcul. */
	mp: number
	/** Nombre de cases atteignables (case de départ incluse). */
	size: number
	truncated: boolean
	/** false si le résultat du même tour (même case, mêmes PM) a été réutilisé. */
	recomputed: boolean
}

/** Bilan de la phase adverse (`EnemyMemory.observeLosses`, journal). */
export interface LossObservation {
	/** PV perdus depuis la fin de mon tour, sans les ticks de mes poisons d'avant (plancher 0). */
	readonly lost: number
	/**
	 * Soins reçus que mon module lit (fiche 221), rendus à la perte partagée entre les ennemis : celui de mes bulbes sur moi (`afterBulbTurn`) et
	 * les ticks de mes soins sur la durée posés avant la fin de mon tour, si mes PV ne sont pas pleins. Parts : max(0, perte nette + `healed`).
	 */
	readonly healed: number
	/** Ticks de mes poisons d'avant (posés avant la fin de mon tour), retirés de `lost`. */
	readonly oldPoison: number
	/** Ennemis vivants annoncés sur ma case finale : exposition annoncée et part des PV perdus qui leur est rendue. */
	readonly enemies: ReadonlyArray<{ readonly id: number; readonly name: string; readonly announced: number; readonly share: number }>
}

/** Résumé du calcul de la carte de danger (pour le journal). */
export interface ThreatUpdate {
	/** Cases évaluées. */
	size: number
	/** Cases que je pouvais atteindre. */
	candidateCells: number
	maxDanger: number
	minDanger: number
	/** Case la plus sûre (la moins coûteuse en PM parmi les plus sûres) ; null si la carte est vide. */
	safestCell: Cell | null
	/** Ennemis avec au moins un item offensif exploitable. */
	enemies: number
	truncated: boolean
	pairsEvaluated: number
	lineOfSightCalls: number
}

/** Soin d'un ennemi gardé par `EnemyMemory` : nombre de puces connues et PT du calcul, ses puces de soin. */
interface HealMemo { readonly chips: number; readonly tp: number; readonly list: readonly HealChip[] }

/**
 * Mémoire de l'adversaire : collecte de données uniquement, aucune décision tactique.
 * Les dégâts instantanés (arme, caillou, foudre) n'apparaissent pas dans les effets : l'attribution
 * des coups est une heuristique (voir docs/strategies.md, « Mémoire de l'adversaire »).
 */
export class EnemyMemory {
	private readonly profiles = new Map<number, EnemyProfile>()
	/** Profils de moi et de mes alliés vivants (une entrée par entité, retirée à la mort). */
	private readonly friendlyProfiles = new Map<number, EntityProfile>()
	private lastLife: number | null = null
	private lastLifeTurn = 0
	/** Carte de danger de mon poireau pour le tour courant (remplacée à chaque tour). */
	private threatMap: ThreatMap | null = null
	/** Entrées ennemies de `threatMap` (même tour), gardées pour `computeTargetZone` ; null sans carte. */
	private threatInputs: readonly ThreatEnemy[] | null = null
	/** Corps de mes alliés de `threatMap` (`ThreatMapOptions.bodies`), repris par `threatMapFor` (mêmes positions). */
	private threatBodies: readonly ThreatBody[] = []
	/** Entités comptées par un item multiplié de `threatMap` (`ThreatMapOptions.others`), reprises par `threatMapFor` ; absentes : aucun. */
	private threatOthers: readonly CountedEntity[] | undefined = undefined
	/**
	 * Cartes de danger de mes ALLIÉS, par id (`updateAllyContext` : tour d'un bulbe dans le module de son invocateur) : rangées dans
	 * leur entrée, jamais à la place de la mienne ; retirées à leur mort.
	 */
	private readonly allyThreatMaps = new Map<number, ThreatMap>()
	/** Lignes de vue (case de tir, case visée) déjà demandées, valables tant que `sightKey` ne change pas (`sightProvider`). */
	private readonly sightCache = new Map<number, boolean>()
	/** Lignes de vue redemandées sans le corps du tireur, par ennemi (`GeometricShotCells.visible`) : même péremption que `sightCache`. */
	private readonly shooterSightCache = new Map<number | string, Map<number, boolean>>()
	private sightKey: string | null = null
	/** Clé de vue de `threatMap` (`sightKeyOf`), reprise par `threatMapFor` et `computeTargetZone` (mêmes positions). */
	private threatSightKey = ""
	/**
	 * Puces de soin par ennemi (`healOf`), avec le nombre de puces connues et les PT du calcul : relues à chaque recherche du livre, elles ne
	 * changent que si `knownChips` grandit (`observeChip`) ou si ses PT changent ; sagesse et puces sont fixes.
	 */
	private readonly heals = new Map<number, HealMemo>()
	/** Soin attendu d'un bulbe ennemi sur son invocateur (`ownerHealOf`, fiche 142), même mémo que `heals`. */
	private readonly ownerHeals = new Map<number, { chips: number; tp: number; heal: number }>()
	/** Lecture des puces d'effet (`effectChipsOf`, fiche 143) : items connus lus, et s'ils en portent une. */
	private readonly effectScans = new Map<number, { chips: number; weapons: number; mine: boolean; any: boolean }>()
	/** PT du prochain tour de chaque ennemi (`nextTurnStats`), lus à la dernière carte de danger (`enemyInputs`) ; absents : inconnus. */
	private readonly nextTp = new Map<number, number>()
	/** Poisons sur moi à la fin de mon dernier tour (`endMyTurn`) : leurs ticks au début du suivant ne sont pas des coups de la phase. */
	private poisonsAtEnd: readonly PoisonMark[] = []
	/** Soins sur la durée sur moi à la fin de mon dernier tour (`endMyTurn`, fiche 221) : la somme de leurs ticks, rendue par `observeLosses`. */
	private healTicksAtEnd = 0
	/** Mes PV à la fin du tour de mon dernier bulbe de la manche `turn` (`afterBulbTurn`, fiche 221) ; null : aucun. */
	private afterBulbs: { readonly turn: number; readonly life: number } | null = null
	/** Ennemi dont l'arme tenue explique ma perte de ce tour (`explainLoss`, fiche 157), relu par `suspect` ; null : aucun. */
	private lossExplainer: { readonly turn: number; readonly id: number } | null = null

	has(enemyId: number): boolean {
		return this.profiles.has(enemyId)
	}

	/** Premier contact : instantané de l'ennemi (sans effet si déjà connu). */
	identify(entity: Entity, turn: number): EnemyProfile {
		const existing = this.profiles.get(entity.id)
		if (existing !== undefined) {
			return existing
		}
		const profile = new EnemyProfile(entity, turn)
		this.profiles.set(entity.id, profile)
		return profile
	}

	/**
	 * À appeler au début de MON tour, avant de planifier. `aliveEnemies` > 1 (ou `NEVER_ATTRIBUTE_DAMAGE`) empêche
	 * d'attribuer une perte de PV à un ennemi précis (elle est alors journalisée « ambiguous »).
	 */
	update(entity: Entity, me: Me, turn: number, aliveEnemies = 1): EnemyUpdate | null {
		const profile = this.profiles.get(entity.id)
		if (profile === undefined) {
			return null
		}
		const result: EnemyUpdate = { newItems: [], hit: null, suspected: false }

		profile.advanceTo(turn)
		// Distance au début de mon tour : mon tour le presse-t-il (`endMyTurn`, fiche 217) ?
		profile.atMyStart = entity.cell && me.cell ? { turn, distance: manhattan(entity.cell, me.cell) } : null

		const weapon = entity.weapon ?? null
		if (weapon !== null) {
			const changed = profile.equippedWeapon?.id !== weapon.id
			if (profile.observeWeapon(weapon, turn, changed)) {
				result.newItems.push(weapon.name)
			}
		}
		profile.equippedWeapon = weapon

		// Usages détectés d'abord (sans toucher aux cooldowns), pour que les candidats de l'inférence
		// de dégâts soient jugés sur les cooldowns d'avant cet appel.
		const uses = this.collectUses(profile, entity, me, turn)
		result.hit = this.attributeDamage(profile, entity, me, turn, aliveEnemies)
		result.suspected = this.suspect(profile, entity, me, turn, aliveEnemies)

		this.recordEnemyTurn(profile, entity, uses, result.hit, turn, aliveEnemies)

		for (const item of uses) {
			if (isChipItem(item)) {
				if (profile.observeChip(item, turn)) {
					result.newItems.push(item.name)
				}
				profile.startCooldown(item)
			} else if (profile.observeWeapon(item, turn, true)) {
				result.newItems.push(item.name)
			}
		}
		this.observeHeal(profile, entity, turn)
		return result
	}

	/**
	 * Fiche 149 : ce que l'ennemi a fait du paquet de soin attendu à la fin de mon tour précédent (`healAnnounced`, consommé). Une puce de soin
	 * à recharge (≥ 1) lancée pendant sa phase a encore toute sa recharge (`currentCooldownOf`, 30 opérations ; sinon la recharge suivie par la
	 * mémoire) ; une puce sans recharge ne se voit pas, elle n'entre ni dans l'attendu ni dans le repéré. Repéré : soin de ses puces lancées,
	 * plafonné aux PV manquants annoncés, plus leur vitalité. Une phase compte si un paquet était attendu ou repéré (`EnemyProfile.healFraction`).
	 */
	private observeHeal(profile: EnemyProfile, entity: Entity, turn: number): void {
		const announced = profile.healAnnounced
		if (announced === null || announced.turn >= turn) return
		profile.healAnnounced = null
		if (!(entity.life > 0)) return
		let heal = 0
		let vitality = 0
		for (const entry of this.healMemo(entity.id, profile).list) {
			if (!(entry.cooldown >= 1)) continue
			const left = typeof entry.chip.currentCooldownOf === "function" ? entry.chip.currentCooldownOf(entity) : profile.getCooldown(entry.chip)
			if (left !== entry.cooldown) continue
			heal += entry.heal
			vitality += entry.vitality
		}
		const cast = Math.min(heal, announced.missing) + vitality
		if (!(announced.expected > 0) && !(cast > 0)) return
		profile.healPhases++
		profile.healExpected += announced.expected
		profile.healCast += cast
	}

	/**
	 * À appeler à la fin de MON tour : référence de PV pour mesurer ce que l'ennemi m'inflige ensuite, et photographie
	 * (case, PV) des ennemis vivants donnés pour mesurer ce qu'ils font à leur tour (`recordEnemyTurn`). Annonce de la phase adverse (fiche
	 * 116, relue par `observeLosses`) : pour chacun, mon exposition à ses coups sur ma case finale, sa part de la carte de danger du tour
	 * (`breakdownAt`) sous mes boucliers de fin de tour (`exposureOf`), 0 sans part ou sans carte du tour ; mes poisons en cours et mes soins sur la
	 * durée (fiche 221 : un effet de soin gardé sur moi est périodique, `EffectHeal.applyStartTurn` : un tick de sa valeur au début de mon tour). Mon tour
	 * le presse (fiche 217) si je finis plus près de lui qu'au début de mon tour (`update`) et sur une case où il a une part de la carte.
	 */
	endMyTurn(me: Me, turn: number, enemies: readonly Entity[] = []): void {
		this.lastLife = me.life
		this.lastLifeTurn = turn
		this.poisonsAtEnd = poisonsOn(me)
		let ticks = 0
		for (const effect of me.effects ?? []) if (effect.type === Effect.HEAL) ticks += effect.value
		this.healTicksAtEnd = ticks
		const map = this.threatMap
		const parts = map !== null && map.turn === turn && map.entityId === me.id ? map.breakdownAt(me.cell) : []
		const absolute = me.absoluteShield || 0
		const relative = Math.min(100, me.relativeShield || 0)
		for (const enemy of enemies) {
			const profile = this.profiles.get(enemy.id)
			if (profile !== undefined) {
				const cell = { x: enemy.cell.x, y: enemy.cell.y }
				const myCell = { x: me.cell.x, y: me.cell.y }
				const part = parts.find((threat) => threat.enemyId === enemy.id)
				const start = profile.atMyStart
				const pressed = part !== undefined && start !== null && start.turn === turn && manhattan(cell, myCell) < start.distance
				profile.afterMyTurn = { turn, cell, life: enemy.life, myCell, ...(pressed ? { pressed } : {}) }
				profile.announced = part === undefined ? 0 : exposureOf(part, absolute, relative)
				profile.announcedTurn = turn
				profile.healAnnounced = this.healAnnounce(enemy, profile, turn)
			}
		}
	}

	/**
	 * Paquet de soin attendu à la phase de l'ennemi qui suit mon tour (fiche 149, relu par `observeHeal`) : `packetAt` sur ses puces prêtes, PV
	 * manquants à la fin de mon tour ; seules ses puces à recharge (≥ 1) comptent, les seules dont un lancer se repère. Null sans puce de soin.
	 */
	private healAnnounce(enemy: Entity, profile: EnemyProfile, turn: number): EnemyProfile["healAnnounced"] {
		const heal = this.healOf(enemy)
		if (heal === null) return null
		const missing = Math.max(0, enemy.maxLife - enemy.life)
		const packet = packetAt(heal, heal.ready, 0, missing > 0)
		let total = 0
		let vitality = 0
		heal.chips.forEach((entry, i) => {
			if ((packet.cast & (1 << i)) === 0 || !(entry.cooldown >= 1)) return
			total += entry.heal
			vitality += entry.vitality
		})
		return { turn, expected: Math.min(total, missing) + vitality, missing }
	}

	/**
	 * Fin du tour d'un de mes bulbes (fiche 221, `BulbTurn.playBulbTurn`) : il joue juste après moi, dans mon module (`owner` : moi). Mes PV
	 * notés si mon tour de la manche `turn` est clos : leur hausse depuis ma fin de tour est le soin de mes bulbes, relu par `observeLosses`.
	 */
	afterBulbTurn(owner: Pick<Entity, "life">, turn: number): void {
		if (this.lastLife !== null && this.lastLifeTurn === turn) this.afterBulbs = { turn, life: owner.life }
	}

	/**
	 * Au début de MON tour (fiche 116) : PV perdus pendant la phase adverse, PV de fin de mon tour précédent (`endMyTurn`) moins mes PV, sans
	 * les ticks de mes poisons d'avant (`oldTicks`), plancher 0 (un soin reçu pendant la phase les réduit). Le jeu ne nomme pas l'auteur d'un
	 * coup instantané (`attributeDamage`) : ils sont répartis entre les ennemis vivants annoncés sur ma case finale, au prorata de leur
	 * exposition annoncée. Répartie : la perte d'avant les soins que mon module lit (fiche 221, `healed`), comptés ailleurs par le score : soin
	 * de mes bulbes (`afterBulbTurn`), ticks de mes soins sur la durée de fin de tour si mes PV ne sont pas pleins (pleins, le tick a pu être
	 * plafonné). Le soin d'un poireau allié ne se lit pas (aucune fonction du jeu, aucun message) : il reste net. Chacun compte une phase
	 * (`lossPhases`) et, si sa part est positive, un tir, avec sa part et son exposition. Annonces consommées. Null sans référence de mon tour
	 * précédent (premier tour, ou tour précédent non clos : sa perte couvrirait deux phases).
	 */
	observeLosses(me: Me, turn: number, enemies: readonly Entity[]): LossObservation | null {
		const reference = this.lastLife
		const previous = turn - 1
		const announced: Array<{ readonly enemy: Entity; readonly profile: EnemyProfile; readonly exposure: number }> = []
		let total = 0
		for (const enemy of enemies) {
			const profile = this.profiles.get(enemy.id)
			if (profile === undefined) continue
			if (enemy.life > 0 && profile.announcedTurn === previous && profile.announced > 0) {
				announced.push({ enemy, profile, exposure: profile.announced })
				total += profile.announced
			}
		}
		for (const profile of this.profiles.values()) profile.announced = 0
		if (reference === null || this.lastLifeTurn !== previous) return null
		const oldPoison = oldTicks(this.poisonsAtEnd, poisonsOn(me))
		const net = reference - me.life - oldPoison
		const bulbs = this.afterBulbs !== null && this.afterBulbs.turn === previous ? Math.max(0, this.afterBulbs.life - reference) : 0
		const healed = bulbs + (me.life < me.maxLife ? this.healTicksAtEnd : 0)
		const gross = Math.max(0, net + healed)
		return {
			lost: Math.max(0, net), oldPoison, healed, enemies: announced.map(({ enemy, profile, exposure }) => {
				const share = gross * exposure / total
				profile.lossPhases++
				if (share > 0) {
					profile.lossHits++
					profile.lossTaken += share
					profile.lossExposed += exposure
				}
				return { id: enemy.id, name: enemy.name, announced: exposure, share }
			})
		}
	}

	/**
	 * Fraction de ma perte attendue sous les coups de l'ennemi (fiche 116, `EnemyProfile.lossFraction`), avec `leeks` poireaux vivants dans
	 * mon camp (moi compris) ; ennemi inconnu : l'a priori.
	 */
	lossFraction(enemyId: number, leeks: number): number {
		return lossFraction(this.profiles.get(enemyId) ?? null, leeks)
	}

	/** Posture de l'ennemi sur ses derniers tours (null si inconnu) : voir `assessStance`. */
	stanceOf(enemyId: number): EnemyStanceReport | null {
		const profile = this.profiles.get(enemyId)
		return profile === undefined ? null : assessStance(profile.turnLog)
	}

	/**
	 * Quand je le presse (fiche 217) : mes tours qui l'ont pressé, ceux où il a gardé sa distance, et la chance qu'il la garde la prochaine fois
	 * (`keepDistanceRate`, l'a priori pour un ennemi inconnu). Lue par le livre (`BookOptions.keepOf`).
	 */
	keepOf(enemyId: number): { pressed: number; kept: number; rate: number } {
		const profile = this.profiles.get(enemyId)
		const pressed = profile?.pressedTurns ?? 0
		const kept = profile?.keptTurns ?? 0
		return { pressed, kept, rate: keepDistanceRate(pressed, kept) }
	}

	/** PV perdus depuis la fin de mon tour précédent (`endMyTurn`), nets des soins reçus ; 0 au premier tour. */
	lifeLostSinceMyTurn(me: Me): number {
		return this.lastLife === null ? 0 : Math.max(0, this.lastLife - me.life)
	}

	/**
	 * Soin de l'ennemi `enemy` à ses phases adverses (fiche 149) : ses puces de soin connues (`healChipsOf`), sous ses PT du prochain tour lus à la
	 * dernière carte de danger (`nextTp`), et la première phase où chacune est prête (`readyPhaseOf` : recharge en cours lue, 30 opérations par
	 * puce), et la part de son paquet qu'il se rend, apprise sur ses phases (`EnemyProfile.healFraction`) ; null pour un ennemi inconnu ou sans
	 * puce de soin. Puces mémorisées par ennemi tant que ses puces connues et ses PT ne changent pas.
	 */
	healOf(enemy: Entity): EnemyHeal | null {
		const profile = this.profiles.get(enemy.id)
		if (profile === undefined) return null
		const memo = this.healMemo(enemy.id, profile)
		if (memo.list.length === 0) return null
		return {
			chips: memo.list, tp: memo.tp, ready: memo.list.map((entry) => readyPhaseOf(entry.chip, enemy, profile)), fraction: healFraction(profile),
			seen: profile.healPhases
		}
	}

	/**
	 * Soin attendu par tour d'un bulbe ennemi sur son invocateur (fiche 142 ; archive : 777 bandages de bulbes ennemis sur leur poireau, 26 sur
	 * eux-mêmes) : `meanHealOf` sur ses puces connues, sur un poireau allié, sous ses PT du prochain tour ; 0 pour un ennemi inconnu, qui n'est
	 * pas une invocation ou dont l'invocateur est illisible. Ses PT ne sont pas ceux de son poireau : ce soin n'en prend aucun à ses tirs.
	 */
	expectedOwnerHeal(bulbId: number): number {
		const profile = this.profiles.get(bulbId)
		if (profile === undefined || profile.summoner === null) return 0
		const tp = this.nextTp.get(bulbId) ?? Number.POSITIVE_INFINITY
		const known = this.ownerHeals.get(bulbId)
		if (known !== undefined && known.chips === profile.knownChips.length && known.tp === tp) return known.heal
		const heal = meanHealOf(profile.knownChips, profile.stats.wisdom, tp, true, profile.stats.agility)
		this.ownerHeals.set(bulbId, { chips: profile.knownChips.length, tp, heal })
		return heal
	}

	/**
	 * Vol de vie de l'ennemi à ses phases adverses (fiche 218, `HealModel.enemyStealOf`) : sa sagesse courante, le passif `CRITICAL_TO_HEAL` de ses armes
	 * connues (`EnemyProfile.knownWeapons`) ; null pour un ennemi inconnu, sans sagesse ni ce passif.
	 */
	stealOf(enemy: Entity): EnemySteal | null {
		const profile = this.profiles.get(enemy.id)
		return profile === undefined ? null : enemyStealOf(enemy, profile.knownWeapons)
	}

	/** Invocateur d'un bulbe ennemi et son soin attendu sur lui (`expectedOwnerHeal`) ; null sans invocateur connu ni soin. */
	ownerHealOf(bulbId: number): { readonly owner: number; readonly heal: number } | null {
		const owner = this.profiles.get(bulbId)?.summoner ?? null
		const heal = owner === null ? 0 : this.expectedOwnerHeal(bulbId)
		return owner !== null && heal > 0 ? { owner, heal } : null
	}

	/**
	 * Puces d'effet de l'ennemi `enemy` (fiche 143, `StatEffects.effectChipsOf`) : antidote sur lui, réduction d'effets sur moi (`me`), chacune avec
	 * la première phase où elle est prête (`readyPhaseOf`) ; null pour un ennemi inconnu ou sans telle puce. Une lecture par recherche (livre).
	 */
	effectChipsOf(enemy: Entity, me: Entity): EffectChips | null {
		const profile = this.profiles.get(enemy.id)
		if (profile === undefined) return null
		// Items sans effet de ce genre (le cas courant) : relus seulement si ses items connus changent.
		const mine = me.summoned === true
		const scan = this.effectScans.get(enemy.id)
		if (scan !== undefined && !scan.any && scan.mine === mine && scan.chips === profile.knownChips.length && scan.weapons === profile.knownWeapons.length) return null
		const read = effectChipsOf(profile.knownChips, (chip) => readyPhaseOf(chip, enemy, profile), profile.summoned, mine, profile.knownWeapons)
		this.effectScans.set(enemy.id, { chips: profile.knownChips.length, weapons: profile.knownWeapons.length, mine, any: read !== null })
		return read
	}

	private healMemo(enemyId: number, profile: EnemyProfile): HealMemo {
		const tp = this.nextTp.get(enemyId) ?? Number.POSITIVE_INFINITY
		const known = this.heals.get(enemyId)
		if (known !== undefined && known.chips === profile.knownChips.length && known.tp === tp) return known
		const memo: HealMemo = { chips: profile.knownChips.length, tp, list: healChipsOf(profile.knownChips, profile.stats.wisdom, profile.summoned, profile.stats.agility) }
		this.heals.set(enemyId, memo)
		return memo
	}

	/** Un dégât sur moi lui a été attribué pendant le combat (`EnemyProfile.damageToMe`) ; faux pour un ennemi inconnu. */
	hasHitMe(enemyId: number): boolean {
		return (this.profiles.get(enemyId)?.damageToMe ?? 0) > 0
	}

	/**
	 * Il a pu me toucher : dégât attribué (`hasHitMe`) ou suspect (`EnemyProfile.suspectedHit`, voir `suspect`). Règle des cibles
	 * (`Targets.livingTargets`) : une invocation qui a pu me toucher est une cible. Faux pour un ennemi inconnu.
	 */
	mayHaveHitMe(enemyId: number): boolean {
		const profile = this.profiles.get(enemyId)
		return profile !== undefined && (profile.damageToMe > 0 || profile.suspectedHit)
	}

	getProfile(enemyId: number): EnemyProfile | null {
		return this.profiles.get(enemyId) ?? null
	}

	/** Profil d'une entité connue : ennemi, moi ou allié vivant (null sinon). */
	getEntityProfile(entityId: number): EntityProfile | null {
		return this.profiles.get(entityId) ?? this.friendlyProfiles.get(entityId) ?? null
	}

	/** Cases atteignables calculées à mon dernier tour (null : entité inconnue, morte ou jamais calculée). */
	getReachable(entityId: number): ReachableCells | null {
		return this.getEntityProfile(entityId)?.reachable ?? null
	}

	/**
	 * À appeler au début de MON tour, après `identify`/`update` des ennemis : calcule les cases atteignables
	 * de moi, de mes alliés vivants et des ennemis vivants, et les range dans leurs profils (remplacées à chaque tour).
	 * PM utilisés : `me.mp` pour moi ; pour les autres, ceux de leur prochain tour (`nextTurnStats`).
	 * Entités mortes : profil allié retiré, `reachable` d'un ennemi effacé (son profil est conservé).
	 * Les cases ne sont pas recalculées si le tour, la case de départ et les PM sont identiques.
	 */
	updateReachable(
		me: Me,
		allies: readonly Entity[],
		enemies: readonly Entity[],
		turn: number
	): ReachableUpdate[] {
		const updates: ReachableUpdate[] = []
		const liveFriendly = new Set<number>([me.id])
		const liveEnemies = new Set<number>()

		const myProfile = this.friendlyProfileOf(me, turn)
		updates.push(this.refreshReachable(myProfile, me, "me", me.mp, turn))

		for (const ally of allies) {
			if (liveFriendly.has(ally.id) || !(ally.life > 0)) {
				continue
			}
			liveFriendly.add(ally.id)
			const profile = this.friendlyProfileOf(ally, turn)
			updates.push(this.refreshReachable(profile, ally, "ally", nextTurnStats(ally).mp, turn))
		}

		for (const enemy of enemies) {
			if (liveEnemies.has(enemy.id) || !(enemy.life > 0)) {
				continue
			}
			liveEnemies.add(enemy.id)
			const profile = this.identify(enemy, turn)
			updates.push(this.refreshReachable(profile, enemy, "enemy", nextTurnStats(enemy).mp, turn))
		}

		for (const id of [...this.friendlyProfiles.keys()]) {
			if (!liveFriendly.has(id)) {
				this.friendlyProfiles.delete(id)
				this.allyThreatMaps.delete(id)
			}
		}
		for (const [id, profile] of this.profiles) {
			if (!liveEnemies.has(id)) {
				profile.clearReachable()
			}
		}
		return updates
	}

	/** Carte de danger calculée à mon dernier tour (null : jamais calculée ou calcul impossible). */
	getThreatMap(): ThreatMap | null {
		return this.threatMap
	}

	/**
	 * À appeler au début de MON tour, après `updateReachable` : calcule la carte de danger de `me` (voir
	 * `ThreatMap.ts`) et remplace la précédente. Le planificateur conjoint lit cette carte. Retourne null (et
	 * efface la carte) si mes cases atteignables du tour sont absentes ou périmées.
	 *
	 * Par ennemi vivant : force, puissance et PT = ceux de son prochain tour (`nextTurnStats` : valeurs courantes moins ses boosts qui
	 * expirent) ; magie courante ; armes = l'ÉQUIPÉE (sans coût) et les autres armes connues qui me menacent (`threatens` : dégâts,
	 * poison ou vulnérabilité ; 1 PT de changement, une seule arme par plan) ; puces = connues, prêtes à son prochain tour
	 * (`readyNextTurn`), qui me menacent ; leur valeur : `threatCandidate` (item mixte : dégâts ET poison) ; boosts prêts de force, de PT
	 * et de PM ; cases de tir = cases atteignables avec ses PM du prochain tour (`nextTurnStats`) EN IGNORANT mon entité, recalculées ici
	 * (un parcours en largeur de plus par ennemi offensif, ≤ ~4 × 613 appels à `Field.cellFromXY`, non stocké ; un de plus par gain de PM
	 * de ses puces de PM prêtes, dans `buildThreatMap`). Un ennemi sans item offensif
	 * n'est pas parcouru du tout. `chests` : coffres vivants, JAMAIS des ennemis : seul un danger forfaitaire est ajouté aux
	 * cases à leur portée (`ChestDanger.ts`). `allies` : alliés et invocations du jeu (`Fight.getAllies`, moi compris), avec
	 * `enemies` et `chests` pour la clé du cache de ligne de vue (`sightProvider`) ; leurs corps (moi excepté) sont ceux qu'un ennemi peut
	 * tuer avant de tirer (`ThreatMapOptions.bodies`, fiche 210). Alliés et ennemis qui jouent entre moi et un tireur sont ses corps partis
	 * (`departureOf`, fiche 212) : sa zone et sa vue les ignorent.
	 */
	updateThreatMap(
		me: Me, enemies: readonly Entity[], turn: number, chests: readonly ChestView[] = [], allies: readonly Entity[] = []
	): ThreatUpdate | null {
		// Une exception plus bas ne doit pas laisser la carte du tour précédent passer pour celle du tour courant.
		this.threatMap = null
		this.threatInputs = null
		const mine = this.getReachable(me.id)
		if (mine === null || mine.turn !== turn) {
			return null
		}
		const inputs = this.enemyInputs(me, enemies, turn, departureOf(me, [...allies, ...enemies]))
		this.threatSightKey = sightKeyOf(me.id, [allies, enemies, chests])
		const bodies = bodiesOf(me.id, allies)
		const enemyIds = new Set(enemies.map((enemy) => enemy.id))
		const others = countedOf(inputs, [me, ...allies, ...enemies], enemyIds, chests)
		const map = buildThreatMap(me, mine, inputs, turn, {
			provider: this.sightProvider(this.threatSightKey),
			extraDanger: chests.length > 0 ? chestDangerOf(chests, me.maxLife) : undefined,
			enemyCount: livingCount(enemies), bodies, others
		})
		this.threatMap = map
		this.threatInputs = inputs
		this.threatBodies = bodies
		this.threatOthers = others
		return {
			size: map.size,
			candidateCells: map.candidateCells,
			maxDanger: map.maxDanger,
			minDanger: map.minDanger,
			safestCell: map.safestCells()[0] ?? null,
			enemies: inputs.length,
			truncated: map.truncated,
			pairsEvaluated: map.pairsEvaluated,
			lineOfSightCalls: map.lineOfSightCalls
		}
	}

	/**
	 * Entrées ennemies d'une carte de danger vue depuis `me` (zones ennemies calculées en ignorant `me` et les corps partis de chaque ennemi,
	 * `departed`, rangés dans son entrée) : voir `updateThreatMap`.
	 */
	private enemyInputs(me: Entity, enemies: readonly Entity[], turn: number, departed: Departure = () => NO_DEPARTED): ThreatEnemy[] {
		const inputs: ThreatEnemy[] = []
		const seen = new Set<number>()
		for (const enemy of enemies) {
			const life = enemy.life
			if (seen.has(enemy.id) || !(life > 0)) {
				continue
			}
			seen.add(enemy.id)
			const profile = this.identify(enemy, turn)
			const weapon = enemy.weapon ?? null
			const otherWeapons = profile.knownWeapons.filter((known) => threatens(known) && known.id !== weapon?.id)
			const chips = profile.knownChips.filter((chip) => threatens(chip) && readyNextTurn(chip, enemy, profile))
			const science = enemy.science ?? 0
			// Boosts de force, de PT et de PM qu'il se lance (fiche 210 : ses PM gagnés élargissent ses cases de tir, `ThreatEnemy.boosts`) : ses
			// effets qui l'atteignent, poireau ou invocation, et un lancer qui l'atteint (`selfBoostOf`, fiche 141 : pas de Férocité sur un poireau).
			const boosts = profile.knownChips.filter((chip) => {
				const gain = selfBoostOf(chip, science, profile.summoned)
				return (gain.strength > 0 || gain.tp > 0 || gain.mp > 0) && readyNextTurn(chip, enemy, profile)
			})
			// Saut et attraction prêts (fiche 144, `Movement.ts`) : ses cases de tir s'élargissent de celles qu'un saut lui ouvre ; une attraction
			// m'amène vers lui avant qu'il tire (`ThreatEnemy.leaps`, `pulls`).
			const leaps = profile.knownChips.filter((chip) => leapOf(chip) !== null && readyNextTurn(chip, enemy, profile))
			const pulls = profile.knownChips.filter((chip) => pullOf(chip) !== null && readyNextTurn(chip, enemy, profile))
			// PT de son prochain tour, armé ou non : ils bornent son soin attendu (`healModel`, fiche 211).
			const stats = nextTurnStats(enemy)
			this.nextTp.set(enemy.id, stats.tp)
			if ((weapon === null || !threatens(weapon)) && otherWeapons.length === 0 && chips.length === 0) {
				continue
			}
			const gone = departed(enemy)
			// Lu seulement pour un item multiplié par le nombre de cibles (lesquelles sont ses alliées : `targetCount`).
			const multiplied = [weapon, ...otherWeapons, ...chips].some((item) => item !== null && multipliesTargets(item))
			const side = multiplied ? sideOf(enemy) : null
			inputs.push({
				id: enemy.id,
				name: enemy.name,
				strength: stats.strength,
				tp: stats.tp,
				weapon,
				otherWeapons,
				chips,
				boosts,
				...(leaps.length === 0 ? {} : { leaps }),
				...(pulls.length === 0 ? {} : { pulls }),
				science,
				magic: enemy.magic ?? 0,
				power: stats.power,
				wisdom: enemy.wisdom ?? 0,
				life,
				summoned: profile.summoned,
				...(side === null ? {} : { side }),
				...(gone.length === 0 ? {} : { departed: gone }),
				reachable: computeReachableCells(enemy, stats.mp, turn,
					gone.length === 0 ? { ignoreEntityId: me.id } : { ignoreEntityId: me.id, ignoreEntityIds: gone.map((body) => body.id) })
			})
		}
		return inputs
	}

	/**
	 * Zone atteignable et carte de danger d'un ALLIÉ qui joue (tour d'un bulbe, dans le module de son invocateur), rangées DANS SON ENTRÉE
	 * (zone : son profil ami, lue par `getReachable` ; carte : `getAllyThreatMap`), jamais à la place des miennes. `enemies` : entrées
	 * ennemies recalculées aux positions actuelles ; zones ennemies et ligne de vue ignorent SON corps (il quitte sa case). `field` :
	 * autres entités du combat aux positions actuelles (alliés du jeu : corps qu'un ennemi peut tuer avant de tirer, fiche 210 ; corps
	 * partis vus depuis lui, `departureOf`, fiche 212), avec `enemies` et `chests` pour la clé du cache de ligne de vue.
	 */
	updateAllyContext(
		ally: Entity, turn: number, enemies: readonly Entity[], chests: readonly ChestView[] = [],
		limits: Pick<ThreatMapOptions, "ceilingFraction"> = {}, field: readonly Entity[] = []
	): { reachable: ReachableCells; threat: ThreatMap } {
		const profile = this.friendlyProfileOf(ally, turn)
		const reachable = computeReachableCells(ally, ally.mp, turn)
		profile.setReachable(reachable)
		const inputs = this.enemyInputs(ally, enemies, turn, departureOf(ally, [...field, ...enemies]))
		const enemyIds = new Set(enemies.map((enemy) => enemy.id))
		// Corps des autres entités de son camp (`field` = alliés du jeu).
		const bodies = bodiesOf(ally.id, field, enemyIds)
		// Entités comptées par un item multiplié : `field`, `enemies`, l'allié ; camp ennemi = `enemies`.
		const others = countedOf(inputs, [ally, ...field, ...enemies], enemyIds, chests)
		const threat = buildThreatMap(ally, reachable, inputs, turn, {
			provider: this.sightProvider(sightKeyOf(ally.id, [field, enemies, chests])),
			extraDanger: chests.length > 0 ? chestDangerOf(chests, ally.maxLife) : undefined,
			enemyCount: livingCount(enemies), bodies, others, ...limits
		})
		this.allyThreatMaps.set(ally.id, threat)
		return { reachable, threat }
	}

	/** Carte de danger d'un allié rangée par `updateAllyContext` (null : jamais calculée, ou allié mort). */
	getAllyThreatMap(allyId: number): ThreatMap | null {
		return this.allyThreatMaps.get(allyId) ?? null
	}

	/**
	 * Carte de danger d'une AUTRE zone atteignable de `me` (zone d'un boost de PM), à partir des entrées ennemies de la
	 * carte du tour (leurs zones ne dépendent pas de mes PM) : lecture seule, rien n'est stocké ni remplacé. Null sans
	 * carte du tour. Coût : une évaluation par case de la zone hors de la carte du tour (ses cases sont reprises, option `known`,
	 * sans son terme de coffre), ligne de vue partagée avec elle.
	 */
	threatMapFor(me: Me, reachable: ReachableCells, turn: number): ThreatMap | null {
		if (this.threatMap === null || this.threatInputs === null) {
			return null
		}
		return buildThreatMap(me, reachable, this.threatInputs, turn, {
			provider: this.sightProvider(this.threatSightKey), enemyCount: this.threatMap.enemyCount, known: this.threatMap, bodies: this.threatBodies,
			others: this.threatOthers
		})
	}

	/**
	 * Zone visée du tour (voir `buildTargetZone`) : toutes les cases que les ennemis de la carte de danger courante
	 * peuvent toucher, atteignables par moi ou non. Calculée À LA DEMANDE (affichage), jamais stockée ni lue par le
	 * planificateur ; reprend les cases de la carte de danger (telles quelles, case de tir comprise) et partage son
	 * cache de ligne de vue. Null sans carte de danger du tour.
	 */
	computeTargetZone(me: Pick<Entity, "id" | "cell"> & { readonly summoned?: boolean }): ThreatMap | null {
		const known = this.threatMap
		if (known === null || this.threatInputs === null) {
			return null
		}
		return buildTargetZone(me, this.threatInputs, known.turn, { provider: this.sightProvider(this.threatSightKey), known })
	}

	/**
	 * Fournisseur de ligne de vue des cartes. `Field.lineOfSight` dépend des entités (moteur `Map.verifyLoS` : une entité vivante
	 * bloque, sauf aux cases de départ et d'arrivée et à celle de l'appelant `Fight.me`) ; les obstacles sont fixes. Le cache est
	 * donc partagé tant que la clé `sightKeyOf` (cases occupées par les entités vivantes autres que l'appelant) ne change pas (cartes
	 * d'un même tour : carte du tour, zone à PM + gain, zone visée) et vidé sinon : autre tour, autre appelant (tour d'un bulbe), entité déplacée, invoquée ou tuée (combat 55084891 tour 16 : paire
	 * 338 → 212 bloquée par Kassbi au tour d'un bulbe, gardée en cache, Flash de 129 sur une case notée à danger 0). Les caches
	 * propres à chaque tireur (réponses sans son corps) suivent la même règle.
	 */
	private sightProvider(key: string): GeometricShotCells {
		if (key !== this.sightKey) {
			this.sightCache.clear()
			this.shooterSightCache.clear()
			this.sightKey = key
		}
		return new GeometricShotCells(this.sightCache, this.shooterSightCache)
	}

	private friendlyProfileOf(entity: Entity, turn: number): EntityProfile {
		let profile = this.friendlyProfiles.get(entity.id)
		if (profile === undefined) {
			profile = new EntityProfile(entity, turn)
			this.friendlyProfiles.set(entity.id, profile)
		}
		return profile
	}

	private refreshReachable(
		profile: EntityProfile,
		entity: Entity,
		side: EntitySide,
		mp: number,
		turn: number
	): ReachableUpdate {
		const current = profile.reachable
		const recomputed = current === null || !current.isUpToDate(entity.id, entity.cell, mp, turn)
		const reachable = recomputed ? computeReachableCells(entity, mp, turn) : current
		if (recomputed) {
			profile.setReachable(reachable)
		}
		return {
			entityId: entity.id,
			name: entity.name,
			side,
			mp: reachable.mp,
			size: reachable.size,
			truncated: reachable.truncated,
			recomputed
		}
	}

	/** Armes connues (liste initiale + observées). */
	knownWeapons(enemyId: number): readonly Weapon[] {
		return this.profiles.get(enemyId)?.knownWeapons ?? []
	}

	observedWeapons(enemyId: number): Weapon[] {
		const profile = this.profiles.get(enemyId)
		return profile === undefined ? [] : [...profile.observedWeapons.values()].map((seen) => seen.item)
	}

	observedChips(enemyId: number): Chip[] {
		const profile = this.profiles.get(enemyId)
		return profile === undefined ? [] : [...profile.observedChips.values()].map((seen) => seen.item)
	}

	/** Portée max parmi les armes connues (0 si ennemi ou armes inconnus). */
	maxKnownWeaponRange(enemyId: number): number {
		let range = 0
		for (const weapon of this.knownWeapons(enemyId)) {
			range = Math.max(range, infoOf(weapon).maxRange)
		}
		return range
	}

	/** Cooldown restant estimé d'une puce de l'ennemi (0 si inconnu ou prête). */
	getCooldown(enemyId: number, chip: Chip): number {
		return this.profiles.get(enemyId)?.getCooldown(chip) ?? 0
	}

	isChipReady(enemyId: number, chip: Chip): boolean {
		return this.getCooldown(enemyId, chip) === 0
	}

	/**
	 * Historise ce que l'ennemi a fait depuis la fin de mon tour précédent (photographie de `endMyTurn`, consommée).
	 * Les dégâts ne comptent que s'ils sont attribuables : lus sur un effet ou inférés, ou sans autre ennemi vivant ;
	 * ceux d'un effet sur la durée en cours (`source` « effect ») ne sont pas un nouveau coup.
	 */
	private recordEnemyTurn(
		profile: EnemyProfile,
		entity: Entity,
		uses: readonly Item[],
		hit: EnemyHit | null,
		turn: number,
		aliveEnemies: number
	): void {
		const before = profile.afterMyTurn
		if (before === null || before.turn >= turn) {
			return
		}
		profile.afterMyTurn = null
		const attributable = hit !== null && (hit.source === "inferred" || (hit.source === "ambiguous" && aliveEnemies <= 1))
		const record = describeEnemyTurn(turn, before, { cell: entity.cell, life: entity.life }, uses, attributable ? hit.amount : 0)
		profile.addTurnRecord(record)
		// Mon tour l'avait pressé (fiche 217) : a-t-il gardé sa distance ?
		if (before.pressed === true) {
			profile.pressedTurns++
			if (record.fled) profile.keptTurns++
		}
	}

	private collectUses(profile: EnemyProfile, entity: Entity, me: Me, turn: number): Item[] {
		// Effets regroupés par « item:cible » pour cet appel, en gardant la plus grande durée restante :
		// un item posant plusieurs effets de durées différentes n'est ainsi évalué qu'une fois.
		const grouped = new Map<string, { item: Item, itemKey: string, turns: number }>()
		const consider = (effect: Effect): void => {
			const item = resolveItem(profile, effect.item)
			if (item === null) {
				return
			}
			const itemKey = `${isChipItem(item) ? "chip" : "weapon"}:${item.id}`
			const key = `${itemKey}:${idOf(effect.target) ?? -1}`
			const current = grouped.get(key)
			if (current === undefined) {
				grouped.set(key, { item, itemKey, turns: effect.turns })
			} else {
				// Math.max : une durée finie l'emporte sur une durée permanente (< 0)
				current.turns = Math.max(current.turns, effect.turns)
			}
		}
		for (const effect of entity.launchedEffects ?? []) {
			consider(effect)
		}
		for (const effect of me.effects ?? []) {
			if (idOf(effect.caster) === entity.id) {
				consider(effect)
			}
		}

		const found = new Map<string, Item>()
		for (const [key, group] of grouped) {
			if (isNewEffect(profile, key, turn, group.turns)) {
				found.set(group.itemKey, group.item)
			}
		}
		return [...found.values()]
	}

	/**
	 * Fiche 157, au début de MON tour, avant les `update`. Avec plusieurs ennemis vivants, ma perte non expliquée par les effets sur moi
	 * (`unexplainedLoss`) l'est-elle par l'arme tenue d'un ennemi (`entity.weapon`, l'item observé du tour qu'il vient de jouer) ? Compatible
	 * avec la perte (`isCompatible` : force et PT de ce tour, tours écoulés) et à portée (cases de fin de mon tour, sinon actuelles : distance
	 * ≤ PM + portée max de l'arme ; positions illisibles : non). Le premier trouvé dans `enemies` est retenu : les autres ne deviennent pas
	 * suspects à ce tour (`suspect`). Archive, J9 à la version 2 : 46 des 105 fausses suspicions de bulbes évitées, 8 des 35 justes perdues
	 * (bulbes de 3 à 21 PV à côté du coup du poireau). Null : un seul ennemi, aucune perte, ou aucune arme qui l'explique.
	 */
	explainLoss(me: Me, turn: number, enemies: readonly Entity[]): { readonly enemy: Entity; readonly weapon: Weapon; readonly loss: number } | null {
		this.lossExplainer = null
		const loss = this.unexplainedLoss(me)
		if (enemies.length <= 1 || !(loss > 0)) return null
		const elapsed = Math.max(1, turn - this.lastLifeTurn)
		for (const enemy of enemies) {
			const weapon = enemy.weapon ?? null
			if (weapon === null || !isCompatible(weapon, loss, enemy.strength ?? 0, totalTp(enemy), elapsed)) continue
			const after = this.profiles.get(enemy.id)?.afterMyTurn ?? null
			const before = after !== null && after.turn < turn ? after : null
			const from = before?.cell ?? enemy.cell
			const mine = before?.myCell ?? me.cell
			const range = infoOf(weapon).maxRange
			if (!from || !mine || manhattan(from, mine) > totalMp(enemy) + (Number.isFinite(range) ? range : Infinity)) continue
			this.lossExplainer = { turn, id: enemy.id }
			return { enemy, weapon, loss }
		}
		return null
	}

	/** Ma perte de PV depuis la fin de mon tour, sans les effets de dégâts et de poison sur moi (tous lanceurs) ; 0 sans référence. */
	private unexplainedLoss(me: Me): number {
		if (this.lastLife === null) return 0
		let unexplained = this.lastLife - me.life
		for (const effect of me.effects ?? []) {
			if (effect.type === Effect.DAMAGE || effect.type === Effect.POISON) unexplained -= effect.value
		}
		return unexplained
	}

	/**
	 * Aucune API ne dit qui a porté un coup instantané (doc officielle : `Effect.caster` pour les effets sur la durée seulement, pas
	 * d'historique des actions). Avec plusieurs ennemis vivants, si ma perte de PV depuis la fin de mon tour n'est pas expliquée par
	 * les effets de dégâts ou de poison sur moi (tous lanceurs), l'ennemi devient suspect s'il a un item offensif connu (dégâts ou
	 * poison) et pouvait m'atteindre : distance (sa case et la mienne à la fin de mon tour, sinon les cases actuelles) <= PM + portée
	 * max de ces items, sans ligne de vue (règle prudente). PM : ceux du tour qu'il vient de jouer (`totalMp`, sans retrancher un boost
	 * qui expire : il était actif pendant ce tour). Combats archivés : 5 bulbes sur 5 qui ont frappé Kassbi repérés
	 * (55082494 « Death Is Coming » dès le tour 17, avant ses 92 PV), 3 faux suspects sur 51 bulbes inoffensifs. Renvoie vrai s'il
	 * le devient à cet appel. Fiche 157 : pas si l'arme tenue d'un AUTRE ennemi explique la perte de ce tour (`explainLoss`).
	 */
	private suspect(profile: EnemyProfile, entity: Entity, me: Me, turn: number, aliveEnemies: number): boolean {
		if (profile.suspectedHit || this.lastLife === null || aliveEnemies <= 1 || aliveEnemies === NEVER_ATTRIBUTE_DAMAGE) return false
		const explainer = this.lossExplainer
		if (explainer !== null && explainer.turn === turn && explainer.id !== entity.id) return false
		if (this.unexplainedLoss(me) <= 0) return false
		let range = -1
		for (const item of [...profile.knownWeapons, ...profile.knownChips]) {
			if (featuresOf(item).some((feature) => feature.type === Effect.DAMAGE || feature.type === Effect.POISON)) {
				// Portée illisible : prudence, atteinte sans limite.
				const maxRange = infoOf(item).maxRange
				range = Math.max(range, Number.isFinite(maxRange) ? maxRange : Infinity)
			}
		}
		if (range < 0) return false
		const before = profile.afterMyTurn !== null && profile.afterMyTurn.turn < turn ? profile.afterMyTurn : null
		const from = before?.cell ?? entity.cell
		const mine = before?.myCell ?? me.cell
		const reach = totalMp(entity) + range
		// Positions illisibles : prudence, suspect.
		if (from && mine && manhattan(from, mine) > reach) return false
		profile.suspectedHit = true
		return true
	}

	private attributeDamage(
		profile: EnemyProfile,
		entity: Entity,
		me: Me,
		turn: number,
		aliveEnemies: number
	): EnemyHit | null {
		if (this.lastLife === null) {
			return null
		}
		const elapsed = Math.max(1, turn - this.lastLifeTurn)
		let loss = this.lastLife - me.life
		let reported: EnemyHit | null = null

		// Dégâts sur la durée lancés par cet ennemi : lus sur l'effet (supposés appliqués une fois par tour).
		for (const effect of me.effects ?? []) {
			if (idOf(effect.caster) !== entity.id || (effect.type !== Effect.DAMAGE && effect.type !== Effect.POISON)) {
				continue
			}
			reported = { turn, amount: effect.value, item: resolveItem(profile, effect.item), source: "effect" }
			profile.addHit(reported)
			profile.damageToMe += Math.max(0, effect.value)
			loss -= effect.value
		}
		if (loss <= 0) {
			return reported
		}

		let item: Item | null = null
		if (aliveEnemies <= 1) {
			// Force et PT du tour qu'il vient de jouer : rien n'est retranché (un boost qui expire était actif pendant ce tour).
			const strength = entity.strength ?? 0
			const tp = totalTp(entity)
			const compatible: Item[] = []
			if (entity.weapon !== null && entity.weapon !== undefined &&
				isCompatible(entity.weapon, loss, strength, tp, elapsed)) {
				compatible.push(entity.weapon)
			}
			for (const chip of profile.knownChips) {
				if (profile.isChipReady(chip) && isCompatible(chip, loss, strength, tp, elapsed)) {
					compatible.push(chip)
				}
			}
			item = compatible.length === 1 ? (compatible[0] ?? null) : null
		}
		reported = { turn, amount: loss, item, source: item === null ? "ambiguous" : "inferred" }
		profile.addHit(reported)
		// Comme `recordEnemyTurn` : avec plusieurs ennemis vivants, une perte de PV n'est attribuée à personne.
		if (aliveEnemies <= 1) profile.damageToMe += loss
		return reported
	}
}
