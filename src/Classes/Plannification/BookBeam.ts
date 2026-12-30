// @version:5.8
// file version: 120
import { logSearchCut } from "../../Toolbox/Logger.js"
import { BookCut } from "./BookBudget.js"
import { logGuard, timeGuardCeiling } from "./ExecutionBudget.js"
import { FIGHT_ONGOING, SUMMON_HORIZON, type SummonFacts, bulbWorthOf, livingBulbOf, summonValue } from "./BookSummonValue.js"
import {
	BEAM_DEPTH, BEAM_WIDTH, type BeamLevel, type BeamMeter, type BeamNode, type BeamResult, FLEE_NO_SHOT_WEIGHT, NODE_COST_MARGIN,
	type SimState, type SummonCredit, TURN_WEIGHTS, type TurnStep
} from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { NO_DEAD, eatenOf } from "./BeamFacts.js"
import { contactOf, nearestIdx, pebblesOf } from "./BeamSummon.js"
import { bulbContactOf } from "./BulbContact.js"
import { betterPlayedStep, betterStep, finished, scoutOf, selectNodes, selectTop } from "./BeamRank.js"
import { releaseGroupOf } from "./BeamRelease.js"
import { supportGroupOf } from "./BookSupportBulbs.js"
import { expandTurn } from "./BeamExpand.js"
import { NO_DELTA, nextState, stepReader } from "./BeamNext.js"
import { keptFor, keptScore } from "./BeamKeep.js"
import { carriedExits, carryExits, exitReadOps } from "./BeamRetreatExit.js"
import { boostVariants } from "./BeamVariants.js"

/**
 * Faisceau multi-tours sur la table de combos. Un nœud = un état simulé minimal (ma case, mes PV, mes PT, cooldowns,
 * boosts actifs, ennemis : case et PV, mes bulbes) et le chemin qui y mène. Chaque tour : tous les couples (case atteignable, cible,
 * variante de boost) sont lus dans la table, plus, quand le tir
 * achève sa cible sans gagner, une suite sur chaque autre ennemi (`FollowUp`, « achever puis entamer ») ; les `REFINE_KEEP` meilleurs
 * GROUPES d'actions (classés sur leur potentiel, danger mis à part) reçoivent une case finale de repli, un soin/bouclier et une
 * invocation (`bestSummon`) ; puis les `BEAM_WIDTH` meilleurs enchaînements sont gardés, dédupliqués par clé, plus au tour 1 un
 * éclaireur d'approche (`scoutOf` : l'étape sans tir de plus grand progrès), que les tours 2 et 3 jugent. Seul le tour 1 du
 * meilleur est exécuté. Les étapes, la sélection et les états simulés sont dans les modules `Beam*.ts` ; ce module mène le faisceau
 * (`runBeam`) et crédite l'invocation des enfants.
 */

/** Aucune recharge lue : puces prêtes (`livingBulbOf`). */
const NO_COOLDOWNS: readonly number[] = []

/**
 * Le niveau suivant est toujours ouvert : un plan qui se juge sur un seul tour peut se payer au tour d'après (combat 55029810,
 * tour 2 : danger 249 sur 450 PV accepté à profondeur 1, tour 3 létal partout). Seuls `env.deepen === false` (tests, réglage) et le
 * budget (garde par parent de `runBeam`, plafonds du faisceau) le limitent encore ; le 3e tour aussi (plus de règle des 30 %).
 */
export function worthDeepening(env: BeamEnv, _beam: readonly BeamNode[]): boolean {
	return env.deepen !== false
}

/**
 * Fiche 175 : l'étape lance un soutien que son score crédite, chaque terme lu sur l'étape, sans seuil : soin crédité (`outcome.heal`, mes PV
 * manquants), danger évité par les boucliers qu'elle LANCE (`TurnStep.castShield`, pas `outcome.shield`, qui crédite aussi les boucliers déjà
 * actifs), soutien d'allié crédité (`allyHeal`, `allyBoost`, `allyGuard`), invocation de valeur (`summon.value.total`). Combat 55449964, tour 5 :
 * recul + vaccine à PV pleins (soin crédité 0) joué à −12,0, exempté d'une pénalité de 531,6.
 */
function creditsSupport(step: TurnStep): boolean {
	const outcome = step.outcome
	return outcome.heal > 0 || (step.castShield ?? 0) > 0 || (outcome.allyHeal ?? 0) > 0 || (outcome.allyBoost ?? 0) > 0 ||
		(outcome.allyGuard ?? 0) > 0 || (step.summon !== null && step.summon.value.total > 0)
}

/**
 * Boost de PT qui ne sert pas : l'étape dépense au plus les PT de l'état (`tpUsed` compte le boost, le combo, la suite, les soutiens et
 * l'invocation), donc les PT gagnés ce tour restent inutilisés ; un boost de PT d'un seul tour, sur moi (Adrénaline), ne fait alors que perdre sa recharge (combat 56819656, tour 2 : Adrénaline
 * lancée seule, 21 PT gardés). La même étape sans ce boost existe dans le puits ; celle-ci en est retirée, en place (si toutes le sont, rien).
 */
export function dropUnusedTpBoosts(sink: TurnStep[], tp: number): void {
	const unused = (step: TurnStep): boolean => step.tpGain > 0 && step.tpUsed <= tp &&
		step.boosts.every((boost) => boost.stat !== "tp" || (boost.turns <= 1 && boost.aimed === undefined))
	if (sink.every(unused)) return
	let kept = 0
	for (const step of sink) if (!unused(step)) sink[kept++] = step
	sink.length = kept
}

/**
 * Tour 1 : retranche `FLEE_NO_SHOT_WEIGHT` × (dégâts de la meilleure étape non létale qui tire) du score de chaque étape sans
 * dégâts, en recul (`retreat`), qui ne tue rien (fiche 160 : la mort d'un bulbe de soutien, sans dégâts crédités, est une action) et ne lance
 * aucun soutien que son score crédite (`creditsSupport`, fiche 175 : un soin, un bouclier, une aide d'allié ou une invocation crédités 0
 * laissent la pénalité entière). Sans étape non létale qui tire, la fuite est justifiée :
 * rien n'est changé. `floor` : dégâts du meilleur candidat non létal que le puits ne garde pas en étape (fiche 139, `expandTurn`).
 * Fiche 162 : la fuite ne paie le tempo perdu que si tirer valait mieux que rester sans tirer, c'est-à-dire si le meilleur score d'étape
 * d'un tir non létal du puits atteint celui de la meilleure étape sans tir qui ne recule pas (combat 55375825, tour 3 : tir à −114,0,
 * approche sans tir à −70,1, recul à l'abri à −8,0 pénalisé de 81,1 : l'approche, qui ne tire pas non plus, était jouée). Le plancher seul
 * (aucun tir non létal construit : score inconnu) ou aucune étape sans tir qui ne recule pas : la pénalité reste due.
 * Modifie `sink` en place (les diagnostics, qui lisent le même tableau, voient le score pénalisé).
 */
export function penalizeFleeNoShot(sink: TurnStep[], floor = 0): void {
	let lost = floor
	// Meilleurs scores d'étape du puits : tir non létal, et étape sans tir qui ne recule pas (aucune : -Infinity).
	let shot = -Infinity
	let stay = -Infinity
	for (const step of sink) {
		const damage = step.outcome.damage
		if (!step.lethal && damage > 0) {
			if (damage > lost) lost = damage
			if (step.score > shot) shot = step.score
		} else if (damage === 0 && !step.outcome.kills && !step.retreat && step.score > stay) stay = step.score
	}
	const penalty = FLEE_NO_SHOT_WEIGHT * lost
	if (penalty <= 0 || (shot > -Infinity && shot < stay)) return
	for (let i = 0; i < sink.length; i++) {
		const step = sink[i]!
		if (step.outcome.damage === 0 && !step.outcome.kills && step.retreat && !creditsSupport(step)) {
			sink[i] = { ...step, score: step.score - penalty, fleePenalty: penalty }
		}
	}
}

/**
 * Enfant de `node` par l'étape `step` du tour simulé `k` : état suivant (tour de mes bulbes compris) et score pondéré, l'étape comptée dans
 * les mondes où un ennemi que le tour joué a pressé garde sa distance (`keptScore`, fiche 217). Le crédit au-delà du
 * parent (`BeamNode.beyond`) est remplacé par ce tour simulé et par le crédit au-delà de ce tour : dégâts pondérés de `beyondDamage`
 * notés par mon objectif (dégâts seuls, linéaire). Ma vie a un prix (fiches 132 et 178) : ce tour (son coût de mort compris) et la correction
 * de mon invocation qu'il relit sont pesés par ma chance d'être encore en vie à son début (`SimState.alive` du parent), le crédit au-delà et la
 * prochaine invocation par celle de l'état suivant. Mon dernier tour du combat (fiche 156, `BeamEnv.end`) : l'étape
 * seule (son issue), sans mes bulbes, crédit au-delà, correction d'invocation ni prochaine invocation : le combat s'arrête.
 */
function childOf(env: BeamEnv, node: BeamNode, step: TurnStep, k: number, later: readonly number[]): BeamNode {
	// Mes bulbes jouent juste après moi : leurs dégâts de ce tour s'ajoutent au score de l'étape, au même poids.
	const after = nextState(env, node.state, step)
	const leaf = env.end?.last === k
	const alive = node.state.alive ?? 1
	const survives = after.state.alive ?? 1
	const beyond = !leaf && after.beyond > 0 ? survives * env.objective.score({
		damage: after.beyond, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0
	}) : 0
	const summoned = leaf ? { delta: 0, ...(node.summoned === undefined ? {} : { credit: node.summoned }) } : summonCredit(env, node, step, k)
	const steps = [...node.steps, step]
	const nextSummon = leaf ? 0 : survives * nextSummonCredit(env, after.state, steps, later)
	return {
		state: after.state, steps, key: `${node.key}/${step.key}`, group: `${node.group}/${step.group}`,
		score: node.score - (node.beyond ?? 0) - (node.nextSummon ?? 0) + (TURN_WEIGHTS[k] ?? 0) * alive * (keptScore(step) + (leaf ? 0 : after.allies)) + beyond +
			alive * summoned.delta + nextSummon,
		...(beyond !== 0 ? { beyond } : {}), ...(summoned.credit === undefined ? {} : { summoned: summoned.credit }),
		...(nextSummon !== 0 ? { nextSummon } : {})
	}
}

/**
 * Valeur d'une invocation future de chaque puce d'invocation (`env.summon.options`, même rang), pour le crédit au-delà de l'horizon
 * (`nextSummonCredit`, fiche 124) : la valeur moyenne d'un bulbe (`summonValue`) sur l'état du tour réel, mes bonus tombés (force de base,
 * non boostée), dégâts encaissés lus sur ma case (perte attendue, au plus mes PV : fiche 131), contact depuis elle (caillou : `bulbContactOf`,
 * la case d'invocation à la portée de la puce, inconnue : sans test du tir, un tour de retard, fiche 183), mes bulbes du tour réel avant lui
 * (fiche 133 ; leur protéine lue prête : leurs recharges au tour, inconnu, de cette invocation ne sont pas celles d'aujourd'hui) et son caillou net des boucliers de l'ennemi le plus proche. La même pour
 * tout enchaînement. Vide sans puce d'invocation ni place d'équipe.
 */
function laterSummonValues(env: BeamEnv, root: SimState): readonly number[] {
	const summon = env.summon
	if (summon === null || summon.slots <= 0) return []
	// Bulbe de soutien ennemi (fiche 160) : jamais visé par mes bulbes, hors de leurs valeurs.
	const lives = root.enemies.map((enemy) => enemy.support === true ? 0 : enemy.life)
	let enemyLife = 0
	for (const life of lives) if (life > 0) enemyLife += life
	const force = env.catalog.base.strength
	const facts: SummonFacts = {
		missing: Math.max(0, env.me.maxLife - root.life),
		taken: Math.min(root.life, env.objective.expectedLoss(env.dangerAt(root.cell, 0, root.enemies), env.lossRateAt?.(root.cell, 0, root.enemies, NO_DEAD))), force,
		boosted: 0, damage: summon.damageAt(force), contact: contactOf(env, root.enemies, lives, root.cell),
		...(root.bulbs.length > 0 ? { bulbs: root.bulbs.map((bulb) => livingBulbOf(bulbWorthOf(bulb.model), NO_COOLDOWNS)) } : {}), enemyLife
	}
	// Caillou net des boucliers de l'ennemi vivant le plus proche de ma case (fiche 133), à partir du tour réel.
	const aimed = nearestIdx(root.enemies, lives, root.cell)
	// Contact du caillou (fiches 309 et 183) depuis ma case, la case d'invocation au plus à la portée de la puce plus près (inconnue : sans test du tir).
	return summon.options.map((option) => summonValue(option.worth, summon.weights, {
		...facts, bulbContact: bulbContactOf(option.model, root.cell, root.enemies, lives, option.chip.maxRange, null),
		...(aimed < 0 ? {} : { pebbles: pebblesOf(env, option.model, root.enemies[aimed]!.enemy, 0) })
	}).total)
}

/**
 * Prochaine invocation au-delà du dernier tour de `steps` (fiche 124, hypothèse de modèle ; même principe que le crédit des boosts de la
 * fiche 123) : pour chaque puce d'invocation, sa valeur future (`later`) au tour r où elle est prête (r = tours de `steps` + recharge restante
 * dans l'état `after`), au poids de ce tour (`TURN_WEIGHTS`, le 3e au-delà) × la probabilité que le combat dure encore r tours
 * (`FIGHT_ONGOING`). Tout enchaînement la reçoit, qu'il invoque ou non : invoquer tôt libère la puce plus tôt, ne pas invoquer la garde prête.
 * Aucun crédit sans place d'équipe, ni pour une puce une fois par combat déjà lancée (recharge infinie, `cooldownAfterCast`). `childOf` le pèse
 * par ma chance d'être encore en vie après le dernier tour (fiche 178).
 */
function nextSummonCredit(env: BeamEnv, after: SimState, steps: readonly TurnStep[], later: readonly number[]): number {
	const summon = env.summon
	if (summon === null || later.length === 0 || after.bulbs.length - summon.rootBulbs >= summon.slots) return 0
	const last = TURN_WEIGHTS.length - 1
	let credit = 0
	summon.options.forEach((option, i) => {
		const value = later[i] ?? 0
		const turn = steps.length + (after.cooldowns[option.chipIdx] ?? 0)
		// Puce une fois par combat déjà lancée (au tour réel ou dans l'enchaînement) : recharge infinie, elle ne revient pas.
		if (!(value > 0) || !Number.isFinite(turn)) return
		credit += (TURN_WEIGHTS[Math.min(turn, last)] ?? 0) * FIGHT_ONGOING[Math.min(turn, FIGHT_ONGOING.length - 1)]! * value
	})
	return credit
}

/**
 * Valeur du bulbe invoqué dans l'enchaînement corrigée par l'étape `step` du tour simulé `k` (fiche 124). Une étape qui invoque un bulbe à
 * protéine ouvre la correction (valeur de l'étape, aucun gain relu) ; un bulbe suivant aussi (fiche 133 : sa protéine vaut les tours que celle
 * de mes bulbes vivants ne couvre pas), et ma force déjà boostée (fiche 168 : les tours d'après). Ensuite, tant qu'un lancer de sa protéine
 * peut couvrir le tour (avant R − 1 + cover tours après l'invocation), son gain sur cette étape (`proteinGain`) remplace celui du modèle de
 * contact : la valeur est relue (`summonValue`) et l'écart, au poids du tour de l'invocation, est rendu (`delta`) ; `childOf` le pèse par ma
 * chance d'être en vie au début de ce tour k, comme l'étape relue (fiche 178). Ma force boostée à tous ses tours de bulbe
 * (`SummonFacts.boosted` ≥ R) : pas de protéine, rien à corriger.
 */
function summonCredit(env: BeamEnv, node: BeamNode, step: TurnStep, k: number): { credit?: SummonCredit; delta: number } {
	const credit = node.summoned
	if (credit === undefined) {
		const summon = step.summon
		const opens = summon !== null && summon.facts.boosted < SUMMON_HORIZON && step.plan.summon!.option.worth.boost > 0
		return opens ? { credit: { at: k, planned: [], value: summon.value }, delta: 0 } : { delta: 0 }
	}
	const origin = node.steps[credit.at]!
	const worth = origin.plan.summon!.option.worth
	if (credit.planned.length >= SUMMON_HORIZON - 1 + worth.cover) return { credit, delta: 0 }
	const planned = [...credit.planned, proteinGain(env, node.state, step, worth.boost)]
	const value = summonValue(worth, env.summon!.weights, { ...origin.summon!.facts, planned })
	return { credit: { at: credit.at, planned, value }, delta: (TURN_WEIGHTS[credit.at] ?? 0) * (value.total - credit.value.total) }
}

/**
 * Gain de la protéine d'un bulbe (+`gain` de force) sur mon étape `step` depuis `state` : dégâts utiles de l'étape relue avec et sans lui
 * (`stepReader` : sa case, sa cible, ses PT ; plafonnés aux PV), chacun sans les PV regagnés qu'il retire d'abord (`eatenOf`, comme le terme
 * attack de l'étape). 0 sans tir, ou si un bonus de force (hors bonus d'arme) est actif ou lancé ce tour : la protéine ne s'empile pas.
 */
function proteinGain(env: BeamEnv, state: SimState, step: TurnStep, gain: number): number {
	if (step.target === null || step.plan.variant.buffs.some((buff) => buff.stat === "strength") ||
		state.buffs.some((buff) => buff.stat === "strength" && buff.value > 0 && buff.item === undefined && buff.turns > 0)) return 0
	const read = stepReader(env, state, step)
	if (read === null) return 0
	// Cible relue (`stepReader`) : celle de la suite s'il y en a une.
	const target = step.follow !== null && step.plan.follow !== undefined ? step.follow.target : step.target
	const credited = (damage: number): number => damage - eatenOf(target, damage)
	return Math.max(0, credited(read({ strength: gain, agility: 0, tp: 0 }).damage) - credited(read(NO_DELTA).damage))
}

/**
 * Coût d'un parent relatif à un autre du même niveau (fiche 189), mesuré : moindres carrés en log sur les paires de parents d'un niveau ≥ 2
 * (banc v33 à v39, garde levée), cases de la zone^`cells` × variantes de boost^`variants` × ennemis vivants^`alive`, et le premier parent
 * développé e^`first` fois plus cher (il paie ce que les suivants relisent). Écart type résiduel 0,48 en log (0,67 sans le modèle) ;
 * exposants stables d'une version à l'autre (validation croisée par version). Fiche 194, même banc rejoué en version 41 : 0,448, 0,535, 1,094
 * et 0,328 (écart type 0,46), gardés.
 */
const PARENT_COST = { cells: 0.445, variants: 0.532, alive: 1.065, first: 0.345 }

/**
 * Log de la taille d'un parent du tour simulé `k` (`PARENT_COST`). Zone lue comme `expandBasis` (PM + meilleur gain, sans les sauts), en
 * cache : le développement du parent la relit sans la recalculer. Variantes à boost visé de PT (fiche 200) : une case n'en lit qu'un gain,
 * seules celles du plus grand comptent.
 */
function parentScale(env: BeamEnv, state: SimState, k: number): number {
	const variants = boostVariants(env, state, k)
	let gain = 0
	let top = 0
	for (const variant of variants) {
		if (variant.mpGain > gain) gain = variant.mpGain
		if (variant.aim !== undefined && variant.aim.gain > top) top = variant.aim.gain
	}
	let read = variants.length
	if (top > 0) for (const variant of variants) if (variant.aim !== undefined && variant.aim.gain !== top) read--
	let alive = 0
	for (const enemy of state.enemies) if (enemy.life > 0) alive++
	return PARENT_COST.cells * Math.log(env.zone(state, k, state.mp + gain).cells.length) + PARENT_COST.variants * Math.log(read) +
		PARENT_COST.alive * Math.log(Math.max(1, alive))
}

/**
 * Garde par parent de `runBeam` (fiche 189) : le reste couvre-t-il le parent `node` ? Oui s'il couvre le plus cher déjà développé du niveau
 * (`dearest`), sans autre lecture. Sinon, estimation sur les parents développés (`grown`, coûts `spent`) : moyenne en log des coûts que chacun
 * prédit pour `node` par le rapport des tailles (`parentScale`, lues seulement ici), chaque prédiction étant sans biais en log (moindres carrés).
 * Fiche 194 : la plus grande des prédictions (avant) surestimait ; parents du banc v33 à v39 développés sans garde, arrêts à tort (le parent
 * tenait dans le reste) 290 -> 151, passages à tort (coupé) 128 -> 173, erreurs en baisse ou égales dans chaque version ; rejeu v40 : 76 -> 69.
 * Combat 55528903, tour 3 : au niveau 2, après 2 parents (1,89 M pour 217 cases × 4 variantes × 2 ennemis, puis 0,22 M pour 39 × 2 × 1), reste
 * 1,72 M ; la garde du plus cher (1,89 M) arrêtait là, le 3e (118 × 4 × 1) est estimé à 0,50 M (mesuré 0,46 M) et se développe.
 * Version 42 : fiche 194 (cette garde, zone de tir sans visée quand un item direct tire, compteur de travail sans relecture du livre lié).
 */
function covers(
	env: BeamEnv, node: BeamNode, k: number, dearest: number, grown: readonly BeamNode[], spent: readonly number[], scales: number[]
): boolean {
	if (env.budget.remainingOps() >= dearest) return true
	if (grown.length === 0) return false
	const scale = parentScale(env, node.state, k)
	let sum = 0
	for (let j = 0; j < grown.length; j++) {
		const known = scales[j] ??= parentScale(env, grown[j]!.state, k)
		sum += Math.log(Math.max(1, spent[j]!)) + scale - known - (j === 0 ? PARENT_COST.first : 0)
	}
	return env.budget.remainingOps() >= Math.exp(sum / grown.length)
}

/** Groupe de diversité d'une étape du tour joué : réductions d'effets (fiche 152), puis bulbes de soutien (fiche 160), un groupe chacun. */
function playedGroupOf(step: TurnStep): string {
	return step.plan.variant.release === undefined ? supportGroupOf(step) : releaseGroupOf(step)
}

/**
 * Lance le faisceau : `depth` tours au plus. Le tour 1 est complet avant tout autre niveau ; un niveau de plus n'est ouvert
 * que s'il en vaut la peine (`worthDeepening`), que ses nœuds n'ont pas tous le même tour 1 (il ne changerait pas le tour joué) et
 * que le reste couvre le coût MESURÉ d'un nœud du niveau précédent
 * (`NODE_COST_MARGIN`). Ses parents sont développés dans l'ordre du faisceau tant que le reste couvre le plus cher déjà développé ou le
 * coût estimé du suivant (garde par parent, `covers`). Un niveau arrêté par cette garde ou coupé par le budget est gardé sur ses parents complets s'il en a au
 * moins 2 ; sinon le niveau précédent reste. Au tour 1, l'éclaireur (`scoutOf`) s'ajoute aux `width` nœuds, en dernier : dernier parent
 * développé au niveau 2, donc le premier que la garde ou une coupure retire ; sans niveau 2 gardé, il quitte le faisceau rendu. Un tour 1
 * qui lit une réduction d'effets (fiche 152) garde `width` + 1 nœuds avant lui. Fiche 158 : une case de meilleure sortie (`BeamRetreatExit.ts`)
 * que le tri du tour 1 laisse dehors alors que son groupe d'actions y est entre en plus, après l'éclaireur (parents développés en dernier) ;
 * sans niveau 2 gardé, elle quitte aussi le faisceau rendu.
 */
export function runBeam(env: BeamEnv, root: SimState, width = BEAM_WIDTH, depth = BEAM_DEPTH): BeamResult {
	let beam: BeamNode[] = [{ state: root, score: 0, steps: [], key: "", group: "" }]
	// Valeur d'une invocation future, la même pour tout enchaînement (`laterSummonValues`) : crédit au-delà de l'horizon (`childOf`). Lue dans
	// le niveau 1 (elle compte du budget : une coupure y est celle du tour 1).
	let later: readonly number[] | null = null
	let reached = 0
	let scout: BeamNode | null = null
	// Fiche 158 : nœuds des cases de meilleure sortie portés en plus au tour 1 (`carryExits`).
	const extra: BeamNode[] = []
	const carried = new Set<BeamNode>()
	// Journal de l'éclaireur (fiche 149) : son étape du tour 2 qui inflige le plus, et le premier niveau dont le faisceau ne garde aucun de ses nœuds.
	let scoutShot: TurnStep | null = null
	let scoutDropped: number | null = null
	const scoutKept = (k: number): void => {
		if (scout !== null && scoutDropped === null && !beam.some((node) => node.steps[0]?.key === scout!.steps[0]!.key)) scoutDropped = k + 1
	}
	let cut: string | null = null
	let skipped: string | null = null
	let nodeOps = 0
	// Le tour joué est mon dernier (fiche 156, `BeamEnd.ts`) : ni tempo perdu par une fuite, ni boost posé pour un tour suivant.
	const ending = env.end?.last === 0
	const levels: BeamLevel[] = []
	const meter = env.meter
	// Part du niveau dans la mesure cumulée : différence avec l'état du compteur au début du niveau. `rest` : le niveau moins les quatre
	// sous-phases (`BeamLevel.rest`), sans lecture de plus.
	const levelOf = (nodes: number, startOps: number, start: Readonly<BeamMeter>, cut: boolean): BeamLevel => {
		const ops = env.budget.ops() - startOps
		const candidates = meter.candidates - start.candidates, retreat = meter.retreat - start.retreat
		const support = meter.support - start.support, summon = meter.summon - start.summon
		return {
			nodes, ops, cut, candidates, retreat, support, summon, rest: ops - candidates - retreat - support - summon,
			lineOfSight: meter.lineOfSight - start.lineOfSight
		}
	}
	const opsDetail = (): string => `ops=${env.budget.ops()}/${typeof System === "undefined" ? "?" : System.maxOperations}`
	// Journal de la garde de temps (fiche 147) : opérations atteintes avant la recherche et après chaque niveau ; un tour coupé par le moteur
	// n'écrit pas la ligne `[Book] ops` de la fin, la dernière de ces lignes situe la coupure.
	logGuard(() => `[Guard] search at ${env.budget.ops()} ops, guard ceiling ${timeGuardCeiling()}`)
	for (let k = 0; k < depth; k++) {
		if (k >= 1) {
			// Tour 1 gagnant en tête : le rang de victoire le garde premier quoi qu'ajoutent les niveaux suivants, ils ne sont pas ouverts.
			if (beam[0]?.steps[0]?.outcome.won === true) { skipped = `level ${k + 1}: turn 1 wins the fight`; break }
			if (!worthDeepening(env, beam)) { skipped = `level ${k + 1}: deepen disabled`; break }
			// Seul le tour 1 du meilleur est joué et tout nœud du niveau descend du faisceau : s'ils partagent tous le même tour 1 (un seul
			// nœud compris), le niveau ne peut pas changer le tour joué. Il n'est pas ouvert ; ses opérations restent libres.
			if (beam.every((node) => node.steps[0]?.key === beam[0]?.steps[0]?.key)) { skipped = `level ${k + 1}: unanimous turn 1`; break }
			// Premier parent : le reste couvre-t-il le coût mesuré d'un nœud du niveau précédent ? Les suivants : garde par parent, plus bas.
			if (env.budget.remainingOps() < Math.max(1, nodeOps * NODE_COST_MARGIN)) {
				skipped = `level ${k + 1}: remaining ops ${Math.round(env.budget.remainingOps())} < ${Math.round(nodeOps * NODE_COST_MARGIN)}`
				logSearchCut("livre", "remaining ops < node cost", `${opsDetail()} profondeur=${k + 1} niveau_atteint=${reached}`)
				break
			}
		}
		const next: BeamNode[] = []
		let sink: TurnStep[] = []
		const startOps = env.budget.ops()
		const startMeter = { ...meter }
		// Parents complets (tous leurs enfants dans `next`), longueur de `next` à la fin du dernier d'entre eux (une coupure peut tomber
		// entre deux enfants du parent en cours), coût du parent le plus cher de ce niveau (enfants et états suivants compris).
		let complete = 0
		let kept = 0
		let dearest = 0
		let stopped = false
		// Parents développés (hors enchaînements finis), leur coût et leur taille lue au premier besoin (garde par parent, `covers`).
		const grown: BeamNode[] = []
		const spent: number[] = []
		const scales: number[] = []
		// Tour 1 : pénalité de fuite faite, étapes retenues (une coupure pendant leur état suivant ne les refait pas), dégâts du meilleur
		// candidat non létal lu (`expandTurn` : plancher de la pénalité, tenu à jour pendant la lecture, coupure comprise).
		let penalized = false
		let chosen: TurnStep[] | null = null
		const flee = { lost: 0 }
		// Places du niveau : une de plus au tour 1 s'il lit une réduction d'effets (fiche 152, `expandTurn`), dont toutes les variantes ne forment
		// qu'un groupe de diversité (`releaseGroupOf`) : elle ne chasse pas l'étape qu'il gardait sans elle. De même à chaque niveau, les étapes
		// qui visent d'abord un bulbe de soutien (fiche 160, `supportGroupOf`).
		let places = width
		try {
			later ??= laterSummonValues(env, root)
			for (const node of beam) {
				// Garde par parent (k ≥ 1) : le reste ne couvre pas ce parent (`covers`), le niveau s'arrête là, sans coupure.
				if (complete > 0 && !covers(env, node, k, dearest, grown, spent, scales)) { stopped = true; break }
				const before = env.budget.ops()
				const done = finished(node)
				if (done) next.push(node)
				else {
					sink = []
					if (expandTurn(env, node.state, k, sink, width, flee)) places = width + 1
					dropUnusedTpBoosts(sink, node.state.tp)
					if (k === 1 && node === scout) for (const step of sink) if (step.outcome.damage > (scoutShot?.outcome.damage ?? 0)) scoutShot = step
					if (k === 0) { if (!ending) penalizeFleeNoShot(sink, flee.lost); penalized = true }
					const kept = k === 0 ? selectTop(sink, places, betterPlayedStep, playedGroupOf) : selectTop(sink, width, betterStep, supportGroupOf)
					if (k === 0) chosen = kept
					// Tour simulé 2 après un tour joué qui presse un ennemi : chaque étape notée aussi dans le monde où il garde sa distance (fiche 217).
					for (const step of keptFor(env, node, kept, k)) next.push(childOf(env, node, step, k, later))
					const lead = k === 0 ? scoutOf(sink, kept) : null
					if (lead !== null) scout = childOf(env, node, lead, 0, later)
					if (k === 0) for (const step of carriedExits(env, kept)) extra.push(childOf(env, node, step, 0, later))
				}
				const cost = env.budget.ops() - before
				dearest = Math.max(dearest, cost)
				if (!done) { grown.push(node); spent.push(cost) }
				complete++
				kept = next.length
			}
		} catch (error) {
			if (!(error instanceof BookCut)) throw error
			cut = error.message
			levels.push(levelOf(complete + 1, startOps, startMeter, true))
			logGuard(() => `[Guard] level ${k + 1} cut at ${env.budget.ops()} ops`)
			logSearchCut("livre", cut, `${opsDetail()} profondeur=${k + 1} niveau_atteint=${reached}`)
			// Tour 1 coupé : les étapes déjà produites sont complètes, on garde les meilleures. Pas de `nextState` : il jouerait le tour de mes
			// bulbes et compterait du budget (donc lèverait `BookCut` hors du `try`) ; la boucle s'arrête, l'état suivant ne sert pas, et la
			// part des bulbes est omise pour toutes les étapes. Coupé pendant leur état suivant (`childOf`, fiche 135) : pénalité et sélection
			// déjà faites ne sont pas refaites, et les enfants déjà construits sont retirés (sinon la même étape deux fois au faisceau).
			// Plus loin : niveau partiel gardé sur ses parents complets s'il en a au moins 2.
			if (k === 0) {
				if (!penalized && !ending) penalizeFleeNoShot(sink, flee.lost)
				next.length = 0
				for (const step of chosen ?? selectTop(sink, places, betterPlayedStep, playedGroupOf)) {
					next.push({ state: root, score: (TURN_WEIGHTS[0] ?? 1) * step.score, steps: [step], key: step.key, group: step.group })
				}
			}
			if (next.length > 0 && k === 0) { beam = selectNodes(next, places); reached = 1 }
			if (k > 0 && complete >= 2) { next.length = kept; beam = selectNodes(next, width); reached = k + 1; scoutKept(k) }
			break
		}
		levels.push(levelOf(complete, startOps, startMeter, false))
		logGuard(() => `[Guard] level ${k + 1} at ${env.budget.ops()} ops`)
		if (stopped) logSearchCut("livre", `beam nodes bound (${beam.length} > ${complete})`, `${opsDetail()} profondeur=${k + 1} niveau_atteint=${reached}`)
		// Niveau arrêté par la garde : gardé s'il a au moins 2 parents complets (un niveau ouvert sur un seul parent ne change pas le tour 1).
		if (next.length === 0 || (stopped && complete < 2)) break
		beam = selectNodes(next, places)
		// Éclaireur du tour 1 : un nœud de plus, en dernier (6 parents au niveau 2, 7 avec une réduction d'effets) ; les niveaux suivants gardent `width` nœuds.
		if (k === 0 && scout !== null) beam.push(scout)
		if (k === 0) for (const node of carryExits(beam, extra)) { beam.push(node); carried.add(node) }
		if (k > 0) scoutKept(k)
		reached = k + 1
		// Fiche 158 : la lecture des sorties du tour joué n'est pas un coût de nœud ; un nœud du niveau 2 ne la paie pas.
		nodeOps = (env.budget.ops() - startOps - (k === 0 ? exitReadOps(env) : 0)) / complete
	}
	// Niveau 2 non ouvert, arrêté ou jeté : l'éclaireur n'a pas de tour 2 qui le juge, il quitte le faisceau rendu (au plus `width` plans).
	if (reached === 1 && scout !== null) { beam = beam.filter((node) => node !== scout); scoutDropped ??= 2 }
	if (reached === 1 && carried.size > 0) beam = beam.filter((node) => !carried.has(node))
	// Un seul tour simulé : le boost posé sans tir n'a pas de tour suivant où payer, son crédit estimé le remplace. Seulement
	// s'il n'y a aucun tir non létal ce tour-ci : un boost seul ne doit jamais l'emporter sur un tir (combat 55005891, tour 2).
	const shootable = beam.some((node) => node.steps[0] !== undefined && node.steps[0].outcome.damage > 0 && !node.steps[0].lethal)
	if (reached === 1 && !shootable && !ending) beam = selectNodes(beam.map((node) => ({ ...node, score: node.score + (TURN_WEIGHTS[0] ?? 1) * (node.steps[0]?.idleCredit ?? 0) })), width)
	return {
		best: reached > 0 ? beam[0] ?? null : null, beam: reached > 0 ? beam : [], depth: reached, cut, skipped, levels,
		...(scout === null ? {} : { scout: { step: scout.steps[0]!, shot: scoutShot, dropped: scoutDropped } })
	}
}
