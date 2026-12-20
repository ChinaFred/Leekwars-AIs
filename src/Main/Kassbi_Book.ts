// @version:5.8
// file version: 45
import { playBookTurn } from "../Brain/BookTurn.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { SITUATION } from "../Classes/SituationProfile.js"
import { BULB_WEIGHTS } from "../Classes/Plannification/BookObjective.js"
import { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } from "../Classes/Plannification/WeightLevels.js"

// Hooks du jeu : le moteur ne les trouve que sur l'entrée du poireau (`Hook/hooks.ts`).
export { afterFight, beforeFight } from "../Hook/hooks.js"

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
// Chasse aux coffres (décision de l'éleveur du 15 décembre 2026) : tout survivant gagne le butin ; la survie d'abord, sans autre règle.
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif,
	kill: KILL.fort,
	// Décision de l'éleveur du 15 décembre 2026 : un PV perdu vaut un demi-point de dégât (rejeu de 49 combats : 52 % de tours sans tir -> 47 %, sans tour mortel de plus).
	defense: DEFENSE.leger,
	shield: SHIELD.inclus,
	selfHeal: SELF_HEAL.normal,
	allyHeal: ALLY_HEAL.accessoire,
	allyBoost: ALLY_BOOST.indifferent,
	progress: PROGRESS.presse,
	survival: SURVIVAL.important
}).when(SITUATION.chasse, { survival: SURVIVAL.vital })
	// Combat d'équipe (type 2) : la carte additionne le danger de tous les ennemis comme s'ils me visaient tous, ce qui n'arrive pas à six
	// contre six ; un tour « mortel » y coûte donc la moitié (combat 55917259 : toute l'équipe se cachait derrière la tourelle).
	.when(SITUATION.equipe, { survival: SURVIVAL.temeraire })
	// Solo (décision de l'éleveur du 16 décembre 2026) : contre un tank qui se soigne, se soigner et s'abriter fait perdre la course ; soin de soi
	// accessoire et survie téméraire (rejeu des 7 combats contre Pomdeter : 141 -> 170 dégâts prévus par tour ; 12 solos gagnés : +4 %).
	.when(SITUATION.solo, { selfHeal: SELF_HEAL.accessoire, survival: SURVIVAL.temeraire })
	// Solo contre un ennemi sous gros bouclier absolu (décision de l'éleveur du 20 décembre 2026) : un PV perdu y vaut de nouveau un point de dégât,
	// pour ne pas sauter au contact pour un coup amoindri et lui offrir sa rafale ; on attend que le bouclier tombe. Contre LeekWaled (7 défaites),
	// Kassbi sautait sous 204 de bouclier pour 280 dégâts et en recevait 920. Rejeu sous la limite d'opérations de 45 solos : dégâts prévus par
	// tour 294 -> 287, danger 437 -> 407 ; seul le prix du danger compte, l'envie d'avancer ne change aucun choix.
	.when([SITUATION.solo, SITUATION.protege], { defense: DEFENSE.normal })
	// Battle royale : tous les autres sont ennemis et sources de danger ; seul le dernier vivant gagne, donc on frappe tant qu'on est en forme
	// (coup de grâce prioritaire, danger pesé léger, survie téméraire) et on revient aux poids prudents une fois blessé (moitié de la vie).
	.when(SITUATION.battleRoyale, { kill: KILL.prioritaire, defense: DEFENSE.leger, survival: SURVIVAL.temeraire })
	.when([SITUATION.battleRoyale, SITUATION.blesse], { defense: DEFENSE.normal, survival: SURVIVAL.important, selfHeal: SELF_HEAL.normal })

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
