// @version:5.8
// file version: 19
import { playBookTurn } from "../Brain/BookTurn.js"
import { applyFoeLoadout, recordFightResult } from "../Brain/FoeMemory.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { BULB_WEIGHTS } from "../Classes/Plannification/BookObjective.js"
import { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } from "../Classes/Plannification/WeightLevels.js"
import { guarded } from "../Toolbox/Debug.js"
import { logRole } from "../Team/TeamRoles.js"

/**
 * IA du poireau subalterne (combats d'équipe, Kassbi chef). Il joue le livre de Kassbi (`playBookTurn`, même faisceau) sur son
 * propre profil, sur l'état réel de son tour (aucun plan ne lui vient du chef). Suiveur, il recopie l'ordre du chef (cible désignée,
 * `Team/TeamOrders.ts`) sur son tableau pour ses bulbes, et reçoit l'objectif qui vaut le plus (soin ou tir, `followerOrder`, fiche 312),
 * combiné à son profil ; son livre choisit sa cible par le score (fiche 302 : aucune cible imposée) et,
 * comme Kassbi, peut soigner un poireau allié (option notée par le score, `BookOptions.allies`) ; chef (Kassbi mort, ou seul), il publie
 * à son tour ses ordres. Chaque poireau exécute sa propre IA : l'état du module (mémoire, historique, tableau d'ordres) est le sien,
 * seul un message passe de l'un à l'autre.
 */
/** Poids du choix des plans du subalterne (voir `Kassbi_Book.ts` pour le sens de chacun). */
const leekProfile = new LeekProfile({
	attack: ATTACK.principal,
	kill: KILL.normal,
	defense: DEFENSE.normal,
	shield: SHIELD.inclus,
	selfHeal: SELF_HEAL.accessoire,
	allyHeal: ALLY_HEAL.accessoire,
	allyBoost: ALLY_BOOST.accessoire,
	progress: PROGRESS.normal,
	survival: SURVIVAL.important
})

/**
 * Profil des bulbes invoqués (ils jouent le même livre, `Team/BulbTurn.ts`) : `BULB_WEIGHTS` (`BookObjective.ts`), soutien qui frappe
 * quand il peut. Soin et boost d'un poireau allié comptent double ou plus, l'attaque et la mise à mort moins de la moitié de Kassbi ;
 * leur propre danger ne compte pas ; un tour mortel leur coûte ce qu'ils valent encore × le risque d'en mourir (survie importante, fiche 132).
 */
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	// Rôle du tour (chef ou suiveur) et succession du chef : journal ; les ordres sont lus et publiés par `playBookTurn`.
	guarded("src/Main/Kassbi_Subordinate.ts", "logRole", () => logRole(Fight.me))
	playBookTurn(leekProfile, bulbProfile)
}

/** Appelé par le jeu avant le premier tour : équipement `Anti_Mage_<nom>` si un ennemi est un mage connu (`Brain/FoeMemory.ts`). */
export function beforeFight(): void {
	applyFoeLoadout()
}

/** Appelé par le jeu après le combat : résultat compté contre chaque poireau ennemi noté (`Brain/FoeMemory.ts`). */
export function afterFight(): void {
	recordFightResult()
}
