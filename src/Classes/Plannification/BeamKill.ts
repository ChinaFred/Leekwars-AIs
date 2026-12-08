// @version:5.8
// file version: 1
import { STEP_RELATIVE } from "../Context/ShotPlan.js"
import { KILL_DAMAGE } from "../Context/RareEffects.js"
import { selfGainOf } from "./BookItem.js"
import type { Combo } from "./CombatBook.js"
import { KILL_MARGIN } from "./TacticalScore.js"
import type { Plan, SimEnemy, SimState, Variant } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { NO_DEAD, type StateFacts, blowOf, targetOf, wins } from "./BeamFacts.js"

/**
 * Mise à mort d'une cible par un combo du faisceau (fiche 119) : jet minimal du combo (`minRollOf`), certitude de la mise à mort (`sureKill`,
 * seul endroit de la règle) et cibles tuées sans gagner (`finishedOf`).
 */

/**
 * Plus petit jet d'un combo sur `target` (moteur, `EffectDamage`) : par lancer, chaque feature DAMAGE à sa valeur minimale
 * (`BookItem.lows`, facteur d'éclaboussure compris) × (1 + max(0, force) / 100), sans critique, boucliers de la cible au tour `k` retirés à
 * chaque coup (fiche 118, `targetOf` ; relatif plafonné à 100 puis absolu, plancher 0 ; négatifs : vulnérabilité, chaque coup gagne), arrondi.
 * Un poison n'inflige rien ce tour : 0. Un tir d'arme lit aussi le bonus de force au jet minimal de ses tirs d'avant (`BookItem.self`, ordre
 * du combo) ; les puces, lancées avant les tirs, ne le lisent pas. `gone` : bulbe de soutien tué avant ce combo (suite), ses effets sont retirés.
 */
export function minRollOf(env: BeamEnv, state: SimState, k: number, combo: Combo, target: SimEnemy, force: number, gone?: number): number {
	const view = targetOf(env, state, target, k, gone)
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

/** Force du tour : base, boosts de force actifs (`state.buffs`) et lancés par la variante (`BoostItem.gain`, comme la table). */
export function forceOf(env: BeamEnv, state: SimState, variant: Variant): number {
	let force = env.catalog.base.strength
	for (const buff of state.buffs) if (buff.stat === "strength") force += buff.value
	for (const buff of variant.buffs) if (buff.stat === "strength") force += buff.value
	return force
}

/** La cible telle que la table de la variante la lit : avec la réduction d'effets que la variante lui lance (fiche 152, `Variant.release`). */
function aimedOf(target: SimEnemy, variant: Variant): SimEnemy {
	const release = variant.release
	return release !== undefined && release.enemyId === target.enemy.id ? { ...target, released: release.released } : target
}

/** Le bulbe de soutien `bulb` a-t-il lancé des effets sur `carrier` ? Sa mort les retire (fiche 160, `targetOf`). */
export function carries(env: BeamEnv, bulb: SimEnemy, carrier: SimEnemy): boolean {
	return bulb.support === true && env.supports?.get(bulb.enemy.id)?.carriers.some((entry) => entry.id === carrier.enemy.id) === true
}

/** Mise à mort pas sûre (`sureKill`). */
export const NOT_SURE = 0
/** Mise à mort sûre par la marge `KILL_MARGIN`, à défaut d'un jet minimal connu (`sureKill`). */
export const SURE_BY_MARGIN = 1
/** Mise à mort sûre : le jet minimal tue (`sureKill`). */
export const SURE_BY_ROLL = 2

/**
 * Certitude de la mise à mort de `target` par `combo` (variante `variant`, état `state`, tour `k`) ; `before` : ce que la cible perd avant de
 * jouer en moyenne (`blowOf.before`), `gain` : force posée par les tirs d'avant (suite, jet minimal), `gone` : bulbe de soutien tué avant.
 * Seul endroit de la règle (fiche 119) : sûre quand le jet minimal du combo (`minRollOf`) atteint ses PV (`SURE_BY_ROLL`). La marge
 * `KILL_MARGIN` sur la moyenne ne sert qu'à défaut d'un jet minimal connu : soin rendu à la cible par le combo (b_laser, le jet minimal ne
 * le retranche pas), ou poison du combo ou déjà posé (le jet minimal compte un poison pour 0) qu'il faut pour la tuer (`SURE_BY_MARGIN`).
 * Le jet minimal n'est lu que si la moyenne tue (il ne la dépasse pas, à l'arrondi près des coups) : `NOT_SURE` sans calcul sinon.
 */
export function sureKill(
	env: BeamEnv, state: SimState, k: number, variant: Variant, combo: Combo, target: SimEnemy, before: number, gain = 0, gone?: number
): number {
	const life = target.life
	if (!(before >= life)) return NOT_SURE
	if ((combo.heal ?? 0) > 0) return before >= life * KILL_MARGIN ? SURE_BY_MARGIN : NOT_SURE
	if (minRollOf(env, state, k, combo, aimedOf(target, variant), forceOf(env, state, variant) + gain, gone) >= life) return SURE_BY_ROLL
	return (combo.poison !== undefined || target.poisoned !== undefined) && before >= life * KILL_MARGIN ? SURE_BY_MARGIN : NOT_SURE
}

/**
 * Certitude de la mise à mort de la cible de la suite du plan `p` (`sureKill`) : après le combo qui achève la cible, dont les tirs d'arme
 * posent leur bonus de force au jet minimal (`selfGainOf`), et sans les effets de la cible si c'est un bulbe de soutien qui la portait (`carries`).
 */
export function followSureKill(env: BeamEnv, p: Plan, before: number): number {
	const follow = p.follow!
	return sureKill(env, p.state, p.k, p.variant, follow.combo, follow.target, before, selfGainOf(env.catalog.book.items, p.combo.items, true),
		carries(env, p.target!, follow.target) ? p.target!.enemy.id : undefined)
}

/**
 * Cibles tuées SANS gagner, quand la mise à mort de la cible (`sure`) et celle de la cible de la suite (`followSure`) sont sûres (`sureKill`),
 * avec leurs invocations : leurs identifiants (leur part du danger de ma case finale est retirée : un mort ne frappe plus) ; aucun si le
 * tour gagne (`wins`) ou ne tue personne. `stepOf` les lit sur ses certitudes, `finishedOf` les calcule.
 */
export function fallenOf(facts: StateFacts, p: Plan, sure: boolean, followSure: boolean): readonly number[] {
	const follow = p.follow
	if (sure && (follow === undefined ? wins(facts, p.target!) : followSure && wins(facts, p.target!, follow.target))) return NO_DEAD
	const ids: number[] = []
	const fall = (enemy: SimEnemy): void => {
		for (const id of [enemy.enemy.id, ...facts.summons.get(enemy.enemy.id) ?? NO_DEAD]) if (!ids.includes(id)) ids.push(id)
	}
	if (sure) fall(p.target!)
	if (followSure) fall(follow!.target)
	return ids.length === 0 ? NO_DEAD : ids
}

/** Cibles du plan `p` tuées sans gagner (`fallenOf`), leurs certitudes lues (`sureKill`, mort avant de jouer : direct et 1er tick de poison). */
export function finishedOf(env: BeamEnv, p: Plan, facts: StateFacts): readonly number[] {
	if (p.target === null) return NO_DEAD
	const sure = sureKill(env, p.state, p.k, p.variant, p.combo, p.target, blowOf(p.target, p.combo, p.net).before) !== NOT_SURE
	const follow = p.follow
	const followSure = follow !== undefined && followSureKill(env, p, blowOf(follow.target, follow.combo, follow.net).before) !== NOT_SURE
	return fallenOf(facts, p, sure, followSure)
}
