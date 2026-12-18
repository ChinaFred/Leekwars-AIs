// @version:5.8
// file version: 22
import type { BookObjective } from "./BookObjective.js"
import type { BulbAid, BulbModel } from "./BookSummon.js"
import { NO_SHIELD, type Shield, itemNet } from "./BookDamage.js"

/**
 * Valeur MOYENNE d'un bulbe que j'invoque (candidat « invoquer » du faisceau, `BeamSummon.summonOf`) : `N_eff × V̄`, points de score
 * avec MES poids, calculée sans jouer le tour du bulbe (avant, `playSimBulb` sur chaque case d'invocation : 50 à 87 % des opérations d'un
 * niveau puce prête, et une valeur sur 1 à 3 tours simulés seulement, qui perdait toujours contre 6 PT de tirs). Elle ne dépend ni de la
 * profondeur ni du tour simulé : mêmes entrées, même valeur (le poids du tour, `TURN_WEIGHTS`, s'applique ensuite comme à toute étape).
 * Un bulbe déjà sur le terrain, lui, joue son tour simulé (`bulbsRound`) : seul le bulbe invoqué dans l'enchaînement est valorisé ainsi.
 *
 * - Horizon : `N_eff = Σ_{k=1..R} S(k−1)`, S = survie du bulbe après k tours de bulbe (`BULB_SURVIVAL`), R = `SUMMON_HORIZON`.
 * - Par tour de bulbe : un bandage (soin sur moi, au plus ce qui me manque ; rien pour une plante enracinée hors de la zone de laquelle je
 *   finis, `SummonFacts.outOfZone`), un caillou ; la protéine (+force, `cover` de mes tours) prend
 *   les PT d'un tour sur `cycle` (sa recharge, au moins sa durée ; une par horizon si la recharge est négative ou inconnue) :
 *   V̄ = leurre + max(((cycle − 1) × (soin + caillou) + protéine) / cycle, soin + caillou).
 *   Soin Ĥ = u_h × min(h, M̂), M̂ = manquants / N_eff + dégâts encaissés par tour, moins les soins attendus de mes autres bulbes vivants
 *   (fiche 133 : u_h × min(leur soin, ce qui reste), l'un après l'autre ; somme des soins ≤ manquants + dégâts × N_eff) ;
 *   caillou P̂ = u_p × Σ_{k ≥ c} S(k) × max(0, P_k − PV regagnés que sa cible garde après mon tour, `regained`) / N_eff, u_p : taux de son
 *   modèle (`BulbWorth.pebbleUse`, fiche 171 ; avant : 0,13 pour tous), P_k = un lancer net des boucliers de sa cible à son tour k (fiche
 *   133, `pebbles`, `pebbleNet` ; avant : brut, 42 invocations sur 45 de J6 visaient un bouclier absolu ≥ 21), c = premier tour de bulbe
 *   où il peut tirer (fiche 309, `bulbContact`, forme mesurée de la fiche 183, `BulbContact.ts` ; avant la 309 : tous les tours, même à 15 cases
 *   sans contact : 55129193, 8 bulbes à 8,8 chacun) ; protéine (fiche 124) B̂ = max_{t < R} S(t) ×
 *   Σ_{j=t+1..t+cover} w_j × g_j : lancée à son meilleur tour de bulbe t, elle couvre mes tours t + 1 à t + cover après l'invocation ;
 *   g_j = son gain relu sur l'étape de ce tour quand l'enchaînement le simule (`SummonFacts.planned`, sans u_b : le plan dit si je tire),
 *   sinon le modèle de contact de la fiche 109,
 *   u_b × D̂ × γ / (100 + force) à partir de mon premier tour de tir (`contact`), 0 avant (D̂ : mes dégâts par tour à PT pleins) ; w_j : poids
 *   de ce tour relatif à celui de l'invocation (`discount`). Avant : u_b × cover × D̂ × γ / (100 + force) même hors de portée (combat
 *   55102847, tour 1 : 39,0 de protéine sur 46,6, ennemi à 25 cases).
 * - Leurre (fiche 124) L̂ = `defense` × `DECOY_SHARE` × dégâts que j'encaisse par tour (perte attendue de ma case finale, au plus son danger :
 *   je n'évite pas plus que ce que je subirais) : part des dégâts ennemis qu'un bulbe prend à ma place.
 * - Rendements décroissants (fiche 133) : avec d'autres bulbes vivants (`SummonFacts.bulbs`), le soin vaut le besoin qu'ils laissent, la
 *   protéine les seuls tours de moi que leur protéine ne couvre pas déjà, lancée à un tour où elle ne me booste pas (`coveredTurns`), le
 *   leurre (mesuré avec au moins un bulbe vivant) ne compte plus. Même règle pour le coût de mort (`bulbLifeValue`). Avant : soin et
 *   protéine à 0, il restait le caillou (J4 à J6 : 55 bulbes suivants prévus à 7,7 points ont soigné Kassbi de 83 PV en moyenne).
 * - Ma propre force boostée (fiche 168, `SummonFacts.boosted`) : même règle, mes tours qu'elle couvre ne gagnent rien et ni ce bulbe ni mes
 *   bulbes vivants ne lancent leur protéine tant qu'elle dure. Avant : protéine à 0 sur tout l'horizon dès que j'étais boosté (banc de la
 *   fiche 167 : protéine + bulbe → bulbe seul dans 5 tours 1 de Kassbi, 3 PT laissés).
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
 * Taux de comportement : part des tours de bulbe où l'effet a vraiment servi. Soin u_h : 0,75, MESURÉ (fiche 171) sur l'archive, J9 à la
 * version 20, comme `BULB_PEBBLE_USE` (641 invocations du bulbe chétif, 161 combats) : soin du bulbe sur moi à ses tours 0 à 3 contre Ĥ prévu
 * au taux 1 (besoin M̂ avec la perte attendue de ma case finale lue au journal, soins attendus de mes autres bulbes vivants, forme de V̄) :
 * 0,747 [0,687 ; 0,821], erreur 0,88 fois celle de 0,48, 11 versions sur 14 ; seul 0,76, en équipe 0,70, premier bulbe 0,73, suivant 0,76.
 * Avant : 0,48 de « blessé et bulbe à ≤ 6 cases → soin » (10 bulbes de soutien, 3 combats). Protéine : 0,33 des tours boostés (l'ennemi
 * absorbe : dégâts nets dans 3 tours boostés sur 9). Caillou : 0,13 (2,6 PV par tour de bulbe de soutien pour 20,98 par lancer), taux d'un
 * modèle de bulbe que `BULB_PEBBLE_USE` ne mesure pas.
 */
export const BULB_BEHAVIOR = { heal: 0.75, boost: 0.33, pebble: 0.13 } as const

/**
 * Taux d'usage du caillou par modèle de bulbe (`BulbModel.name` : nom officiel du modèle, celui de la puce d'invocation et de l'entité),
 * MESURÉ (fiche 171) sur l'archive, J9 à la version 20, hors combats internes (script hors dépôt, `fight.json` et journal) : par invocation,
 * dégâts du bulbe sur les poireaux ennemis à ses tours 0 à 3 contre le caillou que `summonValue` prévoit au taux 1 (contact `bulbContactOf`,
 * lancer net des boucliers que `shieldAt` projette, forme de V̄ ; contrôle : le caillou journalisé vaut ce calcul × le poids d'attaque) ;
 * taux des moindres carrés, intervalle à 95 % par tirage des combats, validation croisée par version (erreur quadratique par invocation) contre
 * 0,13. Chétif (Kassbi, 683 invocations, 161 combats) : 0,038 [0,014 ; 0,065], erreur 0,90 fois celle de 0,13, 13 versions sur 14 ; il suit
 * son invocateur (au contact prévu, 62 % de ses tours sans poireau ennemi à 8 cases, 14 % ses 4 PT pris par la protéine ou le casque).
 * Rocheux (GrosPoivreau, 313, 155) : 0,207 [0,170 ; 0,253], 0,97 fois, 7 sur 11 (seul 0,30, en équipe 0,14). Un modèle absent : 0,13.
 */
export const BULB_PEBBLE_USE: ReadonlyMap<string, number> = new Map([["puny_bulb", 0.04], ["rocky_bulb", 0.21]])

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
	/** Sa puce de boost retenue (celle de `boost`) : sa recharge (`slot`), lue par la protéine d'un bulbe suivant (`livingBulbOf`) ; null sans. */
	readonly boostAid: BulbAid | null
	/** Dégâts moyens d'un lancer de sa meilleure puce à dégâts (force du bulbe, critiques espérés), avant boucliers ennemis (`pebbleNet`). */
	readonly pebble: number
	/** Taux d'usage de son caillou, u_p : celui de son modèle (`BULB_PEBBLE_USE`, fiche 171) ; absent : `BULB_BEHAVIOR.pebble`. */
	readonly pebbleUse?: number
}

/**
 * Un autre de mes bulbes vivants (sur le terrain ou invoqué dans l'enchaînement) tel que la valeur d'un bulbe suivant le lit (fiche 133) :
 * ce qu'il apporte et le premier de ses tours où sa puce de boost est prête (0 : son prochain tour ; infini : plus jamais).
 */
export interface LivingBulb { readonly worth: BulbWorth; readonly ready: number }

/** Bulbe vivant de ce que vaut son modèle et de ses recharges (`SimBulb.cooldowns` : 0 = prête à son prochain tour ; vides : prête). */
export function livingBulbOf(worth: BulbWorth, cooldowns: readonly number[]): LivingBulb {
	const slot = worth.boostAid?.slot
	const left = slot === undefined ? 0 : cooldowns[slot] ?? 0
	return { worth, ready: left > 0 ? left : 0 }
}

/**
 * Dégâts nets espérés d'un lancer de la meilleure puce à dégâts du bulbe `model` sur une cible de boucliers `shield` (fiche 133), comme mes
 * tirs : `itemNet` (jet, force, critique, puis bouclier relatif et absolu par coup avec plancher à 0, poison) ; `NO_SHIELD` : avant boucliers.
 * Caillou du bulbe chétif (2 à 34 × 1,16, critique 1,6 %) : 20,98 brut, 4,66 sous un bouclier absolu de 21, 0 sous 59.
 */
export function pebbleNet(model: BulbModel, shield: Shield): number {
	const stats = { strength: model.strength, magic: model.magic, critical: model.criticalChance, life: model.life }
	let best = 0
	for (const item of model.book.items) best = Math.max(best, itemNet(item, stats, shield))
	return best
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
	let boostAid: BulbAid | null = null
	for (const aid of model.aids) {
		if (aid.kind === "heal") { heal = Math.max(heal, aid.heal); continue }
		const strength = aid.boosts.filter((item) => item.stat === "strength")
		const gain = strength.reduce((sum, item) => sum + item.gain, 0)
		if (gain <= boost) continue
		boost = gain
		cover = Math.min(...strength.map((item) => item.turns))
		cycle = cycleOf(aid.chip.cooldown, cover)
		boostAid = aid
	}
	return { heal, boost, cover, cycle, boostAid, pebble: pebbleNet(model, NO_SHIELD), pebbleUse: BULB_PEBBLE_USE.get(model.name) ?? BULB_BEHAVIOR.pebble }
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
 * sa protéine au poids du boost d'un allié (`allyBoost`) ; aucun prix de PV perdu (`defense` absent : pas de leurre). Les mêmes chiffrent, avec
 * mon objectif, le bulbe d'un autre que moi, sa mort et son prix dans mes coups de zone (`BookEntities.ownerReadingOf`, fiches 172 et 173).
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
	/**
	 * Mes tours où ma force est déjà boostée, à compter de celui de l'invocation (fiche 168 ; comme `Buff.turns`, le tour courant compte : bonus
	 * actif ou boost lancé ce tour, hors bonus d'arme, `BeamSummon.ts`) ; 0 : aucun. Le moteur fait tomber un effet au début du tour de son
	 * lanceur (`Entity.startTurn`) et le bulbe joue juste après moi (`Order.addSummon`) : un boost de n tours couvre mes tours suivants 1 à n − 1
	 * et me booste encore aux tours de bulbe 0 à n − 1, où aucune protéine ne s'empile (`proteinLift`). Infini : tous. Un bulbe vivant (sa mort
	 * et son prix dans mes coups de zone, `bulbLifeValue`, fiche 172) : les tours restants du bonus de force de son invocateur, même règle. Avant :
	 * un booléen, protéine à 0 sur tout l'horizon dès qu'il était vrai.
	 */
	readonly boosted: number
	/**
	 * Bulbe vivant (fiche 172, `bulbLifeValue`) : premier de ses tours où sa puce de boost est prête (`LivingBulb.ready`, 0 : son prochain tour) ;
	 * sa protéine n'est lancée qu'à partir de lui. Absent : 0 (invocation : prête à son premier tour). Infini : plus jamais.
	 */
	readonly ready?: number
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
	/**
	 * Mes autres bulbes vivants (sur le terrain ou invoqués dans l'enchaînement, fiche 133) : leurs soins attendus et leurs protéines passent
	 * avant ce bulbe (rendements décroissants). Absent ou vide : c'est le premier.
	 */
	readonly bulbs?: readonly LivingBulb[]
	/**
	 * Dégâts nets d'un lancer de son caillou à chacun de ses tours k = 0 à R − 1 (`pebbles[k]`, `pebbleNet` : boucliers de sa cible à ce tour,
	 * fiche 133) ; un tour sans entrée : `BulbWorth.pebble`, brut.
	 */
	readonly pebbles?: readonly number[]
	/** PV que les ennemis vivants peuvent encore perdre après mon tour (somme de leurs PV restants) ; absent : pas de plafond. */
	readonly enemyLife?: number
	/**
	 * PV regagnés par soin simulé que la cible du bulbe garde après mon tour (`SimEnemy.regained` moins ce que mes dégâts en ont retiré) : son
	 * caillou les retire d'abord, sans crédit, à chacun de ses tours. Absent : 0.
	 */
	readonly regained?: number
	/**
	 * Premier tour du bulbe (0 : son prochain, celui de l'invocation pour un bulbe invoqué, juste après mon tour) où il peut tirer sur un ennemi
	 * vivant (fiches 309 et 183, `BulbContact.ts` : 0 s'il tire ce tour, sinon un tour de retard sur la fermeture de l'écart par ses PM et ceux de
	 * l'ennemi) : son caillou ne compte qu'à partir de ce tour. Infini : jamais. Absent : 0.
	 */
	readonly bulbContact?: number
	/**
	 * Plante enracinée (Maïs) posée assez loin pour que ma case finale soit hors de sa zone (`BookSummon.inPlantZone`) : elle ne se déplace
	 * pas et ne soigne que les alliés de sa zone, donc son soin ne compte pas. Absent : son soin compte comme celui d'un bulbe.
	 */
	readonly outOfZone?: boolean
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
 * tir), chacun à son poids ; un bulbe vivant, à partir du tour où sa puce est prête (`SummonFacts.ready`, fiche 172). Un lancer au seul premier
 * tour sous-estimait une invocation précoce : son bulbe la lance au contact. Avec
 * d'autres bulbes vivants (fiche 133) ou ma force déjà boostée (fiche 168, `SummonFacts.boosted`), `coveredTurns` : un de mes tours que leur
 * protéine ou mon boost couvre déjà ne gagne rien, et il ne la lance pas à un tour où je suis déjà boosté (il joue avant eux, juste après moi ;
 * `AllySupport.ts` : boost nul sur un allié déjà boosté).
 */
function proteinLift(worth: BulbWorth, facts: SummonFacts, horizon: number): number {
	const contact = facts.contact ?? 1
	const shot = BULB_BEHAVIOR.boost * facts.damage * worth.boost / (100 + Math.max(0, facts.force))
	const rounds = Math.max(1, Math.floor(horizon))
	const bulbs = facts.bulbs ?? []
	const covered = bulbs.length === 0 && !(facts.boosted > 0) ? null : coveredTurns(bulbs, contact, rounds - 1 + worth.cover, facts.boosted)
	let best = 0
	for (let t = Math.max(0, facts.ready ?? 0); t < rounds; t++) {
		if (covered?.[t] === true) continue
		let lift = 0
		for (let j = t + 1; j <= t + worth.cover; j++) {
			if (covered?.[j] !== true) lift += (facts.discount?.[j - 1] ?? 1) * (facts.planned?.[j - 1] ?? (j >= contact ? shot : 0))
		}
		best = Math.max(best, BULB_SURVIVAL[Math.min(t, BULB_SURVIVAL.length - 1)]! * lift)
	}
	return best
}

/**
 * Mes tours j = 0 à `last` (0 : celui de l'invocation, que seul le tour 0 du bulbe lit) où ma force sera déjà boostée : par ma propre force
 * boostée, mes tours 0 à `own` − 1 (fiche 168, `SummonFacts.boosted`), et par la protéine (boost de force) d'un bulbe vivant `bulbs` (fiche
 * 133). Il la lance quand je vais frapper (`AllySupport.ts`) : à son premier tour prêt (`ready`), au plus tôt la veille de mon premier tour de
 * tir (`contact` − 1) et une fois mon boost tombé (`own`), puis à chaque cycle ; lancée à son tour T, elle couvre mes tours T + 1 à T + cover
 * (elle tombe au début de son tour T + cover, après celui du bulbe valorisé, qui joue avant lui). Toute puce de force compte, quelle que soit
 * la sienne : un bulbe ne booste pas la force d'un allié déjà boosté (`allyBoostValue`), même d'une puce qui s'empilerait. Hypothèses : il la
 * lance dès qu'elle sert, même si un soin lui prend ses PT ; un tour simulé où un bulbe du terrain l'a lancée a déjà un gain relu nul
 * (`proteinGain`). Null : aucun tour couvert.
 */
function coveredTurns(bulbs: readonly LivingBulb[], contact: number, last: number, own: number): boolean[] | null {
	let covered: boolean[] | null = null
	const mine = Math.min(last, own - 1)
	for (let j = 0; j <= mine; j++) (covered ??= [])[j] = true
	for (const bulb of bulbs) {
		if (!(bulb.worth.boost > 0) || !Number.isFinite(bulb.ready)) continue
		const every = Math.max(1, bulb.worth.cycle)
		for (let cast = Math.max(bulb.ready, contact - 1, own); cast < last; cast += every) {
			for (let j = cast + 1; j <= Math.min(last, cast + bulb.worth.cover); j++) (covered ??= [])[j] = true
		}
	}
	return covered
}

/**
 * Soin moyen par tour de bulbe (Ĥ, en PV, avant mes poids) : u_h × min(h, M̂) sur le besoin M̂ (`need`) que mes autres bulbes vivants
 * laissent, chacun prenant avant lui u_h × min(son soin, ce qui reste) (fiche 133) : la somme des soins attendus ne dépasse jamais M̂.
 */
function healPerTurn(worth: BulbWorth, bulbs: readonly LivingBulb[] | undefined, need: number): number {
	let left = need
	for (const bulb of bulbs ?? []) left -= BULB_BEHAVIOR.heal * Math.min(bulb.worth.heal, Math.max(0, left))
	return BULB_BEHAVIOR.heal * Math.min(worth.heal, Math.max(0, left))
}

export function summonValue(
	worth: BulbWorth, weights: ValueWeights, facts: SummonFacts, horizon: number = SUMMON_HORIZON
): SummonValue {
	const turns = effectiveBulbTurns(horizon)
	const first = facts.bulbs === undefined || facts.bulbs.length === 0
	const need = turns > 0 ? Math.max(0, facts.missing) / turns + Math.max(0, facts.taken) : 0
	const heal = facts.outOfZone === true ? 0 : weights.selfHeal * healPerTurn(worth, facts.bulbs, need)
	const lift = proteinLift(worth, facts, horizon)
	// Plafond par les PV ennemis : dégâts de l'horizon, en PV, dans la forme que V̄ retient à valeurs pleines (avec protéine si elle vaut au
	// moins soin + caillou) ; au-delà des PV restants, caillou et protéine sont réduits d'un même facteur. Si V̄ passe alors à la forme sans
	// protéine, ses dégâts (le caillou seul) sont plus petits : le plafond tient. Caillou : moyenne par tour de bulbe des seuls tours au
	// contact (fiche 309, `bulbContact`), chacun net des boucliers de sa cible à ce tour (fiche 133, `pebbles`).
	const regained = Math.max(0, facts.regained ?? 0)
	let reached = 0
	for (let k = Math.max(0, facts.bulbContact ?? 0); k < Math.floor(horizon); k++) {
		reached += BULB_SURVIVAL[Math.min(k, BULB_SURVIVAL.length - 1)]! * Math.max(0, (facts.pebbles?.[k] ?? worth.pebble) - regained)
	}
	const stone = turns > 0 ? (worth.pebbleUse ?? BULB_BEHAVIOR.pebble) * reached / turns : 0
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

/** Ce que la valeur d'un bulbe vivant lit de son invocateur, de sa puce de boost et de sa case (contact, fiche 183) : mêmes champs que `SummonFacts`. */
export type BulbLifeFacts = Pick<SummonFacts, "missing" | "force" | "damage" | "boosted" | "ready" | "bulbs" | "enemyLife" | "bulbContact">

/**
 * Ce que vaut encore un bulbe vivant (fiches 132 et 172), en points des poids `weights` (fiche 173, `BookEntities.ownerReadingOf` : le bulbe de
 * celui qui le chiffre, ses poids `valueWeights` ; un autre, `lifeWeights`) : sa valeur moyenne `N_eff × V̄`
 * (`summonValue`, la règle avec laquelle son invocateur le chiffre en l'invoquant) sur les faits de son invocateur `facts`, sans leurre (aucun
 * prix de PV perdu : mourir sous les coups est ce que le leurre paie). La seule lecture d'un bulbe vivant : le coût de sa mort et le prix d'un
 * de ses PV dans mes coups de zone (cette valeur divisée par ses PV, `BookEntities.friendsOf`). Avec d'autres bulbes vivants (`bulbs`), ce que
 * sa mort retire : le besoin de soin qu'ils laissent et les tours que leur protéine ne couvre pas (fiche 133 ; avant : son caillou seul, une
 * mort presque gratuite). Caillou brut (sa cible n'est pas connue ici), à partir de son contact lu depuis sa case (`bulbContact`, fiche 183 :
 * `BookEntities.bulbLifeOf` ; avant : dès ce tour, où qu'il soit). Sa protéine (fiche 172) : lancée une fois le bonus de force de son
 * invocateur tombé (`boosted`, tours restants, règle de la fiche 168) et sa puce prête (`ready`). Avant : `boosted` 0 et puce prête à son prochain
 * tour, même quand sa propre protéine était en cours. Les dégâts que l'invocateur encaisse ne sont pas lus (0 : le soin ne compte que sur ses
 * PV manquants, minorant ; ni ma carte de danger au tour réel ni celle du bulbe ne sont celles de son invocateur).
 */
export function bulbLifeValue(worth: BulbWorth, weights: ValueWeights, facts: BulbLifeFacts): number {
	return summonValue(worth, { attack: weights.attack, selfHeal: weights.selfHeal, ...(weights.boost === undefined ? {} : { boost: weights.boost }) },
		{ ...facts, taken: 0 }).total
}
