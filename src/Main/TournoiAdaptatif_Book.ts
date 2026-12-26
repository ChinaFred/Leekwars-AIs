// @version:5.8
// file version: 2
import { playBookTurn } from "../Brain/BookTurn.js"
import type { RoleProfiles } from "../Classes/ImposedProfile.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { SITUATION } from "../Classes/SituationProfile.js"
import { BULB_WEIGHTS } from "../Classes/Plannification/BookObjective.js"
import { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } from "../Classes/Plannification/WeightLevels.js"
import { guarded } from "../Toolbox/Debug.js"
import { logRole } from "../Team/TeamRoles.js"

// Hooks du jeu : le moteur ne les trouve que sur l'entrée du poireau (`Hook/hooks.ts`).
export { afterFight, beforeFight } from "../Hook/hooks.js"

/**
 * IA B du tournoi d'IA (essai A/B voulu par l'éleveur le 19 décembre 2026) : la même que `Tournoi_Book.ts` (version A), mêmes profils de base
 * par rôle, plus des corrections de profil relues à chaque tour (`LeekProfile.when`, `SituationProfile.ts`). Le tournoi impose les mêmes poireaux
 * aux deux comptes : l'écart de score entre A et B ne vient que de ces corrections. Moments lus à chaque tour : `surnombre`, `inferiorite`,
 * `allieTombe` (un poireau de mon camp est mort), `retard` (mon camp perd la course aux dégâts), `blesse` ; le dernier l'emporte. Journal :
 * `[Profile] situation <moments>: <poids> <avant> -> <après>` à chaque changement. Sens de chaque poids : `WeightLevels.ts`.
 */

/** Profil de base, le même que celui de A : dégâts par tour, gagner vite ; il ne soigne pas ses alliés. C'est aussi le profil joué hors du tournoi d'IA, et celui que règle un ticket « profil » de HQ. */
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif,
	kill: KILL.fort,
	defense: DEFENSE.normal,
	shield: SHIELD.inclus,
	selfHeal: SELF_HEAL.accessoire,
	allyHeal: ALLY_HEAL.indifferent,
	allyBoost: ALLY_BOOST.indifferent,
	progress: PROGRESS.presse,
	survival: SURVIVAL.important
})
	// Hors du tournoi d'IA (inscrite sur un de nos poireaux), les écarts par situation de nos autres IA (`GrosPoivreau_Book.ts`).
	.when(SITUATION.chasse, { survival: SURVIVAL.vital })
	.when(SITUATION.equipe, { survival: SURVIVAL.temeraire })
	// Battle royale, tournoi d'IA compris : les mêmes poids que A (`Tournoi_Book.ts`, qui dit pourquoi). Le score de la manche est le nombre de
	// poireaux morts avant le nôtre : survivre et se soigner d'abord, à l'écart, sans avancer ; en finale (4 poireaux adverses ou moins), il
	// reprend l'attaque et avance. Blessé, il garde ses poids de survie et de soin de battle royale, finale comprise : le moment `blesse` du
	// frappeur, écrit pour les combats à deux camps, les baisserait.
	.when(SITUATION.battleRoyale, {
		attack: ATTACK.secondaire, kill: KILL.normal, defense: DEFENSE.craintif, selfHeal: SELF_HEAL.prioritaire, progress: PROGRESS.aucun,
		survival: SURVIVAL.vital
	})
	.when(SITUATION.finale, { attack: ATTACK.principal, kill: KILL.fort, defense: DEFENSE.prudent, progress: PROGRESS.normal, survival: SURVIVAL.prudent })
	.when([SITUATION.battleRoyale, SITUATION.blesse], { selfHeal: SELF_HEAL.prioritaire, survival: SURVIVAL.vital })

/**
 * Frappeur au tournoi : profil de base de A, corrigé par moment. En surnombre, il presse l'avantage ; en infériorité ou après la chute d'un allié,
 * chaque perte de plus est presque toujours fatale (8 % de victoires après notre premier poireau tombé en éleveur) : il achève et se garde ; en
 * retard, il joue la course aux dégâts à fond ; blessé, il se soigne et se garde.
 */
const frappeur = leekProfile.withWeights({})
	.when(SITUATION.surnombre, { kill: KILL.prioritaire, progress: PROGRESS.fonceur, defense: DEFENSE.leger })
	.when(SITUATION.inferiorite, { kill: KILL.prioritaire, survival: SURVIVAL.prudent })
	.when(SITUATION.allieTombe, { defense: DEFENSE.prudent })
	.when(SITUATION.retard, { attack: ATTACK.acharne, kill: KILL.prioritaire })
	.when(SITUATION.blesse, { selfHeal: SELF_HEAL.normal, survival: SURVIVAL.prudent })

/**
 * Soigneur : soigne ses alliés en priorité, se soigne, et frappe avec les PT qui restent. Corrigé par moment : en surnombre, il frappe plus et
 * soigne moins ; après la chute d'un allié ou en retard, il se dévoue aux survivants ; blessé, il se soigne d'abord.
 */
const soigneurDeBase = leekProfile.withWeights({ attack: ATTACK.principal, allyHeal: ALLY_HEAL.prioritaire, selfHeal: SELF_HEAL.normal })
const corrigeSoigneur = (profile: LeekProfile): LeekProfile => profile
	.when(SITUATION.surnombre, { attack: ATTACK.offensif, allyHeal: ALLY_HEAL.normal })
	.when(SITUATION.inferiorite, { survival: SURVIVAL.prudent })
	.when(SITUATION.allieTombe, { allyHeal: ALLY_HEAL.devoue })
	.when(SITUATION.retard, { allyHeal: ALLY_HEAL.devoue })
	.when(SITUATION.blesse, { selfHeal: SELF_HEAL.prioritaire, survival: SURVIVAL.prudent })
const soigneur = corrigeSoigneur(soigneurDeBase.withWeights({}))

/**
 * Renfort : renforce ses alliés en priorité (force, agilité, PT, PM), et frappe avec les PT qui restent. Corrigé par moment : en retard, il se
 * dévoue aux renforts ; en infériorité ou blessé, il se garde.
 */
const renfort = leekProfile.withWeights({ attack: ATTACK.principal, allyBoost: ALLY_BOOST.prioritaire })
	.when(SITUATION.inferiorite, { survival: SURVIVAL.prudent })
	.when(SITUATION.retard, { allyBoost: ALLY_BOOST.devoue })
	.when(SITUATION.blesse, { selfHeal: SELF_HEAL.normal, survival: SURVIVAL.prudent })

const roleProfiles: RoleProfiles = {
	frappeur,
	soigneur,
	renfort,
	"soigneur-renfort": corrigeSoigneur(soigneurDeBase.withWeights({ allyBoost: ALLY_BOOST.prioritaire }))
}

/** Profil des bulbes invoqués (ils jouent le même livre, `Team/BulbTurn.ts`) : `BULB_WEIGHTS` (`BookObjective.ts`). */
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	// Rôle du tour (chef ou suiveur) et succession du chef : journal ; les ordres sont lus et publiés par `playBookTurn`.
	guarded("src/Main/TournoiAdaptatif_Book.ts", "logRole", () => logRole(Fight.me))
	playBookTurn(leekProfile, bulbProfile, roleProfiles)
}
