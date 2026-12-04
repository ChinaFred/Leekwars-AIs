// @version:5.8
// file version: 1
import { LOG_CONTEXT, cutOperations, log, logSearchCut } from "../../Toolbox/Logger.js"
import { isSummon } from "../Context/Targets.js"
import type { ThreatMap } from "../Context/ThreatMap.js"
import { TACTICAL_LIMITS } from "./TacticalTypes.js"

/**
 * Plafond de cibles du livre (fiche 157). Le faisceau note chaque tir sur chaque cible vivante de l'état ; son plafond
 * (`TACTICAL_LIMITS.enemies`, repris du plan conjoint) borne ce travail. Au-delà, le livre ne rend plus la main au repli : il garde les cibles
 * les plus dangereuses sur moi (`dangerOf` : part de la carte de danger sur ma case, `ThreatMap.breakdownAt`), dans leur ordre ; les autres
 * restent hors de l'état, comme une invocation qui n'a pas pu me toucher : sources de danger de la carte, obstacles, jamais visées.
 * Seule une invocation dont l'invocateur est un poireau cible peut être écartée : elle meurt avec lui (moteur `Entity.die`), et la victoire de
 * l'état (`BeamFacts.wins` : aucune cible vivante) reste juste. Écarter un poireau ou une invocation d'invocateur illisible ferait croire à une
 * victoire en tuant les autres : ils sont toujours gardés. Archive (13 des 14 tours coupés lus de 7ed890c à 4dde5ee) : 1 ou 2 poireaux parmi
 * 5 à 7 cibles, toutes les autres des invocations de l'un d'eux.
 */
export interface CappedTargets {
	/** Cibles gardées, dans l'ordre reçu ; null : plus de cibles impossibles à écarter que le plafond (le livre ne peut pas jouer). */
	readonly kept: readonly Entity[] | null
	/** Cibles écartées, de la plus dangereuse à la moins dangereuse, avec leur part du danger de ma case (journal). */
	readonly dropped: ReadonlyArray<{ readonly enemy: Entity; readonly danger: number }>
}

const NONE: CappedTargets["dropped"] = []

/** Cibles du livre sous le plafond `limit` ; `dangerOf` n'est lu qu'au-delà (une lecture par invocation écartable). */
export function capTargets(targets: readonly Entity[], limit: number, dangerOf: (enemyId: number) => number): CappedTargets {
	if (targets.length <= limit) return { kept: targets, dropped: NONE }
	const leeks = new Set<number>()
	for (const enemy of targets) if (!isSummon(enemy)) leeks.add(enemy.id)
	// Invocateur lu une fois par invocation (`getSummoner`, 15 opérations), seulement au-delà du plafond.
	const droppable: Array<{ readonly enemy: Entity; readonly danger: number }> = []
	for (const enemy of targets) {
		const summoner = isSummon(enemy) ? enemy.summoner : null
		if (summoner !== null && summoner !== undefined && leeks.has(summoner.id)) droppable.push({ enemy, danger: dangerOf(enemy.id) })
	}
	const slots = limit - (targets.length - droppable.length)
	if (slots < 0) return { kept: null, dropped: NONE }
	droppable.sort((a, b) => b.danger - a.danger || a.enemy.id - b.enemy.id)
	const dropped = droppable.slice(slots)
	const out = new Set(dropped.map((entry) => entry.enemy.id))
	return { kept: targets.filter((enemy) => !out.has(enemy.id)), dropped }
}

/**
 * Ennemis de l'état du livre (`BookPlanner.planBeam`) : les cibles `eligible` sous le plafond, part du danger lue sur ma case de la carte du
 * tour ; ligne `[Book] targets beyond` si des cibles sont écartées. Null : ligne rouge `enemies bound`, le repli joue (plan conjoint, plan B).
 */
export function bookStateTargets(eligible: Entity[], me: Entity, threat: ThreatMap): Entity[] | null {
	const limit = TACTICAL_LIMITS.enemies
	const capped = capTargets(eligible, limit, (id) => threat.breakdownAt(me.cell).find((part) => part.enemyId === id)?.damage ?? 0)
	if (capped.kept === null) {
		logSearchCut("livre", `enemies bound (${eligible.length} > ${limit})`, `${cutOperations()} repli=plan conjoint puis plan B`)
		return null
	}
	if (capped.dropped.length === 0) return eligible
	log(() => cappedLine(capped, limit), LOG_CONTEXT.PLANNING)
	return [...capped.kept]
}

/** Journal (`PLANNING`) : cibles gardées et cibles écartées avec leur part du danger de ma case. */
export function cappedLine(capped: CappedTargets, limit: number): string {
	const name = (enemy: Entity): string => `${enemy.name} #${enemy.id}`
	return `[Book] targets beyond ${limit}: kept ${(capped.kept ?? []).map(name).join(", ")}; danger sources only: ` +
		capped.dropped.map((entry) => `${name(entry.enemy)} ${entry.danger.toFixed(1)}`).join(", ")
}
