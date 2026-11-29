// @version:5.8
// file version: 2
import { playBookTurn } from "../Brain/BookTurn.js"
import { LeekProfile } from "../Classes/LeekProfile.js"
import { guarded } from "../Toolbox/Debug.js"
import { SPEECH_POIREAUTECTEUR_LIFE } from "../Toolbox/Speeches.js"
import { logRole } from "../Team/TeamRoles.js"

/**
 * IA de Poireautecteur, 3e poireau d'équipe. Suiveur (le chef est élu par son nom : Kassbi), il joue le livre de Kassbi
 * (`playBookTurn`, comme `Kassbi_Subordinate.ts`) avec ses propres armes et puces, lues à chaque tour. Différences : ses poids de
 * soigneur (ci-dessous) et son récit de fin de tour, la mangeaille et la fête (`SPEECH_POIREAUTECTEUR_LIFE`).
 */
/** Poids de soigneur : soin perso et allié à 2 (Kassbi : 0,5), le reste comme Kassbi (sens de chacun : `Kassbi_Book.ts`) ; récit de Poireautecteur. */
const leekProfile = new LeekProfile({
	attack: 1, kill: 0.5, defense: 0.5, shield: 0, selfHeal: 2, allyHeal: 2, allyBoost: 0.5, progress: 1.25, survival: 1
}).lifeStory(SPEECH_POIREAUTECTEUR_LIFE)

/**
 * Profil des bulbes invoqués (ils jouent le même livre, `Team/BulbTurn.ts`) : kamikazes, ils frappent les ennemis et soignent les
 * poireaux alliés et les boostent, jamais eux-mêmes ; leur propre danger et leur survie ne comptent pas (un tour mortel reste écarté s'il existe
 * un autre plan).
 */
const bulbProfile = new LeekProfile({
	attack: 1, kill: 0.5, defense: 0, shield: 0, selfHeal: 0, allyHeal: 1, allyBoost: 1, progress: 1.25, survival: 0
})

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	// Rôle du tour (chef ou suiveur) et succession du chef : journal ; les ordres sont lus et publiés par `playBookTurn`.
	guarded("src/Main/Poireautecteur_Book.ts", "logRole", () => logRole(Fight.me))
	playBookTurn(leekProfile, bulbProfile)
}
