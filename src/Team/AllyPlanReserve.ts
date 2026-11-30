// @version:5.8
// file version: 5
import { searchGlobalCap, setSearchReserve } from "../Classes/Plannification/ExecutionBudget.js"
import { OPS_BUDGET } from "../Toolbox/Budgets.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { isAllySummon, isOurs } from "./TeamRoles.js"

/**
 * SANS APPELANT depuis la fiche 304 (voie A : le chef ne calcule plus de plan pour ses bulbes, `armAllyPlansReserve` n'est plus appelé ;
 * la réserve reste à 0 et sa recherche à `SEARCH_GLOBAL`). Seule la levée (`releaseAllyPlansReserve`, sans effet) reste au tour d'un bulbe.
 * Retrait : fiche 305, après validation en combat.
 *
 * RÉSERVE DES PLANS D'ALLIÉS. Le chef calcule en fin de tour un plan pour chaque bulbe allié (`Team/TeamPlans.ts`, plafond `TEAM_PLANS`) ;
 * sa propre recherche, plafonnée à `SEARCH_GLOBAL` (0,95 du total), pouvait déjà tout prendre (combat 55085491 tour 1 : 2 831 302 ops de
 * planification, 96,7 % au total) : plan d'allié refusé ou coupé, l'allié joue sans plan du chef. Le chef qui a au moins un bulbe allié
 * vivant s'arrête donc à `SEARCH_GLOBAL` moins cette réserve (`searchGlobalCap()`, lue par toutes ses recherches). Un poireau allié ne
 * reçoit pas de plan, le bulbe d'un autre éleveur non plus : ils n'arment rien et le chef garde ses 0,95. Les plans d'alliés gardent `TEAM_PLANS` : la réserve est levée
 * (`releaseAllyPlansReserve`) quand ils commencent.
 *
 * Valeur : ce que la fin de tour a coûté au dernier tour où des plans ont été calculés, exécution du plan du chef comprise (elle
 * passe entre la fin de sa recherche et le premier plan d'allié : une réserve du seul plan serait rognée d'autant, et un plan coupé
 * par le plafond ferait baisser la mesure suivante) + le PLUS GROS plan d'allié (le premier, tables froides ; les suivants coûtent
 * moins). Sans mesure (tour 1, aucun plan jamais calculé) : amorce `ALLY_PLANS_RESERVE_PRIMER`, sinon « jamais mesuré, donc jamais
 * réservé, donc jamais calculé ». Bornée à la moitié de `SEARCH_GLOBAL` : un plan d'allié très long n'affame pas le chef.
 * Nulle hors chef, pour un bulbe (il ne planifie pas : il joue dans le module du chef, qui partage cet état ; son compteur ne repart pas
 * de zéro mais garde les opérations hôte du chef et des bulbes précédents, d'où le plafond relatif de sa carte, `bulbThreatMapFraction`),
 * sans bulbe allié vivant et sans `System`. Un bulbe invoqué pendant le tour n'existe pas encore au moment où la réserve est posée : son plan reste opportuniste.
 * Hypothèse non vérifiée en combat : le coût d'un plan d'allié d'un tour à l'autre (la mesure est celle du tour précédent).
 */

/** Coût mesuré (opérations) de la fin de tour du chef au dernier tour où des plans d'alliés ont été calculés ; null : jamais. */
let measuredOps: number | null = null

/** Tests : mesure oubliée, réserve levée. */
export function resetAllyPlansReserve(): void {
	measuredOps = null
	setSearchReserve(0)
}

export type ReserveSource = "primer" | "measured" | "capped"

/** Réserve (part de `maximum`) : mesure, sinon amorce, au plus la moitié de `SEARCH_GLOBAL`. */
export function allyPlansReserve(measured: number | null, maximum: number): { readonly fraction: number; readonly source: ReserveSource } {
	const wanted = measured === null ? OPS_BUDGET.ALLY_PLANS_RESERVE_PRIMER : measured / maximum
	const limit = OPS_BUDGET.SEARCH_GLOBAL * OPS_BUDGET.ALLY_PLANS_RESERVE_MAX_SHARE
	if (wanted > limit) return { fraction: limit, source: "capped" }
	return { fraction: wanted, source: measured === null ? "primer" : "measured" }
}

/**
 * Début du tour (avant toute recherche) : pose la réserve du chef, ou 0. Ligne `[Team] ops reserve for ally plans` pour le chef qui
 * en pose une : opérations, part du total, origine (amorce, mesure, plafonnée) et plafond de sa recherche.
 */
export function armAllyPlansReserve(me: Entity, leading: boolean): void {
	setSearchReserve(0)
	if (!leading || isAllySummon(me) || typeof System === "undefined" || !Number.isFinite(System.maxOperations) || !(System.maxOperations > 0)) return
	// Seul un allié qui recevra un plan arme la réserve : un bulbe de notre éleveur (`planForAllies`).
	if (!Fight.getAllies().some((ally) => ally.id !== me.id && ally.life > 0 && isAllySummon(ally) && isOurs(ally))) return
	const maximum = System.maxOperations
	const { fraction, source } = allyPlansReserve(measuredOps, maximum)
	setSearchReserve(fraction)
	log(() => `[Team] ops reserve for ally plans: ${Math.round(fraction * maximum)} ops (${(fraction * 100).toFixed(1)} % of ${maximum}, ` +
		`${source === "primer" ? "primer, no ally plan measured yet" : source === "measured" ? "measured at the last turn with ally plans" :
			`measured ${Math.round(measuredOps ?? 0)} ops, capped at half of the global cap`}), ` +
		`leader search cap ${(searchGlobalCap() * 100).toFixed(1)} %`, LOG_CONTEXT.STRATEGY)
}

/** La recherche du chef est finie (ou c'est un bulbe qui joue) : plus de réserve. */
export function releaseAllyPlansReserve(): void {
	setSearchReserve(0)
}

/** Coût de la fin de tour du chef mesuré à ce tour (exécution avant les plans + plus gros plan d'allié) : réserve des tours suivants. */
export function noteAllyPlansCost(operations: number): void {
	measuredOps = Number.isFinite(operations) && operations > 0 ? operations : null
}
