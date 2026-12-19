// @version:5.8
// file version: 2

/**
 * Livre à court d'opérations (13 décembre 2026). Combats d'équipe 55786360 et 55786859 (6 contre 6) : Poireaujectile (un cœur, 1 000 000
 * d'opérations) n'emploie aucun PT en 21 tours. La carte de danger à 7 ou 8 ennemis armés prend 250 000 à 560 000 opérations, le livre brûle le
 * reste jusqu'à son plafond (900 000) sans finir son premier niveau (`plan none`), et le plan B, lancé avec 50 000 opérations, s'arrête sur
 * `hard operations reserve; no action`. Règle : quand le livre n'a rendu aucun plan en s'arrêtant à son plafond, il est sauté aux tours suivants
 * tant que la place qu'il aurait (plafond − opérations déjà employées) ne dépasse pas `BOOK_RETRY_ROOM` × celle de cet essai et qu'il reste au
 * moins autant d'ennemis vivants ; le plan B joue alors avec cette place. Un essai qui rend un plan efface la mémoire. Coût de la règle : le tour
 * du premier essai (le tour 1 du combat) et chaque nouvel essai manqué. État du module : remis à zéro à chaque combat (contexte du moteur).
 * En tournoi d'IA, le livre n'est jamais sauté (`bookSkips`) : ses poireaux imposés ont de 9 à 14 cœurs, un essai manqué ne prédit pas le
 * suivant, et le plan B y soignait au lieu de frapper (manche Éleveur du 19 décembre 2026 : livre sauté à la moitié des tours de l'agile).
 */
export const BOOK_RETRY_ROOM = 1.25

export class BookStarvation {
	/** Dernier essai du livre arrêté à son plafond sans plan : sa place en opérations et les ennemis vivants d'alors. */
	private last: { readonly room: number; readonly enemies: number } | null = null

	/** Le livre est-il sauté ce tour, avec `room` opérations de place et `enemies` ennemis vivants ? */
	skips(room: number, enemies: number): boolean {
		const last = this.last
		return last !== null && enemies >= last.enemies && room <= last.room * BOOK_RETRY_ROOM
	}

	/** Issue d'un essai du livre : `planned` (un plan rendu) efface la mémoire ; sans plan et `capped` (arrêté à son plafond), l'essai est retenu. */
	record(room: number, enemies: number, planned: boolean, capped: boolean): void {
		if (planned) this.last = null
		else if (capped) this.last = { room, enemies }
	}

	get lastRoom(): number | null {
		return this.last?.room ?? null
	}
}

/** Le livre est-il sauté ce tour ? Jamais en tournoi d'IA (`tournament`) ; ailleurs, la règle de `BookStarvation`. */
export function bookSkips(starvation: BookStarvation, room: number, enemies: number, tournament: boolean): boolean {
	return !tournament && starvation.skips(room, enemies)
}
