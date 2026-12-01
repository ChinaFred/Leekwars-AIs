// @version:5.8
// file version: 7
import { featuresOf } from "./ShotPlan.js"

/** Nombre maximal de tours adverses conservés par ennemi (mémoire bornée). */
export const MAX_TURN_LOG = 8

/** Tours les plus récents pris en compte pour juger la posture (journal seul depuis la fiche 214 : aucune décision ne la lit). */
export const STANCE_WINDOW = 5

/**
 * Derniers tours observés dont l'avance nette moyenne fait avancer l'ennemi aux tours simulés (`EnemyStanceReport.advance`, fiche 214).
 * Mesuré sur l'archive (620 combats, 8 359 tours adverses hors contact vus par Kassbi) : erreur moyenne sur sa distance après son tour
 * 1,36 case, contre 1,58 pour l'ancienne règle (tous ses PM s'il s'est rapproché à son dernier tour, sinon rien) ; fenêtres de 1 à 8 tours :
 * 1,34 (4 tours) à 1,42 (1 tour).
 */
export const ADVANCE_WINDOW = 2

/**
 * A priori de la part des tours où un ennemi que je presse garde sa distance (fiche 217) : je me suis approché de lui pendant mon tour et je le
 * finis à sa portée, et il s'éloigne de ma case finale à son tour (`EnemyTurnRecord.fled`). Mesuré sur l'archive (655 combats, tours de Kassbi hors contact,
 * portée : PM + portée max de ses items offensifs) : 873 fois sur 2 292 (38,1 %), poireaux 37,4 % (2 088), invocations 45,6 % (204) ; sans
 * pression, un poireau s'éloigne 13,7 % du temps (5 778 tours), 11,4 % si je m'approche hors de sa portée, 16,9 % à sa portée sans approche.
 */
export const KEEP_DISTANCE_PRIOR = 0.381

/**
 * Poids de l'a priori, en tours pressés observés (`keepDistanceRate`). Mesuré sur la même archive, chaque événement prédit par les précédents
 * du même ennemi dans le combat et chaque version jugée avec l'a priori relevé sur les autres : log-vraisemblance moyenne −0,623 pour 3 (2 à
 * 5 : à 0,003 près), contre −0,666 pour l'a priori seul et −1,12 pour sa part observée seule.
 */
export const KEEP_DISTANCE_WEIGHT = 3

/**
 * Chance qu'un ennemi garde sa distance quand je le presse (fiche 217, lue par le livre : `BookOptions.keepOf`) : ses tours pressés où il s'est
 * éloigné (`kept`) sur ses tours pressés (`pressed`), avec l'a priori `KEEP_DISTANCE_PRIOR` compté pour `KEEP_DISTANCE_WEIGHT` tours.
 */
export function keepDistanceRate(pressed: number, kept: number): number {
	return (kept + KEEP_DISTANCE_PRIOR * KEEP_DISTANCE_WEIGHT) / (pressed + KEEP_DISTANCE_WEIGHT)
}

/** Nombre minimal de tours observés avant de conclure autre chose que « unknown ». */
export const MIN_TURNS_FOR_STANCE = 2

/** Écart (agressif − défensif) / total à partir duquel la posture est tranchée ; non calibré. */
export const STANCE_MARGIN = 0.34

/** Cellule réduite à ses coordonnées (les objets `Cell` du jeu ne sont pas conservés). */
export interface CellXY {
	x: number
	y: number
}

/** Photographie d'un ennemi à la fin de MON tour : référence pour mesurer ce qu'il fait à son tour. */
export interface EnemyAfterMyTurn {
	turn: number
	cell: CellXY
	life: number
	/** Ma case à la fin de mon tour (distance mesurée avant/après son déplacement). */
	myCell: CellXY
	/**
	 * Mon tour l'a pressé (fiche 217) : je me suis approché de lui (distance à sa case plus courte qu'au début de mon tour) et je finis à sa
	 * portée (sa part de la carte de danger du tour sur ma case finale). Absent : non.
	 */
	pressed?: boolean
}

/** Ce qu'un ennemi a fait entre la fin de mon tour `turn - 1` et le début de mon tour `turn`. */
export interface EnemyTurnRecord {
	turn: number
	/** Distance (4-connexité) à ma case de fin de tour : après son tour moins avant ; > 0 = il s'est éloigné. */
	distanceDelta: number
	fled: boolean
	approached: boolean
	/** Dégâts qu'il m'a infligés avec cause attribuable (0 si aucun ou ambigu avec plusieurs ennemis). */
	damage: number
	/** Il a frappé : dégâts attribués ou usage détecté d'un item à dégâts. */
	attacked: boolean
	/** PV regagnés à son tour (écart de PV depuis la fin de mon tour, si positif). */
	healedLife: number
	/** Il s'est soigné : PV regagnés ou usage détecté d'un item de soin. */
	healed: boolean
	/** Usage détecté d'un item d'armure (bouclier absolu ou relatif). */
	shielded: boolean
}

export type EnemyStance = "unknown" | "aggressive" | "defensive" | "mixed"

export interface EnemyStanceReport {
	stance: EnemyStance
	/** Tours adverses pris en compte. */
	turns: number
	/** Points défensifs : tours de fuite + de soin + d'armure. */
	fled: number
	healed: number
	shielded: number
	/** Points agressifs : tours de frappe + d'approche. */
	attacked: number
	approached: number
	/** (agressif − défensif) / total, dans [−1 ; 1] ; 0 sans point. */
	score: number
	/**
	 * Avance nette moyenne sur ses `ADVANCE_WINDOW` derniers tours observés : cases dont il s'est rapproché de ma case de fin de tour
	 * (−`distanceDelta`), négative s'il s'est éloigné ; null sans observation. Le faisceau le fait avancer d'autant à chaque tour simulé
	 * (`BookEnemyModel.advanceSteps`).
	 */
	advance: number | null
}

type FeatureHolder = { readonly features: readonly { readonly type: number }[] }

export function manhattan(a: CellXY, b: CellXY): number {
	return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

function hasFeature(item: FeatureHolder, types: readonly number[]): boolean {
	return featuresOf(item).some((feature) => types.includes(feature.type))
}

/**
 * Décrit le tour d'un ennemi à partir de la photographie de fin de mon tour, de son état au début du suivant, des
 * usages d'items détectés et des dégâts qu'il m'a infligés (déjà filtrés : 0 si non attribuables). Fonction pure
 * (les constantes `Effect` sont lues à l'appel).
 */
export function describeEnemyTurn(
	turn: number,
	before: EnemyAfterMyTurn,
	now: { cell: CellXY, life: number },
	uses: readonly FeatureHolder[],
	damage: number
): EnemyTurnRecord {
	const distanceDelta = manhattan(now.cell, before.myCell) - manhattan(before.cell, before.myCell)
	const healedLife = Math.max(0, now.life - before.life)
	const attackKinds = [Effect.DAMAGE, Effect.POISON]
	const healKinds = [Effect.HEAL]
	const shieldKinds = [Effect.ABSOLUTE_SHIELD, Effect.RELATIVE_SHIELD]
	return {
		turn,
		distanceDelta,
		fled: distanceDelta >= 1,
		approached: distanceDelta <= -1,
		damage,
		attacked: damage > 0 || uses.some((item) => hasFeature(item, attackKinds)),
		healedLife,
		healed: healedLife > 0 || uses.some((item) => hasFeature(item, healKinds)),
		shielded: uses.some((item) => hasFeature(item, shieldKinds))
	}
}

/**
 * Posture d'un ennemi sur ses `STANCE_WINDOW` derniers tours : points défensifs (fuite, soin, armure) contre points
 * agressifs (frappe, approche), un point par type et par tour. « unknown » avant `MIN_TURNS_FOR_STANCE` tours ou
 * sans aucun point ; « mixed » quand l'écart relatif reste sous `STANCE_MARGIN`.
 */
export function assessStance(records: readonly EnemyTurnRecord[]): EnemyStanceReport {
	const recent = records.slice(-STANCE_WINDOW)
	const count = (pick: (record: EnemyTurnRecord) => boolean): number => recent.filter(pick).length
	const fled = count((record) => record.fled)
	const healed = count((record) => record.healed)
	const shielded = count((record) => record.shielded)
	const attacked = count((record) => record.attacked)
	const approached = count((record) => record.approached)
	const defensive = fled + healed + shielded
	const aggressive = attacked + approached
	const total = defensive + aggressive
	const score = total === 0 ? 0 : (aggressive - defensive) / total
	let stance: EnemyStance = "mixed"
	if (recent.length < MIN_TURNS_FOR_STANCE || total === 0) {
		stance = "unknown"
	} else if (score >= STANCE_MARGIN) {
		stance = "aggressive"
	} else if (score <= -STANCE_MARGIN) {
		stance = "defensive"
	}
	const moves = records.slice(-ADVANCE_WINDOW)
	const advance = moves.length === 0 ? null : moves.reduce((sum, record) => sum - record.distanceDelta, 0) / moves.length
	return { stance, turns: recent.length, fled, healed, shielded, attacked, approached, score, advance }
}
