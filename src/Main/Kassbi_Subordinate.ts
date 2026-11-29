// @version:5.8
// file version: 8
import { playBookTurn } from "../Brain/BookTurn.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { guarded } from "../Toolbox/Debug.js"
import { logRole } from "../Team/TeamRoles.js"

/**
 * IA du poireau subalterne (combats d'équipe, Kassbi chef). Il joue le livre de Kassbi (`playBookTurn`, même faisceau) sur son
 * propre profil. Suiveur, il lit l'ordre du chef (cible désignée, `Team/TeamOrders.ts`) et ne vise qu'elle quand il peut la
 * toucher ce tour ; comme Kassbi, son livre peut soigner un poireau allié (option notée par le score, `BookOptions.allies`) ;
 * chef (Kassbi mort, ou seul), il publie à son tour ses ordres. Chaque poireau exécute sa propre IA : l'état
 * du module (mémoire, historique, tableau d'ordres) est le sien, seul un message passe de l'un à l'autre.
 */
/** Poids du choix des plans du subalterne (voir `Kassbi_Book.ts` pour le sens de chacun). */
const leekProfile = new LeekProfile({
	attack: 1, kill: 0.5, defense: 0.5, shield: 0, selfHeal: 0.5, allyHeal: 0.5, progress: 1.25, survival: 1
})

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	// Rôle du tour (chef ou suiveur) et succession du chef : journal ; les ordres sont lus et publiés par `playBookTurn`.
	guarded("src/Main/Kassbi_Subordinate.ts", "logRole", () => logRole(Fight.me))
	playBookTurn(leekProfile)
}
