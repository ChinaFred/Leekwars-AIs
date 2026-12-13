// @version:5.8
// file version: 9
import { reachesTarget } from "../Context/ItemReach.js"
import { featureStacks } from "../Context/ShotPlan.js"
import { MODIFIER_IRREDUCTIBLE, castValueOf, debuffKeepOf, isShackleType, scaleFactorOf, statEffectOf } from "../Context/StatEffects.js"
import type { Buff } from "./BookCatalog.js"
import type { BookItem } from "./BookItem.js"
import { criticalChanceOf } from "./BookDamage.js"
import { HIT_LOSS_FRACTION, type Plan, type ShackleMark, type SimEnemy } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { deathMarksOf } from "./BookSupportBulbs.js"

/**
 * Mes entraves sur l'ennemi simulé (fiche 143) : celles que les lancers d'un combo posent sur leur cible (`BookItem.shackles`) et celles qu'il
 * porte encore (`SimEnemy.shackled`). Moteur (`EffectShackle*`, `Effect.createEffect`) : valeur arrondie posée au lancer, cumulable par lancer
 * ou remplacée par un lancer du même item ; elle perd un tour au début de MON tour : une entrave de T tours couvre les T phases adverses qui
 * suivent son lancer. Pendant ces phases, la part de l'ennemi dans le danger est relue à PM, PT, force et magie réduits (`BookPlanner`,
 * `BookEnemyModel.weakenedDangerOf`) et il marche de ses PM réduits (`BeamNext.nextState`).
 */

/** Caractéristiques ôtées par des entraves (somme par caractéristique, PM et PT entiers) ; `unarmed` : amputé (Sabre luisant), aucun tir d'arme. */
export interface Weakening { readonly mp: number; readonly tp: number; readonly strength: number; readonly magic: number; readonly unarmed: boolean }
export const NO_WEAKENING: Weakening = { mp: 0, tp: 0, strength: 0, magic: 0, unarmed: false }

/**
 * Somme des entraves `marks` par caractéristique. PM et PT : arrondis au plus proche (une zone de marche et un budget de PT sont entiers) ;
 * l'agilité (critique ennemi, absent de la carte de danger) et la sagesse (soin) ne relisent rien ; une amputation (`weapon`) : `unarmed`.
 */
export function weakeningOf(marks: readonly ShackleMark[] | undefined): Weakening {
	if (marks === undefined || marks.length === 0) return NO_WEAKENING
	let mp = 0
	let tp = 0
	let strength = 0
	let magic = 0
	let unarmed = false
	for (const mark of marks) {
		if (mark.stat === "mp") mp += mark.value
		else if (mark.stat === "tp") tp += mark.value
		else if (mark.stat === "strength") strength += mark.value
		else if (mark.stat === "magic") magic += mark.value
		else if (mark.stat === "weapon") unarmed = true
	}
	return { mp: Math.round(mp), tp: Math.round(tp), strength, magic, unarmed }
}

/**
 * Part du soin et du vol de vie d'un ennemi de sagesse `wisdom` qui reste sous des entraves de sagesse (`marks`, Lavage de cerveau) pendant la
 * phase : soin × (1 + sagesse / 100) (moteur `EffectHeal`, `EffectVitality`), vol de vie × sagesse / 1000 (`EffectDamage`). Null sans entrave de
 * sagesse ou sans sagesse lisible. Approché : un soin brut de l'ennemi (sans sagesse) est réduit comme les autres.
 */
export function wisdomKeepOf(marks: readonly ShackleMark[] | undefined, wisdom: number): { readonly heal: number; readonly steal: number } | null {
	if (marks === undefined) return null
	let cut = 0
	for (const mark of marks) if (mark.stat === "wisdom") cut += mark.value
	if (!(cut > 0) || !Number.isFinite(wisdom)) return null
	const base = Math.max(0, wisdom)
	const left = Math.max(0, base - cut)
	return { heal: (1 + left / 100) / (1 + base / 100), steal: base > 0 ? left / base : 1 }
}

/** Les entraves changent-elles une lecture du danger ? */
export function weakens(weakening: Weakening): boolean {
	return weakening.mp > 0 || weakening.tp > 0 || weakening.strength > 0 || weakening.magic > 0 || weakening.unarmed
}

/**
 * Entraves sur `enemy` pendant la phase qui suit mon tour : celles qu'il porte (`SimEnemy.shackled`), plus celles que les lancers `casts`
 * (indices de `items`, la liste de sa sorte) posent, valeur moyenne à ma magie `magic` et ma chance de critique `critical`
 * (`StatEffects.castValueOf`) : une par lancer si elle est cumulable, sinon une par item, qui remplace la précédente. Undefined sans entrave.
 */
export function phaseMarksOf(
	enemy: SimEnemy, items: readonly BookItem[], casts: readonly number[], magic: number, critical: number
): readonly ShackleMark[] | undefined {
	const factor = 1 + Math.max(0, Number.isFinite(magic) ? magic : 0) / 100
	let fresh: ShackleMark[] | null = null
	const placed = new Set<number>()
	for (const index of casts) {
		const shackles = items[index]?.shackles
		if (shackles === undefined) continue
		for (const step of shackles) {
			if (!step.stacks && placed.has(index)) continue
			const value = castValueOf({ minValue: step.min, maxValue: step.max }, step.scaled ? factor : 1, critical)
			if (value > 0) (fresh ??= []).push({ item: index, stat: step.stat, value, turns: step.turns, stacks: step.stacks, ...(step.radius === undefined ? {} : { radius: step.radius }) })
		}
		placed.add(index)
	}
	if (fresh === null) return enemy.shackled
	const kept = (enemy.shackled ?? []).filter((mark) => mark.stacks || !placed.has(mark.item))
	return [...kept, ...fresh]
}

/** Entraves au début de mon tour suivant : celles de la phase, un tour de moins (`Entity.startTurn`) ; undefined s'il n'en reste aucune. */
export function shackledAfter(marks: readonly ShackleMark[] | undefined): readonly ShackleMark[] | undefined {
	if (marks === undefined) return undefined
	const left = marks.map((mark) => ({ ...mark, turns: mark.turns - 1 })).filter((mark) => mark.turns > 0)
	return left.length === 0 ? undefined : left
}

/** Caractéristiques d'une entrave ennemie que mes tours simulés lisent (`Buff.stat`) : la magie et la puissance ne varient pas dans le livre. */
const BUFF_STATS = new Set<string>(["strength", "tp", "agility", "mp", "resistance", "wisdom"])

/**
 * Entraves que les plans des ennemis sur ma case finale posent sur moi pendant leur phase (fiche 143 : hache ennemie, 1 PM par coup) : features
 * d'entrave de l'arme (une par tir si cumulable, sinon une) et des puces de chaque plan (`EnemyPart.weapon`, `chips`) qui m'atteignent
 * (`reachesTarget`, moi invocation : `summoned`), valeur moyenne à la magie de son lanceur (sans critique : la carte n'en compte pas), × 0,8 (il
 * tire, `HIT_LOSS_FRACTION`) ; PM et PT arrondis. Ennemis de `gone` (morts, tués par mon tour) : rien. `Buff` de mes tours suivants, pour sa durée
 * (moteur : elle perd un tour au début du tour de son lanceur, après mon tour suivant : T tours d'entrave, mes T prochains tours).
 */
export function enemyShacklesOn(
	parts: ReadonlyArray<{ readonly enemyId: number; readonly weapon?: Weapon | null; readonly weaponShots?: number; readonly chips?: readonly Chip[] }>,
	enemies: readonly SimEnemy[], gone: readonly number[], summoned: boolean
): Buff[] {
	const totals = new Map<string, { stat: Buff["stat"]; turns: number; value: number; locked: boolean }>()
	for (const part of parts) {
		if (gone.includes(part.enemyId)) continue
		const casts = new Map<Weapon | Chip, number>()
		if (part.weapon !== undefined && part.weapon !== null && (part.weaponShots ?? 0) > 0) casts.set(part.weapon, part.weaponShots!)
		for (const chip of part.chips ?? []) casts.set(chip, (casts.get(chip) ?? 0) + 1)
		if (casts.size === 0) continue
		const magic = enemies.find((enemy) => enemy.enemy.id === part.enemyId)?.enemy.magic ?? 0
		for (const [item, count] of casts) {
			for (const feature of item.features ?? []) {
				if (!isShackleType(feature.type) || feature.turns === 0 || !reachesTarget(feature, summoned)) continue
				const line = statEffectOf(feature.type)!
				if (!BUFF_STATS.has(line.stat)) continue
				const value = castValueOf(feature, scaleFactorOf(line, { magic }), 0) * (featureStacks(feature) ? count : 1)
				const turns = Number.isFinite(feature.turns) && feature.turns > 0 ? feature.turns : Number.POSITIVE_INFINITY
				const locked = ((Number.isInteger(feature.modifiers) ? feature.modifiers : 0) & MODIFIER_IRREDUCTIBLE) !== 0
				const key = `${line.stat}:${turns}:${locked}`
				const total = totals.get(key)
				if (total === undefined) totals.set(key, { stat: line.stat as Buff["stat"], turns, value, locked })
				else total.value += value
			}
		}
	}
	const buffs: Buff[] = []
	for (const { stat, turns, value, locked } of totals.values()) {
		const expected = HIT_LOSS_FRACTION * value
		const lost = stat === "mp" || stat === "tp" ? Math.round(expected) : expected
		// Irréductible (`IRREDUCTIBLE`) : un Affranchissement ne la retire pas (`Buff.locked`).
		if (lost > 0) buffs.push({ stat, value: -lost, turns, ...(locked ? { locked: true as const } : {}) })
	}
	return buffs
}

/**
 * Part de mes boucliers qui reste pendant la phase `phase` (fiche 143) : pour chaque ennemi vivant de `enemies` dont la réduction d'effets est
 * prête à cette phase (`debuffers`), × (1 − chance de lancer × réduction) (`debuffKeepOf`). Undefined : 1 (aucune).
 */
export function debuffAt(
	debuffers: ReadonlyArray<{ readonly id: number; readonly reduction: number; readonly ready: number }> | undefined, enemies: readonly SimEnemy[], phase: number
): number | undefined {
	if (debuffers === undefined || debuffers.length === 0) return undefined
	let keep = 1
	for (const debuffer of debuffers) {
		if (debuffer.ready > phase) continue
		if (enemies.some((enemy) => enemy.enemy.id === debuffer.id && enemy.life > 0)) keep *= debuffKeepOf(debuffer.reduction)
	}
	return keep === 1 ? undefined : keep
}

/** Ennemis d'une phase adverse, par ennemis de l'état puis par entraves posées (clé) : le même tableau pour toutes les étapes qui posent les mêmes. */
const phases = new WeakMap<readonly SimEnemy[], Map<string, readonly SimEnemy[]>>()

/**
 * Ennemis de l'état de `p` pendant la phase adverse qui suit son tour : la cible de son combo (et celle de sa suite) porte les entraves que ses
 * lancers posent (`phaseMarksOf`, magie de base et agilité du tour) ; celle d'une réduction d'effets (fiche 152, `Variant.release`), ses
 * boosts réduits, en entraves (`ReleaseCast.marks`) ; le porteur des boosts d'un bulbe de soutien que le plan tue (fiche 160, `deathMarksOf`), ces
 * boosts (au tour simulé, dans le monde tué de l'étape, `killed`, fiche 188). Null si le plan n'en pose aucune : les ennemis de l'état valent
 * tels quels. Mémoïsé par (ennemis de l'état, entraves posées) : les lectures du danger de la phase (`BookPlanner`, une entrée par tableau
 * d'ennemis et case) sont partagées par les étapes qui posent les mêmes.
 */
export function phaseEnemiesOf(env: BeamEnv, p: Plan, killed = false): readonly SimEnemy[] | null {
	const book = env.catalog.book
	const release = p.variant.release
	const reducedFoe = release?.marks === undefined ? undefined : p.state.enemies.find((enemy) => enemy.enemy.id === release.enemyId)
	const deaths = p.target === null ? null : deathMarksOf(env, p, killed)
	if (reducedFoe === undefined && deaths === null && (book.shackling === 0 || p.target === null)) return null
	const follow = p.follow
	const shackles = (casts: readonly number[]): boolean => casts.some((index) => (book.shackling & (1 << index)) !== 0)
	const onTarget = p.target !== null && shackles(p.combo.items)
	const onFollow = follow !== undefined && shackles(follow.combo.items)
	if (!onTarget && !onFollow && reducedFoe === undefined && deaths === null) return null
	let agility = env.catalog.base.agility
	for (const buff of p.state.buffs) if (buff.stat === "agility") agility += buff.value
	for (const buff of p.variant.buffs) if (buff.stat === "agility") agility += buff.value
	const critical = criticalChanceOf(agility)
	// Ma magie du tour (boost de magie compris, Sorcellerie) : × valeur de mes entraves.
	let magic = env.catalog.base.magic
	for (const buff of p.state.buffs) if (buff.stat === "magic") magic += buff.value
	for (const buff of p.variant.buffs) if (buff.stat === "magic") magic += buff.value
	const itemsOf = (enemy: SimEnemy): readonly BookItem[] => book.summonItems !== undefined && enemy.enemy.summoned === true ? book.summonItems : book.items
	const enemies = p.state.enemies
	const marks = new Map<SimEnemy, readonly ShackleMark[] | undefined>()
	const carried = (enemy: SimEnemy): SimEnemy => marks.has(enemy) ? { ...enemy, shackled: marks.get(enemy) } : enemy
	if (reducedFoe !== undefined) marks.set(reducedFoe, [...(reducedFoe.shackled ?? []), ...release!.marks!])
	if (deaths !== null) {
		for (const enemy of enemies) {
			const list = deaths.get(enemy.enemy.id)
			if (list !== undefined && enemy.life > 0) marks.set(enemy, [...(marks.get(enemy) ?? enemy.shackled ?? []), ...list])
		}
	}
	if (onTarget) marks.set(p.target!, phaseMarksOf(carried(p.target!), itemsOf(p.target!), p.combo.items, magic, critical))
	if (onFollow) {
		const target = follow!.target
		marks.set(target, phaseMarksOf(carried(target), itemsOf(target), follow!.combo.items, magic, critical))
	}
	let key = ""
	for (const [enemy, list] of marks) key += `${enemy.enemy.id}:${(list ?? []).map((mark) => `${mark.item}/${mark.stat}/${mark.value}/${mark.turns}`).join(",")};`
	let byKey = phases.get(enemies)
	if (byKey === undefined) phases.set(enemies, byKey = new Map())
	let phase = byKey.get(key)
	if (phase === undefined) {
		phase = enemies.map((enemy) => {
			const list = marks.get(enemy)
			return list === undefined || list === enemy.shackled ? enemy : { ...enemy, shackled: list }
		})
		byKey.set(key, phase)
	}
	return phase
}
