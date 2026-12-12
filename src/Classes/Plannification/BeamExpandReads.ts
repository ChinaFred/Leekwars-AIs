// @version:5.8
// file version: 13
import type { BookBudget } from "./BookBudget.js"
import type { Catalog, LeapItem } from "./BookCatalog.js"
import type { Shield } from "./BookDamage.js"
import type { Combo, CombatBook } from "./CombatBook.js"
import { type AllyAid, type ClassRead, type FollowUp, type Group, type Plan, type PreparedVariant, type ReadWin, type SimEnemy, type SimState, type ZoneCell,
	missedLoss } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import {
	type StateFacts, blowOf, castsAny, critHealOf, eatenOf, factsOf, fallenWith, maxLifeOf, nearestAlive, signatureOf, stealOf, targetOf, unhealedOf, wins
} from "./BeamFacts.js"
import { walkOf } from "./BeamWalk.js"
import { NOT_SURE, killBaseOf, killOdds, missedWeight, stepOddsOf, sureInWorld, sureKill } from "./BeamKill.js"
import { boostVariants, prepareVariants } from "./BeamVariants.js"
import { sparedOf } from "./BeamTeam.js"
import { bodiesOf, hurtsMe } from "./BeamStep.js"
import { otherCells } from "./BookZoneSum.js"
import { releaseVariants } from "./BeamRelease.js"
import { boostsOn } from "./BookSupportBulbs.js"
import { aimedLists } from "./BeamAimedBoost.js"

/**
 * Base d'un tour simulé (`expandTurn`, lignes sorties de lui par la fiche 182) : variantes de boost, zone (sauts compris), masque des items prêts,
 * ennemis vivants, faits de l'état, marche, variantes préparées et réductions d'effets du tour joué (fiche 152).
 */
export function expandBasis(env: BeamEnv, state: SimState, k: number, catalog: Catalog, book: CombatBook) {
	const variants = boostVariants(env, state, k)
	// Une seule zone, à PM + meilleur gain : une variante sans boost de PM en ignore les cases au-delà de ses PM (le coût est celui du trajet).
	let zone = env.zone(state, k, state.mp + Math.max(...variants.map((variant) => variant.mpGain)))
	// Sauts des variantes (fiche 144) : la zone reçoit les cases que chacun atteint (`ZoneCell.leap`), lues par ses seules variantes.
	const leaping = variants.some((variant) => variant.leap !== undefined)
	for (const leap of leaping ? new Set(variants.flatMap((variant) => variant.leap === undefined ? [] : [variant.leap])) : []) {
		const merged = env.leapZone?.(state, k, zone, leap) ?? null
		if (merged !== null) zone = merged
	}
	const ready = (item: { readonly ref?: unknown }): boolean => state.cooldowns[catalog.chipIndex.get(item.ref as Chip)!] === 0
	const mask = book.maskOf(ready)
	// Items d'éclaboussure de puces prêtes : ajoutés au masque couple (case, ennemi) par couple, quand la géométrie le permet (`env.aim`).
	const readySplash = book.splashMaskOf(ready)
	const alive = state.enemies.filter((enemy) => enemy.life > 0)
	const facts = factsOf(env, state)
	// PV manquants au début du tour : plafond du vol de vie des lectures (`ClassRead.heal`) ; crédité, au plus `unhealed` (fiche 130, `stepOf`).
	const missing = Math.max(0, maxLifeOf(env, state) - state.life)
	const creditable = unhealedOf(env, state)
	const startNearest = nearestAlive(state.enemies, state.cell)!
	// Progrès de chaque case : pas de marche gagnés vers les zones de l'état, pesés par leur valeur (`walkOf`, `progressOf`).
	const walk = walkOf(env, state, k)
	const shieldOf = (enemy: SimEnemy, gone?: number): Shield => targetOf(env, state, enemy, k, gone)
	const prepared = prepareVariants(env, state, k, variants, alive, startNearest, mask, shieldOf)
	// Fiche 152 : réduction d'effets du tour joué, une variante par ennemi qui porte de quoi réduire (`BeamRelease.ts`), lue aux cases sans saut
	// dans sa propre boucle (sans elle, la boucle des candidats ne paie rien de plus), avec une place de plus au faisceau (`keep`).
	const releases = releaseVariants(env, state, k, alive, prepared[0]!, shieldOf, prepared.length)
	const freeing = releases.length > 0
	return {
		variants, zone, leaping, mask, readySplash, alive, facts, missing, creditable, startNearest, walk, shieldOf, prepared, releases, freeing
	}
}

/**
 * Lectures d'un tour simulé (`expandTurn`, lignes sorties de lui par la fiche 182) : table par (variante, cible, classe de case), groupes,
 * items qui me blessent, touchent une entité amie ou entravent, somme de zone (fiche 145), combos de rechange et plan d'un candidat.
 */
export function expandReaders(
	env: BeamEnv, state: SimState, k: number, book: CombatBook, budget: BookBudget, alive: SimEnemy[], prepared: PreparedVariant[], leaping: boolean,
	freeing: boolean, mask: number, facts: StateFacts, missing: number, startNearest: { enemy: SimEnemy; distance: number }
) {
	// Fiche 144 : une case atteinte par un saut n'est lue que par les variantes de ce saut, une case de marche par celles sans saut.
	const plainPrepared = leaping || freeing ? prepared.filter((pv) => pv.variant.leap === undefined && pv.variant.release === undefined) : prepared
	const leapPrepared = new Map<LeapItem, PreparedVariant[]>()
	if (leaping) {
		for (const pv of prepared) {
			const leap = pv.variant.leap
			if (leap === undefined) continue
			const list = leapPrepared.get(leap)
			if (list === undefined) leapPrepared.set(leap, [pv])
			else list.push(pv)
		}
	}
	// Fiche 200 : variantes à boost visé de PT, lues aux seules cases d'où il donne leur gain (`aimedLists`) ; null (les deux) : aucune (sans
	// boost visé, rien n'est lu).
	const aimPlain = env.catalog.aimed.length === 0 ? null : aimedLists(plainPrepared)
	let aimLeap: Map<LeapItem, NonNullable<ReturnType<typeof aimedLists>>> | null = null
	if (env.catalog.aimed.length > 0) {
		for (const [leap, list] of leapPrepared) {
			const lists = aimedLists(list)
			if (lists !== null) (aimLeap ??= new Map()).set(leap, lists)
		}
	}
	const query = { distance: 0, los: false, shape: 0, tp: 0, mask, held: state.held }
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
	// Ordre de tir du tour joué (fiche 308, `BeamEnv.order`) : cible désignée, dont les dégâts hors PV regagnés sont crédités (`ClassRead.ordered`).
	const orderTarget = k === 0 && env.order !== undefined && env.order.kind === "attack" ? env.order.target : null
	// Mon dernier tour (fiche 156) : pas de mise à mort au jet incertain, `endScore` lit sa propre chance (`stepOf`).
	const ending = env.end !== undefined && k === env.end.last
	// Une mise à mort sûre l'est dans le monde lu (fiche 188, `BeamKill.sureInWorld`) : au tour joué et à mon dernier tour.
	const world = sureInWorld(env, k)
	/** Issue d'un combo sur la cible `enemyIdx` (variante `pv`), comme `stepOf` : groupe, dégâts plafonnés, victoire, mise à mort, vol de vie. */
	const readOf = (pv: PreparedVariant, enemyIdx: number, combo: Combo, net: number): ClassRead => {
		if (combo.items.length === 0) return { combo, net, group: null, damage: 0, won: false, kills: false, finishes: false, regained: 0, heal: 0 }
		const name = shotGroup(pv.variantIdx, enemyIdx, combo)
		let group = shotGroups.get(name)
		if (group === undefined) shotGroups.set(name, group = newGroup(name, pv, enemyIdx))
		const target = alive[enemyIdx]!
		const blow = blowOf(target, combo, net)
		// Fiche 188 (comme `stepOf`) : aux tours simulés, une mise à mort sûre vaut c_k (`stepOddsOf`) : monde raté lu, monde tué dans `win` ;
		// le combo qui la tue au jet minimal ouvre encore les suites (`finishes`).
		const rolled = sureKill(env, state, k, pv.variant, combo, target, blow.before) !== NOT_SURE
		const sure = rolled && world
		const last = wins(facts, target)
		const won = sure && last
		// Mise à mort au jet incertain (fiche 119 ; fiche 185 : dernier ennemi ou non ; comme `stepOf`) : lecture du monde raté, monde tué dans `win`.
		// Chance mémoïsée par (état, variante, cible, combo) (`BeamKill.killOdds`) : ni ma case ni la classe lue n'y entrent.
		const rollOdds = rolled || ending ? null : killOdds(env, state, k, pv.variant, combo, target, blow.before)
		const odds = world ? rollOdds : stepOddsOf(k, rolled, rollOdds, target)
		// PV retirés (`hit`) ; crédités à la chance de vie de la cible, au monde raté à sa chance d'y vivre (fiche 190, comme `stepOf`).
		const hit = odds === null ? blow.damage : target.support === true ? 0 : missedLoss(odds.chance, odds.missed, target)
		const weight = !facts.living ? 1 : odds === null ? target.alive ?? 1 : missedWeight(target, odds.chance)
		const damage = hit * weight
		const kills = blow.before >= target.life && odds === null
		const heal = Math.min(missing, stealOf(blow, target, pv.wisdom) + critHealOf(env, combo, pv.stats.critical))
		const ordered = orderTarget !== null && orderTarget === target.enemy.id
		// Crédit d'équipe (fiche 185, comme `stepOf`) : la cible et ses invocations, tuées à coup sûr ou dans le monde tué.
		const spared = env.team === undefined || ending || (!sure && odds === null) ? 0 : sparedOf(env, state.enemies, k, fallenWith(facts, target))
		const winOf = (regaining: boolean): ReadWin | undefined => {
			if (odds === null) return undefined
			const hit = target.support === true ? 0 : target.life
			const regained = regaining ? eatenOf(target, hit) : 0
			return {
				chance: odds.chance, damage: hit, regained, killed: killBaseOf(env, facts, target, hit - regained),
				...(ordered ? { ordered: hit - (facts.regaining ? regained : 0) } : {}), last, ...(spared > 0 ? { spared } : {})
			}
		}
		const sureSpared = sure && spared > 0 ? { spared: spared * weight } : {}
		// Base de la prime des cibles tuées (fiche 193, `killBaseOf`, comme `stepOf`).
		if (target.regained === undefined) {
			const win = winOf(false)
			return {
				combo, net, group, damage, won, kills, finishes: rolled && !last, regained: 0, heal, ...(kills ? { killed: killBaseOf(env, facts, target, hit) * weight } : {}),
				...(ordered ? { ordered: damage } : {}), ...(win === undefined ? {} : { win }), ...sureSpared
			}
		}
		// Soin ennemi simulé, mêmes calculs que `stepOf` : PV regagnés retirés d'abord sans crédit, prime sur le reste.
		const eaten = eatenOf(target, hit)
		const regained = eaten * weight
		const win = winOf(true)
		return {
			combo, net, group, damage, won, kills, finishes: rolled && !last, regained, heal, ...(kills ? { killed: killBaseOf(env, facts, target, hit - eaten) * weight } : {}),
			...(ordered ? { ordered: damage - (facts.regaining ? regained : 0) } : {}), ...(win === undefined ? {} : { win }), ...sureSpared
		}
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
	// Items qui entravent leur cible (fiche 143, `BookItem.shackles`) : le danger de la phase adverse dépend du combo, noté par son étape (`stepOf`).
	const binding = book.shackling
	const binds = (combo: Combo): boolean => castsAny(combo, binding)
	// Bulbes de soutien dont la mort entrave un porteur boosté (fiche 160, `deathMarksOf`) : tir sur eux noté par son étape, comme une entrave.
	const boosting = alive.map((enemy) => boostsOn(env, enemy))
	const lag = alive.map((enemy) => enemy.support === true ? 1e6 : 0)
	// Coordonnées (appels au jeu) lues une fois (fiche 161) : ennemis vivants ; case courante : `expandTurn`.
	const ex = alive.map((enemy) => enemy.cell.x), ey = alive.map((enemy) => enemy.cell.y)
	// Somme de zone (fiche 145, `BookZoneSum.ts`) : autres ennemis vivants de chaque cible (cases, pour `BookAim`), items de zone prêts dont la zone
	// visée sur elle touche un autre ennemi (`touching`), et, par case, items d'éclaboussure dont la case visée en touche un (`splashTouch`) ou
	// qui visent une case qui en touche un (`spreading`, lus en combo de rechange). Un combo qui en lance un est noté par son étape (`stepOf`).
	const zoneSum = env.zoneSum
	const others: ReadonlyArray<readonly Cell[]> | null = zoneSum === undefined || alive.length < 2 ? null : alive.map((enemy) => otherCells(alive, enemy))
	const otherBodies = others === null ? null
		: alive.map((enemy) => alive.filter((other) => other !== enemy).map((other) => ({ cell: other.cell, summoned: other.enemy.summoned === true })))
	const touching: readonly number[] = otherBodies === null ? alive.map(() => 0) : alive.map((enemy, e) => zoneSum!.touching(mask, enemy.cell, otherBodies[e]!))
	const splashTouch: number[] = new Array(alive.length).fill(0)
	const spreading: number[] = new Array(alive.length).fill(0)
	const spreads = (combo: Combo, enemyIdx: number): boolean =>
		others !== null && castsAny(combo, touching[enemyIdx]! | splashTouch[enemyIdx]! | spreading[enemyIdx]!)
	// Famille d'items d'éclaboussure (`bits`) : leurs puces et tous leurs niveaux, retirés du masque du combo de rechange.
	const familyOf = (bits: number): number => {
		let family = 0
		for (const group of book.splashGroups) {
			if (!group.levels.some((index) => (bits & (1 << index)) !== 0)) continue
			family |= 1 << group.of
			for (const index of group.levels) family |= 1 << index
		}
		return family
	}
	const spreadReads = new Map<number, Array<ClassRead | undefined>>()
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
		startDistance: startNearest.distance, idleCredit: pv.idle, ...(allyAid === undefined ? {} : { allyAid }), ...(follow === undefined ? {} : { follow }),
		...(entry.leap === undefined ? {} : { leap: entry.leap })
	})
	return {
		plainPrepared, leapPrepared, aimPlain, aimLeap, query, shotGroup, idleGroup, groups, shotGroups, idleGroups, newGroup, classCount, reads, readClass,
		orderTarget, readOf, sparing, harms, binding, binds, boosting, lag, ex, ey, zoneSum, others, otherBodies, splashTouch, spreading,
		spreads, familyOf, spreadReads, alternativesOf, planOf
	}
}
