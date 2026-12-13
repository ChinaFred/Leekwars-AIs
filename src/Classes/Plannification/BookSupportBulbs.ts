// @version:5.8
// file version: 5
import { statEffectOf } from "../Context/StatEffects.js"
import { isSummon } from "../Context/Targets.js"
import type { ThreatMap } from "../Context/ThreatMap.js"
import { blowOf } from "./BeamFacts.js"
import { NOT_SURE, followSureKill, sureInWorld, sureKill } from "./BeamKill.js"
import type { Plan, ShackleMark, SimEnemy, TurnStep } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { shieldKindOf } from "./BookShieldReading.js"
import { bookStateTargets } from "./BookTargetCap.js"

/**
 * Bulbes de soutien ennemis (fiche 160). La règle des cibles (`Targets.targetEnemies`) écarte une invocation ennemie qui n'a pas pu me toucher.
 * Le livre garde dans son état celle qui a lancé sur une de ces cibles un effet encore actif que le faisceau lit : bouclier (`shieldKindOf`) ou
 * boost de force, magie, PT ou PM (ce que relit le danger d'un ennemi). Moteur (`Entity.die`) : à sa mort, les effets qu'elle a lancés quittent
 * leurs porteurs. Le faisceau le lit ainsi : ses effets lus et ses relances sortent des boucliers de leur porteur dès l'état où elle est morte
 * (`BookEnemyModel.shieldAt`, `BeamFacts.goneOf`) et dès la suite du tour qui la tue (`BeamFollow`) ; ses boosts deviennent des entraves de même valeur sur
 * leur porteur pour leurs phases restantes (`deathMarksOf`, chemin de la fiche 152 à 100 %, irréductibles compris) ; son soin de son invocateur
 * (fiche 142, `BeamEnv.nurses`) s'arrête. Mes coups sur elle ne valent que par les PV qu'ils lui retirent (`SimEnemy.support`, `blowOf` : ni dégâts
 * crédités ni prime) : c'est le garde-fou d'origine du filtre (avant lui, 1 776 dégâts sur des bulbes inoffensifs). Ni zone de progrès
 * (`walkOf`), ni cible de mes bulbes simulés. Un bulbe sans tel effet reste hors de l'état. Son invocateur doit être un poireau cible : elle meurt
 * avec lui (`BeamFacts.wins` reste juste) et le plafond de cibles peut toujours l'écarter (fiche 157, aucune coupure « enemies bound » de plus).
 */

/** Ce que la mort d'un bulbe de soutien retire à un de ses porteurs : boucliers lus au tour réel (journal), boosts en entraves. */
export interface SupportCarrier {
	readonly id: number
	readonly name: string
	readonly absolute: number
	readonly relative: number
	/** Boosts lus sur le porteur, en entraves de même valeur : phases adverses qu'ils couvrent encore après mon tour réel (les siens tombent au début de son tour). */
	readonly boosts: readonly ShackleMark[]
}

export interface SupportBulb { readonly bulb: Entity; readonly carriers: readonly SupportCarrier[] }

/** Caractéristiques dont un boost change le danger d'un ennemi (`BookEnemyModel.weakenedDangerOf`, comme la fiche 152). */
const DANGER_STATS = new Set<string>(["strength", "magic", "tp", "mp"])

/**
 * Bulbes de soutien parmi les invocations vivantes `living` hors des cibles `eligible` : effets actifs lus sur chaque cible (`effectsOf`, une
 * lecture par cible, partagée avec l'état racine) dont le lanceur (objet ou identifiant) est l'une d'elles ; invocateur (`getSummoner`, 15
 * opérations) lu pour ces seules lanceuses. Rien à lire sans invocation écartée.
 */
export function supportBulbsOf(living: readonly Entity[], eligible: readonly Entity[], effectsOf: (enemy: Entity) => readonly Effect[]): SupportBulb[] {
	if (eligible.length >= living.length) return []
	const ids = new Set(eligible.map((enemy) => enemy.id))
	const excluded = new Map<number, Entity>()
	for (const enemy of living) if (!ids.has(enemy.id) && isSummon(enemy)) excluded.set(enemy.id, enemy)
	if (excluded.size === 0) return []
	const found = new Map<number, Map<number, { name: string; absolute: number; relative: number; boosts: ShackleMark[] }>>()
	for (const carrier of eligible) {
		for (const effect of effectsOf(carrier)) {
			const caster = typeof effect.caster === "object" && effect.caster !== null ? effect.caster.id : effect.caster
			if (typeof caster !== "number" || !excluded.has(caster) || !(effect.value > 0) || !(effect.turns > 0 || effect.turns === -1)) continue
			const shield = shieldKindOf(effect.type)
			const line = shield === null ? statEffectOf(effect.type) : null
			if (shield === null && (line === null || line.sign < 0 || !DANGER_STATS.has(line.stat))) continue
			let carriers = found.get(caster)
			if (carriers === undefined) found.set(caster, carriers = new Map())
			let entry = carriers.get(carrier.id)
			if (entry === undefined) carriers.set(carrier.id, entry = { name: carrier.name, absolute: 0, relative: 0, boosts: [] })
			if (shield !== null) {
				if (shield.relative) entry.relative += shield.sign * effect.value
				else entry.absolute += shield.sign * effect.value
			} else {
				entry.boosts.push({ item: -1, stat: line!.stat, value: effect.value, turns: effect.turns < 0 ? Number.POSITIVE_INFINITY : effect.turns, stacks: true })
			}
		}
	}
	const leeks = new Set(eligible.filter((enemy) => !isSummon(enemy)).map((enemy) => enemy.id))
	const supports: SupportBulb[] = []
	for (const [id, carriers] of found) {
		const bulb = excluded.get(id)!
		const owner = bulb.summoner
		if (owner === null || owner === undefined || !leeks.has(owner.id)) continue
		supports.push({ bulb, carriers: [...carriers].map(([carrier, entry]) => ({ id: carrier, ...entry })) })
	}
	return supports
}

/** Ennemis de l'état du livre (`BookPlanner.planBeam`) : cibles et bulbes de soutien sous le plafond, valeurs sans eux, effets lus une fois. */
export interface BookEnemies {
	/** Ennemis de l'état : les cibles, puis les bulbes de soutien gardés sous le plafond (`bookStateTargets`). */
	readonly enemies: Entity[]
	/** Ennemis écartés par le plafond qui ne meurent avec aucune cible gardée (`CappedTargets.outside`) : la victoire de l'état les attend. */
	readonly outside: number
	/** Les mêmes sans les bulbes de soutien : PV des ennemis visés que lisent les valeurs de mes bulbes (`bulbLifeOf`, `friendsOf`). */
	readonly foes: Entity[]
	/** Bulbes de soutien gardés, par identifiant (`BeamEnv.supports`). */
	readonly supports: ReadonlyMap<number, SupportBulb>
	/** Un bulbe de soutien gardé a boosté un porteur : sa mort l'entrave (`deathMarksOf`), la phase adverse du tour réel se relit. */
	readonly boosted: boolean
	/** Effets d'un ennemi (`getEffects`, 25 opérations), lus une fois par recherche. */
	effectsOf(enemy: Entity): readonly Effect[]
}

/** Ennemis de l'état du livre ; null : ligne rouge `enemies bound` (`bookStateTargets`), le repli joue. */
export function bookEnemiesOf(living: readonly Entity[], eligible: Entity[], me: Entity, threat: ThreatMap, pinned?: number): BookEnemies | null {
	const read = new Map<number, readonly Effect[]>()
	const effectsOf = (enemy: Entity): readonly Effect[] => {
		let effects = read.get(enemy.id)
		if (effects === undefined) read.set(enemy.id, effects = enemy.effects ?? [])
		return effects
	}
	const found = supportBulbsOf(living, eligible, effectsOf)
	const capped = bookStateTargets(found.length === 0 ? eligible : [...eligible, ...found.map((support) => support.bulb)], me, threat, pinned)
	if (capped === null) return null
	const { enemies, outside } = capped
	const supports = new Map<number, SupportBulb>()
	let boosted = false
	for (const support of found) {
		if (!enemies.includes(support.bulb)) continue
		supports.set(support.bulb.id, support)
		boosted ||= support.carriers.some((carrier) => carrier.boosts.length > 0)
	}
	return { enemies, outside, foes: supports.size === 0 ? enemies : enemies.filter((enemy) => !supports.has(enemy.id)), supports, boosted, effectsOf }
}

/** Le bulbe de soutien `bulb` a-t-il boosté un porteur ? Sa mort l'entrave (`deathMarksOf`). */
export function boostsOn(env: BeamEnv, bulb: SimEnemy): boolean {
	return bulb.support === true && env.supports?.get(bulb.enemy.id)?.carriers.some((carrier) => carrier.boosts.length > 0) === true
}

/**
 * Entraves que la mort sûre (`BeamKill.sureKill`, comme `finishedOf` : dans le monde de l'étape, `sureInWorld`, fiche 188 ; au tour simulé,
 * dans le monde tué, `killed`) des bulbes de soutien que vise le plan `p` (cible, cible de la suite) pose sur leurs porteurs vivants pour la
 * phase adverse qui suit : leurs boosts, aux phases qu'ils couvrent encore au tour `p.k`. Null : aucune.
 */
export function deathMarksOf(env: BeamEnv, p: Plan, killed = false): Map<number, ShackleMark[]> | null {
	if (env.supports === undefined) return null
	let marks: Map<number, ShackleMark[]> | null = null
	const world = killed || sureInWorld(env, p.k)
	const fall = (target: SimEnemy, combo: Plan["combo"], net: number, followed: boolean): void => {
		const support = target.support === true ? env.supports!.get(target.enemy.id) : undefined
		// Au tour simulé, la cible d'une suite ou d'un tir seul n'est tuée que dans le monde tué ; la cible achevée d'une suite l'est toujours.
		if (support === undefined || !(world || (!followed && p.follow !== undefined))) return
		const before = blowOf(target, combo, net).before
		if ((followed ? followSureKill(env, p, before) : sureKill(env, p.state, p.k, p.variant, combo, target, before)) === NOT_SURE) return
		for (const carrier of support.carriers) {
			for (const boost of carrier.boosts) {
				if (boost.turns - p.k > 0) {
					marks ??= new Map()
					const list = marks.get(carrier.id)
					const mark = { ...boost, turns: boost.turns - p.k }
					if (list === undefined) marks.set(carrier.id, [mark]); else list.push(mark)
				}
			}
		}
	}
	if (p.target !== null) fall(p.target, p.combo, p.net, false)
	if (p.follow !== undefined) fall(p.follow.target, p.follow.combo, p.follow.net, true)
	return marks
}

/** Groupe de diversité commun aux étapes qui visent d'abord un bulbe de soutien (`supportGroupOf`) : aucun groupe d'actions ne commence par `~`. */
export const SUPPORT_GROUP = "~support"

/**
 * Groupe de diversité d'une étape (`selectTop`) : celles qui visent d'abord un bulbe de soutien n'en forment qu'un, une seule prend une place
 * par le meilleur de groupe (les autres, par leur score). Sans cela, chaque (bulbe, combo) en prenait une et chassait un meilleur enchaînement
 * (combat 55360498 tour 3 : trois tirs sur le bulbe, notés -75 à -92, chassaient l'attente en 134 et son tour 2 à 181,8 de dégâts), comme
 * les réductions d'effets de la fiche 152 (`releaseGroupOf`).
 */
export function supportGroupOf(step: TurnStep): string {
	return step.target?.support === true ? SUPPORT_GROUP : step.group
}

/**
 * Journal (`PLANNING`, sans appel au jeu), qui remplace `summons not targeted` : pour chaque bulbe de soutien gardé, ce que sa mort retire
 * (porteur, boucliers absolu/relatif lus, boosts, soin de son invocateur `nurses`, fiche 142), puis les invocations vivantes hors des cibles et
 * des bulbes gardés.
 */
export function supportLine(
	living: readonly Entity[], eligible: readonly Entity[], supports: ReadonlyMap<number, SupportBulb>,
	nurses: ReadonlyMap<number, ReadonlyArray<{ readonly id: number; readonly heal: number }>>
): string {
	const name = (entity: { readonly name: string; readonly id: number }): string => `${entity.name} #${entity.id}`
	const kept = [...supports.values()].map(({ bulb, carriers }) => {
		const heal = nurses.get(bulb.summoner?.id ?? -1)?.find((nurse) => nurse.id === bulb.id)?.heal
		return `${name(bulb)} (death: ${carriers.map((carrier) => name(carrier) +
			(carrier.absolute !== 0 || carrier.relative !== 0 ? ` shield ${carrier.absolute}/${carrier.relative}` : "") +
			carrier.boosts.map((boost) => ` ${boost.stat} ${boost.value}`).join("")).join(", ")}${heal === undefined ? "" : `, heal ${heal.toFixed(1)}`})`
	})
	const out = living.filter((enemy) => !eligible.includes(enemy) && !supports.has(enemy.id))
	return `[Book] enemy bulbs: support ${kept.length === 0 ? "none" : kept.join(", ")}; not targeted ${out.length === 0 ? "none" : out.map(name).join(", ")}`
}
