// @version:5.8
// file version: 1
import { isSummon, isTurret } from "../Classes/Context/Targets.js"
import { featuresOf, infoOf, type ShotItem } from "../Classes/Context/ShotPlan.js"
import type { PlanWeights } from "../Classes/Plannification/BookObjective.js"
import { ALLY_HEAL, DEFENSE, SURVIVAL } from "../Classes/Plannification/WeightLevels.js"

/**
 * LECTURE DES ÉQUIPES AU TOUR 1 (23 décembre 2026, demande de l'éleveur). Série de 20h de la manche Éleveur du tournoi d'IA : dans 13 défaites
 * sur 14, le premier poireau mort est l'un des nôtres, 9 fois le mage (2 017 PV, résistance 0, le moins de PV des quatre). Nos frappeurs ne
 * soignent ni ne protègent leurs alliés (poids `allyHeal` nul), et le mage joue le même danger que le tank.
 *
 * Au premier tour de chaque poireau, une lecture peu coûteuse des deux camps dit combien de tours chacun des nôtres tiendrait si tout le camp
 * d'en face le visait : ses PV (plus ses boucliers en place) face à ce que chaque ennemi peut lui infliger en un tour avec ses PT (armes et
 * puces de dégâts et de poison, force, magie et puissance comprises, boucliers de la cible déduits ; ni portée, ni ligne de vue, ni critique).
 * Le plus fragile est celui qui tient le moins, s'il tient au plus `FRAGILE_RATIO` fois la médiane des autres (au moins 3 poireaux à nous).
 * Les poids en tirent, une fois pour tout le combat :
 * - le fragile se garde : défense au moins `prudent`, survie au moins `prudent` ;
 * - chacun des autres soigne et protège ses alliés : soin d'allié au moins `normal` (il pèse aussi les boucliers posés sur un allié,
 *   `AllyGuard.ts`, dont la valeur suit le danger de l'allié : le livre les porte de lui-même sur le plus menacé).
 * Rien n'est imposé : le score du livre juge toujours. Coût estimé, non mesuré en combat : une lecture des armes et puces des ennemis (environ 20 000 opérations à 4 contre
 * 4), une seule fois par poireau. Journal : ligne `[Teams] reading` au tour 1.
 */

/** Le plus fragile tient au plus cette part de la médiane des tours tenus par les autres poireaux de mon camp. */
export const FRAGILE_RATIO = 0.9

/** Poireaux de mon camp qu'il faut au moins pour désigner un fragile (avec deux, l'autre est seul à pouvoir l'aider). */
export const MIN_MATES = 3

/** Ce que la lecture rend : tours tenus par chacun des nôtres sous le feu de tout le camp d'en face, et le fragile (null : aucun). */
export interface TeamReading {
	readonly turns: ReadonlyMap<number, number>
	readonly fragileId: number | null
}

const num = (value: unknown): number => typeof value === "number" && Number.isFinite(value) ? value : 0
const amplifier = (value: unknown): number => 1 + Math.max(0, num(value)) / 100

/** Poireau combattant : ni invocation, ni tourelle, vivant. */
function isFighter(entity: Entity): boolean {
	return entity.life > 0 && !isSummon(entity) && !isTurret(entity)
}

/** Dégâts d'une utilisation de `item` lancée par `enemy` sur `target` : dégâts directs (boucliers déduits) et poison (un tour de poison). */
function hitOn(item: ShotItem, enemy: Entity, target: Entity): number {
	let direct = 0
	let poison = 0
	for (const feature of featuresOf(item)) {
		const mean = (num(feature.minValue) + num(feature.maxValue)) / 2
		if (feature.type === Effect.DAMAGE) direct += mean
		else if (feature.type === Effect.POISON) poison += mean
	}
	if (direct <= 0 && poison <= 0) return 0
	const power = amplifier(enemy.power)
	const hit = direct * amplifier(enemy.strength) * power
	const shielded = hit <= 0 ? 0 : Math.max(0, hit * (1 - Math.min(100, num(target.relativeShield)) / 100) - num(target.absoluteShield))
	return shielded + poison * amplifier(enemy.magic) * power
}

/**
 * Dégâts qu'`enemy` peut infliger à `target` en un tour, avec ses PT : ses armes et puces de dégâts rangées par dégâts par PT, chacune lancée
 * autant que ses PT et ses utilisations le permettent (une puce à recharge : une fois). Le changement d'arme n'est pas compté.
 */
export function turnDamageOn(enemy: Entity, target: Entity): number {
	const items: Array<{ hit: number; cost: number; uses: number }> = []
	for (const item of [...(enemy.weapons ?? []), ...(enemy.chips ?? [])] as ShotItem[]) {
		const info = infoOf(item)
		const cost = num(info.cost)
		if (cost <= 0) continue
		const hit = hitOn(item, enemy, target)
		if (hit <= 0) continue
		const maxUses = num(info.maxUses)
		const uses = num(info.cooldown) > 0 ? 1 : maxUses > 0 ? maxUses : Infinity
		items.push({ hit, cost, uses })
	}
	items.sort((a, b) => b.hit / b.cost - a.hit / a.cost)
	let tp = num(enemy.maxTP ?? enemy.tp)
	let total = 0
	for (const item of items) {
		const count = Math.min(item.uses, Math.floor(tp / item.cost))
		if (count <= 0) continue
		total += count * item.hit
		tp -= count * item.cost
	}
	return total
}

function median(values: readonly number[]): number {
	const sorted = [...values].sort((a, b) => a - b)
	const middle = Math.floor(sorted.length / 2)
	return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/** Lecture des deux camps (règle en tête de fichier) : `mates` les poireaux de mon camp (moi compris), `foes` ceux d'en face. */
export function readTeams(mates: readonly Entity[], foes: readonly Entity[]): TeamReading {
	const ours = mates.filter(isFighter)
	const theirs = foes.filter(isFighter)
	const turns = new Map<number, number>()
	for (const mate of ours) {
		let damage = 0
		for (const foe of theirs) damage += turnDamageOn(foe, mate)
		turns.set(mate.id, damage > 0 ? (mate.life + num(mate.absoluteShield)) / damage : Infinity)
	}
	if (ours.length < MIN_MATES || theirs.length === 0) return { turns, fragileId: null }
	let fragile = ours[0]
	for (const mate of ours) if (turns.get(mate.id)! < turns.get(fragile.id)!) fragile = mate
	const others = ours.filter((mate) => mate !== fragile).map((mate) => turns.get(mate.id)!)
	const held = turns.get(fragile.id)!
	const fragileId = Number.isFinite(held) && held <= FRAGILE_RATIO * median(others) ? fragile.id : null
	return { turns, fragileId }
}

/** Poids que la lecture donne à `meId` (règle en tête de fichier), à partir de ses poids ; aucun fragile : inchangés. */
export function readingWeights(weights: PlanWeights, meId: number, reading: TeamReading): Partial<PlanWeights> {
	if (reading.fragileId === null) return {}
	if (reading.fragileId === meId) {
		return { defense: Math.max(weights.defense, DEFENSE.prudent), survival: Math.max(weights.survival, SURVIVAL.prudent) }
	}
	return { allyHeal: Math.max(weights.allyHeal, ALLY_HEAL.normal) }
}

/** Ligne de journal de la lecture : tours tenus par chacun des nôtres et le fragile. */
export function readingLine(reading: TeamReading, names: ReadonlyMap<number, string>): string {
	const held = [...reading.turns].map(([id, turns]) => `${names.get(id) ?? `#${id}`} ${Number.isFinite(turns) ? turns.toFixed(2) : "inf"}`).join(", ")
	const fragile = reading.fragileId === null ? "none" : names.get(reading.fragileId) ?? `#${reading.fragileId}`
	return `[Teams] reading: turns held under the whole enemy fire ${held}; fragile ${fragile}`
}
