// @version:5.8
// file version: 2
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { isBattleRoyale, isChestHunt } from "./Context/FightMode.js"
import type { LeekProfile } from "./LeekProfile.js"
import type { PlanWeights } from "./Plannification/BookObjective.js"
import { KILL } from "./Plannification/WeightLevels.js"

/**
 * MÊLÉES GÉNÉRALES (`Context/FightMode.ts` ; demande de l'éleveur du 14 décembre 2026 : « toujours dans l'idée de garder le livre »). Le livre
 * joue tel quel ; ce qui change est QUI il tient pour ennemi (`Context/Targets.ts` : `aliveEnemies`, `livingTargets`) et, ici, un poids.
 *
 * Battle royale (`Fight.type` 3). Combat 55843451 (GrosPoivreau, v83) : 5e sur 20 avec 4 434 dégâts (4e) et aucun tué, une cible
 * différente à chaque tour ; le moteur donne +10 de puissance (+ la moitié de celle de la victime) à qui porte le coup de grâce
 * (`State.onEntityDie`), et le dernier vivant prend tout. Poids `kill` au moins prioritaire : finir un poireau vaut plus que l'entamer.
 *
 * Chasse aux coffres (`Fight.type` 6) : aucune règle de poids ici, les coffres sont les cibles (`livingTargets`), tous les joueurs des dangers ;
 * chaque IA y déclare sa survie (`LeekProfile.when(SITUATION.chasse, …)` dans `Main/` : `survival` vital).
 * Ligne `[Melee] … mode: …` (essentielle) au premier tour joué. Non mesuré en combat.
 */
export function battleRoyaleWeights(base: PlanWeights): PlanWeights {
	return { ...base, kill: Math.max(base.kill, KILL.prioritaire) }
}

/** Profil de battle royale par profil de base (un par IA : construit une fois), et entités dont le mode est déjà journalisé. */
let profiles = new WeakMap<LeekProfile, LeekProfile>()
let told = new Set<number>()

/** Tests : chaque IA du jeu a son propre module, les tests les partagent. */
export function resetMeleeMode(): void {
	profiles = new WeakMap()
	told = new Set()
}

/** Profil joué par `me` : `base` hors battle royale, sa copie au poids `kill` relevé sinon ; une ligne de journal au premier appel du combat. */
export function meleeProfile(base: LeekProfile, me: Entity): LeekProfile {
	const royale = isBattleRoyale()
	if (!royale && !isChestHunt()) return base
	const first = !told.has(me.id)
	told.add(me.id)
	if (!royale) {
		if (first) log(`[Melee] chest hunt mode: chests are the targets, other players are danger sources only`, LOG_CONTEXT.STRATEGY, { essential: true })
		return base
	}
	let played = profiles.get(base)
	if (played === undefined) profiles.set(base, played = base.withWeights(battleRoyaleWeights(base.weights)))
	if (first) {
		log(`[Melee] battle royale mode: kill ${base.weights.kill} -> ${played.weights.kill}; only the enemies likely to aim at me count`,
			LOG_CONTEXT.STRATEGY, { essential: true })
	}
	return played
}
