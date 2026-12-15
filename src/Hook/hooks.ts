// @version:5.8
// file version: 6
import { closeFight } from "../Brain/FightRecord.js"

/**
 * Hooks du jeu, rallumés le 14 décembre 2026 : lignes de mise au point (`Debug.log` direct) et, après le combat,
 * mémoires et bilan (`Brain/FightRecord.ts`, seul import : l'entrée charge déjà tout le livre, il ne coûte rien de plus). Le moteur ne cherche un hook que sur l'entrée assignée au poireau (son global ou
 * ses exports) : chaque `Main/<Nom>_Book.ts` réexporte donc ces deux fonctions.
 *
 * Pourquoi ils coupaient l'IA (55826501 AIcoleek, 55826700 Kassbi : erreurs 101 puis 113 avant le tour 1, 0 opération) : avec un hook,
 * le moteur charge toute l'IA avant le combat sous son horloge de 5 s, et le serveur traduisait alors ~100 fichiers TypeScript à froid
 * (7 s mesurées sur le moteur officiel). Depuis que le déploiement envoie les bibliothèques déjà compilées en JavaScript
 * (`scripts/deploy/sources.mjs`), ce chargement prend 0,5 s. Ne jamais redéployer les bibliothèques en TypeScript avec un hook actif.
 *
 * Lecture d'une coupure : sans ligne `[Hook] module loaded`, l'IA a été coupée pendant son chargement ; avec elle mais sans
 * `[Hook] before start`, entre le chargement et l'appel du hook ; `start` sans `end`, dans le hook.
 * Retour arrière : renommer les deux fonctions (suffixe `Off`), retirer les réexports ; aucun fichier ne doit alors nommer un hook.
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

/** Avant le tour 1 : rien pour l'instant (l'écriture du registre d'essai « Before » a été retirée le 15 décembre). */
export function beforeFight(): void {
	trace("before start")
	trace("before end")
}

/** Après le combat : résultat compté dans les mémoires (adversaires, nos résultats) et bilan au journal (`closeFight`). */
export function afterFight(): void {
	trace("after start")
	closeFight()
	trace("after end")
}
