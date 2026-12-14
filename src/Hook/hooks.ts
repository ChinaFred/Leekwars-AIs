// @version:5.8
// file version: 1

/**
 * Essai minimal des hooks du jeu (demande de l'éleveur, 14 déc. 2026) : chaque hook écrit un registre du poireau, rien d'autre.
 * Le moteur ne cherche un hook que sur l'entrée assignée au poireau (son global ou ses exports) : chaque `Main/<Nom>_Book.ts` réexporte
 * donc ces deux fonctions. Tant qu'un fichier du compte nomme un hook, le moteur charge chaque IA avant le combat (risque connu de
 * `too_much_ops` au tour 1, `docs/strategies.md`). Retour arrière : supprimer ce fichier et les réexports, déployer avec « supprimer ».
 */

/** Avant le tour 1 : registre « Before » = « Ok ». */
export function beforeFight(): void {
	Registers.set("Before", "Ok")
}

/** Après le combat : registre « After » = « ok ». */
export function afterFight(): void {
	Registers.set("After", "ok")
}
