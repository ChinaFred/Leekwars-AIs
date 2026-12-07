// @version:5.8
// file version: 1
import { describeEnemyTurn, manhattan } from "./EnemyBehavior.js"
import { EnemyHit, EnemyProfile } from "./EnemyProfile.js"
import { featuresOf, infoOf } from "./ShotPlan.js"
import { HealChip, healChipsOf } from "./HealModel.js"
import { idOf, isChipItem, isCompatible, isNewEffect, Item, resolveItem } from "./HitAttribution.js"
import { totalMp, totalTp } from "./ThreatInputs.js"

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

/** Soin d'un ennemi gardé par `EnemyMemory` : nombre de puces connues et PT du calcul, ses puces de soin. */
interface HealMemo { readonly chips: number; readonly tp: number; readonly list: readonly HealChip[] }

/**
 * Socle de la mémoire des ennemis (fiche 182, sorti de `EnemyMemory.ts`, qui l'étend) : profils, premier contact (`identify`) et mise à jour au
 * début de MON tour (`update`) : usages d'items repérés, attribution des coups, suspicion, historique de son tour, soin observé.
 */
export class EnemyAttribution {
	protected readonly profiles = new Map<number, EnemyProfile>()
	protected lastLife: number | null = null
	protected lastLifeTurn = 0
	/**
	 * Puces de soin par ennemi (`healOf`), avec le nombre de puces connues et les PT du calcul : relues à chaque recherche du livre, elles ne
	 * changent que si `knownChips` grandit (`observeChip`) ou si ses PT changent ; sagesse et puces sont fixes.
	 */
	private readonly heals = new Map<number, HealMemo>()
	/** PT du prochain tour de chaque ennemi (`nextTurnStats`), lus à la dernière carte de danger (`enemyInputs`) ; absents : inconnus. */
	protected readonly nextTp = new Map<number, number>()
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

	protected healMemo(enemyId: number, profile: EnemyProfile): HealMemo {
		const tp = this.nextTp.get(enemyId) ?? Number.POSITIVE_INFINITY
		const known = this.heals.get(enemyId)
		if (known !== undefined && known.chips === profile.knownChips.length && known.tp === tp) return known
		const memo: HealMemo = { chips: profile.knownChips.length, tp, list: healChipsOf(profile.knownChips, profile.stats.wisdom, profile.summoned, profile.stats.agility) }
		this.heals.set(enemyId, memo)
		return memo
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
