// @version:5.8
// file version: 10
import { LOG_CONTEXT, log } from "../../Toolbox/Logger.js"
import { isLaser, laserBalance } from "../Context/LaserLine.js"
import { laserHitsFrom } from "../Context/LaserShot.js"
import { toCandidate } from "../Context/ShotPlan.js"
import type { SimEnemy, TurnStep } from "./BeamTypes.js"
import { otherCells } from "./BookZoneSum.js"
import type { Buff, Catalog } from "./BookCatalog.js"
import { netDamage } from "./TacticalScore.js"
import { type TacticalPlan, type WeaponSegment, weaponSegmentsOf } from "./TacticalTypes.js"
import type { BeamRun } from "./BookOptions.js"

/** Plan exécutable du tour tiré du meilleur enchaînement du faisceau (`toPlan`) : actions, tirs laser vérifiés, tours suivants. */

/**
 * Laser : le faisceau ne simule pas la ligne. Le plan est écarté (`planWithBook` prend alors le plan suivant du faisceau) si la ligne
 * touche un coffre, ou si les alliés touchés coûtent plus que les ennemis ne rapportent ; sinon il note les alliés acceptés
 * pour la revérification avant tir. Pas d'optimisation de la visée dans le livre. Une suite (`followUp`) qui tire au laser est
 * écartée comme un plan à deux armes avec laser : sa ligne n'est pas vérifiée (sa cible peut changer à l'exécution).
 */
export function laserChecked(me: Me, plan: TacticalPlan): TacticalPlan | null {
	const segments = weaponSegmentsOf(plan)
	// Plan à deux armes dont l'une est un laser : la ligne n'est vérifiée que pour une arme, le plan est écarté (il cède au plan suivant du faisceau).
	if (segments.length > 1 && segments.some((segment) => isLaser(segment.weapon))) {
		log(() => "[Book] multi-weapon plan with a laser: fallback", LOG_CONTEXT.PLANNING)
		return null
	}
	if (plan.followUp !== undefined && plan.followUp.weaponSegments.some((segment) => isLaser(segment.weapon))) {
		log(() => "[Book] follow-up with a laser: fallback", LOG_CONTEXT.PLANNING)
		return null
	}
	if (plan.weapon === null || plan.weaponShots === 0 || !isLaser(plan.weapon)) return plan
	const hits = laserHitsFrom(me, plan.shotCell, plan.target.cell, plan.weapon)
	const item = toCandidate(plan.weapon, false, me.strength)
	const balance = item === null ? 0 : laserBalance(hits, plan.weaponShots, (entity) => netDamage(item, entity), plan.target)
	// Dégâts de la cible du laser seulement : ceux de la suite ne compensent pas les alliés touchés par la ligne.
	if (hits.chests.length > 0 || plan.usefulDamage - (plan.followUp?.usefulDamage ?? 0) + balance <= 0) {
		log(() => `[Book] laser line ${hits.chests.length > 0 ? "hits a chest" : `costs more on allies (balance ${balance})`}: fallback`,
			LOG_CONTEXT.PLANNING)
		return null
	}
	return { ...plan, laserAllies: hits.allies.map((ally) => ally.id) }
}

/**
 * Tours simulés après le tour 1 du meilleur enchaînement : leur nombre, la première arme qu'ils utilisent (suite comprise) et, pour
 * chacun, ses dégâts prévus (suite comprise), sa force (base, boosts actifs dont ceux de mes bulbes simulés, boosts lancés) et les
 * caractéristiques que je m'y booste moi-même (`own` : mes boosts lancés à ce tour ou avant, durée le tour du lancer compris, fiche 308), ses
 * PT (`tp` : début de tour + boost de PT lancé) et les boosts que je m'y lance (`cast` : caractéristique, coût en PT ; fiche 311) :
 * `TacticalPlan.later`.
 */
export function laterOf(catalog: Catalog, steps: readonly TurnStep[]): NonNullable<TacticalPlan["later"]> {
	const items = catalog.book.items
	const planned = steps.slice(1).map((step, i) => {
		let strength = catalog.base.strength
		for (const buff of step.plan.state.buffs) if (buff.stat === "strength") strength += buff.value
		for (const buff of step.plan.variant.buffs) if (buff.stat === "strength") strength += buff.value
		const own = new Set<Buff["stat"]>()
		for (let j = 0; j <= i + 1; j++) for (const boost of steps[j]!.boosts) if (boost.turns > i + 1 - j) own.add(boost.stat)
		const cast = step.boosts.map((boost) => ({ stat: boost.stat, cost: boost.cost }))
		return {
			damage: step.outcome.damage, strength, tp: step.plan.state.tp + step.tpGain,
			...(own.size === 0 ? {} : { own: [...own] }), ...(cast.length === 0 ? {} : { cast })
		}
	})
	for (const step of steps.slice(1)) {
		const index = [...step.combo.items, ...(step.follow?.combo.items ?? [])].find((i) => items[i]!.isWeapon)
		if (index !== undefined) return { turns: steps.length - 1, weapon: items[index]!.ref as Weapon, planned }
	}
	return { turns: steps.length - 1, weapon: null, planned }
}

/**
 * Segments d'arme d'un combo : les indices d'arme consécutifs (l'ordre du combo est l'ordre joué). `aimOf` : case visée d'un item d'éclaboussure
 * d'arme (`BookAim.ts`) ; introuvable, ses tirs sont retirés du plan.
 */
function segmentsOf(items: Catalog["book"]["items"], combo: TurnStep["combo"], aimOf: (index: number) => Cell | null = () => null): WeaponSegment[] {
	const segments: WeaponSegment[] = []
	let previous = -1
	for (const i of combo.items) {
		if (!items[i]!.isWeapon) continue
		const last = segments[segments.length - 1]
		if (i === previous && last !== undefined) segments[segments.length - 1] = { ...last, shots: last.shots + 1 }
		else if (items[i]!.splash === undefined) segments.push({ weapon: items[i]!.ref as Weapon, shots: 1 })
		else {
			const cell = aimOf(i)
			if (cell === null) continue
			segments.push({ weapon: items[i]!.ref as Weapon, shots: 1, cell })
		}
		previous = i
	}
	return segments
}

/** Puces d'un combo et leurs cases visées sans le 1er lancer de `chip` (l'échange, joué dans sa propre phase). */
function withoutChip(listed: { chips: Chip[]; aims: Array<Cell | null> | undefined }, chip: Chip): { chips: Chip[]; aims: Array<Cell | null> | undefined } {
	const at = listed.chips.indexOf(chip)
	if (at < 0) return listed
	const aims = listed.aims?.filter((_, i) => i !== at)
	return { chips: listed.chips.filter((_, i) => i !== at), aims: aims?.some((cell) => cell !== null) ? aims : undefined }
}

/**
 * Plan du tour 1 d'un enchaînement. `enemies` : tous les ennemis de l'état (`state`, contrôle de l'exécution) ; cible d'un plan sans tir :
 * l'ennemi le plus proche, un bulbe de soutien (fiche 160) après les autres.
 */
export function toPlan(me: Me, catalog: Catalog, step: TurnStep, enemies: Entity[], depth: number, cut: string | null, score: number,
	later: NonNullable<TacticalPlan["later"]>, aimCell: BeamRun["aimCell"], boostCell: BeamRun["boostCell"], careCell: BeamRun["careCell"]): TacticalPlan {
	const items = catalog.book.items
	// Arme de zone visée à côté de la cible : la case retenue par le faisceau pour ce couple, comme pour une puce (`chipsOn`).
	const weaponAim = (target: SimEnemy) => (index: number): Cell | null => aimCell(step.shotCell, target.cell, index, otherCells(step.plan.state.enemies, target))
	const segments = segmentsOf(items, step.combo, step.target === null ? undefined : weaponAim(step.target))
	const supports = new Set(step.plan.state.enemies.filter((enemy) => enemy.support === true).map((enemy) => enemy.enemy.id))
	const nearest = [...enemies].sort((a, b) => Number(supports.has(a.id)) - Number(supports.has(b.id)) || me.distance(a) - me.distance(b))[0]!
	// Puce de zone visée sur une autre case que la cible : la case retenue par le faisceau pour ce couple (case de tir, case ennemie) et les
	// autres ennemis vivants de l'état (fiche 145 : la plus riche en ennemis touchés).
	const chipsOn = (combo: TurnStep["combo"], target: SimEnemy): { chips: Chip[]; aims: Array<Cell | null> | undefined } => {
		const chipItems = combo.items.filter((i) => !items[i]!.isWeapon)
		const others = otherCells(step.plan.state.enemies, target)
		const aims = chipItems.map((i) => items[i]!.splash !== undefined ? aimCell(step.shotCell, target.cell, i, others) : null)
		return { chips: chipItems.map((i) => items[i]!.ref as Chip), aims: aims.some((cell) => cell !== null) ? aims : undefined }
	}
	const listed = step.target === null ? { chips: step.combo.items.filter((i) => !items[i]!.isWeapon).map((i) => items[i]!.ref as Chip), aims: undefined }
		: chipsOn(step.combo, step.target)
	// Inversion (`BookSwap.ts`) : sa propre phase, avant les autres puces (`TacticalPlan.swap`) ; hors de la liste des puces offensives.
	const swap = step.plan.swap
	const own = swap === undefined ? listed : withoutChip(listed, swap.chip)
	// Suite (cible achevée, puis un 2e ennemi depuis la même case) : ses puces, leurs cases visées et ses segments d'arme.
	const follow = step.follow === null ? null
		: { ...chipsOn(step.follow.combo, step.follow.target), segments: segmentsOf(items, step.follow.combo, weaponAim(step.follow.target)) }
	// Réduction d'effets (fiche 152) : 1re puce offensive, sur son ennemi (la cible du tir), avant les tirs qu'elle sert.
	const release = step.plan.variant.release
	const releaseTarget = release === undefined ? undefined : step.plan.state.enemies.find((enemy) => enemy.enemy.id === release.enemyId)?.enemy
	// Boost visé (fiche 200) : sa case visée, de la case de tir (PT) ou de ma case de départ (PM, 1re action) ; introuvable, il n'est pas lancé.
	const cellOf = (boost: TurnStep["boosts"][number]): Cell | null => boost.aimed === undefined ? null
		: boostCell(boost.aimed, boost.stat === "mp" ? step.plan.state.cell : step.shotCell, step.plan.state)
	const boosts = step.boosts.filter((boost) => boost.stat !== "mp" && (boost.aimed === undefined || cellOf(boost) !== null))
	const boostChips = boosts.map((boost) => boost.chip)
	const boostCells = boosts.map(cellOf)
	const mpBoost = step.boosts.find((boost) => boost.stat === "mp")
	const mpCell = mpBoost === undefined ? null : cellOf(mpBoost)
	// Soutien visé (Perfusion, `BeamAimedCare.ts`) : sa case visée depuis la case de tir ; introuvable, il n'est pas lancé.
	const careCells = step.supports.map((support) => support.aim === undefined ? null : careCell(support, step.shotCell, step.plan.state))
	const cared = step.supports.filter((support, i) => support.aim === undefined || careCells[i] !== null)
	const protectionCells = careCells.filter((cell, i) => step.supports[i]!.aim === undefined || cell !== null)
	return {
		target: step.target?.enemy ?? releaseTarget ?? nearest, shotCell: step.shotCell, destination: step.finalCell,
		beforeMp: step.beforeMp, afterMp: step.afterMp,
		weapon: segments[0]?.weapon ?? null, weaponShots: step.combo.weaponShots, weaponSegments: segments.length > 1 || segments.some((segment) => segment.cell !== undefined) ? segments : undefined,
		chips: release === undefined ? own.chips : [release.item.chip, ...own.chips],
		chipAims: release === undefined || own.aims === undefined ? own.aims : [null, ...own.aims],
		followUp: step.follow === null || follow === null ? undefined : {
			target: step.follow.target.enemy, chips: follow.chips, chipAims: follow.aims, weaponSegments: follow.segments, usefulDamage: step.follow.damage
		},
		protection: cared.map((support) => support.chip),
		...(protectionCells.some((cell) => cell !== null) ? { protectionCells } : {}),
		allySupports: step.allyAid === null ? undefined : [{ chip: step.allyAid.chip, ally: step.allyAid.ally.entity, kind: step.allyAid.kind }],
		boost: boostChips.length > 0 ? { chips: boostChips, tpGain: step.tpGain, ...(boostCells.some((cell) => cell !== null) ? { cells: boostCells } : {}) } : undefined,
		mpBoost: mpBoost === undefined || (mpBoost.aimed !== undefined && mpCell === null) ? undefined
			: { chip: mpBoost.chip, gain: mpBoost.gain, ...(mpCell === null ? {} : { cell: mpCell }) },
		...(step.plan.leap === undefined ? {} : { leap: { chip: step.plan.leap.item.chip, from: step.plan.leap.route.from, to: step.plan.leap.route.to } }),
		...(swap === undefined ? {} : { swap: { chip: swap.chip, from: swap.from, to: swap.to } }),
		summon: step.summon === null ? undefined : { chip: step.summon.chip, cell: step.summon.cell },
		tpUsed: step.tpUsed, usefulDamage: step.outcome.damage, danger: step.danger, score,
		searchStatus: `book beam depth ${depth}${cut ? `; cut: ${cut}` : ""}`, later,
		state: { turn: Fight.turn, enemies: enemies.map((enemy) => ({ enemy, cell: enemy.cell })) }
	}
}
