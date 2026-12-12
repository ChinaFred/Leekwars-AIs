// @version:5.8
// file version: 2
import { applyMageLoadout, playTurn } from "./LightEntry.js"

/**
 * Entrée LÉGÈRE de Poireautecteur : seul import statique, `LightEntry.ts` (petit, sans import statique lui-même). Le livre (`Main/Poireautecteur_Book.ts`,
 * profil et tout le tour) est chargé au premier tour par l'import dynamique ci-dessous. Hook et mémoire des mages : `LightEntry.ts`.
 * Tant qu'un hook est nommé ici, TOUS les poireaux des comptes déployés doivent jouer leur entrée légère (`scripts/deploy/assignations.json`).
 */

/** Hook du jeu, avant le tour 1 : équipement anti-mage contre un mage déjà croisé. */
export function beforeFight(): void {
	applyMageLoadout()
}

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	playTurn(() => import("../Main/Poireautecteur_Book.js"))
}
