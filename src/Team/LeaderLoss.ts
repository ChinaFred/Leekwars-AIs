// @version:5.8
// file version: 1
import type { TacticalPlan } from "../Classes/Plannification/TacticalTypes.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import type { TeamOrders } from "./TeamOrders.js"

/**
 * PERTE ANNONCÉE DU CHEF : le chef joint à son ordre de fin de tour (`TeamOrders.expected`) la perte attendue du plan qu'il vient de jouer
 * (celle que son livre a retranchée de son score, ligne `[Book] danger by enemy … loss`) et ses PV du moment. Un suiveur qui lit l'ordre en
 * tire les PV que le chef s'attend ENCORE à perdre avant son prochain tour : la zone de soin de sa marche compte les PV manquants prévus du
 * chef (`BookOptions.expectedLossOf`, `BookEntities.needyAids`), au même prix que ceux d'un blessé (score du soin, poids `allyHeal`) ; aucune
 * règle de distance ni de PV. La case du chef n'est pas dans le message : l'ordre part après son exécution, le suiveur lit sa case réelle.
 * Hypothèses du modèle (dites dans `docs/strategies.md`) : la perte attendue du chef est celle de son livre (danger de sa case finale à la
 * fraction apprise, pas un dégât certain) ; les PV qu'il a perdus depuis l'annonce en font partie (le jeu ne nomme pas l'auteur d'un coup) ;
 * le chef est encore sur cette case quand le soin arrive.
 */

/**
 * Perte attendue que le chef annonce après son tour : celle de son plan du livre (`TacticalPlan.expectedLoss`) s'il a fini sur la case finale
 * du plan (la perte est celle de cette case) ; 0 sinon (plan du repli, exécution arrêtée en route).
 */
export function plannedLoss(me: Entity, plan: TacticalPlan | null): number {
	const loss = plan?.expectedLoss ?? 0
	return plan !== null && loss > 0 && me.cell.id === plan.destination.id ? loss : 0
}

/**
 * PV que le chef `leader` s'attend encore à perdre d'après son ordre `orders` (tour courant ou précédent, `TeamOrders.receiveOrders`) : sa
 * perte annoncée moins les PV qu'il a perdus depuis l'annonce (ses PV annoncés moins ses PV de maintenant, 0 s'il a été soigné entre-temps) ;
 * 0 sans annonce ou chef mort. Ligne `[Team] leader loss: expected <reste> (announced <perte> at <PV> HP, now <PV>)` quand l'ordre en porte une.
 */
export function leaderLossLeft(orders: TeamOrders | null, leader: Entity | undefined): number {
	const expected = orders?.expected
	if (expected === undefined || leader === undefined || !(leader.life > 0)) return 0
	const left = Math.max(0, expected.loss - Math.max(0, expected.life - leader.life))
	log(() => `[Team] leader loss: expected ${left.toFixed(1)} (announced ${expected.loss.toFixed(1)} at ${expected.life} HP, now ${leader.life})`,
		LOG_CONTEXT.STRATEGY)
	return left
}
