// @version:5.8
// file version: 10
import { STEP_RELATIVE } from "../Context/ShotPlan.js"
import { KILL_DAMAGE } from "../Context/RareEffects.js"
import { type PoseStep, selfGainOf } from "./BookItem.js"
import { CRITICAL_FACTOR, type Shield, criticalChanceOf } from "./BookDamage.js"
import type { Combo } from "./CombatBook.js"
import { KILL_MARGIN } from "./TacticalScore.js"
import { type Plan, type SimEnemy, type SimState, type Variant, missedLoss } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { NO_DEAD, type StateFacts, agilityOf, blowOf, targetOf, wins } from "./BeamFacts.js"

/**
 * Mise à mort d'une cible par un combo du faisceau (fiche 119) : jets du combo (`rollOf`), certitude de la mise à mort (`sureKill`, seul
 * endroit de la règle), chance de tuer quand elle n'est pas sûre (`killOdds`), sa certitude aux tours simulés (`stepOddsOf`, fiche 188) et
 * cibles tuées sans gagner (`finishedOf`). Version 40 : 119 (jet), 185 (chance pour tout ennemi, crédit d'équipe), 186 et 187 (coût, borne au
 * jet maximal), 188 (certitude des tours simulés), 189 (garde par parent du faisceau). Version 41 : 190 (chance de vie d'une cible déjà visée
 * au jet incertain, `SimEnemy.alive`, `missedWeight`), 193 (base mesurée de la prime d'un poireau ennemi, `killBaseOf`).
 */

/**
 * Certitude c_k d'une mise à mort prévue au tour simulé k (fiche 188) : elle compte à c_k × P (sûre : c_k). Mesure (archive v15 à v39,
 * 16 versions, enchaînements choisis par l'état de départ de la fiche, rejoués sur 672 poireaux) : 1 612 mises à mort prévues aux tours
 * simulés 2 et 3 dont l'étape du tour joué a été jouée au combat, cible vivante au début du tour r + k ; réalisée : le même build, rejoué au
 * tour réel r + k, la tue au tour joué (1 sûre, P sinon : P y est calibrée, fiche 186). Rapportée à la part réalisée des dégâts prévus des
 * étapes du même tour qui tirent sans tuer (0,637 et 0,534 : ce que les poids des tours couvrent déjà, rien n'est compté deux fois), par
 * moindres carrés : c_1 = 0,79 (IC95 0,72 à 0,86), c_2 = 0,49 (0,43 à 0,56). Validation croisée par version : erreur quadratique 329,9 sans
 * facteur, 279,1 avec (11 versions sur 16 mieux prédites) ; avec la mort réelle de la cible au combat : 0,74 et 0,49, 359,5 → 301,7. Sûres
 * seules 0,80 et 0,49 ; tentatives seules 1,19 et 0,66 (la forme c_k × P les traite ensemble). Tour joué : 1 (P y est calibrée).
 */
export const KILL_CERTAINTY: readonly number[] = [1, 0.79, 0.49]

/** Certitude d'une mise à mort prévue au tour `k` du faisceau (`KILL_CERTAINTY`, la dernière au-delà). */
export function certaintyOf(k: number): number {
	return KILL_CERTAINTY[Math.min(k, KILL_CERTAINTY.length - 1)]!
}

/**
 * Une mise à mort sûre (`sureKill`) l'est-elle dans le monde de l'étape du tour `k` ? Au tour joué (c_0 = 1) ; à mon dernier tour du combat
 * aussi (`BeamEnd.endScore` y lit sa propre chance de victoire, fiche 156). Aux autres tours simulés, elle vaut c_k (`stepOddsOf`) : l'étape
 * est celle du monde raté (lecture prudente : létalité et état suivant de ce monde), son score mêle les deux mondes.
 */
export function sureInWorld(env: BeamEnv, k: number): boolean {
	return k === 0 || (env.end !== undefined && k === env.end.last)
}

/**
 * Chance de la mise à mort de `target` au tour simulé `k`, hors du monde sûr (`sureInWorld`, fiche 188) : c_k si le jet minimal la tue
 * (`rolled`, `sureKill`), sinon c_k × sa chance au jet `odds` (`killOdds` ; null si P = 0 ou sans jet connu : aucune mise à mort) ; × sa
 * chance de vie (`SimEnemy.alive`, fiche 190 : une cible déjà visée au jet incertain n'est tuée par ce tour que si elle vit encore). Le monde
 * raté garde les PV perdus à la chance du jet (`missedLoss` : ses PV si elle est sûre, comme à P = 1). Au monde sûr, l'appelant lit `odds`.
 */
export function stepOddsOf(k: number, rolled: boolean, odds: KillOdds | null, target: SimEnemy): KillOdds | null {
	const certainty = certaintyOf(k) * (target.alive ?? 1)
	if (rolled) return { chance: certainty, missed: target.life }
	return odds === null ? null : { chance: certainty * odds.chance, missed: missedLoss(odds.chance, odds.missed, target) }
}

/**
 * Poids des gains sur `target`, cible d'une mise à mort incertaine, dans le monde raté (fiche 190) : elle vit à la chance a (`SimEnemy.alive`)
 * et l'étape la tue à la chance `chance` (`stepOddsOf`, qui comprend a) ; le monde raté pèse 1 − `chance`, elle y vit à (a − `chance`) /
 * (1 − `chance`). Ses gains dans les deux mondes valent alors a × (chance au jet × monde tué + (1 − chance au jet) × monde raté). 1 si elle
 * vit à coup sûr.
 */
export function missedWeight(target: SimEnemy, chance: number): number {
	const alive = target.alive
	return alive === undefined ? 1 : chance < 1 ? (alive - chance) / (1 - chance) : 0
}

/**
 * Base de la prime de mise à mort d'un poireau ennemi qui n'est pas le dernier (fiche 193, décision de l'éleveur du 8 décembre, variante c) : ce
 * que sa mort épargne à mon équipe au-delà des 3 tours simulés, `LEEK_KILL_BASE` + `LEEK_KILL_SHARE` × sa part du danger de nos cases au tour
 * réel (`BeamEnv.teamPartOf`). Mesuré sur l'archive v15 à v39 (462 combats ; 140 paires où ce poireau, presque mort au bord de l'horizon, PV < 150,
 * vit encore ; 45 combats, 7 versions) : PV qu'il ôte encore à mon équipe à ses tours j ≥ 3, 159 + 0,19 × part (fiche 191, meilleure que la
 * constante hors de 6 versions sur 7) ; PV qu'il donne encore à son camp (soins, boucliers, boosts), une constante, 275 (fiche 192, IC95 117 à
 * 507 ; 45 % d'un seul combat, 163 sans lui) ; leur somme, 434 + 0,19 × part, est la meilleure forme hors version (5 versions sur 7).
 */
export const LEEK_KILL_BASE = 434
/** Pente de la base sur la part du danger de nos cases (`LEEK_KILL_BASE`, fiches 191 et 192 : IC95 de l'ajustement 0,06 à 0,57). */
export const LEEK_KILL_SHARE = 0.19

/**
 * Base de la prime de mise à mort de `enemy` (`TurnOutcome.killed`, avant les poids de sa chance de vie et de la mise à mort) : un poireau ennemi
 * qui n'est pas le dernier vaut `LEEK_KILL_BASE` + `LEEK_KILL_SHARE` × sa part (fiche 193). Une invocation, un bulbe de soutien (fiche 160) et la
 * cible dont la mort gagne le combat (`wins` ; tuée après `before`, cible achevée du même tour : `wins` des deux) gardent `current`, les PV que le
 * tour lui retire hors PV regagnés (base de la version 40).
 */
export function killBaseOf(env: BeamEnv, facts: StateFacts, enemy: SimEnemy, current: number, before?: SimEnemy): number {
	if (enemy.support === true || enemy.enemy.summoned === true || (before === undefined ? wins(facts, enemy) : wins(facts, before, enemy))) return current
	return LEEK_KILL_BASE + LEEK_KILL_SHARE * (env.teamPartOf?.(enemy.enemy.id) ?? 0)
}

/** Jet lu par `rollOf` : le plus petit (sans critique). */
const ROLL_LOW = 0
/** Jet lu par `rollOf` : le plus grand (critique compris si sa chance est positive). */
const ROLL_HIGH = 1
/** Jet lu par `rollOf` : sa loi, coups de chaque lancer (`law`), rien n'est sommé que la mise à mort (`KILL`). */
const ROLL_LAW = 2

/** Valeur d'une vulnérabilité posée au jet `roll` : minimale, maximale (× critique `crit`) ou moyenne (× critique espéré `crit`, comme la table). */
function poseAt(step: PoseStep, roll: number, crit: number): number {
	return roll === ROLL_LOW ? step.low : roll === ROLL_HIGH ? (2 * step.value - step.low) * crit : step.value * crit
}

/**
 * Jet d'un combo sur la cible vue par la table `view` (`aimOf`) (moteur, `EffectDamage`) : par lancer, chaque feature DAMAGE au jet du lancer,
 * de `BookItem.lows` à `highs` (facteur d'éclaboussure compris) × (1 + max(0, force) / 100) × critique, boucliers de la cible retirés à chaque
 * coup (fiche 118 ; relatif plafonné à 100 puis absolu, plancher 0 ; négatifs : vulnérabilité, chaque coup gagne), arrondi. Un poison n'inflige
 * rien ce tour : 0. Un tir d'arme lit aussi le bonus de force de ses tirs d'avant (`BookItem.self`, ordre du combo) ; les puces, lancées avant
 * les tirs, ne le lisent pas. `roll` : `ROLL_LOW`, plus petit jet sans critique, vulnérabilités posées et bonus de force à leur minimum ;
 * `ROLL_HIGH`, plus grand jet, critique compris si `critical` > 0, eux à leur maximum ; `ROLL_LAW`, coups de chaque lancer poussés dans `law`
 * (a, b, bouclier : dégâts (a + b × jet) × critique − bouclier, plancher 0), eux à leur moyenne (critique espéré), rendu : la seule mise à mort.
 */
function rollOf(
	env: BeamEnv, state: SimState, view: Shield, combo: Combo, force: number, roll: number, critical: number, law: number[][] | null
): number {
	const items = view.summoned === true ? env.catalog.book.summonItems! : env.catalog.book.items
	const relative = Math.min(100, view.relative)
	const absolute = view.absolute
	const crit = roll === ROLL_HIGH ? (critical > 0 ? CRITICAL_FACTOR : 1) : roll === ROLL_LAW ? 1 + (CRITICAL_FACTOR - 1) * critical : 1
	let total = 0
	let gained = 0
	// Vulnérabilité que les lancers d'avant ont posée (`PoseStep`, au jet lu) : ordre joué, puces puis armes.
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
		const hits: number[] | null = law === null ? null : []
		// Coup selon mes PV (`BookItem.life`) : mes PV du tour ; coup multiplié : × le nombre de cibles de sa zone (`Shield.counts`).
		if (view.invincible !== true) item.lows.forEach((low, j) => {
			let own = 0
			let ownAbsolute = 0
			for (const step of item.poses ?? []) {
				if (step.at <= j && (step.stacks || first)) { if (step.kind === STEP_RELATIVE) own += poseAt(step, roll, crit); else ownAbsolute += poseAt(step, roll, crit) }
			}
			const scale = (item.life?.[j] === true ? state.life / 100 : factor) * (item.multiplied?.[j] === true ? view.counts?.[index] ?? 1 : 1)
			const kept = 1 - Math.min(100, relative - posedRelative - own) / 100
			const shield = absolute - posedAbsolute - ownAbsolute
			if (roll === ROLL_LOW) total += Math.round(Math.max(0, low * scale * kept - shield))
			else {
				const high = item.highs?.[j] ?? 2 * item.hits[j]! - low
				if (hits === null) total += Math.round(Math.max(0, high * scale * crit * kept - shield))
				else hits.push(low * scale * kept, (high - low) * scale * kept, shield)
			}
		})
		if (hits !== null && hits.length > 0) law!.push(hits)
		for (const step of item.poses ?? []) {
			if (!(step.stacks || first)) continue
			if (step.kind === STEP_RELATIVE) posedRelative += poseAt(step, roll, crit)
			else posedAbsolute += poseAt(step, roll, crit)
		}
		// Non cumulable : seul le 1er tir de l'arme pose son bonus (les suivants le remplacent).
		const self = item.self
		if (self !== undefined && (self.stacks || order.indexOf(index) === at)) {
			gained += roll === ROLL_LOW ? self.low : roll === ROLL_HIGH ? 2 * self.gain - self.low : self.gain
		}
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

/**
 * Jet minimal (`sureKill`) et chance de tuer (`killOdds`) du combo d'une cible sans tir d'avant ni bulbe tué avant, au tour `k` de l'état
 * (fiche 186) : ils ne dépendent que de l'état, de la variante, de la cible et du combo. Lus une fois par (état, variante, cible, combo) au
 * lieu d'une fois par classe de case, étape construite et ensemble d'aides du raffinement ; la cible vue par la table, la force et la chance de
 * critique (`aimOf`) une fois par (état, variante, cible).
 */
interface KillReads { aim?: KillAim; readonly low: Map<Combo, number>; readonly odds: Map<Combo, KillOdds | null> }
interface KillMemo { readonly k: number; readonly variants: Map<Variant, Map<SimEnemy, KillReads>> }
const killMemos = new WeakMap<SimState, KillMemo>()

/** Lectures mémoïsées de (`state`, `k`, `variant`, `target`) ; null si l'état a déjà été lu à un autre tour (aucune mémoire). */
function killMemoOf(state: SimState, k: number, variant: Variant, target: SimEnemy): KillReads | null {
	let memo = killMemos.get(state)
	if (memo === undefined) killMemos.set(state, memo = { k, variants: new Map() })
	else if (memo.k !== k) return null
	let targets = memo.variants.get(variant)
	if (targets === undefined) memo.variants.set(variant, targets = new Map())
	let reads = targets.get(target)
	if (reads === undefined) targets.set(target, reads = { low: new Map(), odds: new Map() })
	return reads
}

/** Ce que les jets d'une cible lisent de la variante (`aimOf`) : la cible vue par la table (`targetOf`), la force et la chance de critique. */
interface KillAim { readonly view: Shield; readonly force: number; readonly critical: number }

/**
 * La cible `target` vue par la table de la variante au tour `k` (`targetOf`, avec la réduction d'effets de la variante, `aimedOf`), sans les
 * effets de `gone` (bulbe de soutien tué avant le combo, suite), et la force et la chance de critique de la variante ; lues une fois par `reads`.
 */
function aimOf(env: BeamEnv, state: SimState, k: number, variant: Variant, target: SimEnemy, gone: number | undefined, reads: KillReads | null): KillAim {
	const known = reads?.aim
	if (known !== undefined) return known
	const aim = {
		view: targetOf(env, state, aimedOf(target, variant), k, gone), force: forceOf(env, state, variant), critical: criticalChanceOf(agilityOf(env, state, variant))
	}
	if (reads !== null) reads.aim = aim
	return aim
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
 * Seul endroit de la règle (fiche 119) : sûre quand le jet minimal du combo (`rollOf`) atteint ses PV (`SURE_BY_ROLL`). La marge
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
	// Jet minimal : mémoïsé sans tir d'avant ni bulbe tué avant (`killMemoOf`).
	const reads = gain === 0 && gone === undefined ? killMemoOf(state, k, variant, target) : null
	let low = reads?.low.get(combo)
	if (low === undefined) {
		const aim = aimOf(env, state, k, variant, target, gone, reads)
		low = rollOf(env, state, aim.view, combo, aim.force + gain, ROLL_LOW, 0, null)
		reads?.low.set(combo, low)
	}
	if (low >= life) return SURE_BY_ROLL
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
 * Majorant du jet maximal de `combo` (critique compris) quand la moyenne lue `before` n'est pas `total` (fiche 187) : la table est lue avec un
 * facteur de boost f = `before` / `total` (`CombatBook.resolveBoost` : sans bouclier absolu, coups proportionnels à la force), chaque coup au
 * plus max(1, f) × (son jet à la table + 0,5) + 0,5. Infini sans `Combo.peak` ou sans moyenne.
 */
function peakBound(combo: Combo, before: number): number {
	const total = combo.total
	if (!(total > 0)) return Infinity
	const half = 0.5 * combo.hitCount
	return Math.max(1, before / total) * ((combo.peak ?? Infinity) + half) + half
}

/**
 * Mise à mort qui n'est pas sûre (`killOdds`) : `chance`, P, chance que le jet du combo tue sa cible ; `missed`, dégâts directs moyens du combo
 * sur elle quand il ne la tue pas (monde raté : ses PV au tour suivant, le terme attack de l'étape).
 */
export interface KillOdds { readonly chance: number; readonly missed: number }

/**
 * Chance que `combo` tue `target` quand sa mise à mort n'est pas sûre (`sureKill` rend `NOT_SURE`), et dégâts du monde où le jet échoue
 * (`KillOdds`). Null quand P = 0 : le jet maximal, critique compris, ne la tue pas (`rollOf`) ; null aussi à défaut de jet connu, comme
 * `sureKill` (soin rendu à la cible par le combo, poison du combo ou déjà posé) : la marge reste alors le seul juge. Entre les deux, P se lit
 * sur la loi du combo (`oddsOf`). Fiche 187 : null d'abord sans calcul quand le jet maximal du combo sur la cible de sa table ne la tue pas
 * (`Combo.peak`, exact quand `before`, ce que la cible perd en moyenne avant de jouer, `blowOf.before`, est le `total` de la table ; sinon
 * `peakBound`), si la table voit la cible comme le jet : ni tir d'avant, ni bulbe tué avant, ni réduction d'effets de la variante sur elle
 * (`aimedOf`) ; les autres cas de null n'en dépendent pas. `gain`, `low` : force moyenne et minimale que les tirs d'avant posent (suite) ;
 * `gone` : bulbe de soutien tué avant.
 */
export function killOdds(
	env: BeamEnv, state: SimState, k: number, variant: Variant, combo: Combo, target: SimEnemy, before: number, gain = 0, low = 0, gone?: number
): KillOdds | null {
	const life = target.life
	if ((before === combo.total ? combo.peak ?? Infinity : peakBound(combo, before)) < life && gone === undefined && gain === 0 && low === 0 &&
		(variant.release === undefined || variant.release.enemyId !== target.enemy.id)) return null
	if ((combo.heal ?? 0) > 0 || combo.poison !== undefined || target.poisoned !== undefined) return null
	// Mémoïsée sans tir d'avant ni bulbe tué avant (`killMemoOf`).
	const reads = gain === 0 && low === 0 && gone === undefined ? killMemoOf(state, k, variant, target) : null
	const known = reads?.odds.get(combo)
	if (known !== undefined) return known
	const { view, force, critical } = aimOf(env, state, k, variant, target, gone, reads)
	let odds: KillOdds | null = null
	if (rollOf(env, state, view, combo, force + 2 * gain - low, ROLL_HIGH, critical, null) >= life) {
		const law: number[][] = []
		const constant = rollOf(env, state, view, combo, force + gain, ROLL_LAW, critical, law)
		odds = oddsOf(law, constant, critical, life)
	}
	reads?.odds.set(combo, odds)
	return odds
}

/** Chance que la suite du plan `p` tue sa cible (`killOdds`, `before` : ce qu'elle perd) : après le combo qui achève la cible, comme `followSureKill`. */
export function followKillOdds(env: BeamEnv, p: Plan, before: number): KillOdds | null {
	const follow = p.follow!
	const items = env.catalog.book.items
	return killOdds(env, p.state, p.k, p.variant, follow.combo, follow.target, before, selfGainOf(items, p.combo.items), selfGainOf(items, p.combo.items, true),
		carries(env, p.target!, follow.target) ? p.target!.enemy.id : undefined)
}

/** Points par branche de critique du lancer lu exactement, où la loi des autres lancers est relue (`oddsOf`) : milieux de tranches égales du jet. */
const ODDS_GRID = 8
/** Chance sous laquelle un motif de critiques des autres lancers est écarté (`oddsOf`) ; les motifs gardés sont renormalisés. */
const PATTERN_FLOOR = 1e-3

/**
 * Une branche de critique d'un lancer (`oddsOf`), de chance `weight` : ses coups (`rollOf`, a, b, bouclier) font des dégâts non arrondis
 * linéaires par morceaux de son jet u, uniforme sur [0, 1] ; `us` : 0, 1 et les jets où un coup quitte son plancher, triés ; `xs` : les
 * dégâts en ces points ; moyenne et variance exactes.
 */
interface Branch { readonly us: readonly number[]; readonly xs: readonly number[]; readonly weight: number; readonly mean: number; readonly variance: number }

function branchOf(hits: readonly number[], crit: number, weight: number): Branch {
	const us = [0, 1]
	for (let h = 0; h < hits.length; h += 3) {
		const b = hits[h + 1]!
		if (!(b > 0)) continue
		const u = (hits[h + 2]! / crit - hits[h]!) / b
		if (u > 0 && u < 1) us.push(u)
	}
	if (us.length > 2) us.sort((x, y) => x - y)
	const xs: number[] = []
	for (const u of us) {
		let x = 0
		for (let h = 0; h < hits.length; h += 3) x += Math.max(0, (hits[h]! + hits[h + 1]! * u) * crit - hits[h + 2]!)
		xs.push(x)
	}
	let mean = 0
	let square = 0
	for (let i = 1; i < us.length; i++) {
		const width = us[i]! - us[i - 1]!
		const a = xs[i - 1]!
		const b = xs[i]!
		mean += (a + b) / 2 * width
		square += (a * a + a * b + b * b) / 3 * width
	}
	return { us, xs, weight, mean, variance: Math.max(0, square - mean * mean) }
}

/** Ajoute à `out` la part de `branch` : chance que ses dégâts atteignent `t` (`p`), espérance de ses dégâts quand ils restent sous `t` (`below`). */
function tailInto(branch: Branch, t: number, out: { p: number; below: number }): void {
	const { us, xs, weight } = branch
	let below = 0
	for (let i = 1; i < us.length; i++) {
		const a = xs[i - 1]!
		const b = xs[i]!
		if (b >= t) {
			const u = a >= t ? us[i - 1]! : us[i - 1]! + (t - a) * (us[i]! - us[i - 1]!) / (b - a)
			out.p += weight * (1 - u)
			out.below += weight * (below + (a + t) / 2 * (u - us[i - 1]!))
			return
		}
		below += (a + b) / 2 * (us[i]! - us[i - 1]!)
	}
	out.below += weight * below
}

/** Φ, loi normale centrée réduite (Abramowitz et Stegun 7.1.28 pour erf, erreur < 3e-7), sans exponentielle. */
function normalCdf(z: number): number {
	const x = Math.abs(z) * 0.7071067811865476
	let q = 1 + x * (0.0705230784 + x * (0.0422820123 + x * (0.0092705272 + x * (0.0001520143 + x * (0.0002765672 + x * 0.0000430638)))))
	q *= q
	q *= q
	q *= q
	q *= q
	return z >= 0 ? 1 - 0.5 / q : 0.5 / q
}

/**
 * Chance que les lancers `law` (coups de chacun : `rollOf`) plus `constant` atteignent `life` PV, et dégâts moyens quand ils n'y arrivent pas.
 * Moteur : un jet uniforme par lancer, commun à ses coups ; critique × 1,3 à la chance `critical` par lancer ; boucliers à chaque coup ; arrondi
 * (continuité : la somme non arrondie atteint `life` − 0,5). Méthode : le lancer de plus grande variance, X, est lu exactement sur `ODDS_GRID`
 * jets par branche de critique ; un seul autre lancer : sa queue exacte ; plusieurs : leurs motifs de critiques (chance ≥ `PATTERN_FLOOR`),
 * chacun en loi normale de moyenne et variance exactes. Erreur contre la convolution fine (`refactoring/sondes/victoire/killprob.mjs`, boucliers
 * ajoutés), 4 491 cas tirés au hasard : 0,09 point en moyenne, 5 au plus ; trois étincelles sur 85 PV : 81,0 % contre 80,4 %.
 */
export function oddsOf(law: readonly number[][], constant: number, critical: number, life: number): KillOdds {
	const t = life - 0.5 - constant
	const casts = law.map((hits) => critical > 0 ? [branchOf(hits, 1, 1 - critical), branchOf(hits, CRITICAL_FACTOR, critical)] : [branchOf(hits, 1, 1)])
	const out = { p: 0, below: 0 }
	if (casts.length === 0) return { chance: t <= 0 ? 1 : 0, missed: constant }
	let x = 0
	for (let i = 1; i < casts.length; i++) if (casts[i]![0]!.variance > casts[x]![0]!.variance) x = i
	if (casts.length === 1) {
		for (const branch of casts[0]!) tailInto(branch, t, out)
		return oddsFrom(out.p, out.below, constant, life)
	}
	const rest = casts.length === 2 ? casts[1 - x]! : null
	// Plusieurs autres lancers : motifs de critiques (chance, moyenne, écart type, à la suite).
	const patterns: number[] = []
	if (rest === null) {
		let open = [1, 0, 0]
		casts.forEach((cast, i) => {
			if (i === x) return
			const next: number[] = []
			for (let j = 0; j < open.length; j += 3) {
				for (const branch of cast) {
					const weight = open[j]! * branch.weight
					if (weight >= PATTERN_FLOOR) next.push(weight, open[j + 1]! + branch.mean, open[j + 2]! + branch.variance)
				}
			}
			open = next
		})
		let total = 0
		for (let j = 0; j < open.length; j += 3) total += open[j]!
		for (let j = 0; j < open.length; j += 3) patterns.push(open[j]! / total, open[j + 1]!, Math.pow(open[j + 2]!, 0.5))
	}
	let p = 0
	let below = 0
	for (const branch of casts[x]!) {
		const { us, xs } = branch
		const share = branch.weight / ODDS_GRID
		let at = 1
		for (let m = 0; m < ODDS_GRID; m++) {
			const u = (m + 0.5) / ODDS_GRID
			while (us[at]! < u) at++
			const value = xs[at - 1]! + (u - us[at - 1]!) * (xs[at]! - xs[at - 1]!) / (us[at]! - us[at - 1]!)
			const s = t - value
			out.p = 0
			out.below = 0
			if (rest !== null) for (const other of rest) tailInto(other, s, out)
			else {
				for (let j = 0; j < patterns.length; j += 3) {
					const weight = patterns[j]!
					const mean = patterns[j + 1]!
					const deviation = patterns[j + 2]!
					if (!(deviation > 0)) {
						if (mean >= s) out.p += weight
						else out.below += weight * mean
						continue
					}
					const z = (s - mean) / deviation
					const cdf = normalCdf(z)
					out.p += weight * (1 - cdf)
					// E[R ; R < s] = moyenne × Φ(z) − écart type × φ(z), φ(z) = e^(−z²/2) / √(2π).
					out.below += weight * (mean * cdf - deviation * 0.3989422804014327 * Math.pow(2.718281828459045, -z * z / 2))
				}
			}
			p += share * out.p
			below += share * (out.below + value * (1 - out.p))
		}
	}
	return oddsFrom(p, below, constant, life)
}

/** `KillOdds` de la chance `p` et de l'espérance `below` des dégâts des lancers sous le seuil : `missed` = `constant` + below / (1 − P), au plus `life`. */
function oddsFrom(p: number, below: number, constant: number, life: number): KillOdds {
	const chance = Math.min(1, Math.max(0, p))
	return { chance, missed: chance < 1 - 1e-9 ? Math.min(life, constant + below / (1 - chance)) : constant }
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

/**
 * Cibles du plan `p` tuées sans gagner (`fallenOf`), leurs certitudes lues (`sureKill`, mort avant de jouer : direct et 1er tick de poison)
 * dans le monde de l'étape (`sureInWorld`, fiche 188 : aux tours simulés, monde raté ; la cible achevée d'une suite reste tuée).
 */
export function finishedOf(env: BeamEnv, p: Plan, facts: StateFacts): readonly number[] {
	if (p.target === null) return NO_DEAD
	const follow = p.follow
	const world = sureInWorld(env, p.k)
	const sure = (world || follow !== undefined) && sureKill(env, p.state, p.k, p.variant, p.combo, p.target, blowOf(p.target, p.combo, p.net).before) !== NOT_SURE
	const followSure = world && follow !== undefined && followSureKill(env, p, blowOf(follow.target, follow.combo, follow.net).before) !== NOT_SURE
	return fallenOf(facts, p, sure, followSure)
}
