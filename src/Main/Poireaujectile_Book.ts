// @version:5.8
// file version: 13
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
 * IA de Poireaujectile, tireur. Il joue le livre de Kassbi (`playBookTurn`) avec ses propres armes et puces, lues à chaque tour, et les
 * poids de combattant de GrosPoivreau : attaque offensive, mise à mort forte, approche pressée, soin perso accessoire, alliés indifférents
 * (sens de chaque poids : `Kassbi_Book.ts` et `WeightLevels.ts`). En équipe, le chef est élu à chaque tour (`TeamRoles.ts` : Kassbi s'il est
 * là, sinon le plus petit identifiant). Son récit de fin de tour (la balistique) suit le nom du poireau (`lifeLinesOf`, `Toolbox/Speeches.ts`).
 */
// Chasse aux coffres (décision de l'éleveur du 15 décembre 2026) : tout survivant gagne le butin ; la survie d'abord, sans autre règle.
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif,
	kill: KILL.fort,
	defense: DEFENSE.normal,
	shield: SHIELD.inclus,
	selfHeal: SELF_HEAL.accessoire,
	allyHeal: ALLY_HEAL.accessoire,
	allyBoost: ALLY_BOOST.normal,
	progress: PROGRESS.presse,
	survival: SURVIVAL.important
}).when(SITUATION.chasse, { survival: SURVIVAL.vital })
	// Solo (décision de l'éleveur du 21 décembre 2026) : contre un poireau de son niveau qui avance, rester à portée d'Étincelle fait perdre la
	// course aux dégâts ; un tour à la Mitrailleuse jugé « mortel » à 30 % y coûte la moitié (5 défaites du 15 au 20 décembre, aucun tir d'arme).
	.when(SITUATION.solo, { survival: SURVIVAL.temeraire })
	// Solo face à un adversaire qui se renforce sans le toucher (décision de l'éleveur du 21 décembre 2026, combat 56185523) : attendre hors de
	// portée lui laisse poser ses boucliers et invoquer ses bulbes soigneurs ; le danger de l'approche pèse alors moitié moins. Le premier PV
	// perdu rend les poids du solo.
	.when([SITUATION.solo, SITUATION.renforce], { defense: DEFENSE.indifferent })
	// Combat d'équipe (type 2) : la carte additionne le danger de tous les ennemis comme s'ils me visaient tous, ce qui n'arrive pas à six
	// contre six ; un tour « mortel » y coûte donc la moitié (combat 55917259 : toute l'équipe se cachait derrière la tourelle).
	.when(SITUATION.equipe, { survival: SURVIVAL.temeraire })
	// Battle royale : tous les autres sont ennemis et sources de danger ; seul le dernier vivant gagne, donc on frappe tant qu'on est en forme
	// (coup de grâce prioritaire, danger pesé léger, survie téméraire) et on revient aux poids prudents une fois blessé (moitié de la vie).
	.when(SITUATION.battleRoyale, { kill: KILL.prioritaire, defense: DEFENSE.leger, survival: SURVIVAL.temeraire })
	.when([SITUATION.battleRoyale, SITUATION.blesse], { defense: DEFENSE.normal, survival: SURVIVAL.important, selfHeal: SELF_HEAL.normal })

/** Profil de ses bulbes invoqués (ils jouent le même livre, `Team/BulbTurn.ts`) : `BULB_WEIGHTS` (`BookObjective.ts`). */
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	// Rôle du tour (chef ou suiveur) et succession du chef : journal ; les ordres sont lus et publiés par `playBookTurn`.
	guarded("src/Main/Poireaujectile_Book.ts", "logRole", () => logRole(Fight.me))
	playBookTurn(leekProfile, bulbProfile)
}
