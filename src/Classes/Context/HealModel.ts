// @version:5.8
// file version: 7
import { careAt, careBaseOf, healAt } from "./ItemCare.js"
import { allyBits, selfBits, selfLaunchFactor } from "./ItemReach.js"
import { infoOf } from "./ShotPlan.js"

/**
 * Soin d'un ennemi à ses phases adverses simulées (fiche 149 : par paquet, recharge en cours et vitalité ; fiche 211 : borné par ses PT ; fiche 216 :
 * découpage de `EnemyMemory.ts`) et soin moyen d'un bulbe ennemi sur son invocateur (fiche 142).
 */

/** PT qu'une phase adverse simulée retire des tirs d'un ennemi pour son soin (`less`), avec leur probabilité (`weight`, somme 1). */
export interface HealTp { readonly less: number; readonly weight: number }

/** Soin attendu d'un ennemi par tour et les PT qu'il prend à ses tirs, du même choix de lancers (`healModelOf`). */
export interface HealModel {
	readonly heal: number
	readonly spent: readonly HealTp[]
}

const NO_SPENT: readonly HealTp[] = [{ less: 0, weight: 1 }]
export const NO_HEAL: HealModel = { heal: 0, spent: NO_SPENT }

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

/** Soin interne d'une puce du soin moyen (`healModelOf`) : soin moyen d'un lancer, PT payés (0 : coût illisible), cadence, lancers par tour. */
interface HealOption { readonly heal: number; readonly paid: number; readonly rate: number; readonly uses: number; readonly perTp: number }

/**
 * Soin MOYEN d'un ennemi par tour, chaque puce prête une phase sur `cooldown` (probabilité 1 / max(1, cooldown de base), indépendamment des
 * autres), et les PT qu'il prend à ses tirs (`spent`, relus à PT réduits par `ThreatMap.withFewerTp`, fiche 211), du même choix de lancers par soin
 * par PT décroissant sous ses PT (`tp`). Lu pour les PT pris par le soin (`EnemyMemory.healSpent`) et pour le soin d'un bulbe sur son invocateur
 * (`onOwner`, fiche 142 : poireau allié `allyBits(false)`, lancé sur sa case, facteur 1). Une puce à cooldown infini ne compte pas.
 */
export function healModelOf(
	chips: readonly Chip[], wisdom: number, tp: number = Number.POSITIVE_INFINITY, summoned = false, agility = 0, onOwner = false
): HealModel {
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
