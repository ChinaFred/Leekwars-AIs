// @version:5.8
// file version: 3
import { STANDOFF_NEVER_EXPOSED } from "./BookStandoff.js"
import { type CombatTable, type Combo, EMPTY_COMBO, shapeOf } from "./CombatBook.js"
import type { Shield } from "./BookDamage.js"
import { selfGainOf } from "./BookItem.js"
import { KILL_MARGIN } from "./TacticalScore.js"
import { isAllySummon } from "../../Team/TeamRoles.js"
import type {
	AllyAid, BeamEnv, ClassRead, Finisher, FollowQuery, FollowUp, Group, Pending, Plan, PreparedVariant, Reread, SimEnemy, SimState, TurnStep, ZoneCell
} from "./BeamTypes.js"
import {
	blowOf, castsAny, deathOf, eatenOf, factsOf, fallenWith, freedGain, healCut, hurtHealer, nearestAlive, shieldedExposure, signatureOf, stateDanger,
	stealOf, targetOf, unhealedOf, wins, withFreed, withoutFallen
} from "./BeamFacts.js"
import { canCastFrom, progressOf, walkOf } from "./BeamWalk.js"
import { allyAidsOf, boostVariants, prepareVariants } from "./BeamVariants.js"
import { type CellTerms, type CellView, bodiesOf, hurtsMe, stepOf } from "./BeamStep.js"
import { betterStep, insertTop, rankOrder } from "./BeamRank.js"
import { refineGroups } from "./BeamRefine.js"

/** Étapes candidates d'un tour simulé du faisceau (`expandTurn`) : lecture de la table par case, cible et variante de boost. */

const NO_READ: ClassRead = { combo: EMPTY_COMBO, net: 0, group: null, damage: 0, won: false, kills: false, finishes: false, before: 0, regained: 0, heal: 0 }

/**
 * Étapes candidates du tour simulé `k` depuis `state`, ajoutées à `sink` : un candidat par (case atteignable, cible, variante de
 * boost) dont la table donne un tir, et un sans tir par (case, variante) contre l'ennemi le plus proche. La table est lue une fois
 * par (variante, cible, classe de case : distance, ligne de vue, forme), au premier besoin, pas une fois par case. Un tir qui achève sa
 * cible sans gagner (`ClassRead.finishes`) ajoute un candidat « achever puis entamer » par autre ennemi touché (`followOf`, mémoïsé
 * par classe de case des deux ennemis), en concurrence avec le tir ordinaire (tout sur la cible) : le score tranche. Pas de suite
 * avec un soutien d'allié (tour 1). Aucun ennemi achevable : aucune lecture de plus.
 *
 * Tour 0 (ou sans `keep`) : chaque candidat est construit en étape dès sa lecture ; une coupure du budget laisse `sink` rempli
 * d'étapes COMPLÈTES (diagnostic `env.trace.candidates`, pénalité de fuite `penalizeFleeNoShot` qui décale le score d'une partie des
 * candidats sans tir, tour 1 coupé gardé).
 *
 * Tours simulés (`k` > 0, `keep` = largeur du faisceau) : chaque candidat est noté en scalaires (même calcul que `stepOf` sans soin
 * ni bouclier lancé ; sans tir, une note par case, car l'objectif ne lit ni `tpSpent` ni `boostsCast`, laissés à 0) et seuls ceux que `selectTop`
 * ou le raffinement peuvent lire sont construits, à leur rang d'arrivée dans `sink` : les `keep` meilleurs (la 2e passe de
 * `selectTop` ne prend que les premiers), le meilleur des `keep` meilleurs groupes (la 1re passe ne prend qu'un meilleur de groupe)
 * et le meilleur des groupes raffinés. Les candidats ont des clés distinctes : le résultat de `selectTop` est identique (tri stable).
 * Une coupure abandonne le nœud en cours (`runBeam` ne garde que les parents complets) : rien n'est construit. Le budget compte tous
 * les candidats, construits ou non.
 */
export function expandTurn(env: BeamEnv, state: SimState, k: number, sink: TurnStep[], keep?: number): void {
	const { catalog, budget } = env
	const book = catalog.book
	if (!state.enemies.some((enemy) => enemy.life > 0)) return
	const variants = boostVariants(env, state, k)
	// Une seule zone, à PM + meilleur gain : une variante sans boost de PM en ignore les cases au-delà de ses PM (le coût est celui du trajet).
	const zone = env.zone(state, k, state.mp + Math.max(...variants.map((variant) => variant.mpGain)))
	const ready = (item: { readonly ref?: unknown }): boolean => state.cooldowns[catalog.chipIndex.get(item.ref as Chip)!] === 0
	const mask = book.maskOf(ready)
	// Items d'éclaboussure de puces prêtes : ajoutés au masque couple (case, ennemi) par couple, quand la géométrie le permet (`env.aim`).
	const readySplash = book.splashMaskOf(ready)
	const alive = state.enemies.filter((enemy) => enemy.life > 0)
	const facts = factsOf(env, state)
	// PV manquants au début du tour : plafond du vol de vie des lectures (`ClassRead.heal`) ; crédité, au plus `unhealed` (fiche 130, `stepOf`).
	const missing = Math.max(0, env.me.maxLife - state.life)
	const creditable = unhealedOf(env, state)
	const startNearest = nearestAlive(state.enemies, state.cell)!
	// Progrès de chaque case : pas de marche gagnés vers les zones de l'état, pesés par leur valeur (`walkOf`, `progressOf`).
	const walk = walkOf(env, state, k)
	const shieldOf = (enemy: SimEnemy): Shield => targetOf(env, state, enemy, k)
	const prepared = prepareVariants(env, state, k, variants, alive, startNearest, mask, shieldOf)
	const query = { distance: 0, los: false, shape: 0, tp: 0, mask, held: state.held }
	// Famille d'un item, à l'indice de l'arme ou de la puce : un item d'éclaboussure partage les lancers de sa puce.
	const rootOf = (index: number): number => book.items[index]!.splash?.of ?? index
	// Table de la suite sur l'ennemi `b` : elle est jouée après le combo `combo` sur la cible, dont les tirs d'arme à bonus posent de la
	// force sur moi (`selfGainOf`) ; sans bonus, la table de la variante. Mémoïsée par (variante, ennemi, force posée).
	const boostedFollow = new Map<string, { readonly table: CombatTable; readonly netFactor: number }>()
	const followResolved = (pv: PreparedVariant, b: number, combo: Combo): { readonly table: CombatTable; readonly netFactor: number } => {
		const gain = book.selfBoosted ? selfGainOf(book.items, combo.items) : 0
		if (gain === 0) return pv.resolved[b]!
		const key = `${pv.variantIdx}:${b}:${gain}`
		let found = boostedFollow.get(key)
		if (found === undefined) {
			boostedFollow.set(key, found = book.resolveBoost(pv.stats, [...pv.boosts, { stat: "strength", value: gain, turns: 1 }], 0, shieldOf(alive[b]!)))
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
			const resolved = followResolved(prepared[plan.variantIdx]!, follow.enemyIdx, plan.combo)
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
	// Nom du groupe : une chaîne par (variante, cible, combo), pas par candidat (les combos d'une table sont des objets stables).
	const groupNames: Array<Map<Combo, string>> = []
	const shotGroup = (variantIdx: number, enemyIdx: number, combo: Combo): string => {
		const slot = variantIdx * alive.length + enemyIdx
		let names = groupNames[slot]
		if (names === undefined) groupNames[slot] = names = new Map()
		let name = names.get(combo)
		if (name === undefined) names.set(combo, name = `${alive[enemyIdx]!.enemy.id}:${signatureOf(combo)}:${variantIdx}:0`)
		return name
	}
	const idleGroup = prepared.map((entry) => `-::${entry.variantIdx}:0`)
	// Groupes dans l'ordre de première apparition : il départage le classement des groupes, donc l'ordre des étapes de repli et de soin.
	const groups: Group[] = []
	const shotGroups = new Map<string, Group>()
	const idleGroups: Array<Group | undefined> = new Array(prepared.length)
	const newGroup = (name: string, pv: PreparedVariant, enemyIdx: number): Group => {
		const group: Group = { name, pv, enemyIdx, cells: [], costs: [], combos: [], stay: null, best: null }
		groups.push(group)
		return group
	}
	// Lecture par (variante, cible, classe de case), au premier besoin : une ligne de table se construit à sa première lecture, le
	// travail compté reste celui d'une lecture par case. Le groupe d'un tir naît avec son premier candidat.
	const classCount = (book.maxDistance + 1) * 6
	const reads = new Map<number, Array<ClassRead | undefined>>()
	const readClass = (pv: PreparedVariant, enemyIdx: number, distance: number, los: boolean, shape: number, splash: number): ClassRead => {
		query.distance = distance; query.los = los; query.shape = shape; query.tp = pv.variant.tp; query.mask = mask | splash
		const resolved = pv.resolved[enemyIdx]!
		const combo = resolved.table.read(query)
		return readOf(pv, enemyIdx, combo, combo.total * resolved.netFactor)
	}
	/** Issue d'un combo sur la cible `enemyIdx` (variante `pv`), comme `stepOf` : groupe, dégâts plafonnés, victoire, mise à mort, vol de vie. */
	const readOf = (pv: PreparedVariant, enemyIdx: number, combo: Combo, net: number): ClassRead => {
		if (combo.items.length === 0) return { combo, net, group: null, damage: 0, won: false, kills: false, finishes: false, before: 0, regained: 0, heal: 0 }
		const name = shotGroup(pv.variantIdx, enemyIdx, combo)
		let group = shotGroups.get(name)
		if (group === undefined) shotGroups.set(name, group = newGroup(name, pv, enemyIdx))
		const target = alive[enemyIdx]!
		const blow = blowOf(target, combo, net)
		const damage = blow.damage
		const sure = blow.before >= target.life * KILL_MARGIN
		const won = sure && wins(facts, target)
		const kills = blow.before >= target.life
		const heal = Math.min(missing, stealOf(blow, target, pv.wisdom))
		const before = blow.before
		if (target.regained === undefined) return { combo, net, group, damage, won, kills, finishes: sure && !won, before, regained: 0, heal }
		// Soin ennemi simulé, mêmes calculs que `stepOf` : PV regagnés retirés d'abord sans crédit, prime sur le reste.
		const regained = eatenOf(target, damage)
		return { combo, net, group, damage, won, kills, finishes: sure && !won, before, regained, heal, ...(kills && regained > 0 ? { killed: damage - regained } : {}) }
	}
	// Items qui agissent sur moi (`BookItem.onMe`), bits dans `book.items` ; 0 sans tel item.
	const hurting = book.hurtsMe ? book.items.reduce((bits, item, i) => item.onMe === undefined ? bits : bits | (1 << i), 0) : 0
	// Items de zone qui, visés sur chaque ennemi vivant, touchent une entité amie (fiche 128, `FriendlyFire.maskAt`), bits ; 0 : aucun.
	const bodies = bodiesOf(env, state)
	const harmful: readonly number[] = bodies.length === 0 ? alive.map(() => 0)
		: alive.map((enemy) => env.friends!.fire.maskAt(env.friends!.fire.bits, enemy.cell, bodies))
	// Une lecture peut avoir des combos de rechange (tir qui me blesse ou qui touche un ami) : le candidat sans tir n'est noté qu'une fois par case.
	const sparing = hurting !== 0 || harmful.some((bits) => bits !== 0)
	/** Lecture sur l'ennemi `enemyIdx` qui me blesse (`hurtsMe`) ou dont un item de zone touche une entité amie (`harmful`). */
	const harms = (combo: Combo, enemyIdx: number): boolean => (hurting !== 0 && hurtsMe(env, combo)) || castsAny(combo, harmful[enemyIdx]!)
	/**
	 * Combos de rechange d'une lecture qui me blesse ou touche une entité amie : la table donne le plus de dégâts, le score retire ce que je
	 * m'inflige et ce que je leur inflige (et un tour où mes tirs me tuent est mortel). Sont aussi examinés : les combos qui blessent à moins de
	 * PT (combos distincts de la même ligne, `CombatTable.row`) et le meilleur combo sans ces items, à défaut sans tir. Mémoïsés sur la lecture.
	 */
	const alternativesOf = (read: ClassRead, pv: PreparedVariant, enemyIdx: number, distance: number, los: boolean, shape: number, splash: number): readonly ClassRead[] => {
		if (read.alternatives !== undefined) return read.alternatives
		const resolved = pv.resolved[enemyIdx]!
		// Combos distincts par leurs lancers (`signatureOf`) : la ligne rend un objet par nombre de PT.
		const seen = new Set<string>([signatureOf(read.combo)])
		const combos: Combo[] = []
		const row = resolved.table.row({ distance, los, shape, mask: mask | splash, held: state.held })
		for (let t = Math.min(Math.floor(pv.variant.tp), book.maxTp) - 1; row !== null && t >= 1; t--) {
			const combo = row[t]!
			if (!harms(combo, enemyIdx) || seen.has(signatureOf(combo))) continue
			seen.add(signatureOf(combo))
			combos.push(combo)
		}
		const spare = resolved.table.read({ distance, los, shape, tp: pv.variant.tp, mask: (mask | splash) & ~(hurting | harmful[enemyIdx]!), held: state.held })
		combos.push(spare)
		budget.tick(combos.length)
		return read.alternatives = combos.map((combo) => readOf(pv, enemyIdx, combo, combo.total * resolved.netFactor))
	}
	const planOf = (entry: ZoneCell, enemyIdx: number, pv: PreparedVariant, combo: Combo, net: number, allyAid?: AllyAid, follow?: FollowUp): Plan => ({
		state, k, target: combo.items.length > 0 ? alive[enemyIdx]! : null, enemyIdx, variantIdx: pv.variantIdx, shotCell: entry.cell,
		finalCell: entry.cell, beforeMp: entry.cost, afterMp: 0, combo, net, variant: pv.variant, supports: [],
		startDistance: startNearest.distance, idleCredit: pv.idle, ...(allyAid === undefined ? {} : { allyAid }), ...(follow === undefined ? {} : { follow })
	})
	// Géométrie (forme, ligne de vue, éclaboussure) de chaque ennemi vivant depuis la case courante, calculée au premier besoin : par la
	// boucle des ennemis, ou plus tôt par une suite qui vise un ennemi pas encore parcouru (mêmes appels, une fois par case et ennemi).
	const geoAt: number[] = new Array(alive.length).fill(-1)
	const shapes: number[] = new Array(alive.length)
	const sights: boolean[] = new Array(alive.length)
	const splashes: number[] = new Array(alive.length)
	const geometry = (e: number, cell: Cell, cellIdx: number, distance: number): void => {
		if (geoAt[e] === cellIdx) return
		geoAt[e] = cellIdx
		const enemy = alive[e]!
		const shape = shapeOf(cell.x - enemy.cell.x, cell.y - enemy.cell.y)
		const inRange = distance <= book.maxDistance
		let los = false
		if (inRange && book.usableAt(distance, true, shape) !== book.usableAt(distance, false, shape)) los = env.lineOfSight(cell, enemy.cell)
		shapes[e] = shape
		sights[e] = los
		// Puce de zone visée sur une case voisine de l'ennemi : la lecture de la classe dépend aussi des items d'éclaboussure permis.
		splashes[e] = readySplash === 0 || !inRange ? 0 : env.aim(cell, enemy.cell, distance, los, shape) & readySplash
	}
	// Suites (« achever puis entamer ») : une puce et ses items d'éclaboussure forment une famille, qui partage ses lancers.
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
	 * Combo le moins cher qui achève la cible de `read` (lecture qui la tue avec la marge) : le plus petit T de la même ligne mémoïsée
	 * (meilleur combo de coût ≤ T, dégâts croissants avec T : recherche dichotomique) qui la tue encore avec la marge ; `read.combo` (T =
	 * ses PT) au pire. Mêmes calculs que `readClass` et `stepOf`.
	 */
	const finisherOf = (read: ClassRead, pv: PreparedVariant, enemyIdx: number, distance: number, los: boolean, shape: number, splash: number): Finisher => {
		if (read.finisher !== undefined) return read.finisher
		const resolved = pv.resolved[enemyIdx]!
		const target = alive[enemyIdx]!
		const row = resolved.table.row({ distance, los, shape, mask: mask | splash, held: state.held })!
		// Une unité par recherche (quelques lectures de la ligne déjà construite), comme une lecture de suite (`followOf`).
		budget.tick(1)
		let low = 1
		let high = Math.min(Math.floor(pv.variant.tp), book.maxTp)
		// `high` tue toujours (la lecture `read` le fait) : le T rendu tue, le plus petit si les dégâts avant son tour croissent avec T.
		while (low < high) {
			const middle = (low + high) >> 1
			const combo = row[middle]!
			if (blowOf(target, combo, combo.total * resolved.netFactor).before >= target.life * KILL_MARGIN) high = middle
			else low = middle + 1
		}
		const combo = row[high]!
		let used = 0
		let held = state.held
		const casts: number[] = new Array(book.items.length).fill(0)
		for (const index of combo.items) {
			used |= familyOf(index)
			casts[rootOf(index)]!++
			if (book.items[index]!.isWeapon) held = index
		}
		let spent = 0
		for (const index of combo.items) if (casts[rootOf(index)]! >= book.items[rootOf(index)]!.uses) spent |= familyOf(index)
		return read.finisher = { combo, net: combo.total * resolved.netFactor, used, spent, casts, held, follows: new Map() }
	}
	/**
	 * Suite de `read` (variante `pv`, cible `a` achevée) sur l'ennemi `b` depuis la case courante : lecture de la table de `b` à sa classe
	 * de case (éclaboussure comprise), avec les PT laissés par le combo le moins cher qui achève `a` et son arme en main : lecture prudente
	 * sans ses items, puis lecture large sans ses seuls items épuisés, gardée si elle est légale et meilleure (`followCombo`). Mémoïsée
	 * par (lecture de `a`, classe de case de `b`) ; null si `b` est hors de portée, meurt avec `a` ou si rien ne le touche.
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
		const slot = (splash * alive.length + b) * classCount + (distance * 2 + (los ? 1 : 0)) * 3 + shape
		const known = finisher.follows.get(slot)
		if (known !== undefined) return known
		budget.tick(1)
		const resolved = followResolved(pv, b, finisher.combo)
		const followQuery: FollowQuery = {
			distance, los, shape, mask: (mask | splash) & ~finisher.used, wide: (mask | splash) & ~finisher.spent, held: finisher.held, casts: finisher.casts
		}
		const combo = followCombo(resolved.table, followQuery, pv.variant.tp - finisher.combo.tp, true)
		let found: ClassRead | null = null
		if (combo.items.length > 0) {
			const target = alive[a]!
			const other = alive[b]!
			const net = combo.total * resolved.netFactor
			// Mêmes calculs que `stepOf` : dégâts plafonnés par cible, prime sur les cibles tuées, PV regagnés retirés d'abord sans crédit,
			// victoire si rien d'autre ne reste (`wins`).
			const finished = blowOf(target, finisher.combo, finisher.net)
			const first = finished.damage
			const blow = blowOf(other, combo, net)
			const second = blow.damage
			const followSure = blow.before >= other.life * KILL_MARGIN
			const name = `${target.enemy.id}:${signatureOf(finisher.combo)}:${pv.variantIdx}:0>${other.enemy.id}:${signatureOf(combo)}`
			let group = shotGroups.get(name)
			if (group === undefined) { shotGroups.set(name, group = newGroup(name, pv, a)); group.follows = [] }
			found = {
				combo: finisher.combo, net: finisher.net, group, damage: first + second, won: followSure && wins(facts, target, other), kills: true, finishes: true,
				before: finished.before,
				killed: first - (target.regained ?? 0) + (blow.before >= other.life ? second - (other.regained ?? 0) : 0), followSure,
				regained: facts.regaining ? eatenOf(target, first) + eatenOf(other, second) : 0,
				heal: Math.min(missing, stealOf(finished, target, pv.wisdom) + stealOf(blow, other, pv.wisdom)),
				follow: { target: other, enemyIdx: b, combo, net, query: followQuery }
			}
		}
		finisher.follows.set(slot, found)
		return found
	}
	// Tour 1 : soutiens d'allié possibles (`allyAidsOf` : puce de soin pur prête × poireau allié blessé ; puce de boost prête × poireau
	// allié, valeur > 0), essayés à chaque case candidate d'où la puce atteint l'allié ; chacun forme ses propres groupes (repli et
	// soin/bouclier comme les autres), le score tranche. Lanceur : moi, poireau ou bulbe (un bulbe mort retire ses effets : valeur pondérée
	// par sa survie, `AllySupport.ts`).
	const allyOptions: AllyAid[] = k === 0 && env.allies !== undefined && env.allies.length > 0
		? allyAidsOf(env.catalog, env.allies, { bulb: isAllySummon(env.me) }, (chip) => state.cooldowns[env.catalog.chipIndex.get(chip)!] === 0,
			() => true)
		: []
	const allyGroups = new Map<string, Group>()
	const viewOf = (cell: Cell, danger: number, nearest: number, progress: number): CellView =>
		({ facts, danger, distance: nearest, progress, prefix: `${cell.id}:${cell.id}:` })
	const prune = keep !== undefined && keep >= 1 && k > 0
	// Tours simulés avec un soigneur dont le soin coûte des PT (`BeamEnv.healers`) : seul cas où un tir change sa part du danger (`hurtHealer`).
	const paying = k > 0 && env.healers !== undefined
	// Tours simulés : `scratch` (champs de `TurnOutcome`) et `probe` (rang) notent un candidat sans allocation ; `top` : les `keep` meilleurs.
	const scratch = {
		damage: 0, heal: 0, shield: 0, exposed: 0, rate: undefined as number | undefined, lossCap: undefined as number | undefined, kills: false, won: false, progress: 0,
		tpSpent: 0, boostsCast: 0, regained: 0, killed: undefined as number | undefined
	}
	const followScratch = {
		damage: 0, heal: 0, shield: 0, exposed: 0, rate: undefined as number | undefined, lossCap: undefined as number | undefined, kills: true, won: false, progress: 0,
		tpSpent: 0, boostsCast: 0, killed: 0, regained: 0
	}
	const probe = { score: 0, danger: 0, tpUsed: 0, beforeMp: 0, afterMp: 0, seq: 0 }
	const top: Pending[] = []
	// Candidat noté par son étape (combo qui agit sur moi, `hurtsMe` : dégâts sûrs et vulnérabilité sur moi, que la notation par la case ne
	// lit pas) : même rang que les autres, l'étape est gardée pour le raffinement.
	const noteBuilt = (step: TurnStep, read: ClassRead, group: Group, entry: ZoneCell, enemyIdx: number, nearest: number, progress: number, danger: number): void => {
		probe.score = step.score; probe.danger = step.danger; probe.tpUsed = step.tpUsed; probe.beforeMp = entry.cost; probe.seq = candidates
		const leads = group.best === null || betterStep(probe, group.best) < 0
		const ranks = top.length < keep! || rankOrder(probe, top[top.length - 1]!) < 0
		if (!leads && !ranks) return
		const pending: Pending = {
			score: step.score, danger: step.danger, cellDanger: danger, tpUsed: step.tpUsed, beforeMp: entry.cost, afterMp: 0, seq: candidates,
			entry, enemyIdx, read, nearest, progress, group, step: null, built: step
		}
		if (leads) group.best = pending
		if (ranks) insertTop(top, pending, keep!)
	}
	const relative = Math.min(100, facts.relative)
	// Boucliers actifs : exposition coup par coup (`shieldedExposure`) ; sinon le danger tel quel, sans lecture des coups.
	const shielded = facts.absolute !== 0 || relative !== 0
	const accept = facts.duel === null ? 1 : facts.duel.accept
	const limit = state.life * accept
	// Plafond de la perte attendue d'un candidat (fiche 131, `TurnOutcome.lossCap`) : mes PV de l'état plus son soin (`ClassRead.heal`), au
	// facteur de risque du duel de l'exposé jugé. Le soin est positif : une perte sous `life` n'atteint jamais le plafond.
	const life = state.life
	const riskScale = facts.duel !== null && facts.duel.riskScale !== 1 ? facts.duel.riskScale : 1
	// Limite létale relevée par le vol de vie d'une lecture (`ClassRead.heal`), comme `stepOf` : (PV + soin) × acceptation du duel.
	const lethalOf = (bare: number, healed: number): boolean => bare >= (state.life + healed) * accept ||
		(facts.duel !== null && facts.duel.accept > 1 && bare >= STANDOFF_NEVER_EXPOSED * state.life)
	const distances: number[] = new Array(alive.length)
	// Case (indice) du dernier candidat sans tir de chaque variante : un seul par case et variante, combos de rechange compris.
	const idleAt: number[] = new Array(prepared.length).fill(-1)
	// Danger de l'état de chaque case de la zone (même indice que `zone.cells`) : la boucle le calcule pour toutes, le repli le relit.
	const dangers: number[] = new Array(zone.cells.length)
	let candidates = 0
	// Sous-phases mesurées (`env.meter`) : quelques lectures d'opérations par appel, jamais par candidat. Coupure : la boucle des candidats
	// est comptée jusqu'à la coupure, le raffinement du nœud coupé ne l'est pas (le total du niveau reste exact).
	const meter = env.meter
	let mark = budget.ops()
	try {
		for (let cellIdx = 0; cellIdx < zone.cells.length; cellIdx++) {
			const entry = zone.cells[cellIdx]!
			budget.tick(1)
			const cell = entry.cell
			// Distance à chaque ennemi vivant (les suites les lisent) ; le plus proche (ennemi du candidat sans tir, recul) est le premier à
			// égalité, comme `nearestAlive`.
			let closest = 0
			for (let e = 0; e < alive.length; e++) {
				distances[e] = Math.abs(alive[e]!.cell.x - cell.x) + Math.abs(alive[e]!.cell.y - cell.y)
				if (distances[e]! < distances[closest]!) closest = e
			}
			const nearest = distances[closest]!
			const progress = progressOf(walk, cell)
			const danger = stateDanger(env, facts, cell, k)
			dangers[cellIdx] = danger
			const view = prune ? null : viewOf(cell, danger, nearest, progress)
			// Tours simulés : tour non gagné, crédit des boucliers actifs, exposition et létalité de la case ; note sans tir au premier besoin.
			let credit = 0
			let exposed = 0
			let judged = 0
			let lethal = false
			// Fraction de la perte attendue de la case (fiche 116), sans les morts de l'état : un soigneur blessé garde sa part (`hurt`). Perte
			// attendue à cette fraction (`loss`), plafonnée par mes PV de chaque candidat (fiche 131, `TurnOutcome.lossCap`).
			let rate: number | undefined
			let loss = 0
			if (prune) {
				// Borne pour la létalité (`exposed`), coups des plans retenus pour le score (`felt`), comme `stepOf`.
				const bounded = Math.min(danger, facts.absolute + danger * relative / 100)
				exposed = danger - bounded
				const hits = shielded ? shieldedExposure(env, cell, k, facts.enemies, danger, facts.dead, facts.absolute, relative, facts.healing) : null
				const felt = hits ?? exposed
				credit = hits === null ? bounded : danger - hits
				judged = facts.duel !== null && facts.duel.riskScale !== 1 ? felt * facts.duel.riskScale : felt
				lethal = exposed >= limit || (facts.duel !== null && facts.duel.accept > 1 && exposed >= STANDOFF_NEVER_EXPOSED * state.life)
				rate = env.lossRateAt === undefined ? undefined : env.lossRateAt(cell, k, facts.enemies, facts.dead)
				loss = env.objective.expectedLoss(felt, rate)
			}
			let idleScore: number | null = null
			for (let enemyIdx = 0; enemyIdx < alive.length; enemyIdx++) {
				const enemy = alive[enemyIdx]!
				budget.tick(variants.length)
				// Tours simulés, tir qui tue cet ennemi sans gagner : mêmes termes sans sa part du danger, au premier besoin (une fois par case et cible).
				let killDanger = -1
				let killCredit = 0
				let killExposed = 0
				let killJudged = 0
				let killLethal = false
				let killRate: number | undefined
				let killLoss = 0
				// Tir qui blesse sans le tuer un soigneur à PV pleins (`hurtHealer`) : mêmes termes moins ce que son soin lui prend, au premier besoin.
				let hurt: CellTerms | null = null
				const distance = distances[enemyIdx]!
				const inRange = distance <= book.maxDistance
				geometry(enemyIdx, cell, cellIdx, distance)
				const shape = shapes[enemyIdx]!
				const los = sights[enemyIdx]!
				const splash = splashes[enemyIdx]!
				let row: Array<ClassRead | undefined> | undefined
				for (const pv of prepared) {
					if (entry.cost > state.mp + pv.variant.mpGain) continue
					let read = NO_READ
					if (inRange && pv.variant.tp > 0) {
						if (row === undefined) {
							const slot = (splash * alive.length + enemyIdx) * classCount + (distance * 2 + (los ? 1 : 0)) * 3 + shape
							row = reads.get(slot)
							if (row === undefined) reads.set(slot, row = new Array(prepared.length))
						}
						read = row[pv.variantIdx] ??= readClass(pv, enemyIdx, distance, los, shape, splash)
					}
					const shot = read.group !== null
					// Sans tir : un seul candidat par case et variante, contre l'ennemi le plus proche (la cible désignée tant qu'elle vit).
					if (!shot && (enemyIdx !== closest || (sparing && idleAt[pv.variantIdx] === cellIdx))) continue
					candidates++
					const group = read.group ?? (idleGroups[pv.variantIdx] ??= newGroup(idleGroup[pv.variantIdx]!, pv, -1))
					if (!shot) { if (sparing) idleAt[pv.variantIdx] = cellIdx }
					else if (env.allowRetreat) { group.cells.push(cellIdx); group.costs.push(entry.cost); group.combos.push(read.combo) }
					// Tir qui me blesse (`hurtsMe`) ou touche une entité amie (`harmful`) : noté par son étape, et ses combos de rechange examinés (plus bas).
					const wounds = sparing && shot && harms(read.combo, enemyIdx)
					if (!prune) {
						const step = stepOf(env, planOf(entry, enemyIdx, pv, read.combo, read.net), view!, group.name)
						sink.push(step)
						if (group.stay === null || betterStep(step, group.stay) < 0) group.stay = step
						for (let h = 0; h < allyOptions.length; h++) {
							const allyAid = allyOptions[h]!
							const tp = pv.variant.tp - allyAid.cost
							// Une puce de boost lancée sur moi par cette variante ne peut pas l'être aussi sur l'allié.
							if (tp < 0 || pv.variant.boosts.some((boost) => boost.chip === allyAid.chip) ||
								!canCastFrom(env, allyAid.chip, cell, allyAid.ally.cell)) continue
							budget.tick(1)
							// Le soin passe d'abord : le combo est relu avec les PT qui restent.
							let combo = read.combo
							let net = read.net
							if (shot && combo.tp > tp) {
								query.distance = distance; query.los = los; query.shape = shape; query.tp = tp; query.mask = mask | splash
								const resolved = pv.resolved[enemyIdx]!
								combo = resolved.table.read(query)
								net = combo.total * resolved.netFactor
							}
							const shoots = combo.items.length > 0
							if (!shoots && enemyIdx !== closest) continue
							const name = `${shoots ? shotGroup(pv.variantIdx, enemyIdx, combo) : idleGroup[pv.variantIdx]!}:h${h}`
							let healGroup = allyGroups.get(name)
							if (healGroup === undefined) {
								allyGroups.set(name, healGroup = newGroup(name, pv, shoots ? enemyIdx : -1))
								healGroup.allyAid = allyAid
							}
							if (shoots && env.allowRetreat) { healGroup.cells.push(cellIdx); healGroup.costs.push(entry.cost); healGroup.combos.push(combo) }
							const healed = stepOf(env, planOf(entry, enemyIdx, pv, combo, net, allyAid), view!, name)
							sink.push(healed)
							if (healGroup.stay === null || betterStep(healed, healGroup.stay) < 0) healGroup.stay = healed
						}
					} else if (wounds) {
						noteBuilt(stepOf(env, planOf(entry, enemyIdx, pv, read.combo, read.net), viewOf(cell, danger, nearest, progress), group.name),
							read, group, entry, enemyIdx, nearest, progress, danger)
					} else {
						// Même calcul que `stepOf` sans soin ni bouclier lancé : tir (issue de la classe) ou sans tir (une note par case).
						const tpUsed = read.combo.tp + pv.variant.cost
						const finishes = read.finishes
						if (finishes && killDanger < 0) {
							killDanger = withFreed(env, facts, withoutFallen(env, facts, danger, cell, k, enemy), cell, k, fallenWith(facts, enemy))
							const bounded = Math.min(killDanger, facts.absolute + killDanger * relative / 100)
							killExposed = killDanger - bounded
							const hits = shielded
								? shieldedExposure(env, cell, k, facts.enemies, killDanger, [...facts.dead, ...fallenWith(facts, enemy)], facts.absolute, relative, facts.healing) : null
							const felt = hits ?? killExposed
							killCredit = hits === null ? bounded : killDanger - hits
							killJudged = facts.duel !== null && facts.duel.riskScale !== 1 ? felt * facts.duel.riskScale : felt
							killLethal = killExposed >= limit || (facts.duel !== null && facts.duel.accept > 1 && killExposed >= STANDOFF_NEVER_EXPOSED * state.life)
							killRate = env.lossRateAt === undefined ? undefined : env.lossRateAt(cell, k, facts.enemies, [...facts.dead, ...fallenWith(facts, enemy)])
							killLoss = env.objective.expectedLoss(felt, killRate)
						}
						// Termes du candidat : ceux de la case ; sans la part de la cible qu'il tue (`kill*`) ; ou moins ce que son soin prend à un
						// soigneur à PV pleins qu'il blesse sans le tuer (`hurtHealer`, `hurt`, une fois par case et cible). Sur ce danger, comme
						// `stepOf` : crédit et exposé jugé coup par coup sous mes boucliers (`shieldedExposure`), létalité sur la borne (`cellExposed`).
						let rankDanger = danger
						let cellCredit = credit
						let cellExposed = exposed
						let cellJudged = judged
						let cellLethal = lethal
						let cellRate = rate
						let cellLoss = loss
						if (finishes) {
							rankDanger = killDanger; cellCredit = killCredit; cellExposed = killExposed; cellJudged = killJudged; cellLethal = killLethal; cellRate = killRate
							cellLoss = killLoss
						} else if (paying && shot && !read.won && hurtHealer(env, facts, enemy, enemy.life - read.before, k)) {
							if (hurt === null) {
								const hurtDanger = Math.max(0, danger - healCut(env, cell, enemy.enemy.id, k, facts.enemies))
								const bounded = Math.min(hurtDanger, facts.absolute + hurtDanger * relative / 100)
								const hurtExposed = hurtDanger - bounded
								const hits = shielded
									? shieldedExposure(env, cell, k, facts.enemies, hurtDanger, facts.dead, facts.absolute, relative, [...facts.healing, enemy.enemy.id]) : null
								const felt = hits ?? hurtExposed
								hurt = {
									danger: hurtDanger, credit: hits === null ? bounded : hurtDanger - hits, exposed: hurtExposed,
									judged: facts.duel !== null && facts.duel.riskScale !== 1 ? felt * facts.duel.riskScale : felt,
									lethal: hurtExposed >= limit || (facts.duel !== null && facts.duel.accept > 1 && hurtExposed >= STANDOFF_NEVER_EXPOSED * state.life),
									loss: env.objective.expectedLoss(felt, rate)
								}
							}
							rankDanger = hurt.danger; cellCredit = hurt.credit; cellExposed = hurt.exposed; cellJudged = hurt.judged; cellLethal = hurt.lethal
							cellLoss = hurt.loss
						}
						const heal = read.heal
						const atLethal = !read.won && (heal > 0 ? lethalOf(cellExposed, heal) : cellLethal)
						let score: number
						if (shot || idleScore === null) {
							scratch.damage = read.damage
							scratch.heal = Math.min(heal, creditable)
							scratch.shield = read.won ? 0 : cellCredit
							scratch.exposed = read.won ? 0 : cellJudged
							scratch.rate = cellRate
							scratch.lossCap = cellLoss > life && cellLoss > life + heal ? (life + heal) * riskScale : undefined
							scratch.kills = read.kills
							scratch.won = read.won
							scratch.progress = progress
							if (facts.regaining) { scratch.regained = read.regained; scratch.killed = read.killed }
							score = env.objective.score(scratch) - (atLethal ? deathOf(env, state, cellExposed - (state.life + heal) * accept) : 0)
							if (!shot) idleScore = score
						} else score = idleScore
						probe.score = score; probe.danger = rankDanger; probe.tpUsed = tpUsed; probe.beforeMp = entry.cost; probe.seq = candidates
						const leads = group.best === null || betterStep(probe, group.best) < 0
						const ranks = top.length < keep! || rankOrder(probe, top[top.length - 1]!) < 0
						if (leads || ranks) {
							const pending: Pending = {
								score, danger: rankDanger, cellDanger: danger, tpUsed, beforeMp: entry.cost, afterMp: 0, seq: candidates, entry, enemyIdx,
								read, nearest, progress, group, step: null
							}
							if (leads) group.best = pending
							if (ranks) insertTop(top, pending, keep!)
						}
					}
					// Tir qui me blesse ou touche un ami : ses combos de rechange (`alternativesOf`), chacun noté par son étape, comme un candidat de la case.
					if (wounds) {
						for (const alt of alternativesOf(read, pv, enemyIdx, distance, los, shape, splash)) {
							const fires = alt.group !== null
							if (!fires && idleAt[pv.variantIdx] === cellIdx) continue
							candidates++
							const altGroup = alt.group ?? (idleGroups[pv.variantIdx] ??= newGroup(idleGroup[pv.variantIdx]!, pv, -1))
							if (!fires) idleAt[pv.variantIdx] = cellIdx
							if (fires && env.allowRetreat) { altGroup.cells.push(cellIdx); altGroup.costs.push(entry.cost); altGroup.combos.push(alt.combo) }
							const step = stepOf(env, planOf(entry, enemyIdx, pv, alt.combo, alt.net), view ?? viewOf(cell, danger, nearest, progress), altGroup.name)
							if (prune) noteBuilt(step, alt, altGroup, entry, enemyIdx, nearest, progress, danger)
							else {
								sink.push(step)
								if (altGroup.stay === null || betterStep(step, altGroup.stay) < 0) altGroup.stay = step
							}
						}
					}
					// Suites (« achever puis entamer ») : le tir achève sa cible sans gagner ; chaque autre ennemi vivant reçoit les PT laissés par
					// le combo le moins cher qui l'achève, depuis la même case. Un candidat de plus par ennemi touché, noté par le même score.
					if (!read.finishes) continue
					for (let other = 0; other < alive.length; other++) {
						if (other === enemyIdx) continue
						const followRead = followOf(read, pv, enemyIdx, other, cell, cellIdx, distance, los, shape, splash)
						if (followRead === null) continue
						candidates++
						const followGroup = followRead.group!
						const follow = followRead.follow!
						if (env.allowRetreat) {
							followGroup.cells.push(cellIdx); followGroup.costs.push(entry.cost); followGroup.combos.push(followRead.combo); followGroup.follows!.push(follow)
						}
						if (!prune) {
							const step = stepOf(env, planOf(entry, enemyIdx, pv, followRead.combo, followRead.net, undefined, follow), view!, followGroup.name)
							sink.push(step)
							if (followGroup.stay === null || betterStep(step, followGroup.stay) < 0) followGroup.stay = step
							continue
						}
						if (sparing && (harms(followRead.combo, enemyIdx) || harms(follow.combo, other))) {
							noteBuilt(stepOf(env, planOf(entry, enemyIdx, pv, followRead.combo, followRead.net, undefined, follow), viewOf(cell, danger, nearest, progress),
								followGroup.name), followRead, followGroup, entry, enemyIdx, nearest, progress, danger)
							continue
						}
						// Même calcul que `stepOf` : sans la part de la cible achevée (`killDanger`, déjà lu par le tir ordinaire) ni, tuée avec la
						// marge, celle de la cible de la suite ; tour gagné : aucune part retirée, rien d'exposé.
						const tpUsed = followRead.combo.tp + follow.combo.tp + pv.variant.cost
						const won = followRead.won
						// Corps de la cible de la suite aussi retiré (fiche 210) : relecture sans les deux, moins celle sans la cible seule (dans `killDanger`).
						let rankDanger = won ? danger : !followRead.followSure ? killDanger : Math.max(0,
							withoutFallen(env, facts, killDanger, cell, k, follow.target, enemy) +
							freedGain(env, cell, k, [...facts.dead, ...fallenWith(facts, enemy), ...fallenWith(facts, follow.target)], facts.enemies) -
							freedGain(env, cell, k, [...facts.dead, ...fallenWith(facts, enemy)], facts.enemies))
						// Cible de la suite blessée sans être tuée : un soigneur à PV pleins se soignera (`hurtHealer`), même calcul que `stepOf`.
						let payers = facts.healing
						if (paying && !won) {
							const hit = follow.target
							if (hurtHealer(env, facts, hit, hit.life - blowOf(hit, follow.combo, follow.net).before, k)) {
								rankDanger = Math.max(0, rankDanger - healCut(env, cell, hit.enemy.id, k, facts.enemies))
								payers = [...payers, hit.enemy.id]
							}
						}
						// Sur ce danger, comme `stepOf` : mes boucliers coup par coup pour le score, la borne pour la létalité.
						const bounded = Math.min(rankDanger, facts.absolute + rankDanger * relative / 100)
						const bare = won ? 0 : rankDanger - bounded
						const hits = won || !shielded ? null : shieldedExposure(env, cell, k, facts.enemies, rankDanger,
							[...facts.dead, ...fallenWith(facts, enemy), ...(followRead.followSure ? fallenWith(facts, follow.target) : [])], facts.absolute, relative, payers)
						const felt = hits ?? bare
						const shield = hits === null ? bounded : rankDanger - hits
						const heal = followRead.heal
						const atLethal = !won && lethalOf(bare, heal)
						followScratch.damage = followRead.damage
						followScratch.heal = Math.min(heal, creditable)
						followScratch.shield = won ? 0 : shield
						followScratch.exposed = facts.duel !== null && facts.duel.riskScale !== 1 ? felt * facts.duel.riskScale : felt
						followScratch.rate = won || env.lossRateAt === undefined ? undefined : env.lossRateAt(cell, k, facts.enemies,
							[...facts.dead, ...fallenWith(facts, enemy), ...(followRead.followSure ? fallenWith(facts, follow.target) : [])])
						const followLoss = env.objective.expectedLoss(felt, followScratch.rate)
						followScratch.lossCap = followLoss > life && followLoss > life + heal ? (life + heal) * riskScale : undefined
						followScratch.won = won
						followScratch.progress = progress
						followScratch.killed = followRead.killed!
						if (facts.regaining) followScratch.regained = followRead.regained
						const score = env.objective.score(followScratch) - (atLethal ? deathOf(env, state, bare - (state.life + heal) * accept) : 0)
						probe.score = score; probe.danger = rankDanger; probe.tpUsed = tpUsed; probe.beforeMp = entry.cost; probe.seq = candidates
						const leads = followGroup.best === null || betterStep(probe, followGroup.best) < 0
						const ranks = top.length < keep! || rankOrder(probe, top[top.length - 1]!) < 0
						if (!leads && !ranks) continue
						const pending: Pending = {
							score, danger: rankDanger, cellDanger: danger, tpUsed, beforeMp: entry.cost, afterMp: 0, seq: candidates, entry, enemyIdx,
							read: followRead, nearest, progress, group: followGroup, step: null
						}
						if (leads) followGroup.best = pending
						if (ranks) insertTop(top, pending, keep!)
					}
				}
			}
		}
	} finally {
		const now = budget.ops()
		meter.candidates += now - mark
		mark = now
	}
	budget.tick(candidates) // regroupement et tri des candidats
	if (env.trace !== undefined && k === 0) env.trace.candidates = sink
	refineGroups(env, state, k, sink, keep, prune, groups, top, zone, dangers, facts, planOf, viewOf, reread, mark)
}
