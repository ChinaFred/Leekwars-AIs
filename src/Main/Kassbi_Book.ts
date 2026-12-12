// @version:5.8
// file version: 35
import { playBookTurn } from "../Brain/BookTurn.js"
import { applyFoeLoadout, recordFightResult } from "../Brain/FoeMemory.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { BULB_WEIGHTS } from "../Classes/Plannification/BookObjective.js"
import { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } from "../Classes/Plannification/WeightLevels.js"

/**
 * Profil de Kassbi : les POIDS avec lesquels le livre choisit ses plans (`PlanWeights`, `BookObjective.ts`). Plus un poids est
 * haut, plus ce terme du tour compte. Chaque poids s'écrit par un niveau nommé (`WeightLevels.ts` : un commentaire par niveau dit
 * son effet en combat) ; un nombre reste accepté pour un réglage fin. Les poids : `attack` (dégâts infligés), `kill` (prime de
 * mise à mort, part des dégâts du tour qui tue), `defense` (prix d'un PV que je m'attends à perdre : la perte attendue du danger
 * exposé, `BookObjective.expectedLoss`, est retranchée), `shield` (danger évité par mes boucliers), `selfHeal` (mon soin),
 * `allyHeal` (soin d'un poireau allié), `allyBoost` (boost d'un poireau allié : son gain de dégâts estimé), `progress` (approche ;
 * sur une étape qui tire, pas gagnés ou perdus après le tir), `survival` (poids du coût d'un tour mortel, `deathCost` : à 1, un tour mortel perd 1 000
 * points × la chance d'y mourir ; à 0, il ne coûte rien). Le profil installe aussi la journalisation (zones affichées coupées par défaut) : pour
 * une mise au point, `.showTargetZone()`, `.showDangerZone()` ou `.showAccessibleZone()` à la suite de la déclaration. Messages
 * d'équipe reçus par un poireau suiveur (`[Team] message from …`) : affichés par défaut, `.showTeamMessages(false)` les coupe.
 * Tout le reste du tour est dans `Brain/BookTurn.ts`.
 */
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif,
	kill: KILL.fort,
	defense: DEFENSE.normal,
	shield: SHIELD.inclus,
	selfHeal: SELF_HEAL.normal,
	allyHeal: ALLY_HEAL.accessoire,
	allyBoost: ALLY_BOOST.indifferent,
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
