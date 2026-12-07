// @version:5.8
// file version: 8
import { type Care, type CareBase, type CareStats, careAt } from "../Context/ItemCare.js"
import type { ShotHit } from "../Context/ShotPlan.js"
import type { ThreatMap } from "../Context/ThreatMap.js"
import type { ThreatCell } from "../Context/ThreatTypes.js"
import type { ShieldBuff } from "./BookCatalog.js"
import { BULB_DEATH, DAMAGE_TAKEN_FRACTION, type BookObjective, type LifeValue, type TurnOutcome, deathChance, deathCost } from "./BookObjective.js"
import { BULB_SURVIVAL } from "./BookSummonValue.js"
import { BEAM_DEPTH, laterWeight } from "./BeamTypes.js"

/**
 * Protection d'un allié (fiche 146, décision de l'éleveur du 1er décembre 2026, question 26) : un bouclier (absolu, relatif, bruts compris) ou
 * un gain de vie max lancé sur un poireau allié ou sur un bulbe de mon camp est une option notée par le score, sans seuil. Une seule règle pour
 * les tours du faisceau (`BeamGuard.ts`, fiche 318) et l'objectif d'un suiveur (`BulbObjectives.ts`) :
 * - danger de sa case (`GuardDanger`) : carte de l'entité qui planifie, à la case connue la plus proche de la sienne (hypothèse : la même règle
 *   que le danger d'un bulbe simulé, `BulbScene.danger`), parts des ennemis seules (le danger forfaitaire d'un coffre n'est pas un coup) ;
 * - poireau : la perte attendue qu'elle lui évite (exposition coup par coup sous ses boucliers et les miens, moteur `EffectDamage` : le relatif
 *   puis l'absolu retirés de CHAQUE coup, jamais consommés ; à la fraction apprise de sa case, fiche 116, sinon celle d'un poireau,
 *   `DAMAGE_TAKEN_FRACTION`, jamais celle d'un bulbe lanceur, fiche 179 ; au plus ses PV par phase, fiche 131),
 *   sommée sur les phases adverses que le bouclier couvre ; un gain de vie, les PV qu'il lui garde face au danger : min(vie gagnée, perte attendue
 *   des `BEAM_DEPTH` phases que le faisceau simule) ; le tout au poids du soin d'un allié (`allyHeal`) ;
 * - bulbe : sa seule valeur de survie (fiche 132, `deathCost` : ce qu'il vaut encore × sa chance d'en mourir, `BULB_DEATH`, au poids de survie de mon
 *   objectif) sur chaque phase qu'elle rend sûre (borne de l'exposition sous ses boucliers sous sa vie, comme la létalité de mon tour), pesée par
 *   la chance qu'il vive encore (fiche 132) ;
 * - durée : un effet que je lance perd un tour au début de MON tour, il couvre les `turns` phases qui suivent ; ses boucliers actifs (`shields`)
 *   tombent à leur durée ; relance (moteur `Effect.createEffect`) : non cumulable, le nouveau bouclier remplace celui de la même puce ; non
 *   remplaçable (`locked`), il n'est pas posé tant que l'ancien dure ; la vie max ne tombe pas ;
 * - lanceur bulbe : ses boucliers tombent à sa mort (`Entity.die`), chaque phase pesée par sa survie (`BULB_SURVIVAL`), comme ses boosts.
 * - danger de chaque phase (fiche 320) : la 1re au danger du tour du lancer, chacune des suivantes au danger de son propre tour quand l'appelant
 *   le lit (`later` : faisceau, `BeamGuard.ts`), au-delà de sa dernière lecture le danger de celle-ci ; sans lecture (objectif d'un
 *   suiveur, carte du tour seule), le danger du lancer à chaque phase.
 * - poids de chaque phase (fiche 321) : lancée au tour `k` du faisceau, la phase t compte au poids de son tour relatif à celui du lancer
 *   (`laterWeight(k, t − 1)`, la règle de l'invocation) : un même tour couvert pèse pareil, la protection posée maintenant ou plus tard ; la vie max
 *   au poids de la phase qui entame ses PV. Avant : chaque phase à 1, poser en avance (1re phase sans danger) valait plus que poser au tour de la
 *   menace. Objectif d'un suiveur (hors faisceau) : sans poids.
 * Hypothèse : l'allié reste sur sa case.
 * Part servie (fiche 153, `GuardFacts.served`) : la perte évitée par les boucliers d'un poireau est multipliée par la part apprise de ses gardes
 * (`AidShare.aidServed`, a priori mesuré 0,386 : il n'est pas touché à chaque phase couverte) ; la vie max gagnée et la valeur de survie d'un
 * bulbe ne le sont pas (non mesurées).
 */

/** Ce qu'une protection lit de l'allié au tour réel (une lecture par recherche). */
export interface GuardFacts {
	readonly life: number
	/** Ses boucliers actifs (`BookCatalog.shieldBuffsOf` : bruts compris, vulnérabilités négatives, tours restants, puce qui les a posés). */
	readonly shields: readonly ShieldBuff[]
	/**
	 * Bulbe : ce que vaut sa vie en points de l'objectif du lanceur (fiche 132, `BookEntities.bulbLifeOf`), lu à la première phase qui lui est
	 * mortelle (mémoïsé par l'appelant) ; poireau : absent.
	 */
	readonly death?: () => LifeValue
	/** Poireau : part servie de ses gardes (fiche 153, `AidShare.aidServed`) ; absente : 1. */
	readonly served?: number
}

/** Danger de la case de l'allié, lu sur la carte de l'entité qui planifie. */
export interface GuardDanger {
	/** Somme des parts des ennemis (sans le danger forfaitaire d'un coffre). */
	readonly danger: number
	/** Exposition coup par coup sous les boucliers (`absolute`, `relative` plafonné à 100) ; parts sans coups connus : la borne d'une déduction. */
	exposure(absolute: number, relative: number): number
	/** Fraction de la perte attendue (fiche 116) ; undefined : celle d'un poireau (`DAMAGE_TAKEN_FRACTION`, fiche 179). */
	readonly rate: number | undefined
}

/** Puce de protection : sa lecture de BASE sur l'allié (`BookCatalog.guardCareOf`) et ses règles de relance (`AidReach.relaunch`). */
export interface GuardItem { readonly chip: Chip; readonly care: CareBase; readonly stacks: boolean; readonly locked: boolean }

const NOTHING: TurnOutcome = { damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }

/**
 * Boucliers d'un allié après ma protection `care` (lue aux statistiques du lancer) de la puce `item`, posée comme le moteur (`Effect.createEffect`) :
 * non cumulable (`stacks` faux), elle remplace celle de la même puce ; non remplaçable (`locked`), rien tant que l'ancienne dure ; sans bouclier
 * ni durée, rien. Bulbe simulé (`BeamSummon.guardedBulb`) et cible d'un tour simulé (fiche 318, `BeamAllyAids.aidTargetsAfter`).
 */
export function posedShields(kept: readonly ShieldBuff[], care: Care, item: number, stacks: boolean, locked: boolean): readonly ShieldBuff[] {
	const posed = kept.some((shield) => shield.item === item && shield.turns > 0)
	if (!(care.turns > 0 && (care.absolute !== 0 || care.relative !== 0)) || (locked && posed)) return kept
	return [...(posed && !stacks ? kept.filter((shield) => shield.item !== item) : kept), { absolute: care.absolute, relative: care.relative, turns: care.turns, item }]
}

/** Borne d'une déduction : le danger moins min(danger, absolu + danger × relatif / 100), sûre tant que le plan ennemi ne change pas sous le bouclier. */
export function boundExposure(danger: number, absolute: number, relative: number): number {
	return danger - Math.min(danger, absolute + danger * relative / 100)
}

/**
 * `total` plus l'exposition des coups `hits` sous les boucliers (moteur `EffectDamage`) : Σ coups × max(0, valeur × (1 − (relatif − vulnérabilité
 * posée par le coup) / 100) − (absolu − vulnérabilité absolue)) ; un coup non bouclié (poison) passe en entier. Mes boucliers (`BeamFacts.shieldedExposure`)
 * et ceux d'un allié (`partsExposure`), même ordre de calcul.
 */
export function addHitsExposure(total: number, hits: readonly ShotHit[], absolute: number, relative: number): number {
	for (const hit of hits) {
		total += hit.count * (!hit.shielded ? hit.amount
			: Math.max(0, hit.amount * (1 - (relative - (hit.relative ?? 0)) / 100) - (absolute - (hit.absolute ?? 0))))
	}
	return total
}

/**
 * Exposition de `danger` dont les coups connus valent `known` de danger et `exposed` sous les boucliers : le reste (coffres, coups inconnus)
 * garde la borne ; sous des boucliers positifs, jamais plus que le danger (une vulnérabilité l'augmente).
 */
export function feltExposure(exposed: number, known: number, danger: number, absolute: number, relative: number): number {
	const felt = exposed + boundExposure(Math.max(0, danger - known), absolute, relative)
	return absolute >= 0 && relative >= 0 ? Math.min(danger, felt) : felt
}

/** Exposition coup par coup des parts `parts` (danger `danger`) sous les boucliers ; null sans coups connus (la borne s'applique alors). */
export function partsExposure(
	parts: ReadonlyArray<{ readonly damage: number; readonly hits?: readonly ShotHit[] }>, danger: number, absolute: number, relative: number
): number | null {
	let known = 0
	let exposed = 0
	for (const part of parts) {
		if (part.hits === undefined) continue
		known += part.damage
		exposed = addHitsExposure(exposed, part.hits, absolute, relative)
	}
	return known === 0 ? null : feltExposure(exposed, known, danger, absolute, relative)
}

/**
 * Danger d'une case lu sur des parts d'ennemis (`parts` : la case connue la plus proche de celle de l'allié) : leur somme, l'exposition coup par
 * coup (`partsExposure`, sinon la borne) et la fraction apprise `rate` (undefined : celle d'un poireau).
 */
export function guardDangerOf(
	parts: ReadonlyArray<{ readonly damage: number; readonly hits?: readonly ShotHit[] }>, rate: number | undefined
): GuardDanger {
	let danger = 0
	for (const part of parts) danger += part.damage
	return { danger, rate, exposure: (absolute, relative) => partsExposure(parts, danger, absolute, relative) ?? boundExposure(danger, absolute, relative) }
}

/**
 * Danger de la case `cell` sur la carte `threat` (fiche 146, objectif d'un suiveur) : sa case connue la plus proche, lue par `entryGuardDanger` ;
 * null si la carte est vide.
 */
export function mapGuardDanger(threat: ThreatMap, cell: Cell, rateOf?: (enemyId: number) => number): GuardDanger | null {
	let entry = threat.entryAt(cell)
	if (entry === null) {
		const x = cell.x
		const y = cell.y
		let best = Number.POSITIVE_INFINITY
		for (const known of threat.entries()) {
			const distance = Math.abs(known.cell.x - x) + Math.abs(known.cell.y - y)
			if (distance < best) { best = distance; entry = known }
		}
	}
	return entry === null ? null : entryGuardDanger(entry, rateOf)
}

/**
 * Danger d'une case connue de la carte (`entry`) : parts des ennemis, fraction apprise des ennemis (`rateOf`) pondérée par leur part, comme celle
 * du livre (`BookPlanner.ts`, `rateOfEntry`) ; sans `rateOf`, celle d'un poireau. Lu aussi par la sortie du chef (fiche 317, `ChiefExit.ts`).
 */
export function entryGuardDanger(entry: ThreatCell, rateOf?: (enemyId: number) => number): GuardDanger {
	let total = 0
	let weighted = 0
	if (rateOf !== undefined) for (const part of entry.breakdown) { total += part.damage; weighted += part.damage * rateOf(part.enemyId) }
	return guardDangerOf(entry.breakdown, total > 0 ? weighted / total : undefined)
}

/** Aucune lecture des phases suivantes : chaque phase au danger du lancer. */
const NO_LATER: readonly GuardDanger[] = []

/**
 * Valeur, en points de l'objectif du lanceur `objective`, de la protection `item` lancée sur l'allié `facts` dont la case a le danger `danger` à la
 * phase qui suit le lancer et `later` aux phases suivantes (`later[0]` : la 2e ; fiche 320), aux statistiques `stats` du lanceur (résistance des
 * boucliers, sagesse de la vie max, critique espéré : `ItemCare.careAt`). `at` : tour du faisceau du lancer (fiche 321), chaque phase t à son poids
 * relatif (`laterWeight(at, t − 1)`) ; absent (objectif d'un suiveur) : 1. Règle : en tête du fichier. 0 sans danger à aucune phase.
 */
export function guardCredit(
	item: GuardItem, facts: GuardFacts, danger: GuardDanger, stats: CareStats, objective: BookObjective, casterBulb: boolean,
	later: readonly GuardDanger[] = NO_LATER, at?: number
): number {
	if (!(danger.danger > 0) && !later.some((next) => next.danger > 0)) return 0
	const care = careAt(item.care, stats)
	const posed = facts.shields.some((shield) => shield.item === item.chip.id && shield.turns > 0)
	const shields = (care.absolute !== 0 || care.relative !== 0) && !(item.locked && posed) ? care.turns : 0
	const replaced = posed && !item.stacks && shields > 0
	const vitality = care.vitality
	const phases = Math.max(shields, vitality > 0 ? BEAM_DEPTH : 0)
	const death = facts.death
	let life: LifeValue | null = null
	let avoided = 0
	// Vie max : PV gagnés pas encore entamés, et ceux que les phases entament, chacune à son poids (sans escompte : min(gain, pertes des phases)).
	let unspent = vitality
	let spent = 0
	let alive = 1
	for (let t = 1; t <= phases; t++) {
		const survival = casterBulb ? BULB_SURVIVAL[Math.min(t - 1, BULB_SURVIVAL.length - 1)]! : 1
		const weight = at === undefined ? 1 : laterWeight(at, t - 1)
		const phase = t === 1 || later.length === 0 ? danger : later[Math.min(t - 2, later.length - 1)]!
		let absolute = 0
		let relative = 0
		let same = 0
		let sameRelative = 0
		for (const shield of facts.shields) {
			if (shield.turns < t) continue
			absolute += shield.absolute
			relative += shield.relative
			if (shield.item === item.chip.id) { same += shield.absolute; sameRelative += shield.relative }
		}
		const covered = t <= shields
		const guardedAbsolute = covered ? absolute - (replaced ? same : 0) + care.absolute : absolute
		const guardedRelative = covered ? relative - (replaced ? sameRelative : 0) + care.relative : relative
		if (death === undefined) {
			// Perte d'un POIREAU allié : sa fraction, pas celle de l'objectif du lanceur (un bulbe a la sienne, `BULB_LOSS_FRACTION`, fiche 179).
			const rate = phase.rate ?? DAMAGE_TAKEN_FRACTION
			const bare = Math.min(facts.life, objective.expectedLoss(phase.exposure(absolute, Math.min(100, relative)), rate))
			const kept = covered ? Math.min(facts.life, objective.expectedLoss(phase.exposure(guardedAbsolute, Math.min(100, guardedRelative)), rate)) : bare
			avoided += weight * survival * (bare - kept)
			if (unspent > 0) {
				const used = Math.min(unspent, kept)
				unspent -= used
				spent += weight * used
			}
			continue
		}
		const bare = boundExposure(phase.danger, absolute, Math.min(100, relative))
		if (bare < facts.life) continue
		// Phase mortelle sans la protection : sûre par la vie gagnée seule (elle ne tombe pas), ou par ses boucliers (tant que le lanceur vit).
		const byLife = vitality > 0 && bare < facts.life + vitality
		const byShield = covered && boundExposure(phase.danger, guardedAbsolute, Math.min(100, guardedRelative)) < facts.life + vitality
		life ??= death()
		// Chance mesurée qu'il en meure (fiche 150), sur sa borne sans la protection.
		const chance = deathChance(bare / facts.life, BULB_DEATH)
		avoided += weight * alive * deathCost(objective, 0, chance, life) * (byLife ? 1 : byShield ? survival : 0)
		alive *= 1 - chance
	}
	if (death !== undefined) return avoided
	const kept = avoided * (facts.served ?? 1) + spent
	return kept > 0 ? objective.score({ ...NOTHING, allyHeal: kept }) : 0
}
