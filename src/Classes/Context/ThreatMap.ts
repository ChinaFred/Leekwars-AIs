// @version:5.8
// file version: 63
import { OPS_BUDGET } from "../../Toolbox/Budgets.js"
import { timeGuardCeiling } from "../Plannification/ExecutionBudget.js"
import { cutOperations, logSearchCut } from "../../Toolbox/Logger.js"
import { ReachableCells } from "./ReachableCells.js"
import { GeometricShotCells } from "./GeometricShotCells.js"
import { collateralReader } from "./ThreatCollateral.js"
import { ThreatMap } from "./ThreatMapView.js"
import { enemyOptions, fewerMpOption, logPrepareCuts, sightMatters, storedOptions, withoutBodiesOption } from "./ThreatOptions.js"
import { bestThreat, fewerTpPlan, reachOfOptions, topOf, unarmedHitOf } from "./ThreatOutcome.js"
import { pullThreat } from "./ThreatPull.js"
import { EnemyOptions, FreedOption, PrepareCuts, PreparedEnemy } from "./ThreatPrepared.js"
import {
	EnemyReach, EnemyThreat, keyAt, MAX_THREAT_PAIRS, operationsCeiling, overCeiling, ShotCellsProvider, ThreatCell, ThreatEnemy,
	ThreatMapOptions
} from "./ThreatTypes.js"

/**
 * Carte de danger : construction de la carte de mon tour (`buildThreatMap`) et point d'entrée des modules de la carte (fiche 216).
 * Types et bornes : `ThreatTypes.ts` ; cases de tir : `GeometricShotCells.ts` ; la carte et ses lectures : `ThreatMapView.ts` ;
 * options d'un tireur et corps : `ThreatOptions.ts` (types internes : `ThreatPrepared.ts`) ; plan d'une paire, capacité par distance
 * et meilleur tir sur une case : `ThreatOutcome.ts` ; collatéral : `ThreatCollateral.ts` ; zone visée : `TargetZone.ts`.
 * Les autres modules importent d'ici les noms publics ; aucun module de la carte n'importe ce fichier (pas de cycle).
 */
export {
	MAX_TARGET_ZONE_PAIRS, MAX_THREAT_BOOSTS, MAX_THREAT_BOOSTS_WIDE, MAX_THREAT_PAIRS, MAX_THREAT_WEAPONS, TARGET_ZONE_OPERATIONS_FRACTION,
	THREAT_BOOSTS_WIDE_OPS, threatBoostsBound, WEAPON_SWAP_TP
} from "./ThreatTypes.js"
export type {
	BodyRef, CountedEntity, EnemyPart, EnemyReach, EnemyThreat, FriendHit, PreparedStore, Shooter, ShotCellsProvider, TargetZoneOptions, ThreatBody,
	ThreatCell, ThreatEnemy, ThreatMapOptions
} from "./ThreatTypes.js"
export { GeometricShotCells, MAX_SIGHT_CACHE } from "./GeometricShotCells.js"
export { ThreatMap } from "./ThreatMapView.js"
export { targetCount } from "./ThreatOptions.js"
export { buildTargetZone } from "./TargetZone.js"

/**
 * Plafond absolu d'une carte : part `fraction` du maximum (`operationsCeiling`, carte de mon tour `OPS_BUDGET.THREAT_MAP`) et, sous la garde de
 * temps (fiche 147), début de l'exécution + `THREAT_MAP` × garde. Constant pendant une exécution.
 */
function threatMapCeiling(fraction: number): number {
	return Math.min(operationsCeiling(fraction), timeGuardCeiling(OPS_BUDGET.THREAT_MAP))
}

/**
 * Carte d'une autre zone de mon tour coupée d'avance (fiche 166) : `buildThreatMap` reprend sans contrôle les cases de la carte du tour (`known` ;
 * `EnemyMemory.threatMapFor` : zone à PM + gain, zone de saut) et contrôle le plafond (`threatMapCeiling`, constant pendant l'exécution) à chaque
 * autre case. Si `zone` a plus de cases que `known`, une au moins est nouvelle ; si le compteur a déjà passé le plafond, il l'a encore à cette
 * case : la carte serait coupée. Vrai seulement dans ce cas (une zone sans case nouvelle n'est jamais dite coupée) ; faux sans carte du tour.
 */
export function cutAtFirstNewCell(zone: ReachableCells, known: ThreatMap | null): boolean {
	return known !== null && zone.size > known.size && overCeiling(threatMapCeiling(OPS_BUDGET.THREAT_MAP))
}

/**
 * Carte de danger de `me` : pour chaque case que je peux atteindre (`myReachable`, case actuelle incluse),
 * danger = Σ sur les ennemis de leurs meilleurs dégâts potentiels sur cette case (voir `bestThreat` et
 * `planShots`). Fournit le danger potentiel utilisé par le planificateur conjoint (modèle incomplet).
 *
 * Coût borné : au plus `maxPairs` (défaut `MAX_THREAT_PAIRS`) paires (S, X) ; un ennemi sans item offensif
 * utilisable (aucune arme équipée avec dégâts, aucune puce prête avec dégâts, coût > PT) n'est pas parcouru.
 * S'arrête (`truncated`) au plafond d'opérations, contrôlé avant chaque case et avant chaque ennemi d'une case (fiche 203), ou au plafond de
 * paires : la case en cours est abandonnée, les suivantes sont absentes, sauf celles où aucun ennemi ne me vise (`options.aims`), lues sans
 * paire. Un ennemi a plusieurs options (`prepareOptions` : ses puces de PM, les corps
 * `options.bodies` qu'il peut tuer avant de tirer) : sa part est la meilleure (`optionsThreat`). Avec des corps (`options.bodies`), ce que
 * leurs coups sur ma case ôtent à ces entités amies se lit à la demande (`ThreatMap.collateralAt`, fiche 215), hors du danger.
 */
export function buildThreatMap(
	me: Entity,
	myReachable: ReachableCells,
	enemies: readonly ThreatEnemy[],
	turn: number,
	options: ThreatMapOptions = {}
): ThreatMap {
	const provider = options.provider ?? new GeometricShotCells()
	const budget = { pairs: 0, max: options.maxPairs ?? MAX_THREAT_PAIRS }
	// Id de l'entité de la carte, lu une fois (accesseur facturé) : les attractions ennemies (fiche 144) la laissent passer sur leur ligne.
	const ownerId = me.id
	const prepared: EnemyOptions[] = []
	const cuts: PrepareCuts = { weapons: 0, boosts: 0 }
	let inputsTruncated = myReachable.truncated
	const bodies = options.bodies ?? []
	const others = options.others ?? []
	// Cases de la carte (fiche 144) : une case de tir que seul un saut ouvre n'est gardée que si elle peut en toucher une ; lues seulement si
	// un ennemi a un saut prêt.
	const start = enemies.some((enemy) => (enemy.leaps?.length ?? 0) > 0) ? myReachable.startCell : null
	const near = start === null ? null : { x: start.x, y: start.y, reach: myReachable.reach }
	// Préparations du tour (`ThreatMapOptions.prepared`) : celles de cette entité seulement.
	const store = options.prepared !== undefined && options.prepared.owner === ownerId ? options.prepared : null
	// Règle « qui me vise » lue case par case (`ThreatMapOptions.aims`) : un ennemi qui ne me vise sur aucune case de la zone n'est pas préparé
	// (sa part est nulle partout).
	const aims = options.aims
	for (const enemy of enemies) {
		if (aims !== undefined && !aimsSomewhere(aims, enemy.id, myReachable)) continue
		const item = storedOptions(store, enemy, cuts, me.summoned === true, ownerId, bodies, provider, others, near)
		inputsTruncated = inputsTruncated || enemy.reachable.truncated || item.some((option) => option.zone.truncated)
		if (item.length > 0) {
			prepared.push(enemyOptions(item, me, provider, bodies, others, near))
		}
	}
	const label = "carte de danger"
	logPrepareCuts(label, cuts)

	const ceiling = threatMapCeiling(options.ceilingFraction ?? OPS_BUDGET.THREAT_MAP)
	const byKey = new Map<number, ThreatCell>()
	let truncated = false
	let cause = ""
	const cells = new Map<number, Cell | null>()
	const known = options.known ?? null
	// Identifiant de chaque ennemi préparé, lu une fois pour la règle case par case.
	const preparedIds = aims === undefined ? null : prepared.map((entry) => entry.base[0]!.enemy.id)
	// Options de chaque ennemi sans des corps (`withoutBodies`), par corps retirés puis par ennemi : bâties au premier besoin.
	const freedOptions = new Map<string, Map<string, FreedOption[]>>()
	evaluation:
	for (const candidate of myReachable.entries()) {
		// Coordonnées de la case lues une fois (clé et `bestThreat`).
		const tx = candidate.cell.x
		const ty = candidate.cell.y
		// Case de la carte du tour : la part de chaque ennemi ne dépend que de la case (pas de ma zone) ; aucune paire de plus.
		const reused = known === null ? null : known.entryAt(candidate.cell)
		if (reused !== null) {
			let danger = 0
			for (const threat of reused.breakdown) danger += threat.damage
			if (options.extraDanger) danger += options.extraDanger(candidate.cell)
			byKey.set(keyAt(tx, ty), { cell: candidate.cell, mpCost: candidate.cost, danger, breakdown: reused.breakdown })
			continue
		}
		if (overCeiling(ceiling)) {
			truncated = true
			cause = "operations ceiling"
			break
		}
		let danger = 0
		const breakdown: EnemyThreat[] = []
		for (let index = 0; index < prepared.length; index++) {
			// Plafond relu avant chaque ennemi de la case (fiche 203) : une case contre plusieurs ennemis peut coûter plus que la marge sous le
			// maximum (combat 55580286 tour 2, 1 M : la 1re case a mené le compteur à 0,93 M, le tour au-delà du maximum).
			if (index > 0 && overCeiling(ceiling)) {
				truncated = true
				cause = "operations ceiling"
				break evaluation
			}
			if (aims !== undefined && !aims(preparedIds![index]!, tx, ty)) continue
			const item = prepared[index]!
			const threat = optionsThreat(item.at(candidate.cell), candidate.cell, tx, ty, provider, budget, cells, ownerId)
			if (threat === "aborted") {
				truncated = true
				cause = "pairs cap"
				break evaluation
			}
			if (threat !== null) {
				danger += threat.damage
				breakdown.push(threat)
			}
		}
		if (options.extraDanger) danger += options.extraDanger(candidate.cell)
		byKey.set(keyAt(tx, ty), { cell: candidate.cell, mpCost: candidate.cost, danger, breakdown })
	}

	if (truncated) {
		const evaluated = byKey.size
		// Carte coupée : les cases où aucun ennemi préparé ne me vise (`aims`) valent ce que la carte complète leur donnerait, sans aucune paire.
		// Elles sont lues quand même : en battle royale ce sont les cases loin de tous, que la lecture par coût croissant n'atteint pas.
		if (aims !== undefined) {
			unaimed:
			for (const candidate of myReachable.entries()) {
				const tx = candidate.cell.x
				const ty = candidate.cell.y
				const key = keyAt(tx, ty)
				if (byKey.has(key)) continue
				for (let index = 0; index < prepared.length; index++) {
					if (aims(preparedIds![index]!, tx, ty)) continue unaimed
				}
				byKey.set(key, { cell: candidate.cell, mpCost: candidate.cost, danger: options.extraDanger ? options.extraDanger(candidate.cell) : 0, breakdown: [] })
			}
		}
		logSearchCut(label, cause, `${cutOperations()} paires=${budget.pairs}/${budget.max} cases=${evaluated}/${myReachable.size}` +
			(byKey.size > evaluated ? ` sans_tireur=${byKey.size - evaluated}` : ""))
	}
	// Capacité par distance de chaque ennemi (`reachOf`), bâtie à la première demande du livre ; la carte ne la lit pas.
	const reaches = new Map<number, EnemyReach | null>()
	// Parts à PM réduits (`withFewerMp`, fiche 143) : options de l'ennemi sur ses cases de tir à PM − PM retirés, par (ennemi, clé de ses options,
	// PM retirés), et part relue par (case, ennemi, PM retirés).
	const fewerOptions = new Map<string, Array<PreparedEnemy | null>>()
	const fewerParts = new Map<string, EnemyThreat | null>()
	return new ThreatMap(me.id, turn, byKey, {
		truncated,
		inputsTruncated,
		enemyCount: options.enemyCount ?? enemies.length,
		pairsEvaluated: budget.pairs,
		lineOfSightCalls: provider.lineOfSightCalls ?? 0,
		candidateCells: myReachable.size
	}, (threat, less, unarmed) => {
		const item = prepared.find((entry) => entry.base[0]!.enemy.id === threat.enemyId)?.of(threat.countKey ?? "")
			.find((option) => option.mpGain === (threat.mpGain ?? 0) && (option.killed?.id ?? -1) === (threat.killed ?? -1) &&
				(option.leap?.chip.id ?? 0) === (threat.leap ?? 0) && (option.pull?.chip.id ?? 0) === (threat.pull ?? 0))
		if (item === undefined || threat.hit === undefined) return null
		return fewerTpPlan(item, unarmed ? unarmedHitOf(item, threat.hit) : threat.hit, less)
	}, (cell, gone) => {
		const tx = cell.x
		const ty = cell.y
		const entry = byKey.get(keyAt(tx, ty))
		if (entry === undefined) return null
		const key = gone.map((body) => body.id).sort((a, b) => a - b).join(",")
		let rebuilt = freedOptions.get(key)
		if (rebuilt === undefined) freedOptions.set(key, rebuilt = new Map())
		const extra = { pairs: 0, max: budget.max }
		let changed = false
		const parts: EnemyThreat[] = []
		for (const enemy of prepared) {
			const id = enemy.base[0]!.enemy.id
			if (gone.some((body) => body.id === id)) continue
			if (aims !== undefined && !aims(id, tx, ty)) continue
			// Nombres de cibles de la case (les corps de `gone` y restent comptés : majorant).
			const options = enemy.at(cell)
			const optionsKey = `${id}:${options[0]?.countKey ?? ""}`
			let best = entry.breakdown.find((threat) => threat.enemyId === id) ?? null
			if (options.some((option) => topOf(option) > (best?.damage ?? 0))) {
				let freed = rebuilt.get(optionsKey)
				if (freed === undefined) {
					freed = []
					for (const option of options) {
						const without = withoutBodiesOption(option, gone, me.id)
						if (without !== null) freed.push(without)
					}
					rebuilt.set(optionsKey, freed)
				}
				for (const { option, near, moved } of freed) {
					const floor = best?.damage ?? 0
					// Même zone : seule la vue change, et seulement si un corps retiré peut être entre une case de tir et la case (`sightMatters`).
					if (topOf(option) <= floor || (!moved && option.pull === null && !sightMatters(option, near, tx, ty))) continue
					const threat = threatOf(option, cell, tx, ty, provider, extra, cells, ownerId, floor)
					if (threat === "aborted") break
					if (threat !== null) { best = threat; changed = true }
				}
			}
			if (best !== null) parts.push(best)
		}
		return changed ? parts : null
	}, (enemyId) => {
		let found = reaches.get(enemyId)
		if (found === undefined) {
			// Options de base (fiche 208) : un item multiplié par le nombre de cibles y compte 1 cible, la case simulée n'en dit pas plus.
			const options = prepared.find((entry) => entry.base[0]!.enemy.id === enemyId)?.base.filter((option) => option.killed === null) ?? []
			reaches.set(enemyId, found = options.length === 0 ? null : reachOfOptions(options))
		}
		return found
	}, bodies.length > 0 && provider instanceof GeometricShotCells ? collateralReader(prepared, byKey, bodies, provider, budget.max, cells) : undefined,
	(cell, enemyId, less) => {
		const enemy = prepared.find((entry) => entry.base[0]!.enemy.id === enemyId)
		if (enemy === undefined) return undefined
		const tx = cell.x
		const ty = cell.y
		const key = `${keyAt(tx, ty)}:${enemyId}:${less}`
		let found = fewerParts.get(key)
		if (found !== undefined) return found
		if (aims !== undefined && !aims(enemyId, tx, ty)) {
			fewerParts.set(key, null)
			return null
		}
		const options = enemy.at(cell)
		const optionsKey = `${enemyId}:${options[0]?.countKey ?? ""}:${less}`
		let reduced = fewerOptions.get(optionsKey)
		if (reduced === undefined) fewerOptions.set(optionsKey, reduced = options.map((option) => fewerMpOption(option, less)))
		const extra = { pairs: 0, max: budget.max }
		found = null
		for (const option of reduced) {
			if (option === null) continue
			const floor = found?.damage ?? 0
			if (found !== null && topOf(option) <= floor) continue
			const threat = threatOf(option, cell, tx, ty, provider, extra, cells, ownerId, floor)
			if (threat === "aborted") break
			if (threat !== null) found = threat
		}
		fewerParts.set(key, found)
		return found
	}, aims === undefined ? undefined : (cell) => {
		const tx = cell.x
		const ty = cell.y
		return preparedIds!.filter((id) => aims(id, tx, ty))
	})
}

/** L'ennemi `enemyId` vise-t-il l'entité de la carte sur au moins une case de la zone (`ThreatMapOptions.aims`) ? */
function aimsSomewhere(aims: (enemyId: number, x: number, y: number) => boolean, enemyId: number, zone: ReachableCells): boolean {
	for (const entry of zone.entries()) {
		if (aims(enemyId, entry.x, entry.y)) return true
	}
	return false
}

/**
 * Part d'un ennemi sur la case : le meilleur plan de ses options (`prepareOptions`), la première à égalité. Une option suivante n'est lue
 * que si son plus grand plan possible (`topOf`, lu à la demande) dépasse ce que les précédentes font déjà, et seulement pour faire mieux
 * (`bestThreat`, plancher).
 */
function optionsThreat(
	options: readonly PreparedEnemy[], target: Cell, tx: number, ty: number, provider: ShotCellsProvider, budget: { pairs: number, max: number },
	cells: Map<number, Cell | null>, ownerId: number
): EnemyThreat | null | "aborted" {
	let best: EnemyThreat | null = null
	for (const option of options) {
		const floor: number = best?.damage ?? 0
		if (best !== null && topOf(option) <= floor) continue
		// Corps tué d'abord, même zone : moins de PT pour la même géométrie, sauf si le corps peut être entre une case de tir et la case.
		if (option.killed !== null && !option.moved && !sightMatters(option, [option.killed], tx, ty)) continue
		const threat: EnemyThreat | null | "aborted" = option.pull === null ? bestThreat(option, target, tx, ty, provider, budget, cells, floor)
			: pullThreat(option, target, tx, ty, provider, budget, cells, ownerId, floor)
		if (threat === "aborted") return threat
		if (threat !== null) best = threat
	}
	return best
}

/** Part d'une option sur la case : son meilleur tir (`bestThreat`), ou, pour une attraction (fiche 144), son tir sur ma case d'arrivée (`pullThreat`). */
function threatOf(
	option: PreparedEnemy, target: Cell, tx: number, ty: number, provider: ShotCellsProvider, budget: { pairs: number, max: number },
	cells: Map<number, Cell | null>, ownerId: number, floor: number
): EnemyThreat | null | "aborted" {
	return option.pull === null ? bestThreat(option, target, tx, ty, provider, budget, cells, floor)
		: pullThreat(option, target, tx, ty, provider, budget, cells, ownerId, floor)
}
