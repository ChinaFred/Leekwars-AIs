// @version:5.8
// file version: 1
/** Frappe fort et achève volontiers, sans trop se soucier des coups reçus ni de ses alliés. */
import { playBookTurn } from "../Brain/BookTurn.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { BULB_WEIGHTS } from "../Classes/Plannification/BookObjective.js"
import { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } from "../Classes/Plannification/WeightLevels.js"

// IA de test (`src/Tests/`) : livre de Kassbi (`Main/Kassbi_Book.ts`) avec un profil typé, proposée par Kassleek HQ pour les combats de
// test ; jamais assignée à un poireau en combat classé. Poids : niveaux nommés seulement (sens de chaque niveau : `WeightLevels.ts`).
const leekProfile = new LeekProfile({
	attack: ATTACK.acharne,
	kill: KILL.fort,
	defense: DEFENSE.leger,
	shield: SHIELD.inclus,
	selfHeal: SELF_HEAL.accessoire,
	allyHeal: ALLY_HEAL.indifferent,
	allyBoost: ALLY_BOOST.indifferent,
	progress: PROGRESS.presse,
	survival: SURVIVAL.important
})

/** Profil des bulbes invoqués : `BULB_WEIGHTS` (`BookObjective.ts`), comme pour Kassbi. */
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	playBookTurn(leekProfile, bulbProfile)
}
