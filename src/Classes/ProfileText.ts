// @version:5.8
// file version: 1
import type { LeekProfile } from "./LeekProfile.js"
import { DEFAULT_PLAN_WEIGHTS, type PlanWeights } from "./Plannification/BookObjective.js"
import { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, LEADER_GUARD, ORDER, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } from "./Plannification/WeightLevels.js"

/**
 * PROFIL EN CLAIR, écrit une fois au tour 1 par `playBookTurn` (`Brain/BookTurn.ts`) juste après la ligne `Version :` (demande de l'éleveur,
 * 6 décembre 2026) : `Profil <IA> : attack offensif, kill normal, …`. Un combat de test de HQ y lit le profil de son IA de test. Les 9 poids
 * dans l'ordre des clés de `DEFAULT_PLAN_WEIGHTS`, chacun par le nom de son niveau (`WeightLevels.ts`, retrouvé par sa valeur dans le groupe
 * du poids), ou par son nombre s'il n'est pas un niveau ; puis `orderFactor` et `leaderGuardFactor`, seulement s'ils diffèrent de leur
 * valeur par défaut dans `LeekProfile` (`ORDER.suivi`, `LEADER_GUARD.egal`).
 */

/** Groupe de niveaux de chaque poids. */
const LEVELS: { readonly [K in keyof PlanWeights]: Readonly<Record<string, number>> } = {
	attack: ATTACK, kill: KILL, defense: DEFENSE, shield: SHIELD, selfHeal: SELF_HEAL, allyHeal: ALLY_HEAL, allyBoost: ALLY_BOOST,
	progress: PROGRESS, survival: SURVIVAL
}

/** Nom du premier niveau de `levels` qui vaut `value`, sinon le nombre. */
function levelName(levels: Readonly<Record<string, number>>, value: number): string {
	for (const name of Object.keys(levels)) {
		if (levels[name] === value) return name
	}
	return String(value)
}

/** Poids du profil en niveaux nommés : `attack offensif, kill normal, …`, puis les facteurs qui ne sont pas à leur défaut. */
export function profileText(profile: LeekProfile): string {
	const parts = (Object.keys(DEFAULT_PLAN_WEIGHTS) as Array<keyof PlanWeights>).map((key) => `${key} ${levelName(LEVELS[key], profile.weights[key])}`)
	if (profile.orderFactor !== ORDER.suivi) parts.push(`orderFactor ${levelName(ORDER, profile.orderFactor)}`)
	if (profile.leaderGuardFactor !== LEADER_GUARD.egal) parts.push(`leaderGuardFactor ${levelName(LEADER_GUARD, profile.leaderGuardFactor)}`)
	return parts.join(", ")
}

/**
 * Ligne du journal : `Profil <IA> : <profileText>`. `aiName` : nom de l'IA du poireau (`Entity.aiName`, fonction officielle `getAIName`),
 * extension `.ts` retirée ; absent ou vide : `Profil : …`.
 */
export function profileLine(profile: LeekProfile, aiName?: string | null): string {
	const name = typeof aiName === "string" ? aiName.replace(/\.ts$/, "") : ""
	return `Profil${name === "" ? "" : ` ${name}`} : ${profileText(profile)}`
}
