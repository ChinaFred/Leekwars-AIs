// @version:5.8
// file version: 1
import { aliveEnemies, isSummon, isTurret } from "../Classes/Context/Targets.js"
import type { LeekProfile } from "../Classes/LeekProfile.js"
import { DEFENSE } from "../Classes/Plannification/WeightLevels.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { isAllySummon } from "./TeamRoles.js"

/**
 * POSTURE D'ASSAUT (13 décembre 2026, essai décidé par l'éleveur : « sur les poids »). En net surnombre, le chef l'ordonne à l'équipe dans son
 * ordre (`TeamOrders.assault`) ; chaque poireau des nôtres, chef compris, joue alors son profil avec le poids `defense` un cran plus bas
 * (`WeightLevels.DEFENSE` : normal 1 -> léger 0,5), ce tour seulement ; les autres poids, la survie (tour mortel) et le plan B ne changent pas ;
 * un bulbe garde son profil. Pourquoi ce poids : ce qui retient nos poireaux est le prix du danger, pas la valeur du tir (PsyKeDiLeek, 13
 * décembre), et le danger annoncé est surestimé en équipe (morts réelles / chances annoncées : 0,376 seul, 0,241 à 3 alliés). Combat d'équipe
 * 55789405 : 5 adversaires morts, 3 tours sans un tir à 6 contre 1 et sa tourelle. Pourquoi pas plus large : un profil agressif perd à effectifs
 * égaux (tournoi d'archétypes : Fonceur 25 % contre un mage).
 * Surnombre net : poireaux alliés vivants (tous éleveurs, sans invocation ni tourelle) ≥ `ASSAULT_RATIO` × poireaux ennemis vivants, et au
 * moins `ASSAULT_MARGIN` de plus (4 contre 2, 6 contre 3, 3 contre 1, 2 contre 0 et sa tourelle).
 * Journal (essentiel, à chaque changement) : `[Team] stance assault (leader #<id>): defense <avant> -> <après>` et `[Team] stance normal: …`.
 * Non mesuré en combat.
 */
export const ASSAULT_RATIO = 2
export const ASSAULT_MARGIN = 2

/** Surnombre net de `allies` poireaux contre `enemies`. */
export function outnumbers(allies: number, enemies: number): boolean {
	return allies >= ASSAULT_RATIO * enemies && allies - enemies >= ASSAULT_MARGIN
}

const isLeek = (entity: Entity): boolean => entity.life > 0 && !isSummon(entity) && !isTurret(entity)

/** Tour du chef `leader` : l'assaut est-il ordonné (surnombre net sur l'état de fin de tour) ? */
export function assaultOrdered(leader: Entity): boolean {
	const allies = Fight.getAllies().filter((ally) => ally.id !== leader.id && isLeek(ally) && !isAllySummon(ally)).length + 1
	return outnumbers(allies, aliveEnemies().filter(isLeek).length)
}

/** Cran de défense sous `value` (`DEFENSE`, valeurs croissantes) ; `value` s'il est déjà au plus bas. */
export function lowerDefense(value: number): number {
	let lower = Number.NEGATIVE_INFINITY
	for (const level of Object.values(DEFENSE)) if (level < value && level > lower) lower = level
	return Number.isFinite(lower) ? lower : value
}

/** Profil d'assaut par profil de base (un par IA : construit une fois). */
const assaults = new WeakMap<LeekProfile, LeekProfile>()
/** Dernière posture journalisée par entité. */
const stances = new Map<number, boolean>()

/** Tests : chaque IA du jeu a son propre module, les tests les partagent. */
export function resetStances(): void {
	stances.clear()
}

/**
 * Profil joué ce tour par `me` : `profile` en posture normale, sa copie à la défense un cran plus bas sous un ordre d'assaut du chef
 * `leaderId` ; une ligne de journal à chaque changement de posture.
 */
export function stanceProfile(me: Entity, profile: LeekProfile, assault: boolean, leaderId: number | null): LeekProfile {
	const before = profile.weights.defense
	const after = lowerDefense(before)
	const on = assault && after !== before
	if ((stances.get(me.id) ?? false) !== on) {
		stances.set(me.id, on)
		log(on ? `[Team] stance assault (leader #${leaderId ?? "none"}): defense ${before} -> ${after}` : `[Team] stance normal: defense ${after} -> ${before}`,
			LOG_CONTEXT.STRATEGY, { essential: true })
	}
	if (!on) return profile
	let played = assaults.get(profile)
	if (played === undefined) assaults.set(profile, played = profile.withWeights({ defense: after }))
	return played
}
