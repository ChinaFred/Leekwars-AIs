// @version:5.8
// file version: 1
import { type AllyAid, aidCareOf, careFloorCredit } from "./BeamAllyAids.js"
import { healAt } from "../Context/ItemCare.js"
import type { SimState, Variant } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { agilityOf, careStatsOf, wisdomOf } from "./BeamFacts.js"
import { guardReadOf } from "./BeamGuard.js"

/** Lecture d'une aide d'allié pour une étape (`stepReaderOf`) : crédits et coût, sans aide : `NO_AID_READ`. */
export interface AidRead {
	readonly allyHeal: number
	readonly allyBoost: number
	readonly allyGuard: number
	readonly guardPhases: readonly number[] | undefined
	readonly aidCost: number
	readonly aidMask: number
}

export const NO_AID_READ: AidRead = { allyHeal: 0, allyBoost: 0, allyGuard: 0, guardPhases: undefined, aidCost: 0, aidMask: 0 }

/**
 * Crédit de l'aide `aid` sur l'allié depuis l'état `state` et la variante `variant`, ma case finale `finalCell` du tour simulé `k` (`fallen` : cibles
 * tuées à coup sûr) : soin (sagesse et critique du tour, plancher de notre tourelle empoisonnée), boost, ou protection relue aux statistiques du
 * tour (fiche 146 ; chaque phase au danger de son tour, ma case finale lue, fiche 320, `BeamGuard.ts`) ; plus son coût et le bit de sa puce.
 */
export function allyAidRead(env: BeamEnv, state: SimState, variant: Variant, aid: AllyAid, k: number, finalCell: Cell, fallen: readonly number[]): AidRead {
	let allyHeal = 0
	let allyBoost = 0
	let allyGuard = 0
	let guardPhases: readonly number[] | undefined
	if (aid.kind === "heal") {
		allyHeal = aidCareOf(aid, Math.min(aid.ally.missing, healAt(aid.care, wisdomOf(env, state, variant), agilityOf(env, state, variant))))
		// Notre tourelle empoisonnée : plancher du poids de son soin (`AllyTarget.careFloor`), la part non payée par `allyHeal` comptée telle quelle.
		allyGuard = careFloorCredit(env.objective, aid.ally, allyHeal)
	} else if (aid.kind === "boost") allyBoost = aid.boost
	else {
		const read = guardReadOf(env, state.enemies, aid.chip, aid.care, aid.guard!, aid.ally, careStatsOf(env, state, variant), k, finalCell, fallen)
		allyGuard = read.value * (aid.ally.guardFactor ?? 1)
		guardPhases = read.phases
	}
	return { allyHeal, allyBoost, allyGuard, guardPhases, aidCost: aid.cost, aidMask: 1 << env.catalog.chipIndex.get(aid.chip)! }
}
