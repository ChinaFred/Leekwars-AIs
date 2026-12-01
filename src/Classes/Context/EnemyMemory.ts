// @version:5.8
// file version: 43
import { ChestView, chestDangerOf } from "./ChestDanger.js"
import { assessStance, describeEnemyTurn, EnemyStanceReport, manhattan } from "./EnemyBehavior.js"
import { EnemyHit, EnemyProfile, lossFraction } from "./EnemyProfile.js"
import { EntityProfile } from "./EntityProfile.js"
import { computeReachableCells, ReachableCells } from "./ReachableCells.js"
import { sideOf } from "./Targets.js"
import {
	featuresOf, infoOf, isMpBoostType, isPowerBoostType, isStrengthBoostType, isTpBoostType, mpBoostOf, multipliesTargets, strengthBoostOf, threatens,
	tpBoostOf
} from "./ShotPlan.js"
import {
	BodyRef, buildTargetZone, buildThreatMap, CountedEntity, EnemyThreat, GeometricShotCells, ThreatBody, ThreatEnemy, ThreatMap, ThreatMapOptions
} from "./ThreatMap.js"

/** Multiplicateur de coup critique : constante officielle CRITICAL_FACTOR = 1.3. */
export const CRITICAL_FACTOR = 1.3

/** Marge (en PV) sur les bornes de dégâts pour l'arrondi du moteur. */
export const DAMAGE_TOLERANCE = 1

/**
 * Valeur de `aliveEnemies` pour `EnemyMemory.update` quand une perte de PV ne doit JAMAIS être imputée à l'entité
 * observée (un coffre) : elle reste journalisée « ambiguous », comme avec plusieurs ennemis vivants.
 */
export const NEVER_ATTRIBUTE_DAMAGE = Number.POSITIVE_INFINITY

type Item = Weapon | Chip

/** PT qu'une phase adverse simulée retire des tirs d'un ennemi pour son soin (`less`), avec leur probabilité (`weight`, somme 1). */
export interface HealTp { readonly less: number; readonly weight: number }

/** Soin attendu d'un ennemi par tour et les PT qu'il prend à ses tirs, du même choix de lancers (`healModelOf`). */
export interface HealModel {
	readonly heal: number
	readonly spent: readonly HealTp[]
}

const NO_SPENT: readonly HealTp[] = [{ less: 0, weight: 1 }]
const NO_HEAL: HealModel = { heal: 0, spent: NO_SPENT }

/** Puce de soin candidate d'un tour (`healModelOf`) : soin moyen d'un lancer, PT payés (0 : coût illisible), cadence, lancers par tour. */
interface HealOption { readonly heal: number; readonly paid: number; readonly rate: number; readonly uses: number; readonly perTp: number }

/**
 * Soin attendu d'un ennemi par tour (livre : phase adverse de chaque tour simulé, `BookBeam.nextState`) et les PT qu'il prend à ses tirs
 * (`spent`, relus à PT réduits par `ThreatMap.withFewerTp`), tous deux du même choix de lancers. Puces de soin (features `HEAL`) : soin
 * moyen × (1 + sagesse / 100). Une puce est prête à une phase avec la probabilité 1 / max(1, cooldown de base), indépendamment des autres
 * (une puce ne se relance qu'à son cooldown) ; sans recharge (cooldown 0), elle se relance dans le tour jusqu'à `maxUses` fois (-1 : sans
 * limite ; moteur `State.useChip`), sinon une fois. Fiche 211 : à chaque phase, l'ennemi lance ses puces prêtes par soin par PT
 * décroissant (ordre des puces à égalité), autant de fois qu'elles tiennent dans ses PT du prochain tour (`tp`, `nextTurnStats`) ; une
 * puce à coût illisible (non fini ou ≤ 0) ne prend aucun PT ; PT inconnus (`tp` infini) : chaque puce une fois, sans borne. Sagesse de
 * BASE (`EnemyProfile.stats`) : ses boosts de sagesse ne sont pas modélisés (Leekay : cure 139 sous Connaissance, la surestimer ferait
 * attendre Kassbi). Ni critique (× 1,3 occasionnel), ni soins de ses bulbes ; une puce à cooldown infini (< 0, une fois par combat) ne
 * compte pas. Ryüku (sagesse 160, 1290bf4) : cure attendue 99-120, observée 105 en moyenne.
 */
export function healModelOf(chips: readonly Chip[], wisdom: number, tp: number = Number.POSITIVE_INFINITY): HealModel {
	const scale = 1 + (Number.isFinite(wisdom) && wisdom > 0 ? wisdom : 0) / 100
	const options: HealOption[] = []
	for (const chip of chips) {
		const info = infoOf(chip)
		const base = info.cooldown
		const cooldown = base !== undefined && Number.isFinite(base) ? base : 0
		if (cooldown < 0) continue
		let mean = 0
		for (const feature of featuresOf(chip)) if (feature.type === Effect.HEAL) mean += (feature.minValue + feature.maxValue) / 2
		if (!(mean > 0)) continue
		const maxUses = info.maxUses
		const uses = cooldown !== 0 || typeof maxUses !== "number" ? 1 : maxUses === -1 ? Number.POSITIVE_INFINITY : maxUses
		if (!(uses > 0)) continue
		const paid = Number.isFinite(info.cost) && info.cost > 0 ? info.cost : 0
		const heal = mean * scale
		options.push({ heal, paid, rate: 1 / Math.max(1, cooldown), uses, perTp: paid > 0 ? heal / paid : Number.POSITIVE_INFINITY })
	}
	if (options.length === 0) return NO_HEAL
	options.sort((a, b) => a.perTp === b.perTp ? 0 : b.perTp > a.perTp ? 1 : -1)
	const bounded = Number.isFinite(tp)
	// PT dépensés par le soin → probabilité, après chaque puce dans l'ordre : son choix ne dépend que des PT restants et de sa recharge.
	let spread = new Map<number, number>([[0, 1]])
	let heal = 0
	for (const option of options) {
		const next = new Map<number, number>()
		for (const [spent, weight] of spread) {
			const casts = !bounded ? 1 : option.paid === 0 ? (Number.isFinite(option.uses) ? option.uses : 1)
				: Math.min(option.uses, Math.floor((tp - spent) / option.paid))
			if (option.rate < 1) next.set(spent, (next.get(spent) ?? 0) + weight * (1 - option.rate))
			heal += weight * option.rate * casts * option.heal
			const after = spent + casts * option.paid
			next.set(after, (next.get(after) ?? 0) + weight * option.rate)
		}
		spread = next
	}
	return { heal, spent: [...spread].map(([less, weight]) => ({ less, weight })) }
}

/** Soin attendu d'un ennemi par tour (`healModelOf`). */
export function expectedHealOf(chips: readonly Chip[], wisdom: number, tp: number = Number.POSITIVE_INFINITY): number {
	return healModelOf(chips, wisdom, tp).heal
}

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
	 * Soin attendu par ennemi et ses PT (`expectedHeal`, `healSpent`), avec le nombre de puces connues et les PT du calcul : relu à chaque
	 * état simulé du livre, il ne change que si `knownChips` grandit (`observeChip`) ou si ses PT changent ; sagesse et puces sont fixes.
	 */
	private readonly heals = new Map<number, { chips: number; tp: number; model: HealModel }>()
	/** PT du prochain tour de chaque ennemi (`nextTurnStats`), lus à la dernière carte de danger (`enemyInputs`) ; absents : inconnus. */
	private readonly nextTp = new Map<number, number>()
	/** Poisons sur moi à la fin de mon dernier tour (`endMyTurn`) : leurs ticks au début du suivant ne sont pas des coups de la phase. */
	private poisonsAtEnd: readonly PoisonMark[] = []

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
		return result
	}

	/**
	 * À appeler à la fin de MON tour : référence de PV pour mesurer ce que l'ennemi m'inflige ensuite, et photographie
	 * (case, PV) des ennemis vivants donnés pour mesurer ce qu'ils font à leur tour (`recordEnemyTurn`). Annonce de la phase adverse (fiche
	 * 116, relue par `observeLosses`) : pour chacun, mon exposition à ses coups sur ma case finale, sa part de la carte de danger du tour
	 * (`breakdownAt`) sous mes boucliers de fin de tour (`exposureOf`), 0 sans part ou sans carte du tour ; et mes poisons en cours.
	 */
	endMyTurn(me: Me, turn: number, enemies: readonly Entity[] = []): void {
		this.lastLife = me.life
		this.lastLifeTurn = turn
		this.poisonsAtEnd = poisonsOn(me)
		const map = this.threatMap
		const parts = map !== null && map.turn === turn && map.entityId === me.id ? map.breakdownAt(me.cell) : []
		const absolute = me.absoluteShield || 0
		const relative = Math.min(100, me.relativeShield || 0)
		for (const enemy of enemies) {
			const profile = this.profiles.get(enemy.id)
			if (profile !== undefined) {
				profile.afterMyTurn = {
					turn,
					cell: { x: enemy.cell.x, y: enemy.cell.y },
					life: enemy.life,
					myCell: { x: me.cell.x, y: me.cell.y }
				}
				const part = parts.find((threat) => threat.enemyId === enemy.id)
				profile.announced = part === undefined ? 0 : exposureOf(part, absolute, relative)
				profile.announcedTurn = turn
			}
		}
	}

	/**
	 * Au début de MON tour (fiche 116) : PV perdus pendant la phase adverse, PV de fin de mon tour précédent (`endMyTurn`) moins mes PV, sans
	 * les ticks de mes poisons d'avant (`oldTicks`), plancher 0 (un soin reçu pendant la phase les réduit). Le jeu ne nomme pas l'auteur d'un
	 * coup instantané (`attributeDamage`) : ils sont répartis entre les ennemis vivants annoncés sur ma case finale, au prorata de leur
	 * exposition annoncée. Chacun compte une phase (`lossPhases`) et, si sa part est positive, un tir, avec sa part et son exposition. Annonces
	 * consommées. Null sans référence de mon tour précédent (premier tour, ou tour précédent non clos : sa perte couvrirait deux phases).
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
		const lost = Math.max(0, reference - me.life - oldPoison)
		return {
			lost, oldPoison, enemies: announced.map(({ enemy, profile, exposure }) => {
				const share = lost * exposure / total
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

	/** PV perdus depuis la fin de mon tour précédent (`endMyTurn`), nets des soins reçus ; 0 au premier tour. */
	lifeLostSinceMyTurn(me: Me): number {
		return this.lastLife === null ? 0 : Math.max(0, this.lastLife - me.life)
	}

	/**
	 * Soin attendu par tour (`healModelOf` sur ses puces connues, identifiées et observées, sous ses PT du prochain tour lus à la dernière
	 * carte de danger : `nextTp`) ; 0 pour un ennemi inconnu. Mémorisé par ennemi tant que ses puces connues et ses PT ne changent pas.
	 */
	expectedHeal(enemyId: number): number {
		return this.healModel(enemyId).heal
	}

	/** PT que ce soin prend à ses tirs (`healModelOf`, même choix de lancers et même mémo que `expectedHeal`) ; aucun pour un ennemi inconnu. */
	healSpent(enemyId: number): readonly HealTp[] {
		return this.healModel(enemyId).spent
	}

	private healModel(enemyId: number): HealModel {
		const profile = this.profiles.get(enemyId)
		if (profile === undefined) return NO_HEAL
		const tp = this.nextTp.get(enemyId) ?? Number.POSITIVE_INFINITY
		const known = this.heals.get(enemyId)
		if (known !== undefined && known.chips === profile.knownChips.length && known.tp === tp) return known.model
		const model = healModelOf(profile.knownChips, profile.stats.wisdom, tp)
		this.heals.set(enemyId, { chips: profile.knownChips.length, tp, model })
		return model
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
			// Boosts de force, de PT et de PM (fiche 210 : ses PM gagnés élargissent ses cases de tir, `ThreatEnemy.boosts`).
			const boosts = profile.knownChips.filter((chip) =>
				(strengthBoostOf(chip, science) > 0 || tpBoostOf(chip, science) > 0 || mpBoostOf(chip, science) > 0) && readyNextTurn(chip, enemy, profile))
			// PT de son prochain tour, armé ou non : ils bornent son soin attendu (`healModel`, fiche 211).
			const stats = nextTurnStats(enemy)
			this.nextTp.set(enemy.id, stats.tp)
			if ((weapon === null || !threatens(weapon)) && otherWeapons.length === 0 && chips.length === 0) {
				continue
			}
			const gone = departed(enemy)
			// Lus seulement pour un item multiplié par le nombre de cibles (ses cibles le comptent-elles, lesquelles sont ses alliées : `targetCount`).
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
				science,
				magic: enemy.magic ?? 0,
				power: stats.power,
				life,
				summoned: multiplied && enemy.summoned === true,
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
		profile.addTurnRecord(describeEnemyTurn(
			turn, before, { cell: entity.cell, life: entity.life }, uses, attributable ? hit.amount : 0
		))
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
	 * Aucune API ne dit qui a porté un coup instantané (doc officielle : `Effect.caster` pour les effets sur la durée seulement, pas
	 * d'historique des actions). Avec plusieurs ennemis vivants, si ma perte de PV depuis la fin de mon tour n'est pas expliquée par
	 * les effets de dégâts ou de poison sur moi (tous lanceurs), l'ennemi devient suspect s'il a un item offensif connu (dégâts ou
	 * poison) et pouvait m'atteindre : distance (sa case et la mienne à la fin de mon tour, sinon les cases actuelles) <= PM + portée
	 * max de ces items, sans ligne de vue (règle prudente). PM : ceux du tour qu'il vient de jouer (`totalMp`, sans retrancher un boost
	 * qui expire : il était actif pendant ce tour). Combats archivés : 5 bulbes sur 5 qui ont frappé Kassbi repérés
	 * (55082494 « Death Is Coming » dès le tour 17, avant ses 92 PV), 3 faux suspects sur 51 bulbes inoffensifs. Renvoie vrai s'il
	 * le devient à cet appel.
	 */
	private suspect(profile: EnemyProfile, entity: Entity, me: Me, turn: number, aliveEnemies: number): boolean {
		if (profile.suspectedHit || this.lastLife === null || aliveEnemies <= 1 || aliveEnemies === NEVER_ATTRIBUTE_DAMAGE) return false
		let unexplained = this.lastLife - me.life
		for (const effect of me.effects ?? []) {
			if (effect.type === Effect.DAMAGE || effect.type === Effect.POISON) unexplained -= effect.value
		}
		if (unexplained <= 0) return false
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

/** Entité vue par la clé de ligne de vue : un coffre (`ChestView`) n'a pas d'id. */
/** Ennemis vivants distincts de la liste (même filtre que `enemyInputs`), armés ou non : `ThreatMap.enemyCount`. */
function livingCount(enemies: readonly Entity[]): number {
	return new Set(enemies.filter((enemy) => enemy.life > 0).map((enemy) => enemy.id)).size
}

type Occupant = { readonly id?: number; readonly life: number; readonly cell: Cell | null }

/** Corps partis d'un tireur (`departureOf`) : ceux qui ne bouchent plus sa vue ni ses chemins. */
type Departure = (shooter: Entity) => readonly BodyRef[]

const NO_DEPARTED: readonly BodyRef[] = []

/** Rang lisible dans l'ordre de jeu (`Entity.turnOrder`) ; null : absent (mock), entité morte, valeur non entière ou ≤ 0. */
function rankOf(entity: Entity): number | null {
	const rank = entity.turnOrder
	return typeof rank === "number" && Number.isInteger(rank) && rank > 0 ? rank : null
}

/**
 * Corps partis de la carte de `owner` (fiche 212) : pour un tireur, les entités vivantes de `entities` autres que `owner` et que lui qui
 * jouent après `owner` et avant lui (ordre cyclique : manche en cours ou suivante ; moteur : une invocation joue juste après son
 * invocateur, dès sa manche), sauf une entité statique (`isStatic` : ni déplacée ni déplaçable). Quand il tirera, elles auront joué : sa
 * zone et sa vue ignorent leur case. Majorant : la case où elles s'arrêtent n'est pas simulée (elle pourrait le gêner). Rang lu une fois
 * par entité (`turnOrder`, 30 opérations), `isStatic` (15) et la case seulement pour une entité qui joue avant un tireur. Rang illisible
 * (mock sans ordre, entité morte) : l'entité n'est ni corps parti ni tireur à corps partis ; celui de `owner` : aucun corps parti.
 */
function departureOf(owner: Entity, entities: readonly Entity[]): Departure {
	const mine = rankOf(owner)
	if (mine === null) return () => NO_DEPARTED
	const ranks = new Map<number, number | null>([[owner.id, null]])
	const others: Entity[] = []
	let last = mine
	for (const entity of entities) {
		if (ranks.has(entity.id) || !(entity.life > 0)) continue
		const rank = rankOf(entity)
		ranks.set(entity.id, rank === mine ? null : rank)
		if (rank === null || rank === mine) continue
		others.push(entity)
		last = Math.max(last, rank)
	}
	// Places après `owner` : 1 pour l'entité qui le suit ; la manche suivante reprend après la dernière place.
	const after = (rank: number): number => rank > mine ? rank - mine : rank - mine + last
	const bodies = new Map<number, BodyRef | null>()
	const bodyOf = (entity: Entity): BodyRef | null => {
		let body = bodies.get(entity.id)
		if (body === undefined) {
			const cell = entity.isStatic === true ? null : entity.cell
			bodies.set(entity.id, body = cell ? { id: entity.id, x: cell.x, y: cell.y } : null)
		}
		return body
	}
	return (shooter) => {
		const rank = ranks.has(shooter.id) ? ranks.get(shooter.id)! : rankOf(shooter)
		if (rank === null || rank === mine) return NO_DEPARTED
		const limit = after(rank)
		let gone: BodyRef[] | null = null
		for (const entity of others) {
			if (entity.id === shooter.id || after(ranks.get(entity.id)!) >= limit) continue
			const body = bodyOf(entity)
			if (body !== null) (gone ??= []).push(body)
		}
		return gone ?? NO_DEPARTED
	}
}

/**
 * Corps de la carte de `ownerId` (`ThreatMapOptions.bodies`, fiche 210) : entités vivantes de `entities` autres que lui et que les ennemis
 * `enemyIds`, une fois chacune ; PV, invocation et boucliers lus maintenant (accesseurs, quelques entités).
 */
function bodiesOf(ownerId: number, entities: readonly Entity[], enemyIds: ReadonlySet<number> | null = null): ThreatBody[] {
	const bodies: ThreatBody[] = []
	const seen = new Set<number>([ownerId])
	for (const entity of entities) {
		if (seen.has(entity.id) || !(entity.life > 0) || enemyIds?.has(entity.id) === true) continue
		const cell = entity.cell
		if (!cell) continue
		seen.add(entity.id)
		bodies.push({
			id: entity.id, cell, x: cell.x, y: cell.y, life: entity.life, summoned: entity.summoned === true,
			absoluteShield: entity.absoluteShield ?? 0, relativeShield: entity.relativeShield ?? 0
		})
	}
	return bodies
}

/**
 * Entités comptées par un item multiplié par le nombre de cibles (`ThreatMapOptions.others`) : vivantes de `entities` (une fois chacune ;
 * camp lu, `sideOf`, fiche 213 : en battle royale, un autre ennemi n'est pas l'allié du tireur ; illisible : deux camps, celui des ennemis
 * étant `enemyIds`) et coffres (ennemis de tous, ids négatifs), à leur case actuelle. Undefined, sans lire une seule entité, si aucune arme
 * ni puce des `inputs` n'est multipliée (`multipliesTargets`).
 */
function countedOf(
	inputs: readonly ThreatEnemy[], entities: readonly Entity[], enemyIds: ReadonlySet<number>, chests: readonly ChestView[]
): CountedEntity[] | undefined {
	if (!inputs.some((input) => [input.weapon, ...input.otherWeapons ?? [], ...input.chips].some((item) => item !== null && multipliesTargets(item)))) {
		return undefined
	}
	const counted: CountedEntity[] = []
	const seen = new Set<number>()
	for (const entity of entities) {
		if (seen.has(entity.id) || !(entity.life > 0) || !entity.cell) continue
		seen.add(entity.id)
		const side = sideOf(entity)
		counted.push({ id: entity.id, x: entity.cell.x, y: entity.cell.y, summoned: entity.summoned === true, enemy: enemyIds.has(entity.id),
			...(side === null ? {} : { side }) })
	}
	chests.forEach((chest, i) => {
		if (chest.life > 0) counted.push({ id: -1 - i, x: chest.cell.x, y: chest.cell.y, summoned: false, enemy: false })
	})
	return counted
}

/**
 * Clé du cache de ligne de vue : cases (id, triés) occupées par une entité vivante des `lists` autre que `ignoredId` (l'appelant, ou
 * l'entité ignorée par `Field.lineOfSight` : sa case ne bloque pas). Seule l'occupation compte pour la ligne de vue : mêmes cases
 * occupées, même clé, quelle que soit la façon de lister les entités (doublons compris).
 */
function sightKeyOf(ignoredId: number, lists: readonly (readonly Occupant[] | null)[]): string {
	const cells = new Set<number>()
	for (const list of lists) {
		for (const entity of list ?? []) {
			if (entity.id !== ignoredId && entity.life > 0 && entity.cell) cells.add(entity.cell.id)
		}
	}
	return [...cells].sort((a, b) => a - b).join(";")
}

/** PT, PM, force et puissance d'une entité au début de son prochain tour (`nextTurnStats`). */
export interface NextTurnStats {
	readonly tp: number
	readonly mp: number
	readonly strength: number
	readonly power: number
}

/**
 * PT et PM totaux d'une entité lue hors de son tour : `maxTP`/`maxMP` (moteur `getTotalTP`/`getTotalMP`, boosts et entraves en cours
 * compris) s'ils sont lisibles, sinon `tp`/`mp`, qui valent ce total hors de son tour (`Entity.endTurn` remet à zéro les PT et PM
 * dépensés). Seul accesseur lu quand le total est lisible (15 opérations chacun).
 */
function totalTp(entity: Entity): number {
	const total = entity.maxTP
	return typeof total === "number" && Number.isFinite(total) ? total : entity.tp ?? 0
}

function totalMp(entity: Entity): number {
	const total = entity.maxMP
	return typeof total === "number" && Number.isFinite(total) ? total : entity.mp ?? 0
}

/**
 * État d'une entité au début de son prochain tour, lue hors de son tour : PT et PM totaux (`totalTp`, `totalMp`), force et puissance
 * courantes (`power`, 15 opérations, absente des objets factices : 0), chacun diminué des boosts de la même caractéristique qu'elle s'est
 * lancés et dont `turns` vaut 1 (moteur `Entity.startTurn` : un effet non périodique perd un tour au début du tour de son lanceur et
 * disparaît à 0). Un boost lancé par une autre entité, ou à `turns` > 1, reste compté ; une entrave aussi. Une seule lecture de
 * `effects` (25 opérations). Pour le tour qu'elle vient de jouer (`suspect`, `isCompatible`), lire les totaux sans rien retrancher.
 */
export function nextTurnStats(entity: Entity): NextTurnStats {
	let tp = totalTp(entity)
	let mp = totalMp(entity)
	let strength = entity.strength ?? 0
	const read = entity.power
	let power = typeof read === "number" && Number.isFinite(read) ? read : 0
	for (const effect of entity.effects ?? []) {
		if (effect.turns !== 1 || idOf(effect.caster) !== entity.id) continue
		if (isTpBoostType(effect.type)) tp -= effect.value
		else if (isMpBoostType(effect.type)) mp -= effect.value
		else if (isStrengthBoostType(effect.type)) strength -= effect.value
		else if (isPowerBoostType(effect.type)) power -= effect.value
	}
	return { tp: Math.max(0, tp), mp: Math.max(0, mp), strength, power }
}

/**
 * Puce de `enemy` utilisable à son prochain tour : le moteur retire au début du tour du lanceur toute recharge ≤ 1. Valeur du moteur
 * (`currentCooldownOf`, 30 opérations) si elle est lisible, sinon recharge suivie par la mémoire (objets factices des tests).
 */
function readyNextTurn(chip: Chip, enemy: Entity, profile: EnemyProfile): boolean {
	const left = typeof chip.currentCooldownOf === "function" ? chip.currentCooldownOf(enemy) : undefined
	return typeof left === "number" ? left <= 1 : profile.isChipReadyNextTurn(chip)
}

function isChipItem(item: Item): item is Chip {
	return "cooldown" in item || "currentCooldown" in item
}

/** Id d'une entité/item donné soit par un objet soit par un id numérique (forme non précisée par la doc). */
function idOf(value: Entity | Item | number | null | undefined): number | null {
	if (value === null || value === undefined) {
		return null
	}
	return typeof value === "number" ? value : value.id
}

/** Poison en cours sur moi : lanceur, item et valeur d'un tick (`Effect.value`). */
interface PoisonMark { readonly caster: number | null; readonly item: number | null; readonly value: number }

function poisonsOn(me: Me): PoisonMark[] {
	const marks: PoisonMark[] = []
	for (const effect of me.effects ?? []) {
		if (effect.type === Effect.POISON) marks.push({ caster: idOf(effect.caster), item: idOf(effect.item), value: effect.value })
	}
	return marks
}

/**
 * Ticks, au début de mon tour, de mes poisons posés avant la fin de mon tour précédent (`before`) : chaque poison encore sur moi (`now`) de
 * même lanceur et même item en compte un, au plus sa valeur d'alors (un poison empilé pendant la phase garde l'excédent dans la perte). Un
 * poison posé pendant la phase n'y est pas : son 1er tick est compté dans le danger annoncé (`EnemyThreat.damage`).
 */
function oldTicks(before: readonly PoisonMark[], now: readonly PoisonMark[]): number {
	const left = [...before]
	let total = 0
	for (const mark of now) {
		const i = left.findIndex((old) => old.caster === mark.caster && old.item === mark.item)
		if (i < 0) continue
		total += Math.min(left[i]!.value, mark.value)
		left.splice(i, 1)
	}
	return total
}

/**
 * Mon exposition à la part d'un ennemi sous mes boucliers (`absolute`, `relative` plafonné à 100), même règle que le livre
 * (`BookBeam.shieldedExposure`, moteur `EffectDamage`) : chaque coup connu (`EnemyThreat.hits`) perd le relatif puis l'absolu, moins la
 * vulnérabilité que son plan pose, plancher 0, le poison passe ; coups inconnus : la borne d'une déduction. Sous des boucliers positifs,
 * jamais plus que la part.
 */
function exposureOf(part: EnemyThreat, absolute: number, relative: number): number {
	const damage = part.damage
	if (absolute === 0 && relative === 0) return damage
	const hits = part.hits
	if (hits === undefined) return damage - Math.min(damage, absolute + damage * relative / 100)
	let exposed = 0
	for (const hit of hits) {
		exposed += hit.count * (!hit.shielded ? hit.amount
			: Math.max(0, hit.amount * (1 - (relative - (hit.relative ?? 0)) / 100) - (absolute - (hit.absolute ?? 0))))
	}
	return absolute >= 0 && relative >= 0 ? Math.min(damage, exposed) : exposed
}

/**
 * Objet fourni : utilisé tel quel. Id numérique : retrouvé parmi les armes/puces connues de l'ennemi,
 * seulement si un unique item correspond (les espaces d'ids armes/puces peuvent se recouvrir).
 */
function resolveItem(profile: EnemyProfile, raw: Item | number | null | undefined): Item | null {
	if (raw === null || raw === undefined) {
		return null
	}
	if (typeof raw === "object") {
		return raw
	}
	const chips = profile.knownChips.filter((chip) => chip.id === raw)
	const weapons = profile.knownWeapons.filter((weapon) => weapon.id === raw)
	return chips.length + weapons.length === 1 ? (chips[0] ?? weapons[0] ?? null) : null
}

/**
 * Un effet déjà vu et toujours actif n'est pas un nouvel usage. Nouvel usage si : jamais vu,
 * ou expiré depuis, ou durée restante supérieure à celle attendue (relancé). Effet permanent (turns < 0) : une seule fois.
 * `turns` est la plus grande durée restante des effets de l'item sur cette cible dans l'appel courant.
 */
function isNewEffect(profile: EnemyProfile, key: string, turn: number, turns: number): boolean {
	const previous = profile.effectSeen.get(key)
	profile.effectSeen.set(key, { turn, turns })
	if (previous === undefined) {
		return true
	}
	if (turns < 0 || previous.turns < 0) {
		return false
	}
	const expected = previous.turns - (turn - previous.turn)
	return expected <= 0 || turns > expected
}

function baseDamage(item: Item): { min: number, max: number } {
	let min = 0
	let max = 0
	for (const feature of featuresOf(item)) {
		if (feature.type === Effect.DAMAGE) {
			min += feature.minValue
			max += feature.maxValue
		}
	}
	return { min, max }
}

/**
 * Plage de dégâts plausible : min = valeur min × (1 + force/100) pour 1 utilisation sans critique ;
 * max = valeur max × (1 + force/100) × CRITICAL_FACTOR × utilisations × tours écoulés.
 * Utilisations par tour : floor(PT du tour joué / coût) pour une arme ; 1 pour une puce à cooldown.
 * Les boucliers réduisent les dégâts reçus et peuvent faire sortir la perte observée de la plage.
 */
function isCompatible(item: Item, amount: number, strength: number, tpBudget: number, elapsedTurns: number): boolean {
	const base = baseDamage(item)
	if (base.max <= 0) {
		return false
	}
	const scale = 1 + strength / 100
	const info = infoOf(item)
	const limitedByCooldown = isChipItem(item) && (info.cooldown ?? 0) !== 0
	const usesPerTurn = limitedByCooldown ? 1 : Math.max(1, Math.floor(tpBudget / Math.max(1, info.cost)))
	const min = base.min * scale
	const max = base.max * scale * CRITICAL_FACTOR * usesPerTurn * elapsedTurns
	return amount + DAMAGE_TOLERANCE >= min && amount - DAMAGE_TOLERANCE <= max
}
