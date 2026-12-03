// @version:5.8
// file version: 8

/**
 * NIVEAUX NOMMÉS des poids du profil (`PlanWeights`, `BookObjective.ts`) : un profil s'écrit `survival: SURVIVAL.kamikaze` plutôt que
 * `survival: 0` (demande de l'éleveur, fiche 310). Un groupe par poids, en majuscules ; un niveau par valeur employée, nommé en
 * français par ce qu'il fait en combat. Le nom qualifie le poids (« poids important »). Chaque poids a sa propre échelle : 2 pour un
 * soin et 1,5 pour un boost peuvent être tous deux « prioritaire ». Le score d'une étape est Σ poids × terme du tour (`objectiveOf`) ;
 * un point de score vaut un point de dégât au poids `ATTACK.principal`. Un nombre reste accepté par `LeekProfile` (tests, réglage fin).
 * Valeurs non calibrées en combat.
 */

/** Attaque (`attack`) : prix d'un point de dégât utile infligé. */
export const ATTACK = {
	/** Frapper est le but : un point de dégât vaut un point de score. */
	principal: 1,
	/** Frappe d'appoint : un tir vaut moins qu'un soin ou un boost d'allié utile, mais passe devant l'attente. */
	appoint: 0.4
} as const

/** Mise à mort (`kill`) : prime en part des dégâts du tour sur les cibles qu'il tue (un mort ne frappe plus). */
export const KILL = {
	/** Un coup qui tue vaut 1,5 fois ses dégâts. */
	normal: 0.5,
	/** Un coup qui tue vaut 1,2 fois ses dégâts. */
	faible: 0.2
} as const

/** Défense (`defense`) : prix d'un PV que je m'attends à perdre sur ma case finale, et d'un PV que mes propres tirs m'ôtent. */
export const DEFENSE = {
	/** Un PV perdu vaut un point de dégât : je ne m'expose que si le tir le paie. */
	normal: 1,
	/** Mon danger ne compte pas : je me place pour frapper ou soutenir, sans me cacher (un tour mortel ne coûte que selon `survival`). */
	indifferent: 0
} as const

/** Bouclier (`shield`) : crédit du danger que mes boucliers retirent. */
export const SHIELD = {
	/** Pas de crédit propre : le bouclier vaut déjà par la baisse du danger exposé, payée au poids `DEFENSE`. */
	inclus: 0
} as const

/** Soin personnel (`selfHeal`) : prix d'un PV que je regagne (au plus mes PV manquants). */
export const SELF_HEAL = {
	/** Un PV soigné vaut deux points de dégât : me soigner passe devant un tir. */
	prioritaire: 2,
	/** Un PV soigné vaut un demi-point de dégât : je me soigne quand je n'ai rien de mieux à faire de mes PT. */
	accessoire: 0.5,
	/** Mon soin ne compte pas. */
	indifferent: 0
} as const

/** Soin d'un poireau allié (`allyHeal`) : prix d'un PV que je lui rends (au plus ses PV manquants). */
export const ALLY_HEAL = {
	/** Un PV rendu vaut deux points de dégât : soigner un allié blessé passe devant un tir. */
	prioritaire: 2,
	/** Un PV rendu vaut un demi-point de dégât : je soigne un allié quand je n'ai rien de mieux à faire de mes PT. */
	accessoire: 0.5
} as const

/** Boost d'un poireau allié (`allyBoost`) : prix d'un point de dégât que l'allié gagne sur la durée du boost (estimé). */
export const ALLY_BOOST = {
	/** Un point gagné par l'allié vaut 1,5 point de dégât : un boost utile passe devant un tir. */
	prioritaire: 1.5,
	/** Un point gagné par l'allié vaut un demi-point de dégât : je booste quand je n'ai rien de mieux à faire de mes PT. */
	accessoire: 0.5
} as const

/**
 * Progrès (`progress`) : prix d'un pas de marche gagné vers les zones de l'état (une zone de tir par ennemi visé, de soutien par allié, de soin
 * reçu ; pesé par zone, fiches 137, 140 et 314). Sur une étape qui tire, seuls comptent les pas de la case de tir à la case finale (fiche 138).
 */
export const PROGRESS = {
	/** Un pas vaut 1,25 point (comme `a` du plan conjoint) : sans tir possible, j'avance plutôt que d'attendre. */
	normal: 1.25
} as const

/**
 * Survie (`survival`) : poids du coût de mort d'un tour mortel, retranché de son score (`deathCost`, `BookObjective.ts`, fiche 129) : poids ×
 * ce que vaut ma vie. Un poireau : `LETHAL_PENALTY` 1 000 + excès de l'exposé sur ma limite, à chaque tour mortel. Un bulbe (fiche 132) : ce
 * qu'il vaut encore (sa valeur moyenne avec ses poids, sans leurre) × le risque mesuré d'en mourir (0,24), au premier tour mortel de
 * l'enchaînement, les tours suivants pesés par la chance d'être encore en vie. Aucun tri à part du score.
 */
export const SURVIVAL = {
	/** La mort ne coûte rien : le score seul décide, un soutien sous un danger qui peut me tuer reste permis. */
	kamikaze: 0,
	/**
	 * Ma mort coûte ce que vaut ma vie. Poireau : un tour mortel perd au moins 1 000 points, un plan sûr passe devant sauf écart de score plus
	 * grand. Bulbe : un soin ou une protéine sur l'allié paie le risque de mourir, un pas ou un caillou non.
	 */
	important: 1
} as const

/**
 * Ordre du chef à un allié qui le suit, bulbe ou poireau (fiches 308 et 312, `LeekProfile.orderFactor`) : facteur du poids du profil de
 * l'action demandée (soin ou boost du poireau nommé, tir sur la cible désignée), ce tour seulement ; l'action reste jugée par le score, avec
 * les autres. Réglé à la main, à mesurer en combat (part des tours où l'objectif est rempli quand il est possible, PV soignés et dégâts
 * gagnés par les protéines).
 */
export const ORDER = {
	/** L'action demandée vaut 1,5 fois son poids ce tour : elle passe devant une option proche, pas devant une option qui vaut bien plus. */
	suivi: 1.5
} as const

/**
 * Armure du chef (`LeekProfile.leaderGuardFactor`, fiche 146 : protection d'un allié) : facteur de la valeur d'un bouclier ou d'un gain de vie
 * max lancé sur le chef élu de l'équipe (`TeamRoles.ts`), à celle que le même lancer vaut sur un autre allié. Réglé à la main, à mesurer en combat.
 */
export const LEADER_GUARD = {
	/** Le chef est le poireau que je protège avant les autres : son armure vaut 1,5 fois sa valeur. */
	favori: 1.5
} as const
