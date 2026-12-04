// @version:5.8
// file version: 10

/**
 * NIVEAUX NOMMÉS des poids du profil (`PlanWeights`, `BookObjective.ts`) : un profil s'écrit `survival: SURVIVAL.kamikaze` plutôt que
 * `survival: 0` (fiche 310). Un groupe par poids, en majuscules ; de 5 à 7 niveaux par groupe, de quoi régler un profil finement (fiche 319),
 * qu'un profil les emploie ou non, nommés en français par ce qu'ils font en combat. Le nom qualifie le poids (« poids important »). Chaque
 * poids a sa propre échelle : 2 pour un soin et 1,5 pour un boost peuvent être tous deux « prioritaire ». Le score d'une étape est
 * Σ poids × terme du tour (`objectiveOf`) ; un point de score vaut un point de dégât au poids `ATTACK.principal`. Un nombre reste accepté par
 * `LeekProfile` (tests, réglage fin). Valeurs non calibrées en combat.
 *
 * Kassleek HQ lit ce fichier sans l'exécuter (`parseLevels`, dépôt Kassleek-HQ) et en propose les niveaux : garder cette forme. Groupe : un
 * commentaire `/** … *\/`, puis `export const NOM = { … } as const`. Niveau : un commentaire d'une phrase (son effet, affiché par HQ), puis
 * `nom: valeur`, nom sans accent, valeur écrite `0.25` (ni `.25`, ni expression), niveaux dans l'ordre croissant des valeurs.
 */

/**
 * Attaque (`attack`) : prix d'un point de dégât utile infligé ; il pèse aussi le caillou et la protéine d'un bulbe que j'invoque
 * (`valueWeights`). La prime de mise à mort (`KILL`) s'y ajoute sans en dépendre.
 */
export const ATTACK = {
	/** Mes dégâts ne valent rien, ceux de mes bulbes non plus : je ne tire que pour la prime de mise à mort, ou faute d'une autre action. */
	nul: 0,
	/** Un point de dégât vaut 0,2 point : un tir passe derrière tout soin ou boost utile, même accessoire. */
	minime: 0.2,
	/** Frappe d'appoint : un tir vaut moins qu'un soin ou un boost d'allié utile, mais passe devant l'attente. */
	appoint: 0.4,
	/** Un point de dégât vaut 0,7 point : un tir passe devant un soin accessoire, derrière un soin ou un boost prioritaire. */
	secondaire: 0.7,
	/** Frapper est le but : un point de dégât vaut un point de score. */
	principal: 1,
	/** Un point de dégât vaut 1,3 point : un tir paie plus d'exposition qu'au poids principal. */
	offensif: 1.3,
	/** Un point de dégât vaut 1,6 point : je frappe même au prix d'un danger que le poids principal refuserait. */
	acharne: 1.6
} as const

/** Mise à mort (`kill`) : prime en part des dégâts du tour sur les cibles qu'il tue (un mort ne frappe plus), ajoutée au poids `ATTACK`. */
export const KILL = {
	/** Pas de prime : un coup qui tue ne vaut que ses dégâts, achever une cible n'a pas de priorité. */
	nul: 0,
	/** Un coup qui tue vaut 1,2 fois ses dégâts au poids `ATTACK.principal`. */
	faible: 0.2,
	/** Un coup qui tue vaut 1,5 fois ses dégâts au poids `ATTACK.principal`. */
	normal: 0.5,
	/** Un coup qui tue vaut 2 fois ses dégâts au poids `ATTACK.principal` : il passe devant un tir qui ne tue pas jusqu'à deux fois plus fort. */
	fort: 1,
	/** Un coup qui tue vaut 3 fois ses dégâts au poids `ATTACK.principal` : il passe devant un tir qui ne tue pas jusqu'à trois fois plus fort. */
	prioritaire: 2
} as const

/**
 * Défense (`defense`) : prix d'un PV que je m'attends à perdre sur ma case finale, et d'un PV que mes propres tirs m'ôtent ; il pèse aussi le
 * leurre d'un bulbe que j'invoque (`summonValue`).
 */
export const DEFENSE = {
	/** Mon danger ne compte pas : je me place pour frapper ou soutenir, sans me cacher (un tour mortel ne coûte que selon `survival`). */
	indifferent: 0,
	/** Un PV perdu vaut un demi-point de dégât : je m'expose dès qu'un tir rapporte la moitié des PV que je m'attends à perdre. */
	leger: 0.5,
	/** Un PV perdu vaut un point de dégât : je ne m'expose que si le tir le paie. */
	normal: 1,
	/** Un PV perdu vaut 1,5 point de dégât : un tir doit rapporter 1,5 fois les PV que je m'attends à perdre. */
	prudent: 1.5,
	/** Un PV perdu vaut deux points de dégât : je me mets à l'abri plutôt que de tirer à découvert pour moins du double. */
	craintif: 2
} as const

/**
 * Bouclier (`shield`) : crédit du danger que mes boucliers retirent, en plus de la baisse de la perte attendue qu'ils donnent déjà au poids
 * `DEFENSE` (au poids normal, la moitié environ du danger retiré : fraction de perte apprise de l'ennemi).
 */
export const SHIELD = {
	/** Pas de crédit propre : le bouclier vaut déjà par la baisse du danger exposé, payée au poids `DEFENSE`. */
	inclus: 0,
	/** Un point de danger retiré vaut 0,25 point de plus : au poids de défense normal, un bouclier vaut environ 1,5 fois plus. */
	bonus: 0.25,
	/** Un point de danger retiré vaut un demi-point de plus : au poids de défense normal, un bouclier vaut environ deux fois plus. */
	appuye: 0.5,
	/** Un point de danger retiré vaut un point de plus : au poids de défense normal, un bouclier vaut environ trois fois plus. */
	fort: 1,
	/** Un point de danger retiré vaut deux points de plus : un bouclier vaut environ cinq fois plus, je me protège dès que je suis menacé. */
	prioritaire: 2
} as const

/** Soin personnel (`selfHeal`) : prix d'un PV que je regagne (au plus mes PV manquants), et du soin qu'un bulbe que j'invoque me donne. */
export const SELF_HEAL = {
	/** Mon soin ne compte pas. */
	indifferent: 0,
	/** Un PV soigné vaut un demi-point de dégât : je me soigne quand je n'ai rien de mieux à faire de mes PT. */
	accessoire: 0.5,
	/** Un PV soigné vaut un point de dégât : me soigner et tirer se valent, PV pour PV. */
	normal: 1,
	/** Un PV soigné vaut deux points de dégât : me soigner passe devant un tir. */
	prioritaire: 2,
	/** Un PV soigné vaut trois points de dégât : me soigner passe devant presque tout, un coup qui tue compris. */
	vital: 3
} as const

/**
 * Soin d'un poireau allié (`allyHeal`) : prix d'un PV que je lui rends (au plus ses PV manquants) ; il pèse aussi la perte qu'une protection lui
 * évite et le prix des PV que mes coups de zone lui retirent (`FriendBody.price`).
 */
export const ALLY_HEAL = {
	/** Mes alliés ne comptent pas : ni soin, ni protection d'un poireau allié, et mes coups de zone qui le blessent ne coûtent rien. */
	indifferent: 0,
	/** Un PV rendu vaut un demi-point de dégât : je soigne un allié quand je n'ai rien de mieux à faire de mes PT. */
	accessoire: 0.5,
	/** Un PV rendu vaut un point de dégât : soigner un allié et tirer se valent, PV pour PV. */
	normal: 1,
	/** Un PV rendu vaut deux points de dégât : soigner un allié blessé passe devant un tir. */
	prioritaire: 2,
	/** Un PV rendu vaut trois points de dégât : soigner un allié passe devant presque tout, un coup qui tue compris. */
	devoue: 3
} as const

/** Boost d'un poireau allié (`allyBoost`) : prix d'un point de dégât que l'allié gagne sur la durée du boost (estimé). */
export const ALLY_BOOST = {
	/** Booster un allié ne compte pas : je ne marche pas vers lui pour le faire. */
	indifferent: 0,
	/** Un point gagné par l'allié vaut un demi-point de dégât : je booste quand je n'ai rien de mieux à faire de mes PT. */
	accessoire: 0.5,
	/** Un point gagné par l'allié vaut un point de dégât : son tir et le mien se valent. */
	normal: 1,
	/** Un point gagné par l'allié vaut 1,5 point de dégât : un boost utile passe devant un tir. */
	prioritaire: 1.5,
	/** Un point gagné par l'allié vaut 2,5 points de dégât : booster un allié passe devant presque tout, un coup qui tue compris. */
	devoue: 2.5
} as const

/**
 * Progrès (`progress`) : prix d'un pas de marche gagné vers les zones de l'état (une zone de tir par ennemi visé, de soutien par allié, de soin
 * reçu ; pesé par zone, fiches 137, 140 et 314). Sur une étape qui tire, seuls comptent les pas de la case de tir à la case finale (fiche 138).
 */
export const PROGRESS = {
	/** Un pas ne vaut rien : sans tir ni soutien possible ce tour, je ne m'approche pas, je ne bouge que pour me mettre à l'abri. */
	aucun: 0,
	/** Un pas vaut un demi-point : j'avance sans tir possible, mais moins volontiers vers une case exposée. */
	lent: 0.5,
	/** Un pas vaut 1,25 point (comme `a` du plan conjoint) : sans tir possible, j'avance plutôt que d'attendre. */
	normal: 1.25,
	/** Un pas vaut deux points : j'avance même sous un danger que le poids normal éviterait. */
	presse: 2,
	/** Un pas vaut trois points : je fonce vers les zones, un repli après le tir me coûte cher. */
	fonceur: 3
} as const

/**
 * Survie (`survival`) : poids du coût de mort d'un tour mortel, retranché de son score (`deathCost`, `BookObjective.ts`, fiches 129 et 150) :
 * poids × chance d'y mourir (`deathChance` : `LEEK_DEATH` pour un poireau, `BULB_DEATH` pour un bulbe) × ce que vaut ma vie. Un poireau :
 * `LETHAL_PENALTY` 1 000 + excès de l'exposé sur ma limite, à chaque tour mortel. Un bulbe (fiche 132) : ce qu'il vaut encore (sa valeur
 * moyenne avec ses poids, sans leurre), au premier tour mortel de l'enchaînement, les tours suivants pesés par la chance d'être encore en vie.
 * Aucun tri à part du score.
 */
export const SURVIVAL = {
	/** La mort ne coûte rien : le score seul décide, un soutien sous un danger qui peut me tuer reste permis. */
	kamikaze: 0,
	/** Ma mort coûte la moitié de ce que vaut ma vie : un gros tir ou un soin vital peut payer un tour mortel. */
	temeraire: 0.5,
	/**
	 * Ma mort coûte ce que vaut ma vie. Poireau : un tour mortel perd 1 000 points × la chance d'y mourir (environ 370 à ma limite, 500 à
	 * 1,6 fois mes PV), un plan sûr passe devant sauf écart de score plus grand. Bulbe : un soin ou une protéine sur l'allié paie le risque
	 * de mourir, un pas ou un caillou non.
	 */
	important: 1,
	/** Ma mort coûte deux fois ce que vaut ma vie : un plan sûr passe devant presque tout tour mortel. */
	prudent: 2,
	/** Ma mort coûte quatre fois ce que vaut ma vie : je fuis tout tour mortel, même au prix de mes tirs. */
	vital: 4
} as const

/**
 * Ordre du chef à un allié qui le suit, bulbe ou poireau (fiches 308 et 312, `LeekProfile.orderFactor`) : facteur du poids du profil de
 * l'action demandée (soin ou boost du poireau nommé, tir sur la cible désignée), ce tour seulement ; l'action reste jugée par le score, avec
 * les autres. Soin ou boost : la marche vise la zone de l'allié nommé quel que soit le facteur. Réglé à la main, à mesurer en combat (part des
 * tours où l'objectif est rempli quand il est possible, PV soignés et dégâts gagnés par les protéines).
 */
export const ORDER = {
	/** L'action demandée vaut son seul poids : l'ordre ne fait que diriger ma marche vers l'allié nommé. */
	neutre: 1,
	/** L'action demandée vaut 1,25 fois son poids ce tour : elle départage deux options presque égales. */
	leger: 1.25,
	/** L'action demandée vaut 1,5 fois son poids ce tour : elle passe devant une option proche, pas devant une option qui vaut bien plus. */
	suivi: 1.5,
	/** L'action demandée vaut 2,5 fois son poids ce tour : elle passe devant la plupart des autres options. */
	discipline: 2.5,
	/** L'action demandée vaut 4 fois son poids ce tour : je la fais dès qu'elle est possible, sauf écart de score énorme. */
	strict: 4
} as const

/**
 * Armure du chef (`LeekProfile.leaderGuardFactor`, fiche 146 : protection d'un allié) : facteur de la valeur d'un bouclier ou d'un gain de vie
 * max lancé sur le chef élu de l'équipe (`TeamRoles.ts`), à celle que le même lancer vaut sur un autre allié. Réglé à la main, à mesurer en combat.
 */
export const LEADER_GUARD = {
	/** Le chef vaut un allié comme un autre : son armure vaut sa valeur (défaut de `LeekProfile`). */
	egal: 1,
	/** L'armure du chef vaut 1,25 fois sa valeur : elle départage deux protections presque égales. */
	leger: 1.25,
	/** Le chef est le poireau que je protège avant les autres : son armure vaut 1,5 fois sa valeur. */
	favori: 1.5,
	/** L'armure du chef vaut 2,5 fois sa valeur : elle passe devant la plupart des tirs et des autres soutiens. */
	prioritaire: 2.5,
	/** L'armure du chef vaut 4 fois sa valeur : je la pose dès qu'elle lui évite une perte, avant presque tout. */
	devoue: 4
} as const
