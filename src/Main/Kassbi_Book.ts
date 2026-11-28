// @version:5.8
// file version: 18
import { playBookTurn } from "../Brain/BookTurn.js"
import { LeekProfile } from "../Classes/LeekProfile.js"

/**
 * Profil : l'agressivité fixée ici choisit l'objectif du faisceau (`objectiveFor`) et les seuils du repli gelé. Il installe
 * aussi la journalisation (zones affichées coupées par défaut) : pour une mise au point, `.showTargetZone()`,
 * `.showDangerZone()` ou `.showAccessibleZone()` à la suite de la déclaration. Tout le reste du tour est dans `Brain/BookTurn.ts`.
 */
const leekProfile = new LeekProfile(50)

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	playBookTurn(leekProfile)
}
