// @version:5.8
// file version: 2
import { type Combo, type CombatBook, EMPTY_COMBO } from "./CombatBook.js"

/**
 * Entrave seule (Tranquillisant, Ralentissement, Bazooka au plutonium… : `CombatBook.bindLeek`, `bindSummon`) : aucun dégât, la table ne la
 * propose jamais. Elle devient un combo à 0 dégât sur sa cible, candidat de la case comme un tir (`expandTurn`), noté par son étape : le crédit
 * est celui de toute entrave (fiche 143, `BeamShackle.phaseEnemiesOf` : la part de la cible dans le danger des phases qu'elle couvre relue à
 * PT, PM, force, magie réduits ; moteur `EffectShackle*` : round(valeur × (1 + max(0, magie) / 100) × critique)). Le score tranche contre les
 * tirs : à magie faible, l'entrave ôte peu et un tir utile l'emporte. Vie max ôtée seule (Altération, Désintégration : `BookItem.nova`) : même
 * candidat, noté par le soin adverse qu'elle plafonne (`BeamNext.nextState` : au plus les PV manquants de la cible, moteur `EffectNovaDamage`) ;
 * rien contre une cible à PV pleins ou qui ne se soigne pas.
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
		// Vie max ôtée : instantanée, chaque lancer s'ajoute.
		const stacks = item.nova !== undefined || item.shackles!.some((step) => step.stacks)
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
