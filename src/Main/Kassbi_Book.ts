// @version:5.8
// file version: 26
import { playBookTurn } from "../Brain/BookTurn.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { BULB_WEIGHTS } from "../Classes/Plannification/BookObjective.js"
import { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } from "../Classes/Plannification/WeightLevels.js"

/**
 * Profil de Kassbi : les POIDS avec lesquels le livre choisit ses plans (`PlanWeights`, `BookObjective.ts`). Plus un poids est
 * haut, plus ce terme du tour compte. Chaque poids s'écrit par un niveau nommé (`WeightLevels.ts` : un commentaire par niveau dit
 * son effet en combat) ; un nombre reste accepté pour un réglage fin. Les poids : `attack` (dégâts infligés), `kill` (prime de
 * mise à mort, part des dégâts du tour qui tue), `defense` (prix d'un PV que je m'attends à perdre : la perte attendue du danger
 * exposé, `BookObjective.expectedLoss`, est retranchée), `shield` (danger évité par mes boucliers), `selfHeal` (mon soin),
 * `allyHeal` (soin d'un poireau allié), `allyBoost` (boost d'un poireau allié : son gain de dégâts estimé), `progress` (approche,
 * seulement sans dégâts), `survival` (pénalité d'un tour mortel : ne départage que des plans tous mortels, un tour mortel n'est
 * jamais choisi s'il existe un autre plan). Le profil installe aussi la journalisation (zones affichées coupées par défaut) : pour
 * une mise au point, `.showTargetZone()`, `.showDangerZone()` ou `.showAccessibleZone()` à la suite de la déclaration. Messages
 * d'équipe reçus par un poireau suiveur (`[Team] message from …`) : affichés par défaut, `.showTeamMessages(false)` les coupe.
 * Tout le reste du tour est dans `Brain/BookTurn.ts`.
 */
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
 * leur propre danger et leur survie ne comptent pas (un tour mortel reste écarté s'il existe un autre plan).
 */
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	playBookTurn(leekProfile, bulbProfile)
}
