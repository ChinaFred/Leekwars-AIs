// @version:5.8
// Banc jetable : fuit l'ennemi, ne joue aucune autre action.
declare const Fight: any
export function turn(): void {
	try { const e = Fight.getNearestEnemy(); if (e) Fight.me.moveAwayFrom(e) } catch (err) { }
}
