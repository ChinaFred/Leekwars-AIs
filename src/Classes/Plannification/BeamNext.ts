// @version:5.8
// file version: 40
import { type Buff, cooldownAfterCast } from "./BookCatalog.js"
import { type BookItem, selfGain, selfGainOf } from "./BookItem.js"
import { type BookQuery, type Combo, shapeOf } from "./CombatBook.js"
import { type Boost, CRITICAL_FACTOR, type Stats, criticalChanceOf } from "./BookDamage.js"
import { STEP_RELATIVE } from "../Context/ShotPlan.js"
import { type ExposedMark, type PendingPoison, type SimEnemy, type SimState, TURN_WEIGHTS, type TurnStep
} from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import {
	type TwoWorlds, blowOf, factsOf, fallenWith, killSummonsOfDead, maxLifeOf, poisonDueOf, purgedState, regainedPart, targetOf, unhealedOf, wisdomOf
} from "./BeamFacts.js"
import { type BulbsRound, bulbsRound } from "./BeamSummon.js"
import { allyHealAfter } from "./BeamAllyHeal.js"
import { aidTargetsAfter } from "./BeamAllyAids.js"
import { phaseSteals } from "./BeamSteal.js"
import { debuffAt, enemyShacklesOn, phaseEnemiesOf, shackledAfter, weakeningOf, wisdomKeepOf } from "./BeamShackle.js"
import { carries, finishedOf } from "./BeamKill.js"
import { ANTIDOTE_CAST_CHANCE } from "../Context/StatEffects.js"
import { phaseHealOf } from "../Context/HealModel.js"
import { LOSS_HIT_SHARE } from "../Context/EnemyProfile.js"
import { swapMaskOf } from "./BookSwap.js"

/** État simulé qui suit une étape (`nextState`) : tour des ennemis, poison, effets, PV, et dégâts des tours au-delà de l'horizon. */

/** Ticks `a` et `b` additionnés tick par tick (`a[0]` avec `b[0]`) ; null si les deux sont vides. */
function mergeTicks(a: readonly number[] | undefined | null, b: readonly number[] | undefined | null): number[] | null {
	if ((a === undefined || a === null || a.length === 0) && (b === undefined || b === null || b.length === 0)) return null
	const merged: number[] = []
	for (const ticks of [a, b]) if (ticks !== undefined && ticks !== null) ticks.forEach((tick, i) => { merged[i] = (merged[i] ?? 0) + tick })
	return merged
}

/**
 * Passage d'un tour simulé au suivant pour le poison (moteur : un tick au début de chaque tour de la cible, `Entity.startTurn` ; les
 * effets d'un lanceur mort sont retirés, `Entity.die`). `pending` : poison à venir de l'état ; `fresh` : ticks suivants du plan de
 * chaque ennemi sur ma case finale (`EnemyThreat.later`, son 1er tick est dans le danger) ; `gone` : ennemis morts de l'état ou tués
 * par mon tour, dont le poison ne tombe plus. Rend le poison qui tombe au début de mon prochain tour et celui qui reste à venir.
 */
export function nextPoison(
	pending: readonly PendingPoison[], fresh: ReadonlyArray<{ readonly enemyId: number; readonly later: readonly number[] }>,
	gone: readonly number[]
): { due: number; pending: readonly PendingPoison[] } {
	let due = 0
	const left: PendingPoison[] = []
	for (const entry of pending) {
		if (gone.includes(entry.enemyId)) continue
		due += entry.ticks[0] ?? 0
		if (entry.ticks.length > 1) left.push({ ...entry, ticks: entry.ticks.slice(1), ...(entry.cover === undefined ? {} : { cover: entry.cover.slice(1) }) })
	}
	for (const part of fresh) if (!gone.includes(part.enemyId) && part.later.length > 0) left.push({ enemyId: part.enemyId, ticks: part.later })
	return { due, pending: left }
}

/**
 * Vulnérabilités sur `enemy` au début de mon tour simulé suivant (moteur : un effet perd un tour au début du tour de son lanceur, disparaît
 * à 0) : celles qu'il portait, un tour de moins, et celles que les lancers `casts` (indices de `items`, la liste de sa sorte) viennent de
 * poser (`BookItem.poses`, × critique espéré `critical` : cumulables, une par lancer ; sinon une par item, qui remplace la précédente). Seules
 * restent celles qui couvrent encore ce tour ; undefined s'il n'en reste aucune.
 */
function exposedAfter(enemy: SimEnemy, items: readonly BookItem[], casts: readonly number[], critical: number): readonly ExposedMark[] | undefined {
	if (enemy.exposed === undefined && !casts.some((index) => items[index]!.poses !== undefined)) return undefined
	const factor = 1 + (CRITICAL_FACTOR - 1) * critical
	const fresh: ExposedMark[] = []
	const placed = new Set<number>()
	for (const index of casts) {
		const poses = items[index]!.poses
		if (poses === undefined) continue
		for (const step of poses) {
			if (!step.stacks && placed.has(index)) continue
			const value = step.value * factor
			fresh.push({ item: index, relative: step.kind === STEP_RELATIVE ? value : 0, absolute: step.kind === STEP_RELATIVE ? 0 : value, turns: step.turns - 1, stacks: step.stacks })
		}
		placed.add(index)
	}
	const kept = (enemy.exposed ?? []).map((mark) => ({ ...mark, turns: mark.turns - 1 }))
		.filter((mark) => mark.stacks || !placed.has(mark.item))
	const marks = [...kept, ...fresh].filter((mark) => mark.turns > 0)
	return marks.length === 0 ? undefined : marks
}

/**
 * Case d'un ennemi après son tour, mémoïsée par (case de l'ennemi, ses PM, son id, ma case finale) pour la durée du faisceau :
 * plusieurs étapes d'un même nœud finissent sur la même case, et les nœuds d'un niveau partagent leurs ennemis. L'hypothèse
 * (`env.mover`) ne lit que ces quatre valeurs et le terrain, immobile pendant la planification. `less` : PM que mes entraves lui ôtent
 * pendant cette phase (fiche 143).
 */
const moved = new WeakMap<BeamEnv, Map<number, Cell>>()
export function moveEnemy(env: BeamEnv, enemy: SimEnemy, me: Cell, less = 0): Cell {
	let memo = moved.get(env)
	if (memo === undefined) moved.set(env, memo = new Map())
	const mp = Math.max(0, enemy.enemy.mp - less)
	const key = (((enemy.enemy.id ?? 0) * 4096 + enemy.cell.id) * 4096 + me.id) * 128 + mp
	let cell = memo.get(key)
	if (cell === undefined) memo.set(key, cell = env.mover({ cell: enemy.cell, mp, id: enemy.enemy.id }, me))
	return cell
}

const NO_BUFFS: readonly Buff[] = []

/**
 * Bonus de force que mes tirs d'arme du tour posent sur moi (`BookItem.self`, combo puis suite) : un par arme à bonus, `selfGain` de ses
 * tirs, durée de l'effet (le tour du tir compris), marqué de l'arme (`Buff.item`). Épée large, deux tirs : +80 pour le reste du tour et
 * le tour suivant. Limite : un bonus non cumulable encore actif est compté en plus dans la table du tour (aucune arme du jeu).
 */
function firedBuffs(items: readonly BookItem[], step: TurnStep): Buff[] {
	const shots = new Map<number, number>()
	const count = (combo: Combo): void => {
		for (const index of combo.items) if (items[index]!.self !== undefined) shots.set(index, (shots.get(index) ?? 0) + 1)
	}
	count(step.combo)
	if (step.follow !== null) count(step.follow.combo)
	return [...shots].map(([item, n]) => ({ stat: "strength", value: selfGain(items[item]!, n), turns: items[item]!.self!.turns, item }))
}

/** Ce qu'un ennemi regagne à une phase adverse simulée (`phaseGains`) : soin, vitalité, et recharge de ses puces de soin après la phase. */
interface PhaseGain { readonly heal: number; readonly vitality: number; readonly ready?: readonly number[] }

/**
 * Soin de chaque ennemi vivant à la phase adverse qui suit mon tour simulé `k` (fiche 149, `HealModel.phaseHealOf`) : son paquet, plafonné à ses PV
 * manquants `max − lives` (même rang que `enemies`), × la part apprise, et sa vitalité ; puis (fiche 142, `BeamEnv.nurses` ; archive : 777 bandages
 * de bulbes ennemis sur leur poireau, 26 sur eux-mêmes) le soin de chacun de ses bulbes vivants (PV `lives` après mon tour ; hors de l'état :
 * vivant) tant qu'il lui manque des PV après les soins d'avant ; un bulbe qui soigne son invocateur ne se soigne pas. Null sans soin ennemi ;
 * plafond final aux PV manquants : à l'appelant.
 */
function phaseGains(env: BeamEnv, enemies: readonly SimEnemy[], lives: readonly number[], maxes: readonly number[], k: number): Array<PhaseGain | null> | null {
	const heals = env.heals
	const nurses = env.nurses
	if (heals === undefined && nurses === undefined) return null
	const gains: Array<PhaseGain | null> = enemies.map((enemy, i) => {
		const model = heals?.get(enemy.enemy.id)
		return model === undefined || !(lives[i]! > 0) ? null : phaseHealOf(model, enemy.ready, k, lives[i]!, maxes[i]!)
	})
	if (nurses === undefined) return gains
	enemies.forEach((owner, o) => {
		const list = nurses.get(owner.enemy.id)
		const max = maxes[o]!
		if (list === undefined || !(lives[o]! > 0) || !Number.isFinite(max)) return
		for (const nurse of list) {
			const j = enemies.findIndex((enemy) => enemy.enemy.id === nurse.id)
			if (j >= 0 && !(lives[j]! > 0)) continue
			const own = gains[o]
			if (!(max - lives[o]! - (own?.heal ?? 0) > 0)) break
			gains[o] = { heal: (own?.heal ?? 0) + nurse.heal, vitality: own?.vitality ?? 0, ...(own?.ready === undefined ? {} : { ready: own.ready }) }
			if (j >= 0) gains[j] = null
		}
	})
	return gains
}

/**
 * Deux mondes de mes PV au début du tour simulé qui suit `step` (fiche 181) : la phase adverse me touche ou non. S'il touche, je perds
 * `LOSS_HIT_SHARE` × l'exposition (part du danger annoncé prise quand il touche, a priori de la fraction apprise) ; la chance qu'il touche est
 * la perte attendue du score / cette perte, si bien que la moyenne des deux mondes reste la perte attendue. `rest` : mes PV avant la perte de
 * l'exposition (poison qui tombe déjà retiré, à la perte attendue) ; `tick` : soin sur la durée qui tombe à ce début de tour. Mesuré (archive
 * v20 à v33, 1 854 tours exposés à 100 ou plus, chaque version jugée hors de l'échantillon) : Brier du drapeau « PV après la phase < exposition »
 * 0,085 sur la vie moyenne, 0,065 en deux mondes ; chance de mort du tour suivant 0,0269 → 0,0256. Un poireau seulement : la part prise quand il
 * touche est mesurée sur nos poireaux ; un bulbe garde une seule perte attendue, à sa fraction (fiche 179 : ses deux mondes, mesurés sur nos
 * bulbes, baissent le Brier du drapeau mortel mais pas l'erreur de sa chance de mort hors version, non gardés). Absent : un seul monde (tour
 * gagné, rien d'exposé, perte attendue nulle, ou ennemi qui prend au moins cette part à chaque phase).
 */
function worldsAfter(env: BeamEnv, step: TurnStep, rest: number, tick: number, maxLife: number): TwoWorlds | undefined {
	const exposed = step.outcome.exposed
	if (env.death !== undefined || step.outcome.won || !(exposed > 0)) return undefined
	const mean = env.objective.expectedLoss(exposed, step.outcome.rate)
	const struck = LOSS_HIT_SHARE * exposed
	if (!(mean > 0) || mean >= struck) return undefined
	return {
		chance: mean / struck,
		hit: Math.min(maxLife, Math.min(maxLife, Math.max(1, rest - struck)) + tick),
		miss: Math.min(maxLife, Math.min(maxLife, Math.max(1, rest)) + tick)
	}
}

/**
 * Chance de vie de chaque ennemi de `state` après mon étape `step` (fiche 190, `SimEnemy.alive`, même rang que `state.enemies`, absente : 1) ;
 * null si toutes valent 1. Mise à mort au jet incertain (`TurnStep.win`, de chance q, sa chance de vie a comprise : `BeamKill.stepOddsOf`) : l'état suivant est
 * le monde raté, où sa cible (et ses invocations, qui meurent avec elle) ne vit plus qu'à a − q = a × (1 − chance au jet) ; dernier ennemi :
 * l'état suivant est pesé par 1 − q (`SimState.alive`), elle y vit à (a − q) / (1 − q). Les autres gardent la leur.
 */
function alivesAfter(env: BeamEnv, state: SimState, step: TurnStep): Array<number | undefined> | null {
	const win = step.win
	let alives: Array<number | undefined> | null = null
	for (const enemy of state.enemies) if (enemy.alive !== undefined) { alives = state.enemies.map((other) => other.alive); break }
	if (win === undefined) return alives
	const target = step.follow !== null ? step.follow.target : step.target!
	const living = target.alive ?? 1
	const q = win.chance
	// Part de sa chance de vie qui reste : (a − q) / a, et au dernier ennemi / (1 − q) ; rien ne change au dernier ennemi qui vivait à coup sûr.
	if (win.last && living === 1) return alives
	alives ??= state.enemies.map((other) => other.alive)
	for (const id of fallenWith(factsOf(env, state), target)) {
		const i = state.enemies.findIndex((enemy) => enemy.enemy.id === id)
		if (i < 0) continue
		const a = alives[i] ?? 1
		alives[i] = state.enemies[i] === target ? (win.last ? (a - q) / (1 - q) : a - q) : a * (living - q) / (living * (win.last ? 1 - q : 1))
	}
	return alives
}

/**
 * État simulé après `step` (mon tour, celui de mes bulbes, le soin de mes poireaux alliés soigneurs, la phase adverse) ; `allies` : valeur du tour
 * de mes bulbes et de ce soin pour moi ; `beyond` : dégâts pondérés que mes bonus encore actifs apportent au-delà de ce tour (`beyondDamage`).
 */
export function nextState(env: BeamEnv, state: SimState, step: TurnStep): { state: SimState; allies: number; beyond: number } {
	const { catalog } = env
	const used = new Set<Chip>()
	const follow = step.follow
	for (const index of step.combo.items) { const ref = catalog.book.items[index]!.ref; if (!catalog.book.items[index]!.isWeapon) used.add(ref as Chip) }
	if (follow !== null) for (const index of follow.combo.items) if (!catalog.book.items[index]!.isWeapon) used.add(catalog.book.items[index]!.ref as Chip)
	for (const boost of step.boosts) used.add(boost.chip)
	// Saut de l'étape (fiche 144) : sa recharge part, ses effets sur moi durent comme un boost.
	const leap = step.plan.variant.leap
	if (leap !== undefined) used.add(leap.chip)
	// Réduction d'effets lancée (fiche 152) : sa recharge part ; sa cible garde ses effets réduits (`SimEnemy.released`) et le poison réduit.
	const release = step.plan.variant.release
	if (release !== undefined) used.add(release.item.chip)
	for (const support of step.supports) used.add(support.chip)
	if (step.allyAid !== null) used.add(step.allyAid.chip)
	if (step.summon !== null) used.add(step.summon.chip)
	// Une puce une fois par combat lancée ne revient pas (`cooldownAfterCast` : Infinity).
	const cooldowns = catalog.chips.map((chip, i) => used.has(chip) ? cooldownAfterCast(chip.cooldown) : Math.max(0, state.cooldowns[i]! - 1))
	// PV après mon tour : la cible perd mes dégâts directs et, avec une suite, la cible de la suite les siens (mêmes calculs que `stepOf`) ;
	// mon poison ne retire rien au lancer (`blowOf`).
	const blow = step.target === null ? null : blowOf(step.target, step.combo, step.net)
	const followBlow = follow === null ? null : blowOf(follow.target, follow.combo, follow.net)
	// Les autres ennemis des zones de mes lancers perdent ce que la somme de zone leur retire (fiche 145, `TurnStep.zone`).
	const zone = step.zone
	// Mise à mort au jet incertain (fiche 119, `TurnStep.win`) : l'état suivant est celui du monde raté, sa cible perd les PV de ce monde
	// (`StepWin.missed` ; fiches 185 et 186 : ses PV à P = 1 à l'arrondi près, `missedLoss`).
	const win = step.win
	const lives = state.enemies.map((enemy, i) => enemy === step.target ? Math.max(0, enemy.life - (win !== undefined && follow === null ? win.missed : blow!.now))
		: follow !== null && enemy === follow.target ? Math.max(0, enemy.life - (win !== undefined ? win.missed : followBlow!.now))
		: Math.max(0, enemy.life - (zone?.[i] ?? 0)))
	killSummonsOfDead(env, state.enemies, lives)
	// Chance de vie de chaque ennemi après mon tour (fiche 190, `SimEnemy.alive`) ; null : tous à 1.
	const alives = alivesAfter(env, state, step)
	const round: BulbsRound = step.summon !== null || state.bulbs.length > 0 ? bulbsRound(env, state, step, lives, alives)
		: { bulbs: state.bulbs, allies: 0, heal: 0, buffs: [] }
	// Soin d'un poireau allié soigneur (fiche 136, `allyHealAfter`) : il joue après mes bulbes, sur mes PV manquants après leur soin ; même règle que
	// leur soin sur moi (PV de l'état suivant, PV manquants du tour réel, valeur au poids de mon soin personnel). Rien si mon tour gagne le combat.
	// Ma vie max après mon tour : celle de l'état, plus les gains de vie max de mes soutiens (`ItemCare.ts`, jamais plafonnés).
	const maxLife = maxLifeOf(env, state) + (step.lifted ?? 0)
	const aided = env.allyHealers === undefined || step.outcome.won ? 0 : allyHealAfter(env, step.finalCell, step.plan.k,
		maxLife - Math.min(maxLife, state.life + step.restored - (step.outcome.self ?? 0) + round.heal))
	const received = round.heal + aided
	// Mon poison (posé avant et ce tour) : un tick au début du tour de chaque ennemi, après mes bulbes, avant qu'il joue et se soigne
	// (`Entity.startTurn`) ; le reste à venir passe à l'état suivant (`SimEnemy.poisoned`).
	const later: Array<readonly number[] | undefined> = new Array(state.enemies.length)
	let poisonedDead = false
	state.enemies.forEach((enemy, i) => {
		const reduced = release !== undefined && enemy.enemy.id === release.enemyId ? release.poisoned : enemy.poisoned
		const ticks = mergeTicks(reduced, enemy === step.target ? blow!.ticks : follow !== null && enemy === follow.target ? followBlow!.ticks : null)
		if (ticks === null || !(lives[i]! > 0)) return
		lives[i] = Math.max(0, lives[i]! - ticks[0]!)
		if (lives[i] === 0) poisonedDead = true
		else if (ticks.length > 1) later[i] = ticks.slice(1)
	})
	if (poisonedDead) killSummonsOfDead(env, state.enemies, lives)
	// Bonus de force posés sur moi par mes tirs d'arme du tour (`firedBuffs`) : décomptés comme les boosts. Un bonus non cumulable remplace
	// celui de la même arme encore actif.
	const fired = catalog.book.selfBoosted ? firedBuffs(catalog.book.items, step) : NO_BUFFS
	const kept = fired.length === 0 ? state.buffs
		: state.buffs.filter((buff) => buff.item === undefined || catalog.book.items[buff.item]!.self!.stacks || !fired.some((f) => f.item === buff.item))
	// Affranchissement lancé ce tour (`BoostItem.frees`) : mes entraves réductibles sont retirées (`BeamVariants.freedOf`).
	const carried = catalog.freeing === true && step.boosts.some((boost) => boost.frees === true) ? kept.filter((buff) => !(buff.value < 0) || buff.locked === true) : kept
	// Les boosts de mes bulbes sur moi arrivent après mon tour : ajoutés après le décompte, ils valent pour mes tours suivants. `active` :
	// bonus que les lectures de mon tour comptaient (actifs et lancés), `posed` : posés pendant (tirs d'arme) ou après (bulbes) ; tous
	// avec leurs tours restants à partir du tour suivant (`beyondDamage`).
	const remaining = (list: readonly Buff[]): Buff[] => list.map((buff) => ({ ...buff, turns: buff.turns - 1 })).filter((buff) => buff.turns > 0)
	const active = remaining([...carried, ...step.boosts.map((boost) => ({ stat: boost.stat, value: boost.gain, turns: boost.turns })), ...(leap?.buffs ?? [])])
	const posed = remaining(fired).concat(round.buffs)
	const buffs = [...active, ...posed]
	// Seule la durée fait tomber un bouclier (rien n'est consommé).
	const shields = step.shields.map((shield) => ({ ...shield, turns: shield.turns - 1 })).filter((shield) => shield.turns > 0)
	const bulbs = round.bulbs
	// Cibles de mes soutiens d'allié à l'état suivant (fiche 318) : ce que mon aide leur a donné, mes bulbes à leur case simulée, la durée.
	const aidTargets = aidTargetsAfter(env, state, step, bulbs)
	const allies = aided > 0 ? round.allies + env.objective.score({
		damage: 0, heal: aided, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0
	}) : round.allies
	// Vulnérabilités que mes tirs du tour posent sur la cible (et celle de la suite) ou qu'elle porte encore (`exposedAfter`).
	const book = catalog.book
	let critical = 0
	if (book.posing !== 0) {
		let agility = catalog.base.agility
		for (const buff of [...state.buffs, ...step.plan.variant.buffs]) if (buff.stat === "agility") agility += buff.value
		critical = criticalChanceOf(agility)
	}
	const exposedOf = (enemy: SimEnemy): readonly ExposedMark[] | undefined => {
		if (book.posing === 0) return undefined
		const items = book.summonItems !== undefined && enemy.enemy.summoned === true ? book.summonItems : book.items
		const casts = enemy === step.target ? step.combo.items : follow !== null && enemy === follow.target ? follow.combo.items : []
		return exposedAfter(enemy, items, casts, critical)
	}
	// Entraves de la phase (fiche 143, `phaseEnemiesOf`) : celles que l'ennemi porte et celles que mes tirs du tour posent ; il marche de ses PM
	// réduits, et celles qui durent encore couvrent la phase suivante (`shackledAfter`). Les lectures de la phase lisent ces ennemis.
	const phase = phaseEnemiesOf(env, step.plan)
	const during = phase ?? state.enemies
	// Vie max que mes lancers du tour retirent (fiche 145, `BookItem.nova`) : critique espéré, au plus les PV manquants après mes dégâts,
	// rien sur une cible invincible ; elle plafonne son soin simulé (`SimEnemy.maxLife`).
	const novaOf = (enemy: SimEnemy, hurt: number): number | undefined => {
		const base = enemy.maxLife ?? enemy.enemy.maxLife
		const combo = enemy === step.target ? step.combo : follow !== null && enemy === follow.target ? follow.combo : null
		if (combo === null || !catalog.book.novas || !Number.isFinite(base) || targetOf(env, state, enemy, step.plan.k).invincible === true) return enemy.maxLife
		const items = catalog.book.summonItems !== undefined && enemy.enemy.summoned === true ? catalog.book.summonItems : catalog.book.items
		let nova = 0
		for (const index of combo.items) nova += items[index]!.nova ?? 0
		if (!(nova > 0)) return enemy.maxLife
		let agility = catalog.base.agility
		for (const buff of [...state.buffs, ...step.plan.variant.buffs]) if (buff.stat === "agility") agility += buff.value
		nova *= 1 + (CRITICAL_FACTOR - 1) * criticalChanceOf(agility)
		return base - Math.min(nova, Math.max(0, base - hurt))
	}
	// Vie max de chaque ennemi après mes lancers (`novaOf`) : plafond de son soin de la phase (`phaseGains`).
	const novas = state.enemies.map((enemy, i) => novaOf(enemy, lives[i]!))
	const maxes = state.enemies.map((enemy, i) => {
		const base = novas[i] ?? enemy.enemy.maxLife
		return Number.isFinite(base) ? Math.max(lives[i]!, base) : lives[i]!
	})
	const gains = phaseGains(env, state.enemies, lives, maxes, step.plan.k)
	// Vol de vie de ses coups sur moi (fiche 218, `phaseSteals`) : sa perte attendue sur moi × sagesse / 1000, et le soin de ses critiques.
	const stolen = env.steals === undefined ? null : phaseSteals(env, state, step, lives, during)
	const wise = catalog.book.wisdomBinding
	const enemies = state.enemies.map((enemy, i): SimEnemy => {
		const hurt = lives[i]!
		// Phase adverse : un ennemi vivant regagne son paquet de soin et son vol de vie, plafonnés ensemble à ses PV manquants, et sa vitalité (vie
		// max et PV) ; un mort ne se soigne pas : une mise à mort de ce tour reste une mise à mort. Le tour simulé suivant (victoire) lit ces PV ; les PV
		// regagnés sont gardés à part (`SimEnemy.regained`) : les dégâts suivants les retirent d'abord, sans crédit ni prime de mise à mort. Avec le
		// soin de ses bulbes vivants s'il est encore blessé (`phaseGains`, fiche 142).
		const gain = gains?.[i] ?? null
		// Entrave de sagesse de la phase (Lavage de cerveau, `wisdomKeepOf`) : son soin, sa vitalité et son vol de vie en baissent.
		const keep = !wise || phase === null || (gain === null && stolen === null) ? null : wisdomKeepOf(during[i]!.shackled, enemy.enemy.wisdom)
		const vitality = keep === null ? gain?.vitality ?? 0 : (gain?.vitality ?? 0) * keep.heal
		const max = maxes[i]! + vitality
		const life = !(hurt > 0) ? 0 : keep === null ? Math.min(max, hurt + vitality + (gain?.heal ?? 0) + (stolen?.[i] ?? 0))
			: Math.min(max, hurt + vitality + (gain?.heal ?? 0) * keep.heal + (stolen?.[i] ?? 0) * keep.steal)
		const maxLife = vitality > 0 ? max : novas[i]
		const ready = gain?.ready ?? enemy.ready
		if (!(life > 0)) return { enemy: enemy.enemy, life, cell: enemy.cell }
		const alive = alives?.[i]
		const marks = during[i]!.shackled
		const cell = moveEnemy(env, enemy, step.finalCell, marks === undefined ? 0 : weakeningOf(marks).mp)
		const poisoned = later[i]
		const exposed = exposedOf(enemy)
		const shackled = shackledAfter(marks)
		// Antidote prêt à sa phase suivante (fiche 143, `BeamEnv.cleansers`) : mon poison du tour suivant sur lui vaut moins (`blowOf`).
		const cleanse = (env.cleansers?.get(enemy.enemy.id) ?? Number.POSITIVE_INFINITY) <= step.plan.k + 1 ? ANTIDOTE_CAST_CHANCE : undefined
		const released = release !== undefined && enemy.enemy.id === release.enemyId ? release.released : enemy.released
		if (life === hurt && enemy.regained === undefined && exposed === undefined && shackled === undefined && cleanse === undefined && maxLife === undefined &&
			ready === undefined && released === undefined && enemy.support === undefined && alive === undefined) {
			return poisoned === undefined ? { enemy: enemy.enemy, life, cell } : { enemy: enemy.enemy, life, cell, poisoned }
		}
		const regained = regainedPart(enemy, hurt) + life - hurt
		return {
			enemy: enemy.enemy, life, cell, ...(regained > 0 ? { regained } : {}), ...(poisoned === undefined ? {} : { poisoned }),
			...(exposed === undefined ? {} : { exposed }), ...(shackled === undefined ? {} : { shackled }), ...(cleanse === undefined ? {} : { cleanse }),
			...(maxLife === undefined ? {} : { maxLife }), ...(ready === undefined ? {} : { ready }), ...(released === undefined ? {} : { released }),
			...(enemy.support === undefined ? {} : { support: true }), ...(alive === undefined ? {} : { alive })
		}
	})
	let held = state.held
	for (const index of step.combo.items) if (catalog.book.items[index]!.isWeapon) held = catalog.book.rootOf(index)
	if (follow !== null) for (const index of follow.combo.items) if (catalog.book.items[index]!.isWeapon) held = catalog.book.rootOf(index)
	// Poison (`nextPoison`) : les ticks d'avant qui tombent au début de mon prochain tour sont retirés de mes PV comme le danger exposé
	// (à la perte attendue, fiche 176), sauf ceux d'un ennemi mort ou tué par ce tour (rien si le tour gagne) ; ceux du plan de chaque
	// ennemi sur ma case finale (après son 1er tick, déjà dans le danger) restent à venir. Le poison déjà posé sur moi au tour réel (fiche 196,
	// `posed`) est une perte sûre : retiré en entier (`surePoison`, sans la part que couvre mon soin sur la durée : il est ajouté plus bas), dans
	// les deux mondes. Antidote lancé par l'étape (fiche 201, `SupportItem.cleanses`, moteur `Entity.clearPoisons`) : tout le poison sur moi est
	// retiré ; seul tombe celui que les ennemis posent pendant la phase qui suit (`fresh`).
	let due = 0
	let surePoison = 0
	const cleansed = step.supports.some((support) => support.cleanses)
	// Réduction d'effets sur moi (Libération, `SupportItem.purges`) : mes poisons gardent la part qu'elle laisse.
	const purged = purgedState(state, step.supports)
	let poison = step.outcome.won || cleansed ? undefined : purged.poison
	let fresh = step.outcome.won || env.poisonAt === undefined ? [] : env.poisonAt(step.finalCell, step.plan.k, during)
	// Morts de l'état et tués à coup sûr par l'étape (`finishedOf`), lus une fois.
	let gone: readonly number[] | null = null
	const goneOf = (): readonly number[] => {
		if (gone !== null) return gone
		const facts = factsOf(env, state)
		return gone = [...facts.dead, ...finishedOf(env, step.plan, facts)]
	}
	// Poison des plans des survivants relu sans leurs corps (fiche 210, `BeamEnv.freedAt`).
	if (env.freedAt !== undefined && !step.outcome.won) {
		const gone = goneOf()
		const freed = gone.length === 0 ? null : env.freedAt(step.finalCell, step.plan.k, gone, during)
		if (freed !== null) {
			const ticks: Array<{ readonly enemyId: number; readonly later: readonly number[] }> = []
			for (const part of freed.parts) if (part.later !== undefined && part.later.length > 0) ticks.push({ enemyId: part.enemyId, later: part.later })
			fresh = ticks
		}
	}
	if (fresh.length > 0 || (poison?.length ?? 0) > 0) {
		const next = nextPoison(poison ?? [], fresh, goneOf())
		due = next.due
		surePoison = cleansed ? 0 : poisonDueOf(purged, goneOf(), false)
		poison = next.pending.length > 0 ? next.pending : undefined
	}
	// Entraves des plans ennemis sur ma case finale pendant leur phase (fiche 143, `enemyShacklesOn`) : mes tours suivants les portent pour leur
	// durée (hache ennemie : 1 PM de moins au tour suivant, × 0,8 s'il tire, arrondi). Réduction d'effets prête à la phase suivante : `debuff`.
	let hobbled: readonly Buff[] = NO_BUFFS
	if (env.shacklers === true && !step.outcome.won && env.partsAt !== undefined) {
		hobbled = enemyShacklesOn(env.partsAt(step.finalCell, step.plan.k, during), during, goneOf(), env.me.summoned === true)
	}
	const carriedBuffs = hobbled.length === 0 ? buffs : [...buffs, ...hobbled]
	const debuff = debuffAt(env.debuffers, enemies, step.plan.k + 1)
	// Ma vie a un prix (fiches 132 et 178, poireau comme bulbe) : chance d'être encore en vie au début du tour suivant, produit des 1 − chance d'y
	// mourir (`TurnStep.death`, fiche 150) des tours mortels de l'enchaînement. Elle pèse le tour suivant et ses crédits (`childOf`). Mise à
	// mort au jet incertain du dernier ennemi (fiche 119) : × (1 − P), le monde gagné n'a pas de tour suivant ; d'un autre (fiche 185), l'avenir
	// du monde tué est lu sur celui du monde raté.
	const lived = step.lethal ? (state.alive ?? 1) * (1 - (step.death ?? 0)) : state.alive
	const alive = win === undefined || !win.last ? lived : (lived ?? 1) * (1 - win.chance)
	// Mes PV du tour suivant perdent la perte attendue du score (fiche 176 : fraction apprise de la case × exposition et poison qui tombe,
	// `expectedLoss`), pas la perte « s'il tire » : la courbe de mort qui juge ce tour (`LEEK_DEATH`) a été mesurée sur mes PV réels. C'est une
	// moyenne : sa mort se lit en deux mondes (`worldsAfter`, fiche 181).
	const standing = state.life + step.restored - (step.outcome.self ?? 0) + received
	let life = Math.min(maxLife, Math.max(1, standing - surePoison - env.objective.expectedLoss(step.outcome.exposed + due - surePoison, step.outcome.rate)))
	// Soin sur la durée de mes soutiens (`SimState.healing`, moteur `EffectHeal.applyStartTurn`) : un tick au début de mon prochain tour, après la
	// phase adverse, plafonné à mes PV manquants ; le reste à venir passe à l'état suivant. Déjà crédité au lancer (`TurnOutcome.heal`) ; celui
	// posé sur moi au tour réel (fiche 201, `BookEntities.myHealingOf`) n'est crédité nulle part.
	const ticks = step.outcome.won ? null : mergeTicks(state.healing, step.ticks)
	if (ticks !== null) life = Math.min(maxLife, life + ticks[0]!)
	const worlds = worldsAfter(env, step, standing - surePoison - env.objective.expectedLoss(due - surePoison, step.outcome.rate), ticks === null ? 0 : ticks[0]!, maxLife)
	return {
		state: {
			cell: step.finalCell,
			life,
			// Les PV d'un gain de vie max ne rendent aucun PV manquant (`TurnStep.vitality`).
			unhealed: Math.max(0, unhealedOf(env, state) - (step.outcome.heal - (step.vitality ?? 0)) - received),
			...(maxLife !== env.me.maxLife ? { maxLife } : {}), ...(ticks !== null && ticks.length > 1 ? { healing: ticks.slice(1) } : {}),
			tp: Math.max(0, catalog.base.tp + carriedBuffs.filter((buff) => buff.stat === "tp").reduce((sum, buff) => sum + buff.value, 0)),
			mp: Math.max(0, catalog.base.mp + carriedBuffs.filter((buff) => buff.stat === "mp").reduce((sum, buff) => sum + buff.value, 0)),
			cooldowns, buffs: carriedBuffs, shields, enemies, held, bulbs, ...(poison === undefined ? {} : { poison }), ...(alive === undefined ? {} : { alive }),
			...(worlds === undefined ? {} : { worlds }),
			...(debuff === undefined ? {} : { debuff }),
			...(aided > 0 || state.aided !== undefined ? { aided: (state.aided ?? 0) + aided } : {}), ...(aidTargets === undefined ? {} : { aidTargets }),
			// Ouverture (fiche 174) : elle dure tant que mes étapes n'infligent aucun dégât.
			...(state.opening === true && !(step.outcome.damage > 0) ? { opening: true } : {})
		},
		// Tour de mes bulbes et soin de mes alliés : dans le monde raté seulement (fiche 119).
		allies: win === undefined || !win.last ? allies : allies * (1 - win.chance), beyond: beyondDamage(env, state, step, active, posed, enemies)
	}
}

/** Écart de statistiques d'une relecture de l'étape (`stepReader`) : force, agilité, PT. */
interface StatDelta { readonly strength: number; readonly agility: number; readonly tp: number }
export const NO_DELTA: StatDelta = { strength: 0, agility: 0, tp: 0 }

/** Écart d'un bonus `buff` (force, agilité, PT ; null pour une autre statistique), de signe `sign`. */
function deltaOf(buff: Buff, sign: number): StatDelta | null {
	const value = sign * buff.value
	return buff.stat === "strength" ? { strength: value, agility: 0, tp: 0 } : buff.stat === "agility" ? { strength: 0, agility: value, tp: 0 }
		: buff.stat === "tp" ? { strength: 0, agility: 0, tp: value } : null
}

/**
 * Lecteur des dégâts utiles de `step` (tour simulé depuis `state`) relue à sa classe de case avec la force, l'agilité et les PT de son tour
 * plus un écart (moteur : dégâts × (1 + force / 100), critiques à agilité / 1000, PT des combos) : table de la variante
 * (`CombatBook.resolveBoost`), case de tir, cible et masque de l'étape, PT de la variante moins ses soins, boucliers, soutien et invocation,
 * comme `expandTurn` ; avec une suite, la cible de la suite seule (lecture prudente de `FollowQuery`, PT laissés par le combo qui achève
 * la cible). Plafonnés aux PV (`blowOf`) ; `tp` : PT lus, `used` : PT du combo lu. Une unité de travail par lecture. Null sans tir.
 */
export function stepReader(env: BeamEnv, state: SimState, step: TurnStep): ((delta: StatDelta) => { damage: number; tp: number; used: number }) | null {
	if (step.target === null) return null
	const { catalog } = env
	const book = catalog.book
	const variant = step.plan.variant
	let agility = catalog.base.agility
	const boosts: Boost[] = []
	for (const buff of [...state.buffs, ...variant.buffs]) {
		if (buff.stat === "strength" || buff.stat === "magic") boosts.push({ stat: buff.stat, value: buff.value, turns: Math.max(1, buff.turns) })
		else if (buff.stat === "agility") agility += buff.value
	}
	const spent = step.supports.reduce((sum, support) => sum + support.cost, 0) + (step.allyAid?.cost ?? 0) + (step.summon?.chip.cost ?? 0)
	const follow = step.plan.follow
	const followed = follow !== undefined && step.follow !== null
	// PT du combo lu : ceux de la variante moins les autres actions, moins le combo qui achève la cible avant une suite.
	const tp = variant.tp - spent - (followed ? step.combo.tp : 0)
	const target = followed ? follow.target : step.target
	// Suite après un bulbe de soutien achevé (fiche 160) : sans ses effets, comme la lecture de la suite (`BeamFollow`).
	const shield = targetOf(env, state, target, step.plan.k, followed && carries(env, step.target, target) ? step.target.enemy.id : undefined)
	const wisdom = wisdomOf(env, state, variant)
	// Bonus de force que les tirs d'arme du combo qui achève la cible posent avant la suite (`followResolved`).
	const fired = followed && book.selfBoosted ? selfGainOf(book.items, step.combo.items) : 0
	if (fired !== 0) boosts.push({ stat: "strength", value: fired, turns: 1 })
	let query: BookQuery
	if (followed) {
		const { distance, los, shape, mask, held } = follow.query
		query = { distance, los, shape, tp, mask, held }
	} else {
		const ready = (item: { readonly ref?: unknown }): boolean => state.cooldowns[catalog.chipIndex.get(item.ref as Chip)!] === 0
		const readySplash = book.splashMaskOf(ready)
		const dx = step.shotCell.x - target.cell.x
		const dy = step.shotCell.y - target.cell.y
		const distance = Math.abs(dx) + Math.abs(dy)
		const shape = shapeOf(dx, dy)
		const inRange = distance <= book.maxDistance
		// Ligne de vue lue seulement si elle change les items utilisables (géométrie de la case, `expandTurn`).
		const los = inRange && book.usableAt(distance, true, shape) !== book.usableAt(distance, false, shape) && env.lineOfSight(step.shotCell, target.cell)
		const splash = readySplash === 0 || !inRange ? 0 : env.aim(step.shotCell, target.cell, distance, los, shape) & readySplash
		// Échange de l'étape (`BookSwap.ts`) : relu avec lui et ses seuls items permis, comme sa lecture.
		const mask = book.maskOf(ready)
		query = { distance, los, shape, tp, mask: step.plan.swap === undefined ? mask | splash : swapMaskOf(book, mask), held: state.held }
	}
	return (delta) => {
		env.budget.tick(1)
		const read = tp + delta.tp
		if (read <= 0) return { damage: 0, tp: read, used: 0 }
		const own: Stats = {
			strength: catalog.base.strength, magic: catalog.base.magic, critical: criticalChanceOf(agility + delta.agility), life: state.life, wisdom
		}
		const resolved = book.resolveBoost(own, delta.strength === 0 ? boosts : [...boosts, { stat: "strength", value: delta.strength, turns: 1 }], 0, shield)
		const combo = resolved.table.read(read === query.tp ? query : { ...query, tp: read })
		return { damage: blowOf(target, combo, combo.total * resolved.netFactor).damage, tp: read, used: combo.tp }
	}
}

/**
 * Dégâts pondérés que mes bonus encore actifs après le tour simulé `step` (depuis `state`) apportent aux tours qu'ils couvrent au-delà
 * (fiche 123, hypothèse de modèle) : chaque bonus de force, d'agilité ou de PT vaut, à chacun de ses tours restants, son gain lu sur ce tour,
 * le dernier connu (`stepReader` avec et sans lui : `active`, compté par les lectures du tour, est retiré ; `posed`, posé par mes tirs d'arme
 * ou mes bulbes après elles, est ajouté). Tour par tour, les gains sont plafonnés aux PV que la cible lue garde dans l'état suivant (`after`),
 * puis pondérés comme dans le faisceau (`TURN_WEIGHTS`, le 3e tour simulé pour tout tour au-delà). 0 sans tir. PM, résistance et sagesse :
 * 0 (leur valeur passe par des déplacements, boucliers et soins que le faisceau ne voit pas au-delà). La recharge n'est pas comptée
 * au-delà : la valeur d'un lancer que le faisceau ne simule pas n'est pas lue.
 */
function beyondDamage(env: BeamEnv, state: SimState, step: TurnStep, active: readonly Buff[], posed: readonly Buff[], after: readonly SimEnemy[]): number {
	if (step.target === null || (active.length === 0 && posed.length === 0)) return 0
	const target = step.follow?.target ?? step.target
	let life = after[state.enemies.indexOf(target)]?.life ?? 0
	if (!(life > 0)) return 0
	let read: ReturnType<typeof stepReader> = null
	let plain = { damage: 0, tp: 0, used: 0 }
	// Gain de chaque tour au-delà : `gains[j]` au tour k + 1 + j.
	const gains: number[] = []
	for (const [list, sign] of [[active, -1], [posed, 1]] as const) {
		for (const buff of list) {
			const delta = deltaOf(buff, sign)
			if (delta === null) continue
			if (read === null) {
				read = stepReader(env, state, step)
				if (read === null) return 0
				plain = read(NO_DELTA)
			}
			// PT actifs que le combo lu laisse de côté : le meilleur combo à moins de PT est le même, gain nul sans relecture.
			if (delta.tp < 0 && plain.used <= plain.tp + delta.tp) continue
			const gain = Math.max(0, sign * (read(delta).damage - plain.damage))
			for (let j = 0; j < buff.turns && gain > 0; j++) gains[j] = (gains[j] ?? 0) + gain
		}
	}
	const last = TURN_WEIGHTS.length - 1
	let weighted = 0
	for (let j = 0; j < gains.length && life > 0; j++) {
		const dealt = Math.min(life, gains[j]!)
		life -= dealt
		weighted += (TURN_WEIGHTS[Math.min(step.plan.k + 1 + j, last)] ?? 0) * dealt
	}
	// Fiche 190 : à la chance de vie de la cible après ce tour.
	return weighted * (after[state.enemies.indexOf(target)]!.alive ?? 1)
}
