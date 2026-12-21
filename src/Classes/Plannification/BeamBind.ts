// @version:5.8
// file version: 5
import { type Combo, type CombatBook, EMPTY_COMBO, shapeOf } from "./CombatBook.js"
import type { Plan, Reread, TurnStep } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { castsAny } from "./BeamFacts.js"
import { stepOf } from "./BeamStep.js"
import { betterStep } from "./BeamRank.js"

/**
 * Entrave seule (Tranquillisant, Ralentissement, Bazooka au plutonium… : `CombatBook.bindLeek`, `bindSummon`) : aucun dégât, la table ne la
 * propose jamais. Elle devient un combo à 0 dégât sur sa cible, candidat de la case comme un tir (`expandTurn`), noté par son étape : le crédit
 * est celui de toute entrave (fiche 143, `BeamShackle.phaseEnemiesOf` : la part de la cible dans le danger des phases qu'elle couvre relue à
 * PT, PM, force, magie réduits ; moteur `EffectShackle*` : round(valeur × (1 + max(0, magie) / 100) × critique)). Le score tranche contre les
 * tirs : à magie faible, l'entrave ôte peu et un tir utile l'emporte. Vie max ôtée seule (Altération, Désintégration : `BookItem.nova`) : même
 * candidat, noté par le soin adverse qu'elle plafonne (`BeamNext.nextState` : au plus les PV manquants de la cible, moteur `EffectNovaDamage`) ;
 * rien contre une cible à PV pleins ou qui ne se soigne pas. Vulnérabilité sans dégâts (Électriseur mystérieux, J-Laser : `BookItem.poses`) :
 * même candidat, noté par mes coups des tours simulés suivants sur la cible vulnérable (`BeamNext.exposedAfter`).
 */

const NONE: readonly Combo[] = []
const memo = new WeakMap<CombatBook, Map<string, readonly Combo[]>>()

/**
 * Combos d'entrave seule lançables avec `tp` PT parmi les items `usable` (classe de case et masque des items prêts), contre une invocation
 * (`summoned`) ou un poireau, arme `held` en main : un combo par item, autant de lancers que permis s'il se cumule, sinon un (un lancer du même
 * item remplace l'effet du précédent, `Effect.createEffect`) ; changer d'arme coûte 1 PT. Mémoïsés par livre ; vide sans tel item.
 */
export function bindCombosOf(book: CombatBook, summoned: boolean, usable: number, tp: number, held: number): readonly Combo[] {
	const bits = usable & (summoned ? book.bindSummon : book.bindLeek)
	if (bits === 0) return NONE
	const budget = Math.min(Math.floor(tp), book.maxTp)
	const key = `${bits}|${summoned ? 1 : 0}|${budget}|${held}`
	let byKey = memo.get(book)
	if (byKey === undefined) memo.set(book, byKey = new Map())
	let combos = byKey.get(key)
	if (combos !== undefined) return combos
	const items = summoned && book.summonItems !== undefined ? book.summonItems : book.items
	const list: Combo[] = []
	items.forEach((item, i) => {
		if ((bits & (1 << i)) === 0) return
		const equip = item.isWeapon && i !== held ? 1 : 0
		// Vie max ôtée : instantanée, chaque lancer s'ajoute ; vulnérabilité ou entrave : si elle se cumule.
		const stacks = item.nova !== undefined || item.poses?.some((step) => step.stacks) === true || item.shackles?.some((step) => step.stacks) === true
		const casts = Math.min(item.uses, stacks ? Math.floor((budget - equip) / item.cost) : 1)
		if (casts < 1 || equip + item.cost > budget) return
		list.push({
			...EMPTY_COMBO, items: new Array<number>(casts).fill(i), tp: casts * item.cost + equip, weaponShots: item.isWeapon ? casts : 0,
			minRange: Math.max(item.minRange, item.selfRadius ? item.selfRadius + 1 : 0), maxRange: item.maxRange, needsLos: item.needsLos
		})
	})
	combos = list.length === 0 ? NONE : list
	byKey.set(key, combos)
	return combos
}

const NO_STEPS: readonly TurnStep[] = []

/**
 * Entrave ajoutée au plan d'un groupe raffiné du tour joué (`BeamRefine.refineGroups`), comme un soin ou un bouclier (`bestSupport`) : chaque
 * puce d'entrave seule prête (`mask`), lançable de la case de tir sur la cible du plan (classe de la case, `usableAt`), sauf si sa zone touche un
 * ami ou moi (`harms`), s'ajoute au combo. Avec les PT que le plan laisse : autant de lancers que permis si elle se cumule, sinon un. S'il n'en
 * laisse pas assez : un lancer, payé sur le combo relu à PT réduits (`reread`) ; le score tranche entre un tir de moins et l'entrave.
 * L'étape est notée par `stepOf` : la part de la cible dans le danger de ma case finale, relue à PT, PM, force, magie réduits pour la phase
 * adverse qui suit (`BeamShackle.phaseEnemiesOf`). Elle n'est rendue que si elle bat l'étape sans entrave (`betterStep` : score, puis moindre
 * danger de la case, puis moins de PT) : une entrave qui ne change ni l'un ni l'autre n'est pas lancée. Rien à essayer, donc, quand la case
 * finale est sans danger ou que la cible n'y a aucune part (`BeamEnv.partAt`) : l'entrave ne relit que la part de sa cible.
 * Une arme d'entrave (Bazooka au plutonium) s'ajoute de la même façon si le combo tire avec au plus une autre arme (2 armes au plus par
 * combo) : en main, elle tire avant l'autre arme ; sinon, après elle, et l'équiper coûte 1 PT de plus (`TacticalExecution` équipe chaque arme
 * au début de ses tirs, dans l'ordre du combo).
 * Rien pour un plan sans tir (l'entrave seule y est déjà candidate, `bindCombosOf`), un combo qui entrave déjà, une suite, une réduction
 * d'effets, un tour qui gagne. Une puce qui n'ôte que de la vie max (Altération) non plus : sa valeur, le soin adverse plafonné, ne se lit
 * qu'aux tours simulés suivants ; elle reste candidate seule.
 * Mesure (tournoi d'IA, manche Guerre du 18 décembre 2026, 478 combats à 8 contre 8, chaque tour entravé comparé aux tours voisins du même
 * poireau) : 2 PT ôtés coûtent 15 à 25 % des dégâts du tour d'un tank ou d'un poireau de force et jusqu'à la moitié des soins d'un soigneur ;
 * 1 PT ôté ne se voit pas. Avant : une entrave sans dégât n'était lancée que seule, jamais avec un tir.
 */
export function boundSteps(
	env: BeamEnv, base: TurnStep, mask: number, reread: (plan: Plan, tp: number) => Reread, harms: (combo: Combo, enemyIdx: number) => boolean
): readonly TurnStep[] {
	const book = env.catalog.book
	const plan = base.plan
	const target = plan.target
	if (target === null || plan.follow !== undefined || plan.variant.release !== undefined || base.outcome.won || !(base.danger > 0)) return NO_STEPS
	const summoned = target.enemy.summoned === true
	const binders = summoned ? book.bindSummon : book.bindLeek
	if (binders === 0 || castsAny(plan.combo, binders)) return NO_STEPS
	const shot = plan.shotCell
	const dx = shot.x - target.cell.x
	const dy = shot.y - target.cell.y
	const distance = Math.abs(dx) + Math.abs(dy)
	if (distance > book.maxDistance) return NO_STEPS
	const shape = shapeOf(dx, dy)
	const seen = book.usableAt(distance, true, shape) & mask & binders
	if (seen === 0) return NO_STEPS
	const blind = book.usableAt(distance, false, shape) & mask & binders
	const bits = seen === blind || env.lineOfSight(shot, target.cell) ? seen : blind
	if (bits === 0) return NO_STEPS
	if (env.partAt !== undefined && !(env.partAt(plan.finalCell, target.enemy.id, plan.k, plan.state.enemies) > 0)) return NO_STEPS
	// PT du combo : ceux de la variante, moins les soins et boucliers, le soutien d'allié et l'invocation du plan.
	const tp = plan.variant.tp - plan.supports.reduce((sum, support) => sum + support.cost, 0) - (plan.allyAid?.cost ?? 0) - (plan.summon?.option.chip.cost ?? 0)
	const left = tp - plan.combo.tp
	const items = summoned && book.summonItems !== undefined ? book.summonItems : book.items
	let steps: TurnStep[] | null = null
	for (let i = 0; i < items.length; i++) {
		const item = items[i]!
		if ((bits & (1 << i)) === 0 || item.uses < 1 || item.shackles === undefined) continue
		const held = item.isWeapon && i === plan.state.held
		// Arme d'entrave : 1 PT pour l'équiper si elle n'est pas en main.
		const equip = item.isWeapon && !held ? 1 : 0
		const cost = item.cost
		let combo = plan.combo
		let net = plan.net
		let casts = 1
		if (left >= cost + equip) {
			// Entrave non cumulable : un lancer du même item remplacerait le premier.
			if (item.shackles.some((step) => step.stacks)) casts = Math.min(item.uses, Math.floor((left - equip) / cost))
		} else {
			if (!(tp > cost + equip)) continue
			const next = reread(plan, tp - cost - equip)
			if (next.combo.items.length === 0 || next.follow !== undefined) continue
			combo = next.combo
			net = next.net
		}
		const added = new Array<number>(casts).fill(i)
		let order = [...combo.items, ...added]
		if (item.isWeapon) {
			const weapons = new Set(combo.items.filter((index) => items[index]!.isWeapon))
			if (weapons.size > 1) continue
			// Ordre joué : armes, puis puces ; l'arme en main tire la première.
			const firstChip = combo.items.findIndex((index) => !items[index]!.isWeapon)
			const at = held ? 0 : firstChip < 0 ? combo.items.length : firstChip
			order = [...combo.items.slice(0, at), ...added, ...combo.items.slice(at)]
		}
		const merged: Combo = {
			...combo, items: order, tp: combo.tp + casts * cost + equip, weaponShots: combo.weaponShots + (item.isWeapon ? casts : 0),
			minRange: Math.max(combo.minRange, item.minRange), maxRange: Math.min(combo.maxRange, item.maxRange), needsLos: combo.needsLos || item.needsLos
		}
		if (harms(merged, plan.enemyIdx)) continue
		env.budget.tick(2)
		const step = stepOf(env, { ...plan, combo: merged, net })
		if (betterStep(step, base) < 0) (steps ??= []).push(step)
	}
	return steps ?? NO_STEPS
}
