// @version:5.8
// file version: 12
import { playBookTurn } from "../Brain/BookTurn.js"
import { applyFoeLoadout, recordFightResult } from "../Brain/FoeMemory.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { BULB_WEIGHTS } from "../Classes/Plannification/BookObjective.js"
import { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } from "../Classes/Plannification/WeightLevels.js"
import { guarded } from "../Toolbox/Debug.js"
import { logRole } from "../Team/TeamRoles.js"

/**
 * IA de Poireautecteur, 3e poireau d'équipe. Suiveur (le chef est élu par son nom : Kassbi), il joue le livre de Kassbi
 * (`playBookTurn`, comme `Kassbi_Subordinate.ts`) avec ses propres armes et puces, lues à chaque tour. Différence : ses poids de
 * soigneur (ci-dessous). Son récit de fin de tour (la mangeaille et la fête) ne dépend pas de ce fichier mais du nom du poireau
 * qui le joue (`lifeLinesOf`, `Toolbox/Speeches.ts`).
 */
/** Poids de soigneur : soin perso et allié prioritaires (2 ; Kassbi : accessoires, 0,5), le reste comme Kassbi (sens : `WeightLevels.ts`). */
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif,
	kill: KILL.normal,
	defense: DEFENSE.normal,
	shield: SHIELD.inclus,
	selfHeal: SELF_HEAL.prioritaire,
	allyHeal: ALLY_HEAL.prioritaire,
	allyBoost: ALLY_BOOST.accessoire,
	progress: PROGRESS.presse,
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
	guarded("src/Main/Poireautecteur_Book.ts", "logRole", () => logRole(Fight.me))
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
