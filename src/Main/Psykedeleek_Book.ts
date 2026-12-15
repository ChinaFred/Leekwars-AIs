// @version:5.8
// file version: 14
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
 * IA de Psykedeleek, booster. Il joue le livre de Kassbi (`playBookTurn`) avec ses propres armes et puces, lues à chaque tour : boost
 * d'allié prioritaire (1,5 : un point de dégât que l'allié gagne passe devant un tir), attaque d'appoint (0,4), le reste comme Kassbi (sens :
 * `WeightLevels.ts`). Armure, sa passion : ses boucliers et gains de vie max se posent aussi sur un allié ou un bulbe, notés par la perte qu'ils lui
 * évitent (fiche 146, `AllyGuard.ts`) au poids prioritaire du soin d'un allié (2 : une armure utile passe devant un tir), et 1,5 fois plus sur le
 * chef (`favorLeaderGuard`, `LEADER_GUARD`) ; ses boosts d'allié valent le gain de dégâts estimé de l'allié (`AllySupport.ts`). En équipe, le chef est élu à chaque
 * tour (`TeamRoles.ts` : Kassbi s'il est là, sinon le plus petit identifiant).
 */
// Chasse aux coffres (décision de l'éleveur du 15 décembre 2026) : tout survivant gagne le butin ; la survie d'abord, sans autre règle.
const leekProfile = new LeekProfile({
	attack: ATTACK.principal,
	kill: KILL.prioritaire,
	defense: DEFENSE.leger,
	shield: SHIELD.inclus,
	selfHeal: SELF_HEAL.accessoire,
	allyHeal: ALLY_HEAL.prioritaire,
	allyBoost: ALLY_BOOST.prioritaire,
	progress: PROGRESS.normal,
	survival: SURVIVAL.important
}).when(SITUATION.chasse, { survival: SURVIVAL.vital }).favorLeaderGuard()

/** Profil de ses bulbes invoqués (ils jouent le même livre, `Team/BulbTurn.ts`) : `BULB_WEIGHTS` (`BookObjective.ts`). */
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	// Rôle du tour (chef ou suiveur) et succession du chef : journal ; les ordres sont lus et publiés par `playBookTurn`.
	guarded("src/Main/Psykedeleek_Book.ts", "logRole", () => logRole(Fight.me))
	playBookTurn(leekProfile, bulbProfile)
}
