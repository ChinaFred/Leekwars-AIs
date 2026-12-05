// @version:5.8
// file version: 21
import type { ShieldBuff, SupportItem } from "./BookCatalog.js"
import type { TurnOutcome } from "./BookObjective.js"
import { STANDOFF_NEVER_EXPOSED } from "./BookStandoff.js"
import { type BookItem, selfGainOf } from "./BookItem.js"
import type { Combo } from "./CombatBook.js"
import { type Stats, criticalChanceOf, selfHurtOf } from "./BookDamage.js"
import { type Care, type CareStats, careAt, healAt } from "../Context/ItemCare.js"
import type { FriendBody, ZoneShot } from "./BookFriendlyFire.js"
import { type ZoneCasts, otherCells } from "./BookZoneSum.js"
import { STEP_RELATIVE, addTicks } from "../Context/ShotPlan.js"
import { KILL_DAMAGE } from "../Context/RareEffects.js"
import { KILL_MARGIN } from "./TacticalScore.js"
import type { BeamEnv, Plan, SimEnemy, SimState, TurnStep } from "./BeamTypes.js"
import {
	NO_DEAD, type StateFacts, agilityOf, blowOf, careStatsOf, boundExposure, castsAny, chanceOf, countsOf, critHealOf, deathOf, eatenOf, factsOf, finishedOf, maxLifeOf,
	nearestAlive, shieldedExposure, signatureOf, stateDanger, stealOf, targetOf, unhealedOf, wins, wisdomOf, withFreed, withoutFallen
} from "./BeamFacts.js"
import { guardReadOf } from "./BeamGuard.js"
import { progressOf, walkOf } from "./BeamWalk.js"
import { summonOf } from "./BeamSummon.js"
import { phaseEnemiesOf } from "./BeamShackle.js"
import { releaseCost } from "./BeamRelease.js"
import { endScore } from "./BeamEnd.js"

/** Étape d'un tour simulé construite et notée depuis son plan (`stepOf`) : dégâts, soin, exposition, tir sur moi ou sur un ami. */

/**
 * Effets de mes tirs du plan sur moi (`BookDamage.selfHurtOf`), dans l'ordre joué (`TacticalExecution.ts`) : puces du combo, ses tirs
 * d'arme, puis ceux de la suite ; force et chance de critique du tour (variante comprise), mes PV `life` (mon soin lancé compris) et mes
 * boucliers du tour (`absolute`, `relative`). Null si aucun item du plan n'a d'effet sur moi (`BookItem.onMe`).
 */
function hurtOf(env: BeamEnv, p: Plan, life: number, absolute: number, relative: number): ReturnType<typeof selfHurtOf> | null {
	const items = env.catalog.book.items
	const casts: number[] = []
	let hurts = false
	for (const combo of p.follow === undefined ? [p.combo] : [p.combo, p.follow.combo]) {
		for (const index of combo.items) if (!items[index]!.isWeapon) { casts.push(index); hurts ||= items[index]!.onMe !== undefined }
		for (const index of combo.items) if (items[index]!.isWeapon) { casts.push(index); hurts ||= items[index]!.onMe !== undefined }
	}
	if (!hurts) return null
	let force = env.catalog.base.strength
	let agility = env.catalog.base.agility
	for (const buff of [...p.state.buffs, ...p.variant.buffs]) {
		if (buff.stat === "strength") force += buff.value
		else if (buff.stat === "agility") agility += buff.value
	}
	return selfHurtOf(items, casts, { strength: force, magic: env.catalog.base.magic, critical: criticalChanceOf(agility) }, life, { absolute, relative })
}

/** Le combo a-t-il un item qui agit sur moi (`BookItem.onMe`) ? Faux sans un tel item au livre (`CombatBook.hurtsMe`). */
export function hurtsMe(env: BeamEnv, combo: Combo): boolean {
	const book = env.catalog.book
	return book.hurtsMe && combo.items.some((index) => book.items[index]!.onMe !== undefined)
}

/** Ce que chaque soutien apporte (`careAt`), par statistiques du tour (`careStatsOf` : une par état et variante) puis par soutien. */
const supportCares = new WeakMap<CareStats, Map<SupportItem, Care>>()

/**
 * Soin, vie et boucliers du soutien `support` aux statistiques `stats` (`ItemCare.careAt`), lus une fois par (statistiques, soutien) : chaque
 * ensemble d'aides du raffinement relisait ceux de ses soutiens (fiche 165).
 */
function supportCareOf(support: SupportItem, stats: CareStats): Care {
	let bySupport = supportCares.get(stats)
	if (bySupport === undefined) supportCares.set(stats, bySupport = new Map())
	let care = bySupport.get(support)
	if (care === undefined) bySupport.set(support, care = careAt(support, stats))
	return care
}

const NO_BODIES: readonly FriendBody[] = []
/** Entités amies de l'état (`BeamEnv.friends`), mémoïsées par état. */
const bodiesMemo = new WeakMap<SimState, readonly FriendBody[]>()

/**
 * Entités amies que mes coups de zone peuvent toucher à l'état `state` : celles du tour réel (`BeamEnv.friends`), un de mes bulbes à sa case
 * simulée (`state.bulbs`), plus mes bulbes invoqués dans l'enchaînement (`id` -1 : sans bouclier, au prix de leur valeur à l'invocation,
 * `SimBulb.price`). Les poireaux alliés restent à leur case du tour réel (le faisceau ne les déplace pas).
 */
export function bodiesOf(env: BeamEnv, state: SimState): readonly FriendBody[] {
	const friends = env.friends
	if (friends === undefined) return NO_BODIES
	if (state.bulbs.length === 0) return friends.bodies
	const known = bodiesMemo.get(state)
	if (known !== undefined) return known
	const moved = new Map<number, Cell>()
	for (const bulb of state.bulbs) if (bulb.id >= 0) moved.set(bulb.id, bulb.cell)
	const list = friends.bodies.map((body) => { const cell = moved.get(body.id); return cell === undefined || cell === body.cell ? body : { ...body, cell } })
	for (const bulb of state.bulbs) {
		if (bulb.id < 0) list.push({ id: -1, cell: bulb.cell, summoned: true, life: bulb.life, shield: { relative: 0, absolute: 0 }, price: bulb.price ?? 0 })
	}
	bodiesMemo.set(state, list)
	return list
}

/** Lancers d'un combo dans l'ordre joué (`TacticalExecution.ts`) : puces, puis tirs d'arme. */
function playedOf(items: readonly BookItem[], combo: Combo): number[] {
	const casts: number[] = []
	for (const index of combo.items) if (!items[index]!.isWeapon) casts.push(index)
	for (const index of combo.items) if (items[index]!.isWeapon) casts.push(index)
	return casts
}

/**
 * PV que les coups de zone du plan (combo sur la cible, puis la suite sur la sienne) retirent à mes entités amies et leur prix en points
 * (`FriendlyFire.lossOf`) : zone centrée sur la case simulée de chaque cible, force, magie et chance de critique du tour (variante comprise),
 * mes PV du tour (dégâts selon mes PV), nombre de cibles de la zone (coup multiplié, `countsOf`). Null sans PV retiré.
 */
function friendlyOf(env: BeamEnv, p: Plan): { readonly hurt: number; readonly loss: number } | null {
	const bodies = bodiesOf(env, p.state)
	if (bodies.length === 0) return null
	const { fire } = env.friends!
	const items = env.catalog.book.items
	const fires = (combo: Combo): boolean => castsAny(combo, fire.bits)
	const follow = p.follow
	if (!fires(p.combo) && (follow === undefined || !fires(follow.combo))) return null
	const shots: ZoneShot[] = []
	const shotOf = (target: SimEnemy, combo: Combo): ZoneShot => {
		const counts = env.catalog.book.multiplies ? countsOf(env, p.state, target) : null
		return { center: target.cell, casts: playedOf(items, combo), ...(counts === null ? {} : { counts }) }
	}
	if (fires(p.combo)) shots.push(shotOf(p.target!, p.combo))
	if (follow !== undefined && fires(follow.combo)) shots.push(shotOf(follow.target, follow.combo))
	let force = env.catalog.base.strength
	let agility = env.catalog.base.agility
	for (const buff of [...p.state.buffs, ...p.variant.buffs]) {
		if (buff.stat === "strength") force += buff.value
		else if (buff.stat === "agility") agility += buff.value
	}
	// Sagesse du tour : mes alliés soignés sur la ligne d'un b_laser (fiche 142) perdent d'autant moins.
	const lost = fire.lossOf(shots, bodies, {
		strength: force, magic: env.catalog.base.magic, critical: criticalChanceOf(agility), life: p.state.life, wisdom: wisdomOf(env, p.state, p.variant)
	})
	return lost.hurt > 0 ? lost : null
}

/**
 * PV que les lancers de zone du plan (combo sur la cible, puis la suite sur la sienne) retirent aux AUTRES ennemis vivants de leur zone
 * (fiche 145, `ZoneSum.hurtOn`) : case visée de la cible pour un tir direct, celle de l'item d'éclaboussure sinon (`BeamEnv.aimCell`, mêmes
 * autres ennemis que la lecture) ; boucliers de chacun au tour (`targetOf`), statistiques du tour comme `friendlyOf` ; chacun plafonné à ses
 * PV. La cible et celle de la suite n'en reçoivent rien ici (la table les compte). Par indice de `state.enemies` ; null sans PV retiré.
 */
function zoneOf(env: BeamEnv, p: Plan): { readonly damage: number; readonly hurts: readonly number[] } | null {
	const zone = env.zoneSum!
	const target = p.target!
	const follow = p.follow
	const main = castsAny(p.combo, zone.bits)
	if (!main && (follow === undefined || !castsAny(follow.combo, zone.bits))) return null
	const book = env.catalog.book
	const items = book.items
	const enemies = p.state.enemies
	const shots: Array<ZoneCasts & { readonly centers: readonly Cell[] }> = []
	const shotOf = (aimed: SimEnemy, combo: Combo): void => {
		const others = otherCells(enemies, aimed)
		const centers: Cell[] = []
		const known = new Map<number, Cell | null>()
		const centerOf = (index: number): Cell | null => {
			if (items[index]!.splash === undefined) return aimed.cell
			let cell = known.get(index)
			if (cell === undefined) known.set(index, cell = env.aimCell?.(p.shotCell, aimed.cell, index, others) ?? null)
			return cell
		}
		const casts = playedOf(items, combo)
		for (const index of casts) {
			const center = (zone.bits & (1 << index)) === 0 ? null : centerOf(index)
			if (center !== null && !centers.includes(center)) centers.push(center)
		}
		const counts = book.multiplies ? countsOf(env, p.state, aimed) : null
		shots.push({ casts, centerOf, centers, ...(counts === null ? {} : { counts }) })
	}
	if (main) shotOf(target, p.combo)
	if (follow !== undefined && castsAny(follow.combo, zone.bits)) shotOf(follow.target, follow.combo)
	let force = env.catalog.base.strength
	let agility = env.catalog.base.agility
	for (const buff of [...p.state.buffs, ...p.variant.buffs]) {
		if (buff.stat === "strength") force += buff.value
		else if (buff.stat === "agility") agility += buff.value
	}
	let stats: Stats | null = null
	let damage = 0
	let hurts: number[] | null = null
	enemies.forEach((enemy, i) => {
		if (!(enemy.life > 0) || enemy === target || enemy === follow?.target) return
		// Assez près d'une case visée pour être dans une zone : sinon ni boucliers ni lecture.
		if (!shots.some((shot) => shot.centers.some((center) => Math.abs(center.x - enemy.cell.x) + Math.abs(center.y - enemy.cell.y) <= zone.radius))) return
		stats ??= { strength: force, magic: env.catalog.base.magic, critical: criticalChanceOf(agility), life: p.state.life, wisdom: wisdomOf(env, p.state, p.variant) }
		const shield = targetOf(env, p.state, enemy, p.k)
		let taken = 0
		for (const shot of shots) taken += zone.hurtOn(shot, enemy.cell, enemy.enemy.summoned === true, shield, stats)
		taken = Math.min(Math.max(0, enemy.life), taken)
		if (!(taken > 0)) return
		// Bulbe de soutien (fiche 160) : ses PV retirés, sans crédit.
		if (enemy.support !== true) damage += taken
		;(hurts ??= new Array<number>(enemies.length).fill(0))[i] = taken
	})
	return hurts === null ? null : { damage, hurts }
}

/** Ce qui ne dépend que de la case finale : lu une fois par case au lieu d'une fois par candidat. */
export interface CellView {
	readonly facts: StateFacts
	/** Danger de la case dans l'état (`stateDanger`), AVANT la mise à mort de l'étape : `stepOf` retire la part de la cible qu'elle tue. */
	readonly danger: number
	/** Distance à vol d'oiseau à l'ennemi vivant le plus proche depuis la case finale (`nearestAlive`) ; null sans ennemi vivant. */
	readonly distance: number | null
	/** Progrès de la case finale (`progressOf`). */
	readonly progress: number
	/** Début de `TurnStep.key` : `finalCell:shotCell:`. */
	readonly prefix: string
}

/**
 * Ce que l'étape d'un plan lit sans ses soins et boucliers sur moi (`Plan.supports`) : ennemis de la phase adverse (entraves), danger de ma case
 * finale sans les cibles tuées, coups (dégâts, mise à mort, victoire, vol de vie), aide d'allié, coups sur mes amis et sur les autres ennemis de la
 * zone, progrès, fraction de perte, jet minimal, écart à mes amis et fin du combat. Lue par `stepBaseOf` ; `stepOf` y ajoute les soins et boucliers.
 */
export interface StepBase {
	/** Faits de l'état, ennemis de la phase adverse compris (`phaseEnemiesOf`). */
	readonly facts: StateFacts
	/** Danger de la case finale avant la mise à mort de l'étape (`TurnStep.cellDanger`), puis sans les cibles tuées (`danger`). */
	readonly cellDanger: number
	readonly danger: number
	readonly won: boolean
	/** Cibles tuées sans gagner et leurs invocations (`finishedOf`). */
	readonly fallen: readonly number[]
	/** Dégâts utiles sur la cible et sur celle de la suite ; mise à mort de chacune. */
	readonly first: number
	readonly second: number
	readonly kills: boolean
	readonly followKills: boolean
	/** Vol de vie et soin de mes coups critiques, avant le plafond de mes PV manquants (0 sans tir). */
	readonly steal: number
	/** Aide d'allié du plan (`Plan.allyAid`) : sa valeur selon sa sorte, ses PT et le bit de sa puce. */
	readonly allyHeal: number
	readonly allyBoost: number
	readonly allyGuard: number
	readonly guardPhases: readonly number[] | undefined
	readonly aidCost: number
	readonly aidMask: number
	/** Mes coups de zone sur mes entités amies (`friendlyOf`) et sur les autres ennemis de leur zone (`zoneOf`). */
	readonly friendly: { readonly hurt: number; readonly loss: number } | null
	readonly zone: { readonly damage: number; readonly hurts: readonly number[] } | null
	readonly damage: number
	readonly regained: number
	readonly ordered: number
	readonly progress: number
	readonly moved: boolean
	readonly shotProgress: number
	readonly distance: number | null
	readonly rate: number | undefined
	readonly certain: boolean
	/** Écart à mes amis de ma case finale (`BeamEnv.collateral`, tour joué), null s'il ne compte pas. */
	readonly collateral: number | null
	/** Score de mon dernier tour du combat (`endScore`), null hors de ce tour. */
	readonly end: number | null
}

export function stepBaseOf(env: BeamEnv, p: Plan, view?: CellView): StepBase {
	const { state, variant } = p
	// Entraves que les lancers du plan posent (fiche 143) : la phase adverse qui suit se lit sur les ennemis qui les portent (`phaseEnemiesOf`) :
	// danger, coups sous mes boucliers, fraction de perte et soin des soigneurs.
	const phase = phaseEnemiesOf(env, p)
	const read = view === undefined ? factsOf(env, state) : view.facts
	const facts = phase === null ? read : { ...read, enemies: phase }
	const cellDanger = view === undefined || phase !== null ? stateDanger(env, facts, p.finalCell, p.k) : view.danger
	const follow = p.follow
	// Mise à mort et victoire lues sur ce que la cible perd avant de jouer (`blowOf.before` : un poison ne retire rien au lancer).
	const blow = p.target === null ? null : blowOf(p.target, p.combo, p.net)
	const followBlow = follow === undefined ? null : blowOf(follow.target, follow.combo, follow.net)
	const sure = blow !== null && blow.before >= p.target!.life * KILL_MARGIN
	const followSure = followBlow !== null && followBlow.before >= follow!.target.life * KILL_MARGIN
	// Tour gagné : la cible (et celle de la suite) meurt avec la marge et aucun autre vivant ne reste, hors de leurs invocations (`wins`).
	const won = sure && (follow === undefined ? wins(facts, p.target!) : followSure && wins(facts, p.target!, follow.target))
	// Cible (et cible de la suite) tuée sans gagner : sa part et celle de ses invocations quittent le danger de ma case finale
	// (exposition, boucliers, létalité, PV du tour suivant). Même règle que `finishedOf`.
	let danger = cellDanger
	const fallen = won ? NO_DEAD : finishedOf(p, facts)
	if (!won) {
		if (sure) danger = withoutFallen(env, facts, danger, p.finalCell, p.k, p.target!)
		if (followSure) danger = withoutFallen(env, facts, danger, p.finalCell, p.k, follow!.target, sure ? p.target! : undefined)
		// Leurs corps ne bouchent plus les chemins ni la vue des survivants (fiche 210).
		danger = withFreed(env, facts, danger, p.finalCell, p.k, fallen)
	}
	let allyHeal = 0
	let allyBoost = 0
	let allyGuard = 0
	let guardPhases: readonly number[] | undefined
	let aidCost = 0
	let aidMask = 0
	if (p.allyAid !== undefined) {
		const aid = p.allyAid
		if (aid.kind === "heal") {
			// Sagesse et critique du tour comme pour mon soin.
			allyHeal = Math.min(aid.ally.missing, healAt(aid.care, wisdomOf(env, state, variant), agilityOf(env, state, variant)))
		} else if (aid.kind === "boost") allyBoost = aid.boost
		// Protection (fiche 146) : relue aux statistiques du tour (résistance d'une Solidification lancée avant elle), en points ; chaque phase au
		// danger de son tour, ma case finale lue (fiche 320, `BeamGuard.ts`).
		else {
			const read = guardReadOf(env, state.enemies, aid.chip, aid.care, aid.guard!, aid.ally, careStatsOf(env, state, variant), p.k, p.finalCell)
			allyGuard = read.value * (aid.ally.guardFactor ?? 1)
			guardPhases = read.phases
		}
		aidCost += aid.cost
		aidMask |= 1 << env.catalog.chipIndex.get(aid.chip)!
	}
	// Mes coups de zone sur mes entités amies (fiche 128) : une perte sûre, à leur prix (`FriendBody.price`).
	const friends = env.friends
	const friendly = friends === undefined || p.target === null || (state.bulbs.length === 0 && friends.bodies.length === 0) ? null : friendlyOf(env, p)
	// Vol de vie de mes coups directs ; `stepOf` le plafonne avec mon soin à mes PV manquants.
	let steal = 0
	if (blow !== null) {
		const wisdom = wisdomOf(env, state, variant)
		// Soin de mes coups critiques (fiche 145, `critHealOf`) : à la chance de critique du tour, comme la lecture de la table.
		const critical = env.criticalHeal === undefined ? 0 : criticalChanceOf(agilityOf(env, state, variant))
		steal = stealOf(blow, p.target, wisdom) + stealOf(followBlow, follow?.target, wisdom) +
			critHealOf(env, p.combo, critical) + critHealOf(env, follow?.combo, critical)
	}
	// Dégâts utiles : chaque cible plafonnée par ses PV ; la prime de mise à mort ne porte que sur les cibles tuées (`TurnOutcome.killed`).
	// Soin ennemi simulé : les dégâts retirent d'abord les PV regagnés (`SimEnemy.regained`), sans crédit ni prime (`TurnOutcome.regained`).
	const first = blow === null ? 0 : blow.damage
	const second = followBlow === null ? 0 : followBlow.damage
	// Mes lancers de zone sur les autres ennemis de leur zone (fiche 145) : leurs PV retirés comptent en dégâts, sans prime de mise à mort.
	const zone = env.zoneSum === undefined || p.target === null || state.enemies.length < 2 ? null : zoneOf(env, p)
	const damage = (follow === undefined ? first : first + second) + (zone === null ? 0 : zone.damage)
	const kills = blow !== null && blow.before >= p.target!.life
	const followKills = followBlow !== null && followBlow.before >= follow!.target.life
	const regained = !facts.regaining ? 0
		: (p.target === null ? 0 : eatenOf(p.target, first)) + (follow === undefined ? 0 : eatenOf(follow.target, second))
	// Objectif du bulbe (fiche 308), tour joué seulement : crédit de l'action demandée, compté une fois de plus au poids de l'ordre.
	const order = env.order
	const ordered = order === undefined || p.k !== 0 ? 0
		: order.kind === "attack" ? (p.target !== null && p.target.enemy.id === order.target ? first - (facts.regaining ? eatenOf(p.target, first) : 0) : 0)
		: p.allyAid !== undefined && p.allyAid.kind === order.kind && p.allyAid.ally.entity.id === order.target
			? (order.kind === "heal" ? allyHeal : order.kind === "boost" ? allyBoost : allyGuard) : 0
	const progress = view === undefined ? progressOf(walkOf(env, state, p.k), p.finalCell) : view.progress
	// Étape qui tire puis se déplace (fiche 138) : le score compte le progrès de la case de tir à la case finale (`TurnOutcome.shotProgress`) ;
	// un tour gagné n'en compte pas, comme il n'expose rien (le combat s'arrête).
	const moved = !won && damage > 0 && p.finalCell !== p.shotCell
	const shotProgress = moved ? progressOf(walkOf(env, state, p.k), p.shotCell) : 0
	const distance = view === undefined ? nearestAlive(state.enemies, p.finalCell)?.distance ?? null : view.distance
	// Fraction de la perte attendue de la case finale (fiche 116) : celle des ennemis qui la menacent encore (sans les morts de l'état ni les
	// cibles tuées) ; sans fraction apprise, celle de l'objectif.
	const rate = won || env.lossRateAt === undefined ? undefined
		: env.lossRateAt(p.finalCell, p.k, facts.enemies, fallen.length === 0 ? facts.dead : [...facts.dead, ...fallen])
	// Jet minimal : seulement pour une étape gagnante du tour joué, la seule que `betterWin` départage par lui.
	const certain = won && p.k === 0 && minRollKills(env, p)
	// Coups de zone ennemis sur ma case finale qui toucheraient mes entités amies (fiche 308) : leur perte attendue, au tour joué.
	const collateral = env.collateral !== undefined && p.k === 0 && !won ? env.collateral(p.finalCell) : null
	// Mon dernier tour du combat (fiche 156, `BeamEnd.ts`) : l'étape vaut l'issue (`stepOf` y retranche ma mort).
	const end = env.end !== undefined && p.k === env.end.last ? endScore(env, facts, p) : null
	return {
		facts, cellDanger, danger, won, fallen, first, second, kills, followKills, steal, allyHeal, allyBoost, allyGuard, guardPhases, aidCost, aidMask,
		friendly, zone, damage, regained, ordered, progress, moved, shotProgress, distance, rate, certain, collateral, end
	}
}

/**
 * Étape du plan `p` : sa lecture sans soins ni boucliers (`stepBaseOf`, ou `base` déjà lue pour un plan du même combo, fiche 165), puis ses soins
 * et boucliers sur moi (`Plan.supports`, aux statistiques du tour, `ItemCare.careAt`), mes PV du tour, mon exposition sous mes boucliers, la
 * létalité et le score.
 */
export function stepOf(env: BeamEnv, p: Plan, view?: CellView, groupName?: string, base: StepBase = stepBaseOf(env, p, view)): TurnStep {
	const { state, variant } = p
	const facts = base.facts
	const danger = base.danger
	const won = base.won
	const follow = p.follow
	let heal = 0
	let absolute: number
	let relative: number
	let supportCost = base.aidCost
	let supportMask = base.aidMask
	let cast: ShieldBuff[] | null = null
	// Boucliers actifs encore là après mes relances (`state.shields` sans ceux qu'une relance non cumulable remplace).
	let active: readonly ShieldBuff[] = state.shields
	// Gains de vie max de mes soutiens (PV compris pour `BOOST_MAX_LIFE`) et soin sur la durée, aux statistiques du tour (`ItemCare.careAt`).
	let vitality = 0
	let lifted = 0
	let ticks: number[] | null = null
	if (p.supports.length === 0) {
		// Sans soin ni bouclier lancé : seuls les boucliers actifs comptent (somme déjà faite pour l'état).
		absolute = facts.absolute
		relative = Math.min(100, facts.relative)
	} else {
		absolute = 0
		relative = 0
		cast = []
		// Résistance, sagesse et agilité du tour : base + boosts actifs + boosts lancés CE tour (ils partent avant les soins et boucliers).
		const stats: CareStats = careStatsOf(env, state, variant)
		// Relance d'une puce dont le bouclier est encore sur moi (moteur `Effect.createEffect`) : non cumulable, il remplace l'effet de la
		// même puce ; cumulable, il s'y ajoute ; non remplaçable, il n'est pas posé.
		active = state.shields
		for (const support of p.supports) {
			const care = supportCareOf(support, stats)
			heal += care.heal
			vitality += care.vitality
			lifted += care.vitality + care.nova
			if (care.ticks.length > 0) addTicks(ticks ??= [], care.ticks)
			if (support.shields) {
				const id = support.chip.id
				const posed = active.some((shield) => shield.item === id)
				if (!(support.locked && posed)) {
					if (posed && !support.stacks) active = active.filter((shield) => shield.item !== id)
					absolute += care.absolute
					relative += care.relative
					cast.push({ absolute: care.absolute, relative: care.relative, turns: support.turns, item: id })
				}
			}
			supportCost += support.cost
			supportMask |= 1 << env.catalog.chipIndex.get(support.chip)!
		}
		heal = Math.min(Math.max(0, maxLifeOf(env, state) - state.life), heal)
		for (const shield of active) { absolute += shield.absolute; relative += shield.relative }
		// Réduction d'effets ennemie prête à la phase (fiche 143, comme `factsOf`) : mes boucliers, lancés compris, valent `debuff` en espérance.
		if (state.debuff !== undefined) { absolute *= state.debuff; relative *= state.debuff }
		relative = Math.min(100, relative)
	}
	// Effets de mes tirs sur moi (`BookItem.onMe`, après mon soin et sous mes boucliers du tour) : dégâts sûrs (`TurnOutcome.self`) et
	// vulnérabilité posée sur moi, qui me couvre pendant la phase adverse (moteur : bouclier négatif).
	const hurt = env.catalog.book.hurtsMe ? hurtOf(env, p, Math.min(maxLifeOf(env, state) + lifted, state.life + heal + vitality), absolute, relative) : null
	const self = hurt === null ? 0 : hurt.damage
	// Vol de vie de mes coups directs (`StepBase.steal`), plafonné avec mon soin à mes PV manquants.
	if (base.steal > 0) heal = Math.min(Math.max(0, maxLifeOf(env, state) - state.life), heal + base.steal)
	// PV de mon tour : soin et vol de vie (au plus mes PV manquants), plus les PV de mes gains de vie max, qui ne rendent aucun PV manquant.
	const restored = heal + vitality
	const first = base.first
	const second = base.second
	const kills = base.kills
	const followKills = base.followKills
	// Mes boucliers : retirés coup par coup des plans retenus par la carte (`shieldedExposure`) pour le score et mes PV simulés ; la létalité garde la borne d'une déduction (`bound`), sûre tant que la
	// carte n'optimise pas le plan ennemi sous mon bouclier.
	const bounded = Math.min(danger, absolute + danger * relative / 100)
	let bound = won ? 0 : danger - bounded
	const felt = won || (absolute === 0 && relative === 0) ? null
		: shieldedExposure(env, p.finalCell, p.k, facts.enemies, danger, [...facts.dead, ...base.fallen], absolute, relative)
	let exposed = felt ?? bound
	const credit = felt === null ? bounded : danger - felt
	// Ma vulnérabilité (`hurt`) relève l'exposition, coup par coup, et la borne létale (au moins l'exposition) ; le crédit de mes boucliers reste.
	if (!won && hurt !== null && (hurt.absolute !== 0 || hurt.relative !== 0)) {
		const weakAbsolute = absolute - hurt.absolute
		const weakRelative = relative - hurt.relative
		const weakBound = boundExposure(danger, weakAbsolute, weakRelative)
		exposed = shieldedExposure(env, p.finalCell, p.k, facts.enemies, danger, [...facts.dead, ...base.fallen], weakAbsolute, weakRelative) ?? weakBound
		bound = Math.max(weakBound, exposed)
	}
	// Moteur : un bouclier est une statistique, retirée de chaque coup, jamais consommée : actifs puis lancés ce tour, valeurs entières ; ma
	// vulnérabilité y entre en bouclier négatif, pour sa durée.
	const kept: readonly ShieldBuff[] = cast === null ? state.shields : [...active, ...cast]
	const shields: readonly ShieldBuff[] = hurt === null ? kept
		: [...kept, ...hurt.marks.map((mark) => ({ absolute: -mark.absolute, relative: -mark.relative, turns: mark.turns }))]
	const rate = base.rate
	// Perte attendue (fiche 131) : au plus mes PV à la fin de mon tour (`standing`), le reste est la mort (`TurnOutcome.lossCap`).
	const standing = Math.max(0, state.life + restored - self)
	const loss = env.objective.expectedLoss(exposed, rate)
	const capped = loss > standing
	// Invocation (dernière action) : valeur moyenne du bulbe sur mes PV après mon soin ; sans case valide, ou si le tour gagne (le bulbe ne
	// sert plus), pas d'invocation (`bestSummon` écarte l'étape).
	const summon = p.summon === undefined || won ? null : summonOf(env, p, p.target === null ? 0 : Math.max(0, p.target.life - first), heal - self,
		follow === undefined ? 0 : Math.max(0, follow.target.life - second), capped ? standing : loss)
	const tpUsed = p.combo.tp + (follow === undefined ? 0 : follow.combo.tp) + variant.cost + supportCost + (summon === null ? 0 : summon.chip.cost)
	// Duel (AGGRESSIVE) : limite létale élargie, jamais sous le seuil de PV des boosts ni à 2 x mes PV ou plus. Mes tirs qui me blessent
	// (`self`) la baissent ; s'ils me tuent, le tour est mortel, même gagné (les deux camps meurent).
	const duel = facts.duel
	const limit = (state.life + restored - self) * (duel === null ? 1 : duel.accept)
	const lethal = won ? self > 0 && self >= state.life + restored
		: bound >= limit || (duel !== null && duel.accept > 1 && bound >= STANDOFF_NEVER_EXPOSED * state.life)
	// Chance d'y mourir (fiche 150, mesurée) : borne / mes PV de fin de tour, sans l'acceptation du duel ; mes tirs qui me tuent : sûre.
	const chance = !lethal ? 0 : chanceOf(env, self >= state.life + restored ? Number.POSITIVE_INFINITY : bound / (state.life + restored - self))
	// Soin crédité : seulement sur les PV manquants au tour réel que l'enchaînement ne m'a pas rendus (fiche 130), soin sur la durée compris (crédité
	// au lancer, comme mon poison ; il rend ses PV aux tours suivants, `nextState`) ; `heal` reste ce que l'état regagne. Les PV d'un gain de vie
	// max comptent en entier, comme un soin : ils me gardent face au danger sans rendre de PV manquant.
	let pending = 0
	if (ticks !== null) for (const tick of ticks) pending += tick
	const { allyHeal, allyBoost, allyGuard, ordered, regained, moved } = base
	let outcome: TurnOutcome = {
		damage: base.damage, heal: Math.min(heal + pending, unhealedOf(env, state)) + vitality, shield: won ? 0 : credit, exposed, ...(rate === undefined ? {} : { rate }),
		...(capped ? { lossCap: standing } : {}), kills: kills || followKills, won,
		progress: base.progress, ...(moved ? { shotProgress: base.shotProgress } : {}), tpSpent: tpUsed, boostsCast: variant.boosts.length,
		...(allyHeal > 0 ? { allyHeal } : {}), ...(allyBoost > 0 ? { allyBoost } : {}), ...(allyGuard > 0 ? { allyGuard } : {}), ...(ordered > 0 ? { ordered } : {}),
		...(follow === undefined ? {} : { killed: (kills ? first : 0) + (followKills ? second : 0) }),
		...(regained > 0 ? {
			regained, ...(kills || followKills ? {
				killed: (kills ? first - (p.target!.regained ?? 0) : 0) + (followKills ? second - (follow!.target.regained ?? 0) : 0)
			} : {})
		} : {})
	}
	const friendly = base.friendly
	if (self > 0) outcome = { ...outcome, self }
	if (friendly !== null) outcome = { ...outcome, allyHurt: friendly.hurt, allyLoss: friendly.loss }
	// Somme de zone (fiche 145) : la prime de mise à mort reste sur les cibles tuées, pas sur les PV retirés aux autres ennemis.
	if (base.zone !== null && outcome.kills && outcome.killed === undefined) outcome = { ...outcome, killed: first }
	const judged = duel !== null && duel.riskScale !== 1
		? { ...outcome, exposed: exposed * duel.riskScale, ...(capped ? { lossCap: standing * duel.riskScale } : {}) } : outcome
	// La valeur moyenne du bulbe invoqué (mes poids, `summonValue`) s'ajoute au score : ni progrès ni victoire par elle (le danger de ma case reste exposé).
	let score = env.objective.score(judged) - (lethal ? deathOf(env, state, bound - limit, chance) : 0) + (summon?.value.total ?? 0)
	if (self > 0) score -= env.objective.sureLoss(self)
	if (friendly !== null) score -= friendly.loss
	// Réduction d'effets lancée (fiche 152) : le poison qu'elle retire à sa cible, au prix de mes dégâts.
	if (variant.release !== undefined) score -= releaseCost(env, variant.release.lost)
	// Coups de zone ennemis sur ma case finale qui toucheraient mes entités amies (fiche 308) : leur perte attendue, au tour joué.
	if (base.collateral !== null) score -= base.collateral
	// Mon dernier tour du combat (fiche 156, `BeamEnd.ts`) : l'étape vaut l'issue, la victoire à sa chance moins ma mort à la sienne (fiche 150 :
	// borne / mes PV de fin de tour, sans l'acceptation du duel, qui n'échange des PV que contre des dégâts) ; rien d'autre.
	if (base.end !== null) {
		const standing = state.life + restored - self
		const dying = self >= state.life + restored ? 1 : chanceOf(env, bound / standing)
		score = base.end - (dying > 0 ? deathOf(env, state, Math.max(0, bound - standing), dying) : 0)
	}
	// Nom du groupe : (cible, combo) puis, avec une suite, (cible de la suite, son combo) ; même nom que `followOf` sans soutien.
	const actions = groupName ?? `${p.target?.enemy.id ?? "-"}:${signatureOf(p.combo)}:${p.variantIdx}:${supportMask}` +
		(p.allyAid === undefined ? "" : `:a${p.allyAid.ally.entity.id}`) +
		(follow === undefined ? "" : `>${follow.target.enemy.id}:${signatureOf(follow.combo)}`)
	const group = summon === null ? actions : `${actions}:S${p.summon!.option.chipIdx}`
	const cells = view === undefined ? `${p.finalCell.id}:${p.shotCell.id}:` : view.prefix
	return {
		target: p.target, shotCell: p.shotCell, finalCell: p.finalCell, beforeMp: p.beforeMp, afterMp: p.afterMp, combo: p.combo, net: p.net,
		boosts: variant.boosts, supports: p.supports, allyAid: p.allyAid ?? null, shields, tpGain: variant.tpGain, tpUsed, danger, cellDanger: base.cellDanger,
		outcome, restored, ...(lifted > 0 ? { lifted } : {}), ...(vitality > 0 ? { vitality } : {}), ...(ticks === null ? {} : { ticks }),
		retreat: base.distance !== null && base.distance > p.startDistance, certain: base.certain, lethal, ...(lethal ? { death: chance } : {}), limit, score,
		fleePenalty: 0, idleCredit: p.combo.items.length === 0 ? p.idleCredit : 0,
		key: summon === null ? cells + group : `${cells}${group}@${summon.cell.id}`, group, plan: p, summon,
		follow: follow === undefined ? null : { target: follow.target, combo: follow.combo, net: follow.net, damage: second },
		...(base.zone === null ? {} : { zone: base.zone.hurts }), ...(base.guardPhases === undefined ? {} : { guardPhases: base.guardPhases })
	}
}

/**
 * Plus petit jet d'un combo sur `target` (moteur, `EffectDamage`) : par lancer, chaque feature DAMAGE à sa valeur minimale
 * (`BookItem.lows`, facteur d'éclaboussure compris) × (1 + max(0, force) / 100), sans critique, boucliers de la cible retirés à chaque
 * coup (relatif plafonné à 100 puis absolu, plancher 0 ; négatifs : vulnérabilité, chaque coup gagne), arrondi. Un poison pur n'inflige
 * rien ce tour : 0. Un tir d'arme lit aussi le bonus de force au jet minimal de ses tirs d'avant (`BookItem.self`, ordre du combo) ; les
 * puces, lancées avant les tirs, ne le lisent pas.
 */
function minRollOf(env: BeamEnv, state: SimState, k: number, combo: Combo, target: SimEnemy, force: number): number {
	const view = targetOf(env, state, target, k)
	const items = view.summoned === true ? env.catalog.book.summonItems! : env.catalog.book.items
	const relative = Math.min(100, view.relative)
	const absolute = view.absolute
	let total = 0
	let gained = 0
	// Vulnérabilité que les lancers d'avant ont posée (valeur minimale, `PoseStep.low`) : ordre joué, puces puis armes.
	let posedRelative = 0
	let posedAbsolute = 0
	const order = env.catalog.book.posing === 0 ? combo.items
		: [...combo.items.filter((index) => !items[index]!.isWeapon), ...combo.items.filter((index) => items[index]!.isWeapon)]
	order.forEach((index, at) => {
		const item = items[index]!
		const factor = 1 + Math.max(0, item.isWeapon ? force + gained : force) / 100
		const first = order.indexOf(index) === at && ((view.posedItems ?? 0) & (1 << index)) === 0
		// Fiche 145 : la mise à mort prend tous ses PV ; une cible invincible ne perd rien d'autre.
		if (item.kill === true) total += KILL_DAMAGE
		// Coup selon mes PV (`BookItem.life`) : mes PV du tour ; coup multiplié : × le nombre de cibles de sa zone (`Shield.counts`).
		if (view.invincible !== true) item.lows.forEach((low, j) => {
			let own = 0
			let ownAbsolute = 0
			for (const step of item.poses ?? []) {
				if (step.at <= j && (step.stacks || first)) { if (step.kind === STEP_RELATIVE) own += step.low; else ownAbsolute += step.low }
			}
			const scale = (item.life?.[j] === true ? state.life / 100 : factor) * (item.multiplied?.[j] === true ? view.counts?.[index] ?? 1 : 1)
			const kept = 1 - Math.min(100, relative - posedRelative - own) / 100
			total += Math.round(Math.max(0, low * scale * kept - (absolute - posedAbsolute - ownAbsolute)))
		})
		for (const step of item.poses ?? []) {
			if (!(step.stacks || first)) continue
			if (step.kind === STEP_RELATIVE) posedRelative += step.low
			else posedAbsolute += step.low
		}
		// Non cumulable : seul le 1er tir de l'arme pose son bonus (les suivants le remplacent).
		if (item.self !== undefined && (item.self.stacks || order.indexOf(index) === at)) gained += item.self.low
	})
	return total
}

/**
 * Le jet minimal tue-t-il chaque cible du plan (la cible, et celle de la suite s'il y en a une) ? Force du tour : base, boosts actifs
 * et boosts lancés par la variante (`BoostItem.gain`, comme la table) ; la suite lit en plus le bonus des tirs sur la cible (jet minimal).
 */
function minRollKills(env: BeamEnv, p: Plan): boolean {
	if (p.target === null) return false
	let force = env.catalog.base.strength
	for (const buff of p.state.buffs) if (buff.stat === "strength") force += buff.value
	for (const buff of p.variant.buffs) if (buff.stat === "strength") force += buff.value
	return minRollOf(env, p.state, p.k, p.combo, p.target, force) >= p.target.life && (p.follow === undefined ||
		minRollOf(env, p.state, p.k, p.follow.combo, p.follow.target, force + selfGainOf(env.catalog.book.items, p.combo.items, true)) >= p.follow.target.life)
}
