// @version:5.8
// Banc jetable : charge tout le code de l'IA réelle sans le faire jouer.
import { playBookTurn } from "../Brain/BookTurn.js"
declare const Fight: any
const keep: unknown = playBookTurn
export function turn(): void {
	try { const e = Fight.getNearestEnemy(); if (e) Fight.me.moveAwayFrom(e) } catch (err) { }
	if (Fight.turn === 1) console.log(`[bench] loaded ${typeof keep}`)
}
