// @version:5.8
// file version: 1
import { isSummon, isTurret } from "../Context/Targets.js"

/**
 * Prix de mes PV selon mon avance, en combat sans poireau allié vivant (combat 55743785 : Kassbi à 1 043 PV sur 1 403 recule aux tours 8 à
 * 11 devant le dernier ennemi à 428 PV sur 1 060, qui regagne 190 PV). Le score échange un PV perdu contre un PV infligé au même prix du
 * premier au dernier tour ; or le combat se gagne au premier mort : quand il me reste une plus grande part de ma vie qu'à mes ennemis, je
 * peux perdre plus de PV qu'eux avant de mourir. Le prix d'un PV de ma perte attendue (terme de défense du score, `objectiveOf`) est multiplié
 * par part de vie des poireaux ennemis / part de la mienne, au plus 1 : rien ne change à égalité ni quand je suis derrière. Une perte sûre
 * (poison posé, mes tirs sur moi), le coût d'un tour mortel (`survival`), la limite létale et mes PV simulés ne changent pas : l'avance ne
 * fait accepter aucune mort et ne retire rien à l'antidote. Lu une fois par tour sur l'état réel, arrondi au centième (journal : `lead x…`
 * en fin de ligne `[Book] profile`). Invocations et tourelles ne comptent pas.
 */
export function leadScale(me: { readonly life: number; readonly maxLife: number }, enemies: readonly Entity[]): number {
	let life = 0
	let top = 0
	for (const enemy of enemies) {
		if (isSummon(enemy) || isTurret(enemy) || !(enemy.life > 0)) continue
		life += enemy.life
		top += Math.max(enemy.life, enemy.maxLife || 0)
	}
	if (!(top > 0) || !(me.life > 0) || !(me.maxLife > 0)) return 1
	const mine = Math.min(1, me.life / me.maxLife)
	const scale = life / top / mine
	return scale >= 1 ? 1 : Math.round(scale * 100) / 100
}
