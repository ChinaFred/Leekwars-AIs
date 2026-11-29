// @version:5.8
// file version: 4
import { playBookTurn } from "../Brain/BookTurn.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { guarded } from "../Toolbox/Debug.js"
import { logRole } from "../Team/TeamRoles.js"

/**
 * IA du poireau subalterne (combats d'équipe, Kassbi chef). Il joue le livre de Kassbi (`playBookTurn`, même faisceau) sur son
 * propre profil. Suiveur, il lit l'ordre du chef (cible désignée, `Team/TeamOrders.ts`) et ne vise qu'elle quand il peut la
 * toucher ce tour ; il soigne un poireau allié en urgence avant son plan, puis lui-même ou un allié avec les PT restants
 * (`Team/TeamHeal.ts`) ; chef (Kassbi mort, ou seul), il publie à son tour ses ordres. Chaque poireau exécute sa propre IA : l'état
 * du module (mémoire, historique, tableau d'ordres) est le sien, seul un message passe de l'un à l'autre.
 */
const leekProfile = new LeekProfile(50)

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	// Rôle du tour (chef ou suiveur) et succession du chef : journal ; les ordres sont lus et publiés par `playBookTurn`.
	guarded("src/Main/Kassbi_Subordinate.ts", "logRole", () => logRole(Fight.me))
	playBookTurn(leekProfile)
}
