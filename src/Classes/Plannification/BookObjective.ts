// @version:5.8
// file version: 46
import { LETHAL_PENALTY } from "./TacticalScore.js"
import { ALLY_BOOST, ALLY_HEAL, ATTACK, DEFENSE, KILL, PROGRESS, SELF_HEAL, SHIELD, SURVIVAL } from "./WeightLevels.js"

/**
 * Ce que le faisceau retient d'UN tour simulé (l'état « feuille » noté) : tout est déjà plafonné et net des boucliers
 * de la cible. Un objectif n'en fait qu'un nombre ; le coût d'un tour mortel n'y est pas : `BeamStep.stepOf` et `playSimBulb` le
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
	 * à coup sûr, `BeamKill.sureKill` : un mort ne frappe plus) ; 0 si le tour tue le dernier ennemi. Ce n'est pas ce que je perds : la perte
	 * attendue en est une part (`BookObjective.expectedLoss`).
	 */
	readonly exposed: number
	/**
	 * Fraction de la perte attendue de la case finale (fiche 116, `BeamTypes.ts`, `BeamEnv.lossRateAt`) : moyenne des fractions apprises des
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
	 * Base de la prime de mise à mort, sur les seules cibles TUÉES (`BeamKill.killBaseOf`, fiche 193) : un poireau ennemi qui n'est pas le dernier,
	 * ce que sa mort épargne à mon équipe au-delà des 3 tours simulés (434 + 0,19 × sa part du danger de nos cases, mesuré) ; une invocation et
	 * le dernier ennemi, les PV que le tour leur retire, sans leurs PV regagnés par le soin simulé (`SimEnemy.regained`). Absent : `damage`.
	 */
	readonly killed?: number
	/**
	 * Fiche 185 : ce que les cibles tuées (sûres, ou dans le monde tué d'une mise à mort incertaine) n'ôteront plus à mes poireaux alliés, en
	 * points (`BeamTeam.sparedOf`), compté à la part tenue (`share`). Absent : 0.
	 */
	readonly spared?: number
	readonly won: boolean
	/**
	 * Part tenue de mes dégâts et de ma mise à mort (fiche 174, `BeamFacts.openingShareOf`) : le score compte les termes attack et kill à cette
	 * part (promesse d'ouverture au tour simulé 2, sans saut prêt). Absent : 1.
	 */
	readonly share?: number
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
	 * tour de la valeur du bulbe invoqué (`SummonFacts.taken`), le collatéral de mes amis (`BookEntities.collateralOf`) et mes PV au tour simulé
	 * suivant (fiche 176, `BeamNext.nextState`) ; la garde létale compare l'exposition entière à mes PV.
	 */
	expectedLoss(exposed: number, rate?: number): number
	/** Prix d'une perte sûre de `self` PV (`TurnOutcome.self`) : `defense` × `self`, sans la fraction de la perte attendue. */
	sureLoss(self: number): number
	/** Valeur de `damage` dégâts infligés hors de la table (renvoi de dégâts, `BeamFacts.returnedDamage`) : `attack` × `damage`. */
	dealt(damage: number): number
}

/**
 * Part de l'exposition de ma case finale que je m'attends à perdre d'ici mon prochain tour (`expectedLoss`), tours où l'ennemi ne tire
 * pas compris, quand la case n'a pas de fraction apprise (`TurnOutcome.rate` : tests, case sans part d'ennemi vivant) et pour le danger d'un
 * coffre. En combat, la fraction s'apprend par ennemi (fiche 116, `EnemyProfile.lossFraction`, a priori mesuré : 0,503 en duel). Un test la
 * change par `objectiveOf`. Un bulbe a la sienne (`BULB_LOSS_FRACTION`, fiche 179).
 */
export const DAMAGE_TAKEN_FRACTION = 0.5

/**
 * Part du danger de sa case qu'un de NOS BULBES perd d'ici son tour suivant (fiche 179) : fraction de l'objectif d'un bulbe (`objectiveOf`, posée
 * par `planBeam`), lue par le collatéral de ses amis (`BookEntities.collateralOf`), ses PV aux tours simulés (`BeamNext.nextState`) et les vols
 * de vie ennemis ; son terme de défense est nul (`BULB_WEIGHTS`). MESURÉE (archive v15 à v36, 4 399 tours de bulbe exposés, 280 combats ; coups
 * reçus jusqu'à son tour suivant, morts comprises, au plus ses PV, sans le feu ami ni les ticks de ses anciens poisons) : moindres carrés 0,051
 * (0,045 à 0,066 hors de chaque version) ; erreur quadratique hors version 217 PV à 0,5, 68 à 0,051. Le danger somme le meilleur plan de chaque
 * ennemi contre lui ; l'ennemi en vise rarement un (touché 14 % des tours exposés, 0,39 du danger quand il l'est). Par contexte, par type de
 * bulbe ou par poireau vivant : pas mieux hors version, écartés. À 0,5, ses PV simulés tombaient presque à 0 après un tour exposé et achever
 * une invocation lui évitait ces morts imaginaires ; à 0,051, une mise à mort ne vaut plus pour lui que sa prime (`kill`) : ce qu'elle ôte au
 * reste de l'équipe n'est pas compté (fiche 184 : 55451518 T25, 55451566 T24 et T11, écarts de 1,2 à 4,9 points).
 */
export const BULB_LOSS_FRACTION = 0.051

/**
 * Poids du choix des plans : c'est la configuration d'une IA (`LeekProfile`, déclarée dans `Main/`). Chaque terme du
 * `TurnOutcome` reçoit son poids ; un poids négatif ou non fini est ramené à la valeur par défaut. Un profil les écrit par des niveaux nommés
 * (`WeightLevels.ts` : `SURVIVAL.kamikaze`, `ALLY_HEAL.prioritaire`…). Non calibrés en combat.
 */
export interface PlanWeights {
	/** Attaque : dégâts utiles infligés, hors des PV regagnés par le soin simulé qu'ils retirent (`TurnOutcome.regained`). */
	readonly attack: number
	/**
	 * Prime de mise à mort, en part de la base des cibles que le tour tue (`TurnOutcome.killed`, fiche 193) : un mort ne frappe plus et ne
	 * soigne plus les siens. Poireau ennemi qui n'est pas le dernier : prix d'un PV qu'il n'ôtera plus à mon équipe ou ne donnera plus à son camp.
	 */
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
	 * Survie : poids du coût d'un tour mortel (`deathCost` : chance mesurée d'y mourir × ce que vaut ma vie), retranché de son score ; aucun
	 * rang ne classe les tours mortels à part (fiche 129). 0 : kamikaze, la mort ne coûte rien, le score seul décide ; 1 : un poireau perd
	 * P × (1 000 + excès) par tour mortel (P de 0,37 à la limite à 0,79 à 5 fois, fiche 150) ; un bulbe perd ce qu'il vaut encore × sa chance
	 * d'en mourir, une fois par enchaînement (fiche 132).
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
}

/**
 * Chance de mourir avant mon prochain tour sur une case mortelle (fiche 150), selon x = borne de l'exposé / mes PV de fin de tour (x ≥ 1) :
 * P = u / (1 + u), u = (x / `half`)^`slope` (logistique de ln x). En dessous de 1 : 0 (la borne est le meilleur plan des ennemis ; sous mes PV,
 * il faut de la chance : 3 morts sur 68 tours entre 0,9 et 1, aucune sur 4 390 sous 0,9).
 */
export interface DeathCurve { readonly half: number; readonly slope: number }

/**
 * Poireau hors combat d'équipe, RECALÉE sur les combats de HQ du 15 au 18 décembre 2026 (810 combats, tours de nos poireaux où l'étape
 * choisie est mortelle ; mort lue dans `fight.json` avant sa décision suivante). L'ancienne courbe (demi 1,6, pente 1,14, mesurée sur J6 à
 * J9.2) annonçait 504 morts pour 186 réelles en solo et en éleveur (2 207 tours) : chance annoncée 0,14 pour 3 % de morts, 0,44 pour 37 %.
 * Recalage logistique de la chance annoncée (logit réel = −0,93 + 1,44 × logit annoncé), validé d'une moitié des combats sur l'autre (log-
 * vraisemblance −292 contre −349, et −191 contre −287), puis reporté sur la courbe : pente 1,14 × 1,44, demi 1,6 × e^(0,93 / 1,64). Une chance
 * sur deux à 2,8 fois mes PV.
 */
export const LEEK_DEATH: DeathCurve = { half: 2.82, slope: 1.64 }

/**
 * Poireau en combat d'équipe ou en guerre (`isTeamFight`), même recalage sur les mêmes combats (422 tours mortels choisis, 44 morts pour 153
 * annoncées) : logit réel = −2,03 + 1,38 × logit annoncé (log-vraisemblance −88,6 contre −176,9), soit pente 1,58 et demi 5,8. L'ennemi y
 * partage ses tirs entre six poireaux : une chance sur deux à 5,8 fois mes PV.
 */
export const LEEK_DEATH_TEAM: DeathCurve = { half: 5.8, slope: 1.58 }

/**
 * Poireau en combat d'équipe ou en guerre sur une case où aucun poireau allié vivant ne se tient à moins de `ISOLATION_DISTANCE` cases (ni
 * bulbe ni tourelle ; seul vivant compris) : l'ennemi n'a que moi à frapper, la courbe d'équipe le sous-estime. Mesure sur les combats
 * d'équipe de HQ du 17 décembre 2026 au 1er janvier 2027 (tours de nos poireaux où l'étape choisie est mortelle, mort lue avant la décision
 * suivante, distance à l'allié le plus proche en fin de tour) : à 10 cases ou plus, 30 morts pour 19,6 annoncées sur 116 tours (courbe solo :
 * 40,4) ; en deçà, la courbe d'équipe tient (122 morts pour 113,7). Demi refaite au maximum de vraisemblance à pente gardée : 3,9, apprise sur
 * la moitié des combats et meilleure sur l'autre moitié dans les deux sens (log-vraisemblance −27,1 contre −28,5, et −39,5 contre −41,6).
 */
export const LEEK_DEATH_ISOLATED: DeathCurve = { half: 3.9, slope: 1.58 }

/** Distance (cases, à vol d'oiseau) à partir de laquelle un poireau sans allié plus proche est isolé (`LEEK_DEATH_ISOLATED`). */
export const ISOLATION_DISTANCE = 10

/**
 * Cohésion (combat d'équipe, guerre et combat d'éleveur, `BeamEnv.group`) : la marche mène aussi vers les cases à `COHESION_RADIUS` cases au plus du
 * poireau allié le plus proche de niveau au moins égal au mien (le plus proche de tous si je suis le plus fort). Cette zone vaut
 * `COHESION_SHARE` de la meilleure des autres zones de la marche : un pas vers le groupe compte pour cette part d'un pas vers le meilleur tir.
 * Demande de Kassbi (1er janvier 2027) : rester relativement groupés, pour que les petits restent à portée de soutien des gros.
 */
export const COHESION_RADIUS = 6
export const COHESION_SHARE = 0.5

/**
 * Bulbe, même archive (tours de nos bulbes, morts avec leur invocateur exclues) : 270 morts sur 1 866 tours mortels (0,145) ; 0,06 à la
 * limite, 0,10 à 2, 0,21 à 5 fois ses PV (avant, fiche 132 : 0,24 partout, J5.1 et J5.2). Remesurée (fiche 179, v29 à v36, plans choisis
 * rejoués, 2 535 tours mortels, 235 morts ; Σ chances / morts 1,39) : refaite au maximum de vraisemblance (demi 70,7, pente 0,70 ; 1,09), son
 * Brier hors version n'est pas meilleur (+0,0015, intervalle [−0,0014 ; +0,0052]), par type non plus : gardée.
 */
export const BULB_DEATH: DeathCurve = { half: 21.5, slope: 0.92 }

/** Chance de mourir sur une case de rapport `ratio` (borne / PV, `DeathCurve`) : 0 sous 1 ; 1 à l'infini (mes tirs me tuent). */
export function deathChance(ratio: number, curve: DeathCurve): number {
	if (ratio === Number.POSITIVE_INFINITY) return 1
	if (!(ratio >= 1)) return 0
	const odds = Math.pow(ratio / curve.half, curve.slope)
	return odds / (1 + odds)
}

/**
 * Coût d'un tour mortel (exposition de la case finale ≥ ma limite létale), retranché de son score par le faisceau (`BeamStep.stepOf`) et par
 * le tour simulé d'un bulbe (`playSimBulb`), même règle : poids de survie de l'objectif × `chance` d'y mourir (`deathChance`, fiche 150 :
 * `LEEK_DEATH` pour un poireau, `BULB_DEATH` pour un bulbe) × ce que vaut ma vie. Avec `life` (un bulbe, fiche 132) : sa valeur `value` ; sans
 * (un poireau) : `LETHAL_PENALTY` + `excess` (ce que l'exposition dépasse la limite : entre deux tours mortels, le moins exposé coûte moins).
 * Poids absent, négatif ou non fini : 1.
 */
export function deathCost(objective: BookObjective, excess: number, chance: number, life?: LifeValue): number {
	const survival = objective.survival
	const weight = survival === undefined || !Number.isFinite(survival) || survival < 0 ? 1 : survival
	return weight * chance * (life === undefined ? LETHAL_PENALTY + excess : Math.max(0, life.value))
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
 * 132) : un tour mortel coûte ce que le bulbe vaut encore × sa chance d'en mourir (`deathCost`), un soin ou une protéine sur l'allié le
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
 * fraction apprise (`expectedLoss`, `TurnOutcome.rate` absente), `DAMAGE_TAKEN_FRACTION` par défaut (un bulbe : `BULB_LOSS_FRACTION`, fiche 179).
 * `order` (fiche 308) : le crédit de l'action demandée (`TurnOutcome.ordered`) compte au poids de son terme × le facteur de l'ordre (une fois dans
 * son terme, (facteur − 1) fois en plus ; protection : déjà en points, poids 1) ; absent : aucun.
 * `lead` (`BookLead.leadScale`, entre 0 et 1) : facteur du prix de la perte attendue quand je suis en avance ; absent ou hors bornes : 1.
 */
export function objectiveOf(weights: PlanWeights, name?: string, fraction: number = DAMAGE_TAKEN_FRACTION, order?: OrderWeight, lead = 1): BookObjective {
	const w = weights
	// Avance (`BookLead.ts`) : prix d'un PV de la perte attendue seulement ; une perte sûre (`sureLoss` : mes tirs sur moi, poison posé) garde `defense`.
	const guard = w.defense * (Number.isFinite(lead) && lead >= 0 && lead < 1 ? lead : 1)
	// Terme de défense : w.defense × expectedLoss(exposition, fraction de la case), écrit en ligne (aucun appel par note) ; sans fraction de
	// la case, prix et fraction de l'objectif sont multipliés une fois. Perte attendue au-delà de mes PV : w.defense × mes PV (`lossCap`).
	const price = guard * fraction
	const factor = order === undefined || !Number.isFinite(order.factor) || order.factor < 0 ? 1 : order.factor
	const ordered = order === undefined ? 0
		: (factor - 1) * (order.kind === "heal" ? w.allyHeal : order.kind === "boost" ? w.allyBoost : order.kind === "protect" ? 1 : w.attack)
	return {
		name: name ?? `weights attack ${w.attack}, kill ${w.kill}, defense ${w.defense}, shield ${w.shield}, selfHeal ${w.selfHeal}, ` +
			`allyHeal ${w.allyHeal}, allyBoost ${w.allyBoost}, progress ${w.progress}, survival ${w.survival}${guard === w.defense ? "" : `, lead x${lead}`}`,
		survival: w.survival,
		expectedLoss: (exposed, rate) => (rate ?? fraction) * exposed,
		// Part tenue (`share`, fiche 174) : × 1 exact sans elle, le score reste celui d'avant au bit près.
		score: (o) => w.attack * (o.share ?? 1) * (o.damage - (o.regained ?? 0)) + w.selfHeal * o.heal + w.allyHeal * (o.allyHeal ?? 0) + w.allyBoost * (o.allyBoost ?? 0) +
			(o.allyGuard ?? 0) + w.shield * o.shield -
			(o.lossCap !== undefined ? guard * o.lossCap : (o.rate === undefined ? price : guard * o.rate) * o.exposed) + (o.kills ? w.kill * (o.share ?? 1) * (o.killed ?? o.damage) : 0) +
			(o.spared === undefined ? 0 : (o.share ?? 1) * o.spared) +
			w.progress * (o.damage > 0 ? o.progress - (o.shotProgress ?? o.progress) : o.progress) +
			ordered * (o.ordered ?? 0),
		sureLoss: (self) => w.defense * self,
		dealt: (damage) => w.attack * damage
	}
}

/** Jeux de poids nommés (tests, essais) ; le profil de Kassbi est `damage` (`DEFAULT_PLAN_WEIGHTS`). */
export const OBJECTIVES: Readonly<Record<"damage" | "heal" | "support" | "survival", BookObjective>> = {
	damage: objectiveOf(DEFAULT_PLAN_WEIGHTS, "damage"),
	heal: objectiveOf({ attack: 0.2, kill: 0.2, defense: 1, shield: 0.3, selfHeal: 1, allyHeal: 1, allyBoost: 0.2, progress: 0.2, survival: 1 }, "heal"),
	support: objectiveOf({ attack: 0.3, kill: 0.2, defense: 1, shield: 0.6, selfHeal: 0.6, allyHeal: 0.6, allyBoost: 0.6, progress: 0.2, survival: 1 }, "support"),
	survival: objectiveOf({ attack: 0.2, kill: 0.5, defense: 4, shield: 0.5, selfHeal: 1, allyHeal: 1, allyBoost: 0.2, progress: 0, survival: 1 }, "survival")
}
