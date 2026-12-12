// @version:5.8
// file version: 3
import { playTurn } from "./LightEntry.js"

/**
 * Entrée LÉGÈRE de Poireautecteur : seul import statique, `LightEntry.ts` (petit, sans import statique lui-même). Le livre (`Main/Poireautecteur_Book.ts`,
 * profil et tout le tour) est chargé au premier tour par l'import dynamique ci-dessous. Mémoire des mages : `LightEntry.ts`. Aucun hook du jeu (retiré en version 57 : une IA coupée au chargement).
 */

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	playTurn(() => import("../Main/Poireautecteur_Book.js"))
}
