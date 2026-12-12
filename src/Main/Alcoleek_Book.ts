// @version:5.8
// file version: 3
import { playBookTurn } from "../Brain/BookTurn.js"
import { applyFoeLoadout, recordFightResult } from "../Brain/FoeMemory.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { BULB_WEIGHTS } from "../Classes/Plannification/BookObjective.js"
import { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } from "../Classes/Plannification/WeightLevels.js"
import { guarded } from "../Toolbox/Debug.js"
import { logRole } from "../Team/TeamRoles.js"

/**
 * IA d'Alcoleek, soigneur. Il joue le livre de Kassbi (`playBookTurn`) avec ses propres armes et puces, lues à chaque tour, et les poids de
 * soigneur de Poireautecteur : soin perso et soin d'allié prioritaires (2), le reste comme Kassbi (sens : `WeightLevels.ts`). En équipe, le
 * chef est élu à chaque tour (`TeamRoles.ts` : Kassbi s'il est là, sinon le plus petit identifiant).
 */
const leekProfile = new LeekProfile({
	attack: ATTACK.principal,
	kill: KILL.normal,
	defense: DEFENSE.normal,
	shield: SHIELD.inclus,
	selfHeal: SELF_HEAL.prioritaire,
	allyHeal: ALLY_HEAL.prioritaire,
	allyBoost: ALLY_BOOST.accessoire,
	progress: PROGRESS.normal,
	survival: SURVIVAL.important
})

/** Profil de ses bulbes invoqués (ils jouent le même livre, `Team/BulbTurn.ts`) : `BULB_WEIGHTS` (`BookObjective.ts`). */
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	// Rôle du tour (chef ou suiveur) et succession du chef : journal ; les ordres sont lus et publiés par `playBookTurn`.
	guarded("src/Main/Alcoleek_Book.ts", "logRole", () => logRole(Fight.me))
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
