// @version:5.8
// file version: 1

/**
 * Entrée LÉGÈRE de Poireaujectile : aucun import statique. Le livre (`Main/Poireaujectile_Book.ts`, profil et tout le tour) est chargé au premier tour par un
 * import dynamique, dont la suite se joue dans le même tour (vérifié sur le moteur officiel : même combat, mêmes opérations qu'avec
 * l'entrée directe). Raison d'être : le moteur charge l'entrée et ses imports statiques AVANT le combat dès qu'un fichier du compte nomme
 * un hook du jeu, sous 5 s et sans opérations pour payer ce chargement ; avec cette entrée, ce chargement anticipé ne coûte que ces lignes.
 * Ce fichier ne nomme aucun hook (`tests/no-fight-hooks.test.mjs`). Retour arrière : réassigner `Main/Poireaujectile_Book.ts` au poireau.
 */
let book: { turn: () => void } | null = null
let loading = false

/** Point d'entrée appelé par le jeu à chaque tour. */
export function turn(): void {
	if (book !== null) {
		book.turn()
		return
	}
	if (loading) return
	loading = true
	void import("../Main/Poireaujectile_Book.js").then(
		(module) => {
			book = module
			module.turn()
		},
		(error: unknown) => {
			// Chargement échoué : le tour suivant réessaie, et le jeu rapporte l'erreur relancée.
			loading = false
			throw error
		}
	)
}
