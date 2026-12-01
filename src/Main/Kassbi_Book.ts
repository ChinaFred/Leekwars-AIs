// @version:5.8
// file version: 26
import { playBookTurn } from "../Brain/BookTurn.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { BULB_WEIGHTS } from "../Classes/Plannification/BookObjective.js"

/**
 * Profil de Kassbi : les POIDS avec lesquels le livre choisit ses plans (`PlanWeights`, `BookObjective.ts`). Plus un poids est
 * haut, plus ce terme du tour compte : `attack` (dégâts infligés), `kill` (prime de mise à mort, part des dégâts du tour qui
 * tue), `defense` (prix d'un PV que je m'attends à perdre : la perte attendue du danger exposé, `BookObjective.expectedLoss`, est
 * retranchée), `shield` (danger évité par mes boucliers), `selfHeal` (mon soin), `allyHeal` (soin
 * d'un poireau allié), `allyBoost` (boost d'un poireau allié : son gain de dégâts estimé), `progress` (approche, seulement sans dégâts), `survival` (poids du coût d'un tour mortel,
 * `deathCost` : à 1, un tour mortel perd au moins 1 000 points ; à 0, il ne coûte rien). Le profil installe aussi la journalisation (zones affichées
 * coupées par défaut) : pour une mise au point, `.showTargetZone()`, `.showDangerZone()` ou `.showAccessibleZone()` à la suite
 * de la déclaration. Messages d'équipe reçus par un poireau suiveur (`[Team] message from …`) : affichés par défaut,
 * `.showTeamMessages(false)` les coupe. Tout le reste du tour est dans `Brain/BookTurn.ts`.
 */
const leekProfile = new LeekProfile({
	attack: 1, kill: 0.5, defense: 1, shield: 0, selfHeal: 0.5, allyHeal: 0.5, allyBoost: 0.5, progress: 1.25, survival: 1
})

/**
 * Profil des bulbes invoqués (ils jouent le même livre, `Team/BulbTurn.ts`) : `BULB_WEIGHTS` (`BookObjective.ts`), soutien qui frappe
 * quand il peut. Soin et boost d'un poireau allié comptent double ou plus, l'attaque et la mise à mort moins de la moitié de Kassbi ;
 * leur propre danger et leur survie ne comptent pas (`survival` 0 : un tour mortel ne leur coûte rien, le score seul décide, fiche 129).
 */
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	playBookTurn(leekProfile, bulbProfile)
}
