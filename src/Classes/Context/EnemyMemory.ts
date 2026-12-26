// @version:5.8
// file version: 66
import { isAiTournament } from "../ImposedProfile.js"
import { isBattleRoyale, MELEE_DUEL } from "./FightMode.js"
import { OPS_BUDGET } from "../../Toolbox/Budgets.js"
import { chestDangerOf, ChestView } from "./ChestDanger.js"
import { assessStance, EnemyStanceReport, keepDistanceRate, manhattan } from "./EnemyBehavior.js"
import { EnemyProfile, healFraction, lossFraction } from "./EnemyProfile.js"
import { EntityProfile } from "./EntityProfile.js"
import { computeReachableCells, ReachableCells } from "./ReachableCells.js"
import { teamShareOf } from "./LossShare.js"
import { leapOf, pullOf } from "./Movement.js"
import { sideOf } from "./Targets.js"
import { infoOf, multipliesTargets, selfBoostOf, threatens } from "./ShotPlan.js"
import {
	buildTargetZone, buildThreatMap, CountedEntity, GeometricShotCells, PreparedStore, ThreatBody, ThreatEnemy, ThreatMap, ThreatMapOptions
} from "./ThreatMap.js"
import { EnemyHeal, EnemySteal, enemyStealOf, meanHealOf, packetAt } from "./HealModel.js"
import {
	exposureOf, oldTicks, PoisonMark, poisonsOn
} from "./HitAttribution.js"
import {
	bodiesOf, countedOf, Departure, departureOf, livingCount, nextTurnStats, NO_DEPARTED, readyNextTurn, readyPhaseOf, sightKeyOf
} from "./ThreatInputs.js"
import { EffectChips, effectChipsOf } from "./StatEffects.js"
import { EnemyAttribution } from "./EnemyAttribution.js"

/** Plafond de la carte de danger du tour : en tournoi d'IA, `OPS_BUDGET.THREAT_MAP_AI_TOURNAMENT` ; ailleurs, celui de `buildThreatMap`. */
/**
 * Battle royale encore peuplée : la carte compte plus de `MELEE_DUEL` poireaux ennemis. Elle n'y prépare ni le saut ni l'attraction des ennemis
 * (`ThreatEnemy.leaps`, `pulls`). Manche Battle royale du tournoi d'IA du 26 décembre 2026 (9 adversaires à 27 puces, Téléportation comprise) :
 * la zone de saut de chaque ennemi coûtait environ 190 000 opérations et s'arrêtait à sa borne de paires ; la carte atteignait son plafond avant
 * d'avoir lu une case sur dix. Les adversaires y lancent Téléportation 2 à 6 fois pour 100 tours, le plus souvent pour fuir.
 */
export function crowdedMelee(enemies: readonly Entity[]): boolean {
	if (!isBattleRoyale()) return false
	let leeks = 0
	for (const enemy of enemies) if (enemy.life > 0 && enemy.summoned !== true && ++leeks > MELEE_DUEL) return true
	return false
}

export function tournamentCeiling(): { ceilingFraction?: number } {
	return isAiTournament() ? { ceilingFraction: OPS_BUDGET.THREAT_MAP_AI_TOURNAMENT } : {}
}


/**
 * Mémoire des ennemis (`EnemyMemory`) et point d'entrée de ses modules (fiche 216) : soin attendu `HealModel.ts` ; attribution des
 * coups et des pertes `HitAttribution.ts` ; entrées de la carte de danger lues sur les entités `ThreatInputs.ts` ; socle de la classe
 * (profils, mise à jour au début de mon tour) `EnemyAttribution.ts` (fiche 182). Aucun de ces modules n'importe ce fichier (pas de cycle).
 */
export { NEVER_ATTRIBUTE_DAMAGE } from "./EnemyAttribution.js"
export type { EnemyUpdate } from "./EnemyAttribution.js"
export { healChipsOf, meanHealOf, packetAt, phaseHealOf } from "./HealModel.js"
export type { EnemyHeal, EnemySteal, HealChip, HealPacket } from "./HealModel.js"
export { CRITICAL_FACTOR, DAMAGE_TOLERANCE } from "./HitAttribution.js"
export { nextTurnStats } from "./ThreatInputs.js"
export type { NextTurnStats } from "./ThreatInputs.js"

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

/**
 * Mémoire de l'adversaire : collecte de données uniquement, aucune décision tactique.
 * Les dégâts instantanés (arme, caillou, foudre) n'apparaissent pas dans les effets : l'attribution
 * des coups est une heuristique (voir docs/strategies.md, « Mémoire de l'adversaire »). Profils et mise à jour au début de mon tour :
 * `EnemyAttribution` (socle).
 */
export class EnemyMemory extends EnemyAttribution {
	/** Profils de moi et de mes alliés vivants (une entrée par entité, retirée à la mort). */
	private readonly friendlyProfiles = new Map<number, EntityProfile>()
	/** Carte de danger de mon poireau pour le tour courant (remplacée à chaque tour). */
	private threatMap: ThreatMap | null = null
	/** Entrées ennemies de `threatMap` (même tour), gardées pour `computeTargetZone` ; null sans carte. */
	private threatInputs: readonly ThreatEnemy[] | null = null
	/** Corps de mes alliés de `threatMap` (`ThreatMapOptions.bodies`), repris par `threatMapFor` (mêmes positions). */
	private threatBodies: readonly ThreatBody[] = []
	/** Entités comptées par un item multiplié de `threatMap` (`ThreatMapOptions.others`), reprises par `threatMapFor` ; absentes : aucun. */
	private threatOthers: readonly CountedEntity[] | undefined = undefined
	/** Préparations des ennemis de `threatMap` (`ThreatMapOptions.prepared`), reprises par `threatMapFor` : refaites à chaque carte du tour. */
	private threatPrepared: PreparedStore | null = null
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
	/** Règle « qui me vise » case par case de `threatMap` (`ThreatMapOptions.aims`), reprise par `threatMapFor` ; absente : tout ennemi compte. */
	private threatAims: ThreatMapOptions["aims"] = undefined
	/** Clé de vue de `threatMap` (`sightKeyOf`), reprise par `threatMapFor` et `computeTargetZone` (mêmes positions). */
	private threatSightKey = ""
	/** Soin attendu d'un bulbe ennemi sur son invocateur (`ownerHealOf`, fiche 142), même mémo que `heals`. */
	private readonly ownerHeals = new Map<number, { chips: number; tp: number; heal: number }>()
	/** Lecture des puces d'effet (`effectChipsOf`, fiche 143) : items connus lus, et s'ils en portent une. */
	private readonly effectScans = new Map<number, { chips: number; weapons: number; mine: boolean; any: boolean }>()
	/** Poisons sur moi à la fin de mon dernier tour (`endMyTurn`) : leurs ticks au début du suivant ne sont pas des coups de la phase. */
	private poisonsAtEnd: readonly PoisonMark[] = []
	/** Soins sur la durée sur moi à la fin de mon dernier tour (`endMyTurn`, fiche 221) : la somme de leurs ticks, rendue par `observeLosses`. */
	private healTicksAtEnd = 0
	/** Mes PV à la fin du tour de mon dernier bulbe de la manche `turn` (`afterBulbTurn`, fiche 221) ; null : aucun. */
	private afterBulbs: { readonly turn: number; readonly life: number } | null = null

	/**
	 * À appeler à la fin de MON tour : référence de PV pour mesurer ce que l'ennemi m'inflige ensuite, et photographie
	 * (case, PV) des ennemis vivants donnés pour mesurer ce qu'ils font à leur tour (`recordEnemyTurn`). Annonce de la phase adverse (fiche
	 * 116, relue par `observeLosses`) : pour chacun, mon exposition à ses coups sur ma case finale, sa part de la carte de danger du tour
	 * (`breakdownAt`) sous mes boucliers de fin de tour (`exposureOf`), 0 sans part ou sans carte du tour ; mes poisons en cours et mes soins sur la
	 * durée (fiche 221 : un effet de soin gardé sur moi est périodique, `EffectHeal.applyStartTurn` : un tick de sa valeur au début de mon tour). Mon tour
	 * le presse (fiche 217) si je finis plus près de lui qu'au début de mon tour (`update`) et sur une case où il a une part de la carte.
	 * `allies` : mes poireaux alliés vivants (sans moi ni invocations) ; l'exposition annoncée est multipliée par le facteur de ma part face à cet
	 * ennemi (`LossShare.teamShareOf`), celui que le livre applique à la fraction : la fraction apprise ne dérive pas avec ma position.
	 */
	endMyTurn(me: Me, turn: number, enemies: readonly Entity[] = [], allies: readonly Entity[] = []): void {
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
		const share = teamShareOf(allies)
		for (const enemy of enemies) {
			const profile = this.profiles.get(enemy.id)
			if (profile !== undefined) {
				const cell = { x: enemy.cell.x, y: enemy.cell.y }
				const myCell = { x: me.cell.x, y: me.cell.y }
				const part = parts.find((threat) => threat.enemyId === enemy.id)
				const start = profile.atMyStart
				const pressed = part !== undefined && start !== null && start.turn === turn && manhattan(cell, myCell) < start.distance
				profile.afterMyTurn = { turn, cell, life: enemy.life, myCell, ...(pressed ? { pressed } : {}) }
				profile.announced = part === undefined ? 0
					: exposureOf(part, absolute, relative) * (share === null ? 1 : share(myCell.x, myCell.y, cell.x, cell.y))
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
	 * plafonné). Le soin d'un poireau allié ne se lit pas (aucune fonction du jeu, aucun message) : il reste net. Chacun ajoute sa part et son
	 * exposition (`lossTaken`, `lossAnnounced`, fiche 221), part nulle comprise. Annonces consommées. Null sans référence de mon tour précédent
	 * (premier tour, ou tour précédent non clos : sa perte couvrirait deux phases).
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
				profile.lossTaken += share
				profile.lossAnnounced += exposure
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
	 * tuer avant de tirer (`ThreatMapOptions.bodies`, fiche 210) ; `bodyAllies` les restreint (chasse au colosse : les nôtres seuls,
	 * `ColossusMode.colossusAllies` ; les autres restent des obstacles en place, comme un rocher). Alliés et ennemis qui jouent entre moi et un tireur sont ses corps partis
	 * (`departureOf`, fiche 212) : sa zone et sa vue les ignorent. `scored` : ennemis dont le danger compte (`ThreatTargets.aimingAt` en équipe) ; `aims` : la même règle case par case (tournoi d'IA) ;
	 * les autres restent obstacles et corps.
	 */
	updateThreatMap(
		me: Me, enemies: readonly Entity[], turn: number, chests: readonly ChestView[] = [], allies: readonly Entity[] = [],
		bodyAllies: readonly Entity[] = allies, scored: readonly Entity[] = enemies, aims?: ThreatMapOptions["aims"]
	): ThreatUpdate | null {
		// Une exception plus bas ne doit pas laisser la carte du tour précédent passer pour celle du tour courant.
		this.threatMap = null
		this.threatInputs = null
		this.threatPrepared = null
		this.threatAims = aims
		const mine = this.getReachable(me.id)
		if (mine === null || mine.turn !== turn) {
			return null
		}
		const inputs = this.enemyInputs(me, scored, turn, departureOf(me, [...allies, ...enemies]))
		this.threatSightKey = sightKeyOf(me.id, [allies, enemies, chests])
		const bodies = bodiesOf(me.id, bodyAllies)
		const enemyIds = new Set(enemies.map((enemy) => enemy.id))
		const others = countedOf(inputs, [me, ...allies, ...enemies], enemyIds, chests)
		const prepared: PreparedStore = { owner: me.id, entries: new Map() }
		const map = buildThreatMap(me, mine, inputs, turn, {
			provider: this.sightProvider(this.threatSightKey),
			extraDanger: chests.length > 0 ? chestDangerOf(chests, me.maxLife) : undefined,
			enemyCount: livingCount(enemies), bodies, others, prepared, ...(aims === undefined ? {} : { aims }), ...tournamentCeiling()
		})
		this.threatMap = map
		this.threatPrepared = prepared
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
		const crowded = crowdedMelee(enemies)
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
			const leaps = crowded ? [] : profile.knownChips.filter((chip) => leapOf(chip) !== null && readyNextTurn(chip, enemy, profile))
			const pulls = crowded ? [] : profile.knownChips.filter((chip) => pullOf(chip) !== null && readyNextTurn(chip, enemy, profile))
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
	 * sans son terme de coffre), ligne de vue et préparation des ennemis (`threatPrepared`) partagées avec elle.
	 */
	threatMapFor(me: Me, reachable: ReachableCells, turn: number): ThreatMap | null {
		if (this.threatMap === null || this.threatInputs === null) {
			return null
		}
		return buildThreatMap(me, reachable, this.threatInputs, turn, {
			provider: this.sightProvider(this.threatSightKey), enemyCount: this.threatMap.enemyCount, known: this.threatMap, bodies: this.threatBodies,
			others: this.threatOthers, ...(this.threatPrepared === null ? {} : { prepared: this.threatPrepared }),
			...(this.threatAims === undefined ? {} : { aims: this.threatAims }), ...tournamentCeiling()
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
}
