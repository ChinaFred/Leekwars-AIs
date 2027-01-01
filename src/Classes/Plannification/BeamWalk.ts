// @version:5.8
// file version: 18
import { SHAPE, shapeOf } from "./CombatBook.js"
import { type Boost, criticalChanceOf } from "./BookDamage.js"
import { COHESION_RADIUS, COHESION_SHARE, type TurnOutcome } from "./BookObjective.js"
import { isSummon, isTurret } from "../Context/Targets.js"
import { aidCareOf, careFloorCredit } from "./BeamAllyAids.js"
import { WalkField, WalkGrid } from "./BookWalk.js"
import { targetOf, unhealedOf } from "./BeamFacts.js"
import { ALLY_HEAL_CHANCE, type AllyHealer, healReadyAt } from "./BeamAllyHeal.js"
import { launchAllowed } from "../Context/ItemReach.js"
import { healAt } from "../Context/ItemCare.js"
import { infoOf } from "../Context/ShotPlan.js"
import type { AllyAid, AllyTarget, SimEnemy, SimState } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"

/**
 * Marche du faisceau : progrès d'une case vers les zones de l'état (`walkOf`, `progressOf`), pesé par ce que chaque zone rapporte (fiche
 * 137 ; zone « soin reçu », fiche 314 ; une zone de tir par ennemi visé, fiche 140), lancers d'une case.
 */

/**
 * Zones de la marche d'un état (`walkOf`) : un champ de marche par zone (tir sur chaque ennemi visé, soutien de chaque allié à aider, soin
 * reçu de chaque allié soigneur, ou la seule zone de l'ordre du tour joué), et pour chacun les pas de la case de l'état (`starts`, null sans
 * route). Plusieurs zones : `values`, ce que l'action que chacune ouvre rapporte, en points du score (`zoneValues`) ; une seule : aucune
 * valeur, le progrès est ses pas.
 */
export interface Walk {
	readonly fields: readonly WalkField[]
	readonly starts: readonly (number | null)[]
	readonly values?: readonly number[]
	/** Nom de chaque zone pour le journal (`walkLine`) : `fire>#5`, `heal:bandage>#0`, `heal:bandage+boost:protein>#0`, `healed:bandage<#1`, `order`. */
	readonly names: readonly string[]
}

/** Cases d'une zone (tir sur un ennemi, soutien), leurs identifiants et leur clé : deux zones de mêmes cases partagent un champ. */
interface SupportCells {
	readonly cells: readonly Cell[]
	readonly ids: readonly number[]
	readonly key: string
}

/**
 * Zone de soutien d'un allié : les cases d'où l'une de ses aides (`BeamEnv.needy`) se lance sur lui, réunies ; un tour ne lance qu'une aide
 * d'allié (`TurnStep.allyAid`), la zone vaut sa meilleure aide (`zoneValues`). Nom du journal : `heal:bandage+boost:protein>#0`.
 */
interface AllyZone extends SupportCells {
	readonly aids: readonly AllyAid[]
	readonly name: string
}

/**
 * Grille de marche du faisceau et champs de ses zones (`walkOf`), par environnement. Leur coût est dans les opérations du livre (`[Book]
 * ops`), pas dans ses unités de travail : la grille contrôle le budget (`BookBudget.guard`) avant chaque lecture de case et à chaque case du
 * parcours (fiche 135), la valeur des tirs avant chaque lecture de table.
 */
interface WalkMemo {
	readonly grid: WalkGrid
	/** État de départ du faisceau : le premier dont la marche est demandée (tour joué, `runBeam`). */
	readonly root: SimState
	/** Zone de tir sur un ennemi visé, par sa case (`firingCells`) : les états qui le placent sur la même case partagent ses cases. */
	readonly fire: Map<number, SupportCells>
	/** Zone de soutien de chaque allié à aider (`BeamEnv.needy`), la même à tous les états : calculées au premier besoin ; null avant. */
	supports: AllyZone[] | null
	/** Champ d'une zone de tir ou de soutien par ses cases sources (sans celles des ennemis visés de l'état, où l'on ne se tient pas). */
	readonly support: Map<string, WalkField | null>
	/** Zone « soin reçu » de chaque allié soigneur, par soins prêts (`healedZone`, fiche 314) ; null : aucune case. */
	readonly healed: Map<AllyHealer, Map<number, HealedZone | null>>
	/** Zone de l'objectif du tour joué (fiche 308) ; undefined avant le premier besoin. */
	order: WalkField | null | undefined
	/** Zone de groupe (`BeamEnv.group`, `groupCells`) ; undefined avant le premier besoin, null sans case. */
	group: SupportCells | null | undefined
	/** Meilleur tir sur chaque ennemi au tour réel (`bestShotOn` à l'état de départ), par identifiant ; null avant le premier besoin. */
	shots: Map<number, number> | null
	readonly states: WeakMap<SimState, Walk | null>
	/** Opérations déjà dépensées par les zones de tir de cette recherche (`firingCells`) : borne la visée d'éclaboussure (`WALK_SPLASH_SHARE`). */
	firingSpent: number
}

/**
 * Part des opérations du tour que les zones de tir de la marche peuvent dépenser avec la visée d'éclaboussure (case qui touche l'ennemi par la
 * zone d'une puce ou d'une arme, `BookAim.ts`). Au-delà, une zone de tir ne compte que les tirs directs. Colosse du 20 décembre 2026
 * (GrosPoivreau, portée 12, 17 ennemis) : 1 million d'opérations par ennemi visé avec la visée, 64 000 sans ; les quatre zones prenaient au
 * livre les 4 millions qui lui restaient, avant qu'il lise une seule case. Hors du jeu (pas de maximum) : toujours la visée.
 */
export const WALK_SPLASH_SHARE = 0.03
const walkMemos = new WeakMap<BeamEnv, WalkMemo>()
/** Marche de repli (`walkOf`) : même mémoire sur une grille où les poireaux alliés ne bouchent pas. */
const looseMemos = new WeakMap<BeamEnv, WalkMemo>()

/** Issue sans rien : la valeur d'une zone est le score de la seule action qu'elle ouvre (`zoneValues`). */
const NOTHING: TurnOutcome = { damage: 0, heal: 0, shield: 0, exposed: 0, progress: 0, kills: false, won: false, tpSpent: 0, boostsCast: 0 }

/**
 * Zone de tir sur un ennemi visé (fiche 140 : une par ennemi) : cases praticables (`WalkGrid`, hors de sa case) d'où un item du livre touche
 * sa case `target`, comme la lecture de la table (`expandTurn`, `geometry` puis `readClass`) : distance au plus `book.maxDistance`, classe de
 * case (distance, ligne de vue, forme) et items d'éclaboussure que la géométrie permet (`env.aim`). Ligne de vue lue seulement si elle change
 * les items utilisables. Ni PT ni recharges : c'est la géométrie de l'équipement, la même à chaque tour simulé (une puce en recharge au tour 2
 * sera prête plus tard ; le tir de chaque tour, lui, lit les items prêts). Les cases des autres ennemis visés sont retirées par `supportField`.
 */
function firingCells(env: BeamEnv, grid: WalkGrid, target: Cell, splashing = true): SupportCells {
	const book = env.catalog.book
	// Une entrave seule (`BeamBind.ts`) ne fait aucun dégât : elle n'ouvre pas de case de tir.
	const mask = book.maskOf(() => true) & ~(book.bindLeek & book.bindSummon)
	const splash = splashing ? book.splashMaskOf(() => true) : 0
	const reach = book.maxDistance
	const cells: Cell[] = []
	const ids: number[] = []
	const tx = target.x
	const ty = target.y
	for (let dx = -reach; dx <= reach; dx++) {
		const span = reach - Math.abs(dx)
		for (let dy = -span; dy <= span; dy++) {
			const cell = grid.cellAt(tx + dx, ty + dy)
			if (cell === null || cell.id === target.id || !grid.walkable(cell)) continue
			const distance = Math.abs(dx) + Math.abs(dy)
			const shape = shapeOf(dx, dy)
			const blind = book.usableAt(distance, false, shape)
			let fires = (blind & mask) !== 0
			if (!fires) {
				const seen = book.usableAt(distance, true, shape)
				if ((seen & (mask | splash)) === 0) continue
				const los = seen !== blind && env.lineOfSight(cell, target)
				const usable = book.usableAt(distance, los, shape)
				// Un item direct tire déjà : la visée d'éclaboussure n'y change rien, elle n'est pas lue (fiche 194).
				fires = (usable & mask) !== 0 || (splash !== 0 && (usable & env.aim(cell, target, distance, los, shape) & splash) !== 0)
			}
			if (!fires) continue
			cells.push(cell)
			ids.push(cell.id)
		}
	}
	return { cells, ids, key: ids.join(",") }
}

/**
 * Zone de soutien (fiches 126, 130 et 137) : cases praticables (`WalkGrid`) d'où la puce d'une aide se lance sur son allié : portée, motif de
 * lancer et ligne de vue sur sa case (`castsAt`, la règle du soutien d'allié du tour 1). Ni PT ni recharges, comme la zone de tir. L'allié reste
 * à sa case du tour réel à tous les tours simulés (son déplacement n'est pas modélisé).
 */
function supportCells(env: BeamEnv, grid: WalkGrid, aid: { readonly chip: Chip; readonly ally: AllyTarget }): SupportCells {
	const cells: Cell[] = []
	const ids: number[] = []
	const chip = aid.chip
	const reach = infoOf(chip).maxRange
	const target = aid.ally.cell
	const tx = target.x
	const ty = target.y
	for (let dx = -reach; dx <= reach; dx++) {
		const span = reach - Math.abs(dx)
		for (let dy = -span; dy <= span; dy++) {
			const cell = grid.cellAt(tx + dx, ty + dy)
			if (cell === null || !grid.walkable(cell) || !castsAt(env, chip, -dx, -dy, cell, target)) continue
			cells.push(cell)
			ids.push(cell.id)
		}
	}
	return { cells, ids, key: ids.join(",") }
}

/** Zone de soutien de chaque allié des aides `needy` (fiche 137), dans l'ordre de leur première aide : réunion des zones de ses aides. */
function allyZones(env: BeamEnv, grid: WalkGrid, needy: readonly AllyAid[]): AllyZone[] {
	const byAlly = new Map<number, AllyAid[]>()
	for (const aid of needy) {
		const list = byAlly.get(aid.ally.entity.id)
		if (list === undefined) byAlly.set(aid.ally.entity.id, [aid]); else list.push(aid)
	}
	return [...byAlly.values()].map((aids) => {
		const cells: Cell[] = []
		const ids: number[] = []
		const seen = new Set<number>()
		for (const aid of aids) {
			const zone = supportCells(env, grid, aid)
			zone.cells.forEach((cell, i) => { const id = zone.ids[i]!; if (!seen.has(id)) { seen.add(id); cells.push(cell); ids.push(id) } })
		}
		const name = `${aids.map((aid) => `${aid.kind}:${aid.chip.name}`).join("+")}>#${aids[0]!.ally.entity.id}`
		return { cells, ids, key: ids.join(","), aids, name }
	})
}

/**
 * Zone « soin reçu » d'un poireau allié soigneur (fiche 314) : les cases où l'un de ses soins prêts après mon tour simulé m'atteint depuis sa
 * zone du tour réel ; `value` : ce que le plus fort de ces soins me rapporte en espérance, en points du score. Nom du journal :
 * `healed:bandage<#1`.
 */
interface HealedZone extends SupportCells {
	readonly value: number
	readonly name: string
}

/**
 * Zone « soin reçu » de `healer` (`BeamEnv.allyHealers`) pour ses soins prêts `ready` (bits de `AllyHealer.heals`), mémoïsée :
 * cases praticables (`WalkGrid`) où l'un d'eux me touche depuis une case de sa zone (`AllyHealer.reach` : même règle et même mémoire que
 * `allyHealAfter`, portée, motif, ligne de vue), lues dans le losange de sa zone élargi de leur plus grande portée. Valeur : le plus fort
 * (`heals` sont rangés du plus fort au plus faible), `ALLY_HEAL_CHANCE` × min(`missing`, soin) au poids de mon soin personnel, comme son soin
 * dans `nextState`. Null sans case.
 */
function healedZone(env: BeamEnv, memo: WalkMemo, healer: AllyHealer, ready: number, missing: number): HealedZone | null {
	let known = memo.healed.get(healer)
	if (known === undefined) memo.healed.set(healer, known = new Map())
	let zone = known.get(ready)
	if (zone !== undefined) return zone
	const grid = memo.grid
	const sources = healer.zone
	const origin = sources[0]
	const heals = healer.heals.filter((_heal, i) => (ready & (1 << i)) !== 0)
	zone = null
	if (origin !== undefined) {
		const ox = origin.x
		const oy = origin.y
		let spread = 0
		for (const source of sources) spread = Math.max(spread, Math.abs(source.x - ox) + Math.abs(source.y - oy))
		let range = 0
		for (const heal of heals) range = Math.max(range, infoOf(heal.chip).maxRange)
		const reach = spread + range
		const cells: Cell[] = []
		const ids: number[] = []
		for (let dx = -reach; dx <= reach; dx++) {
			const span = reach - Math.abs(dx)
			for (let dy = -span; dy <= span; dy++) {
				const cell = grid.cellAt(ox + dx, oy + dy)
				if (cell === null || !grid.walkable(cell) || (healer.reach(cell) & ready) === 0) continue
				cells.push(cell)
				ids.push(cell.id)
			}
		}
		if (cells.length > 0) {
			const value = env.objective.score({ ...NOTHING, heal: ALLY_HEAL_CHANCE * Math.min(missing, heals[0]!.heal) })
			zone = { cells, ids, key: ids.join(","), value, name: `healed:${heals.map((heal) => heal.chip.name).join("+")}<#${healer.entity.id}` }
		}
	}
	known.set(ready, zone)
	return zone
}

/** Champ de la zone `zone` (tir, soutien) sans les cases des ennemis visés (`taken`), mémoïsé par cases sources ; null sans case. */
function supportField(memo: WalkMemo, zone: SupportCells, taken: readonly number[]): WalkField | null {
	const masked = zone.ids.some((id) => taken.includes(id))
	const key = masked ? zone.ids.filter((id) => !taken.includes(id)).join(",") : zone.key
	let field = memo.support.get(key)
	if (field === undefined) {
		const sources = masked ? zone.cells.filter((_cell, i) => !taken.includes(zone.ids[i]!)) : zone.cells
		memo.support.set(key, field = sources.length === 0 ? null : new WalkField(memo.grid, sources))
	}
	return field
}

/**
 * Dégâts du meilleur combo de l'état de départ `state` sur `enemy`, nets de ses boucliers au tour réel (`targetOf`), à la meilleure distance,
 * en ligne avec vue : table de l'état sans boost lancé (statistiques, boosts actifs et PV de l'état, comme la variante sans boost de
 * `prepareVariants`), PT, items prêts (`mask`) et arme en main de l'état. Une distance dont les items utilisables le sont tous à une autre n'est
 * pas lue (son meilleur combo n'y fait pas mieux). Non plafonnés par ses PV.
 */
function bestShotOn(env: BeamEnv, state: SimState, enemy: SimEnemy, mask: number): number {
	const { catalog, budget } = env
	const book = catalog.book
	let agility = catalog.base.agility
	let wisdom = catalog.base.wisdom
	const boosts: Boost[] = []
	for (const buff of state.buffs) {
		if (buff.stat === "strength" || buff.stat === "magic") boosts.push({ stat: buff.stat, value: buff.value, turns: Math.max(1, buff.turns) })
		else if (buff.stat === "agility") agility += buff.value
		else if (buff.stat === "wisdom") wisdom += buff.value
	}
	const stats = { strength: catalog.base.strength, magic: catalog.base.magic, life: state.life, critical: criticalChanceOf(agility), wisdom }
	const resolved = book.resolveBoost(stats, boosts, 0, targetOf(env, state, enemy, 0))
	const sets: number[] = []
	for (let distance = 0; distance <= book.maxDistance; distance++) sets.push(book.usableAt(distance, true, SHAPE.LINE) & mask)
	let best = 0
	sets.forEach((set, distance) => {
		if (set === 0 || sets.some((other, at) => at !== distance && (other & set) === set && (other !== set || at < distance))) return
		budget.guard()
		const combo = resolved.table.read({ distance, los: true, shape: SHAPE.LINE, tp: state.tp, mask, held: state.held })
		best = Math.max(best, combo.total * resolved.netFactor)
	})
	return best
}

/**
 * Ce que rapporte l'action que chaque zone ouvre (fiche 137), en points du score de l'objectif (`BookObjective.score` de cette seule action) :
 * zone de tir sur l'ennemi visé vivant `fired[i]` (fiche 140), le meilleur tir du tour réel sur lui (`bestShotOn` à l'état de départ, items
 * prêts, une fois par recherche), plafonné à ses PV de l'état, prime de mise à mort s'il le tue ; zone d'un allié, sa meilleure aide : soin,
 * min(ses PV manquants, soin moyen × (1 + sagesse de l'état / 100)) au poids `allyHeal` ; boost, le gain de dégâts de l'allié (`AllyAid.boost`)
 * au poids `allyBoost`. Mêmes termes que le score du tour 1 (`stepOf`) et que l'objectif d'un suiveur (`followerObjective`), pour tout item ;
 * comme l'allié, l'ennemi est lu au tour réel.
 */
function zoneValues(env: BeamEnv, memo: WalkMemo, state: SimState, fired: readonly SimEnemy[], zones: readonly AllyZone[]): number[] {
	const { catalog, objective } = env
	const values: number[] = []
	if (fired.length > 0) {
		let shots = memo.shots
		if (shots === null) {
			const root = memo.root
			const mask = catalog.book.maskOf((item) => root.cooldowns[catalog.chipIndex.get(item.ref as Chip)!] === 0)
			shots = new Map()
			for (const enemy of root.enemies) if (enemy.life > 0) shots.set(enemy.enemy.id, bestShotOn(env, root, enemy, mask))
			memo.shots = shots
		}
		for (const enemy of fired) {
			const shot = shots.get(enemy.enemy.id) ?? 0
			values.push(shot > 0 ? objective.score({ ...NOTHING, damage: Math.min(enemy.life, shot), kills: shot >= enemy.life }) : 0)
		}
	}
	let wisdom = catalog.base.wisdom
	let agility = catalog.base.agility
	for (const buff of state.buffs) {
		if (buff.stat === "wisdom") wisdom += buff.value
		else if (buff.stat === "agility") agility += buff.value
	}
	for (const zone of zones) {
		let best = 0
		for (const aid of zone.aids) {
			if (aid.kind === "heal") {
				const care = aidCareOf(aid, Math.min(aid.ally.missing, healAt(aid.care, wisdom, agility)))
				best = Math.max(best, objective.score({ ...NOTHING, allyHeal: care }) + careFloorCredit(objective, aid.ally, care))
			} else best = Math.max(best, objective.score({ ...NOTHING, allyBoost: aid.boost }))
		}
		values.push(best)
	}
	return values
}

/** Cases praticables à `COHESION_RADIUS` cases au plus du poireau allié `ally` (zone de groupe, `BeamEnv.group`), sans la sienne ; null sans case. */
function groupCells(grid: WalkGrid, ally: Entity): SupportCells | null {
	const cells: Cell[] = []
	const ids: number[] = []
	const { x, y } = ally.cell
	for (let dx = -COHESION_RADIUS; dx <= COHESION_RADIUS; dx++) {
		const span = COHESION_RADIUS - Math.abs(dx)
		for (let dy = -span; dy <= span; dy++) {
			if (dx === 0 && dy === 0) continue
			const cell = grid.cellAt(x + dx, y + dy)
			if (cell === null || !grid.walkable(cell)) continue
			cells.push(cell)
			ids.push(cell.id)
		}
	}
	return cells.length === 0 ? null : { cells, ids, key: ids.join(",") }
}

/**
 * Zones de la marche de l'état (fiche 137) : une zone de tir par ennemi vivant de l'état (`firingCells`, fiche 140 : un repli resté à portée
 * d'une invocation faible paie les pas perdus vers la cible forte), à sa case simulée aux tours simulés, une zone de soutien par allié à aider
 * (`allyZones` des aides de `BeamEnv.needy` : soin ou boost d'un poireau allié, fiches 126, 130 et 137) et, blessé au tour réel, une zone
 * « soin reçu » par allié soigneur dont un soin est prêt après ce tour simulé (`healedZone`, fiche 314) ; aucune sur la case d'un ennemi visé.
 * Plusieurs zones : leur valeur à l'état (`zoneValues`, soin reçu ensuite). Terrain du tour réel (`WalkGrid`) : obstacles, entités à leur case
 * réelle (la case réelle d'un ennemi déplacé reste bloquée, sa case simulée ne l'est pas), zone des coffres vivants fermée (`BeamEnv.chestZone`,
 * fiche 127 : ni route ni source dans le danger forfaitaire). Cases de tir mémoïsées par case de l'ennemi, champs par cases sources (deux zones
 * de mêmes cases partagent un parcours) ; marche mémoïsée par état ; null sans aucune case. Tour joué (`k` = 0) avec un objectif de soin ou de
 * boost du bulbe ou du suiveur (fiches 308 et 312, `BeamEnv.order`) : la seule zone d'où sa puce atteint l'allié nommé (ni zone de tir, ni
 * autre aide) ; les tours simulés gardent les zones sans objectif.
 */
export function walkOf(env: BeamEnv, state: SimState, k: number): Walk | null {
	let memo = walkMemos.get(env)
	if (memo === undefined) {
		walkMemos.set(env, memo = {
			grid: new WalkGrid(env.me.id, env.chestZone ?? null, env.budget), root: state, fire: new Map(), supports: null, support: new Map(),
			healed: new Map(), order: undefined, group: undefined, shots: null, states: new WeakMap(), firingSpent: 0
		})
	}
	const known = memo.states.get(state)
	if (known !== undefined) return known
	const walk = walkIn(memo, env, state, k)
	// ENFERMÉ PAR LES MIENS (14 décembre 2026, colosse 55865992 : GrosPoivreau dans un coin fermé par des alliés, 15 PT et 6 PM gardés deux
	// tours à 28 cases du colosse, danger 0, `progress` fonceur) : aucune zone n'a de route depuis ma case, le progrès de toute case vaut 0.
	// Marche de repli : les poireaux alliés ne bouchent plus (ils auront bougé), le progrès mène vers la sortie. Un bulbe garde sa marche et
	// bouche toujours : la sortie du chef parmi ses bulbes a ses règles (`Team/ChiefExit.ts`, fiche 328).
	if (!isSummon(env.me) && (walk === null || walk.starts.every((start) => start === null))) {
		let loose = looseMemos.get(env)
		if (loose === undefined) {
			const mobile = new Set<number>()
			for (const ally of Fight.getAllies()) if (ally.id !== env.me.id && ally.life > 0 && !isTurret(ally) && !isSummon(ally)) mobile.add(ally.id)
			looseMemos.set(env, loose = {
				grid: new WalkGrid(env.me.id, env.chestZone ?? null, env.budget, (entity) => mobile.has(entity.id)), root: memo.root, fire: new Map(),
				supports: null, support: new Map(), healed: new Map(), order: undefined, group: undefined, shots: null, states: new WeakMap(), firingSpent: 0
			})
		}
		const through = walkIn(loose, env, state, k)
		if (through !== null && through.starts.some((start) => start !== null)) {
			memo.states.set(state, through)
			return through
		}
	}
	return walk
}

/** Marche de l'état sur la grille de `memo` (`walkOf`), mémoïsée dans `memo.states`. */
function walkIn(memo: WalkMemo, env: BeamEnv, state: SimState, k: number): Walk | null {
	const known = memo.states.get(state)
	if (known !== undefined) return known
	const grid = memo.grid
	const alive = state.enemies.filter((enemy) => enemy.life > 0)
	const ids = alive.map((enemy) => enemy.cell.id)
	const fields: WalkField[] = []
	const names: string[] = []
	const fired: SimEnemy[] = []
	const zones: AllyZone[] = []
	const received: number[] = []
	const order = k === 0 ? env.order?.zone : undefined
	if (order !== undefined) {
		if (memo.order === undefined) memo.order = supportField(memo, supportCells(env, grid, order), ids)
		if (memo.order !== null) { fields.push(memo.order); names.push("order") }
	} else {
		// Une zone de tir par ennemi visé vivant (fiche 140), dans l'ordre de l'état ; aucune vers un bulbe de soutien (fiche 160 : le progrès va
		// vers les poireaux, sa mort se joue d'où je suis).
		for (const enemy of alive) {
			if (enemy.support === true) continue
			const cell = enemy.cell
			let cells = memo.fire.get(cell.id)
			if (cells === undefined) {
				const before = env.budget.ops()
				const maximum = typeof System === "undefined" ? Number.NaN : System.maxOperations
				const splashing = !(Number.isFinite(maximum) && maximum > 0) || memo.firingSpent < WALK_SPLASH_SHARE * maximum
				memo.fire.set(cell.id, cells = firingCells(env, grid, cell, splashing))
				memo.firingSpent += env.budget.ops() - before
			}
			const found = supportField(memo, cells, ids)
			if (found === null) continue
			fields.push(found)
			names.push(`fire>#${enemy.enemy.id}`)
			fired.push(enemy)
		}
		for (const zone of memo.supports ??= allyZones(env, grid, env.needy ?? [])) {
			const found = supportField(memo, zone, ids)
			if (found === null) continue
			fields.push(found)
			names.push(zone.name)
			zones.push(zone)
		}
		// Soin reçu (fiche 314) : une zone par allié soigneur dont un soin est prêt après ce tour (`healReadyAt`), si je suis blessé au tour réel.
		const healers = env.allyHealers
		const missing = healers === undefined ? 0 : unhealedOf(env, memo.root)
		if (missing > 0) {
			for (const healer of healers!) {
				let ready = 0
				healer.heals.forEach((heal, bit) => { if (healReadyAt(heal, k)) ready |= 1 << bit })
				const zone = ready === 0 ? null : healedZone(env, memo, healer, ready, missing)
				const found = zone === null ? null : supportField(memo, zone, ids)
				if (zone === null || found === null) continue
				fields.push(found)
				names.push(zone.name)
				received.push(zone.value)
			}
		}
	}
	// Zone de groupe (combat d'équipe, `BeamEnv.group`) : elle vaut `COHESION_SHARE` de la meilleure autre zone ; seule, ses pas.
	let grouped: WalkField | null = null
	if (order === undefined && env.group !== undefined) {
		if (memo.group === undefined) memo.group = groupCells(grid, env.group)
		grouped = memo.group === null ? null : supportField(memo, memo.group, ids)
	}
	let walk: Walk | null = null
	if (fields.length > 0 || grouped !== null) {
		const others = fields.length
		if (grouped !== null) { fields.push(grouped); names.push(`group>#${env.group!.id}`) }
		const starts = fields.map((field) => field.distanceOf(state.cell))
		if (fields.length === 1) walk = { fields, starts, names }
		else {
			const values = others === 1 && grouped !== null ? [1] : [...zoneValues(env, memo, state, fired, zones), ...received]
			if (grouped !== null) values.push(COHESION_SHARE * Math.max(0, ...values))
			walk = { fields, starts, names, values }
		}
	}
	memo.states.set(state, walk)
	return walk
}

/** Pas de progrès d'une sortie de poche (`progressOf`) : la case de l'état n'a pas de route vers la zone, la case d'arrivée en a une. */
export const ESCAPE_STEPS = 1

/**
 * Progrès vers les zones de l'état (`TurnOutcome.progress`, fiche 137) : pour chaque zone où la case de l'état a une route, pas de marche de
 * la case de l'état à la zone moins ceux de `cell` (0 si `cell` n'a pas de route), moyenne pesée par la valeur de chaque zone (`Walk.values`) ;
 * une seule zone, ses pas (négatifs si `cell` s'en éloigne), quelle que soit sa valeur : un pas vers un ensemble de zones vaut un pas, chacune
 * y compte pour sa part de ce qu'elles rapportent. Zones toutes sans valeur : moyenne simple. 0 sans zone ni route (case de l'état ou `cell`
 * dans la zone d'un coffre, ou zone hors d'atteinte sans la traverser). Sortie d'une poche : la case de l'état n'a pas de route vers une zone
 * (enfermée par des obstacles, atteinte par un saut) et `cell` en a une : `ESCAPE_STEPS` pas pour cette zone, pour que sortir vaille mieux
 * que rester (combat 56813828 : GrosPoivreau saute dans un coin fermé et y reste 17 tours, progrès 0 partout).
 */
export function progressOf(walk: Walk | null, cell: Cell): number {
	if (walk === null) return 0
	const { fields, starts, values } = walk
	if (values === undefined) {
		const start = starts[0]!
		const here = fields[0]!.distanceOf(cell)
		if (start === null) return here === null ? 0 : ESCAPE_STEPS
		return here === null ? 0 : start - here
	}
	const id = cell.id
	let gained = 0
	let total = 0
	let plain = 0
	let routed = 0
	for (let i = 0; i < fields.length; i++) {
		const start = starts[i]!
		const here = fields[i]!.distanceAt(id)
		if (start === null && here === null) continue
		const steps = here === null ? 0 : start === null ? ESCAPE_STEPS : start - here
		const value = values[i]!
		gained += value * steps
		total += value
		plain += steps
		routed++
	}
	return total > 0 ? gained / total : routed === 0 ? 0 : plain / routed
}

/**
 * Zones de la marche de l'état `state` déjà calculées (rien n'est calculé ici), pour le journal : `fire>#1 112.9 at 5, fire>#5 13.5 at 0,
 * heal:bandage>#0 102.0 at 8` (valeur, pas de ma case ; `no route`) ; null sans plusieurs zones.
 */
export function walkLine(env: BeamEnv, state: SimState): string | null {
	const walk = walkMemos.get(env)?.states.get(state)
	if (walk === undefined || walk === null || walk.values === undefined) return null
	const values = walk.values
	return walk.names.map((name, i) => `${name} ${values[i]!.toFixed(1)} ${walk.starts[i] === null ? "no route" : `at ${walk.starts[i]}`}`).join(", ")
}

/**
 * Puce lançable de `from` sur la case `to` : portée et motif (`ItemReach.launchAllowed`, moteur `Map.verifyRange`), ligne de vue si la puce
 * l'exige. La permission native (`canUseChip`) est revérifiée à l'exécution.
 */
export function canCastFrom(env: BeamEnv, chip: Chip, from: Cell, to: Cell): boolean {
	return castsAt(env, chip, to.x - from.x, to.y - from.y, from, to)
}

/** `canCastFrom` pour l'écart (`dx`, `dy`) de `from` à `to`, déjà connu ; portées, motif et vue lus une fois par puce (`infoOf`). */
function castsAt(env: BeamEnv, chip: Chip, dx: number, dy: number, from: Cell, to: Cell): boolean {
	const info = infoOf(chip)
	return launchAllowed(info, dx, dy) && (!info.needsLos || env.lineOfSight(from, to))
}
