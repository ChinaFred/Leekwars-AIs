// @version:5.8
// file version: 10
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
 *   V̄ = leurre + max(((cycle − 1) × (soin + caillou) + protéine) / cycle, soin + caillou).
 *   Soin Ĥ = u_h × min(h, M̂), M̂ = manquants / N_eff + dégâts encaissés par tour (somme des soins ≤ manquants + dégâts × N_eff) ;
 *   caillou P̂ = u_p × max(0, dégâts du caillou − PV regagnés que sa cible garde après mon tour, `regained`) × Σ_{k ≥ c} S(k) / N_eff, c =
 *   premier tour de bulbe où un ennemi est à portée (fiche 309, `bulbContact` ; avant : tous les tours, même à 15 cases sans contact :
 *   55129193, 8 bulbes à 8,8 chacun) ; protéine (fiche 124) B̂ = max_{t < R} S(t) × Σ_{j=t+1..t+cover} w_j × g_j : lancée à son meilleur
 *   tour de bulbe t, elle couvre mes tours t + 1 à t + cover après l'invocation ; g_j = son gain relu sur l'étape de ce tour quand
 *   l'enchaînement le simule (`SummonFacts.planned`, sans u_b : le plan dit si je tire), sinon le modèle de contact de la fiche 109,
 *   u_b × D̂ × γ / (100 + force) à partir de mon premier tour de tir (`contact`), 0 avant (D̂ : mes dégâts par tour à PT pleins) ; w_j : poids
 *   de ce tour relatif à celui de l'invocation (`discount`). Avant : u_b × cover × D̂ × γ / (100 + force) même hors de portée (combat
 *   55102847, tour 1 : 39,0 de protéine sur 46,6, ennemi à 25 cases).
 * - Leurre (fiche 124) L̂ = `defense` × `DECOY_SHARE` × dégâts que j'encaisse par tour (perte attendue de ma case finale, au plus son danger :
 *   je n'évite pas plus que ce que je subirais) : part des dégâts ennemis qu'un bulbe prend à ma place.
 * - Rendements décroissants : avec un bulbe déjà vivant, le soin (plafonné par mes PV manquants), la protéine (ne s'empile pas) et le leurre
 *   (mesuré avec au moins un bulbe vivant) ne comptent plus ; il reste le caillou. Pas de protéine si ma force est déjà boostée.
 * - Soin ennemi (fiche 124, comme mes tirs, fiche 113) : les dégâts du bulbe retirent d'abord les PV que sa cible a regagnés par soin simulé,
 *   sans crédit : le caillou de chacun de ses tours face aux PV regagnés que mon tour d'invocation laisse (même part à chaque tour, hypothèse),
 *   les gains relus de la protéine nets de ceux que mes tirs retirent (`BookBeam.ts`). Le modèle de contact de la protéine n'en retire rien :
 *   mes propres tirs les retirent d'abord.
 * - PV ennemis : les dégâts du caillou et de la protéine sur l'horizon, en PV, ne dépassent pas ce que les ennemis vivants peuvent encore
 *   perdre après mon tour (`SummonFacts.enemyLife`) : s'ils les dépassent, les deux termes sont réduits d'un même facteur, sinon la
 *   valeur est inchangée ; à 0 PV, il reste le soin. Majorant : mes propres tirs des tours suivants prennent aussi ces PV.
 * - Prochaine invocation (fiche 124) : comptée par le faisceau au-delà de son dernier tour, au tour où la puce est prête (`BookBeam.ts`,
 *   `nextSummonCredit`), à la probabilité que le combat dure jusque-là (`FIGHT_ONGOING`).
 * - Pas comptée : l'invocation critique (× 1,2).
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

/**
 * Part des dégâts ennemis qui pouvaient tomber sur moi et qu'un bulbe prend à ma place (leurre), MESURÉE le 30 novembre 2026 sur 62 combats
 * de Kassbi seul (7ed890c, f0b5f68, 37e41a9 ; 188 bulbes invoqués ; actions de `fight.json`, script hors dépôt) : sur 8 225 PV de coups
 * ennemis directs sur nos bulbes, 1 776 venaient d'un tir dont l'auteur pouvait viser Kassbi avec le même item (portée, motif, ligne de vue)
 * depuis une case à portée de ses PM de début de tour (607 depuis sa case de tir), 277 d'un coup qui touchait aussi Kassbi, le reste hors
 * d'atteinte de Kassbi ; Kassbi a reçu 28 991 PV pendant qu'un de nos bulbes vivait. 1 776 / (1 776 + 28 991) = 5,8 % : MAJORANT (2,1 %
 * sans déplacement de l'ennemi). Le poison sur nos bulbes (378 PV, lanceur non nommé) n'est pas compté.
 */
export const DECOY_SHARE = 0.058

/**
 * Probabilité que le combat dure encore r tours (`FIGHT_ONGOING[r]`, au-delà de la table : la dernière valeur) : part des tours de Kassbi
 * suivis d'au moins r autres de ses tours, MESURÉE le 30 novembre 2026 sur 86 combats (7ed890c, f0b5f68, 37e41a9 ; 1 437 tours ; dernier
 * tour de Kassbi médian 10, quartiles 6 et 19). Elle pondère la prochaine invocation au-delà de l'horizon (fiche 124) : moins d'une chance
 * sur deux au-delà de 10 tours, durée de vie probable du combat.
 */
export const FIGHT_ONGOING: readonly number[] = [
	1, 0.94, 0.88, 0.82, 0.76, 0.71, 0.67, 0.62, 0.58, 0.54, 0.5, 0.47, 0.44, 0.42, 0.4, 0.38, 0.36, 0.34, 0.32, 0.31, 0.29
]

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

/**
 * Poids de MON objectif (points par PV de dégâts, par PV de soin sur moi, par PV que je m'attends à perdre : `defense`, absent : 0) : lus une
 * fois par recherche (`valueWeights`). `boost` : prix d'un PV de dégât que la protéine du bulbe fait gagner à son invocateur ; absent :
 * `attack` (l'invocateur chiffre ses propres dégâts). Un bulbe qui chiffre sa propre valeur (`lifeWeights`) y met son poids de boost d'allié.
 */
export interface ValueWeights { readonly attack: number; readonly selfHeal: number; readonly defense?: number; readonly boost?: number }

const NOTHING = { damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }

/**
 * Les poids d'un objectif, lus par évaluations unitaires (l'objectif ne les expose pas ; ses termes sont linéaires) : `defense`, prix d'un
 * PV de perte attendue, est le score d'une exposition de 1 divisé par sa perte attendue.
 */
export function valueWeights(objective: BookObjective): ValueWeights {
	const loss = objective.expectedLoss(1)
	return {
		attack: Math.max(0, objective.score({ ...NOTHING, damage: 1 })), selfHeal: Math.max(0, objective.score({ ...NOTHING, heal: 1 })),
		defense: loss > 0 ? Math.max(0, -objective.score({ ...NOTHING, exposed: 1 }) / loss) : 0
	}
}

/**
 * Poids avec lesquels un BULBE chiffre ce qu'il vaut encore (`bulbLifeValue`, fiche 132) : ceux de SON objectif, lus par évaluations
 * unitaires ; son caillou au poids de ses tirs (`attack`), son soin sur son invocateur au poids du soin d'un allié (`allyHeal`), le gain de
 * sa protéine au poids du boost d'un allié (`allyBoost`) ; aucun prix de PV perdu (`defense` absent : pas de leurre).
 */
export function lifeWeights(objective: BookObjective): ValueWeights {
	return {
		attack: Math.max(0, objective.score({ ...NOTHING, damage: 1 })), selfHeal: Math.max(0, objective.score({ ...NOTHING, allyHeal: 1 })),
		boost: Math.max(0, objective.score({ ...NOTHING, allyBoost: 1 }))
	}
}

/** Ce que la valeur lit de l'état au moment de l'invocation. */
export interface SummonFacts {
	/** Mes PV manquants une fois mon soin du tour passé. */
	readonly missing: number
	/**
	 * Dégâts que j'encaisse en moyenne par tour : perte attendue de l'exposition de ma case finale (`BookObjective.expectedLoss`, au plus son
	 * danger) ; soin et leurre les lisent.
	 */
	readonly taken: number
	/** Ma force, boosts actifs et lancés ce tour compris. */
	readonly force: number
	/** Ma force est déjà boostée (effet actif ou lancé ce tour) : une protéine ne s'empile pas. */
	readonly boosted: boolean
	/** Mes dégâts moyens par tour à PT pleins et à cette force (D̂) : gain de la protéine sur un tour du modèle de contact. */
	readonly damage: number
	/**
	 * Premier de mes tours suivants où je peux frapper (1 : mon prochain tour ; modèle de contact de la fiche 109 : chaque camp avance de ses
	 * PM) : un tour couvert d'avant ne gagne rien. Absent : 1.
	 */
	readonly contact?: number
	/**
	 * Gain de la protéine, en PV, sur chacun de mes tours suivants que l'enchaînement simule (`planned[j − 1]` : mon j-ième tour après
	 * l'invocation ; étape relue avec et sans son gain de force, `BookBeam.ts`) ; un tour sans entrée suit le modèle de contact. Absent : aucun.
	 */
	readonly planned?: readonly number[]
	/**
	 * Poids de mon j-ième tour suivant relatif à celui du tour de l'invocation (`discount[j − 1]`, `TURN_WEIGHTS`), pour j = 1 à R − 1 + cover ;
	 * absent : 1.
	 */
	readonly discount?: readonly number[]
	/** J'ai déjà un bulbe vivant (sur le terrain ou invoqué dans l'enchaînement). */
	readonly hasBulb: boolean
	/** PV que les ennemis vivants peuvent encore perdre après mon tour (somme de leurs PV restants) ; absent : pas de plafond. */
	readonly enemyLife?: number
	/**
	 * PV regagnés par soin simulé que la cible du bulbe garde après mon tour (`SimEnemy.regained` moins ce que mes dégâts en ont retiré) : son
	 * caillou les retire d'abord, sans crédit, à chacun de ses tours. Absent : 0.
	 */
	readonly regained?: number
	/**
	 * Premier tour du bulbe (0 : celui de l'invocation, juste après mon tour) où un ennemi vivant est à portée de ses puces à dégâts (fiche
	 * 309, même modèle de contact que la protéine : chaque camp avance de ses PM, `BookBeam.ts` `bulbContactOf`) : son caillou ne compte qu'à
	 * partir de ce tour. Infini : jamais. Absent : 0.
	 */
	readonly bulbContact?: number
}

/** Valeur d'un bulbe invoqué, en points : composantes par tour de bulbe (avec mes poids, caillou et protéine déjà plafonnés par les PV
 * ennemis, leurre en dehors du cycle) et total `turns × perTurn`. */
export interface SummonValue {
	/** N_eff. */
	readonly turns: number
	/** V̄. */
	readonly perTurn: number
	readonly heal: number
	/** Protéine, sur ses `cover` tours (non divisée par le cycle). */
	readonly boost: number
	readonly pebble: number
	/** Leurre : dégâts que le bulbe prend à ma place, par tour de bulbe, au prix d'un PV perdu (`DECOY_SHARE`). */
	readonly decoy: number
	readonly total: number
}

/**
 * Dégâts que la protéine d'un lancer m'ajoute (B̂, en PV, avant mes poids et le plafond par les PV ennemis), lancée au meilleur de ses
 * tours de bulbe t = 0 à `horizon` − 1 (le bulbe la lance quand je vais frapper, `AllySupport.ts`), à sa survie S(t) : Σ sur mes tours
 * t + 1 à t + cover de leur gain (tour simulé : relu ; sinon modèle de contact, u_b × D̂ × γ / (100 + force) à partir du premier tour de
 * tir), chacun à son poids. Un lancer au seul premier tour sous-estimait une invocation précoce : son bulbe la lance au contact.
 */
function proteinLift(worth: BulbWorth, facts: SummonFacts, horizon: number): number {
	const contact = facts.contact ?? 1
	const shot = BULB_BEHAVIOR.boost * facts.damage * worth.boost / (100 + Math.max(0, facts.force))
	let best = 0
	for (let t = 0; t < Math.max(1, Math.floor(horizon)); t++) {
		let lift = 0
		for (let j = t + 1; j <= t + worth.cover; j++) lift += (facts.discount?.[j - 1] ?? 1) * (facts.planned?.[j - 1] ?? (j >= contact ? shot : 0))
		best = Math.max(best, BULB_SURVIVAL[Math.min(t, BULB_SURVIVAL.length - 1)]! * lift)
	}
	return best
}

/**
 * Part des tours de bulbe espérés (N_eff) où un ennemi est à portée du caillou (fiche 309) : Σ_{k = contact..R−1} S(k) / N_eff ; 1 au contact
 * dès l'invocation, 0 si le contact tombe au-delà de l'horizon (ou jamais).
 */
function contactShare(contact: number, horizon: number, turns: number): number {
	const from = Math.max(0, contact)
	if (from === 0 || turns <= 0) return 1
	let reached = 0
	for (let k = from; k < Math.floor(horizon); k++) reached += BULB_SURVIVAL[Math.min(k, BULB_SURVIVAL.length - 1)]!
	return reached / turns
}

export function summonValue(
	worth: BulbWorth, weights: ValueWeights, facts: SummonFacts, horizon: number = SUMMON_HORIZON
): SummonValue {
	const turns = effectiveBulbTurns(horizon)
	const first = !facts.hasBulb
	const missing = turns > 0 ? Math.max(0, facts.missing) / turns + Math.max(0, facts.taken) : 0
	const heal = first ? weights.selfHeal * BULB_BEHAVIOR.heal * Math.min(worth.heal, missing) : 0
	const lift = first && !facts.boosted ? proteinLift(worth, facts, horizon) : 0
	// Plafond par les PV ennemis : dégâts de l'horizon, en PV, dans la forme que V̄ retient à valeurs pleines (avec protéine si elle vaut au
	// moins soin + caillou) ; au-delà des PV restants, caillou et protéine sont réduits d'un même facteur. Si V̄ passe alors à la forme sans
	// protéine, ses dégâts (le caillou seul) sont plus petits : le plafond tient. Caillou : moyenne par tour de bulbe des seuls tours au
	// contact (fiche 309, `bulbContact`).
	const stone = BULB_BEHAVIOR.pebble * Math.max(0, worth.pebble - Math.max(0, facts.regained ?? 0)) *
		contactShare(facts.bulbContact ?? 0, horizon, turns)
	const boostWeight = weights.boost ?? weights.attack
	const withBoost = boostWeight * lift >= heal + weights.attack * stone
	const dealt = turns * (withBoost ? ((worth.cycle - 1) * stone + lift) / worth.cycle : stone)
	const left = facts.enemyLife === undefined ? Infinity : Math.max(0, facts.enemyLife)
	const cap = dealt <= left ? 1 : left / dealt
	const pebble = weights.attack * stone * cap
	const boost = boostWeight * lift * cap
	const steady = heal + pebble
	const decoy = first ? (weights.defense ?? 0) * DECOY_SHARE * Math.max(0, facts.taken) : 0
	const perTurn = decoy + Math.max(((worth.cycle - 1) * steady + boost) / worth.cycle, steady)
	return { turns, perTurn, heal, boost, pebble, decoy, total: turns * perTurn }
}

/**
 * Risque qu'un bulbe meure avant son prochain tour quand sa case finale lui est mortelle (danger ≥ ses PV), MESURÉ le 1er décembre 2026 sur
 * les tours de bulbe archivés de J5.1 (ad5441b, 340 tours) et de J5.2 (bc1df04, 155 tours ; combats de `fight.json`, script hors dépôt) : 44
 * morts sur 181 fins de tour sur case mortelle (14 sur 77, 30 sur 104) ; 0,19 à 0,22 tant que le danger reste sous 4 fois ses PV, 0,46
 * au-delà (11 sur 24) ; sur case sûre, 4 morts sur 314. Il pèse le coût de mort d'un bulbe (`BookObjective.deathCost`, fiche 132).
 */
export const BULB_DEATH_RISK = 0.24

/** Ce que la valeur d'un bulbe vivant lit de son invocateur (mêmes champs que `SummonFacts`). */
export type BulbLifeFacts = Pick<SummonFacts, "missing" | "force" | "damage" | "hasBulb" | "enemyLife">

/**
 * Ce que vaut encore un bulbe (fiche 132), en points des poids `weights` (`lifeWeights` : ceux du bulbe) : sa valeur moyenne `N_eff × V̄`
 * (`summonValue`, la règle avec laquelle son invocateur le chiffre en l'invoquant) sur les faits de son invocateur `facts`, sans leurre (aucun
 * prix de PV perdu : mourir sous les coups est ce que le leurre paie). Deux lectures propres à un bulbe déjà vivant : un bonus de force
 * actif sur l'invocateur ne retire pas la protéine (V̄ en compte une par cycle de sa recharge : le bonus actif est celle du cycle en cours,
 * ou tombe avant la fin de l'horizon) ; les dégâts que l'invocateur encaisse ne sont pas lus (0 : le soin ne compte que sur ses PV manquants,
 * minorant ; au tour du bulbe, la carte de danger de l'invocateur n'est pas la sienne).
 */
export function bulbLifeValue(worth: BulbWorth, weights: ValueWeights, facts: BulbLifeFacts): number {
	return summonValue(worth, { attack: weights.attack, selfHeal: weights.selfHeal, ...(weights.boost === undefined ? {} : { boost: weights.boost }) },
		{ ...facts, taken: 0, boosted: false }).total
}
