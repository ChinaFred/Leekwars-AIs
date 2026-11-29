// @version:5.8
// file version: 1
import { playBulbTurn } from "../Team/BulbTurn.js"

/** IA des bulbes invoqués par Kassbi ou son subalterne : ils agissent sous la gouverne du chef élu (`Team/TeamRoles.ts`). */
export function turn(): void {
	playBulbTurn()
}
