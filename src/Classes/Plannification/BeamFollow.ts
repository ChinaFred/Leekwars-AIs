// @version:5.8
// file version: 19
import { type CombatTable, type Combo, EMPTY_COMBO, shapeOf } from "./CombatBook.js"
import type { Shield } from "./BookDamage.js"
import { selfGainOf } from "./BookItem.js"
import { type ClassRead, type Finisher, type FollowQuery, type Group, type Plan, type PreparedVariant, type Reread, type SimEnemy, type SimState,
	missedLoss } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { type StateFacts, blowOf, eatenOf, fallenWith, ownHealOf, signatureOf, stealOf, wins } from "./BeamFacts.js"
import { NOT_SURE, carries, killBaseOf, killOdds, missedWeight, stepOddsOf, sureInWorld, sureKill } from "./BeamKill.js"
import { sparedOf } from "./BeamTeam.js"

const NO_IDS: readonly number[] = []

/**
 * Suites d'un tour simulé du faisceau (« achever puis entamer », `FollowUp`) pour `expandTurn` : combo le moins cher qui achève la cible,
 * lecture de la suite sur un autre ennemi depuis la même case, relecture d'un plan à PT réduits (soin, bouclier, invocation ajoutés).
 */

/** Lectures des suites d'un nœud (`followReaders`) : `followOf` pour la boucle des candidats, `reread` pour le raffinement. */
export interface FollowReaders {
	followOf(read: ClassRead, pv: PreparedVariant, a: number, b: number, cell: Cell, cellIdx: number,
		aDistance: number, aLos: boolean, aShape: number, aSplash: number): ClassRead | null
	reread(plan: Plan, tp: number): Reread
}

/**
 * Lectures des suites du nœud `state` (tour `k`) d'`expandTurn`, sur ses ennemis vivants `alive`, ses variantes préparées `prepared`, ses masques d'items
 * prêts (`mask`, `readySplash`) et ses faits (`facts`, `missing` : PV manquants, plafond du vol de vie). Géométrie de la case courante :
 * `distances` (remplie par la boucle des candidats), `geometry` (forme, ligne de vue et éclaboussure d'un ennemi au premier besoin, dans
 * `shapes`, `sights`, `splashes`). Groupes : ceux du nœud (`shotGroups`, `newGroup`). `orderTarget` : cible désignée par un ordre de tir du
 * tour joué (fiche 308), dont la suite crédite les dégâts de son combo qui l'achève (`ClassRead.ordered`, comme `stepOf`) ; null sans ordre.
 */
export function followReaders(
	env: BeamEnv, state: SimState, k: number, alive: readonly SimEnemy[], prepared: readonly PreparedVariant[], mask: number, readySplash: number, facts: StateFacts,
	missing: number, shieldOf: (enemy: SimEnemy, gone?: number) => Shield, distances: readonly number[], shapes: readonly number[], sights: readonly boolean[],
	splashes: readonly number[], geometry: (e: number, cell: Cell, cellIdx: number, distance: number) => void, shotGroups: Map<string, Group>,
	newGroup: (name: string, pv: PreparedVariant, enemyIdx: number) => Group, orderTarget: number | null
): FollowReaders {
	const { budget } = env
	const book = env.catalog.book
	const classCount = (book.maxDistance + 1) * 6
	// Mon dernier tour (fiche 156) : pas de mise à mort au jet incertain, `endScore` lit sa propre chance (`stepOf`).
	const ending = env.end !== undefined && k === env.end.last
	// Une mise à mort sûre l'est dans le monde lu (fiche 188, `BeamKill.sureInWorld`) : au tour joué et à mon dernier tour.
	const world = sureInWorld(env, k)
	// Famille d'un item, à l'indice de l'arme ou de la puce : un item d'éclaboussure partage les lancers de sa puce.
	const rootOf = (index: number): number => book.items[index]!.splash?.of ?? index
	// Table de la suite sur l'ennemi `b` : elle est jouée après le combo `combo` sur la cible `a`, dont les tirs d'arme à bonus posent de la
	// force sur moi (`selfGainOf`) ; `a` bulbe de soutien qui a lancé des effets sur `b` (fiche 160, `carries`) : boucliers de `b` sans ses effets
	// (`targetOf`, la réduction d'effets de la variante comprise). Sinon, la table de la variante. Mémoïsée par (variante, ennemi, force, bulbe mort).
	const boostedFollow = new Map<string, { readonly table: CombatTable; readonly netFactor: number }>()
	const followResolved = (pv: PreparedVariant, a: number, b: number, combo: Combo): { readonly table: CombatTable; readonly netFactor: number } => {
		const gain = book.selfBoosted ? selfGainOf(book.items, combo.items) : 0
		const dead = carries(env, alive[a]!, alive[b]!) ? alive[a]!.enemy.id : undefined
		if (gain === 0 && dead === undefined) return pv.resolved[b]!
		const key = `${pv.variantIdx}:${b}:${gain}:${dead ?? -1}`
		let found = boostedFollow.get(key)
		if (found === undefined) {
			const release = pv.variant.release
			const target = dead !== undefined && release !== undefined && release.enemyId === alive[b]!.enemy.id ? { ...alive[b]!, released: release.released } : alive[b]!
			boostedFollow.set(key, found = book.resolveBoost(pv.stats, gain === 0 ? pv.boosts : [...pv.boosts, { stat: "strength", value: gain, turns: 1 }], 0,
				shieldOf(target, dead)))
		}
		return found
	}
	// Combo de suite à `tp` PT (`FollowQuery`) : lecture prudente ; lecture large gardée si elle la bat et si chaque famille, lancers sur
	// la cible achevée compris, reste dans son `uses`. `count` : une unité de travail pour la lecture large (`followOf`).
	const followCombo = (table: CombatTable, query: FollowQuery, tp: number, count: boolean): Combo => {
		if (tp <= 0) return EMPTY_COMBO
		const usable = book.usableAt(query.distance, query.los, query.shape)
		const { distance, los, shape, held } = query
		// Aucun item utilisable sur `b` hors de ceux tirés sur `a` : pas de lecture (ni ligne de table à construire).
		const safe = (usable & query.mask) === 0 ? EMPTY_COMBO : table.read({ distance, los, shape, tp, mask: query.mask, held })
		if (query.wide === query.mask || (usable & query.wide) === 0) return safe
		if (count) budget.tick(1)
		const wide = table.read({ distance, los, shape, tp, mask: query.wide, held })
		if (!(wide.total > safe.total)) return safe
		const casts = query.casts.slice()
		for (const index of wide.items) {
			const root = rootOf(index)
			if (++casts[root]! > book.items[root]!.uses) return safe
		}
		return wide
	}
	// Relecture à `tp` PT (soin, bouclier, invocation ajoutés) : avec une suite, la suite est réduite d'abord (cible de la suite relue avec
	// les PT laissés par le combo qui achève la cible, lecture large validée comme à la première lecture, `followCombo` ; rien sur elle :
	// plus de suite) ; si ce combo n'est plus payable, la cible seule.
	const reread = (plan: Plan, tp: number): Reread => {
		const follow = plan.follow
		if (follow !== undefined && plan.combo.tp <= tp) {
			const resolved = followResolved(prepared[plan.variantIdx]!, plan.enemyIdx, follow.enemyIdx, plan.combo)
			const combo = followCombo(resolved.table, follow.query, tp - plan.combo.tp, false)
			return combo.items.length === 0 ? { combo: plan.combo, net: plan.net }
				: { combo: plan.combo, net: plan.net, follow: { ...follow, combo, net: combo.total * resolved.netFactor } }
		}
		const enemy = plan.target!
		const dx = plan.shotCell.x - enemy.cell.x
		const dy = plan.shotCell.y - enemy.cell.y
		const resolved = prepared[plan.variantIdx]!.resolved[plan.enemyIdx]!
		const distance = Math.abs(dx) + Math.abs(dy)
		const los = env.lineOfSight(plan.shotCell, enemy.cell)
		const shape = shapeOf(dx, dy)
		const splash = readySplash === 0 || distance > book.maxDistance ? 0 : env.aim(plan.shotCell, enemy.cell, distance, los, shape) & readySplash
		const combo = resolved.table.read({ distance, los, shape, tp, mask: mask | splash, held: state.held })
		return { combo, net: combo.total * resolved.netFactor }
	}
	// Une puce et ses items d'éclaboussure forment une famille, qui partage ses lancers.
	let families: number[] | null = null
	const familyOf = (index: number): number => {
		if (families === null) {
			const bits = book.items.map((_, i) => 1 << i)
			for (const group of book.splashGroups) {
				let family = 1 << group.of
				for (const level of group.levels) family |= 1 << level
				bits[group.of] = family
				for (const level of group.levels) bits[level] = family
			}
			families = bits
		}
		return families[index]!
	}
	/**
	 * Combo le moins cher qui achève la cible de `read` (lecture qui la tue à coup sûr, `sureKill`) : le plus petit T de la même ligne
	 * mémoïsée (meilleur combo de coût ≤ T, en dégâts moyens) qui la tue encore à coup sûr ; `read.combo` (T = ses PT) au pire. La ligne
	 * est parcourue de T = 1 à ses PT (fiche 119) : le jet minimal du meilleur combo en moyenne ne croît pas forcément avec T, une recherche
	 * dichotomique pourrait manquer le plus petit. Mêmes calculs que `readClass` et `stepOf`.
	 */
	const finisherOf = (read: ClassRead, pv: PreparedVariant, enemyIdx: number, distance: number, los: boolean, shape: number, splash: number): Finisher => {
		if (read.finisher !== undefined) return read.finisher
		const resolved = pv.resolved[enemyIdx]!
		const target = alive[enemyIdx]!
		const row = resolved.table.row({ distance, los, shape, mask: mask | splash, held: state.held })!
		// Une unité par recherche (quelques lectures de la ligne déjà construite), comme une lecture de suite (`followOf`).
		budget.tick(1)
		const high = Math.min(Math.floor(pv.variant.tp), book.maxTp)
		// `high` tue toujours (la lecture `read` le fait) : le T rendu tue à coup sûr, le plus petit de la ligne.
		let low = 1
		for (; low < high; low++) {
			const combo = row[low]!
			if (sureKill(env, state, k, pv.variant, combo, target, blowOf(target, combo, combo.total * resolved.netFactor).before) !== NOT_SURE) break
		}
		const combo = row[low]!
		let used = 0
		let held = state.held
		const casts: number[] = new Array(book.items.length).fill(0)
		for (const index of combo.items) {
			used |= familyOf(index)
			casts[rootOf(index)]!++
			if (book.items[index]!.isWeapon) held = book.rootOf(index)
		}
		let spent = 0
		for (const index of combo.items) if (casts[rootOf(index)]! >= book.items[rootOf(index)]!.uses) spent |= familyOf(index)
		return read.finisher = { combo, net: combo.total * resolved.netFactor, used, spent, casts, held, follows: new Map() }
	}
	/**
	 * Suite de `read` (variante `pv`, cible `a` achevée) sur l'ennemi `b` depuis la case courante : lecture de la table de `b` à sa classe
	 * de case (éclaboussure comprise), avec les PT laissés par le combo le moins cher qui achève `a` et son arme en main : lecture prudente
	 * sans ses items, puis lecture large sans ses seuls items épuisés, gardée si elle est légale et meilleure (`followCombo`). Mémoïsée
	 * par (lecture de `a`, classe de case de `b`) ; null si `b` est hors de portée, meurt avec `a`, si rien ne le touche, ou si `a` meurt sans
	 * aucun lancer (poison déjà posé).
	 */
	const followOf = (read: ClassRead, pv: PreparedVariant, a: number, b: number, cell: Cell, cellIdx: number,
		aDistance: number, aLos: boolean, aShape: number, aSplash: number): ClassRead | null => {
		const distance = distances[b]!
		// `b` invocation de `a` : il meurt avec lui (`StateFacts.summons`), pas de suite sur lui.
		if (distance > book.maxDistance || facts.summons.get(alive[a]!.enemy.id)?.includes(alive[b]!.enemy.id)) return null
		geometry(b, cell, cellIdx, distance)
		const los = sights[b]!
		const shape = shapes[b]!
		const splash = splashes[b]!
		// Aucun item prêt ne touche `b` d'ici : pas de suite, sans chercher le combo qui achève `a`.
		if ((book.usableAt(distance, los, shape) & (mask | splash)) === 0) return null
		const finisher = finisherOf(read, pv, a, aDistance, aLos, aShape, aSplash)
		// `a` meurt déjà du poison posé, sans aucun lancer (combo vide) : pas de suite. Un plan sans lancer n'a pas de cible (`Plan.target`) et sa
		// suite faisait échouer tout le livre ; `b` est lu avec tous les PT par ses propres candidats.
		if (finisher.combo.items.length === 0) return null
		// Arme qui repousse dans le combo qui achève `a` (`CombatBook.repelBits`) : `b` peut avoir été repoussé (zone laser), pas de suite.
		if ((finisher.used & book.repelBits) !== 0) return null
		const slot = (splash * alive.length + b) * classCount + (distance * 2 + (los ? 1 : 0)) * 3 + shape
		const known = finisher.follows.get(slot)
		if (known !== undefined) return known
		budget.tick(1)
		const resolved = followResolved(pv, a, b, finisher.combo)
		const followQuery: FollowQuery = {
			distance, los, shape, mask: (mask | splash) & ~finisher.used, wide: (mask | splash) & ~finisher.spent, held: finisher.held, casts: finisher.casts
		}
		const combo = followCombo(resolved.table, followQuery, pv.variant.tp - finisher.combo.tp, true)
		let found: ClassRead | null = null
		if (combo.items.length > 0) {
			const target = alive[a]!
			const other = alive[b]!
			const net = combo.total * resolved.netFactor
			// Mêmes calculs que `stepOf` : dégâts plafonnés par cible, prime sur les cibles tuées à leur base (`killBaseOf`, fiche 193), PV regagnés
			// retirés d'abord sans crédit, victoire si rien d'autre ne reste (`wins`).
			const finished = blowOf(target, finisher.combo, finisher.net)
			const first = finished.damage
			const blow = blowOf(other, combo, net)
			// Mort sûre de la suite (`BeamKill.followSureKill`) : jet minimal après les tirs du combo qui achève `a`, sans ses effets s'il la portait.
			const gone = carries(env, target, other) ? target.enemy.id : undefined
			const rolled = sureKill(env, state, k, pv.variant, combo, other, blow.before, selfGainOf(book.items, finisher.combo.items, true), gone) !== NOT_SURE
			// Fiche 188 (comme `stepOf`) : au tour simulé, la mise à mort sûre de la suite vaut c_k (`stepOddsOf`) ; la cible achevée reste tuée.
			const followSure = rolled && world
			const last = wins(facts, target, other)
			// Suite au jet incertain (fiche 119, `BeamKill.followKillOdds` ; fiche 185 : dernier ennemi ou non) : lecture du monde raté, notée par son étape.
			const rollOdds = rolled || ending ? null : killOdds(env, state, k, pv.variant, combo, other, blow.before, selfGainOf(book.items, finisher.combo.items),
				selfGainOf(book.items, finisher.combo.items, true), gone)
			const odds = world ? rollOdds : stepOddsOf(k, rolled, rollOdds, other)
			const second = odds === null ? blow.damage : other.support === true ? 0 : missedLoss(odds.chance, odds.missed, other)
			// Gains pesés par la chance de vie de chaque cible (fiche 190, comme `stepOf`) : la cible achevée la sienne, celle de la suite la sienne,
			// au monde raté sa chance d'y vivre ; au monde tué, elle y meurt (poids 1).
			const targetWeight = target.alive ?? 1
			const followWeight = odds === null ? other.alive ?? 1 : missedWeight(other, odds.chance)
			const weights = targetWeight === 1 && followWeight === 1 ? undefined
				: new Map([...fallenWith(facts, other).map((id): [number, number] => [id, followWeight]), ...fallenWith(facts, target).map((id): [number, number] => [id, targetWeight])])
			const name = `${target.enemy.id}:${signatureOf(finisher.combo)}:${pv.variantIdx}:0>${other.enemy.id}:${signatureOf(combo)}`
			let group = shotGroups.get(name)
			if (group === undefined) { shotGroups.set(name, group = newGroup(name, pv, a)); group.follows = [] }
			const ordered = orderTarget !== null && orderTarget === target.enemy.id ? { ordered: first - (facts.regaining ? eatenOf(target, first) : 0) } : {}
			const hit = other.support === true ? 0 : other.life
			// Crédit d'équipe (fiche 185, comme `stepOf`) : les cibles tuées à coup sûr (les deux dans le monde tué) et leurs invocations.
			const both = env.team === undefined || ending ? NO_IDS : [...fallenWith(facts, target), ...fallenWith(facts, other)]
			const spared = both.length === 0 ? 0 : sparedOf(env, state.enemies, k, followSure ? both : fallenWith(facts, target), weights)
			const winSpared = odds === null || both.length === 0 ? 0
				: sparedOf(env, state.enemies, k, both, targetWeight === 1 ? undefined : new Map(fallenWith(facts, target).map((id) => [id, targetWeight])))
			found = {
				combo: finisher.combo, net: finisher.net, group, damage: first * targetWeight + second * followWeight, won: followSure && last, kills: true, finishes: true,
				killed: killBaseOf(env, facts, target, first - (target.regained ?? 0)) * targetWeight +
					(blow.before >= other.life && odds === null ? killBaseOf(env, facts, other, second - (other.regained ?? 0), target) * followWeight : 0),
				followSure, regained: facts.regaining ? eatenOf(target, first) * targetWeight + eatenOf(other, second) * followWeight : 0,
				heal: Math.min(missing, stealOf(finished, target, pv.wisdom) + stealOf(blow, other, pv.wisdom) +
					ownHealOf(env, finisher.combo, pv.stats.critical) + ownHealOf(env, combo, pv.stats.critical)),
				follow: { target: other, enemyIdx: b, combo, net, query: followQuery }, ...ordered, ...(spared > 0 ? { spared } : {}),
				...(odds === null ? {} : {
					win: {
						chance: odds.chance, damage: first * targetWeight + hit,
						regained: facts.regaining ? eatenOf(target, first) * targetWeight + eatenOf(other, hit) : 0, ...ordered, last,
						killed: killBaseOf(env, facts, target, first - (facts.regaining ? eatenOf(target, first) : 0)) * targetWeight +
							killBaseOf(env, facts, other, hit - (facts.regaining ? eatenOf(other, hit) : 0), target),
						...(winSpared > 0 ? { spared: winSpared } : {})
					}
				})
			}
		}
		finisher.follows.set(slot, found)
		return found
	}
	return { followOf, reread }
}
