// @version:5.8
// file version: 20
import { playBookTurn } from "../Brain/BookTurn.js"
import { LeekProfile } from "../Classes/LeekProfile.js"

/**
 * Profil de Kassbi : les POIDS avec lesquels le livre choisit ses plans (`PlanWeights`, `BookObjective.ts`). Plus un poids est
 * haut, plus ce terme du tour compte : `attack` (dégâts infligés), `kill` (prime de mise à mort, part des dégâts du tour qui
 * tue), `defense` (danger exposé retranché), `shield` (danger évité par mes boucliers), `selfHeal` (mon soin), `allyHeal` (soin
 * d'un poireau allié), `progress` (approche, seulement sans dégâts), `survival` (pénalité d'un tour mortel : ne départage
 * que des plans tous mortels, un tour mortel n'est jamais choisi s'il existe un autre plan). Le profil installe aussi la journalisation (zones affichées
 * coupées par défaut) : pour une mise au point, `.showTargetZone()`, `.showDangerZone()` ou `.showAccessibleZone()` à la suite
 * de la déclaration. Tout le reste du tour est dans `Brain/BookTurn.ts`.
 */
const leekProfile = new LeekProfile({
	attack: 1, kill: 0.5, defense: 0.5, shield: 0, selfHeal: 0.5, allyHeal: 0.5, progress: 1.25, survival: 1
})

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	playBookTurn(leekProfile)
}
