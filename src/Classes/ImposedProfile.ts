// @version:5.8
// file version: 5
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import type { LeekProfile } from "./LeekProfile.js"
import type { PlanWeights } from "./Plannification/BookObjective.js"
import { ALLY_BOOST, ALLY_HEAL, ATTACK, SELF_HEAL } from "./Plannification/WeightLevels.js"

/**
 * Profil d'un poireau IMPOSÉ (tournoi d'IA, `Fight.context` = `Fight.Context.AI_TOURNAMENT`) : l'IA inscrite y joue des poireaux qui ne sont
 * pas les siens, soigneur compris, tous au profil de son fichier (semaine 50 : soin d'allié `accessoire` pour tous, le soigneur adverse
 * soignait 4 fois plus que le nôtre dans les défaites). Décision de l'éleveur (14 décembre 2026) : une règle calcule le profil au tour 1
 * d'après les caractéristiques et les puces du poireau joué, à partir du profil de l'IA ; les gros frappeurs frappent, ils ne soignent pas.
 *
 * Rôle, lu une fois : frappe = max(force, magie).
 * - `soigneur` : une puce de soin qui atteint un allié ET sagesse ≥ 1,6 × frappe (`HEALER_WISDOM_RATIO`). Au niveau 254, chaque poireau
 *   imposé a 330 à 400 de sagesse : une égalité suffisait à faire de trois frappeurs des soigneurs (manche Éleveur du 19 décembre 2026).
 * - `renfort` : une puce de boost (force, agilité, PT, PM) qui atteint un allié ET science ≥ frappe.
 * - les deux à la fois : `soigneur-renfort` ; sinon `frappeur`.
 * Poids, depuis ceux de l'IA (les autres poids ne changent pas) :
 * - frappeur : soin et boost d'allié au plus `accessoire`.
 * - soigneur : soin d'allié au moins `prioritaire`, soin perso au moins `normal`, attaque au plus `principal`.
 * - renfort : boost d'allié au moins `prioritaire`, attaque au plus `principal`.
 * Une entrée peut déclarer elle-même le profil de chaque rôle (`RoleProfiles`, entrée des tournois `Main/Tournoi_Book.ts`) : le profil
 * déclaré est alors joué tel quel, sans les ajustements ci-dessus. Hors tournoi d'IA, le profil de l'IA est rendu tel quel.
 */
export type ImposedRole = "frappeur" | "soigneur" | "renfort" | "soigneur-renfort"

/** Profils déclarés par une entrée, par rôle ; `soigneur-renfort` absent : celui du soigneur. Rôle absent : la règle ajuste le profil de l'IA. */
export type RoleProfiles = Partial<Readonly<Record<ImposedRole, LeekProfile>>>

/** `EFFECT_TARGET_ALLIES` (`constant/get-all`, `Feature.targets`). */
const TARGET_ALLIES = 2
/** `FIGHT_CONTEXT_AI_TOURNAMENT` du moteur (`State.CONTEXT_AI_TOURNAMENT`), en repli si `Fight.Context` est absent. */
const AI_TOURNAMENT = 4
/**
 * Sagesse d'un soigneur, en multiple de sa frappe. Gabarits imposés vus jusqu'ici : soigneurs 1,76 à 8,2, frappeurs 1,51 au plus
 * (tank 362 / 240, agile 334 / 240, mage 396 / 349).
 */
export const HEALER_WISDOM_RATIO = 1.6

/** Ce que la règle lit du poireau joué. */
export interface ImposedReading {
	readonly strength: number
	readonly magic: number
	readonly wisdom: number
	readonly science: number
	/** Puces de soin, puis de boost, qui atteignent un allié. */
	readonly healChips: number
	readonly boostChips: number
}

const num = (value: unknown): number => typeof value === "number" && Number.isFinite(value) ? value : 0

function countChips(chips: readonly Chip[], types: ReadonlyArray<number | undefined>): number {
	const wanted = types.filter((type): type is number => typeof type === "number")
	return chips.filter((chip) => chip.features.some((feature) => (feature.targets & TARGET_ALLIES) !== 0 && wanted.includes(feature.type))).length
}

/** Lecture du poireau joué : caractéristiques, puces de soin et de boost qui atteignent un allié. */
export function readImposed(me: Entity): ImposedReading {
	const chips = me.chips ?? []
	return {
		strength: num(me.strength),
		magic: num(me.magic),
		wisdom: num(me.wisdom),
		science: num(me.science),
		healChips: countChips(chips, [Effect.HEAL, Effect.RAW_HEAL]),
		boostChips: countChips(chips, [
			Effect.BUFF_STRENGTH, Effect.RAW_BUFF_STRENGTH, Effect.BUFF_AGILITY, Effect.RAW_BUFF_AGILITY,
			Effect.BUFF_TP, Effect.RAW_BUFF_TP, Effect.BUFF_MP, Effect.RAW_BUFF_MP
		])
	}
}

/** Rôle du poireau joué d'après sa lecture (règle en tête de fichier). */
export function imposedRole(reading: ImposedReading): ImposedRole {
	const hit = Math.max(reading.strength, reading.magic)
	const healer = reading.healChips > 0 && reading.wisdom >= HEALER_WISDOM_RATIO * hit
	const booster = reading.boostChips > 0 && reading.science >= hit
	return healer && booster ? "soigneur-renfort" : healer ? "soigneur" : booster ? "renfort" : "frappeur"
}

/** Poids du rôle, depuis ceux de l'IA : seuls le soin et le boost d'allié, le soin perso et l'attaque bougent. */
export function imposedWeights(base: PlanWeights, role: ImposedRole): PlanWeights {
	if (role === "frappeur") {
		return { ...base, allyHeal: Math.min(base.allyHeal, ALLY_HEAL.accessoire), allyBoost: Math.min(base.allyBoost, ALLY_BOOST.accessoire) }
	}
	const healer = role !== "renfort"
	const booster = role !== "soigneur"
	return {
		...base,
		attack: Math.min(base.attack, ATTACK.principal),
		allyHeal: healer ? Math.max(base.allyHeal, ALLY_HEAL.prioritaire) : base.allyHeal,
		selfHeal: healer ? Math.max(base.selfHeal, SELF_HEAL.normal) : base.selfHeal,
		allyBoost: booster ? Math.max(base.allyBoost, ALLY_BOOST.prioritaire) : base.allyBoost
	}
}

/** Combat du tournoi d'IA : poireaux imposés. Lecture absente (mocks, moteur ancien, `Fight` absent) : faux. */
export function isAiTournament(): boolean {
	if (typeof Fight === "undefined") return false
	const context = Fight.context
	return typeof context === "number" && context === (Fight.Context?.AI_TOURNAMENT ?? AI_TOURNAMENT)
}

/** Profil choisi, par profil d'IA puis par entité (`id`) : calculé une fois, gardé tout le combat (le récit du profil garde son curseur). */
let chosen = new WeakMap<LeekProfile, Map<number, LeekProfile>>()

/** Rôle du poireau imposé, par entité (`id`) : lu une fois, gardé tout le combat. */
let roles = new Map<number, ImposedRole>()

/** Tests : chaque IA du jeu a son propre module, les tests les partagent. */
export function resetFightProfiles(): void {
	chosen = new WeakMap()
	roles = new Map()
}

/** Rôle de `me` en tournoi d'IA (règle en tête de fichier), lu une fois par entité ; null hors tournoi d'IA. */
export function fightRole(me: Entity): ImposedRole | null {
	if (!isAiTournament()) return null
	let role = roles.get(me.id)
	if (role === undefined) roles.set(me.id, role = imposedRole(readImposed(me)))
	return role
}

/**
 * Profil joué par `me` dans ce combat : celui de l'IA (`base`, rendu tel quel hors tournoi d'IA), ou en tournoi d'IA celui du rôle du poireau
 * imposé (déclaré par l'entrée, `declared`, sinon ajusté par la règle). Calculé au premier appel ; ligne `[Profile] imposed leek: role …` (toujours écrite) avec la lecture qui l'explique. La ligne
 * `Profil …` du tour 1 donne les poids joués.
 */
export function fightProfile(base: LeekProfile, me: Entity, declared?: RoleProfiles): LeekProfile {
	if (!isAiTournament()) return base
	let byEntity = chosen.get(base)
	if (byEntity === undefined) chosen.set(base, byEntity = new Map())
	const known = byEntity.get(me.id)
	if (known !== undefined) return known
	const reading = readImposed(me)
	const role = imposedRole(reading)
	roles.set(me.id, role)
	const own = declared?.[role] ?? (role === "soigneur-renfort" ? declared?.soigneur : undefined)
	const profile = own ?? base.withWeights(imposedWeights(base.weights, role))
	log(`[Profile] imposed leek: role ${role}, ${own === undefined ? "AI profile adjusted" : "profile declared by the entry"} (strength ${reading.strength}, magic ${reading.magic}, wisdom ${reading.wisdom}, science ${reading.science}, ally heal chips ${reading.healChips}, ally boost chips ${reading.boostChips})`, LOG_CONTEXT.SYSTEM, { essential: true })
	byEntity.set(me.id, profile)
	return profile
}
