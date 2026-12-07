// @version:5.8
// file version: 11
import type { Buff } from "./BookCatalog.js"
import { careAt } from "../Context/ItemCare.js"
import { posedShields } from "./AllyGuard.js"
import {
	type BulbAlly, type BulbFoe, type BulbModel, type BulbScene, type BulbTurn, type SimBulb, chooseSummonCell, playSimBulb, summonCells
} from "./BookSummon.js"
import { type LivingBulb, SUMMON_HORIZON, type SummonFacts, bulbWorthOf, livingBulbOf, pebbleNet, summonValue } from "./BookSummonValue.js"
import { type AllyAid, type Plan, type SimEnemy, type SimState, type SummonStep, type TurnStep, laterWeight } from "./BeamTypes.js"
import type { BeamEnv } from "./BeamEnv.js"
import { careStatsOf, dangerWithout, enemyShieldAt, goneOf, killSummonsOfDead, maxLifeOf, regainedPart } from "./BeamFacts.js"

/** Bulbes dans le faisceau : invocation essayée par une étape (`summonOf`) et tour simulé de mes bulbes vivants (`bulbsRound`). */

/**
 * Valeur pour moi (MES poids, `env.objective`) d'un tour d'un bulbe du terrain, comme si c'étaient mes actions : dégâts plafonnés et
 * prime de mise à mort, soin sur moi (poids du soin personnel), soin et boost d'un autre poireau allié (poids des alliés). Un boost sur
 * moi vaut par mes tours suivants (bonus ajouté à l'état simulé, `bulbsRound`), pas ici. Soin ennemi simulé, même règle que mes tours :
 * ses dégâts retirent d'abord les `left` PV regagnés qui restent à sa cible, sans crédit ni prime (`TurnOutcome.regained`).
 */
function bulbValue(env: BeamEnv, turn: BulbTurn, scene: BulbScene, left: number): number {
	let heal = 0
	let allyHeal = 0
	let allyBoost = 0
	for (const cast of turn.casts) {
		if (cast.ally === 0) heal += cast.heal
		else { allyHeal += cast.heal; allyBoost += cast.boost }
	}
	if (turn.damage === 0 && heal === 0 && allyHeal === 0 && allyBoost === 0) return 0
	const life = turn.target < 0 ? 0 : scene.foes[turn.target]!.life
	const kills = turn.target >= 0 && turn.damage > 0 && turn.damage >= life
	const regained = Math.min(turn.damage, left)
	return env.objective.score({
		damage: turn.damage, heal, shield: 0, exposed: 0, progress: 0, kills, won: false,
		tpSpent: 0, boostsCast: 0, ...(allyHeal > 0 ? { allyHeal } : {}), ...(allyBoost > 0 ? { allyBoost } : {}),
		...(regained > 0 ? { regained } : {}), ...(kills && regained > 0 ? { killed: turn.damage - regained } : {})
	})
}

/** Caractéristiques dont un boost d'allié a une valeur (`AllySupport.ts`) : un bulbe n'en boost pas une déjà boostée chez moi. */
const VALUED_BOOSTS: ReadonlySet<Buff["stat"]> = new Set(["strength", "tp", "agility"])

/**
 * Mes caractéristiques boostées au moment du tour de mes bulbes : bonus actifs de ce tour et boosts que je viens de lancer ; pas le bonus
 * d'une arme simulé (`Buff.item`), que le moteur cumule avec la protéine d'un bulbe.
 */
function boostedStats(active: readonly Buff[], cast: readonly { readonly stat: Buff["stat"] }[]): Set<Buff["stat"]> {
	const stats = new Set<Buff["stat"]>()
	for (const buff of active) if (buff.turns > 0 && buff.value > 0 && buff.item === undefined) stats.add(buff.stat)
	for (const boost of cast) stats.add(boost.stat)
	return stats
}

/**
 * Tours où ma force reste boostée à compter de ce tour (fiche 168, `SummonFacts.boosted` ; comme `Buff.turns`, le tour courant compte), sur
 * les bonus que `boostedStats` lit : actifs (tours restants) et lancés ce tour (leur durée) ; 0 : aucun.
 */
function strengthTurns(active: readonly Buff[], cast: readonly Buff[]): number {
	let turns = 0
	for (const buff of active) if (buff.stat === "strength" && buff.turns > 0 && buff.value > 0 && buff.item === undefined) turns = Math.max(turns, buff.turns)
	for (const buff of cast) if (buff.stat === "strength") turns = Math.max(turns, buff.turns)
	return turns
}

/**
 * Ce que voit mon bulbe juste après mon tour `k` : ennemis aux PV `lives`, cible désignée (celle de mon tour si elle vit, sinon la
 * règle locale : l'ennemi vivant le plus proche de ma case finale, à égalité le plus petit id, `TeamOrders.ts`), danger de ma carte
 * sans la part des ennemis morts après mon tour (PV `lives` <= 0), moi d'abord (ma case finale, PV manquants `leaderMissing`, boosts `boosted`) puis, au tour 1 seulement, les autres poireaux alliés (`env.allies`,
 * PV manquants après mon soin d'allié et ceux déjà soignés par mes bulbes, `healed`).
 */
function sceneOf(
	env: BeamEnv, state: SimState, k: number, leaderCell: Cell, lives: readonly number[], targetIdx: number, leaderMissing: number,
	boosted: ReadonlySet<Buff["stat"]>, aided: { readonly aid: AllyAid | null; readonly heal: number }, healed: ReadonlyMap<number, number>
): BulbScene {
	const summon = env.summon!
	// Boucliers de l'ennemi au tour `k` (fiche 118), comme ma table de ce tour ; mes vulnérabilités posées non (`SimEnemy.exposed` : pas mes bulbes).
	// Bulbe de soutien ennemi (fiche 160) : à 0 PV pour mes bulbes, qui ne le visent jamais ; sa part du danger reste tant qu'il vit (`lives`) ; mort
	// dans l'état, ses effets ne protègent plus leurs porteurs (`goneOf`).
	const foes = state.enemies.map((enemy, i): BulbFoe => ({
		enemy: enemy.enemy, cell: enemy.cell, life: enemy.support === true ? 0 : lives[i]!,
		shield: enemyShieldAt(env, enemy.enemy, k, undefined, env.supports === undefined ? undefined : goneOf(env, state, enemy.enemy.id))
	}))
	let dead: number[] | null = null
	foes.forEach((foe, i) => { if (!(lives[i]! > 0)) (dead ??= []).push(foe.enemy.id) })
	let focus = targetIdx >= 0 && foes[targetIdx]!.life > 0 ? targetIdx : -1
	if (focus < 0) {
		let best = Number.POSITIVE_INFINITY
		foes.forEach((foe, i) => {
			if (foe.life <= 0) return
			const d = Math.abs(foe.cell.x - leaderCell.x) + Math.abs(foe.cell.y - leaderCell.y)
			if (d < best || (d === best && foe.enemy.id < foes[focus]!.enemy.id)) { best = d; focus = i }
		})
	}
	const allies: BulbAlly[] = [{
		id: env.me.id, cell: leaderCell, missing: Math.max(0, leaderMissing),
		boostValue: (aid) => aid.boosts.some((boost) => VALUED_BOOSTS.has(boost.stat) && boost.gain > 0 && boosted.has(boost.stat)) ? 0 : summon.leaderBoost(aid)
	}]
	if (k === 0) {
		for (const ally of env.allies ?? []) {
			const mine = aided.aid !== null && aided.aid.ally === ally
			const missing = ally.missing - (mine && aided.aid!.kind === "heal" ? aided.heal : 0) - (healed.get(ally.entity.id) ?? 0)
			allies.push({
				id: ally.entity.id, cell: ally.cell, missing: Math.max(0, missing),
				boostValue: (aid) => mine && aided.aid!.kind === "boost" ? 0 : summon.allyBoost(ally, aid)
			})
		}
	}
	return { foes, focus, danger: dangerWithout(env, k, state.enemies, dead), allies }
}

/** Case d'invocation mémoïsée par état simulé : (case finale, ennemis encore vivants, puce). Elle ne lit ni mes PV ni mes boosts. */
const summonCellsMemo = new WeakMap<SimState, Map<string, Cell | null>>()

/**
 * Invocation de `p.summon` depuis ma case finale : case valide comme le moteur (portée, motif, ligne de vue, libre : ni ma case
 * finale, ni un ennemi vivant, ni un de mes bulbes de l'état simulé, ni une autre entité du terrain réel), choisie sans simuler le bulbe
 * (`chooseSummonCell` : non mortelle, proche d'un ennemi vivant ; danger de ma carte sans les morts de mon tour), mémoïsée par état sur
 * les ennemis VIVANTS. Valeur : moyenne `N_eff × V̄` (`summonValue`, `BookSummonValue.ts`) sur ce que je laisse : mes PV après mon soin
 * (`heal`), les dégâts que j'encaisse par tour (`taken`), ma force boostée ou non, mes dégâts par tour à PT pleins (`SummonEnv.damageAt`)
 * et mes autres bulbes vivants (`livingOf` : leurs soins attendus et leurs protéines passent d'abord, fiche 133), plafonnée par les PV que
 * les ennemis vivants gardent après mon tir (somme des `lives` positifs). Ma force boostée : ses tours à compter de celui-ci (`strengthTurns`,
 * fiche 168 ; la protéine du bulbe vaut les tours d'après). `left`
 * et `followLeft` : PV de ma cible et de celle de la suite après mon tir. Protéine (fiche 124) : valeur provisoire du modèle de contact
 * (`contactOf` depuis ma case finale), mes tours suivants pondérés comme dans le faisceau
 * relativement à ce tour (`laterWeight`, le 3e pour tout tour au-delà) ; l'enchaînement la corrige par ses tours simulés (`summonCredit`).
 * Caillou (fiche 309) : compté à partir du premier tour du bulbe où un ennemi vivant est à sa portée depuis la case d'invocation
 * (`bulbContactOf`), net des boucliers de sa cible à chacun de ses tours (fiche 133, `pebblesOf`).
 */
export function summonOf(
	env: BeamEnv, p: Plan, left: number, heal: number, followLeft: number, taken: number
): SummonStep | null {
	const summon = env.summon!
	const { state, k } = p
	const option = p.summon!.option
	const from = p.finalCell
	const targetIdx = p.target === null ? -1 : state.enemies.indexOf(p.target)
	const followIdx = p.follow === undefined ? -1 : state.enemies.indexOf(p.follow.target)
	const lives = state.enemies.map((enemy, i) => i === targetIdx ? left : i === followIdx ? followLeft : enemy.life)
	// Ennemis que mon bulbe vise : sans les bulbes de soutien (fiche 160, `sceneOf`).
	const aims = state.enemies.some((enemy) => enemy.support === true) ? lives.map((life, i) => state.enemies[i]!.support === true ? 0 : life) : lives
	const key = `${from.id}|${lives.map((life) => life > 0 ? 1 : 0).join("")}|${option.chipIdx}`
	let memo = summonCellsMemo.get(state)
	if (memo === undefined) summonCellsMemo.set(state, memo = new Map())
	let cell = memo.get(key)
	if (cell === undefined) {
		const tracked = new Set<number>([env.me.id, ...state.enemies.map((enemy) => enemy.enemy.id), ...state.bulbs.map((bulb) => bulb.id)])
		const free = (at: Cell): boolean => !at.obstacle && at.id !== from.id &&
			!state.enemies.some((enemy, i) => lives[i]! > 0 && enemy.cell.id === at.id) && !state.bulbs.some((bulb) => bulb.cell.id === at.id) &&
			(at.entity === null || at.entity === undefined || tracked.has(at.entity.id))
		const cells = summonCells(option.chip, from, summon.cellAt, free)
		env.budget.tick(cells.length + 1)
		cell = null
		if (cells.length > 0) {
			const gone = state.enemies.filter((_, i) => !(lives[i]! > 0)).map((enemy) => enemy.enemy.id)
			const foes = state.enemies.filter((_, i) => aims[i]! > 0).map((enemy) => enemy.cell)
			cell = chooseSummonCell(cells, option.model, foes, dangerWithout(env, k, state.enemies, gone.length === 0 ? null : gone),
				(at) => !option.chip.needsLos || env.lineOfSight(from, at))
		}
		memo.set(key, cell)
	}
	if (cell === null) return null
	const boosted = strengthTurns(state.buffs, p.variant.buffs)
	let force = env.catalog.base.strength
	for (const buff of state.buffs) if (buff.stat === "strength") force += buff.value
	for (const buff of p.variant.buffs) if (buff.stat === "strength") force += buff.value
	let enemyLife = 0
	for (const life of aims) if (life > 0) enemyLife += life
	const discount: number[] = []
	for (let j = 1; j < SUMMON_HORIZON + option.worth.cover; j++) discount.push(laterWeight(k, j))
	// Cible du bulbe (`sceneOf` : ma cible si elle vit, sinon l'ennemi le plus proche de ma case finale) : ses PV regagnés que mon tour laisse.
	const aimed = targetIdx >= 0 && aims[targetIdx]! > 0 ? targetIdx : followIdx >= 0 && aims[followIdx]! > 0 ? followIdx : nearestIdx(state.enemies, aims, from)
	const regained = aimed < 0 ? 0 : regainedPart(state.enemies[aimed]!, lives[aimed]!)
	const facts: SummonFacts = {
		missing: Math.max(0, maxLifeOf(env, state) - Math.min(maxLifeOf(env, state), state.life + heal)), taken, force, boosted, damage: summon.damageAt(force),
		contact: contactOf(env, state.enemies, aims, from), discount, ...(state.bulbs.length > 0 ? { bulbs: livingOf(state) } : {}), enemyLife,
		bulbContact: bulbContactOf(option.model, cell, state.enemies, aims, 0), ...(regained > 0 ? { regained } : {}),
		...(aimed < 0 ? {} : { pebbles: pebblesOf(env, option.model, state.enemies[aimed]!.enemy, k) })
	}
	const value = summonValue(option.worth, summon.weights, facts)
	// Prix d'un de ses PV pour mes coups de zone des tours suivants (fiche 128) : sa valeur à l'invocation répartie sur ses PV.
	const price = option.model.life > 0 ? Math.max(0, value.total) / option.model.life : 0
	return { chip: option.chip, cell, bulb: { model: option.model, id: -1, cell, cooldowns: [], life: option.model.life, price }, value, facts }
}

/** Bulbes vivants de `livingOf`, mémoïsés par état simulé : chaque candidat « invoquer » de l'état lit la même liste. */
const livingMemo = new WeakMap<SimState, readonly LivingBulb[]>()

/**
 * Mes bulbes de l'état (terrain et invoqués dans l'enchaînement) tels que la valeur d'un bulbe suivant les lit (fiche 133) : ce que vaut
 * chacun (`bulbWorthOf`, son modèle) et la recharge de sa puce de boost (`SimBulb.cooldowns` ; vides pour un bulbe de l'enchaînement : prête).
 */
function livingOf(state: SimState): readonly LivingBulb[] {
	let living = livingMemo.get(state)
	if (living === undefined) livingMemo.set(state, living = state.bulbs.map((bulb) => livingBulbOf(bulbWorthOf(bulb.model), bulb.cooldowns)))
	return living
}

/** Cailloux nets de `pebblesOf` par recherche, modèle de bulbe puis (ennemi, mon tour) : les boucliers d'un tour ne dépendent pas de l'état. */
const pebblesMemo = new WeakMap<BeamEnv, Map<BulbModel, Map<number, readonly number[]>>>()

/**
 * Caillou du bulbe `model` sur l'ennemi `enemy` à chacun de ses tours k = 0 à R − 1 (fiche 133, `pebbleNet`) : il joue juste après mon tour
 * `at` + k, face aux boucliers de ce tour (`enemyShieldAt`, fiche 118), comme mes bulbes du terrain (`sceneOf` ; sans mes vulnérabilités posées).
 */
export function pebblesOf(env: BeamEnv, model: BulbModel, enemy: Entity, at: number): readonly number[] {
	let byModel = pebblesMemo.get(env)
	if (byModel === undefined) pebblesMemo.set(env, byModel = new Map())
	let byTarget = byModel.get(model)
	if (byTarget === undefined) byModel.set(model, byTarget = new Map())
	const key = (enemy.id ?? 0) * 64 + at
	let pebbles = byTarget.get(key)
	if (pebbles === undefined) {
		const read: number[] = []
		for (let k = 0; k < SUMMON_HORIZON; k++) read.push(pebbleNet(model, enemyShieldAt(env, enemy, at + k)))
		byTarget.set(key, pebbles = read)
	}
	return pebbles
}

/** Indice de l'ennemi vivant (`lives`) le plus proche de `from` à vol d'oiseau ; -1 sans ennemi vivant. */
export function nearestIdx(enemies: readonly SimEnemy[], lives: readonly number[], from: Cell): number {
	let best = -1
	let distance = Number.POSITIVE_INFINITY
	enemies.forEach((enemy, i) => {
		const d = Math.abs(enemy.cell.x - from.x) + Math.abs(enemy.cell.y - from.y)
		if (lives[i]! > 0 && d < distance) { best = i; distance = d }
	})
	return best
}

/**
 * Premier de mes tours suivants (1 : le prochain) où je peux frapper depuis `from`, modèle de contact de la fiche 109 (`AllySupport.ts`,
 * `contactTurn`) : l'écart (distance − ma portée max, `book.maxDistance`) se ferme de mes PM de base et des PM de l'ennemi par tour ; le plus
 * tôt sur les ennemis vivants (`lives`). Infini sans ennemi qui puisse être rejoint.
 */
export function contactOf(env: BeamEnv, enemies: readonly SimEnemy[], lives: readonly number[], from: Cell): number {
	const reach = env.catalog.book.maxDistance
	const mp = Math.max(0, env.catalog.base.mp)
	let first = Number.POSITIVE_INFINITY
	enemies.forEach((enemy, i) => {
		if (!(lives[i]! > 0)) return
		const gap = Math.abs(enemy.cell.x - from.x) + Math.abs(enemy.cell.y - from.y) - reach
		const speed = mp + (Number.isFinite(enemy.enemy.mp) ? Math.max(0, enemy.enemy.mp) : 0)
		first = Math.min(first, gap <= 0 ? 1 : speed > 0 ? Math.max(1, Math.ceil(gap / speed)) : Number.POSITIVE_INFINITY)
	})
	return first
}

/**
 * Premier tour du bulbe `model` (0 : celui de l'invocation, il joue juste après moi) où un ennemi vivant (`lives`) est à portée de ses puces
 * à dégâts depuis `from` (fiche 309), même modèle de contact que `contactOf` : l'écart (distance − portée max de ses puces à dégâts − ses
 * PM, `closer` en moins) se ferme de ses PM et des PM de l'ennemi à chaque tour suivant ; le plus tôt sur les ennemis vivants (il vise la
 * cible désignée seulement s'il l'atteint ce tour). `closer` : portée de la puce d'invocation quand la case n'est pas encore choisie
 * (invocation future, `laterSummonValues`). Infini sans ennemi qui puisse être rejoint.
 */
export function bulbContactOf(model: BulbModel, from: Cell, enemies: readonly SimEnemy[], lives: readonly number[], closer: number): number {
	const mp = Math.max(0, model.mp)
	const reach = model.book.maxDistance + mp + Math.max(0, closer)
	let first = Number.POSITIVE_INFINITY
	enemies.forEach((enemy, i) => {
		if (!(lives[i]! > 0)) return
		const gap = Math.abs(enemy.cell.x - from.x) + Math.abs(enemy.cell.y - from.y) - reach
		const speed = mp + (Number.isFinite(enemy.enemy.mp) ? Math.max(0, enemy.enemy.mp) : 0)
		first = Math.min(first, gap <= 0 ? 0 : speed > 0 ? Math.ceil(gap / speed) : Number.POSITIVE_INFINITY)
	})
	return first
}

/** Ce que le tour de mes bulbes laisse à l'état suivant : bulbes après leur tour, valeur pour moi, soin reçu, bonus reçus. */
export interface BulbsRound { readonly bulbs: readonly SimBulb[]; readonly allies: number; readonly heal: number; readonly buffs: readonly Buff[] }

/**
 * Tour de mes bulbes DÉJÀ sur le terrain juste après le mien (ordre du moteur, `Order.addSummon` : le dernier invoqué d'abord) :
 * `playSimBulb`, LEURS poids, sur ce que je laisse et ce que les précédents ont fait. Le bulbe que j'invoque ce tour n'est pas joué :
 * sa valeur moyenne est déjà dans le score de l'étape (`summonOf`), il entre tel quel dans l'état suivant, comme ceux déjà invoqués
 * dans l'enchaînement (`id` -1). Rend les bulbes, la valeur de leurs tours pour moi (`bulbValue`, ajoutée au score de l'enchaînement
 * avec le poids du tour), le soin qu'ils me donnent et leurs boosts sur moi : bonus de mes tours suivants pendant TOUTE la durée de
 * l'effet (il tombe au début du tour du bulbe T + durée : une protéine de durée 2 couvre mes tours T + 1 et T + 2 ; avant : durée − 1,
 * sous-estimé de moitié, combats 55084891 et 55084979). `lives` est diminué de leurs dégâts.
 */
export function bulbsRound(env: BeamEnv, state: SimState, step: TurnStep, lives: number[]): BulbsRound {
	const bulbs: SimBulb[] = []
	const buffs: Buff[] = []
	const boosted = boostedStats(state.buffs, step.boosts)
	const healed = new Map<number, number>()
	let allies = 0
	let heal = 0
	if (step.summon !== null) bulbs.push(step.summon.bulb)
	const targetIdx = step.target === null ? -1 : state.enemies.indexOf(step.target)
	const aided = { aid: step.allyAid, heal: step.outcome.allyHeal ?? 0 }
	for (const bulb of state.bulbs) {
		if (bulb.id < 0) { bulbs.push(bulb); continue }
		// Une unité par bulbe simulé (fiche 135) : la garde du budget contrôle chaque tour de bulbe des états suivants (`childOf`).
		env.budget.tick(1)
		// Ma vie max après mon tour : gains de vie max de mes soutiens compris (`TurnStep.lifted`).
		const leaderMax = maxLifeOf(env, state) + (step.lifted ?? 0)
		const leaderLife = Math.min(leaderMax, state.life + step.restored - (step.outcome.self ?? 0) + heal)
		const scene = sceneOf(env, state, step.plan.k, step.finalCell, lives, targetIdx, leaderMax - leaderLife, boosted, aided, healed)
		const turn = playSimBulb(env.summon!.world, guardedBulb(env, state, step, bulb), scene)
		// Soin ennemi simulé : ses dégâts retirent d'abord ce qu'il reste des PV regagnés de sa cible (`regainedPart`), sans crédit.
		let left = 0
		if (turn.target >= 0) {
			const before = lives[turn.target]!
			left = regainedPart(state.enemies[turn.target]!, before)
			lives[turn.target] = Math.max(0, before - turn.damage)
			if (lives[turn.target] === 0) killSummonsOfDead(env, state.enemies, lives)
		}
		allies += bulbValue(env, turn, scene, left)
		for (const cast of turn.casts) {
			if (cast.ally > 0) { const id = scene.allies[cast.ally]!.id; healed.set(id, (healed.get(id) ?? 0) + cast.heal); continue }
			heal += cast.heal
			for (const boost of cast.aid.boosts) {
				boosted.add(boost.stat)
				buffs.push({ stat: boost.stat, value: boost.gain, turns: boost.turns })
			}
		}
		bulbs.push(elapsed(turn.bulb))
	}
	return { bulbs, allies, heal, buffs }
}

/**
 * Le bulbe `bulb` avant son tour, avec ma protection de l'étape s'il en est la cible (fiche 146, `TurnStep.allyAid`) : boucliers aux statistiques
 * de mon tour (`careStatsOf`, `careAt`), pour leur durée, posés comme le moteur (`Effect.createEffect` : non cumulable, il remplace celui de la même
 * puce ; non remplaçable, rien tant que l'ancien dure) ; vie max gagnée ajoutée à ses PV. Sinon le bulbe tel quel.
 */
function guardedBulb(env: BeamEnv, state: SimState, step: TurnStep, bulb: SimBulb): SimBulb {
	const aid = step.allyAid
	if (aid === null || aid.kind !== "protect" || aid.ally.entity.id !== bulb.id) return bulb
	const care = careAt(aid.care, careStatsOf(env, state, step.plan.variant))
	const shields = posedShields(bulb.shields ?? [], care, aid.chip.id, aid.guard!.stacks, aid.guard!.locked)
	return { ...bulb, life: bulb.life + care.vitality, ...(shields.length === 0 ? {} : { shields }) }
}

/** Le bulbe après la manche : ses boucliers perdent un tour, retirés à 0 (seule la durée les fait tomber, fiche 146). */
function elapsed(bulb: SimBulb): SimBulb {
	const shields = bulb.shields
	if (shields === undefined) return bulb
	return { ...bulb, shields: shields.map((shield) => ({ ...shield, turns: shield.turns - 1 })).filter((shield) => shield.turns > 0) }
}
