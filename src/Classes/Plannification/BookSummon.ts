// @version:5.8
// file version: 21
import { isCellInLaunchPattern } from "../Context/LaunchPattern.js"
import { allyBits, launchAllowed } from "../Context/ItemReach.js"
import { infoOf } from "../Context/ShotPlan.js"
import { boundExposure } from "./AllyGuard.js"
import { BoostItem, type ShieldBuff, boostItemsOf, cooldownAfterCast, pureHealOf, shieldBuffsOf } from "./BookCatalog.js"
import { BULB_DEATH, type BookObjective, type LifeValue, deathChance, deathCost } from "./BookObjective.js"
import type { BulbWorth } from "./BookSummonValue.js"
import { BookItem, bookItemOf } from "./BookItem.js"
import { CombatBook, CombatTable, Combo, EMPTY_COMBO, NONE, shapeOf } from "./CombatBook.js"
import { Shield, criticalChanceOf } from "./BookDamage.js"

/**
 * Le bulbe dans le faisceau du livre : son modèle (données officielles), le tour simulé d'un bulbe DÉJÀ sur le terrain (une évaluation
 * légère de SON livre, joué par `Team/BulbTurn.ts` avec le profil des bulbes) et le choix de la case d'invocation. Un bulbe que
 * j'invoque dans l'enchaînement n'est PAS simulé : sa valeur est une moyenne (`BookSummonValue.ts`, `N_eff × V̄`, mêmes entrées à toute
 * profondeur) ; avant, son tour était joué sur chaque case d'invocation puis à chaque tour simulé. Sources :
 * - caractéristiques : `Chip.bulbStats` (min et max du modèle, API officielle) et la formule du moteur (`BulbTemplate.createInvocation`) :
 *   c = min(300, niveau de l'invocateur) / 300, valeur = min + ⌊(max − min) × c⌋. Vérifiée sur les combats archivés : 55055182
 *   (invocateur niveau 50 : bulbe chétif 91 PV, force 16, 4 PT, 3 PM), 55005849 (niveau 105 : 137, 35, 5, 3), 54982229 (niveau 142 :
 *   168, 47, 5, 3), 55084891 (niveau 49 : 90 PV, force, agilité, sagesse, science 16, 4 PT, 3 PM) ;
 * - puces : `Chip.bulbChips` (chétif : casque, caillou, bandage, protéine ; API `summon/get-templates`). Son livre lance les puces à
 *   dégâts sur l'ennemi, ses soins purs et ses boosts (force, PT, agilité) sur un poireau allié (`BeamEnv.allies`) ; ses boucliers sont
 *   absents du bulbe simulé (son vrai livre peut les lancer sur lui ou, depuis la fiche 146, sur un allié exposé) ; ceux qu'il porte et ceux
 *   que mes protections lui posent (`SimBulb.shields`) rendent sa case moins mortelle ;
 * - moment : le bulbe joue juste après son invocateur, dans le même tour de jeu (moteur `Order.addSummon` : inséré après lui), puis à
 *   chaque tour juste après lui ; ses cooldowns baissent au début de SON tour (`Entity.startTurn`).
 * Hypothèses (docs/strategies.md) du bulbe simulé : le bulbe survit à l'horizon et n'encaisse rien pour moi ; son déplacement suit les
 * pas de `advanceTowardMe` ; invocation critique (× 1,2 aux caractéristiques, chance = agilité de l'invocateur / 1000) non comptée.
 */

/** Indices de `Chip.bulbStats` : constantes `STAT_*` du moteur (`Entity.java`). */
const STAT = { LIFE: 0, TP: 1, MP: 2, STRENGTH: 3, AGILITY: 4, WISDOM: 6, SCIENCE: 12, MAGIC: 13 } as const
/** Niveau de l'invocateur au-delà duquel le bulbe ne gagne plus rien (moteur `BulbTemplate.createInvocation`). */
const MAX_LEVEL = 300

/** Soin pur ou boost qu'un bulbe lance sur un poireau allié ; `slot` : indice de sa recharge dans `SimBulb.cooldowns`. */
export interface BulbAid {
	readonly chip: Chip
	readonly slot: number
	readonly kind: "heal" | "boost"
	/** Soin moyen × (1 + sagesse du bulbe / 100), critique espéré compris (`pureHealOf`) ; 0 pour un boost. */
	readonly heal: number
	/** Boosts de la puce, gains à la science du bulbe (`boostItemsOf`) ; vide pour un soin. */
	readonly boosts: readonly BoostItem[]
}

export interface BulbModel {
	readonly name: string
	/** Table de combos des puces à DÉGÂTS du bulbe : l'item `i` est `chips[i]`, recharge `cooldowns[i]`. */
	readonly book: CombatBook
	readonly chips: readonly Chip[]
	/** Soins purs et boosts (recharges après celles de `chips`). */
	readonly aids: readonly BulbAid[]
	readonly strength: number
	readonly magic: number
	/** Chance de critique (`criticalChanceOf`) : dans la table de ses tirs et son caillou net (`pebbleNet`), avant les boucliers de la cible (moteur `EffectDamage`). */
	readonly criticalChance: number
	readonly tp: number
	readonly mp: number
	readonly life: number
	/**
	 * Table du bulbe par ennemi visé et le bouclier qu'elle lit : relue (`CombatBook.at`, mémoïsée par bouclier) quand le bouclier du tour
	 * simulé change (`BulbFoe.shield`, fiche 118).
	 */
	readonly tables: Map<number, { readonly shield: Shield; readonly table: CombatTable }>
}

interface BulbStats { life: number; tp: number; mp: number; strength: number; agility: number; magic: number; wisdom: number; science: number }

function modelOf(name: string, chips: readonly Chip[], stats: BulbStats): BulbModel {
	const items: BookItem[] = []
	const refs: Chip[] = []
	const aids: Array<Omit<BulbAid, "slot">> = []
	for (const chip of chips) {
		if (chip.features.some((feature) => feature.type === Effect.DAMAGE)) {
			const item = bookItemOf(chip, true)
			if (item !== null) { items.push(item); refs.push(chip) }
			continue
		}
		// Sur un poireau allié (moi, mes alliés) : ses effets qui l'atteignent (fiche 141), sagesse et critique du bulbe (fiche 142).
		const heal = pureHealOf(chip, stats.wisdom, allyBits(false), stats.agility)
		if (heal > 0) { aids.push({ chip, kind: "heal", heal, boosts: [] }); continue }
		const boosts = boostItemsOf(chip, stats.science, allyBits(false))
		if (boosts.length > 0) aids.push({ chip, kind: "boost", heal: 0, boosts })
	}
	return {
		name, book: new CombatBook(items, Math.max(1, stats.tp)), chips: refs, aids: aids.map((aid, i) => ({ ...aid, slot: refs.length + i })),
		strength: stats.strength, magic: stats.magic, criticalChance: criticalChanceOf(stats.agility), tp: stats.tp, mp: stats.mp, life: stats.life,
		tables: new Map()
	}
}

/**
 * Modèles rendus par `bulbModelOf`, par puce (l'objet : deux puces de même id peuvent différer) puis niveau. Un bulbe invoqué dans
 * l'enchaînement n'est jamais joué (`BeamNext.nextState`) : son champ `tables` reste vide, rien n'y dépend des boucliers du tour.
 */
const bulbModels = new Map<Chip, Map<number, BulbModel | null>>()

/** Bulbe que `chip` invoquerait pour un invocateur de niveau `level` ; null si la puce ne décrit pas son bulbe. Mémoïsé par (puce, niveau). */
export function bulbModelOf(chip: Chip, level: number): BulbModel | null {
	let byLevel = bulbModels.get(chip)
	if (byLevel === undefined) bulbModels.set(chip, byLevel = new Map())
	let model = byLevel.get(level)
	if (model === undefined) byLevel.set(level, model = buildBulbModel(chip, level))
	return model
}

function buildBulbModel(chip: Chip, level: number): BulbModel | null {
	const stats = chip.bulbStats
	const chips = chip.bulbChips
	if (stats === null || stats === undefined || !Array.isArray(chips)) return null
	const c = Math.min(MAX_LEVEL, Math.max(0, Number.isFinite(level) ? level : 0)) / MAX_LEVEL
	const at = (stat: number): number | null => {
		const range = stats[stat]
		if (range === undefined || range === null) return null
		const min = Number(range[0])
		const max = Number(range[1])
		return Number.isFinite(min) && Number.isFinite(max) ? min + Math.floor((max - min) * c) : null
	}
	const life = at(STAT.LIFE)
	const tp = at(STAT.TP)
	const mp = at(STAT.MP)
	const strength = at(STAT.STRENGTH)
	if (life === null || tp === null || mp === null || strength === null) return null
	return modelOf(chip.name, chips, {
		life, tp, mp, strength, agility: at(STAT.AGILITY) ?? 0, magic: at(STAT.MAGIC) ?? 0, wisdom: at(STAT.WISDOM) ?? 0, science: at(STAT.SCIENCE) ?? 0
	})
}

/** Bulbe déjà sur le terrain : ses caractéristiques réelles (boosts compris), PT et PM maximaux, puces. */
export function bulbModelOfEntity(entity: Entity): BulbModel {
	return modelOf(entity.name, entity.chips ?? [], {
		life: entity.maxLife, tp: Number.isFinite(entity.maxTP) ? entity.maxTP! : entity.tp, mp: Number.isFinite(entity.maxMP) ? entity.maxMP! : entity.mp,
		strength: entity.strength || 0, agility: entity.agility || 0, magic: entity.magic || 0, wisdom: entity.wisdom || 0, science: entity.science || 0
	})
}

export interface SimBulb {
	readonly model: BulbModel
	/**
	 * Id de l'entité pour un bulbe déjà invoqué (joué à chaque tour simulé, `playSimBulb`) ; -1 pour un bulbe invoqué dans l'enchaînement
	 * (valorisé en moyenne à son invocation, `BookSummonValue.ts` : jamais joué).
	 */
	readonly id: number
	readonly cell: Cell
	/** Tours avant que la puce (`model.chips`, puis `model.aids`) soit relançable au début de son prochain tour : 0 = prête. */
	readonly cooldowns: readonly number[]
	/**
	 * PV (constants : le bulbe simulé n'encaisse rien ; vie max gagnée par mes protections comprise, fiche 146) : une case finale où le danger,
	 * sous ses boucliers, les atteint lui est mortelle.
	 */
	readonly life: number
	/**
	 * Boucliers actifs sur lui (fiche 146) : lus au tour réel (`shieldBuffsOf`, ce qu'il s'est posé perd un tour avant la phase adverse) et posés
	 * par mes protections de l'enchaînement (`BeamSummon.bulbsRound`) ; tours restants comme `ShieldBuff`, un de moins par manche. La létalité de sa
	 * case lit la borne d'une déduction sous eux (`boundExposure`). Absent : aucun.
	 */
	readonly shields?: readonly ShieldBuff[]
	/**
	 * Prix d'un de ses PV que mes coups de zone lui retirent (fiche 128, `BookFriendlyFire.ts`), en points de mon score : sa valeur moyenne
	 * (`summonValue`) divisée par ses PV. Absent : celui de l'entité du tour réel (`BeamEnv.friends`), ou 0.
	 */
	readonly price?: number
	/**
	 * Ce que vaut sa vie (fiche 132, `deathCost`) : sa valeur restante avec SES poids, lue une fois par recherche sur mes faits du tour réel
	 * (`BookPlanner.ts`, même règle que son vrai tour), × sa chance d'en mourir (`BULB_DEATH`). Absent : cette chance × (`LETHAL_PENALTY` + excès),
	 * au poids de sa survie.
	 */
	readonly death?: LifeValue
}

/**
 * Bulbe déjà invoqué : son cooldown d'une puce lu à mon tour (`currentCooldownOf`) baisse de 1 au début de son tour, qui suit le
 * mien. Sans cette API : prête. Ses boucliers actifs (fiche 146, `shieldBuffsOf`) : il joue juste après moi, avant la phase adverse.
 */
export function simBulbOf(entity: Entity, model: BulbModel): SimBulb {
	const cooldowns = [...model.chips, ...model.aids.map((aid) => aid.chip)].map((chip) => {
		const left = typeof chip.currentCooldownOf === "function" ? chip.currentCooldownOf(entity) : 0
		return Math.max(0, (Number.isFinite(left) ? left : 0) - 1)
	})
	const shields = shieldBuffsOf(entity.effects ?? [], entity.id, true)
	return { model, id: entity.id, cell: entity.cell, cooldowns, life: entity.life, ...(shields.length === 0 ? {} : { shields }) }
}

/** Exposition du bulbe sur une case de danger `danger` : la borne d'une déduction sous ses boucliers actifs (fiche 146) ; sans bouclier, le danger. */
export function bulbExposure(bulb: SimBulb, danger: number): number {
	const shields = bulb.shields
	if (shields === undefined) return danger
	let absolute = 0
	let relative = 0
	for (const shield of shields) if (shield.turns > 0) { absolute += shield.absolute; relative += shield.relative }
	return boundExposure(danger, absolute, Math.min(100, relative))
}

/** Ce que lit un tour de bulbe simulé : ligne de vue (mémoïsée par le faisceau), déplacement mémoïsé, budget, poids de son livre. */
export interface BulbWorld {
	lineOfSight(from: Cell, to: Cell): boolean
	tick(units: number): void
	/** Case atteinte par `moveToward(cible)` avec `mp` PM (mêmes pas que `advanceTowardMe`). */
	move(from: Cell, to: Cell, mp: number): Cell
	/** Objectif du livre du bulbe : poids du profil des bulbes (`BookOptions.bulbProfile`). */
	readonly objective: BookObjective
}

/**
 * Un ennemi tel que le bulbe le voit : entité (id), case et PV du moment (0 : mort), boucliers de ce tour simulé (`BeamEnv.shieldAt`, fiche
 * 118 ; absents : lus sur l'entité une fois par planification).
 */
export interface BulbFoe { readonly enemy: Entity; readonly cell: Cell; readonly life: number; readonly shield?: Shield }

/** Poireau allié que le bulbe peut soigner ou booster : son id, sa case, ses PV manquants, la valeur d'un boost sur lui. */
export interface BulbAlly {
	readonly id: number
	readonly cell: Cell
	readonly missing: number
	/** Gain de dégâts estimé d'un boost de cette puce (`AllySupport.ts`) ; 0 si rien de valorisé ou caractéristique déjà boostée. */
	boostValue(aid: BulbAid): number
}

/** Ce que voit le bulbe à son tour : ennemis (PV après mon tour), cible désignée, danger des cases, poireaux alliés (moi d'abord). */
export interface BulbScene {
	readonly foes: readonly BulbFoe[]
	/** Cible désignée par le chef (indice dans `foes`), -1 sans ordre : visée seule si elle est à portée du bulbe ce tour. */
	readonly focus: number
	/** Danger de la case (carte du faisceau, hypothèse : celle de mon tour) : une case finale où il atteint ses PV lui est mortelle. */
	danger(cell: Cell): number
	/** `allies[0]` : l'invocateur (ma case finale, mes PV après mon tour) ; puis les autres poireaux alliés (tour 1 seulement). */
	readonly allies: readonly BulbAlly[]
}

/** Soin ou boost lancé par le bulbe : allié (indice dans `scene.allies`), soin plafonné à ses PV manquants, valeur du boost. */
export interface BulbCast { readonly ally: number; readonly aid: BulbAid; readonly heal: number; readonly boost: number }

export interface BulbTurn {
	readonly bulb: SimBulb
	/** Indice de la cible dans `foes`, -1 sans tir. */
	readonly target: number
	/** Dégâts moyens du tour (critiques espérés, nets des boucliers), plafonnés aux PV de la cible dans la scène. */
	readonly damage: number
	readonly casts: readonly BulbCast[]
	/**
	 * Sa case finale lui est mortelle (danger ≥ ses PV) : son coût de mort (`deathCost`, poids de survie de son profil × ce que vaut sa vie,
	 * `SimBulb.death`) est dans le score.
	 */
	readonly lethal: boolean
}

/**
 * Puce lançable de `from` sur `to` (`dx`, `dy` : `to` moins `from`) : portée, motif de lancer, ligne de vue si elle l'exige (comme
 * `canCastFrom` du faisceau).
 */
function canCast(world: BulbWorld, chip: Chip, from: Cell, to: Cell, dx: number, dy: number): boolean {
	const info = infoOf(chip)
	return launchAllowed(info, dx, dy) && (!info.needsLos || world.lineOfSight(from, to))
}

/**
 * Combo des puces à dégâts prêtes (`mask`) du bulbe sur `foe` depuis `from` (`dx`, `dy` : `from` moins la case de `foe`) avec `tp` PT
 * (portée, motif, ligne de vue : classes de la table).
 */
function strike(world: BulbWorld, model: BulbModel, from: Cell, foe: BulbFoe, dx: number, dy: number, tp: number, mask: number): Combo {
	const book = model.book
	const range = Math.abs(dx) + Math.abs(dy)
	if (mask === 0 || tp <= 0 || book.items.length === 0 || range > book.maxDistance) return EMPTY_COMBO
	const shape = shapeOf(dx, dy)
	const los = book.usableAt(range, true, shape) !== book.usableAt(range, false, shape) && world.lineOfSight(from, foe.cell)
	world.tick(1)
	let entry = model.tables.get(foe.enemy.id)
	const seen = foe.shield
	if (entry === undefined || (seen !== undefined && (seen.relative !== entry.shield.relative || seen.absolute !== entry.shield.absolute))) {
		const shield = seen ?? { relative: foe.enemy.relativeShield || 0, absolute: foe.enemy.absoluteShield || 0 }
		model.tables.set(foe.enemy.id, entry = { shield, table: book.at({ strength: model.strength, magic: model.magic, critical: model.criticalChance }, shield) })
	}
	return entry.table.read({ distance: range, los, shape, tp, mask, held: -1, weapon: NONE })
}

/** Sous-ensembles de `casts` payables avec `tp` PT, une puce au plus une fois (aucun compris). */
function castSubsets(casts: readonly BulbCast[], tp: number): BulbCast[][] {
	const subsets: BulbCast[][] = [[]]
	for (const cast of casts) {
		const count = subsets.length
		for (let i = 0; i < count; i++) {
			const subset = subsets[i]!
			if (subset.some((other) => other.aid === cast.aid)) continue
			if (subset.reduce((sum, other) => sum + other.aid.chip.cost, cast.aid.chip.cost) <= tp) subsets.push([...subset, cast])
		}
	}
	return subsets
}

/**
 * Un tour d'un bulbe DÉJÀ sur le terrain : évaluation légère de SON livre (poids du profil des bulbes, `world.objective`), un seul
 * tour, sans faisceau (coût mesuré : +4 % à +5 % d'unités de travail avec 1 à 3 bulbes vivants, `docs/strategies.md`). Cible :
 * la cible désignée si une puce à dégâts prête l'atteint ce tour (distance ≤ PM + portée), sinon chaque ennemi vivant. Cases candidates :
 * la sienne, celle atteinte en avançant vers chaque cible, celle atteinte en avançant vers moi (`world.move`). Sur chacune : chaque
 * sous-ensemble de soins et boosts lançables d'ici sur un poireau allié (soin si blessé, plafonné à ses PV manquants ; boost de valeur
 * positive), puis le meilleur combo des puces à dégâts avec les PT restants. Classement comme son livre (`betterStep`) : score (dégâts
 * plafonnés + prime de mise à mort, soin et boost d'allié, progrès (nul pour un tir : il finit sur sa case de tir, `objectiveOf`, fiche 138),
 * moins le coût de mort d'une case où le danger atteint ses
 * PV, `deathCost` pesé par la survie de son profil, ce qu'il vaut encore × sa chance d'en mourir (`BULB_DEATH`) : même règle que le premier tour de son vrai
 * enchaînement, fiches 129 et 132), puis moindre danger, moins de PT, moins de
 * PM, ordre des cases. Écarts au vrai livre : pas de tir suivi d'un recul, pas d'autre case que ces candidates, un tour au lieu de 2 ou 3,
 * danger de ma carte.
 */
export function playSimBulb(world: BulbWorld, bulb: SimBulb, scene: BulbScene): BulbTurn {
	const { model } = bulb
	const { foes } = scene
	let mask = 0
	for (let i = 0; i < model.chips.length; i++) if (bulb.cooldowns[i] === 0) mask |= 1 << i
	const alive: number[] = []
	foes.forEach((foe, i) => { if (foe.life > 0) alive.push(i) })
	// Coordonnées (appels au jeu) lues une fois (fiche 161) : le bulbe, ses cibles, les alliés qu'il peut soutenir, chaque case candidate.
	const bx = bulb.cell.x, by = bulb.cell.y
	const focus = scene.focus >= 0 && (foes[scene.focus]?.life ?? 0) > 0 && mask !== 0 &&
		Math.abs(bx - foes[scene.focus]!.cell.x) + Math.abs(by - foes[scene.focus]!.cell.y) <= model.mp + model.book.maxDistance ? scene.focus : -1
	const targets = focus >= 0 ? [focus] : alive
	const fx: number[] = [], fy: number[] = []
	for (const i of targets) { fx[i] = foes[i]!.cell.x; fy[i] = foes[i]!.cell.y }
	const nearest = (x: number, y: number): number => {
		let best = Number.POSITIVE_INFINITY
		for (const i of targets) best = Math.min(best, Math.abs(x - fx[i]!) + Math.abs(y - fy[i]!))
		return best
	}
	const start = nearest(bx, by)
	const cells: Cell[] = [bulb.cell]
	const add = (cell: Cell): void => { if (!cells.some((known) => known.id === cell.id)) cells.push(cell) }
	if (model.mp > 0) {
		for (const i of targets) add(world.move(bulb.cell, foes[i]!.cell, model.mp))
		if (scene.allies.length > 0) add(world.move(bulb.cell, scene.allies[0]!.cell, model.mp))
	}
	// Soutiens possibles (puce prête et payable, allié blessé ou boost de valeur positive) : une fois ; seule la portée dépend de la case.
	const eligible: BulbCast[] = []
	for (const aid of model.aids) {
		if (bulb.cooldowns[aid.slot] !== 0 || aid.chip.cost > model.tp) continue
		scene.allies.forEach((ally, a) => {
			if (aid.kind === "heal") { if (ally.missing > 0) eligible.push({ ally: a, aid, heal: Math.min(ally.missing, aid.heal), boost: 0 }) }
			else { const boost = ally.boostValue(aid); if (boost > 0) eligible.push({ ally: a, aid, heal: 0, boost }) }
		})
	}
	const ax = eligible.length === 0 ? [] : scene.allies.map((ally) => ally.cell.x), ay = eligible.length === 0 ? [] : scene.allies.map((ally) => ally.cell.y)
	// Moins de PT que la moins chère des puces à dégâts prêtes : aucune lecture de la table.
	let cheapest = Number.POSITIVE_INFINITY
	model.chips.forEach((chip, i) => { if ((mask & (1 << i)) !== 0) cheapest = Math.min(cheapest, chip.cost) })
	let best: {
		cell: Cell; order: number; danger: number; lethal: boolean; score: number; tp: number; mp: number; target: number; combo: Combo; damage: number
		casts: BulbCast[]
	} | null = null
	cells.forEach((cell, order) => {
		const danger = scene.danger(cell)
		// Sous ses boucliers (fiche 146) : la borne d'une déduction, comme la létalité de mon tour.
		const exposed = bulbExposure(bulb, danger)
		const lethal = exposed >= bulb.life
		const death = lethal ? deathCost(world.objective, exposed - bulb.life, deathChance(exposed / bulb.life, BULB_DEATH), bulb.death) : 0
		const x = cell.x, y = cell.y
		const casts = eligible.filter((cast) => {
			world.tick(1)
			return canCast(world, cast.aid.chip, cell, scene.allies[cast.ally]!.cell, ax[cast.ally]! - x, ay[cast.ally]! - y)
		})
		const mp = Math.abs(bx - x) + Math.abs(by - y)
		const progress = Number.isFinite(start) ? start - nearest(x, y) : 0
		for (const subset of castSubsets(casts, model.tp)) {
			const spent = subset.reduce((sum, cast) => sum + cast.aid.chip.cost, 0)
			// Soins d'un même allié plafonnés ensemble à ses PV manquants.
			const healed = new Map<number, number>()
			let allyHeal = 0
			let allyBoost = 0
			const capped = subset.map((cast) => {
				const heal = Math.min(scene.allies[cast.ally]!.missing - (healed.get(cast.ally) ?? 0), cast.heal)
				healed.set(cast.ally, (healed.get(cast.ally) ?? 0) + heal)
				allyHeal += heal
				allyBoost += cast.boost
				return heal === cast.heal ? cast : { ...cast, heal }
			})
			const strikes = targets.length === 0 ? [-1] : targets
			for (const target of strikes) {
				const foe = target >= 0 ? foes[target]! : null
				const read = foe === null || model.tp - spent < cheapest ? EMPTY_COMBO
					: strike(world, model, cell, foe, x - fx[target]!, y - fy[target]!, model.tp - spent, mask)
				const damage = foe === null ? 0 : Math.min(foe.life, read.total)
				const combo = damage > 0 ? read : EMPTY_COMBO
				const tp = spent + combo.tp
				const score = world.objective.score({
					damage, heal: 0, shield: 0, exposed: 0, kills: foe !== null && damage > 0 && damage >= foe.life, won: false,
					progress, tpSpent: tp, boostsCast: 0, allyHeal, allyBoost
				}) - death
				if (best === null || (best.score - score || danger - best.danger || tp - best.tp || mp - best.mp || order - best.order) < 0) {
					best = { cell, order, danger, lethal, score, tp, mp, target: damage > 0 ? target : -1, combo, damage, casts: capped }
				}
			}
		}
	})
	const chosen = best!
	const used = new Set<number>()
	for (const index of chosen.combo.items) used.add(index)
	for (const cast of chosen.casts) used.add(cast.aid.slot)
	const all = [...model.chips, ...model.aids.map((aid) => aid.chip)]
	const cooldowns = bulb.cooldowns.map((left, i) => used.has(i) ? cooldownAfterCast(all[i]!.cooldown) : Math.max(0, left - 1))
	return { bulb: { ...bulb, cell: chosen.cell, cooldowns }, target: chosen.target, damage: chosen.damage, casts: chosen.casts, lethal: chosen.lethal }
}

/** Une puce d'invocation que le faisceau peut lancer : son bulbe modélisé et ce qu'il apporte par lancer (`BookSummonValue.ts`). */
export interface SummonOption {
	readonly chip: Chip
	/** Indice de la puce dans `catalog.chips` (tableau des cooldowns de l'état simulé). */
	readonly chipIdx: number
	readonly model: BulbModel
	readonly worth: BulbWorth
}

/**
 * Cases où `chip` peut invoquer depuis `from`, comme le moteur (`State.summonEntity` : `Map.canUseAttack` = portée, motif de lancer ;
 * `Cell.available` = marchable et libre), dans un ordre fixe : dx puis dy croissants. La ligne de vue (`chip.needsLos`) n'est pas
 * vérifiée ici : `chooseSummonCell` ne la demande qu'aux cases classées en tête. Portées, motif et coordonnées (appels au jeu) lus une
 * fois (fiche 161).
 */
export function summonCells(chip: Chip, from: Cell, cellAt: (x: number, y: number) => Cell | null, free: (cell: Cell) => boolean): Cell[] {
	const cells: Cell[] = []
	const reach = chip.maxRange, least = chip.minRange, pattern = chip.launchType, x = from.x, y = from.y
	for (let dx = -reach; dx <= reach; dx++) {
		for (let dy = -reach; dy <= reach; dy++) {
			const range = Math.abs(dx) + Math.abs(dy)
			if (range < least || range > reach || !isCellInLaunchPattern(pattern, dx, dy)) continue
			const cell = cellAt(x + dx, y + dy)
			if (cell !== null && free(cell)) cells.push(cell)
		}
	}
	return cells
}

/**
 * Rayon de la zone d'une plante enracinée (Maïs, Piment) : sa zone d'éveil (`Entity.awakeningZone`, 3 dans le moteur) et la zone de son soin
 * (Pop-corn : cercle de rayon 3 autour d'elle). Elle ne soigne que les alliés qui finissent dans cette zone (`Team/PlantAwakening.ts`).
 */
export const PLANT_ZONE = 3

/** Plante enracinée qui soigne : un modèle sans PM (elle ne se déplace pas) qui a un soin pur. */
export function plantHeals(model: BulbModel): boolean {
	return model.mp <= 0 && model.aids.some((aid) => aid.kind === "heal")
}

/** `cell` est-elle dans la zone d'une plante posée sur `plant` (distance de Manhattan au plus `PLANT_ZONE`) ? */
export function inPlantZone(cell: Cell, plant: Cell): boolean {
	return Math.abs(cell.x - plant.x) + Math.abs(cell.y - plant.y) <= PLANT_ZONE
}

/**
 * Case d'invocation, sans simuler le bulbe : une case de `cells` (valides comme le moteur, `summonCells`) NON mortelle pour lui (danger
 * de la case < ses PV) d'abord ; pour une plante qui soigne (`plantHeals`), puis une case dont ma case finale `from` est dans la zone
 * (`inPlantZone` : sinon son soin ne me touche pas) ; puis la plus proche d'un ennemi vivant (`foes` : il frappe plus tôt), puis la première de `cells`.
 * `visible` (ligne de vue de l'invocation) n'est demandée que dans cet ordre, jusqu'à la première case visible : même choix que
 * filtrer d'abord. Null sans case. Coordonnées des ennemis et de chaque case (appels au jeu) lues une fois (fiche 161).
 */
export function chooseSummonCell(
	cells: readonly Cell[], model: BulbModel, foes: readonly Cell[], danger: (cell: Cell) => number, visible: (cell: Cell) => boolean,
	from?: Cell
): Cell | null {
	const fx = foes.map((foe) => foe.x), fy = foes.map((foe) => foe.y)
	const zoned = from !== undefined && plantHeals(model)
	const ranked = cells.map((cell, order) => {
		const x = cell.x, y = cell.y
		let reach = Number.POSITIVE_INFINITY
		for (let i = 0; i < fx.length; i++) reach = Math.min(reach, Math.abs(x - fx[i]!) + Math.abs(y - fy[i]!))
		return { cell, order, lethal: danger(cell) >= model.life, out: zoned && !inPlantZone(cell, from!), reach }
	})
	ranked.sort((a, b) => Number(a.lethal) - Number(b.lethal) || Number(a.out) - Number(b.out) || a.reach - b.reach || a.order - b.order)
	for (const entry of ranked) if (visible(entry.cell)) return entry.cell
	return null
}
