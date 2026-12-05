// @version:5.8
// file version: 16
import { EnemyAfterMyTurn, EnemyTurnRecord, MAX_TURN_LOG } from "./EnemyBehavior.js"
import { EntityProfile } from "./EntityProfile.js"
import { infoOf } from "./ShotPlan.js"

/** Nombre maximal de coups conservés par ennemi (mémoire bornée). */
export const MAX_HIT_LOG = 20

/**
 * A priori (fiche 116) de la part de ses phases où un ennemi annoncé sur ma case finale me touche, quand je suis le seul poireau de mon camp ;
 * avec `n` poireaux vivants dans mon camp, il partage ses tirs : `LOSS_FIRE_SHARE × n^-LOSS_TEAM_EXPONENT`. Mesuré sur l'archive de J3 à J5.1
 * (f877e74, 8423fa7, ccd531f, ad5441b : tours de Kassbi et de Poireautecteur où la case finale réelle est celle du plan et où un ennemi a joué ;
 * perte de chaque ennemi lue dans `fight.json` : ses coups pendant son tour et le 1er tick du poison qu'il y pose) : 0,706 seul (286 parts
 * annoncées) ; confirmé de J9 à la version 15 (fiche 220).
 */
export const LOSS_FIRE_SHARE = 0.706

/**
 * Partage des tirs d'un ennemi entre `n` poireaux de mon camp (fiche 221) : ma part vaut `n^-LOSS_TEAM_EXPONENT` de celle d'un poireau seul.
 * Archive de J9 à la version 15 (3 832 phases, 381 combats), chaque version jugée avec l'exposant appris sur les autres : 0,4 dans 10 plis sur
 * 11 (0,3 pour la version 11) ; erreur quadratique de la perte prévue par ennemi 95,1 -> 93,9 PV (gain 1,25, intervalle 0,31 à 2,17), subi /
 * prévu en équipe aux tours exposés à 200 et plus 1,46 -> 1,02. Avant : 1/n (exposant 1). Le prorata de mon exposition parmi mes poireaux n'est
 * confirmé qu'avec leurs cases au tour de l'ennemi, que je ne lis pas (lues à la fin de mon tour : gain 0,35, intervalle -0,35 à 1,05).
 */
export const LOSS_TEAM_EXPONENT = 0.4

/**
 * A priori de la part du danger annoncé que je perds quand cet ennemi me touche (`lossFraction`), même relevé : Σ PV perdus / Σ exposition
 * annoncée sur ses 265 tirs = 0,713. En duel, l'a priori de la fraction vaut 0,706 × 0,713 = 0,503 (avant : 0,5 pour tous,
 * `DAMAGE_TAKEN_FRACTION`) ; à deux poireaux, 0,503 × 2^-0,4 = 0,381.
 */
export const LOSS_HIT_SHARE = 0.713

/**
 * Poids de l'a priori de la part de tirs, en phases observées, et de celui de la part du danger prise quand il touche, en tirs observés.
 * Mesuré sur la même archive, chaque version jugée avec un a priori relevé sur les autres : l'écart quadratique de la perte prévue par
 * ennemi varie de moins de 1 % entre 4 et 8 phases et entre 4 et 20 tirs.
 */
export const LOSS_FIRE_WEIGHT = 4
export const LOSS_HIT_WEIGHT = 10

/** Ce qu'un ennemi a fait de ses annonces (`EnemyProfile`) : phases observées, tirs, et sur ses tirs PV perdus et exposition annoncée. */
export interface LossRecord {
	readonly lossPhases: number
	readonly lossHits: number
	readonly lossTaken: number
	readonly lossExposed: number
}

/**
 * Fraction de ma perte attendue sous les coups d'un ennemi (fiche 116, lue par le livre : `BookOptions.lossRateOf`) : part de ses phases où il
 * me touche × part du danger annoncé qu'il prend quand il me touche. Chacune est la moyenne de son a priori (`LOSS_FIRE_SHARE` ×
 * `leeks^-LOSS_TEAM_EXPONENT`, `LOSS_HIT_SHARE`) et de ce qu'il a fait (`record`), pesés par `LOSS_FIRE_WEIGHT` phases et `LOSS_HIT_WEIGHT`
 * tirs ; sans observation (`record` null ou vide), l'a priori exactement. `leeks` : poireaux vivants de mon camp, moi compris (au moins 1).
 */
export function lossFraction(record: LossRecord | null, leeks: number): number {
	const fire = LOSS_FIRE_SHARE * (Number.isFinite(leeks) && leeks > 1 ? Math.pow(leeks, -LOSS_TEAM_EXPONENT) : 1)
	if (record === null) return fire * LOSS_HIT_SHARE
	const p = fire + (record.lossHits - record.lossPhases * fire) / (LOSS_FIRE_WEIGHT + record.lossPhases)
	const r = record.lossHits === 0 || !(record.lossExposed > 0) ? LOSS_HIT_SHARE
		: LOSS_HIT_SHARE + record.lossHits * (record.lossTaken / record.lossExposed - LOSS_HIT_SHARE) / (LOSS_HIT_WEIGHT + record.lossHits)
	return p * r
}

/**
 * A priori (fiche 149) de la part de son paquet de soin attendu (`HealModel.packetAt`, plafonné à ses PV manquants, vitalité comprise) qu'un
 * ennemi se rend à sa phase. Mesuré sur J9 et J9.2 (de569fe, d4edf84 : 3 369 phases d'un soigneur après un tour de Kassbi ou de
 * Poireautecteur ; soin réel lu dans `fight.json`, actions 103 et 104 de son tour) : Σ réel / Σ attendu = 0,604 (J9 0,682, J9.2 0,523). Sans son
 * vol de vie (fiche 218 : 9,4 % de ce réel, compté à part à la phase simulée, `BeamSteal.phaseSteals`) : 0,604 × 0,906 = 0,55.
 */
export const HEAL_CAST_SHARE = 0.55

/**
 * Poids de l'a priori, en phases observées. Validation croisée entre J9 et J9.2 (chaque version jugée avec l'a priori de l'autre, part apprise
 * au fil du combat sur les lancers repérés par leur recharge, erreur quadratique du soin prévu par phase contre le réel) : J9.2 90,6 PV à 4
 * phases (91,7 à 2, 91,0 à 8 ; ancien modèle 94,1), J9 53,4 (53,4 à 2, 53,9 à 8 ; ancien 62,2).
 */
export const HEAL_CAST_WEIGHT = 4

/** Ce qu'un ennemi a fait de ses paquets de soin attendus (`EnemyProfile`, fiche 149) : phases observées, soin attendu et soin repéré. */
export interface HealRecord {
	readonly healPhases: number
	readonly healExpected: number
	readonly healCast: number
}

/**
 * Part de son paquet de soin attendu qu'un ennemi se rend à une phase (fiche 149, `EnemyHeal.fraction`) : moyenne de l'a priori
 * (`HEAL_CAST_SHARE`) et de ce qu'il a fait (Σ repéré / Σ attendu), pesés par `HEAL_CAST_WEIGHT` phases ; sans observation, l'a priori.
 */
export function healFraction(record: HealRecord | null): number {
	if (record === null || record.healPhases === 0 || !(record.healExpected > 0)) return HEAL_CAST_SHARE
	const seen = record.healCast / record.healExpected
	return HEAL_CAST_SHARE + record.healPhases * (seen - HEAL_CAST_SHARE) / (HEAL_CAST_WEIGHT + record.healPhases)
}

/**
 * Cooldown suivi pour une puce à cooldown infini. Doc officielle de getCooldown :
 * « MAX_TURNS + 2 juste après l'usage » avec MAX_TURNS = 64. On suppose que `Chip.cooldown`
 * vaut -1 pour un cooldown infini (comme getChipCooldown) : non vérifié pour la propriété TS.
 */
export const INFINITE_COOLDOWN = 66

/**
 * - "effect"    : dégâts lus sur un effet actif dont l'ennemi est le lanceur (item connu si résolu) ;
 * - "inferred"  : un seul candidat (arme équipée ou puce offensive prête) est compatible avec la perte de PV ;
 * - "ambiguous" : zéro ou plusieurs candidats compatibles (ou plusieurs ennemis vivants) : item = null.
 */
export type HitSource = "effect" | "inferred" | "ambiguous"

export interface EnemyHit {
	turn: number
	amount: number
	item: Weapon | Chip | null
	source: HitSource
}

export interface EnemyStats {
	strength: number
	agility: number
	wisdom: number
	resistance: number
	science: number
	magic: number
}

/** `count` = nombre d'usages détectés (puce/effet) ou de changements d'arme équipée vue. */
export interface ObservedItem<T extends Weapon | Chip> {
	item: T
	firstTurn: number
	lastTurn: number
	count: number
}

/** Ce que l'on sait d'un ennemi : instantané à l'identification, enrichi par EnemyMemory.update. */
export class EnemyProfile extends EntityProfile implements LossRecord, HealRecord {
	readonly maxLife: number
	/** Invocation (bulbe), lu une fois : cibles des effets qu'il se lance (`selfBoostOf`, `healChipsOf`) et de ceux qui le comptent. */
	readonly summoned: boolean
	/** Son invocateur (`Entity.summoner`, 15 opérations, lu une fois) : le poireau qu'il soigne (fiche 142, `EnemyMemory.expectedOwnerHeal`) ; null : aucun. */
	readonly summoner: number | null
	readonly stats: EnemyStats
	readonly knownWeapons: Weapon[]
	readonly knownChips: Chip[]
	equippedWeapon: Weapon | null
	readonly observedWeapons = new Map<number, ObservedItem<Weapon>>()
	readonly observedChips = new Map<number, ObservedItem<Chip>>()
	readonly hits: EnemyHit[] = []
	/**
	 * Dégâts sur moi qui lui sont attribués, cumulés sur tout le combat (`hits` est borné) : effet dont il est le lanceur, ou perte
	 * de PV quand il était le seul ennemi vivant. Avec plusieurs ennemis vivants, une perte sans effet (coup instantané) n'y entre pas.
	 */
	damageToMe = 0
	/**
	 * Suspect : j'ai perdu des PV sans attribution (plusieurs ennemis vivants, perte non expliquée par un effet) alors qu'il avait un
	 * item offensif connu et pouvait m'atteindre (`EnemyMemory.mayHaveHitMe`). Jamais remis à faux.
	 */
	suspectedHit = false
	/** Historique de ses tours (déplacement, frappe, soin, armure), `MAX_TURN_LOG` au plus ; voir `EnemyBehavior`. */
	readonly turnLog: EnemyTurnRecord[] = []
	/**
	 * Perte attendue apprise pendant le combat (fiche 116, `EnemyMemory.observeLosses`) : mes phases adverses où il était annoncé sur ma case
	 * finale et vivant au début de mon tour suivant (`lossPhases`) ; celles où il m'a touché (`lossHits`, part positive des PV perdus, répartis
	 * entre les ennemis annoncés au prorata de leur exposition), avec ces PV et leur exposition annoncée.
	 */
	lossPhases = 0
	lossHits = 0
	lossTaken = 0
	lossExposed = 0
	/** Mon exposition annoncée à ses coups sur ma case finale à la fin de mon tour `announcedTurn` (`EnemyMemory.endMyTurn`) ; 0 : aucune. */
	announced = 0
	announcedTurn = -1
	/**
	 * Soin appris (fiche 149, `EnemyMemory.observeHeal`) : ses phases observées après un de mes tours où un paquet était attendu ou repéré, le
	 * soin attendu de ces paquets et celui des puces qu'il a lancées (repérées par leur recharge) ; `healAnnounced` : paquet attendu à la fin de
	 * mon tour (`EnemyMemory.endMyTurn`), consommé au début du suivant.
	 */
	healPhases = 0
	healExpected = 0
	healCast = 0
	healAnnounced: { readonly turn: number; readonly expected: number; readonly missing: number } | null = null
	/** Photographie à la fin de mon dernier tour, consommée par la mise à jour suivante. */
	afterMyTurn: EnemyAfterMyTurn | null = null
	/** Distance de ma case à la sienne au début de mon tour `turn` (`EnemyMemory.update`) : dit si mon tour l'a pressé (`endMyTurn`). */
	atMyStart: { turn: number; distance: number } | null = null
	/** Mes tours qui l'ont pressé (fiche 217, `EnemyAfterMyTurn.pressed`) suivis de son tour, et ceux où il s'est éloigné : `keepDistanceRate`. */
	pressedTurns = 0
	keptTurns = 0
	/** Dernier tour pour lequel les cooldowns ont été avancés. */
	lastTurn: number
	/** Dernière observation par « item:cible » d'un effet (détection de nouveaux usages). */
	readonly effectSeen = new Map<string, { turn: number, turns: number }>()
	private readonly cooldowns = new Map<number, number>()

	constructor(entity: Entity, turn: number) {
		super(entity, turn)
		this.maxLife = entity.maxLife
		this.summoned = entity.summoned === true
		this.summoner = this.summoned ? entity.summoner?.id ?? null : null
		this.stats = {
			strength: entity.strength,
			agility: entity.agility,
			wisdom: entity.wisdom,
			resistance: entity.resistance,
			science: entity.science,
			magic: entity.magic
		}
		this.lastTurn = turn
		this.knownWeapons = [...(entity.weapons ?? [])]
		this.knownChips = [...(entity.chips ?? [])]
		this.equippedWeapon = entity.weapon ?? null
	}

	/** Retourne true si l'arme est vue pour la première fois. */
	observeWeapon(weapon: Weapon, turn: number, countUse: boolean): boolean {
		const seen = this.observedWeapons.get(weapon.id)
		if (seen === undefined) {
			this.observedWeapons.set(weapon.id, { item: weapon, firstTurn: turn, lastTurn: turn, count: 1 })
			if (!this.knownWeapons.some((known) => known.id === weapon.id)) {
				this.knownWeapons.push(weapon)
			}
			return true
		}
		seen.lastTurn = turn
		if (countUse) {
			seen.count++
		}
		return false
	}

	/** Retourne true si la puce est vue pour la première fois. */
	observeChip(chip: Chip, turn: number): boolean {
		const seen = this.observedChips.get(chip.id)
		if (seen === undefined) {
			this.observedChips.set(chip.id, { item: chip, firstTurn: turn, lastTurn: turn, count: 1 })
			if (!this.knownChips.some((known) => known.id === chip.id)) {
				this.knownChips.push(chip)
			}
			return true
		}
		seen.lastTurn = turn
		seen.count++
		return false
	}

	addHit(hit: EnemyHit): void {
		this.hits.push(hit)
		if (this.hits.length > MAX_HIT_LOG) {
			this.hits.splice(0, this.hits.length - MAX_HIT_LOG)
		}
	}

	addTurnRecord(record: EnemyTurnRecord): void {
		this.turnLog.push(record)
		if (this.turnLog.length > MAX_TURN_LOG) {
			this.turnLog.splice(0, this.turnLog.length - MAX_TURN_LOG)
		}
	}

	/** Pose le cooldown suivi après un usage détecté (rien si la puce n'a pas de cooldown). */
	startCooldown(chip: Chip): void {
		const base = infoOf(chip).cooldown ?? 0
		if (base === 0) {
			return
		}
		this.cooldowns.set(chip.id, base < 0 ? INFINITE_COOLDOWN : base)
	}

	/** Avance les cooldowns suivis jusqu'à `turn` (1 par tour écoulé, minimum 0). */
	advanceTo(turn: number): void {
		const delta = turn - this.lastTurn
		if (delta <= 0) {
			return
		}
		this.lastTurn = turn
		for (const [chipId, remaining] of this.cooldowns) {
			if (remaining - delta <= 0) {
				this.cooldowns.delete(chipId)
			} else {
				this.cooldowns.set(chipId, remaining - delta)
			}
		}
	}

	/** Cooldown restant estimé (0 = prête ou jamais vue utilisée). */
	getCooldown(chip: Chip): number {
		return this.cooldowns.get(chip.id) ?? 0
	}

	/** Prête maintenant : sert à attribuer le coup du tour passé. */
	isChipReady(chip: Chip): boolean {
		return this.getCooldown(chip) === 0
	}

	/** Prête à son prochain tour : le moteur retire toute recharge ≤ 1 au début du tour du lanceur. */
	isChipReadyNextTurn(chip: Chip): boolean {
		return this.getCooldown(chip) <= 1
	}
}
