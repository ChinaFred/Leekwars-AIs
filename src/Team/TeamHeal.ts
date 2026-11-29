// @version:5.8
// file version: 2
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { isAllySummon } from "./TeamRoles.js"

/**
 * Soin en équipe : tout poireau (chef compris) soigne un POIREAU allié ; un bulbe soigne lui-même ou un poireau allié ; jamais un
 * bulbe allié. Le poireau laisse son propre soin au livre (`includeSelf` faux), qui le pèse contre ses tirs. Le soin ne
 * passe pas par l'ordre du chef : les PV changent entre les tours, chacun décide sur les PV visibles au moment de son tour, avec
 * la même règle, donc la même priorité pour tous.
 *
 * Patients : moi (si `includeSelf`) et les poireaux alliés vivants blessés, du plus bas en fraction de PV au plus haut (à égalité
 * le plus petit `id`). Urgent : PV ≤ `URGENT_HEAL_LIFE_FRACTION` × PV max, soigné avant d'attaquer. Hors urgence, un soin n'est
 * lancé que si les PV manquants valent au moins `MIN_MISSING_HEAL_FRACTION` × le soin moyen de la puce (soin non gâché). Puce :
 * effet `HEAL`, prête, payable ; la plus forte d'abord (moyenne × (1 + sagesse / 100)), à égalité la moins chère ; portée et
 * ligne de vue jugées par `canUseChip`. Heuristique, non calibrée en combat.
 */
export const URGENT_HEAL_LIFE_FRACTION = 0.5
export const MIN_MISSING_HEAL_FRACTION = 0.5

/** Soins par appel au plus (borne dure : un échec répété du moteur ne boucle jamais). */
const MAX_HEALS = 4

export interface HealOptions {
	/** Je suis un patient possible (bulbe seulement : le poireau laisse son propre soin au livre). */
	readonly includeSelf: boolean
	/** Seulement les patients urgents. */
	readonly urgentOnly: boolean
	/** Hors de portée : se rapprocher du patient avec ses PM (bulbe, urgence seulement). */
	readonly move: boolean
}

export function isHealChip(chip: Chip): boolean {
	return chip.features.some((feature) => feature.type === Effect.HEAL)
}

/** Soin moyen de la puce, sagesse du lanceur comprise. */
export function healOf(chip: Chip, wisdom: number): number {
	let total = 0
	for (const feature of chip.features) {
		if (feature.type === Effect.HEAL) total += (feature.minValue + feature.maxValue) / 2
	}
	return total * (1 + Math.max(0, wisdom) / 100)
}

export function isUrgent(patient: Entity): boolean {
	return patient.life <= URGENT_HEAL_LIFE_FRACTION * patient.maxLife
}

/** Patients par priorité : poireaux alliés vivants blessés (et moi si `includeSelf`), jamais une autre invocation. */
export function patientsOf(me: Entity, allies: readonly Entity[], includeSelf: boolean): Entity[] {
	const patients: Entity[] = []
	const seen = new Set<number>()
	for (const ally of [me, ...allies]) {
		if (seen.has(ally.id)) continue
		seen.add(ally.id)
		const self = ally.id === me.id
		if ((self && !includeSelf) || (!self && isAllySummon(ally))) continue
		if (ally.life > 0 && ally.life < ally.maxLife) patients.push(ally)
	}
	return patients.sort((a, b) => a.life / a.maxLife - b.life / b.maxLife || a.id - b.id)
}

function readyHealChips(me: Me): Chip[] {
	return me.chips.filter((chip) => isHealChip(chip) && chip.currentCooldown === 0 && chip.cost <= me.tp)
		.sort((a, b) => healOf(b, me.wisdom) - healOf(a, me.wisdom) || a.cost - b.cost)
}

/** Lance au plus un soin sur le premier patient soignable ; renvoie vrai si un soin a été lancé, null si le moteur l'a refusé. */
function healOnce(me: Me, options: HealOptions): boolean | null {
	const patients = patientsOf(me, Fight.getAllies(), options.includeSelf)
	for (const patient of patients) {
		const urgent = isUrgent(patient)
		if (options.urgentOnly && !urgent) continue
		const missing = patient.maxLife - patient.life
		const chips = readyHealChips(me).filter((chip) => urgent || missing >= MIN_MISSING_HEAL_FRACTION * healOf(chip, me.wisdom))
		if (chips.length === 0) continue
		if (options.move && me.mp > 0 && patient.id !== me.id && !chips.some((chip) => me.canUseChip(chip, patient))) {
			me.moveToward(patient)
		}
		const chip = chips.find((candidate) => me.canUseChip(candidate, patient))
		if (chip === undefined) continue
		const life = patient.life
		const result = me.useChip(chip, patient)
		log(() => `[Team] heal: ${chip.name} on #${patient.id}${patient.id === me.id ? " (self)" : ""} (${life}/${patient.maxLife}` +
			`${urgent ? ", urgent" : ""}) -> ${result}`, LOG_CONTEXT.STRATEGY)
		return result < 0 ? null : true
	}
	return false
}

/** Soins du tour selon `options` ; renvoie le nombre de soins lancés. */
export function healTeam(me: Me, options: HealOptions): number {
	let count = 0
	while (count < MAX_HEALS) {
		const healed = healOnce(me, options)
		if (healed !== true) break
		count++
	}
	return count
}
