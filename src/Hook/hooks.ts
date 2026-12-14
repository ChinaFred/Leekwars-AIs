// @version:5.8
// file version: 3

/**
 * Hooks du jeu, DÉSACTIVÉS le 14 décembre 2026 (décision de l'éleveur : garder le code, ne pas le supprimer). Le moteur cherche le nom
 * exact d'un hook dans TOUS les fichiers du compte, commentaires compris, et charge alors chaque IA avant le combat : un simple
 * commentaire ne désactive rien. Les deux fonctions portent donc un autre nom (suffixe `Off`), aucune entrée ne les réexporte, et ce
 * fichier n'écrit nulle part le nom exact d'un hook (`tests/no-fight-hooks.test.mjs`).
 *
 * Pourquoi : essai du 14 décembre, 6 combats, 2 perdus sans jouer (55826501 AIcoleek, 55826700 Kassbi). Journal de 55826700 : erreurs
 * 101 puis 113 (`too_much_ops`) avant le tour 1, aucune ligne `[Hook]`, 0 opération : l'IA est coupée pendant son chargement d'avant-combat,
 * avant la première ligne de ce fichier. Cause à l'étude.
 *
 * Pour réactiver : retirer le suffixe `Off` des deux fonctions, remettre l'appel `trace("module loaded")` en fin de fichier, et faire
 * réexporter les deux fonctions par chaque `Main/<Nom>_Book.ts` (le moteur ne cherche un hook que sur l'entrée assignée au poireau).
 * Lecture d'une coupure : sans ligne `[Hook] module loaded`, l'IA a été coupée pendant son chargement ; `start` sans `end`, dans le hook.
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

/** Hook d'avant-combat, désactivé par son nom : registre « Before » = « Ok ». */
export function beforeFightOff(): void {
	trace("before start")
	Registers.set("Before", "Ok")
	trace("before end")
}

/** Hook d'après-combat, désactivé par son nom : registre « After » = « ok ». */
export function afterFightOff(): void {
	trace("after start")
	Registers.set("After", "ok")
	trace("after end")
}
