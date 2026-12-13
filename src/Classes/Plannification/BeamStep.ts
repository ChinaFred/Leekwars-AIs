// @version:5.8
// file version: 43
import type { ShieldBuff, SupportItem } from "./BookCatalog.js"
import type { TurnOutcome } from "./BookObjective.js"
import type { BookItem } from "./BookItem.js"
import type { Combo } from "./CombatBook.js"
import { type Stats, criticalChanceOf, selfHurtOf } from "./BookDamage.js"
import { type Care, type CareStats, careAt, healAt } from "../Context/ItemCare.js"
import type { FriendBody, ZoneShot } from "./BookFriendlyFire.js"
import { type ZoneCasts, otherCells } from "./BookZoneSum.js"
import { addTicks } from "../Context/ShotPlan.js"
import { type Plan, type SimEnemy, type SimState, type StepWin, type TurnStep, missedLoss } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import {
	NO_DEAD, type StateFacts, agilityOf, blowOf, careStatsOf, boundExposure, castsAny, chanceOf, countsOf, critHealOf, deathOf, eatenOf, factsOf, fallenWith, fateIn, maxLifeOf,
	nearestAlive, openingShareOf, poisonDueOf, returnedDamage, returnedOf, shieldedExposure, signatureOf, stateDanger, stealOf, targetOf, unhealedOf, wins,
	wisdomOf, withFreed, withoutFallen
} from "./BeamFacts.js"
import { guardReadOf } from "./BeamGuard.js"
import { sparedOf } from "./BeamTeam.js"
import {
	NOT_SURE, SURE_BY_ROLL, fallenOf, followKillOdds, followSureKill, killBaseOf, killOdds, missedWeight, stepOddsOf, sureInWorld, sureKill
} from "./BeamKill.js"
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
/** Ticks bruts du poison posé qui tombe, écrits par `poisonDueOf` (fiche 204) et relus aussitôt par `stepReaderOf`. */
const FALL = { raw: 0 }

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
		// Bulbe de soutien (fiche 160) : ses PV retirés, sans crédit. Crédit pesé par sa chance de vie (fiche 190, `SimEnemy.alive`).
		if (enemy.support !== true) damage += taken * (enemy.alive ?? 1)
		;(hurts ??= new Array<number>(enemies.length).fill(0))[i] = taken
	})
	return hurts === null ? null : { damage, hurts }
}

/**
 * Ma mort à mon dernier tour du combat (fiche 156) quand je le commence à `life` PV et que mon tour m'en rend `restored` : chance sur la borne
 * `bound` / mes PV de fin de tour (sans l'acceptation du duel ; sûre si mes tirs `self` me tuent), coût `deathOf` sur l'excès.
 */
function lastDeath(env: BeamEnv, life: number, restored: number, self: number, bound: number): number {
	const standing = life + restored - self
	const dying = self >= life + restored ? 1 : chanceOf(env, bound / standing)
	return dying > 0 ? deathOf(env, Math.max(0, bound - standing), dying) : 0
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
 * Fiche 188 : ce que le monde tué reprend de la lecture de son monde raté (même plan), que la mise à mort ne change pas. `phase` et
 * `cellDanger` : ennemis de la phase adverse et danger de ma case qu'il y a lus, repris si le monde tué a les mêmes ennemis de phase.
 */
interface KilledTwin {
	readonly phase: readonly SimEnemy[] | null
	readonly cellDanger: number
	readonly friendly: { readonly hurt: number; readonly loss: number } | null
	readonly zone: { readonly damage: number; readonly hurts: readonly number[] } | null
	/** Progrès de la case de tir, s'il l'a lu. */
	readonly shotProgress: number | undefined
}

/** Fiche 188 : soins et boucliers de `q` sur moi, vol de vie et effets de mes tirs sur moi, lus par le monde raté pour son monde tué. */
interface MyCare {
	readonly heal: number
	readonly want: number
	readonly absolute: number
	readonly relative: number
	readonly supportCost: number
	readonly supportMask: number
	readonly cast: ShieldBuff[] | null
	readonly active: readonly ShieldBuff[]
	readonly vitality: number
	readonly lifted: number
	readonly ticks: number[] | null
	readonly hurt: ReturnType<typeof selfHurtOf> | null
}

/**
 * Poids du crédit d'équipe (`BeamTeam.sparedOf`) des ennemis que la mort de la cible du plan `p` (poids `target`) et celle de la cible de sa
 * suite (poids `follow`) font tomber, leurs invocations comprises (fiche 190 : la chance de vie de la cible) ; undefined si tous valent 1.
 */
function weightsOf(facts: StateFacts, p: Plan, target: number, follow: number): ReadonlyMap<number, number> | undefined {
	if (target === 1 && follow === 1) return undefined
	const weights = new Map<number, number>()
	if (p.follow !== undefined) for (const id of fallenWith(facts, p.follow.target)) weights.set(id, follow)
	if (p.target !== null) for (const id of fallenWith(facts, p.target)) weights.set(id, target)
	return weights
}

/**
 * Lecture de l'étape du plan `p` sans ses soins et boucliers sur moi (`Plan.supports`) ni son invocation (`Plan.summon`) : ennemis de la phase
 * adverse (entraves), danger de ma case finale sans les cibles tuées, coups (dégâts, mise à mort, victoire, vol de vie), aide d'allié, coups sur
 * mes amis et sur les autres ennemis de la zone, progrès, fraction de perte et jet minimal. Elle rend la fonction qui finit l'étape d'un plan
 * `q` : `p`, ou une copie de `p` qui n'en diffère que par ses soins et boucliers et son invocation. Les ensembles d'aides d'un même combo relu
 * la partagent (fiche 165, `BeamRefine.sharedReader`) ; `stepOf` la finit sur `p`. `twin` (interne, fiche 185) : lecture du monde où la mise
 * à mort d'un ennemi qui n'est pas le dernier réussit (sa cible, ou celle de la suite, tuée à coup sûr), avec ce qu'en a lu le monde raté
 * (fiche 188 : `KilledTwin`, et `MyCare` pour chaque `q`).
 */
export function stepReaderOf(env: BeamEnv, p: Plan, view?: CellView, groupName?: string, twin?: KilledTwin): (q: Plan, mine?: MyCare) => TurnStep {
	const { state, variant } = p
	const killed = twin !== undefined
	// Promesse d'ouverture (fiche 174) : part tenue de mes dégâts et de ma mise à mort au tour simulé 2, la même pour toute étape de cet état.
	const share = openingShareOf(env, state, p.k)
	// Entraves que les lancers du plan posent (fiche 143) : la phase adverse qui suit se lit sur les ennemis qui les portent (`phaseEnemiesOf`) :
	// danger, coups sous mes boucliers, fraction de perte et soin des soigneurs. Monde tué (fiche 188) : celle du monde raté, sauf pour un bulbe
	// de soutien visé (sa mort entrave ses porteurs, `deathMarksOf`).
	const phase = !killed ? phaseEnemiesOf(env, p, false)
		: p.target!.support === true || p.follow?.target.support === true ? phaseEnemiesOf(env, p, true) : twin.phase
	const read = view === undefined ? factsOf(env, state) : view.facts
	const facts = phase === null ? read : { ...read, enemies: phase }
	const cellDanger = view !== undefined && phase === null ? view.danger
		: killed && phase === twin.phase ? twin.cellDanger : stateDanger(env, facts, p.finalCell, p.k)
	const follow = p.follow
	// Mise à mort et victoire lues sur ce que la cible perd avant de jouer (`blowOf.before` : un poison ne retire rien au lancer) ; sûre quand
	// le jet minimal tue (`BeamKill.sureKill`, fiche 119).
	const blow = p.target === null ? null : blowOf(p.target, p.combo, p.net)
	const followBlow = follow === undefined ? null : blowOf(follow.target, follow.combo, follow.net)
	const sureBy = blow === null ? NOT_SURE : sureKill(env, state, p.k, variant, p.combo, p.target!, blow.before)
	const followBy = followBlow === null ? NOT_SURE : followSureKill(env, p, followBlow.before)
	// Fiche 188 : aux tours simulés, une mise à mort sûre vaut c_k (`BeamKill.stepOddsOf`) ; sa cible n'est tuée à coup sûr que dans le monde
	// tué (`sureInWorld`). La cible achevée d'une suite le reste (le combo qui l'achève ouvre la suite).
	const world = sureInWorld(env, p.k)
	const sure = (killed && follow === undefined) || (sureBy !== NOT_SURE && (world || follow !== undefined))
	const followSure = (killed && follow !== undefined) || (followBy !== NOT_SURE && world)
	// Tour gagné : la cible (et celle de la suite) meurt à coup sûr et aucun autre vivant ne reste, hors de leurs invocations (`wins`).
	const won = sure && (follow === undefined ? wins(facts, p.target!) : followSure && wins(facts, p.target!, follow.target))
	// Mise à mort au jet incertain (fiche 119 ; fiche 185 : dernier ennemi ou non) : la cible (ou celle de la suite, l'autre tuée à coup sûr)
	// n'est pas tuée à coup sûr ; P et dégâts du monde raté (`killOdds`, null si P = 0 ou sans jet connu), × c_k aux tours simulés, sûre
	// comprise (fiche 188, `stepOddsOf`). L'étape est celle du monde raté ; son score mêle les deux mondes (plus bas). Pas à mon dernier tour :
	// `endScore` y lit sa propre chance de tuer (fiche 156).
	const ending = env.end !== undefined && p.k === env.end.last
	const settled = won || ending || blow === null || killed
	// Chance au jet de la mise à mort que le jet minimal ne rend pas sûre (cible, ou celle de la suite, l'autre achevée).
	const rollOdds = settled ? null
		: follow === undefined ? (sureBy !== NOT_SURE ? null : killOdds(env, state, p.k, variant, p.combo, p.target!, blow.before))
		: sure && followBy === NOT_SURE ? followKillOdds(env, p, followBlow!.before) : null
	const odds = settled || world ? rollOdds
		: follow === undefined ? stepOddsOf(p.k, sureBy !== NOT_SURE, rollOdds, p.target!)
		: sure ? stepOddsOf(p.k, followBy !== NOT_SURE, rollOdds, follow.target) : null
	// Monde gagné (fiche 119) : la cible est le dernier ennemi, le combat s'arrête ; sinon (fiche 185) le monde tué, lu par `stepReaderOf` en
	// mode `killed` au premier besoin.
	const last = odds !== null && (follow === undefined ? wins(facts, p.target!) : wins(facts, p.target!, follow.target))
	// PV que la cible incertaine perd dans le monde raté (`missedLoss` : ses PV à P = 1 à l'arrondi près).
	const lost = odds === null ? 0 : missedLoss(odds.chance, odds.missed, follow === undefined ? p.target! : follow.target)
	// Fiche 190 : gains sur chaque cible (dégâts, prime, crédit d'équipe) pesés par sa chance de vie (`SimEnemy.alive`), lus seulement si un
	// ennemi de l'état en a une (`StateFacts.living`). Monde tué (`killed`) : la cible qu'il tue y vit (ce monde pèse la chance de l'étape, qui
	// comprend la sienne, `stepOddsOf`) ; monde raté d'une mise à mort incertaine : sa chance d'y vivre (`missedWeight`). Le danger et la
	// létalité restent lus en entier (lecture prudente).
	let targetWeight = 1, followWeight = 1
	if (facts.living) {
		if (p.target !== null && !(killed && follow === undefined)) {
			targetWeight = odds !== null && follow === undefined ? missedWeight(p.target, odds.chance) : p.target.alive ?? 1
		}
		if (follow !== undefined && !killed) followWeight = odds !== null ? missedWeight(follow.target, odds.chance) : follow.target.alive ?? 1
	}
	let killedReader: ((q: Plan, mine?: MyCare) => TurnStep) | undefined
	// Cible (et cible de la suite) tuée à coup sûr sans gagner : sa part et celle de ses invocations quittent le danger de ma case finale
	// (exposition, boucliers, létalité, PV du tour suivant). Même règle que `BeamKill.finishedOf`.
	let danger = cellDanger
	const fallen = won ? NO_DEAD : fallenOf(facts, p, sure, followSure)
	if (!won) {
		if (sure) danger = withoutFallen(env, facts, danger, p.finalCell, p.k, p.target!)
		if (followSure) danger = withoutFallen(env, facts, danger, p.finalCell, p.k, follow!.target, sure ? p.target! : undefined)
		// Leurs corps ne bouchent plus les chemins ni la vue des survivants (fiche 210).
		danger = withFreed(env, facts, danger, p.finalCell, p.k, fallen)
	}
	// Fiche 185 (`BeamTeam.ts`) : ce que ces cibles et leurs invocations (au tour gagné : tous les ennemis qui restent) n'ôteront plus à mes
	// poireaux alliés. Pas à mon dernier tour : `endScore` vaut l'issue.
	const wonIds = (): readonly number[] => follow === undefined ? fallenWith(facts, p.target!) : [...fallenWith(facts, p.target!), ...fallenWith(facts, follow.target)]
	const spared = env.team === undefined || ending ? 0
		: sparedOf(env, state.enemies, p.k, won ? wonIds() : fallen, facts.living ? weightsOf(facts, p, targetWeight, followWeight) : undefined)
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
			const read = guardReadOf(env, state.enemies, aid.chip, aid.care, aid.guard!, aid.ally, careStatsOf(env, state, variant), p.k, p.finalCell, fallen)
			allyGuard = read.value * (aid.ally.guardFactor ?? 1)
			guardPhases = read.phases
		}
		aidCost += aid.cost
		aidMask |= 1 << env.catalog.chipIndex.get(aid.chip)!
	}
	// Mes coups de zone sur mes entités amies (fiche 128) : une perte sûre, à leur prix (`FriendBody.price`).
	const friends = env.friends
	const friendly = friends === undefined || p.target === null || (state.bulbs.length === 0 && friends.bodies.length === 0) ? null
		: killed ? twin.friendly : friendlyOf(env, p)
	// Vol de vie de mes coups directs ; plafonné plus bas avec mon soin à mes PV manquants.
	let steal = 0
	if (blow !== null) {
		const wisdom = wisdomOf(env, state, variant)
		// Soin de mes coups critiques (fiche 145, `critHealOf`) : à la chance de critique du tour, comme la lecture de la table.
		const critical = env.criticalHeal === undefined ? 0 : criticalChanceOf(agilityOf(env, state, variant))
		steal = stealOf(blow, p.target, wisdom) + stealOf(followBlow, follow?.target, wisdom) +
			critHealOf(env, p.combo, critical) + critHealOf(env, follow?.combo, critical)
	}
	// Dégâts utiles : chaque cible plafonnée par ses PV ; la prime de mise à mort ne porte que sur les cibles tuées (`TurnOutcome.killed`), à
	// leur base (`killBaseOf`, fiche 193 : un poireau ennemi qui n'est pas le dernier vaut la base mesurée, les autres ces dégâts).
	// Soin ennemi simulé : les dégâts retirent d'abord les PV regagnés (`SimEnemy.regained`), sans crédit ni prime (`TurnOutcome.regained`).
	// Jet incertain (`odds`) : la cible qu'il ne tue pas perd les dégâts du monde raté, sans prime. Monde tué (`killed`) : elle perd ses PV.
	const missedFirst = odds !== null && follow === undefined
	const first = blow === null ? 0 : missedFirst ? (p.target!.support === true ? 0 : lost)
		: killed && follow === undefined ? (p.target!.support === true ? 0 : p.target!.life) : blow.damage
	const second = followBlow === null ? 0 : odds !== null ? (follow!.target.support === true ? 0 : lost)
		: killed ? (follow!.target.support === true ? 0 : follow!.target.life) : followBlow.damage
	// Mes lancers de zone sur les autres ennemis de leur zone (fiche 145) : leurs PV retirés comptent en dégâts, sans prime de mise à mort.
	const zone = env.zoneSum === undefined || p.target === null || state.enemies.length < 2 ? null : killed ? twin.zone : zoneOf(env, p)
	// Dégâts crédités : pesés par la chance de vie de chaque cible (fiche 190) ; `first` et `second` restent les PV retirés.
	const damage = (follow === undefined ? first * targetWeight : first * targetWeight + second * followWeight) + (zone === null ? 0 : zone.damage)
	const kills = blow !== null && ((killed && follow === undefined) || blow.before >= p.target!.life) && !missedFirst
	const followKills = followBlow !== null && (killed || followBlow.before >= follow!.target.life) && odds === null
	const regained = !facts.regaining ? 0
		: (p.target === null ? 0 : eatenOf(p.target, first) * targetWeight) + (follow === undefined ? 0 : eatenOf(follow.target, second) * followWeight)
	// Objectif du bulbe (fiche 308), tour joué seulement : crédit de l'action demandée, compté une fois de plus au poids de l'ordre.
	const order = env.order
	// Crédit de l'ordre pour `hit` dégâts sur la cible (`first`, ou ceux du monde gagné).
	const orderedOf = (hit: number): number => order === undefined || p.k !== 0 ? 0
		: order.kind === "attack" ? (p.target !== null && p.target.enemy.id === order.target ? hit - (facts.regaining ? eatenOf(p.target, hit) : 0) : 0)
		: p.allyAid !== undefined && p.allyAid.kind === order.kind && p.allyAid.ally.entity.id === order.target
			? (order.kind === "heal" ? allyHeal : order.kind === "boost" ? allyBoost : allyGuard) : 0
	const ordered = orderedOf(first)
	const progress = view === undefined ? progressOf(walkOf(env, state, p.k), p.finalCell) : view.progress
	// Étape qui tire puis se déplace (fiche 138) : le score compte le progrès de la case de tir à la case finale (`TurnOutcome.shotProgress`) ;
	// un tour gagné n'en compte pas, comme il n'expose rien (le combat s'arrête).
	const moved = !won && damage > 0 && p.finalCell !== p.shotCell
	const shotProgress = !moved ? 0 : killed && twin.shotProgress !== undefined ? twin.shotProgress : progressOf(walkOf(env, state, p.k), p.shotCell)
	const distance = view === undefined ? nearestAlive(state.enemies, p.finalCell)?.distance ?? null : view.distance
	const retreat = distance !== null && distance > p.startDistance
	// Fraction de la perte attendue de la case finale (fiche 116) : celle des ennemis qui la menacent encore (sans les morts de l'état ni les
	// cibles tuées) ; sans fraction apprise, celle de l'objectif.
	const rate = won || env.lossRateAt === undefined ? undefined
		: env.lossRateAt(p.finalCell, p.k, facts.enemies, fallen.length === 0 ? facts.dead : [...facts.dead, ...fallen])
	// Étape gagnante du tour joué dont le jet minimal tue chaque cible (pas seulement la marge : poison, soin rendu), que `betterWin` départage.
	const certain = won && p.k === 0 && sureBy === SURE_BY_ROLL && (follow === undefined || followBy === SURE_BY_ROLL)
	// Fiche 175 : crédit des seuls boucliers actifs sur ma case finale (`activeCredit`), lu au plus une fois par lecture.
	let bareCredit: number | undefined
	// Ses soins et boucliers sur moi (`q.supports`, aux statistiques du tour, `ItemCare.careAt`), mes PV du tour, mon exposition sous mes
	// boucliers, son invocation (`q.summon`), la létalité et le score.
	// Le monde tué reprend de son monde raté (`mine`) ce que les soutiens de `q` et mes tirs me font (fiche 188).
	return (q: Plan, mine?: MyCare): TurnStep => {
		let heal = 0
		// Mon soin et mon vol de vie avant le plafond de mes PV manquants : plafonnés dans chaque monde (fiche 181, `fateIn`).
		let want = 0
		let absolute: number
		let relative: number
		let supportCost = aidCost
		let supportMask = aidMask
		let cast: ShieldBuff[] | null = null
		// Boucliers actifs encore là après mes relances (`state.shields` sans ceux qu'une relance non cumulable remplace).
		let active: readonly ShieldBuff[] = state.shields
		// Gains de vie max de mes soutiens (PV compris pour `BOOST_MAX_LIFE`) et soin sur la durée, aux statistiques du tour (`ItemCare.careAt`).
		let vitality = 0
		let lifted = 0
		let ticks: number[] | null = null
		let hurt: ReturnType<typeof selfHurtOf> | null
		if (mine !== undefined) ({ heal, want, absolute, relative, supportCost, supportMask, cast, active, vitality, lifted, ticks, hurt } = mine)
		else {
			if (q.supports.length === 0) {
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
				for (const support of q.supports) {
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
							cast.push({ absolute: care.absolute, relative: care.relative, turns: support.turns, item: id, ...(care.returns === undefined ? {} : { returned: care.returns }) })
						}
					}
					supportCost += support.cost
					supportMask |= 1 << env.catalog.chipIndex.get(support.chip)!
				}
				want = heal
				heal = Math.min(Math.max(0, maxLifeOf(env, state) - state.life), heal)
				for (const shield of active) { absolute += shield.absolute; relative += shield.relative }
				// Réduction d'effets ennemie prête à la phase (fiche 143, comme `factsOf`) : mes boucliers, lancés compris, valent `debuff` en espérance.
				if (state.debuff !== undefined) { absolute *= state.debuff; relative *= state.debuff }
				relative = Math.min(100, relative)
			}
			// Effets de mes tirs sur moi (`BookItem.onMe`, après mon soin et sous mes boucliers du tour) : dégâts sûrs (`TurnOutcome.self`) et
			// vulnérabilité posée sur moi, qui me couvre pendant la phase adverse (moteur : bouclier négatif).
			hurt = env.catalog.book.hurtsMe ? hurtOf(env, p, Math.min(maxLifeOf(env, state) + lifted, state.life + heal + vitality), absolute, relative) : null
			// Vol de vie de mes coups directs, plafonné avec mon soin à mes PV manquants.
			if (steal > 0) { heal = Math.min(Math.max(0, maxLifeOf(env, state) - state.life), heal + steal); want += steal }
		}
		const self = hurt === null ? 0 : hurt.damage
		// PV de mon tour : soin et vol de vie (au plus mes PV manquants), plus les PV de mes gains de vie max, qui ne rendent aucun PV manquant.
		const restored = heal + vitality
		// Mes boucliers : retirés coup par coup des plans retenus par la carte (`shieldedExposure`) pour le score et mes PV simulés ; la létalité garde la borne d'une déduction (`bound`), sûre tant que la
		// carte n'optimise pas le plan ennemi sous mon bouclier.
		const bounded = Math.min(danger, absolute + danger * relative / 100)
		let bound = won ? 0 : danger - bounded
		const felt = won || (absolute === 0 && relative === 0) ? null
			: shieldedExposure(env, p.finalCell, p.k, facts.enemies, danger, [...facts.dead, ...fallen], absolute, relative)
		let exposed = felt ?? bound
		const credit = felt === null ? bounded : danger - felt
		// Fiche 175 : au tour joué, une étape sans dégâts en recul qui lance un bouclier (relance comprise) : ce qu'il évite de plus que les boucliers
		// actifs, lu par la pénalité de fuite (`TurnStep.castShield`) ; `outcome.shield` crédite les deux.
		let castShield = 0
		if (cast !== null && cast.length > 0 && p.k === 0 && damage === 0 && retreat) {
			castShield = credit - (bareCredit ??= activeCredit(env, p, facts, danger, fallen))
		}
		// Ma vulnérabilité (`hurt`) relève l'exposition, coup par coup, et la borne létale (au moins l'exposition) ; le crédit de mes boucliers reste.
		if (!won && hurt !== null && (hurt.absolute !== 0 || hurt.relative !== 0)) {
			const weakAbsolute = absolute - hurt.absolute
			const weakRelative = relative - hurt.relative
			const weakBound = boundExposure(danger, weakAbsolute, weakRelative)
			exposed = shieldedExposure(env, p.finalCell, p.k, facts.enemies, danger, [...facts.dead, ...fallen], weakAbsolute, weakRelative) ?? weakBound
			bound = Math.max(weakBound, exposed)
		}
		// Moteur : un bouclier est une statistique, retirée de chaque coup, jamais consommée : actifs puis lancés ce tour, valeurs entières ; ma
		// vulnérabilité y entre en bouclier négatif, pour sa durée.
		const kept: readonly ShieldBuff[] = cast === null ? state.shields : [...active, ...cast]
		const shields: readonly ShieldBuff[] = hurt === null ? kept
			: [...kept, ...hurt.marks.map((mark) => ({ absolute: -mark.absolute, relative: -mark.relative, turns: mark.turns }))]
		// Mon renvoi de la phase (Épine), si j'en ai un.
		const returned = won || !env.catalog.returns ? 0 : returnedDamage(env, returnedOf(kept), danger, rate)
		// Perte attendue (fiche 131) : au plus mes PV à la fin de mon tour (`standing`), le reste est la mort (`TurnOutcome.lossCap`).
		const standing = Math.max(0, state.life + restored - self)
		const loss = env.objective.expectedLoss(exposed, rate)
		const capped = loss > standing
		// Invocation (dernière action) : valeur moyenne du bulbe sur mes PV après mon soin ; sans case valide, ou si le tour gagne (le bulbe ne
		// sert plus), pas d'invocation (`bestSummon` écarte l'étape).
		const summon = q.summon === undefined || won ? null : summonOf(env, q, p.target === null ? 0 : Math.max(0, p.target.life - first), heal - self,
			follow === undefined ? 0 : Math.max(0, follow.target.life - second), capped ? standing : loss)
		const tpUsed = p.combo.tp + (follow === undefined ? 0 : follow.combo.tp) + variant.cost + supportCost + (summon === null ? 0 : summon.chip.cost)
		// Duel (AGGRESSIVE) : limite létale élargie, jamais sous le seuil de PV des boosts ni à 2 x mes PV ou plus. Mes tirs qui me blessent
		// (`self`) la baissent ; s'ils me tuent, le tour est mortel, même gagné (les deux camps meurent).
		const duel = facts.duel
		const worlds = state.worlds
		// Poison posé sur moi qui tombe avant mon prochain tour (fiche 196, `poisonDueOf`) : sans celui des morts et des cibles tuées ; rien au tour
		// gagné, à mon dernier tour du combat (pas de tour suivant) ni quand l'étape lance un antidote (fiche 201, `SupportItem.cleanses`).
		// Fiche 204 : là où il tombe, il est aussi une perte sûre retranchée du score (`poisonLoss` : ses ticks bruts, le soin posé qui le couvre
		// étant rendu dans tous les mondes, au plus mes PV de fin de tour : le moteur n'en retire pas plus), comme mes tirs sur moi. Gagner, tuer
		// son lanceur et l'antidote l'évitent donc pareil, sans crédit à part ; chaque tour simulé paie le tick qui tombe avant son prochain tour.
		let poison = 0
		let poisonLoss = 0
		if (!won && !ending && state.poison !== undefined) {
			const due = poisonDueOf(state, fallen.length === 0 ? facts.dead : [...facts.dead, ...fallen], true, FALL)
			if (FALL.raw > 0 && !q.supports.some((support) => support.cleanses)) { poison = due; poisonLoss = Math.min(standing, FALL.raw) }
		}
		let limit: number
		let lethal: boolean
		let chance: number
		let death: number
		let hitRestored = restored
		let missRestored = restored
		if (worlds === undefined) {
			// Chance d'y mourir (fiche 150, mesurée) : borne et poison / mes PV de fin de tour, sans l'acceptation du duel ; mes tirs qui me tuent : sûre.
			;({ limit, lethal, chance, death } = fateIn(env, duel, won, state.life, restored, self, bound, poison))
		} else {
			// Deux mondes de la phase adverse d'avant (fiche 181, `SimState.worlds`) : la même règle dans chacun (`fateIn`), sur ses PV, mon soin
			// plafonné à ses PV manquants ; mortel s'il l'est dans un monde (celui où il touche), chance et coût pesés par la chance de chaque monde.
			const top = maxLifeOf(env, state)
			hitRestored = Math.min(Math.max(0, top - worlds.hit), want) + vitality
			missRestored = Math.min(Math.max(0, top - worlds.miss), want) + vitality
			const hit = fateIn(env, duel, won, worlds.hit, hitRestored, self, bound, poison)
			const miss = fateIn(env, duel, won, worlds.miss, missRestored, self, bound, poison)
			limit = hit.limit
			lethal = hit.lethal || miss.lethal
			chance = worlds.chance * hit.chance + (1 - worlds.chance) * miss.chance
			death = worlds.chance * hit.death + (1 - worlds.chance) * miss.death
		}
		// Soin crédité : seulement sur les PV manquants au tour réel que l'enchaînement ne m'a pas rendus (fiche 130), soin sur la durée compris (crédité
		// au lancer, comme mon poison ; il rend ses PV aux tours suivants, `nextState`) ; `heal` reste ce que l'état regagne. Les PV d'un gain de vie
		// max comptent en entier, comme un soin : ils me gardent face au danger sans rendre de PV manquant.
		let pending = 0
		if (ticks !== null) for (const tick of ticks) pending += tick
		let outcome: TurnOutcome = {
			damage, heal: Math.min(heal + pending, unhealedOf(env, state)) + vitality, shield: won ? 0 : credit, exposed, ...(rate === undefined ? {} : { rate }),
			...(capped ? { lossCap: standing } : {}), kills: kills || followKills, won, ...(share !== 1 ? { share } : {}), ...(spared > 0 ? { spared } : {}),
			progress, ...(moved ? { shotProgress } : {}), tpSpent: tpUsed, boostsCast: variant.boosts.length,
			...(allyHeal > 0 ? { allyHeal } : {}), ...(allyBoost > 0 ? { allyBoost } : {}), ...(allyGuard > 0 ? { allyGuard } : {}), ...(ordered > 0 ? { ordered } : {}),
			...(kills || followKills ? {
				killed: (kills ? killBaseOf(env, facts, p.target!, regained > 0 ? first - (p.target!.regained ?? 0) : first) * targetWeight : 0) +
					(followKills ? killBaseOf(env, facts, follow!.target, regained > 0 ? second - (follow!.target.regained ?? 0) : second, p.target!) * followWeight : 0)
			} : {}),
			...(regained > 0 ? { regained } : {})
		}
		if (self > 0) outcome = { ...outcome, self }
		if (friendly !== null) outcome = { ...outcome, allyHurt: friendly.hurt, allyLoss: friendly.loss }
		const judged = duel !== null && duel.riskScale !== 1
			? { ...outcome, exposed: exposed * duel.riskScale, ...(capped ? { lossCap: standing * duel.riskScale } : {}) } : outcome
		// La valeur moyenne du bulbe invoqué (mes poids, `summonValue`) s'ajoute au score : ni progrès ni victoire par elle (le danger de ma case reste exposé).
		// Coût de mort et prix du collatéral retranchés : portés sur l'étape pour le journal (fiche 323, `unchosen`), sans autre lecteur.
		let score = env.objective.score(judged) - death + (summon?.value.total ?? 0)
		if (returned > 0) score += env.objective.dealt(returned)
		if (self > 0) score -= env.objective.sureLoss(self)
		if (poisonLoss > 0) score -= env.objective.sureLoss(poisonLoss)
		if (friendly !== null) score -= friendly.loss
		// Réduction d'effets lancée (fiche 152) : le poison qu'elle retire à sa cible, au prix de mes dégâts.
		if (variant.release !== undefined) score -= releaseCost(env, variant.release.lost)
		// Coups de zone ennemis sur ma case finale qui toucheraient mes entités amies (fiche 308) : leur perte attendue, au tour joué.
		let collateral = 0
		if (env.collateral !== undefined && p.k === 0 && !won) {
			collateral = env.collateral(p.finalCell)
			score -= collateral
		}
		// Mon dernier tour du combat (fiche 156, `BeamEnd.ts`) : l'étape vaut l'issue, la victoire à sa chance moins ma mort à la sienne (fiche 150 :
		// borne / mes PV de fin de tour, sans l'acceptation du duel, qui n'échange des PV que contre des dégâts ; deux mondes, fiche 181) ; rien d'autre.
		if (ending) {
			death = worlds === undefined ? lastDeath(env, state.life, restored, self, bound)
				: worlds.chance * lastDeath(env, worlds.hit, hitRestored, self, bound) + (1 - worlds.chance) * lastDeath(env, worlds.miss, missRestored, self, bound)
			score = endScore(env, facts, p) - death
			collateral = 0
		}
		// Mise à mort au jet incertain (fiche 119) : score = P × monde gagné + (1 − P) × monde raté (ci-dessus). Monde gagné : la cible meurt (ses
		// PV en dégâts, prime de mise à mort), rien d'exposé, ni bouclier crédité, ni invocation, ni collatéral ; mort seulement si mes tirs me
		// tuent (`fateIn`) ; mes pertes sûres (mes tirs sur moi, mes amis touchés, réduction d'effets) dans les deux mondes.
		// Fiche 185 : la cible n'est pas le dernier ennemi ; le monde tué est l'étape où elle meurt à coup sûr (`killed` : ses PV en dégâts, prime,
		// sa part ôtée du danger de ma case, ma mort et mon invocation lues dans ce monde) ; rang, létalité et état suivant restent du monde raté.
		let win: StepWin | undefined
		const cells = view === undefined ? `${p.finalCell.id}:${p.shotCell.id}:` : view.prefix
		if (odds !== null && !last) {
			// Le monde tué reprend ce qu'en a lu ce monde et que la mise à mort ne change pas (`KilledTwin`) ; sans vue (repli, suite relue), aussi
			// faits, danger de la case avant la mise à mort, distance et progrès (fiche 188 : chaque mise à mort d'un tour simulé a son monde tué).
			const other = (killedReader ??= stepReaderOf(env, p, view ?? { facts: read, danger: cellDanger, distance, progress, prefix: cells }, groupName,
				{ phase, cellDanger, friendly, zone, shotProgress: moved ? shotProgress : undefined }))(
				q, { heal, want, absolute, relative, supportCost, supportMask, cast, active, vitality, lifted, ticks, hurt })
			score = odds.chance * other.score + (1 - odds.chance) * score
			// Fiche 204 : perte sûre du poison posé de chaque monde, à sa chance (le monde tué ne paie pas celui de la cible).
			poisonLoss = odds.chance * (other.poisonLoss ?? 0) + (1 - odds.chance) * poisonLoss
			win = { chance: odds.chance, score: env.objective.score({ ...other.outcome, exposed: 0, shield: 0, lossCap: undefined }), missed: lost, last }
		} else if (odds !== null) {
			// Monde gagné : la cible incertaine y meurt (poids 1, fiche 190) ; la cible achevée d'une suite garde sa chance de vie.
			const wonWeight = follow === undefined ? 1 : targetWeight
			const wonFirst = follow === undefined ? (p.target!.support === true ? 0 : p.target!.life) : first
			const wonSecond = follow === undefined ? 0 : follow.target.support === true ? 0 : follow.target.life
			const firstEaten = !facts.regaining ? 0 : eatenOf(p.target!, wonFirst)
			const secondEaten = !facts.regaining || follow === undefined ? 0 : eatenOf(follow.target, wonSecond)
			const wonRegained = firstEaten * wonWeight + secondEaten
			// Base de la prime (fiche 193) : la cible incertaine est le dernier ennemi ; la cible achevée d'une suite ne l'est pas.
			const wonKilled = killBaseOf(env, facts, p.target!, wonFirst - firstEaten) * wonWeight +
				(follow === undefined ? 0 : killBaseOf(env, facts, follow.target, wonSecond - secondEaten, p.target!))
			const wonOrdered = orderedOf(wonFirst)
			const wonSpared = env.team === undefined ? 0 : sparedOf(env, state.enemies, p.k, wonIds(), weightsOf(facts, p, wonWeight, 1))
			const value = env.objective.score({
				damage: wonFirst * wonWeight + wonSecond + (zone === null ? 0 : zone.damage), heal: outcome.heal, shield: 0, exposed: 0, kills: true, won: true,
				...(share !== 1 ? { share } : {}), progress, tpSpent: tpUsed, boostsCast: variant.boosts.length,
				...(allyHeal > 0 ? { allyHeal } : {}), ...(allyBoost > 0 ? { allyBoost } : {}), ...(allyGuard > 0 ? { allyGuard } : {}),
				...(wonOrdered > 0 ? { ordered: wonOrdered } : {}), killed: wonKilled, ...(wonRegained > 0 ? { regained: wonRegained } : {}),
				...(wonSpared > 0 ? { spared: wonSpared } : {})
			})
			let wonScore = value
			if (self > 0) {
				wonScore -= (worlds === undefined ? fateIn(env, duel, true, state.life, restored, self, 0).death
					: worlds.chance * fateIn(env, duel, true, worlds.hit, hitRestored, self, 0).death +
						(1 - worlds.chance) * fateIn(env, duel, true, worlds.miss, missRestored, self, 0).death) + env.objective.sureLoss(self)
			}
			if (friendly !== null) wonScore -= friendly.loss
			if (variant.release !== undefined) wonScore -= releaseCost(env, variant.release.lost)
			score = odds.chance * wonScore + (1 - odds.chance) * score
			// Fiche 204 : le monde gagné ne paie pas le poison posé (le combat s'arrête), le monde raté si.
			poisonLoss *= 1 - odds.chance
			win = { chance: odds.chance, score: value, missed: lost, last }
		}
		// Nom du groupe : (cible, combo) puis, avec une suite, (cible de la suite, son combo) ; même nom que `followOf` sans soutien.
		const actions = groupName ?? `${p.target?.enemy.id ?? "-"}:${signatureOf(p.combo)}:${p.variantIdx}:${supportMask}` +
			(p.allyAid === undefined ? "" : `:a${p.allyAid.ally.entity.id}`) +
			(follow === undefined ? "" : `>${follow.target.enemy.id}:${signatureOf(follow.combo)}`)
		const group = summon === null ? actions : `${actions}:S${q.summon!.option.chipIdx}`
		return {
			target: p.target, shotCell: p.shotCell, finalCell: p.finalCell, beforeMp: p.beforeMp, afterMp: p.afterMp, combo: p.combo, net: p.net,
			boosts: variant.boosts, supports: q.supports, allyAid: p.allyAid ?? null, shields, tpGain: variant.tpGain, tpUsed, danger, cellDanger, outcome, restored,
			...(lifted > 0 ? { lifted } : {}), ...(vitality > 0 ? { vitality } : {}), ...(ticks === null ? {} : { ticks }), castShield,
			retreat, certain, ...(win === undefined ? {} : { win }), lethal, ...(lethal ? { death: chance } : {}), limit, ...(poison > 0 ? { poison } : {}), ...(poisonLoss > 0 ? { poisonLoss } : {}),
			deathCost: death, collateral, score, fleePenalty: 0,
			idleCredit: p.combo.items.length === 0 ? p.idleCredit : 0,
			key: summon === null ? cells + group : `${cells}${group}@${summon.cell.id}`, group, plan: q, summon,
			follow: follow === undefined ? null : { target: follow.target, combo: follow.combo, net: follow.net, damage: second },
			...(zone === null ? {} : { zone: zone.hurts }), ...(guardPhases === undefined ? {} : { guardPhases }), ...(returned > 0 ? { returned } : {})
		}
	}
}

/**
 * Fiche 175 : danger qu'évitent les seuls boucliers actifs sur la case finale de `p` (le crédit `outcome.shield` d'une étape sans soin ni bouclier
 * lancé, même calcul que `stepReaderOf`) : `TurnStep.castShield` en est l'écart.
 */
function activeCredit(env: BeamEnv, p: Plan, facts: StateFacts, danger: number, fallen: readonly number[]): number {
	const absolute = facts.absolute
	const relative = Math.min(100, facts.relative)
	if (absolute === 0 && relative === 0) return 0
	const felt = shieldedExposure(env, p.finalCell, p.k, facts.enemies, danger, [...facts.dead, ...fallen], absolute, relative)
	return felt === null ? Math.min(danger, absolute + danger * relative / 100) : danger - felt
}

/** Étape du plan `p` : sa lecture sans soins, boucliers ni invocation (`stepReaderOf`), finie sur `p` lui-même. */
export function stepOf(env: BeamEnv, p: Plan, view?: CellView, groupName?: string): TurnStep {
	return stepReaderOf(env, p, view, groupName)(p)
}

/**
 * Étape sans tir du plan `p` (`p.target` null : combo vide, ni soutien, ni aide d'allié, ni suite, ni invocation, ni réduction d'effets) reprise de
 * `base`, l'étape sans tir d'une autre variante de boost sur la même case (même état, même tour, même vue) : `stepOf(env, p, view, groupName)` à
 * l'identique, sans la relire. Sans cible, `stepReaderOf` ne lit la variante que par ce qui est repris ici : boosts, PT gagnés et dépensés
 * (`outcome.tpSpent`, `boostsCast`, que l'objectif ne lit pas), crédit d'un boost sans tir (`idleCredit`), groupe, clé et plan. Le vol de vie, le
 * soin, les entraves posées (`phaseEnemiesOf`), mes tirs sur moi et sur mes amis demandent une cible ou un soutien ; `endScore` rend 0 sans cible.
 */
export function idleStepFrom(base: TurnStep, p: Plan, groupName: string): TurnStep {
	const variant = p.variant
	const tpUsed = p.combo.tp + variant.cost
	return {
		...base, combo: p.combo, net: p.net, boosts: variant.boosts, supports: p.supports, tpGain: variant.tpGain, tpUsed,
		outcome: { ...base.outcome, tpSpent: tpUsed, boostsCast: variant.boosts.length }, idleCredit: p.idleCredit,
		key: base.key.slice(0, base.key.length - base.group.length) + groupName, group: groupName, plan: p
	}
}
