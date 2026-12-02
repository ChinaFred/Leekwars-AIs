// @version:5.8
// file version: 32
import { LETHAL_PENALTY } from "./TacticalScore.js"
import { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } from "./WeightLevels.js"

/**
 * Ce que le faisceau retient d'UN tour simulé (l'état « feuille » noté) : tout est déjà plafonné et net des boucliers
 * de la cible. Un objectif n'en fait qu'un nombre ; le coût d'un tour mortel n'y est pas : `BookBeam.ts` et `playSimBulb` le
 * retranchent à part (`deathCost`, pesé par `survival`).
 */
export interface TurnOutcome {
	/**
	 * Dégâts utiles infligés à la cible, et à celle de la suite s'il y en a une (net des boucliers, critiques espérés, chacun plafonné par ses
	 * PV). Ce sont les PV retirés : le progrès (tour sans tir) et les PV de l'état suivant les lisent, soin ennemi compris.
	 */
	readonly damage: number
	/**
	 * Part de `damage` qui retire des PV regagnés par le soin simulé (`SimEnemy.regained`, retirés d'abord) : à retirer pour tuer, mais sans
	 * crédit ; le terme attack vaut `damage − regained`. Absent : 0 (tour réel, ennemi sans soin simulé).
	 */
	readonly regained?: number
	/**
	 * Soin crédité (mes soins et mon vol de vie) : au plus mes PV manquants au tour réel que l'enchaînement ne m'a pas encore rendus
	 * (`SimState.unhealed`, fiche 130) ; ma perte simulée, déjà payée par la défense, ne se crédite pas.
	 */
	readonly heal: number
	/** Soin crédité sur un poireau allié (tour 1) : au plus ses PV manquants ; sans effet sur mes PV simulés. Absent : 0. */
	readonly allyHeal?: number
	/** Boost lancé sur un poireau allié (tour 1) : gain de dégâts estimé de l'allié sur la durée du boost (`AllySupport.ts`). Absent : 0. */
	readonly allyBoost?: number
	/**
	 * Protection lancée sur un allié, poireau ou bulbe (tour 1, fiche 146, `AllyGuard.guardCredit`), EN POINTS de cet objectif : poireau, la perte
	 * attendue qu'elle lui évite au poids `allyHeal` ; bulbe, sa valeur de survie (`deathCost`). Comptée telle quelle. Absent : 0.
	 */
	readonly allyGuard?: number
	/** Danger évité par les boucliers de ce tour : min(danger, A + danger × R / 100). */
	readonly shield: number
	/**
	 * Danger de la case finale après boucliers, sans la part des ennemis morts (morts d'un tour simulé précédent, et cible tuée ce tour
	 * avec la marge `KILL_MARGIN` : un mort ne frappe plus) ; 0 si le tour tue le dernier ennemi. Ce n'est pas ce que je perds : la perte
	 * attendue en est une part (`BookObjective.expectedLoss`).
	 */
	readonly exposed: number
	/**
	 * Fraction de la perte attendue de la case finale (fiche 116, `BookBeam.ts`, `BeamEnv.lossRateAt`) : moyenne des fractions apprises des
	 * ennemis vivants qui la menacent (`EnemyProfile.lossFraction`), pondérée par leur part du danger, celui d'un coffre à la fraction de
	 * l'objectif. Absente : la fraction de l'objectif.
	 */
	readonly rate?: number
	/**
	 * Plafond de la perte attendue (fiche 131) : présent quand fraction × exposition dépasse mes PV à la fin de mon tour (après mon soin, moins
	 * ce que mes tirs m'ôtent) ; il vaut ces PV, à l'échelle d'`exposed` (× le facteur de risque du duel quand l'exposition l'est), et le terme
	 * de défense le lit à la place. Je ne perds pas plus que mes PV : la mort se paie à part (`deathCost`, sur l'excès de l'exposition).
	 * Combat 55154104, tour 10 : le tour 11 mortel de la chaîne qui tire payait 0,602 × 282,4 = 170 PV attendus sur 148,6. Absent : aucun plafond.
	 */
	readonly lossCap?: number
	/**
	 * Dégâts que mes propres tirs m'infligent ce tour (effets sur le lanceur : dark_katana, `BookDamage.selfHurtOf`) : une perte sûre, au prix
	 * plein d'un PV perdu (`BookObjective.sureLoss`, retranchée du score de l'étape hors de `score` : les autres candidats ne la lisent pas),
	 * retirée en entier de mes PV simulés et de la limite létale. Absent : 0.
	 */
	readonly self?: number
	/**
	 * PV que mes coups de zone retirent ce tour à mes entités amies (poireaux alliés, bulbes ; fiche 128, `BookFriendlyFire.ts`), chacune
	 * plafonnée à ses PV. Absent : 0.
	 */
	readonly allyHurt?: number
	/**
	 * Prix de `allyHurt` en points de mon score (`FriendBody.price` : poids du soin d'un allié pour un poireau, valeur du bulbe par PV pour un
	 * bulbe) : une perte sûre, retranchée du score de l'étape hors de `score`, comme `self`. Absent : 0.
	 */
	readonly allyLoss?: number
	/**
	 * Crédit de l'action que demande l'objectif d'un bulbe (fiche 308, `BeamEnv.order`, tour joué seulement) : `allyHeal` ou `allyBoost` d'un
	 * soutien de l'allié nommé, ou dégâts utiles sur l'ennemi nommé ; déjà compté dans son terme, il y est compté une fois de plus au poids de
	 * l'ordre (`objectiveOf`). Absent : 0.
	 */
	readonly ordered?: number
	/**
	 * Pas de MARCHE gagnés vers les zones de l'état (fiche 137, `BeamWalk.ts`, `walkOf`, `progressOf`) : pour chaque zone, distance de marche
	 * de ma case de départ moins celle de la case finale (négative si je m'en éloigne) ; zones : par ennemi visé (fiche 140), cases d'où un item
	 * du livre le touche (à sa case simulée aux tours simulés), et par allié à aider (`BeamEnv.needy`, fiches 126 et 137) cases d'où une de ses
	 * aides (soin, boost) l'atteint. Plusieurs zones : moyenne pesée par ce que chacune rapporte (score de son action) ; une seule : ses pas. 0 sans zone ni route.
	 * Une étape qui inflige des dégâts n'en compte que la part gagnée après son tir (`shotProgress`, fiche 138).
	 */
	readonly progress: number
	/**
	 * Progrès (`progress`) de la case de tir, quand l'étape inflige des dégâts et finit ailleurs (repli après le tir, fiche 138) : le score
	 * compte `progress − shotProgress`, les pas gagnés ou perdus de la case de tir à la case finale ; l'approche de la case de tir est payée par
	 * les dégâts. Absent : une étape qui tire finit sur sa case de tir, ou gagne le combat (rien ne vaut après), son progrès compté est 0.
	 */
	readonly shotProgress?: number
	readonly kills: boolean
	/**
	 * Base de la prime de mise à mort : dégâts utiles sur les seules cibles TUÉES (plan avec suite, `BookBeam.ts`, « achever puis entamer »),
	 * sans leurs PV regagnés par le soin simulé (`SimEnemy.regained`). Absent (une seule cible, sans PV regagnés) : `damage` quand `kills`.
	 */
	readonly killed?: number
	readonly won: boolean
	/** Lus par aucun objectif (`weighted`) : `expandTurn` note une fois par case le candidat sans tir de toutes les variantes de boost. */
	readonly tpSpent: number
	readonly boostsCast: number
}

export interface BookObjective {
	readonly name: string
	/** Valeur d'un tour : plus grand = meilleur. */
	score(outcome: TurnOutcome): number
	/** Poids du coût d'un tour mortel (`deathCost`) ; absent : 1. */
	readonly survival?: number
	/**
	 * Perte attendue : PV que je m'attends à perdre d'ici mon prochain tour pour une exposition (`TurnOutcome.exposed`), fraction ×
	 * exposition ; `rate` : fraction de la case (`TurnOutcome.rate`, apprise par ennemi), absente : celle de l'objectif (`objectiveOf`). Ses
	 * lecteurs la plafonnent à mes PV (fiche 131, `TurnOutcome.lossCap`).
	 * Seule fonction de la perte attendue (le score l'écrit en ligne) ; ses lecteurs : le terme de défense du score, les dégâts encaissés par
	 * tour de la valeur du bulbe invoqué (`SummonFacts.taken`) et le collatéral de mes amis (`BookEntities.collateralOf`). Mes PV au tour simulé
	 * suivant lisent la perte quand l'ennemi tire (`BookBeam.ts`, `HIT_LOSS_FRACTION`) ; la garde létale compare l'exposition entière à mes PV.
	 */
	expectedLoss(exposed: number, rate?: number): number
	/** Prix d'une perte sûre de `self` PV (`TurnOutcome.self`) : `defense` × `self`, sans la fraction de la perte attendue. */
	sureLoss(self: number): number
}

/**
 * Part de l'exposition de ma case finale que je m'attends à perdre d'ici mon prochain tour (`expectedLoss`), tours où l'ennemi ne tire
 * pas compris, quand la case n'a pas de fraction apprise (`TurnOutcome.rate` : tests, case sans part d'ennemi vivant) et pour le danger d'un
 * coffre. En combat, la fraction s'apprend par ennemi (fiche 116, `EnemyProfile.lossFraction`, a priori mesuré : 0,503 en duel). Un test la
 * change par `objectiveOf`.
 */
export const DAMAGE_TAKEN_FRACTION = 0.5

/**
 * Poids du choix des plans : c'est la configuration d'une IA (`LeekProfile`, déclarée dans `Main/`). Chaque terme du
 * `TurnOutcome` reçoit son poids ; un poids négatif ou non fini est ramené à la valeur par défaut. Un profil les écrit par des niveaux nommés
 * (`WeightLevels.ts` : `SURVIVAL.kamikaze`, `ALLY_HEAL.prioritaire`…). Non calibrés en combat.
 */
export interface PlanWeights {
	/** Attaque : dégâts utiles infligés, hors des PV regagnés par le soin simulé qu'ils retirent (`TurnOutcome.regained`). */
	readonly attack: number
	/** Prime de mise à mort, en part des dégâts du tour sur les cibles qu'il tue (`TurnOutcome.killed`) : un mort ne frappe plus. */
	readonly kill: number
	/**
	 * Défense : prix d'un PV que je m'attends à perdre (`BookObjective.expectedLoss` de l'exposition de la case finale, au plus mes PV :
	 * `TurnOutcome.lossCap`), retranché ; un PV que mes tirs m'enlèvent (`TurnOutcome.self`, perte sûre) le coûte en entier.
	 */
	readonly defense: number
	/** Danger évité par mes boucliers. */
	readonly shield: number
	/** Soin personnel crédité. */
	readonly selfHeal: number
	/** Soin crédité sur un poireau allié. */
	readonly allyHeal: number
	/** Boost d'un poireau allié : gain de dégâts estimé de l'allié (force, PT, agilité) sur la durée du boost. */
	readonly allyBoost: number
	/**
	 * Progrès vers les zones de l'état, pesé par zone (`TurnOutcome.progress`) : sans dégâts, depuis ma case de départ ; avec dégâts, depuis
	 * la case de tir (`TurnOutcome.shotProgress`, fiche 138) : un repli après le tir paie les pas qu'il perd, l'approche est payée par le tir.
	 */
	readonly progress: number
	/**
	 * Survie : poids du coût d'un tour mortel (`deathCost` : ce que vaut ma vie), retranché de son score ; aucun rang ne classe les tours
	 * mortels à part (fiche 129). 0 : kamikaze, la mort ne coûte rien, le score seul décide ; 1 : un poireau perd au moins 1 000 points par
	 * tour mortel, il ne passe devant un tour sûr que si son score le dépasse d'autant ; un bulbe perd ce qu'il vaut encore × le risque d'en
	 * mourir, une fois par enchaînement (fiche 132).
	 */
	readonly survival: number
}

/**
 * Ce que vaut ma vie dans le coût d'un tour mortel, quand elle a un prix (fiche 132 : un bulbe, `BookEntities.ts`, `bulbLifeValue`) ; sans
 * lui (un poireau), `LETHAL_PENALTY` + l'excès de l'exposition.
 */
export interface LifeValue {
	/** Ce que je vaux encore, en points de mon score (bulbe : sa valeur moyenne avec SES poids, sans leurre). */
	readonly value: number
	/** Risque de mourir avant mon prochain tour quand ma case finale m'est mortelle (bulbe : `BULB_DEATH_RISK`, mesuré). */
	readonly risk: number
}

/**
 * Coût d'un tour mortel (exposition de la case finale ≥ ma limite létale), retranché de son score par le faisceau (`BookBeam.ts`) et par
 * le tour simulé d'un bulbe (`playSimBulb`), même règle : poids de survie de l'objectif × ce que vaut ma vie. Avec `life` (un bulbe, fiche
 * 132) : `risk` × `value`, la perte attendue de ce qu'il vaut encore ; sans (un poireau) : `LETHAL_PENALTY` + `excess` (ce que l'exposition
 * dépasse la limite : entre deux tours mortels, le moins exposé coûte moins). Poids absent, négatif ou non fini : 1.
 */
export function deathCost(objective: BookObjective, excess: number, life?: LifeValue): number {
	const survival = objective.survival
	const weight = survival === undefined || !Number.isFinite(survival) || survival < 0 ? 1 : survival
	return weight * (life === undefined ? LETHAL_PENALTY + excess : life.risk * Math.max(0, life.value))
}

/**
 * Poids par défaut : ceux de Kassbi (anciennement l'agressivité 50, objectif `damage`), en niveaux nommés (`WeightLevels.ts`). L'ordre des
 * clés est celui de l'annonce de profil (`TeamProfiles.ts`) et du journal.
 */
export const DEFAULT_PLAN_WEIGHTS: PlanWeights = {
	attack: ATTACK.principal,
	kill: KILL.normal,
	defense: DEFENSE.normal,
	shield: SHIELD.inclus,
	selfHeal: SELF_HEAL.accessoire,
	allyHeal: ALLY_HEAL.accessoire,
	allyBoost: ALLY_BOOST.accessoire,
	progress: PROGRESS.normal,
	survival: SURVIVAL.important
}

/**
 * Poids des bulbes invoqués : soutien qui frappe quand il peut, sans en faire son objectif. Le soin et le boost d'un allié valent
 * 2 et 1,5 (Kassbi : 0,5), l'attaque 0,4 et la mise à mort 0,2 (Kassbi : 1 et 0,5) : un allié blessé ou un boost utile passe devant un
 * tir, allié intact le tir l'emporte (un soin crédité vaut 0 sans PV manquants). Ni danger ni soin personnel. Survie importante (fiche
 * 132) : un tour mortel coûte ce que le bulbe vaut encore × le risque d'en mourir (`deathCost`), un soin ou une protéine sur l'allié le
 * paie, un pas ou un caillou non. Non calibrés.
 */
export const BULB_WEIGHTS: PlanWeights = {
	attack: ATTACK.appoint,
	kill: KILL.faible,
	defense: DEFENSE.indifferent,
	shield: SHIELD.inclus,
	selfHeal: SELF_HEAL.indifferent,
	allyHeal: ALLY_HEAL.prioritaire,
	allyBoost: ALLY_BOOST.prioritaire,
	progress: PROGRESS.normal,
	survival: SURVIVAL.important
}

/** Poids complets : les absents, négatifs ou non finis prennent la valeur par défaut. */
export function planWeights(partial: Partial<PlanWeights> = {}): PlanWeights {
	const out: Record<string, number> = {}
	for (const key of Object.keys(DEFAULT_PLAN_WEIGHTS) as Array<keyof PlanWeights>) {
		const value = partial[key]
		out[key] = typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : DEFAULT_PLAN_WEIGHTS[key]
	}
	return out as unknown as PlanWeights
}

/** Action que demande l'objectif d'un bulbe (fiche 308) : soin, boost ou protection (fiche 146) d'un poireau allié, tir sur un ennemi. */
export type OrderKind = "heal" | "boost" | "protect" | "attack"

/** Ordre du tour (fiche 308) : l'action demandée et le facteur de son poids (`LeekProfile.orderFactor`). */
export interface OrderWeight { readonly kind: OrderKind; readonly factor: number }

/**
 * Objectif du livre pour ces poids (nom journalisé : `[Book] profile weights ...`) ; `fraction` : celle de la perte attendue d'une issue sans
 * fraction apprise (`expectedLoss`, `TurnOutcome.rate` absente), `DAMAGE_TAKEN_FRACTION` par défaut. `order` (fiche 308) : le crédit de l'action
 * demandée (`TurnOutcome.ordered`) compte au poids de son terme × le facteur de l'ordre (une fois dans son terme, (facteur − 1) fois en plus ;
 * protection : déjà en points, poids 1) ; absent : aucun.
 */
export function objectiveOf(weights: PlanWeights, name?: string, fraction: number = DAMAGE_TAKEN_FRACTION, order?: OrderWeight): BookObjective {
	const w = weights
	// Terme de défense : w.defense × expectedLoss(exposition, fraction de la case), écrit en ligne (aucun appel par note) ; sans fraction de
	// la case, prix et fraction de l'objectif sont multipliés une fois. Perte attendue au-delà de mes PV : w.defense × mes PV (`lossCap`).
	const price = w.defense * fraction
	const factor = order === undefined || !Number.isFinite(order.factor) || order.factor < 0 ? 1 : order.factor
	const ordered = order === undefined ? 0
		: (factor - 1) * (order.kind === "heal" ? w.allyHeal : order.kind === "boost" ? w.allyBoost : order.kind === "protect" ? 1 : w.attack)
	return {
		name: name ?? `weights attack ${w.attack}, kill ${w.kill}, defense ${w.defense}, shield ${w.shield}, selfHeal ${w.selfHeal}, ` +
			`allyHeal ${w.allyHeal}, allyBoost ${w.allyBoost}, progress ${w.progress}, survival ${w.survival}`,
		survival: w.survival,
		expectedLoss: (exposed, rate) => (rate ?? fraction) * exposed,
		score: (o) => w.attack * (o.damage - (o.regained ?? 0)) + w.selfHeal * o.heal + w.allyHeal * (o.allyHeal ?? 0) + w.allyBoost * (o.allyBoost ?? 0) +
			(o.allyGuard ?? 0) + w.shield * o.shield -
			(o.lossCap !== undefined ? w.defense * o.lossCap : (o.rate === undefined ? price : w.defense * o.rate) * o.exposed) + (o.kills ? w.kill * (o.killed ?? o.damage) : 0) +
			w.progress * (o.damage > 0 ? o.progress - (o.shotProgress ?? o.progress) : o.progress) +
			ordered * (o.ordered ?? 0),
		sureLoss: (self) => w.defense * self
	}
}

/** Jeux de poids nommés (tests, essais) ; le profil de Kassbi est `damage` (`DEFAULT_PLAN_WEIGHTS`). */
export const OBJECTIVES: Readonly<Record<"damage" | "heal" | "support" | "survival", BookObjective>> = {
	damage: objectiveOf(DEFAULT_PLAN_WEIGHTS, "damage"),
	heal: objectiveOf({ attack: 0.2, kill: 0.2, defense: 1, shield: 0.3, selfHeal: 1, allyHeal: 1, allyBoost: 0.2, progress: 0.2, survival: 1 }, "heal"),
	support: objectiveOf({ attack: 0.3, kill: 0.2, defense: 1, shield: 0.6, selfHeal: 0.6, allyHeal: 0.6, allyBoost: 0.6, progress: 0.2, survival: 1 }, "support"),
	survival: objectiveOf({ attack: 0.2, kill: 0.5, defense: 4, shield: 0.5, selfHeal: 1, allyHeal: 1, allyBoost: 0.2, progress: 0, survival: 1 }, "survival")
}
