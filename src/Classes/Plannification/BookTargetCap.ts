// @version:5.8
// file version: 4
import { LOG_CONTEXT, cutOperations, log, logSearchCut } from "../../Toolbox/Logger.js"
import { isSummon, isTurret } from "../Context/Targets.js"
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
 * Fiche 322 : la tourelle d'équipe (`isTurret`) s'écarte aussi, après les invocations. Règle (encyclopédie « Tourelles » et « Équipe » ; moteur
 * `Team.isDead`) : tuer tous les poireaux adverses gagne, tourelle vivante ou non ; la victoire de l'état reste donc juste sans elle. Une
 * invocation de la tourelle ne meurt alors avec aucune cible gardée : elle reste une cible. Version 20 : 4 poireaux et leur tourelle (5 > 4).
 * Tourelle à prix (13 décembre) : sa mort gagne le combat (`BeamFacts.wins`). À `limit` poireaux et leur tourelle, elle prend dans l'état la place
 * du poireau le plus lointain quand elle est plus proche que lui (`rankOf`) ; ce poireau attend dehors (`outside`). Au-delà, elle se range avec les
 * poireaux, au même rang.
 * Plus de cibles impossibles à écarter que le plafond (équipe à 6, guerre à 8, battle royale, tournoi d'IA) : le livre garde les `limit`
 * premières au rang `rankOf` (cible de l'ordre, puis distance), à rang égal la plus dangereuse sur ma case, poireaux d'abord ; les autres restent hors de l'état
 * et `outside` les compte : la victoire de l'état (`BeamFacts.wins`) les attend, tuer les cibles gardées ne gagne pas. Avant : null, le
 * livre ne jouait jamais à plus de 4 poireaux adverses.
 */
export interface CappedTargets {
	/** Cibles gardées, dans l'ordre reçu ; null : plus de cibles impossibles à écarter que le plafond et aucun rang donné (`rankOf` absent). */
	readonly kept: readonly Entity[] | null
	/** Cibles écartées avec leur part du danger de ma case (journal) : invocations de la plus dangereuse à la moins dangereuse, puis la tourelle. */
	readonly dropped: ReadonlyArray<{ readonly enemy: Entity; readonly danger: number }>
	/** Ennemis écartés qui ne meurent avec aucune cible gardée (poireaux, invocations d'un écarté ou d'invocateur inconnu) : la victoire les attend. */
	readonly outside?: number
}

const NONE: CappedTargets["dropped"] = []

/**
 * Cibles du livre sous le plafond `limit` ; `dangerOf` n'est lu qu'au-delà, pour les seules cibles écartées et les invocations écartables.
 * `rankOf` (plus petit : gardé d'abord) : rang des cibles impossibles à écarter quand elles dépassent le plafond.
 */
export function capTargets(
	targets: readonly Entity[], limit: number, dangerOf: (enemyId: number) => number, rankOf?: (enemy: Entity) => number
): CappedTargets {
	if (targets.length <= limit) return { kept: targets, dropped: NONE }
	const leeks = new Set<number>()
	const turrets = new Set<number>()
	for (const enemy of targets) {
		if (isTurret(enemy)) turrets.add(enemy.id)
		else if (!isSummon(enemy)) leeks.add(enemy.id)
	}
	// Invocateur lu une fois par invocation (`getSummoner`, 15 opérations), seulement au-delà du plafond.
	const owned: Array<{ readonly enemy: Entity; readonly owner: number }> = []
	for (const enemy of targets) {
		const summoner = isSummon(enemy) ? enemy.summoner : null
		if (summoner !== null && summoner !== undefined && (leeks.has(summoner.id) || turrets.has(summoner.id))) owned.push({ enemy, owner: summoner.id })
	}
	// Tourelle gardée : ses invocations meurent avec elle, comme celles d'un poireau (règle de la fiche 157).
	if (targets.length - owned.length <= limit) return withoutLeast(targets, owned.map((entry) => entry.enemy), targets.length - limit, [], dangerOf)
	// Tourelle écartée (fiche 322) : les invocations des poireaux restent écartables, celles de la tourelle redeviennent obligatoires.
	const ofLeeks = owned.filter((entry) => leeks.has(entry.owner)).map((entry) => entry.enemy)
	const rest = targets.length - turrets.size
	if (turrets.size === 0 || rest - ofLeeks.length > limit) {
		return rankOf === undefined ? { kept: null, dropped: NONE } : firstRanked(targets, limit, new Set([...leeks, ...turrets]), dangerOf, rankOf)
	}
	// Tourelle à prix : plus proche que le poireau le plus lointain, elle prend sa place dans l'état (sa mort gagne, `BeamFacts.wins`).
	if (rankOf !== undefined && leeks.size === limit) {
		let farthest = -Infinity
		let nearest = Infinity
		for (const enemy of targets) {
			if (leeks.has(enemy.id)) farthest = Math.max(farthest, rankOf(enemy))
			else if (turrets.has(enemy.id)) nearest = Math.min(nearest, rankOf(enemy))
		}
		if (nearest < farthest) return firstRanked(targets, limit, new Set([...leeks, ...turrets]), dangerOf, rankOf)
	}
	return withoutLeast(targets, ofLeeks, rest - limit, targets.filter((enemy) => turrets.has(enemy.id)), dangerOf)
}

/** `targets` sans les `excess` invocations `droppable` les moins dangereuses sur moi (égalité : plus grand identifiant), ni `turrets`. */
function withoutLeast(
	targets: readonly Entity[], droppable: readonly Entity[], excess: number, turrets: readonly Entity[], dangerOf: (enemyId: number) => number
): CappedTargets {
	const scored = droppable.map((enemy) => ({ enemy, danger: dangerOf(enemy.id) }))
	scored.sort((a, b) => b.danger - a.danger || a.enemy.id - b.enemy.id)
	const dropped = [...scored.slice(scored.length - excess), ...turrets.map((enemy) => ({ enemy, danger: dangerOf(enemy.id) }))]
	const out = new Set(dropped.map((entry) => entry.enemy.id))
	return { kept: targets.filter((enemy) => !out.has(enemy.id)), dropped }
}

/**
 * Plus de cibles impossibles à écarter que `limit` : les `limit` premières, poireaux et tourelle (`leeks`) avant invocations, par `rankOf` croissant,
 * puis danger sur moi décroissant, puis identifiant. `outside` : écartées qui ne meurent avec aucune gardée (ni tourelle).
 */
function firstRanked(
	targets: readonly Entity[], limit: number, leeks: ReadonlySet<number>, dangerOf: (enemyId: number) => number, rankOf: (enemy: Entity) => number
): CappedTargets {
	const scored = targets.map((enemy) => ({ enemy, leek: leeks.has(enemy.id), danger: dangerOf(enemy.id), rank: rankOf(enemy) }))
	scored.sort((a, b) => Number(b.leek) - Number(a.leek) || a.rank - b.rank || b.danger - a.danger || a.enemy.id - b.enemy.id)
	const keptIds = new Set(scored.slice(0, limit).map((entry) => entry.enemy.id))
	const dropped = scored.slice(limit).map((entry) => ({ enemy: entry.enemy, danger: entry.danger }))
	let outside = 0
	for (const { enemy } of dropped) {
		if (isTurret(enemy)) continue
		const summoner = isSummon(enemy) ? enemy.summoner : null
		if (summoner === null || summoner === undefined || !keptIds.has(summoner.id)) outside++
	}
	return { kept: targets.filter((enemy) => keptIds.has(enemy.id)), dropped, outside }
}

/**
 * Ennemis de l'état du livre (`BookPlanner.planBeam`) : les cibles `eligible` sous le plafond, part du danger lue sur ma case de la carte du
 * tour ; ligne `[Book] targets beyond` si des cibles sont écartées ; `pinned` : cible de l'ordre, gardée d'abord ; `outside` : écartées que la
 * victoire attend. Null (objet factice sans rang) : ligne rouge `enemies bound`, le repli joue (plan conjoint, plan B).
 */
export function bookStateTargets(eligible: Entity[], me: Entity, threat: ThreatMap, pinned?: number): { enemies: Entity[]; outside: number } | null {
	const limit = TACTICAL_LIMITS.enemies
	const capped = capTargets(
		eligible, limit, (id) => threat.breakdownAt(me.cell).find((part) => part.enemyId === id)?.damage ?? 0,
		(enemy) => enemy.id === pinned ? -1 : me.distance(enemy)
	)
	if (capped.kept === null) {
		logSearchCut("livre", `enemies bound (${eligible.length} > ${limit})`, `${cutOperations()} repli=plan conjoint puis plan B`)
		return null
	}
	if (capped.dropped.length === 0) return { enemies: eligible, outside: 0 }
	log(() => cappedLine(capped, limit), LOG_CONTEXT.PLANNING)
	return { enemies: [...capped.kept], outside: capped.outside ?? 0 }
}

/** Journal (`PLANNING`) : cibles gardées et cibles écartées avec leur part du danger de ma case. */
export function cappedLine(capped: CappedTargets, limit: number): string {
	const name = (enemy: Entity): string => `${enemy.name} #${enemy.id}`
	return `[Book] targets beyond ${limit}: kept ${(capped.kept ?? []).map(name).join(", ")}; danger sources only: ` +
		capped.dropped.map((entry) => `${name(entry.enemy)} ${entry.danger.toFixed(1)}`).join(", ") +
		((capped.outside ?? 0) > 0 ? `; ${capped.outside} outside the state (no win without them)` : "")
}
