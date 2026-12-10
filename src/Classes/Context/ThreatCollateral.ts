// @version:5.8
// file version: 3
import { isLaser } from "./LaserLine.js"
import { isCellInLaunchPattern, LAUNCH_TYPE } from "./LaunchPattern.js"
import { areaFactor, AreaOffset, areaOffsets, ItemInfo, planShots, ShotCandidate, ShotItem, ShotPlan, threatCandidate } from "./ShotPlan.js"
import { GeometricShotCells } from "./GeometricShotCells.js"
import { areaKeysOf, NO_BODIES, offsetKey, scaled, sightMatters } from "./ThreatOptions.js"
import { cellAt, distanceInfo, topOf } from "./ThreatOutcome.js"
import { EnemyOptions, PreparedEnemy, PreparedWeapon } from "./ThreatPrepared.js"
import { EnemyThreat, FriendHit, keyAt, operationsCeiling, overCeiling, ThreatBody, ThreatCell } from "./ThreatTypes.js"

/** Carte de danger : collatéral, PV que les coups ennemis qui me visent prennent à mes alliés et bulbes (fiche 215 ; fiche 216). */

// --- Collatéral sur mes entités amies (fiche 215) ----------------------------------------------------------------------------------

/** Zone « ennemis du lanceur » (moteur `Area.TYPE_ENEMIES`, `AreaEnemies.getArea`) : les cases de toutes les entités d'une autre équipe, × 1. */
const AREA_ENEMIES = 14

/** Façon dont un item touche mes entités amies avec ma case (`JointStatic.kinds`) : pas du tout, zone autour d'une case visée, ligne, tous. */
const JOINT_NONE = 0
const JOINT_AREA = 1
const JOINT_LINE = 2
const JOINT_ALL = 3

/** Coups d'un lancer sur une entité amie (`threatCandidate` à sa sorte) : coups avant facteur et boucliers, tick de poison, poison non cumulable. */
interface FriendAmounts { readonly amounts: readonly number[]; readonly poison: number; readonly once: number }

/** Ce qui ne dépend pas de ma case : sorte de chaque item, entités amies touchables (zone et ligne : sans ses corps partis), coups mémoïsés. */
interface JointStatic {
	readonly kinds: readonly number[]
	readonly near: readonly ThreatBody[]
	readonly all: readonly ThreatBody[]
	/** Plus grande distance entre deux cases d'une zone de ses items de zone (2 × rayon) : un ami plus loin de ma case n'est pas dans la même. */
	readonly spread: number
	readonly amounts: Map<number, FriendAmounts>
	/** Majorant du collatéral d'un de ses plans (`staticBound`), posé à la préparation. */
	bound: number
	/** Plans conjoints par configuration, arme et valeurs des choix des items (`choiceKey`) : partagés par toutes mes cases. */
	readonly plans: Map<string, ShotPlan>
}

/** Case visée T d'un item de zone dont la zone contient ma case : facteur sur moi, entités amies de sa zone et leur facteur. */
interface JointProfile {
	readonly cell: Cell
	readonly x: number
	readonly y: number
	readonly mine: number
	readonly friends: ReadonlyArray<{ readonly body: ThreatBody; readonly factor: number }>
}

/** Une entité amie et ce qu'un lancer lui ôte (boucliers retirés) ; `once` : poison non cumulable, une fois par plan. */
interface FriendCast { readonly id: number; readonly cast: number; readonly once: number }

/** Choix d'un item pour une paire : candidat conjoint (moi et mes amis) et ses coups sur mes amis, par lancer. */
interface JointChoice { readonly candidate: ShotCandidate; readonly key: string; readonly friends: readonly FriendCast[] }

/** Contexte du collatéral d'une carte : mes entités amies, le fournisseur géométrique (cases visées et ligne), les préparations par option. */
interface JointContext {
	readonly bodies: readonly ThreatBody[]
	readonly geometric: GeometricShotCells
	readonly statics: WeakMap<PreparedEnemy, JointStatic | null>
}

/** Ce qu'un lancer ôte à `body` au facteur de zone `factor` : chaque coup moins ses boucliers (relatif plafonné à 100, puis absolu), et le poison. */
function friendCast(hit: FriendAmounts, body: ThreatBody, factor: number): number {
	const relative = Math.min(100, Number.isFinite(body.relativeShield) ? body.relativeShield : 0)
	const absolute = Number.isFinite(body.absoluteShield) ? body.absoluteShield : 0
	let total = factor * hit.poison
	for (const amount of hit.amounts) total += Math.max(0, amount * factor * (1 - relative / 100) - absolute)
	return total
}

/** Coups de l'item `index` de la configuration `variant` sur une entité amie de la sorte `summoned` (`threatCandidate`), mémoïsés par option. */
function friendAmounts(option: PreparedEnemy, prep: JointStatic, variant: number, index: number, isChip: boolean, summoned: boolean): FriendAmounts {
	const key = (variant * 4096 + index) * 2 + (summoned ? 1 : 0)
	let found = prep.amounts.get(key)
	if (found === undefined) {
		const { enemy } = option
		const item = option.items[index]!
		const candidate = threatCandidate(item, isChip, enemy.strength + option.variants[variant]!.strengthGain, summoned, enemy.magic ?? 0,
			enemy.power ?? 0, enemy.life ?? 0, option.counts.get(item) ?? 1)
		found = { amounts: candidate?.amounts ?? [], poison: candidate?.poison ?? 0, once: candidate?.poisonOnce ?? 0 }
		prep.amounts.set(key, found)
	}
	return found
}

/**
 * Préparation de l'option sans ma case ; null : aucun item ne peut, par sa zone, toucher une entité amie avec moi (géométrie seule), ou aucune
 * entité amie vivante. Son majorant (`bound`) peut valoir 0 (cibles des effets, boucliers) : l'option est alors sautée.
 */
function jointStatic(ctx: JointContext, option: PreparedEnemy): JointStatic | null {
	if (ctx.statics.has(option)) return ctx.statics.get(option)!
	const killed = option.killed?.id
	const departed = option.enemy.departed ?? NO_BODIES
	const all = ctx.bodies.filter((body) => body.id !== killed && body.life > 0)
	// Corps partis (fiche 212) : ils jouent entre moi et le tireur et choisissent leur case en connaissant la mienne (leur carte compte ce
	// collatéral) ; seule une zone de toutes mes entités (`AREA_ENEMIES`) les touche où qu'ils aillent.
	const near = all.filter((body) => !departed.some((gone) => gone.id === body.id))
	const kinds = option.infos.map((info) => isLaser(info) ? (near.length > 0 ? JOINT_LINE : JOINT_NONE)
		: info.area === AREA_ENEMIES ? (all.length > 0 ? JOINT_ALL : JOINT_NONE)
			: areaOffsets(info.area).length > 0 && near.length > 0 ? JOINT_AREA : JOINT_NONE)
	let spread = 0
	kinds.forEach((kind, i) => {
		for (const [ox, oy] of kind === JOINT_AREA ? areaOffsets(option.infos[i]!.area) : []) spread = Math.max(spread, 2 * (Math.abs(ox) + Math.abs(oy)))
	})
	const prep: JointStatic | null = kinds.some((kind) => kind !== JOINT_NONE) ? { kinds, near, all, spread, amounts: new Map(), bound: 0, plans: new Map() } : null
	if (prep !== null) prep.bound = staticBound(option, prep)
	ctx.statics.set(option, prep)
	return prep
}

/**
 * Un ami peut-il être dans un même coup que ma case (tx, ty) ? Zone : à au plus `spread` de moi (inégalité triangulaire) ; ligne : sur ma ligne
 * ou ma colonne ; `AREA_ENEMIES` : tout ami. Faux : aucun collatéral possible sur cette case, rien n'est préparé.
 */
function friendsNear(prep: JointStatic, tx: number, ty: number): boolean {
	if (prep.kinds.includes(JOINT_ALL)) return true
	const line = prep.kinds.includes(JOINT_LINE)
	return prep.near.some((body) => Math.abs(body.x - tx) + Math.abs(body.y - ty) <= prep.spread || (line && (body.x === tx || body.y === ty)))
}

/** Cases visées T d'un item de zone dont la zone contient ma case (tx, ty), sur la carte et praticables (`MaskArea.getArea`), avec mes amis. */
function profilesOf(info: ItemInfo, near: readonly ThreatBody[], tx: number, ty: number, cells: Map<number, Cell | null>): JointProfile[] {
	const offsets = areaOffsets(info.area)
	const keys = areaKeysOf(info.area!, offsets)
	const profiles: JointProfile[] = []
	for (const [ox, oy] of [[0, 0] as AreaOffset, ...offsets]) {
		const mine = areaFactor(Math.abs(ox) + Math.abs(oy))
		const x = tx - ox
		const y = ty - oy
		const cell = cellAt(cells, x, y)
		if (!(mine > 0) || cell === null || cell.obstacle) continue
		const friends: Array<{ body: ThreatBody; factor: number }> = []
		for (const body of near) {
			const factor = areaFactor(Math.abs(body.x - x) + Math.abs(body.y - y))
			if (factor > 0 && keys.has(offsetKey(body.x - x, body.y - y))) friends.push({ body, factor })
		}
		profiles.push({ cell, x, y, mine, friends })
	}
	return profiles
}

/** Candidat conjoint : le mien au facteur `mine`, plus ce que ses coups ôtent à mes amis (comme un poison : ni mes boucliers ni ma vulnérabilité). */
function jointCandidate(candidate: ShotCandidate, mine: number, friends: readonly FriendCast[]): ShotCandidate {
	const base = mine === 1 ? candidate : scaled(candidate, mine)
	let cast = 0
	let once = 0
	for (const friend of friends) { cast += friend.cast; once += friend.once }
	if (cast === 0 && once === 0) return base
	const damage = base.damage + cast
	return { ...base, damage, ratio: damage / base.cost, poison: (base.poison ?? 0) + cast, poisonOnce: (base.poisonOnce ?? 0) + once }
}

/** Case visée classée d'un item de zone pour une configuration : son choix, et ce qu'un lancer y ôte à moi et à mes amis. */
interface RankedProfile { readonly index: number; readonly value: number; readonly choice: JointChoice }

/** Ce que le plan conjoint lit de l'option à ma case (`jointCollateral`) : préparation, cases visées, classements et plans mémoïsés. */
interface JointCell {
	readonly option: PreparedEnemy
	readonly prep: JointStatic
	/** Cases visées de chaque item de zone (`profilesOf`) ; null : pas un item de zone. */
	readonly profiles: ReadonlyArray<JointProfile[] | null>
	/** Ce qu'une case de tir doit atteindre pour toucher un ami avec moi (`reachOf`), lu par `coHits`. */
	readonly reach: readonly JointReach[]
	/** Cases visées classées, par (configuration, item) : `rankedOf`. */
	readonly ranked: Map<number, RankedProfile[]>
}

/** Clé d'un choix (`JointChoice.key`) par ses valeurs : facteur sur moi, coups sur mes amis par lancer et une fois ; même clé, même candidat. */
function choiceKey(mine: number, friends: readonly FriendCast[]): string {
	let cast = 0
	let once = 0
	for (const friend of friends) { cast += friend.cast; once += friend.once }
	return `${mine}/${cast}/${once}`
}

/** Coups d'un lancer de l'item `i` (configuration `v`) sur chaque ami de `bodies`, au facteur `factor`. */
function castsOn(
	cell: JointCell, v: number, i: number, isChip: boolean, bodies: ReadonlyArray<{ readonly body: ThreatBody; readonly factor: number }>
): FriendCast[] {
	return bodies.map(({ body, factor }) => {
		const hit = friendAmounts(cell.option, cell.prep, v, i, isChip, body.summoned)
		return { id: body.id, cast: friendCast(hit, body, factor), once: factor * hit.once }
	})
}

/** Cases visées de l'item de zone `i` pour la configuration `v`, de ce qu'un lancer ôte à moi et à mes amis le plus grand au plus petit. */
function rankedOf(cell: JointCell, v: number, i: number, candidate: ShotCandidate): RankedProfile[] {
	const key = v * 4096 + i
	let ranked = cell.ranked.get(key)
	if (ranked === undefined) {
		ranked = cell.profiles[i]!.map((profile, index) => {
			const friends = castsOn(cell, v, i, candidate.isChip, profile.friends)
			let value = profile.mine * candidate.damage
			for (const friend of friends) value += friend.cast + friend.once
			return { index, value, choice: { candidate: jointCandidate(candidate, profile.mine, friends), key: choiceKey(profile.mine, friends), friends } }
		}).sort((a, b) => b.value - a.value || a.index - b.index)
		cell.ranked.set(key, ranked)
	}
	return ranked
}

/** Meilleur plan conjoint trouvé (`jointPair`) : PV pris à mon camp, et ceux de chaque entité amie. */
interface JointBest { readonly value: number; readonly collateral: ReadonlyMap<number, number> }

/**
 * Plan conjoint de l'option depuis sa case de tir `k` contre ma case : le plan (configuration, arme, puces, comme `pairOutcome`) qui prend
 * le plus de PV à mon camp, chaque lancer me touchant. Item de zone : sa case visée T (zone qui me contient, depuis S : portée, motif, vue)
 * qui ôte le plus par lancer à moi et à mes amis de sa zone (`rankedOf`) ; laser : mes amis de sa ligne ; zone `AREA_ENEMIES` : tous ; autre
 * item : moi seul. Un PV d'ami vaut un PV : c'est le gain du tireur (le prix de ces PV est celui du lecteur de la carte). Coups sur un ami :
 * `threatCandidate` à sa sorte (cibles des effets), × facteur de zone, ses boucliers retirés coup par coup ; non lus (minorant) : la
 * vulnérabilité que le plan pose sur lui, et une case visée qui ne vaudrait mieux qu'à plusieurs lancers (poison non cumulable). Null : aucun lancer.
 */
function jointPair(ctx: JointContext, cell: JointCell, k: number, target: Cell, tx: number, ty: number): JointBest | null {
	const { geometric } = ctx
	const { option, prep } = cell
	const { plans } = prep
	const { items, variants, shooter } = option
	const from = option.shotCells[k]!
	const fx = option.sx[k]!
	const fy = option.sy[k]!
	const dx = tx - fx
	const dy = ty - fy
	// Réponses de la paire : tir direct sur ma case (par item), case visée valide (par item et case).
	const direct = new Map<number, boolean>()
	const valid = new Map<number, boolean>()
	const choose = (v: number, i: number, candidate: ShotCandidate): JointChoice | null => {
		const kind = prep.kinds[i]!
		if (kind === JOINT_AREA) {
			for (const ranked of rankedOf(cell, v, i, candidate)) {
				const profile = cell.profiles[i]![ranked.index]!
				const key = i * 4096 + ranked.index
				let ok = valid.get(key)
				if (ok === undefined) valid.set(key, ok = geometric.canHitAt(from, fx, fy, profile.cell, profile.x, profile.y, items[i]!, shooter))
				if (ok) return ranked.choice
			}
			return null
		}
		let hit = direct.get(i)
		if (hit === undefined) direct.set(i, hit = geometric.canHitAt(from, fx, fy, target, tx, ty, items[i]!, shooter))
		if (!hit) return null
		if (kind === JOINT_NONE) return { candidate, key: "1/0/0", friends: [] }
		const info = option.infos[i]!
		const bodies = kind === JOINT_ALL ? prep.all : prep.near.filter((body) => {
			// Ligne (moteur `AreaLaserLine`) : de la portée min à la portée max dans la direction de ma case, arrêtée par un obstacle si la vue
			// est exigée ; un corps devant ou derrière moi est touché.
			const bx = body.x - fx
			const by = body.y - fy
			const steps = Math.abs(bx) + Math.abs(by)
			const aligned = dx === 0 ? bx === 0 && Math.sign(by) === Math.sign(dy) : dy === 0 && by === 0 && Math.sign(bx) === Math.sign(dx)
			return aligned && steps >= Math.max(0, info.minRange) && steps <= info.maxRange && geometric.reaches(fx, fy, bx, by, info.needsLos)
		})
		const friends = castsOn(cell, v, i, candidate.isChip, bodies.map((body) => ({ body, factor: 1 })))
		return { candidate: jointCandidate(candidate, 1, friends), key: choiceKey(1, friends), friends }
	}
	let bestPlan: ShotPlan | null = null
	let bestChoices: ReadonlyMap<ShotItem, JointChoice> | null = null
	for (let v = 0; v < variants.length; v++) {
		const variant = variants[v]!
		const choices = new Map<ShotItem, JointChoice>()
		const chips: ShotCandidate[] = []
		let chipKey = ""
		for (const entry of variant.chips) {
			if (entry.index >= items.length) continue // niveau d'éclaboussure : les cases visées le remplacent
			const choice = choose(v, entry.index, entry.candidate)
			chipKey += `${choice?.key ?? "-"};`
			if (choice === null) continue
			choices.set(entry.candidate.item, choice)
			chips.push(choice.candidate)
		}
		// Chaque arme qui me touche, puis les puces seules (comme `pairOutcome`) ; à égalité, le premier plan trouvé.
		const armed: Array<{ weapon: PreparedWeapon; choice: JointChoice } | null> = []
		for (const weapon of variant.weapons) {
			if (weapon.index >= items.length) continue
			const choice = choose(v, weapon.index, weapon.candidate)
			if (choice !== null) armed.push({ weapon, choice })
		}
		if (chips.length > 0) armed.push(null)
		for (const entry of armed) {
			const key = `${v}|${entry === null ? -1 : `${entry.weapon.index}:${entry.choice.key}`}|${chipKey}`
			let plan = plans.get(key)
			if (plan === undefined) {
				plan = entry === null ? planShots(variant.tpLeft, null, chips) : planShots(variant.tpLeft - entry.weapon.swapTp, entry.choice.candidate, chips)
				plans.set(key, plan)
			}
			if (plan.damage > (bestPlan?.damage ?? 0)) {
				bestPlan = plan
				const kept = new Map(choices)
				if (entry !== null) kept.set(entry.weapon.candidate.item, entry.choice)
				bestChoices = kept
			}
		}
	}
	if (bestPlan === null || bestChoices === null) return null
	const collateral = new Map<number, number>()
	const add = (item: ShotItem, casts: number): void => {
		for (const friend of bestChoices!.get(item)?.friends ?? []) {
			collateral.set(friend.id, (collateral.get(friend.id) ?? 0) + casts * friend.cast + friend.once)
		}
	}
	if (bestPlan.weapon !== null && bestPlan.weaponShots > 0) add(bestPlan.weapon, bestPlan.weaponShots)
	const casts = new Map<ShotItem, number>()
	for (const chip of bestPlan.chips) casts.set(chip, (casts.get(chip) ?? 0) + 1)
	for (const [chip, count] of casts) add(chip, count)
	return { value: bestPlan.damage, collateral }
}

/**
 * Collatéral d'un ennemi sur ma case (fiche 215) : son plan conjoint (`jointPair`), le meilleur sur ses options et ses cases de tir, et ce
 * qu'il ôte à chacune de mes entités amies (plafonné à ses PV). Le danger (`main`, mes PV) n'en change pas : il reste le majorant des PV qu'il
 * me prend ; le plan conjoint peut viser à côté de moi pour toucher aussi un ami (Éclair sur la case entre nous deux, à 2 cases l'un de
 * l'autre). Élagage exact : une case de tir ne fait jamais plus que le majorant de mes dégâts à sa distance (`boundByDistance`, au plus le
 * danger) plus celui du collatéral sur ma case (`cellBound`, au plus `staticBound`), ni rien de plus si aucun ami n'y est touchable avec moi
 * (`coHits`) ; la case de tir du danger est lue d'abord ; les plans sont partagés par mes cases (`choiceKey`). Une option « corps tué d'abord »
 * de même zone que ce corps ne gêne pas fait moins que celle dont elle vient : sautée. Une paire lue consomme `budget.pairs` ; au plafond de
 * paires ou d'opérations (`ceiling`) : "aborted". Null : aucun.
 */
function jointCollateral(
	ctx: JointContext, options: readonly PreparedEnemy[], main: EnemyThreat, target: Cell, tx: number, ty: number,
	budget: { pairs: number, max: number }, cells: Map<number, Cell | null>, ceiling = Number.POSITIVE_INFINITY
): readonly FriendHit[] | null | "aborted" {
	// Le plan du danger est un plan conjoint (collatéral ≥ 0) : une case de tir d'où aucun ami n'est touchable avec moi ne fait pas mieux. Mes
	// dégâts dans un plan ne dépassent jamais le danger (`main` : le plus de toutes les cases de tir et options).
	let best: JointBest = { value: main.damage, collateral: NO_COLLATERAL }
	for (const option of options) {
		const prep = jointStatic(ctx, option)
		const mine = Math.min(topOf(option), main.damage)
		// Attraction (fiche 144) : ses coups me visent sur ma case d'arrivée, pas sur la case lue ; aucun collatéral lu.
		if (option.pull !== null || prep === null || !(prep.bound > 0) || mine + prep.bound <= best.value || !friendsNear(prep, tx, ty) ||
			(option.killed !== null && !option.moved && !sightMatters(option, [option.killed], tx, ty))) continue
		const profiles = prep.kinds.map((kind, i) => kind === JOINT_AREA ? profilesOf(option.infos[i]!, prep.near, tx, ty, cells) : null)
		const cell: JointCell = { option, prep, profiles, reach: reachOf(option, prep, profiles, tx, ty), ranked: new Map() }
		const extra = cell.reach.length === 0 ? 0 : cellBound(cell, tx, ty)
		if (!(extra > 0) || mine + extra <= best.value) continue
		// Cases de tir d'où un ami est touchable avec moi (`coHits`), par majorant de mes dégâts décroissant ; celle du danger d'abord.
		const order: Array<{ readonly k: number; readonly bound: number }> = []
		const own = (main.mpGain ?? 0) === option.mpGain && (main.killed ?? -1) === (option.killed?.id ?? -1) && (main.leap ?? 0) === (option.leap?.chip.id ?? 0)
		let first = -1
		for (let k = 0; k < option.sx.length; k++) {
			const distance = Math.abs(option.sx[k]! - tx) + Math.abs(option.sy[k]! - ty)
			if (distance === 0 || distance < option.minRange || distance > option.maxRange || !coHits(cell, option.sx[k]!, option.sy[k]!, tx, ty)) continue
			const bound = Math.min(main.damage, option.boundByDistance[distance] ?? distanceInfo(option, distance))
			if (!(bound + extra > best.value)) continue
			if (own && option.shotCells[k] === main.shotCell) first = k
			order.push({ k, bound })
		}
		order.sort((a, b) => b.bound - a.bound || a.k - b.k)
		if (first >= 0) order.unshift({ k: first, bound: Number.POSITIVE_INFINITY })
		for (const { k, bound } of order) {
			if (bound + extra <= best.value) break
			if (k === first && bound !== Number.POSITIVE_INFINITY) continue
			if (budget.pairs >= budget.max || overCeiling(ceiling)) return "aborted"
			budget.pairs++
			const found = jointPair(ctx, cell, k, target, tx, ty)
			if (found !== null && found.value > best.value) best = found
		}
	}
	const hits: FriendHit[] = []
	for (const body of ctx.bodies) {
		const damage = Math.min(body.life, best.collateral.get(body.id) ?? 0)
		if (damage > 0) hits.push({ id: body.id, damage })
	}
	return hits.length === 0 ? null : hits
}

const NO_COLLATERAL: ReadonlyMap<number, number> = new Map()

/**
 * Ce qu'une case de tir S doit atteindre pour toucher un ami avec moi (`coHits`) : la case (x, y) à portée et dans le motif de `info` ; pour
 * une ligne (`line`), l'ami en (x, y), sur ma ligne ou ma colonne, doit être sur la ligne tirée de S vers ma case, à portée.
 */
interface JointReach { readonly info: ItemInfo; readonly x: number; readonly y: number; readonly line: boolean }

/** `JointReach` de l'option à ma case (tx, ty) : cases visées qui touchent un ami (zone), amis alignés avec moi (ligne), ma case (`AREA_ENEMIES`). */
function reachOf(option: PreparedEnemy, prep: JointStatic, profiles: ReadonlyArray<JointProfile[] | null>, tx: number, ty: number): JointReach[] {
	const reach: JointReach[] = []
	prep.kinds.forEach((kind, i) => {
		const info = option.infos[i]!
		if (kind === JOINT_AREA) {
			for (const profile of profiles[i]!) if (profile.friends.length > 0) reach.push({ info, x: profile.x, y: profile.y, line: false })
		} else if (kind === JOINT_ALL) reach.push({ info, x: tx, y: ty, line: false })
		else if (kind === JOINT_LINE) {
			for (const body of prep.near) if (body.x === tx || body.y === ty) reach.push({ info, x: body.x, y: body.y, line: true })
		}
	})
	return reach
}

/**
 * Un ami peut-il être touché avec moi depuis la case de tir (fx, fy), par la seule géométrie (portée et motif, sans ligne de vue ni obstacle,
 * `JointReach`) ? Faux : le plan conjoint de cette case de tir ne touche que moi, il ne fait pas mieux que le danger.
 */
function coHits(cell: JointCell, fx: number, fy: number, tx: number, ty: number): boolean {
	const dx = tx - fx
	const dy = ty - fy
	for (const { info, x, y, line } of cell.reach) {
		const bx = x - fx
		const by = y - fy
		const steps = Math.abs(bx) + Math.abs(by)
		if (line) {
			if ((dx === 0) !== (dy === 0) && (dx === 0 ? bx === 0 && Math.sign(by) === Math.sign(dy) : by === 0 && Math.sign(bx) === Math.sign(dx)) &&
				steps >= Math.max(0, info.minRange) && steps <= info.maxRange) return true
		} else if (steps >= info.minRange && steps <= info.maxRange && (info.launchType === LAUNCH_TYPE.CIRCLE || isCellInLaunchPattern(info.launchType, bx, by))) {
			return true
		}
	}
	return false
}

/**
 * Lecture du collatéral d'une case de la carte (`ThreatMap.collateralAt`, fiche 215), appelée une fois la carte bâtie : pour chaque ennemi
 * dont un item peut, par sa zone, toucher un ami avec moi, son plan conjoint sur la case (`jointCollateral`, à partir de sa part du danger),
 * sommé par entité amie et plafonné à ses PV. Ses options, lignes de vue et cases sont celles de la carte. Plafonds propres à la lecture
 * d'une case : `maxPairs` paires et le plafond global de recherche (`searchGlobalCap()`, part de `System.maxOperations`) ; atteints, le
 * reste n'est pas compté (minorant).
 */
export function collateralReader(
	prepared: readonly EnemyOptions[], byKey: ReadonlyMap<number, ThreatCell>, bodies: readonly ThreatBody[], geometric: GeometricShotCells,
	maxPairs: number, cells: Map<number, Cell | null>
): (cell: Cell) => readonly FriendHit[] {
	const ctx: JointContext = { bodies, geometric, statics: new WeakMap() }
	const ceiling = operationsCeiling(1)
	// Ennemis qui peuvent toucher un ami avec moi (géométrie seule) : ses autres options ont les mêmes items et au plus les mêmes amis.
	let coHitting: readonly boolean[] | null = null
	return (cell) => {
		const tx = cell.x
		const ty = cell.y
		const entry = byKey.get(keyAt(tx, ty))
		if (entry === undefined) return []
		coHitting ??= prepared.map((item) => jointStatic(ctx, item.base[0]!) !== null)
		const budget = { pairs: 0, max: maxPairs }
		const totals = new Map<number, number>()
		for (let e = 0; e < prepared.length; e++) {
			const item = prepared[e]!
			const main = coHitting[e] ? entry.breakdown.find((threat) => threat.enemyId === item.base[0]!.enemy.id) : undefined
			if (main === undefined) continue
			const found = jointCollateral(ctx, item.at(cell), main, cell, tx, ty, budget, cells, ceiling)
			if (found === "aborted") break
			for (const hit of found ?? []) totals.set(hit.id, (totals.get(hit.id) ?? 0) + hit.damage)
		}
		const hits: FriendHit[] = []
		for (const body of bodies) {
			const damage = Math.min(body.life, totals.get(body.id) ?? 0)
			if (damage > 0) hits.push({ id: body.id, damage })
		}
		return hits
	}
}

/**
 * Majorant du collatéral d'un plan de l'option sur ma case (tx, ty) : pour la configuration qui en fait le plus, Σ sur ses items qui peuvent
 * toucher un ami avec moi de (lancers permis) × le plus qu'un lancer ôte à mes amis (meilleure case visée ; ligne : mes amis alignés avec ma
 * case ; `AREA_ENEMIES` : tous), poison non cumulable compris. Au plus `staticBound`.
 */
function cellBound(cell: JointCell, tx: number, ty: number): number {
	const { option, prep } = cell
	let bound = 0
	option.variants.forEach((variant, v) => {
		let total = 0
		for (const entries of [variant.weapons, variant.chips]) {
			for (const { index, candidate } of entries) {
				const kind = prep.kinds[index]
				if (index >= option.items.length || kind === JOINT_NONE) continue
				const groups = kind === JOINT_AREA ? cell.profiles[index]!.map((profile) => profile.friends)
					: [(kind === JOINT_ALL ? prep.all : prep.near.filter((body) => body.x === tx || body.y === ty)).map((body) => ({ body, factor: 1 }))]
				let most = 0
				for (const group of groups) {
					let value = 0
					for (const friend of castsOn(cell, v, index, candidate.isChip, group)) value += friend.cast + friend.once
					most = Math.max(most, value)
				}
				total += most * Math.max(1, Math.min(candidate.uses, Math.floor(variant.tpLeft / candidate.cost)))
			}
		}
		bound = Math.max(bound, total)
	})
	return bound
}

/**
 * Majorant du collatéral d'un plan de l'option, quelle que soit ma case : pour la configuration qui en fait le plus, Σ sur ses items qui
 * peuvent toucher un ami avec moi de (lancers permis par ses PT et `uses`) × ce qu'un lancer ôte à tous mes amis touchables au facteur 1
 * (zone et ligne : sans ses corps partis ; `AREA_ENEMIES` : tous), poison non cumulable compris. Un coup ne croît pas quand le facteur baisse.
 */
function staticBound(option: PreparedEnemy, prep: JointStatic): number {
	let bound = 0
	option.variants.forEach((variant, v) => {
		let total = 0
		for (const entries of [variant.weapons, variant.chips]) {
			for (const { index, candidate } of entries) {
				const kind = prep.kinds[index]
				if (index >= option.items.length || kind === JOINT_NONE) continue
				let cast = 0
				for (const body of kind === JOINT_ALL ? prep.all : prep.near) {
					const hit = friendAmounts(option, prep, v, index, candidate.isChip, body.summoned)
					cast += friendCast(hit, body, 1) + hit.once
				}
				total += cast * Math.max(1, Math.min(candidate.uses, Math.floor(variant.tpLeft / candidate.cost)))
			}
		}
		bound = Math.max(bound, total)
	})
	return bound
}
