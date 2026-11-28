// @version:5.8
// file version: 2
import { playBookTurn } from "../Brain/BookTurn.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { guarded } from "../Toolbox/Debug.js"
import { logRole } from "../Team/TeamRoles.js"

/**
 * IA du poireau subalterne (combats d'équipe, Kassbi chef). Étape autonome : sans chef, il joue exactement comme
 * Kassbi (`playBookTurn`, même livre de combos et même faisceau) sur son propre profil. La lecture des ordres du chef
 * (plan daté, ennemi à cibler) viendra se placer AVANT `playBookTurn`, qui reste le repli dans tous les cas où aucun
 * ordre valide n'est reçu. Chaque poireau exécute sa propre IA : l'état du module (mémoire, historique) est le sien.
 */
const leekProfile = new LeekProfile(50)

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	// Rôle du tour (chef ou suiveur) et succession du chef : journal seulement, le jeu reste celui de Kassbi.
	guarded("src/Main/Kassbi_Subordinate.ts", "logRole", () => logRole(Fight.me))
	playBookTurn(leekProfile)
}
