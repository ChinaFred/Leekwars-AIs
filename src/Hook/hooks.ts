// @version:5.8
// file version: 2

/**
 * Essai minimal des hooks du jeu (demande de l'éleveur, 14 déc. 2026) : chaque hook écrit un registre du poireau, et des lignes de
 * mise au point (`Debug.log` direct : aucun import, le fichier doit rester léger) qui situent une coupure. Le moteur ne cherche un hook
 * que sur l'entrée assignée au poireau (son global ou ses exports) : chaque `Main/<Nom>_Book.ts` réexporte donc ces deux fonctions. Tant
 * qu'un fichier du compte nomme un hook, le moteur charge chaque IA avant le combat (risque connu de `too_much_ops`, `docs/strategies.md`).
 * Retour arrière : supprimer ce fichier et les réexports, déployer avec « supprimer ».
 *
 * Lecture d'une coupure : sans ligne `[Hook] module loaded`, l'IA a été coupée pendant son chargement ; avec elle mais sans
 * `[Hook] beforeFight start`, entre le chargement et l'appel du hook ; `start` sans `end`, dans le hook.
 */

/** Ligne de mise au point avec les opérations consommées ; ne lève jamais (objets absents des tests). */
function trace(step: string): void {
	try {
		const ops = typeof System === "undefined" ? "?" : `${System.operations}/${System.maxOperations}`
		if (typeof Debug !== "undefined") Debug.log(`[Hook] ${step} (ops ${ops})`)
	} catch {
		// Journal indisponible : le hook continue.
	}
}

// Évaluée en dernier parmi les imports de l'entrée : cette ligne dit que tout le livre est chargé.
trace("module loaded")

/** Avant le tour 1 : registre « Before » = « Ok ». */
export function beforeFight(): void {
	trace("beforeFight start")
	Registers.set("Before", "Ok")
	trace("beforeFight end")
}

/** Après le combat : registre « After » = « ok ». */
export function afterFight(): void {
	trace("afterFight start")
	Registers.set("After", "ok")
	trace("afterFight end")
}
