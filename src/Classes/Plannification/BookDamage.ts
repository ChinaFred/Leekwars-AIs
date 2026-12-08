// @version:5.8
// file version: 5
import { STEP_ABSOLUTE, STEP_RELATIVE } from "../Context/ShotPlan.js"
import { type BookItem, NOT_POSED, type Posed, STEP_LIFE, type SelfBoost } from "./BookItem.js"
import { CRITICAL_FACTOR, criticalChanceOf, criticalFactorOf } from "../Context/ItemCare.js"
import { KILL_DAMAGE } from "../Context/RareEffects.js"

/**
 * Dégâts d'un lancer : statistiques du lanceur (`Stats`), boucliers de la cible (`Shield`), critique, jet et plancher par coup
 * (`itemNet`, `castsNet`), boosts de force (`boostFactor`) et ce que mes tirs m'infligent (`selfHurtOf`).
 */

/**
 * La cible d'une table : boucliers relatif en % (au plus 100) et absolu en points, appliqués par feature (négatifs : la cible est
 * vulnérable) ; `summoned` : une invocation (cibles des features, `reachesTarget` : table des items contre les invocations,
 * `CombatBook.summonItems`) ; `counts` : nombre de cibles de la zone de chaque item multiplié (`BookItem.multiplied`, par indice ; absent : 1).
 */
export interface Shield {
	readonly relative: number
	readonly absolute: number
	readonly summoned?: boolean
	readonly counts?: readonly number[]
	/**
	 * Items (bits dans `book.items`) dont la vulnérabilité NON cumulable, posée à mon tour précédent, est encore sur la cible (déjà comptée
	 * dans `relative` et `absolute`) : un nouveau lancer la remplace sans l'augmenter (`Effect.createEffect`). Absent : aucun.
	 */
	readonly posedItems?: number
	/**
	 * La cible est invincible à ce tour (fiche 145, état `STATE_INVINCIBLE`, `RareEffects.invincibleEnd`) : dégâts, dégâts selon mes PV et
	 * poison valent 0 (moteur `EffectDamage`, `EffectLifeDamage`, `EffectPoison`) ; seule la mise à mort (`BookItem.kill`) la touche. Absent : non.
	 */
	readonly invincible?: boolean
}
export const NO_SHIELD: Shield = { relative: 0, absolute: 0 }

/**
 * Statistiques du tireur lues par la table. `critical` : chance de critique (agilité / 1000, plafonnée à 1, `criticalChanceOf`) ; absente :
 * 0. Moteur (`EffectDamage`, `EffectPoison`) : le critique multiplie le coup par 1,3 AVANT les boucliers de la cible.
 */
export interface Stats {
	readonly strength: number
	readonly magic: number
	readonly critical?: number
	/** Mes PV : dégâts selon mes PV (`BookItem.life`, `EffectLifeDamage`) ; absents : 0. Lus par la table seulement si un item en a. */
	readonly life?: number
	/** Ma sagesse : soin qu'un tir rend à sa cible (`BookItem.heal`, `healOnTarget`) ; absente : 0. Lue par la table seulement si un item en a. */
	readonly wisdom?: number
}

/**
 * Ce que les lancers `casts` (indices dans `items`, dans l'ordre joué) m'infligent (`BookItem.onMe`), et la vulnérabilité qu'ils me laissent
 * pour la phase adverse (`marks`, une par lancer cumulable ; un lancer non cumulable remplace celle du même item). Moteur (`EffectDamage`,
 * `EffectLifeDamage`, `EffectVulnerability`) : un coup vaut sa moyenne × (1 + max(0, force) / 100) (ma force à ce tir : `stats` et les
 * bonus de force des tirs d'arme d'avant, `BookItem.self`), ou value / 100 × mes PV à ce moment ; × critique 1,3 (chance `stats.critical`) ;
 * puis mon bouclier relatif moins la vulnérabilité déjà posée sur moi, puis l'absolu, plancher 0 pris sur le jet (`floorMean`). Une
 * vulnérabilité vaut sa moyenne × critique espéré. Au plus `life` : à 0 PV je meurs, rien ne suit. Sans critique espéré par branche pour
 * la vulnérabilité d'un lancer critique (sa moyenne est prise pour les lancers suivants).
 */
export function selfHurtOf(
	items: readonly BookItem[], casts: readonly number[], stats: Stats, life: number, shield: Shield
): { readonly damage: number; readonly relative: number; readonly absolute: number; readonly marks: readonly SelfMark[] } {
	const chance = stats.critical ?? 0
	const critical = 1 + (CRITICAL_FACTOR - 1) * chance
	let damage = 0
	let gained = 0
	const marks: SelfMark[] = []
	const vulnerable = (kind: number): number => {
		let total = 0
		for (const mark of marks) total += kind === STEP_RELATIVE ? mark.relative : mark.absolute
		return total
	}
	casts.forEach((index, at) => {
		const item = items[index]!
		const steps = item.onMe
		if (steps !== undefined && damage < life) {
			for (const step of steps) {
				if (step.kind === STEP_RELATIVE || step.kind === STEP_ABSOLUTE) {
					const value = step.value * critical
					// Non cumulable : il remplace la vulnérabilité que le même item a posée sur moi.
					const replaced = step.stacks ? -1 : marks.findIndex((mark) => mark.item === index && mark.kind === step.kind)
					const mark: SelfMark = { item: index, kind: step.kind, turns: step.turns, relative: step.kind === STEP_RELATIVE ? value : 0,
						absolute: step.kind === STEP_ABSOLUTE ? value : 0 }
					if (replaced >= 0) marks[replaced] = mark
					else marks.push(mark)
					continue
				}
				const scale = step.kind === STEP_LIFE ? Math.max(0, life - damage) / 100 : 1 + Math.max(0, stats.strength + (item.isWeapon ? gained : 0)) / 100
				const keep = scale * (1 - Math.min(100, (shield.relative || 0) - vulnerable(STEP_RELATIVE)) / 100)
				const absolute = (shield.absolute || 0) - vulnerable(STEP_ABSOLUTE)
				const low = (2 * step.value - step.high) * keep
				const high = step.high * keep
				const plain = floorMean(low, high, absolute)
				damage += chance > 0 ? (1 - chance) * plain + chance * floorMean(low * CRITICAL_FACTOR, high * CRITICAL_FACTOR, absolute) : plain
			}
		}
		// Non cumulable : seul le 1er tir de l'arme pose son bonus (les suivants le remplacent), comme la table.
		if (item.self !== undefined && (item.self.stacks || casts.indexOf(index) === at)) gained += item.self.gain
	})
	return { damage: Math.min(Math.max(0, life), damage), relative: vulnerable(STEP_RELATIVE), absolute: vulnerable(STEP_ABSOLUTE), marks }
}

/** Vulnérabilité qu'un lancer de l'item `item` a posée sur moi (`selfHurtOf`) : sorte, valeur, durée (le tour du lancer compris). */
export interface SelfMark { readonly item: number; readonly kind: number; readonly turns: number; readonly relative: number; readonly absolute: number }

/** Critique d'un lancer (`ItemCare.ts`, le même pour dégâts, soins, boucliers et vie) : partagé par mes tirs et ceux d'un bulbe simulé. */
export { CRITICAL_FACTOR, criticalChanceOf, criticalFactorOf }

/** Boost de statistique : `turns` = tours restants (1 = actif ce tour seulement). */
export interface Boost { readonly stat: "strength" | "magic"; readonly value: number; readonly turns: number }

/** Facteur sur des dégâts à `stat` quand la statistique passe à `stat + boost` : (1 + (stat + boost)/100) / (1 + stat/100). */
export function boostFactor(stat: number, boost: number): number {
	return (1 + (stat + boost) / 100) / (1 + stat / 100)
}

/** Statistiques après les boosts encore actifs `offset` tours plus tard (0 = ce tour : actif si `turns` > `offset`) ; chance de critique gardée. */
export function boostedStats(stats: Stats, boosts: readonly Boost[], offset = 0): Stats {
	let strength = stats.strength
	let magic = stats.magic
	for (const boost of boosts) {
		if (boost.turns <= offset) continue
		if (boost.stat === "strength") strength += boost.value
		else magic += boost.value
	}
	return { ...stats, strength, magic }
}

function scaled(item: BookItem, stats: Stats): number {
	return item.stat === "strength" ? 1 + stats.strength / 100 : item.stat === "magic" ? 1 + stats.magic / 100 : 1
}

/**
 * Dégâts bruts d'un item à `stats` (somme des features × (1 + statistique / 100), ou × mes PV / 100 pour un coup selon mes PV, × `count` pour
 * un coup multiplié), critiques espérés compris ; sans le poison d'un item mixte.
 */
function itemRaw(item: BookItem, stats: Stats, count = 1): number {
	const scale = scaled(item, stats)
	let base = 0
	item.hits.forEach((hit, j) => {
		base += hit * (item.life?.[j] === true ? (stats.life ?? 0) / 100 : scale) * (item.multiplied?.[j] === true ? count : 1)
	})
	return base * (1 + (CRITICAL_FACTOR - 1) * (stats.critical ?? 0))
}

/**
 * Poison d'un lancer d'un item MIXTE (`ticks` hors poison pur, dont `hits` porte déjà le total) : somme des ticks × (1 + magie / 100),
 * critiques espérés compris (moteur `EffectPoison`), sans bouclier ; 0 sans poison.
 */
function mixedPoison(item: BookItem, stats: Stats): number {
	if (item.ticks === undefined || item.poison === true) return 0
	let base = 0
	for (const tick of item.ticks) base += tick
	return base * (1 + stats.magic / 100) * (1 + (CRITICAL_FACTOR - 1) * (stats.critical ?? 0))
}

/**
 * Un lancer de `item` dans la table : `net` (dégâts nets, poison cumulable compris), `direct` (brut de sa statistique, `item.stat`),
 * `poison` (brut du poison cumulable d'un item mixte, magie) et `once` (poison non cumulable, `poisonOnce` : compté au premier lancer du
 * combo seulement ; net = brut, magie).
 */
interface Cast { readonly net: number; readonly direct: number; readonly poison: number; readonly once: number; readonly after: Posed }

/**
 * Un lancer sous la vulnérabilité `posed` que les lancers d'avant ont posée sur la cible ; `after` : celle qui reste après lui. Ses propres
 * vulnérabilités (`BookItem.poses`) comptent pour ses coups qui les suivent : cumulable, chaque lancer ajoute la sienne ; sinon seul le
 * premier lancer de l'item (`first`) l'ajoute, les suivants la remplacent. Valeur × critique espéré (chance `stats.critical`).
 */
export function castOf(item: BookItem, stats: Stats, shield: Shield, count = 1, posed: Posed = NOT_POSED, first = true): Cast {
	let own: Array<{ readonly at: number; readonly relative: number; readonly absolute: number }> | null = null
	let after = posed
	if (item.poses !== undefined) {
		const critical = 1 + (CRITICAL_FACTOR - 1) * (stats.critical ?? 0)
		own = []
		for (const step of item.poses) {
			if (!step.stacks && !first) continue
			const value = step.value * critical
			const added = { at: step.at, relative: step.kind === STEP_RELATIVE ? value : 0, absolute: step.kind === STEP_ABSOLUTE ? value : 0 }
			own.push(added)
			after = { relative: after.relative + added.relative, absolute: after.absolute + added.absolute }
		}
	}
	// Mise à mort (fiche 145) : tous les PV de la cible, sans bouclier, même invincible ; une cible invincible ne perd rien d'autre.
	const killed = item.kill === true ? KILL_DAMAGE : 0
	if (shield.invincible === true) return { net: killed, direct: 0, poison: 0, once: 0, after }
	if (item.poison === true) {
		const raw = itemRaw(item, stats)
		return item.poisonOnce === true ? { net: killed, direct: 0, poison: 0, once: raw, after } : { net: raw + killed, direct: raw, poison: 0, once: 0, after }
	}
	// Soin rendu à la cible (b_laser) : retranché du lancer (fiche 142) ; plafond aux PV manquants et mise à mort : `BeamFacts.blowOf`.
	const direct = directNet(item, stats, shield, count, posed, own) - healOnTarget(item, stats) + killed
	const poison = mixedPoison(item, stats)
	return item.poisonOnce === true ? { net: direct, direct: itemRaw(item, stats, count), poison: 0, once: poison, after }
		: { net: direct + poison, direct: itemRaw(item, stats, count), poison, once: 0, after }
}

/**
 * Soin qu'un lancer de `item` rend à sa cible (`BookItem.heal`, moteur `EffectHeal` : × (1 + sagesse du lanceur / 100), jamais négatif ;
 * `RAW_HEAL` sans sagesse), critique espéré compris ; non plafonné. 0 pour un item qui ne soigne pas sa cible.
 */
export function healOnTarget(item: BookItem, stats: Stats): number {
	if (item.heal === undefined && item.rawHeal === undefined) return 0
	const wisdom = stats.wisdom ?? 0
	return ((item.heal ?? 0) * Math.max(0, 1 + (Number.isFinite(wisdom) ? wisdom : 0) / 100) + (item.rawHeal ?? 0)) *
		(1 + (CRITICAL_FACTOR - 1) * (stats.critical ?? 0))
}

/**
 * Dégâts nets espérés des lancers `casts` (indices, dans l'ordre joué) sur UNE entité de boucliers `shield` : `items[index]` est l'item tel
 * que cette entité le reçoit (null : il ne la touche pas). Mêmes règles que la table (`castOf`) : vulnérabilité posée par les lancers
 * d'avant, poison non cumulable compté une fois, force posée par les tirs d'arme d'avant (`selfOf`, bonus de l'item du livre) ; `counts` :
 * nombre de cibles de la zone par indice (coup multiplié). Mes coups de zone sur mes alliés (fiche 128, `BookFriendlyFire.ts`).
 */
export function castsNet(
	items: ReadonlyArray<BookItem | null>, casts: readonly number[], stats: Stats, shield: Shield, selfOf: (index: number) => SelfBoost | undefined,
	counts?: readonly number[]
): number {
	let total = 0
	let gained = 0
	let posed = NOT_POSED
	const seen = new Set<number>()
	casts.forEach((index, at) => {
		const item = items[index] ?? null
		const first = !seen.has(index)
		seen.add(index)
		if (item !== null) {
			const own = item.isWeapon && gained !== 0 ? { ...stats, strength: stats.strength + gained } : stats
			const cast = castOf(item, own, shield, counts?.[index] ?? 1, posed, first)
			total += cast.net + (first ? cast.once : 0)
			posed = cast.after
		}
		// Non cumulable : seul le 1er tir de l'arme pose son bonus, comme `selfGainOf`.
		const self = selfOf(index)
		if (self !== undefined && (self.stacks || casts.indexOf(index) === at)) gained += self.gain
	})
	return total
}

/** Espérance de max(0, X − `shield`) pour X uniforme sur [`low`, `high`] (jet du moteur : `value1 + jet × value2`). */
export function floorMean(low: number, high: number, shield: number): number {
	if (!(high > low)) return Math.max(0, low - shield)
	if (shield <= low) return (low + high) / 2 - shield
	if (shield >= high) return 0
	return (high - shield) * (high - shield) / (2 * (high - low))
}

/**
 * Dégâts nets espérés d'un item (moteur `EffectDamage`) : par feature, jet uniforme × statistique × critique (1,3, chance
 * `Stats.critical`), PUIS bouclier relatif (plafonné à 100) et absolu, plancher à 0 par coup : l'espérance du plancher est prise sur
 * le jet (`floorMean`), pas sur sa moyenne. Un bouclier négatif (la cible est vulnérable : `EffectVulnerability`,
 * `EffectAbsoluteVulnerability`) augmente chaque coup. Le poison (pur, `itemRaw`, ou d'un item mixte, `mixedPoison`) passe les boucliers.
 * Un lancer du caillou d'un bulbe invoqué sur sa cible (fiche 133, `BookSummonValue.ts`, `pebbleNet`).
 */
export function itemNet(item: BookItem, stats: Stats, shield: Shield): number {
	const killed = item.kill === true ? KILL_DAMAGE : 0
	if (shield.invincible === true) return killed
	if (item.poison === true) return itemRaw(item, stats) + killed
	return directNet(item, stats, shield) - healOnTarget(item, stats) + mixedPoison(item, stats) + killed
}

/**
 * Dégâts nets des seules features DAMAGE et LIFE_DAMAGE d'un lancer (`itemNet` sans le poison) ; `count` : nombre de cibles de sa zone pour
 * un coup multiplié (`BookItem.multiplied`).
 */
function directNet(
	item: BookItem, stats: Stats, shield: Shield, count = 1, posed: Posed = NOT_POSED,
	own: ReadonlyArray<{ readonly at: number; readonly relative: number; readonly absolute: number }> | null = null
): number {
	const base = scaled(item, stats)
	const chance = stats.critical ?? 0
	let net = 0
	item.hits.forEach((hit, j) => {
		// Vulnérabilité de la cible à ce coup : celle des lancers d'avant, et celles de ce lancer posées avant ce coup (bouclier négatif).
		let relative = (shield.relative || 0) - posed.relative
		let absolute = (shield.absolute || 0) - posed.absolute
		if (own !== null) for (const step of own) if (step.at <= j) { relative -= step.relative; absolute -= step.absolute }
		const kept = 1 - Math.min(100, relative) / 100
		const high = item.highs?.[j] ?? hit
		const low = 2 * hit - high
		const keep = (item.life?.[j] === true ? (stats.life ?? 0) / 100 : base) * kept * (item.multiplied?.[j] === true ? count : 1)
		const plain = floorMean(low * keep, high * keep, absolute)
		net += chance > 0 ? (1 - chance) * plain + chance * floorMean(low * keep * CRITICAL_FACTOR, high * keep * CRITICAL_FACTOR, absolute) : plain
	})
	return net
}

/**
 * Plus grand jet d'un lancer de `item` sur une cible aux boucliers `shield`, à `stats` (fiche 187, `Combo.peak`), calcul de `BeamKill.rollOf`
 * au jet maximal : chaque coup au maximum de sa feature (`highs`, sinon 2 × moyenne − minimum) × (1 + max(0, force) / 100) × critique (1,3 si
 * sa chance est positive), boucliers retirés, plancher 0, arrondi ; mise à mort comprise. Infini, sans borne, quand le jet dépend d'autre
 * chose que la table : vulnérabilité posée ou bonus de force (ordre du combo), coup selon mes PV, statistique autre que la force ; sans
 * minimum lisible (objets factices des tests).
 */
export function peakOf(item: BookItem, stats: Stats, shield: Shield, count = 1): number {
	if (item.poses !== undefined || item.self !== undefined || item.life !== undefined || item.stat !== "strength" || item.lows === undefined) return Infinity
	let peak = item.kill === true ? KILL_DAMAGE : 0
	if (shield.invincible === true) return peak
	const factor = 1 + Math.max(0, stats.strength) / 100
	const crit = (stats.critical ?? 0) > 0 ? CRITICAL_FACTOR : 1
	const kept = 1 - Math.min(100, shield.relative) / 100
	item.lows.forEach((low, j) => {
		const scale = factor * (item.multiplied?.[j] === true ? count : 1)
		const high = item.highs?.[j] ?? 2 * item.hits[j]! - low
		peak += Math.round(Math.max(0, high * scale * crit * kept - shield.absolute))
	})
	return peak
}
