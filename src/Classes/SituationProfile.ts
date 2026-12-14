// @version:5.8
// file version: 1
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { huntsColossus, isColossusFight } from "./ColossusMode.js"
import { isBattleRoyale, isChestHunt, MELEE_DUEL } from "./Context/FightMode.js"
import { isSummon, isTurret } from "./Context/Targets.js"
import { isAiTournament } from "./ImposedProfile.js"
import type { LeekProfile } from "./LeekProfile.js"
import type { PlanWeights } from "./Plannification/BookObjective.js"

/**
 * PROFIL PAR SITUATION (décision de l'éleveur du 14 décembre 2026 : « on fait évoluer la tactique sans modifier le moteur »). Chaque IA déclare
 * dans son fichier `Main/` les ÉCARTS de ses poids selon la situation du combat :
 * `new LeekProfile({ … }).when(SITUATION.solo, { selfHeal: SELF_HEAL.accessoire })`. Un poids non déclaré garde sa valeur du profil.
 *
 * Situations, lues sur le type du combat (`Fight.type`, valeurs de `Context/FightMode.ts`) :
 * - `solo` (0), `eleveur` (1), `equipe` (2) ;
 * - `colosse` (7) : chasseur du colosse seulement (`ColossusMode.huntsColossus`) ; quand je suis le colosse, aucune situation ;
 * - `battleRoyale` (3), `chasse` (6) ;
 * - `finale` : battle royale où il reste au plus `MELEE_DUEL` poireaux adverses vivants (le livre y tient tous les adversaires pour ennemis,
 *   `FightMode.meleeFoes`) ; ses écarts s'ajoutent à ceux de `battleRoyale`.
 * Tournoi d'IA (poireaux imposés, `ImposedProfile.ts`), guerre, type absent : aucune situation, profil inchangé.
 *
 * Ordre : profil de l'IA, puis la règle du mode (`ColossusMode.ts`, `MeleeMode.ts`), puis les écarts déclarés, qui l'emportent sur elle (un
 * poireau peut ainsi régler lui-même sa défense de chasseur ou son poids `kill` de battle royale) ; la posture d'assaut (`Team/TeamStance.ts`)
 * s'applique ensuite. Les bulbes gardent leur profil. Sans écart déclaré pour la situation : le profil reçu est rendu tel quel, sans ligne de
 * journal. Sinon, ligne `[Profile] situation <nom>: <poids> <avant> -> <après>, …` (essentielle) à chaque changement de situation.
 */
export const SITUATION = {
	solo: "solo",
	eleveur: "eleveur",
	equipe: "equipe",
	colosse: "colosse",
	battleRoyale: "battleRoyale",
	chasse: "chasse",
	finale: "finale"
} as const

export type Situation = typeof SITUATION[keyof typeof SITUATION]

/** `FIGHT_TYPE_*` du moteur (`State.java`), en repli si `Fight.Type` est absent. */
const SOLO = 0
const FARMER = 1
const TEAM = 2

/** Poireaux adverses vivants (ni invocation, ni tourelle). */
function livingFoes(): number {
	return Fight.getEnemies().filter((enemy) => enemy.life > 0 && !isSummon(enemy) && !isTurret(enemy)).length
}

/** Situations de `me` ce tour, de la plus générale à la plus précise (les écarts de la dernière l'emportent) ; vide : aucune. */
export function situationsOf(me: Entity): Situation[] {
	if (typeof Fight === "undefined" || isAiTournament()) return []
	const type = Fight.type
	if (typeof type !== "number") return []
	if (isColossusFight()) return huntsColossus(me) ? [SITUATION.colosse] : []
	if (isBattleRoyale()) return livingFoes() <= MELEE_DUEL ? [SITUATION.battleRoyale, SITUATION.finale] : [SITUATION.battleRoyale]
	if (isChestHunt()) return [SITUATION.chasse]
	if (type === (Fight.Type?.SOLO ?? SOLO)) return [SITUATION.solo]
	if (type === (Fight.Type?.FARMER ?? FARMER)) return [SITUATION.eleveur]
	if (type === (Fight.Type?.TEAM ?? TEAM)) return [SITUATION.equipe]
	return []
}

/** Écarts déclarés par `profile` pour ces situations, fusionnés dans l'ordre ; null : aucun. */
export function declaredWeights(profile: LeekProfile, situations: readonly Situation[]): Partial<PlanWeights> | null {
	let merged: Partial<PlanWeights> | null = null
	for (const situation of situations) {
		const declared = profile.situations.get(situation)
		if (declared !== undefined) merged = { ...(merged ?? {}), ...declared }
	}
	return merged
}

/** Profil joué par profil reçu et par situations (clé : leurs noms) : construit une fois ; dernière clé journalisée par entité. */
let played = new WeakMap<LeekProfile, Map<string, LeekProfile>>()
let told = new Map<number, string>()

/** Tests : chaque IA du jeu a son propre module, les tests les partagent. */
export function resetSituationProfiles(): void {
	played = new WeakMap()
	told = new Map()
}

/**
 * Profil joué ce tour par `me` : `profile` (celui de l'IA, déjà passé par la règle du mode) avec les écarts qu'il déclare pour la situation
 * du tour ; `profile` lui-même sans écart déclaré. La copie dit le récit de `profile` (même curseur).
 */
export function situationProfile(profile: LeekProfile, me: Entity): LeekProfile {
	const situations = situationsOf(me)
	const declared = declaredWeights(profile, situations)
	const key = declared === null ? "" : situations.filter((situation) => profile.situations.has(situation)).join("+")
	if ((told.get(me.id) ?? "") !== key) {
		told.set(me.id, key)
		if (declared === null) {
			log(`[Profile] situation: none declared, profile of the AI`, LOG_CONTEXT.STRATEGY, { essential: true })
		} else {
			const before = profile.weights
			const changes = (Object.keys(declared) as Array<keyof PlanWeights>).map((name) => `${name} ${before[name]} -> ${declared[name]}`)
			log(`[Profile] situation ${key}: ${changes.join(", ")}`, LOG_CONTEXT.STRATEGY, { essential: true })
		}
	}
	if (declared === null) return profile
	let byKey = played.get(profile)
	if (byKey === undefined) played.set(profile, byKey = new Map())
	let copy = byKey.get(key)
	if (copy === undefined) byKey.set(key, copy = profile.withWeights(declared).tellsLike(profile))
	return copy
}
