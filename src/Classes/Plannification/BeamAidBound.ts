// @version:5.8
// file version: 1
import type { AllyAid } from "./BeamAllyAids.js"
import type { PreparedVariant, SimState } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { allyAidRead } from "./BeamAidRead.js"
import { NO_DEAD } from "./BeamFacts.js"

/** Issue nulle : la différence de score avec l'aide est le seul crédit de l'aide (le score est une somme de termes, `objectiveOf`). */
const NOTHING = { damage: 0, heal: 0, shield: 0, exposed: 0, kills: false, won: false, progress: 0, tpSpent: 0, boostsCast: 0 }

/**
 * Marge de la borne : l'étape et la borne somment les mêmes termes dans un autre ordre ; l'écart d'arrondi est couvert, relatif au score.
 */
export const AID_BOUND_MARGIN = 1e-6

/** Borne des aides d'allié d'un tour simulé (`aidLifts`). */
export interface AidLifts {
	/**
	 * L'étape de l'aide `aid` (indice `h`) avec le même combo que son candidat sans aide, de score `alone`, depuis `cell` (indice `cellIdx`), reste-t-elle
	 * sous `floor` ? Faux si `alone` est inconnu (NaN).
	 */
	below(alone: number, h: number, pv: PreparedVariant, aid: AllyAid, cell: Cell, cellIdx: number, floor: number): boolean
}

/**
 * Borne des aides d'allié de l'état `state` au tour simulé `k` (`BeamExpand.expandTurn`). Une étape d'aide sur le combo de son candidat vaut le
 * score de ce candidat plus le crédit de l'aide (soin, boost ou protection, relus comme `stepReaderOf` sans cible tuée : ni mise à mort
 * ni aide n'y changent rien d'autre ; l'ordre d'un bulbe ne vaut qu'au tour joué). Sous le meilleur de son groupe et le dernier des candidats
 * gardés, elle ne serait ni gardée, ni meilleure de son groupe, ni raffinée : elle n'est pas construite, et les choix restent les mêmes.
 * Le crédit de chaque (aide, variante) est lu une fois par case.
 */
export function aidLifts(env: BeamEnv, state: SimState, k: number, variants: number): AidLifts {
	const at: number[] = []
	const lifts: number[] = []
	const none = env.objective.score(NOTHING)
	return {
		below(alone, h, pv, aid, cell, cellIdx, floor) {
			const slot = h * variants + pv.variantIdx
			if (at[slot] !== cellIdx) {
				at[slot] = cellIdx
				const read = allyAidRead(env, state, pv.variant, aid, k, cell, NO_DEAD)
				lifts[slot] = env.objective.score({ ...NOTHING, allyHeal: read.allyHeal, allyBoost: read.allyBoost, allyGuard: read.allyGuard }) - none
			}
			return alone + lifts[slot]! + AID_BOUND_MARGIN * (1 + Math.abs(alone)) < floor
		}
	}
}
