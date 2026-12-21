// @version:5.8
// file version: 3
import { isAllySummon } from "../../Team/TeamRoles.js"
import { isFlag } from "../Context/Targets.js"
import type { BookObjective } from "./BookObjective.js"
import type { BeamEnv } from "./BeamEnv.js"
import { type SimEnemy, laterWeight } from "./BeamTypes.js"

/**
 * Ce qu'une mise à mort ôte à mes poireaux alliés (fiche 185) : un ennemi tué ne frappe plus mes autres entités. Mesure (archive v15 à v39,
 * 84 366 paires ennemi vivant × autre entité de mon camp, moindres carrés, chaque version écartée à son tour) : les PV qu'un ennemi ôte ensuite
 * à un poireau allié valent `TEAM_LOSS_FRACTION` × sa part du danger de la case de l'allié lue par le planificateur (`BeamEnv.partsAt`), à
 * chacun de ses `TEAM_HORIZON` tours suivants ; la part prédit mieux que rien dans les 13 versions écartées (gain 6 à 33 %). Sur un bulbe, la
 * part ne prédit presque rien (2 %, pire dans 3 versions sur 12) : non compté. Valeur d'un ennemi tué : Σ sur mes poireaux alliés (jamais moi :
 * ma perte est dans mes tours simulés) du prix d'un de leurs PV (`teamOf`) × min(leurs PV, fraction × part), chaque tour ennemi au poids de son
 * tour relatif à celui de la mise à mort (`laterWeight`, la règle de l'invocation et de la protection), jusqu'à la phase adverse de mon dernier
 * tour (`BeamEnv.end`). L'allié est supposé sur sa case. `TurnOutcome.spared` porte ce crédit ; une protection lue au même tour ne compte pas
 * l'ennemi tué (`BeamGuard`).
 */
export const TEAM_LOSS_FRACTION = 0.123
/** Tours de l'ennemi tué comptés (mesure : 3 tours, pente cumulée 0,368 = 3 × `TEAM_LOSS_FRACTION`). */
export const TEAM_HORIZON = 3

/** Poireau allié dont une mise à mort épargne les PV : sa case et ses PV du tour réel, prix d'un PV en points de mon score. */
export interface TeamMate { readonly cell: Cell; readonly life: number; readonly price: number }

/**
 * Mes poireaux alliés vivants (`Fight.getAllies`, jamais moi ni un bulbe), au prix d'un PV de mon objectif : le poids du soin d'un allié
 * (`allyHeal`, celui du coup de zone ami, fiche 128). Vide : aucun allié, ou un objectif qui n'en paie pas les PV.
 */
export function teamOf(me: { readonly id: number }, objective: BookObjective): readonly TeamMate[] {
	const price = Math.max(0, objective.score({ damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0, allyHeal: 1 }))
	if (!(price > 0)) return []
	return Fight.getAllies().filter((ally) => ally.id !== me.id && ally.life > 0 && !isAllySummon(ally) && !isFlag(ally)).map((ally) => ({ cell: ally.cell, life: ally.life, price }))
}

/** Crédit par ennemi, par recherche, par tableau d'ennemis de l'état et tour. */
const threats = new WeakMap<BeamEnv, WeakMap<readonly SimEnemy[], Map<number, Map<number, number>>>>()

/** Somme des poids des tours ennemis comptés après une mise à mort à mon tour `k` (`laterWeight`). */
function horizonOf(env: BeamEnv, k: number): number {
	const turns = env.end === undefined ? TEAM_HORIZON : Math.min(TEAM_HORIZON, env.end.last - k + 1)
	let sum = 0
	for (let j = 0; j < turns; j++) sum += laterWeight(k, j)
	return sum
}

/** Crédit de chaque ennemi de `enemies` tué à mon tour `k` (en tête du fichier), lu une fois par état et tour. */
function threatsOf(env: BeamEnv, enemies: readonly SimEnemy[], k: number): Map<number, number> {
	let byState = threats.get(env)
	if (byState === undefined) threats.set(env, byState = new WeakMap())
	let byTurn = byState.get(enemies)
	if (byTurn === undefined) byState.set(enemies, byTurn = new Map())
	let found = byTurn.get(k)
	if (found === undefined) {
		env.budget.tick(1)
		found = new Map()
		const horizon = horizonOf(env, k)
		for (const mate of env.team!) {
			for (const part of env.partsAt?.(mate.cell, k, enemies) ?? []) {
				const lost = Math.min(mate.life, TEAM_LOSS_FRACTION * part.damage)
				if (lost > 0) found.set(part.enemyId, (found.get(part.enemyId) ?? 0) + mate.price * lost * horizon)
			}
		}
		byTurn.set(k, found)
	}
	return found
}

/**
 * Crédit des ennemis `ids` (cibles tuées et leurs invocations) tués à mon tour `k` depuis l'état d'ennemis `enemies` ; 0 sans allié. `weights`
 * (fiche 190) : poids du crédit de chaque identifiant présent, la chance de vie de la cible qui le fait tomber (absent : 1).
 */
export function sparedOf(env: BeamEnv, enemies: readonly SimEnemy[], k: number, ids: readonly number[], weights?: ReadonlyMap<number, number>): number {
	if (env.team === undefined || ids.length === 0) return 0
	const found = threatsOf(env, enemies, k)
	let sum = 0
	for (let i = 0; i < ids.length; i++) if (ids.indexOf(ids[i]!) === i) sum += (found.get(ids[i]!) ?? 0) * (weights?.get(ids[i]!) ?? 1)
	return sum
}
