// @version:5.8
// file version: 1
import { isCellInLaunchPattern } from "../Context/LaunchPattern.js"
import { featuresOf, infoOf } from "../Context/ShotPlan.js"
import { isSummon, isTurret } from "../Context/Targets.js"
import type { BookItem } from "./BookItem.js"
import { INVERT_ID } from "./BookItem.js"
import { type Combo, type CombatBook, SHAPE } from "./CombatBook.js"
import type { Catalog } from "./BookCatalog.js"
import type { KnownDanger } from "./BookEnemyModel.js"
import type { Plan, PreparedVariant, SimEnemy, SimState, TurnStep, Zone, ZoneCell } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { type StateFacts, blowOf, factsOf, fallenWith, stateDanger, withFreed, withoutFallen } from "./BeamFacts.js"
import { SURE_BY_ROLL, sureKill } from "./BeamKill.js"
import { stepOf } from "./BeamStep.js"
import type { TacticalContext } from "./TacticalTypes.js"

/**
 * Inversion jouée comme un saut sur la case de sa cible (« version légère »). Moteur relu (`EffectPermutation`, `State.invertEntities`,
 * `Attack.applyOnCell`) : je prends la case X de l'ennemi E, lui la mienne C, avant les autres effets du lancer (sa vulnérabilité de 20 % se pose
 * sur E déjà échangé) ; une cible STATIC ne bouge pas, un lanceur ou une cible DENSE refuse (rien consommé). Candidate au tour joué seulement, et
 * seulement si les tirs qui suivent, de X vers C, tuent E à coup sûr (jet minimal, `SURE_BY_ROLL`) : E mort, sa case d'arrivée ne compte plus et le
 * danger des autres ennemis reste celui de la carte, lu sur une zone élargie autour de X (`TacticalContext.swapZone`, comme un saut) sans la part
 * de E ni son corps (`withoutFallen`, `withFreed`). Lecture de la table : C et X sont alignés (lancer en ligne), la classe de X vers C (distance,
 * vue, ligne) est celle de C vers X ; vue exigée dans les deux sens. Exclus plutôt qu'approchés : invocation, tourelle, cible statique ou dense,
 * moi statique ou dense, variante à saut, à boost de PM, visée ou à réduction d'effets, tout item de combo à zone autour de sa case visée (ma
 * case C, où est E, peut toucher mes alliés), d'éclaboussure ou qui déplace (poussée, attraction, saut, échange, propagation), suite sur un autre
 * ennemi, soutien, aide et invocation.
 */

/** États du moteur (`EntityState` : DENSE = 6, STATIC = 11), lus dans `Entity.states`. */
const STATE_DENSE = 6
const STATE_STATIC = 11
/** Effets qui déplacent une entité ou étendent le lancer (TELEPORT 10, INVERT 11, PROPAGATION 43, ATTRACT 46, PUSH 51, REPEL 53) : hors combo. */
const MOVING: ReadonlySet<number> = new Set([10, INVERT_ID, 43, 46, 51, 53])
/** Zone « case seule » (moteur `Area.TYPE_SINGLE_CELL`) : la seule permise aux items d'un combo d'échange. */
const AREA_SINGLE_CELL = 1

const NO_STEPS: readonly TurnStep[] = []

/**
 * Zone d'échange par ennemi pour le faisceau (`BeamEnv.swapZone`), ou null sans item d'échange ou sans lecture de l'observation : cases de
 * `TacticalContext.swapZone` (coût depuis la case de l'ennemi), leur danger versé à `known` (comme un saut, `BookLeap.leapsOf`) ; null pour cet
 * ennemi si la zone ou sa carte est tronquée ou si un danger est inconnu. Demandée seulement pour une cible que le livre tue à coup sûr.
 */
export function swapsOf(context: TacticalContext, catalog: Catalog, known: Map<number, KnownDanger>): ((enemy: Entity) => Zone | null) | null {
	if (catalog.book.swapBits === 0 || context.swapZone === undefined) return null
	const read = context.swapZone
	const memo = new Map<number, Zone | null>()
	return (enemy) => {
		const kept = memo.get(enemy.id)
		if (kept !== undefined) return kept
		let zone: Zone | null = null
		const found = read(enemy)
		if (found !== null && !found.reachable.truncated && !found.threat.truncated && !found.threat.inputsTruncated) {
			const cells: ZoneCell[] = []
			const extra: KnownDanger[] = []
			let unknown = false
			for (const entry of found.reachable.entries()) {
				cells.push({ cell: entry.cell, cost: entry.cost })
				if (known.has(entry.cell.id)) continue
				const danger = found.threat.dangerAt(entry.cell)
				if (danger === null || !Number.isFinite(danger) || danger < 0) { unknown = true; break }
				extra.push({ cell: entry.cell, x: entry.x, y: entry.y, danger, parts: found.threat.breakdownAt(entry.cell), source: found.threat })
			}
			if (!unknown) {
				for (const entry of extra) known.set(entry.cell.id, entry)
				zone = { cells, byKey: new Map(cells.map((entry, i) => [entry.cell.x * 4096 + entry.cell.y, i])) }
			}
		}
		memo.set(enemy.id, zone)
		return zone
	}
}

/** Items du livre permis dans un combo d'échange : case seule, sans éclaboussure ni effet qui déplace ; par livre. */
const pointMasks = new WeakMap<CombatBook, number>()
function pointBitsOf(book: CombatBook): number {
	let bits = pointMasks.get(book)
	if (bits === undefined) {
		bits = 0
		book.items.forEach((item, i) => {
			const ref = item.ref
			if (ref === undefined || item.splash !== undefined || item.swap === true || infoOf(ref).area !== AREA_SINGLE_CELL) return
			if (featuresOf(ref).some((feature) => MOVING.has(feature.type))) return
			bits! |= 1 << i
		})
		pointMasks.set(book, bits)
	}
	return bits
}

/** Masque d'un combo d'échange : les items prêts de `mask` permis (`pointBitsOf`) et les items d'échange. */
export function swapMaskOf(book: CombatBook, mask: number): number {
	return (mask & pointBitsOf(book)) | book.swapBits
}

/** Entité qu'un état rend immobile ou indéplaçable pour l'échange (`STATIC`, `DENSE`), états lus une fois. */
function anchored(entity: Entity): boolean {
	const states = entity.states ?? []
	return states.includes(STATE_DENSE) || states.includes(STATE_STATIC)
}

/** Ennemi avec qui échanger : poireau vivant, ni invocation, ni bulbe de soutien, ni tourelle, ni statique, ni dense. */
function swappable(enemy: SimEnemy): boolean {
	const entity = enemy.enemy
	return enemy.life > 0 && enemy.support !== true && entity.summoned !== true && !isSummon(entity) && !isTurret(entity) && entity.isStatic !== true &&
		!anchored(entity)
}

/** Case de lancer C de l'échange sur la cible en X : son entrée de zone, sa distance à X et la vue (les deux sens). */
interface CastCell { readonly entry: ZoneCell; readonly distance: number; readonly los: boolean }

/**
 * Cases de lancer sur la cible en `to` : marche du tour sans saut, à mes PM, alignées sur elle (lancer en ligne : seule la ligne garde la même
 * classe dans les deux sens), à la portée et au motif de `item`, vue exigée dans les deux sens (`lineOfSight` de C vers X et de X vers C, que
 * mes tirs suivants lisent) ; par coût croissant.
 */
function castCells(env: BeamEnv, zone: Zone, mp: number, item: BookItem, to: Cell, maxDistance: number): CastCell[] {
	const found: CastCell[] = []
	env.budget.tick(zone.cells.length)
	for (const entry of zone.cells) {
		if (entry.leap !== undefined || entry.cost > mp) continue
		const dx = to.x - entry.cell.x
		const dy = to.y - entry.cell.y
		if (dx !== 0 && dy !== 0) continue
		const distance = Math.abs(dx) + Math.abs(dy)
		if (distance < Math.max(1, item.minRange) || distance > item.maxRange || distance > maxDistance) continue
		if (!isCellInLaunchPattern(item.launchType, dx, dy)) continue
		const los = env.lineOfSight(entry.cell, to) && env.lineOfSight(to, entry.cell)
		if (item.needsLos && !los) continue
		found.push({ entry, distance, los })
	}
	return found.sort((a, b) => a.entry.cost - b.entry.cost)
}

/** Combo d'échange lu pour une classe (distance, vue) et la certitude de sa mise à mort. */
interface SwapRead { readonly combo: Combo; readonly net: number; readonly kills: boolean }

/**
 * Étapes d'échange du tour joué (`expandTurn`, k = 0) : par item d'échange prêt, ennemi échangeable et variante sans saut, boost de PM, boost visé
 * ni réduction d'effets, la case de lancer la moins chère dont la table (items `pointBitsOf` + l'échange, aux PT de la variante) donne un combo qui
 * lance l'échange une fois et tue la cible au jet minimal ; puis la zone d'échange de la cible (`BeamEnv.swapZone`, null : aucune étape). Deux
 * étapes : rester sur X, et la case de moindre danger (sans la part de la cible ni son corps ; puis de moindre coût) à mes PM restants si elle bat
 * X (repli permis). Notées par `stepOf`, sans soutien ni suite.
 */
export function swapSteps(
	env: BeamEnv, state: SimState, prepared: readonly PreparedVariant[], alive: readonly SimEnemy[], mask: number, zone: Zone, startDistance: number
): readonly TurnStep[] {
	const zoneOf = env.swapZone
	const book = env.catalog.book
	if (zoneOf === undefined || book.swapBits === 0 || anchored(env.me) || env.me.isStatic === true) return NO_STEPS
	const plains = prepared.filter((pv) => pv.variant.leap === undefined && pv.variant.release === undefined && pv.variant.aim === undefined &&
		pv.variant.mpGain === 0)
	const steps: TurnStep[] = []
	let facts: StateFacts | null = null
	for (let index = 0; index < book.items.length; index++) {
		if ((book.swapBits & (1 << index)) === 0) continue
		const item = book.items[index]!
		const chip = item.ref as Chip
		if (state.cooldowns[env.catalog.chipIndex.get(chip)!] !== 0 || item.cost > state.tp) continue
		const allowed = (mask & pointBitsOf(book)) | (1 << index)
		for (let e = 0; e < alive.length; e++) {
			const enemy = alive[e]!
			if (!swappable(enemy)) continue
			const to = enemy.cell
			const casts = castCells(env, zone, state.mp, item, to, book.maxDistance)
			if (casts.length === 0) continue
			for (const pv of plains) {
				if (!(pv.variant.tp >= item.cost)) continue
				const resolved = pv.resolved[e]!
				const reads = new Map<number, SwapRead>()
				let cast: CastCell | null = null
				let read: SwapRead | null = null
				for (const candidate of casts) {
					const key = candidate.distance * 2 + (candidate.los ? 1 : 0)
					let found = reads.get(key)
					if (found === undefined) {
						env.budget.tick(1)
						const combo = resolved.table.read({ distance: candidate.distance, los: candidate.los, shape: SHAPE.LINE, tp: pv.variant.tp, mask: allowed, held: state.held })
						const net = combo.total * resolved.netFactor
						const kills = combo.items.filter((i) => i === index).length === 1 &&
							sureKill(env, state, 0, pv.variant, combo, enemy, blowOf(enemy, combo, net).before) === SURE_BY_ROLL
						reads.set(key, found = { combo, net, kills })
					}
					if (found.kills) { cast = candidate; read = found; break }
				}
				if (cast === null || read === null) continue
				const reach = zoneOf(enemy.enemy)
				if (reach === null) break
				const from = cast.entry.cell
				const base: Omit<Plan, "finalCell" | "afterMp"> = {
					state, k: 0, target: enemy, enemyIdx: e, variantIdx: pv.variantIdx, shotCell: from, beforeMp: cast.entry.cost, combo: read.combo, net: read.net,
					variant: pv.variant, supports: [], startDistance, idleCredit: pv.idle, swap: { chip, from, to }
				}
				steps.push(stepOf(env, { ...base, finalCell: to, afterMp: 0 }))
				const left = state.mp - cast.entry.cost
				if (!env.allowRetreat || left <= 0) continue
				const retreat = safestCell(env, facts ??= factsOf(env, state), reach, left, enemy)
				if (retreat !== null && retreat.cell !== to) steps.push(stepOf(env, { ...base, finalCell: retreat.cell, afterMp: retreat.cost }))
			}
		}
	}
	return steps
}

/**
 * Case de la zone d'échange `reach` à au plus `mp` pas de X (sa 1re case) de moindre danger sans la part de la cible tuée ni son corps (comme le
 * repli d'un groupe qui tue, `BeamRefine.bestRetreat`), puis de moindre coût ; null si aucune ne bat X.
 */
function safestCell(env: BeamEnv, facts: StateFacts, reach: Zone, mp: number, target: SimEnemy): ZoneCell | null {
	const fallen = fallenWith(facts, target)
	const dangerOf = (cell: Cell): number => withFreed(env, facts, withoutFallen(env, facts, stateDanger(env, facts, cell, 0), cell, 0, target), cell, 0, fallen)
	env.budget.tick(reach.cells.length)
	let best: ZoneCell | null = null
	let bestDanger = Infinity
	for (const entry of reach.cells) {
		if (entry.cost > mp) continue
		const danger = dangerOf(entry.cell)
		if (danger < bestDanger || (danger === bestDanger && best !== null && entry.cost < best.cost)) { best = entry; bestDanger = danger }
	}
	return best === null || best.cost === 0 ? null : best
}
