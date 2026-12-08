// @version:5.8
// file version: 14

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
 * `nom: valeur`, nom sans accent, valeur écrite `0.25` (ni `.25`, ni expression), niveaux dans l'ordre croissant des valeurs. Chaque
 * commentaire, de groupe ou de niveau, finit par une ligne `@simple` : une phrase de 90 caractères au plus, en français courant, sans nom de
 * code, sur ce que le poireau fait en combat ; HQ l'affiche, le texte technique derrière « détails ».
 */

/**
 * Attaque (`attack`) : prix d'un point de dégât utile infligé ; il pèse aussi le caillou et la protéine d'un bulbe que j'invoque
 * (`valueWeights`). La prime de mise à mort (`KILL`) s'y ajoute sans en dépendre.
 * @simple Combien il tient à faire des dégâts.
 */
export const ATTACK = {
	/** Mes dégâts ne valent rien, ceux de mes bulbes non plus : je ne tire que pour la prime de mise à mort, ou faute d'une autre action.
	 * @simple Ne cherche pas les dégâts : il ne tire que pour achever un ennemi, ou faute de mieux. */
	nul: 0,
	/** Un point de dégât vaut 0,2 point : un tir passe derrière tout soin ou boost utile, même accessoire.
	 * @simple Tire seulement quand il n'a ni soin ni renfort utile à faire. */
	minime: 0.2,
	/** Frappe d'appoint : un tir vaut moins qu'un soin ou un boost d'allié utile, mais passe devant l'attente.
	 * @simple Tire en appoint : soins et renforts utiles d'abord, mais tirer vaut mieux qu'attendre. */
	appoint: 0.4,
	/** Un point de dégât vaut 0,7 point : un tir passe devant un soin accessoire, derrière un soin ou un boost prioritaire.
	 * @simple Tire volontiers, mais un soin ou un renfort important passe avant. */
	secondaire: 0.7,
	/** Frapper est le but : un point de dégât vaut un point de score.
	 * @simple Frapper est son but : il tire dès que ça vaut les coups qu'il risque. */
	principal: 1,
	/** Un point de dégât vaut 1,3 point : un tir paie plus d'exposition qu'au poids principal.
	 * @simple Attaque plus que la normale, même s'il doit prendre des coups pour ça. */
	offensif: 1.3,
	/** Un point de dégât vaut 1,6 point : je frappe même au prix d'un danger que le poids principal refuserait.
	 * @simple Frappe coûte que coûte, même en prenant de gros risques. */
	acharne: 1.6
} as const

/**
 * Mise à mort (`kill`) : prime en part de la base des cibles que le tour tue, ajoutée au poids `ATTACK` (`BeamKill.killBaseOf`, fiche 193).
 * Poireau ennemi qui n'est pas le dernier : ce que sa mort épargne à mon équipe (PV qu'il n'ôtera plus) et retire à son camp (soins,
 * boucliers, boosts qu'il ne donnera plus) après les 3 tours simulés, mesuré 434 + 0,19 × sa part du danger de nos cases (fiches 191 et 192 ;
 * poireau tué médian : 534). Invocation et dernier poireau : les PV qu'ôte le tour qui tue (v40). Le niveau est le prix d'un point de base.
 * @simple À quel point il compte ce qu'un ennemi tué ne fera plus : coups sur nous, soins aux siens.
 */
export const KILL = {
	/** Pas de prime : une mort ne vaut que ce qu'en voient les 3 tours simulés (danger ôté, alliés épargnés), un coup qui tue que ses dégâts.
	 * @simple Ne compte pas ce qu'un ennemi tué aurait fait après les 3 prochains tours. */
	nul: 0,
	/** Un point de base vaut 0,2 point : poireau tué médian 107 (v40 : 48) ; invocation, dernier poireau : 1,2 fois les dégâts du coup.
	 * @simple Compte un peu ce qu'un poireau tué ne fera plus ensuite (coups, soins, boucliers). */
	faible: 0.2,
	/** Un point de base vaut 0,5 point : poireau tué médian 267 (v40 : 120) ; invocation, dernier poireau : 1,5 fois les dégâts du coup.
	 * @simple Compte à moitié ce qu'un poireau tué ne fera plus ensuite (coups, soins, boucliers). */
	normal: 0.5,
	/** Un point de base vaut un point de dégât à `ATTACK.principal` : poireau tué médian 534 (v40 : 240) ; invocation, dernier poireau : 2 fois
	 * les dégâts du coup.
	 * @simple Compte en entier ce qu'un poireau tué ne fera plus ensuite (coups, soins, boucliers). */
	fort: 1,
	/** Un point de base vaut 2 points : poireau tué médian 1 068 (v40 : 480) ; invocation, dernier poireau : 3 fois les dégâts du coup.
	 * @simple Compte double ce qu'un poireau tué ne fera plus ensuite : achever passe avant tout. */
	prioritaire: 2
} as const

/**
 * Défense (`defense`) : prix d'un PV que je m'attends à perdre sur ma case finale, et d'un PV que mes propres tirs m'ôtent ; il pèse aussi le
 * leurre d'un bulbe que j'invoque (`summonValue`).
 * @simple À quel point il évite de prendre des coups.
 */
export const DEFENSE = {
	/** Mon danger ne compte pas : je me place pour frapper ou soutenir, sans me cacher (un tour mortel ne coûte que selon `survival`).
	 * @simple Ne se cache jamais : il se place pour frapper ou aider, sans regarder le danger. */
	indifferent: 0,
	/** Un PV perdu vaut un demi-point de dégât : je m'expose dès qu'un tir rapporte la moitié des PV que je m'attends à perdre.
	 * @simple S'expose facilement : un bon tir vaut bien quelques coups reçus. */
	leger: 0.5,
	/** Un PV perdu vaut un point de dégât : je ne m'expose que si le tir le paie.
	 * @simple Ne s'expose que si ce qu'il gagne vaut les coups qu'il risque. */
	normal: 1,
	/** Un PV perdu vaut 1,5 point de dégât : un tir doit rapporter 1,5 fois les PV que je m'attends à perdre.
	 * @simple S'expose seulement quand ça rapporte nettement plus que les coups attendus. */
	prudent: 1.5,
	/** Un PV perdu vaut deux points de dégât : je me mets à l'abri plutôt que de tirer à découvert pour moins du double.
	 * @simple Se met à l'abri plutôt que de tirer à découvert. */
	craintif: 2
} as const

/**
 * Bouclier (`shield`) : crédit du danger que mes boucliers retirent, en plus de la baisse de la perte attendue qu'ils donnent déjà au poids
 * `DEFENSE` (au poids normal, la moitié environ du danger retiré : fraction de perte apprise de l'ennemi).
 * @simple À quel point il tient à se protéger avec ses boucliers.
 */
export const SHIELD = {
	/** Pas de crédit propre : le bouclier vaut déjà par la baisse du danger exposé, payée au poids `DEFENSE`.
	 * @simple Se protège quand le danger le justifie, sans préférence pour les boucliers. */
	inclus: 0,
	/** Un point de danger retiré vaut 0,25 point de plus : au poids de défense normal, un bouclier vaut environ 1,5 fois plus.
	 * @simple Pose un peu plus volontiers ses boucliers. */
	bonus: 0.25,
	/** Un point de danger retiré vaut un demi-point de plus : au poids de défense normal, un bouclier vaut environ deux fois plus.
	 * @simple Pose volontiers ses boucliers dès que le danger monte. */
	appuye: 0.5,
	/** Un point de danger retiré vaut un point de plus : au poids de défense normal, un bouclier vaut environ trois fois plus.
	 * @simple Se protège souvent : un bouclier passe souvent avant un tir. */
	fort: 1,
	/** Un point de danger retiré vaut deux points de plus : un bouclier vaut environ cinq fois plus, je me protège dès que je suis menacé.
	 * @simple Se protège dès qu'il est menacé, avant presque tout le reste. */
	prioritaire: 2
} as const

/**
 * Soin personnel (`selfHeal`) : prix d'un PV que je regagne (au plus mes PV manquants), et du soin qu'un bulbe que j'invoque me donne.
 * @simple À quel point il se soigne lui-même.
 */
export const SELF_HEAL = {
	/** Mon soin ne compte pas.
	 * @simple Ne cherche pas à se soigner. */
	indifferent: 0,
	/** Un PV soigné vaut un demi-point de dégât : je me soigne quand je n'ai rien de mieux à faire de mes PT.
	 * @simple Se soigne quand il n'a rien de mieux à faire. */
	accessoire: 0.5,
	/** Un PV soigné vaut un point de dégât : me soigner et tirer se valent, PV pour PV.
	 * @simple Se soigner et tirer se valent pour lui. */
	normal: 1,
	/** Un PV soigné vaut deux points de dégât : me soigner passe devant un tir.
	 * @simple Se soigner passe avant tirer. */
	prioritaire: 2,
	/** Un PV soigné vaut trois points de dégât : me soigner passe devant presque tout, un coup qui tue compris.
	 * @simple Se soigne avant presque tout, même avant d'achever un ennemi. */
	vital: 3
} as const

/**
 * Soin d'un poireau allié (`allyHeal`) : prix d'un PV que je lui rends (au plus ses PV manquants) ; il pèse aussi la perte qu'une protection lui
 * évite et le prix des PV que mes coups de zone lui retirent (`FriendBody.price`).
 * @simple À quel point il soigne et protège ses alliés.
 */
export const ALLY_HEAL = {
	/** Mes alliés ne comptent pas : ni soin, ni protection d'un poireau allié, et mes coups de zone qui le blessent ne coûtent rien.
	 * @simple Ignore ses alliés : ni soin ni protection, et il ne craint pas de les toucher. */
	indifferent: 0,
	/** Un PV rendu vaut un demi-point de dégât : je soigne un allié quand je n'ai rien de mieux à faire de mes PT.
	 * @simple Soigne un allié quand il n'a rien de mieux à faire. */
	accessoire: 0.5,
	/** Un PV rendu vaut un point de dégât : soigner un allié et tirer se valent, PV pour PV.
	 * @simple Soigner un allié et tirer se valent pour lui. */
	normal: 1,
	/** Un PV rendu vaut deux points de dégât : soigner un allié blessé passe devant un tir.
	 * @simple Soigner un allié blessé passe avant tirer. */
	prioritaire: 2,
	/** Un PV rendu vaut trois points de dégât : soigner un allié passe devant presque tout, un coup qui tue compris.
	 * @simple Soigne ses alliés avant presque tout, même avant d'achever un ennemi. */
	devoue: 3
} as const

/**
 * Boost d'un poireau allié (`allyBoost`) : prix d'un point de dégât que l'allié gagne sur la durée du boost (estimé).
 * @simple À quel point il renforce ses alliés.
 */
export const ALLY_BOOST = {
	/** Booster un allié ne compte pas : je ne marche pas vers lui pour le faire.
	 * @simple Ne renforce pas ses alliés et ne va pas vers eux pour ça. */
	indifferent: 0,
	/** Un point gagné par l'allié vaut un demi-point de dégât : je booste quand je n'ai rien de mieux à faire de mes PT.
	 * @simple Renforce un allié quand il n'a rien de mieux à faire. */
	accessoire: 0.5,
	/** Un point gagné par l'allié vaut un point de dégât : son tir et le mien se valent.
	 * @simple Renforcer un allié vaut pour lui autant que tirer. */
	normal: 1,
	/** Un point gagné par l'allié vaut 1,5 point de dégât : un boost utile passe devant un tir.
	 * @simple Renforcer un allié passe avant tirer, quand ça lui sert. */
	prioritaire: 1.5,
	/** Un point gagné par l'allié vaut 2,5 points de dégât : booster un allié passe devant presque tout, un coup qui tue compris.
	 * @simple Renforce ses alliés avant presque tout, même avant d'achever un ennemi. */
	devoue: 2.5
} as const

/**
 * Progrès (`progress`) : prix d'un pas de marche gagné vers les zones de l'état (une zone de tir par ennemi visé, de soutien par allié, de soin
 * reçu ; pesé par zone, fiches 137, 140 et 314). Sur une étape qui tire, seuls comptent les pas de la case de tir à la case finale (fiche 138).
 * Un pas vaut quelques points, une case exposée des centaines de PV de perte attendue : le progrès départage les cases sûres, il ne fait pas
 * entrer dans le danger (combats jusqu'à la version 20 : aucune attente au bord du danger retournée, même à `fonceur`) ; c'est `defense` qui
 * règle l'engagement.
 * @simple Son envie d'avancer vers le combat quand il ne peut pas encore agir.
 */
export const PROGRESS = {
	/** Un pas ne vaut rien : sans tir ni soutien possible ce tour, je ne m'approche pas, je ne bouge que pour me mettre à l'abri.
	 * @simple N'avance pas sans action possible : il ne bouge que pour se mettre à l'abri. */
	aucun: 0,
	/** Un pas vaut un demi-point : j'avance sans tir possible, mais moins volontiers vers une case exposée.
	 * @simple Avance prudemment, en évitant les cases exposées. */
	lent: 0.5,
	/** Un pas vaut 1,25 point (comme `a` du plan conjoint) : sans tir possible, j'avance plutôt que d'attendre.
	 * @simple Avance plutôt que d'attendre quand il ne peut rien faire. */
	normal: 1.25,
	/** Un pas vaut deux points : entre deux cases sûres, j'avance plus volontiers ; le danger reste réglé par `defense`.
	 * @simple Avance plus vite par les cases sûres ; le danger reste réglé par la défense. */
	presse: 2,
	/** Un pas vaut trois points : j'avance au plus vite par les cases sûres, un repli après le tir me coûte cher.
	 * @simple Avance au plus vite par les cases sûres et n'aime pas reculer après avoir tiré. */
	fonceur: 3
} as const

/**
 * Survie (`survival`) : poids du coût de mort d'un tour mortel, retranché de son score (`deathCost`, `BookObjective.ts`, fiches 129 et 150) :
 * poids × chance d'y mourir (`deathChance` : `LEEK_DEATH` pour un poireau, `BULB_DEATH` pour un bulbe) × ce que vaut ma vie. Un poireau :
 * `LETHAL_PENALTY` 1 000 + excès de l'exposé sur ma limite. Un bulbe (fiche 132) : ce qu'il vaut encore (sa valeur moyenne avec ses poids,
 * sans leurre). À chaque tour mortel, chaque tour simulé pesé par la chance d'y arriver vivant (fiche 178). Aucun tri à part du score.
 * @simple À quel point il craint de mourir.
 */
export const SURVIVAL = {
	/** La mort ne coûte rien : le score seul décide, un soutien sous un danger qui peut me tuer reste permis.
	 * @simple Ne craint pas la mort : il peut jouer un tour où il risque de mourir. */
	kamikaze: 0,
	/** Ma mort coûte la moitié de ce que vaut ma vie : un gros tir ou un soin vital peut payer un tour mortel.
	 * @simple Accepte de risquer sa vie pour un très gros tir ou un soin vital. */
	temeraire: 0.5,
	/**
	 * Ma mort coûte ce que vaut ma vie. Poireau : un tour mortel perd 1 000 points × la chance d'y mourir (environ 370 à ma limite, 500 à
	 * 1,6 fois mes PV), un plan sûr passe devant sauf écart de score plus grand. Bulbe : un soin ou une protéine sur l'allié paie le risque
	 * de mourir, un pas ou un caillou non.
	 * @simple Évite les tours où il peut mourir, sauf si le gain est bien plus grand.
	 */
	important: 1,
	/** Ma mort coûte deux fois ce que vaut ma vie : un plan sûr passe devant presque tout tour mortel.
	 * @simple Évite presque toujours les tours où il peut mourir. */
	prudent: 2,
	/** Ma mort coûte quatre fois ce que vaut ma vie : je fuis tout tour mortel, même au prix de mes tirs.
	 * @simple Fuit tout risque de mourir, quitte à ne pas tirer. */
	vital: 4
} as const

/**
 * Ordre du chef à un allié qui le suit, bulbe ou poireau (fiches 308 et 312, `LeekProfile.orderFactor`) : facteur du poids du profil de
 * l'action demandée (soin ou boost du poireau nommé, tir sur la cible désignée), ce tour seulement ; l'action reste jugée par le score, avec
 * les autres. Soin ou boost : la marche vise la zone de l'allié nommé quel que soit le facteur. Réglé à la main, à mesurer en combat (part des
 * tours où l'objectif est rempli quand il est possible, PV soignés et dégâts gagnés par les protéines).
 * @simple À quel point il obéit aux ordres du chef.
 */
export const ORDER = {
	/** L'action demandée vaut son seul poids : l'ordre ne fait que diriger ma marche vers l'allié nommé.
	 * @simple Va vers l'allié désigné par le chef, mais décide seul de ce qu'il y fait. */
	neutre: 1,
	/** L'action demandée vaut 1,25 fois son poids ce tour : elle départage deux options presque égales.
	 * @simple Suit l'ordre du chef quand deux choix se valent presque. */
	leger: 1.25,
	/** L'action demandée vaut 1,5 fois son poids ce tour : elle passe devant une option proche, pas devant une option qui vaut bien plus.
	 * @simple Suit l'ordre du chef, sauf si autre chose vaut nettement mieux. */
	suivi: 1.5,
	/** L'action demandée vaut 2,5 fois son poids ce tour : elle passe devant la plupart des autres options.
	 * @simple Suit l'ordre du chef dans la plupart des cas. */
	discipline: 2.5,
	/** L'action demandée vaut 4 fois son poids ce tour : je la fais dès qu'elle est possible, sauf écart de score énorme.
	 * @simple Exécute l'ordre du chef dès que possible, sauf écart énorme. */
	strict: 4
} as const

/**
 * Armure du chef (`LeekProfile.leaderGuardFactor`, fiche 146 : protection d'un allié) : facteur de la valeur d'un bouclier ou d'un gain de vie
 * max lancé sur le chef élu de l'équipe (`TeamRoles.ts`), à celle que le même lancer vaut sur un autre allié. Réglé à la main, à mesurer en combat.
 * @simple À quel point il protège le chef de l'équipe plus que les autres alliés.
 */
export const LEADER_GUARD = {
	/** Le chef vaut un allié comme un autre : son armure vaut sa valeur (défaut de `LeekProfile`).
	 * @simple Protège le chef comme n'importe quel allié. */
	egal: 1,
	/** L'armure du chef vaut 1,25 fois sa valeur : elle départage deux protections presque égales.
	 * @simple Protège le chef un peu plus volontiers que les autres alliés. */
	leger: 1.25,
	/** Le chef est le poireau que je protège avant les autres : son armure vaut 1,5 fois sa valeur.
	 * @simple Protège le chef avant les autres alliés. */
	favori: 1.5,
	/** L'armure du chef vaut 2,5 fois sa valeur : elle passe devant la plupart des tirs et des autres soutiens.
	 * @simple Protéger le chef passe avant la plupart des tirs et des autres aides. */
	prioritaire: 2.5,
	/** L'armure du chef vaut 4 fois sa valeur : je la pose dès qu'elle lui évite une perte, avant presque tout.
	 * @simple Protège le chef avant presque tout, dès qu'il est menacé. */
	devoue: 4
} as const
