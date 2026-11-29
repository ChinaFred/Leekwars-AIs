// @version:5.8
// file version: 3
import { log, LOG_CONTEXT } from "../../Toolbox/Logger.js"
import { livingTargets } from "../Context/Targets.js"
import { toCandidate } from "../Context/ShotPlan.js"
import { stagnationEscape } from "./TacticalStagnation.js"
import { Budget, TacticalContext, TacticalPlan, TacticalPreparation, Skipped, key, validCost } from "./TacticalTypes.js"

/**
 * Tours passifs (`StagnationTracker.passiveTurns` : aucun dégât infligé, hors approche) à partir desquels l'IA se rapproche de
 * l'ennemi AVANT la recherche du livre. 3 : un tour sans dégât isolé est un boost ou un placement, deux se voient dans une
 * mise en place normale (boost puis déplacement) ; au troisième, le poids du risque commence déjà à baisser (`PASSIVE_RISK_STEP`)
 * et la situation est celle du combat 55039476 (cycle de 6 tours, 0 à 3 PT utilisés, ennemi qui tient sa distance).
 */
export const PASSIVE_APPROACH_TURNS = 3

/**
 * Approche forcée d'un cycle sans action : après `PASSIVE_APPROACH_TURNS` tours passifs, route de marche vers une zone de tir
 * (`stagnationEscape`, même garde-fou que la passivité : jamais une case de danger >= `PASSIVE_DANGER_LIFE_FRACTION` x mes PV ; hors
 * zone de tir, une case plus exposée que la mienne seulement faute de case conforme plus proche).
 * Null (le livre joue) : pas assez de tours passifs, données absentes ou périmées, déjà dans une zone de tir, aucune case sûre plus
 * proche, budget coupé. Rien n'est dépensé ici.
 */
export function passiveApproach(me: Me, context: TacticalContext): TacticalPlan | null {
	const { reachable, threat, stagnation } = context
	if (!stagnation || stagnation.passiveTurns < PASSIVE_APPROACH_TURNS || !reachable || !threat) return null
	// La route vise une cible (`livingTargets` : le poireau, pas le bulbe inoffensif le plus proche) ; `living` : positions du plan.
	const { living, targets: enemies } = livingTargets(context.hitMe)
	if (enemies.length === 0 || reachable.truncated || threat.truncated || threat.inputsTruncated ||
		!reachable.isUpToDate(me.id, me.cell, me.mp, Fight.turn) || threat.entityId !== me.id ||
		threat.turn !== Fight.turn || threat.candidateCells !== reachable.size) return null
	const dangers = new Map<number, number>()
	const entries = [...reachable.entries()]
	for (const entry of entries) {
		const danger = threat.dangerAt(entry.cell)
		if (danger === null || !Number.isFinite(danger) || danger < 0) return null
		dangers.set(key(entry.cell), danger)
	}
	if (!dangers.has(key(me.cell))) return null
	const target = [...enemies].sort((a, b) => me.distance(a) - me.distance(b))[0]!
	const weapons = [...new Set(me.weapon === null ? me.weapons : [me.weapon, ...me.weapons])]
	const attackChips = [...new Set(me.chips)].filter((chip) =>
		chip.currentCooldown === 0 && chip.cost <= me.tp && validCost(chip.cost) && toCandidate(chip, true, me.strength) !== null)
	const preparation: TacticalPreparation = {
		entityId: me.id, origin: me.cell, reachable, turn: Fight.turn, mp: me.mp, tp: me.tp, enemies: [],
		dangers, weaponCells: new Map(), chipCells: new Map(), currentWeapons: new Map()
	}
	const skipped: Skipped = { refused: 0, noProgress: null, doomed: false, leaderScore: null }
	try {
		const plan = stagnationEscape({
			me, target, turns: stagnation.passiveTurns, weapons, attackChips, chipZones: new Map(), entries, dangers, preparation,
			skipped, budget: new Budget(undefined, "approche passive", "livre"), visited: () => false, riskFree: true
		})
		if (plan === null) return null
		log(() => `[Tactical] passive approach: ${stagnation.passiveTurns} turns without damage (threshold ${PASSIVE_APPROACH_TURNS}); ` +
			`book search skipped`, LOG_CONTEXT.PLANNING)
		return { ...plan, state: { turn: Fight.turn, enemies: living.map((enemy) => ({ enemy, cell: enemy.cell })) } }
	} catch (error) {
		log(() => `[Tactical] passive approach unavailable (${error instanceof Error ? error.message : String(error)}); the book plays`,
			LOG_CONTEXT.PLANNING)
		return null
	}
}
