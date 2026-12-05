// @version:5.8
// file version: 1
/** Se protège avec ses boucliers et veille sur ses alliés, en avançant prudemment. */
import { playBookTurn } from "../Brain/BookTurn.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { BULB_WEIGHTS } from "../Classes/Plannification/BookObjective.js"
import { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } from "../Classes/Plannification/WeightLevels.js"

// IA de test (`src/Tests/`) : livre de Kassbi (`Main/Kassbi_Book.ts`) avec un profil typé, proposée par Kassleek HQ pour les combats de
// test ; jamais assignée à un poireau en combat classé. Poids : niveaux nommés seulement (sens de chaque niveau : `WeightLevels.ts`).
const leekProfile = new LeekProfile({
	attack: ATTACK.secondaire,
	kill: KILL.normal,
	defense: DEFENSE.prudent,
	shield: SHIELD.prioritaire,
	selfHeal: SELF_HEAL.normal,
	allyHeal: ALLY_HEAL.prioritaire,
	allyBoost: ALLY_BOOST.accessoire,
	progress: PROGRESS.lent,
	survival: SURVIVAL.prudent
})

/** Profil des bulbes invoqués : `BULB_WEIGHTS` (`BookObjective.ts`), comme pour Kassbi. */
const bulbProfile = new LeekProfile(BULB_WEIGHTS)

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	playBookTurn(leekProfile, bulbProfile)
}
