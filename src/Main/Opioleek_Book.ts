// @version:5.8
// file version: 9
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
 * IA d'Opioleek, quatrième poireau du compte Kassbinette (né le 13 décembre 2026, niveau 1 : Pistolet, capital en force). Il joue le livre
 * de Kassbi (`playBookTurn`) avec ses propres armes et puces, lues à chaque tour, et les poids de combattant de GrosPoivreau : attaque
 * offensive, mise à mort forte, approche pressée, soin perso accessoire, alliés indifférents (sens de chaque poids : `Kassbi_Book.ts` et
 * `WeightLevels.ts`). En équipe, le chef est élu à chaque tour (`TeamRoles.ts`). Son récit de fin de tour (le pavot, la dose et le manque)
 * suit le nom du poireau (`lifeLinesOf`, `Toolbox/Speeches.ts`).
 */
// Opioleek n'a que 525 PV : avec une défense « normale » et une survie « importante », presque toute case d'où il peut tirer lui coûtait
// plus que ses coups ne rapportaient, et il passait ses tours caché à se soigner (solos perdus contre TheCésar, 693 PV). Défense « légère »
// et survie « téméraire » : un bon tir vaut quelques coups reçus.
// Chasse aux coffres (décision de l'éleveur du 15 décembre 2026) : tout survivant gagne le butin ; la survie d'abord, sans autre règle.
const leekProfile = new LeekProfile({
	attack: ATTACK.offensif,
	kill: KILL.fort,
	defense: DEFENSE.leger,
	shield: SHIELD.inclus,
	selfHeal: SELF_HEAL.accessoire,
	allyHeal: ALLY_HEAL.indifferent,
	allyBoost: ALLY_BOOST.indifferent,
	progress: PROGRESS.presse,
	survival: SURVIVAL.temeraire
}).when(SITUATION.chasse, { survival: SURVIVAL.vital })
	// Combat d'équipe (type 2) : la carte additionne le danger de tous les ennemis comme s'ils me visaient tous, ce qui n'arrive pas à six
	// contre six ; un tour « mortel » y coûte donc la moitié (combat 55917259 : toute l'équipe se cachait derrière la tourelle).
	// Soutien des alliés « accessoire » en équipe (demande de l'éleveur du 1er janvier 2027 : les petits soutiennent les gros) : il porte
	// Perfusion, Vaccin, Bouclier, Armure et Rempart, mais ses alliés ne comptaient pas du tout ; ses PT libres vont maintenant à les soigner
	// et les protéger, et ses coups de zone évitent de les toucher. Seul ou en éleveur, rien ne change.
	.when(SITUATION.equipe, { survival: SURVIVAL.temeraire, allyHeal: ALLY_HEAL.accessoire, allyBoost: ALLY_BOOST.accessoire })
	// Battle royale : tous les autres sont ennemis et sources de danger ; seul le dernier vivant gagne, donc on frappe tant qu'on est en forme
	// (coup de grâce prioritaire, danger pesé léger, survie téméraire) et on revient aux poids prudents une fois blessé (moitié de la vie).
	.when(SITUATION.battleRoyale, { kill: KILL.prioritaire, defense: DEFENSE.leger, survival: SURVIVAL.temeraire })
	.when([SITUATION.battleRoyale, SITUATION.blesse], { defense: DEFENSE.normal, survival: SURVIVAL.important, selfHeal: SELF_HEAL.normal })

/** Profil de ses bulbes invoqués (ils jouent le même livre, `Team/BulbTurn.ts`) : `BULB_WEIGHTS` (`BookObjective.ts`). */
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	// Rôle du tour (chef ou suiveur) et succession du chef : journal ; les ordres sont lus et publiés par `playBookTurn`.
	guarded("src/Main/Opioleek_Book.ts", "logRole", () => logRole(Fight.me))
	playBookTurn(leekProfile, bulbProfile)
}
