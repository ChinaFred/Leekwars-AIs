// @version:5.8
// file version: 3
import { meanDamage } from "../Context/ShotPlan.js"
import type { BookObjective } from "./BookObjective.js"
import type { BulbModel } from "./BookSummon.js"

/**
 * Valeur MOYENNE d'un bulbe que j'invoque (candidat « invoquer » du faisceau, `BookBeam.ts` `summonOf`) : `N_eff × V̄`, points de score
 * avec MES poids, calculée sans jouer le tour du bulbe (avant, `playSimBulb` sur chaque case d'invocation : 50 à 87 % des opérations d'un
 * niveau puce prête, et une valeur sur 1 à 3 tours simulés seulement, qui perdait toujours contre 6 PT de tirs). Elle ne dépend ni de la
 * profondeur ni du tour simulé : mêmes entrées, même valeur (le poids du tour, `TURN_WEIGHTS`, s'applique ensuite comme à toute étape).
 * Un bulbe déjà sur le terrain, lui, joue son tour simulé (`bulbsRound`) : seul le bulbe invoqué dans l'enchaînement est valorisé ainsi.
 *
 * - Horizon : `N_eff = Σ_{k=1..R} S(k−1)`, S = survie du bulbe après k tours de bulbe (`BULB_SURVIVAL`), R = `SUMMON_HORIZON`.
 * - Par tour de bulbe : un bandage (soin sur moi, au plus ce qui me manque), un caillou ; la protéine (+force, `cover` de mes tours) prend
 *   les PT d'un tour sur `cycle` (sa recharge, au moins sa durée ; une par horizon si la recharge est négative ou inconnue) :
 *   V̄ = max(((cycle − 1) × (soin + caillou) + protéine) / cycle, soin + caillou).
 *   Soin Ĥ = u_h × min(h, M̂), M̂ = manquants / N_eff + dégâts encaissés par tour (somme des soins ≤ manquants + dégâts × N_eff) ;
 *   caillou P̂ = u_p × dégâts du caillou ; protéine B̂ = u_b × cover × D̂ × γ / (100 + force) (D̂ : mes dégâts par tour à PT pleins).
 * - Rendements décroissants : avec un bulbe déjà vivant, le soin (plafonné par mes PV manquants) et la protéine (ne s'empile pas) ne
 *   comptent plus ; il reste le caillou. Pas de protéine si ma force est déjà boostée.
 * - PV ennemis : les dégâts du caillou et de la protéine sur l'horizon, en PV, ne dépassent pas ce que les ennemis vivants peuvent encore
 *   perdre après mon tour (`SummonFacts.enemyLife`) : s'ils les dépassent, les deux termes sont réduits d'un même facteur, sinon la
 *   valeur est inchangée ; à 0 PV, il reste le soin. Majorant : mes propres tirs des tours suivants prennent aussi ces PV.
 * - Pas comptés : le leurre (bulbe pris pour cible : dégâts évités, hypothèse non mesurable), l'invocation critique (× 1,2).
 *
 * Constantes MESURÉES sur l'archive (17 bulbes chétifs, 7 combats, tous posés par l'ancienne règle d'invocation de fin de tour : petits
 * effectifs et biais) : à recalibrer sur de nouveaux combats ; `SUMMON_HORIZON` est un choix de politique. Non vérifié en combat.
 */

/**
 * Survie S(k) du bulbe après k tours de bulbe (k = 0 : il joue dès son invocation), mesurée : 0,88 après 1 tour, 0,63 de 2 à 5, 0,54
 * après 6 ; au-delà, la dernière valeur. Risque mesuré 0,066 par tour de bulbe : 0,19 si l'ennemi tire sur les bulbes, 0,02 sinon
 * (la mémoire de l'ennemi ne note pas ses tirs sur un bulbe : le risque moyen est pris partout).
 */
export const BULB_SURVIVAL: readonly number[] = [1, 0.88, 0.63, 0.63, 0.63, 0.63, 0.54]

/**
 * Tours de bulbe comptés (R) : CHOIX DE POLITIQUE appuyé sur la médiane de reste des combats d'archive, pas une mesure. N_eff = 3,1 à
 * R = 4 (2,5 à 3 ; 3,8 à 5).
 */
export const SUMMON_HORIZON = 4

/**
 * Taux de comportement observés (10 bulbes de soutien, 3 combats) : part des tours de bulbe où l'effet a vraiment servi. Soin : 0,48 de
 * « blessé et bulbe à ≤ 6 cases → soin ». Protéine : 0,33 des tours boostés (l'ennemi absorbe : dégâts nets dans 3 tours boostés sur 9).
 * Caillou : 0,13 (2,6 PV par tour de bulbe de soutien pour 20,98 par lancer).
 */
export const BULB_BEHAVIOR = { heal: 0.48, boost: 0.33, pebble: 0.13 } as const

/** N_eff : tours de bulbe espérés sur `horizon` tours (somme des survies S(0) à S(horizon − 1)). */
export function effectiveBulbTurns(horizon: number = SUMMON_HORIZON): number {
	let turns = 0
	for (let k = 0; k < Math.floor(horizon); k++) turns += BULB_SURVIVAL[Math.min(k, BULB_SURVIVAL.length - 1)]!
	return turns
}

/** Ce que le modèle du bulbe (`BulbModel`, données officielles) apporte par lancer : calculé une fois par puce d'invocation. */
export interface BulbWorth {
	/** Soin de son meilleur soin pur : soin moyen × (1 + sagesse du bulbe / 100) ; 0 sans. */
	readonly heal: number
	/** Gain de force de sa meilleure puce de boost (science du bulbe comprise, `boostItemsOf`) ; 0 sans. */
	readonly boost: number
	/** Mes tours couverts par ce boost : sa durée d'effet. Le moteur le fait tomber au début du tour du bulbe T + durée, donc il couvre
	 * mes tours T + 1 à T + durée (protéine, durée 2 : 2 tours ; avant : durée − 1 = 1, sous-estimé de moitié ; combats 55084891, 55084979). */
	readonly cover: number
	/** Tours d'un cycle (un tour de protéine, les autres au soin et au caillou) : sa recharge, au moins sa durée (`cycleOf`). */
	readonly cycle: number
	/** Dégâts moyens d'un lancer de sa meilleure puce à dégâts (force du bulbe, critiques espérés), avant boucliers ennemis. */
	readonly pebble: number
}

/**
 * Tours d'un cycle de la protéine : sa recharge, jamais moins que sa durée (relancée avant la fin de son effet, elle ne s'empile pas) ni
 * que 1. Recharge négative (une fois par combat), absente ou non finie (lecture prudente, comme `chipUsesOf`) : une protéine sur
 * l'horizon, `SUMMON_HORIZON` tours (avant : 1 tour, une protéine à chaque tour, ou `NaN`).
 */
function cycleOf(cooldown: number, cover: number): number {
	return Math.max(1, cover, Number.isFinite(cooldown) && cooldown >= 0 ? cooldown : SUMMON_HORIZON)
}

export function bulbWorthOf(model: BulbModel): BulbWorth {
	let heal = 0
	let boost = 0
	let cover = 0
	let cycle = 1
	for (const aid of model.aids) {
		if (aid.kind === "heal") { heal = Math.max(heal, aid.heal); continue }
		const strength = aid.boosts.filter((item) => item.stat === "strength")
		const gain = strength.reduce((sum, item) => sum + item.gain, 0)
		if (gain <= boost) continue
		boost = gain
		cover = Math.min(...strength.map((item) => item.turns))
		cycle = cycleOf(aid.chip.cooldown, cover)
	}
	let pebble = 0
	for (const chip of model.chips) pebble = Math.max(pebble, meanDamage(chip, model.strength) * model.critical)
	return { heal, boost, cover, cycle, pebble }
}

/** Poids de MON objectif (points par PV de dégâts, par PV de soin sur moi) : lus une fois par recherche (`valueWeights`). */
export interface ValueWeights { readonly attack: number; readonly selfHeal: number }

/** Les poids d'un objectif, lus par deux évaluations unitaires (l'objectif ne les expose pas ; ses termes sont linéaires). */
export function valueWeights(objective: BookObjective): ValueWeights {
	const none = { damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }
	return {
		attack: Math.max(0, objective.score({ ...none, damage: 1 })), selfHeal: Math.max(0, objective.score({ ...none, heal: 1 }))
	}
}

/** Ce que la valeur lit de l'état au moment de l'invocation. */
export interface SummonFacts {
	/** Mes PV manquants une fois mon soin du tour passé. */
	readonly missing: number
	/** Dégâts que j'encaisse en moyenne par tour (hypothèse du faisceau : `DAMAGE_TAKEN_FRACTION` × danger exposé de ma case finale). */
	readonly taken: number
	/** Ma force, boosts actifs et lancés ce tour compris. */
	readonly force: number
	/** Ma force est déjà boostée (effet actif ou lancé ce tour) : une protéine ne s'empile pas. */
	readonly boosted: boolean
	/** Mes dégâts moyens par tour à PT pleins et à cette force (D̂). */
	readonly damage: number
	/** J'ai déjà un bulbe vivant (sur le terrain ou invoqué dans l'enchaînement). */
	readonly hasBulb: boolean
	/** PV que les ennemis vivants peuvent encore perdre après mon tour (somme de leurs PV restants) ; absent : pas de plafond. */
	readonly enemyLife?: number
}

/** Valeur d'un bulbe invoqué, en points : composantes par tour de bulbe (avec mes poids, caillou et protéine déjà plafonnés par les PV
 * ennemis) et total `turns × perTurn`. */
export interface SummonValue {
	/** N_eff. */
	readonly turns: number
	/** V̄. */
	readonly perTurn: number
	readonly heal: number
	/** Protéine, sur ses `cover` tours (non divisée par le cycle). */
	readonly boost: number
	readonly pebble: number
	readonly total: number
}

export function summonValue(
	worth: BulbWorth, weights: ValueWeights, facts: SummonFacts, horizon: number = SUMMON_HORIZON
): SummonValue {
	const turns = effectiveBulbTurns(horizon)
	const first = !facts.hasBulb
	const missing = turns > 0 ? Math.max(0, facts.missing) / turns + Math.max(0, facts.taken) : 0
	const heal = first ? weights.selfHeal * BULB_BEHAVIOR.heal * Math.min(worth.heal, missing) : 0
	const force = first && !facts.boosted ? facts.damage * worth.boost / (100 + Math.max(0, facts.force)) : 0
	// Plafond par les PV ennemis : dégâts de l'horizon, en PV, dans la forme que V̄ retient à valeurs pleines (avec protéine si elle vaut au
	// moins soin + caillou) ; au-delà des PV restants, caillou et protéine sont réduits d'un même facteur. Si V̄ passe alors à la forme sans
	// protéine, ses dégâts (le caillou seul) sont plus petits : le plafond tient.
	const stone = BULB_BEHAVIOR.pebble * worth.pebble
	const lift = BULB_BEHAVIOR.boost * worth.cover * force
	const withBoost = weights.attack * lift >= heal + weights.attack * stone
	const dealt = turns * (withBoost ? ((worth.cycle - 1) * stone + lift) / worth.cycle : stone)
	const left = facts.enemyLife === undefined ? Infinity : Math.max(0, facts.enemyLife)
	const cap = dealt <= left ? 1 : left / dealt
	const pebble = weights.attack * BULB_BEHAVIOR.pebble * worth.pebble * cap
	const boost = weights.attack * BULB_BEHAVIOR.boost * worth.cover * force * cap
	const steady = heal + pebble
	const perTurn = Math.max(((worth.cycle - 1) * steady + boost) / worth.cycle, steady)
	return { turns, perTurn, heal, boost, pebble, total: turns * perTurn }
}
