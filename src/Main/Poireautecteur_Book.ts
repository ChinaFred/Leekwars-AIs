// @version:5.8
// file version: 21
import { playBookTurn } from "../Brain/BookTurn.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { SITUATION } from "../Classes/SituationProfile.js"
import { BULB_WEIGHTS } from "../Classes/Plannification/BookObjective.js"
import { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } from "../Classes/Plannification/WeightLevels.js"
import { guarded } from "../Toolbox/Debug.js"
import { logRole } from "../Team/TeamRoles.js"

// Hooks du jeu : le moteur ne les trouve que sur l'entrée du poireau (`Hook/hooks.ts`).
export { afterFight, beforeFight } from "../Hook/hooks.js"

/**
 * IA de Poireautecteur, 3e poireau d'équipe. Suiveur (le chef est élu par son nom : Kassbi), il joue le livre de Kassbi
 * (`playBookTurn`, comme `GrosPoivreau_Book.ts`) avec ses propres armes et puces, lues à chaque tour. Différence : ses poids de
 * soigneur (ci-dessous). Son récit de fin de tour (la mangeaille et la fête) ne dépend pas de ce fichier mais du nom du poireau
 * qui le joue (`lifeLinesOf`, `Toolbox/Speeches.ts`).
 */
/** Poids de soigneur : soin d'allié prioritaire (2 ; Kassbi : accessoire, 0,5), soin perso normal (1 ; prioritaire jusqu'au 14 déc. 2026 : un solo sur trois finissait en nul, soin préféré au tir), le reste comme Kassbi (sens : `WeightLevels.ts`). */
// Chasse aux coffres (décision de l'éleveur du 15 décembre 2026) : tout survivant gagne le butin ; la survie d'abord, sans autre règle.
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif,
	kill: KILL.normal,
	defense: DEFENSE.normal,
	shield: SHIELD.inclus,
	selfHeal: SELF_HEAL.normal,
	allyHeal: ALLY_HEAL.prioritaire,
	allyBoost: ALLY_BOOST.accessoire,
	progress: PROGRESS.presse,
	survival: SURVIVAL.important
}).when(SITUATION.chasse, { survival: SURVIVAL.vital })
	// Combat d'équipe (type 2) : la carte additionne le danger de tous les ennemis comme s'ils me visaient tous, ce qui n'arrive pas à six
	// contre six ; un tour « mortel » y coûte donc la moitié (combat 55917259 : toute l'équipe se cachait derrière la tourelle).
	.when(SITUATION.equipe, { survival: SURVIVAL.temeraire })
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
	// Rôle du tour (chef ou suiveur) et succession du chef : journal ; les ordres sont lus et publiés par `playBookTurn`.
	guarded("src/Main/Poireautecteur_Book.ts", "logRole", () => logRole(Fight.me))
	playBookTurn(leekProfile, bulbProfile)
}
