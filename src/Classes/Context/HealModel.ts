// @version:5.8
// file version: 10
import { careAt, careBaseOf, criticalChanceOf, healAt } from "./ItemCare.js"
import { allyBits, selfBits, selfLaunchFactor } from "./ItemReach.js"
import { criticalHealOf } from "./RareEffects.js"
import { infoOf } from "./ShotPlan.js"

/**
 * Soin d'un ennemi à ses phases adverses simulées (fiche 149 : par paquet, recharge en cours et vitalité ; fiche 211 : borné par ses PT ; fiche 216 :
 * découpage de `EnemyMemory.ts`), soin moyen d'un bulbe ennemi sur son invocateur (fiche 142, `meanHealOf`) et vol de vie (fiche 218, `enemyStealOf`) ; ligne de journal du soin (`healPhasesText`).
 */

/**
 * Ce qu'un ennemi regagne par ses propres coups (fiche 218) : vol de vie (moteur `EffectDamage` : round(dégâts directs × sagesse / 1000), dégâts plafonnés
 * aux PV de la victime, rien sur lui-même ni à PV pleins) à sa sagesse courante, boosts actifs compris (`wisdom`) ; soin moyen d'un de ses coups critiques
 * (`critHeal`, passif `CRITICAL_TO_HEAL` de chacune de ses armes connues, en main ou non, `RareEffects.criticalHealOf` ; moteur `onCritical` : arme ou
 * puce, avant les dégâts) et sa chance de critique (`critical`, agilité / 1000, 0 sans ce passif).
 */
export interface EnemySteal { readonly wisdom: number; readonly critHeal: number; readonly critical: number }

/** Vol de vie de `enemy` à ses phases (`EnemySteal`), ses armes connues `weapons` (`EnemyProfile.knownWeapons`) ; null : ni sagesse ni ce passif. */
export function enemyStealOf(enemy: Entity, weapons: readonly Weapon[]): EnemySteal | null {
	const wisdom = Number.isFinite(enemy.wisdom) ? Math.max(0, enemy.wisdom) : 0
	const critHeal = criticalHealOf(weapons)
	const critical = critHeal > 0 ? criticalChanceOf(enemy.agility) : 0
	return wisdom > 0 || critical > 0 ? { wisdom, critHeal, critical } : null
}

/**
 * Puce de soin d'un ennemi sur lui-même (fiche 149, `healChipsOf`) : soin d'un lancer (`heal`, non plafonné), vitalité (`vitality`, effet
 * `BOOST_MAX_LIFE` : autant de vie max que de PV, jamais plafonnée), PT payés (`paid`, 0 : coût illisible), recharge de base (`cooldown`, 0 : aucune)
 * et lancers par phase (`uses`).
 */
export interface HealChip {
	readonly chip: Chip
	readonly heal: number
	readonly vitality: number
	readonly paid: number
	readonly cooldown: number
	readonly uses: number
}

/**
 * Soin d'un ennemi à ses phases adverses (fiche 149, `EnemyMemory.healOf`) : ses puces de soin (`healChipsOf`, soin par PT décroissant), ses PT du
 * prochain tour (`tp`, infini : inconnus), la première phase où chaque puce est prête (`ready`, 0 : sa prochaine phase ; `ThreatInputs.readyPhaseOf`)
 * et la part du paquet attendu qu'il se rend (`fraction`, apprise sur `seen` phases observées : `EnemyProfile.healFraction`).
 */
export interface EnemyHeal {
	readonly chips: readonly HealChip[]
	readonly tp: number
	readonly ready: readonly number[]
	readonly fraction: number
	readonly seen?: number
}

/** Paquet d'une phase (`packetAt`) : soin et vitalité des puces lancées, PT qu'elles prennent, puces lancées (bits de `EnemyHeal.chips`). */
export interface HealPacket { readonly heal: number; readonly vitality: number; readonly less: number; readonly cast: number }

const NO_PACKET: HealPacket = { heal: 0, vitality: 0, less: 0, cast: 0 }

/** Lancers d'une puce de recharge `cooldown` dans une phase (moteur `State.useChip`) : sans recharge, jusqu'à `maxUses` (-1 : sans limite), sinon un. */
function usesOf(cooldown: number, maxUses: unknown): number {
	return cooldown !== 0 || typeof maxUses !== "number" ? 1 : maxUses === -1 ? Number.POSITIVE_INFINITY : maxUses
}

/**
 * Puces de soin d'un ennemi sur lui-même (fiche 149), par soin par PT décroissant (ordre des puces à égalité) : soin de ses features de soin qui
 * l'atteignent, poireau ou invocation (`summoned`), lu par `ItemCare.healAt` (× (1 + sagesse / 100), critique espéré à son agilité, soin sur la
 * durée compté en entier) et vitalité (`ItemCare.careAt`), × facteur du meilleur lancer qui l'atteint (`selfLaunchFactor`). Une puce à recharge
 * infinie (< 0, une fois par combat) ne compte pas : il la garde pour un bas de PV que le faisceau ne prévoit pas. Sagesse de BASE.
 */
export function healChipsOf(chips: readonly Chip[], wisdom: number, summoned = false, agility = 0): HealChip[] {
	const list: HealChip[] = []
	for (const chip of chips) {
		const info = infoOf(chip)
		const base = info.cooldown
		const cooldown = base !== undefined && Number.isFinite(base) ? base : 0
		if (cooldown < 0) continue
		const care = careBaseOf(chip, selfBits(summoned), selfLaunchFactor(info))
		const heal = healAt(care, wisdom, agility)
		const vitality = careAt(care, { wisdom, resistance: 0, science: 0, agility }).vitality
		if (!(heal > 0) && !(vitality > 0)) continue
		const uses = usesOf(cooldown, info.maxUses)
		if (!(uses > 0)) continue
		list.push({ chip, heal: heal > 0 ? heal : 0, vitality: vitality > 0 ? vitality : 0, paid: Number.isFinite(info.cost) && info.cost > 0 ? info.cost : 0, cooldown, uses })
	}
	const perTp = (entry: HealChip): number => entry.paid > 0 ? (entry.heal + entry.vitality) / entry.paid : Number.POSITIVE_INFINITY
	return list.sort((a, b) => perTp(a) === perTp(b) ? 0 : perTp(b) > perTp(a) ? 1 : -1)
}

/**
 * Paquet de l'ennemi à la phase `k` (fiche 149) : les puces prêtes (`ready[i]` ≤ k) qui lui servent, soin s'il est blessé (`hurt`), vitalité toujours
 * (archive J9 et J9.2 : à PV pleins, 6 070 PV de vitalité lancés pour 5 382 attendus), dans l'ordre de `chips`, autant de fois qu'elles tiennent
 * dans ses PT (fiche 211) ; une puce à coût illisible ne prend aucun PT ; PT inconnus : chaque puce une fois, sans borne.
 */
export function packetAt(heal: EnemyHeal, ready: readonly number[], k: number, hurt: boolean): HealPacket {
	const bounded = Number.isFinite(heal.tp)
	let total = 0
	let vitality = 0
	let less = 0
	let cast = 0
	heal.chips.forEach((chip, i) => {
		if (ready[i]! > k || !((hurt && chip.heal > 0) || chip.vitality > 0)) return
		const casts = !bounded ? 1 : chip.paid === 0 ? (Number.isFinite(chip.uses) ? chip.uses : 1) : Math.min(chip.uses, Math.floor((heal.tp - less) / chip.paid))
		if (!(casts > 0)) return
		total += casts * chip.heal
		vitality += casts * chip.vitality
		less += casts * chip.paid
		cast |= 1 << i
	})
	return cast === 0 ? NO_PACKET : { heal: total, vitality, less, cast }
}

/** Première phase où chaque puce est prête après les lancers `cast` de la phase `k` : k + sa recharge (au moins 1) ; une puce non lancée garde la sienne. */
export function readyAfter(heal: EnemyHeal, ready: readonly number[], k: number, cast: number): readonly number[] {
	return cast === 0 ? ready : ready.map((phase, i) => (cast & (1 << i)) === 0 ? phase : k + Math.max(1, heal.chips[i]!.cooldown))
}

/**
 * Ce que l'ennemi regagne à la phase `k` (fiche 149) avec `life` PV et `max` de vie max après mon tour : son paquet (`packetAt`), soin plafonné à
 * ses PV manquants PAR PAQUET puis × `fraction` (espérance de min(paquet, manquants), pas min de l'espérance), vitalité × `fraction` (vie max et
 * PV) ; ses puces lancées repartent en recharge (`readyAfter`). `ready` : celle de l'état (absente : `heal.ready`).
 */
export function phaseHealOf(
	heal: EnemyHeal, ready: readonly number[] | undefined, k: number, life: number, max: number
): { readonly heal: number; readonly vitality: number; readonly ready: readonly number[] } {
	const now = ready ?? heal.ready
	const missing = Number.isFinite(max) ? Math.max(0, max - life) : 0
	const packet = packetAt(heal, now, k, missing > 0)
	const fraction = heal.fraction
	return { heal: fraction * Math.min(packet.heal, missing), vitality: fraction * packet.vitality, ready: readyAfter(heal, now, k, packet.cast) }
}

/** Puce du soin moyen (`meanHealOf`) : soin moyen d'un lancer, PT payés (0 : coût illisible), cadence, lancers par tour. */
interface HealOption { readonly heal: number; readonly paid: number; readonly rate: number; readonly uses: number; readonly perTp: number }

/**
 * Soin MOYEN par tour d'un bulbe ennemi sur son invocateur (fiche 142, `EnemyMemory.expectedOwnerHeal` : poireau allié `allyBits(false)`, lancé sur
 * sa case, facteur 1 ; `onOwner` faux : sur lui-même), chaque puce prête une phase sur `cooldown` (probabilité 1 / max(1, cooldown de base),
 * indépendamment des autres), lancers par soin par PT décroissant sous ses PT (`tp`, fiche 211). Une puce à cooldown infini ne compte pas.
 */
export function meanHealOf(
	chips: readonly Chip[], wisdom: number, tp: number = Number.POSITIVE_INFINITY, summoned = false, agility = 0, onOwner = true
): number {
	const options: HealOption[] = []
	for (const chip of chips) {
		const info = infoOf(chip)
		const base = info.cooldown
		const cooldown = base !== undefined && Number.isFinite(base) ? base : 0
		if (cooldown < 0) continue
		const heal = healAt(onOwner ? careBaseOf(chip, allyBits(false)) : careBaseOf(chip, selfBits(summoned), selfLaunchFactor(info)), wisdom, agility)
		if (!(heal > 0)) continue
		const uses = usesOf(cooldown, info.maxUses)
		if (!(uses > 0)) continue
		const paid = Number.isFinite(info.cost) && info.cost > 0 ? info.cost : 0
		options.push({ heal, paid, rate: 1 / Math.max(1, cooldown), uses, perTp: paid > 0 ? heal / paid : Number.POSITIVE_INFINITY })
	}
	if (options.length === 0) return 0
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
	return heal
}

/**
 * Journal du soin d'un ennemi (fiche 149) : soin et vitalité du paquet de chacune des `depth` phases simulées, blessé à chacune (il lance chaque
 * puce dès qu'elle est prête), avant plafond et × la part apprise ; `58.1 > 154.1 > 58.1 x0.60 (0 phases)`, `+v` : vitalité.
 */
export function healPhasesText(heal: EnemyHeal, depth: number): string {
	const parts: string[] = []
	const fraction = heal.fraction
	let ready = heal.ready
	for (let k = 0; k < depth; k++) {
		const packet = packetAt(heal, ready, k, true)
		parts.push(`${(fraction * packet.heal).toFixed(1)}${packet.vitality > 0 ? `+v${(fraction * packet.vitality).toFixed(1)}` : ""}`)
		ready = readyAfter(heal, ready, k, packet.cast)
	}
	return `${parts.join(" > ")} x${fraction.toFixed(2)} (${heal.seen ?? 0} phases)`
}
