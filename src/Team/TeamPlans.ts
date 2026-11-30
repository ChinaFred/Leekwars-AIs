// @version:5.8
// file version: 15
import { allyMp, allyTp } from "../Classes/Plannification/AllySupport.js"
import { noteAllyPlansCost, releaseAllyPlansReserve } from "./AllyPlanReserve.js"
import { BOOK_SEARCH_FRACTION, BookBudget } from "../Classes/Plannification/BookBudget.js"
import { OPS_BUDGET } from "../Toolbox/Budgets.js"
import { contextForAlly, enemyModelOptions, teamTargetRule } from "../Brain/TurnObservation.js"
import type { LeekProfile } from "../Classes/LeekProfile.js"
import type { ReachableCells } from "../Classes/Context/ReachableCells.js"
import { aliveEnemies } from "../Classes/Context/Targets.js"
import { planWithBook } from "../Classes/Plannification/BookPlanner.js"
import { TacticalPlan, weaponSegmentsOf } from "../Classes/Plannification/TacticalTypes.js"
import { guarded } from "../Toolbox/Debug.js"
import { log, LOG_CONTEXT } from "../Toolbox/Logger.js"
import { logBoardMessage, logTeamMessages, teamChannel } from "./TeamChannel.js"
import { announcedProfile, weightsText } from "./TeamProfiles.js"
import { focusInReach, followerFocus } from "./TeamOrders.js"
import { isAllySummon, isOurs } from "./TeamRoles.js"

const FILE = "src/Team/TeamPlans.ts"

/**
 * SANS APPELANT depuis la fiche 304 (voie A, décision de l'éleveur) : le chef ne calcule plus de plan (`planForAllies`), le bulbe n'en lit
 * plus (`followLeaderPlan`) ; chacun cherche le sien à son tour (`BulbTurn.ts`). Seuls `followerPlanning` (sans plan), `receiveLeaderPlan`
 * (journal des messages) et `followerTarget` servent encore, au poireau suiveur. Retrait du reste : fiche 305, après validation en combat.
 *
 * PLANS DU CHEF : en fin de tour, s'il reste des opérations, le chef CALCULE un plan pour chaque BULBE allié de notre éleveur
 * (`isOurs` ; le bulbe d'un autre éleveur n'en reçoit pas, son IA ne les lit pas) et le lui ENVOIE ; il ne
 * joue jamais à la place d'un autre. Un POIREAU allié ne reçoit aucun plan et n'en lit aucun : il cherche le sien à son tour, sur
 * l'état réel (un ennemi joue toujours entre deux poireaux d'une équipe : le plan du chef était lu sur un état qui avait changé).
 * Calcul : le livre vu depuis le bulbe (sa case, ses PT et PM, son équipement, sa carte de danger d'après les ennemis observés par le
 * chef, rangées dans l'entrée de l'allié, `contextForAlly`), avec le profil des bulbes et la cible désignée. Envoi : sur le tableau du
 * module (lu par les bulbes que le chef a invoqués, qui partagent ce module) et par message (`TeamChannel.ts`). Le code du plan d'un
 * poireau (profil annoncé `announcedProfile`, plan lu par message) reste en place sans appelant : son retrait attend la fiche 305.
 *
 * À son tour, le bulbe (`followLeaderPlan`) EXÉCUTE le plan s'il vaut encore : même tour, allié sur la case prévue, ennemis aux
 * cases prévues et cible vivante, PT et PM suffisants, puces prêtes et armes connues (puces, armes, cible, alliés et cases sont
 * reliés à ses objets du tour par leur `id` et leurs coordonnées). Sinon il S'EN INSPIRE : son propre livre reprend la CIBLE du
 * plan (si elle est touchable) ; son soutien d'allié (soin ou boost) n'est pas imposé, le score le choisit sur les PV réels.
 * Hypothèses non vérifiées en combat : PT d'un allié hors de son tour (le plus grand `tp` vu), ordre de jeu, coût en opérations.
 */
const TAG = "kassbi-plan-1"

export type AidKind = "heal" | "boost"

/** Plan envoyé : ids et coordonnées seulement, identique sur le tableau et dans le message. */
export interface SentPlan {
	readonly turn: number
	readonly leader: number
	readonly ally: number
	readonly origin: readonly [number, number]
	readonly target: number
	readonly shot: readonly [number, number]
	readonly destination: readonly [number, number]
	readonly beforeMp: number
	readonly afterMp: number
	readonly tpUsed: number
	readonly segments: ReadonlyArray<readonly [number, number]>
	readonly chips: readonly number[]
	/** Case visée de chaque lancer de `chips` (même indice) pour une puce de zone visée à côté de la cible ; null : sur la cible. */
	readonly chipAims: ReadonlyArray<readonly [number, number] | null>
	readonly protection: readonly number[]
	readonly boosts: readonly number[]
	readonly tpGain: number
	readonly mpBoost: number
	readonly mpGain: number
	readonly supports: ReadonlyArray<readonly [number, number, AidKind]>
	readonly enemies: ReadonlyArray<readonly [number, number, number]>
	readonly laserAllies: readonly number[]
	readonly usefulDamage: number
	readonly danger: number
	readonly score: number
	/** Suite du livre (`TacticalPlan.followUp`) : 2e ennemi après la mise à mort de `target` ; absente : tout sur `target`. */
	readonly followUp?: SentFollowUp
}

/** Suite envoyée : cible, puces (et leurs cases visées, null : sur la cible), segments [arme, tirs], dégâts utiles prévus. */
export interface SentFollowUp {
	readonly target: number
	readonly chips: readonly number[]
	readonly chipAims: ReadonlyArray<readonly [number, number] | null>
	readonly segments: ReadonlyArray<readonly [number, number]>
	readonly usefulDamage: number
}

/** Intention d'un plan : ce dont l'allié s'inspire quand il ne peut pas l'exécuter tel quel. `aid` n'est plus lu (fiche 302). */
export interface PlanIntent {
	readonly target: number
	readonly aid: { readonly allyId: number; readonly kind: AidKind } | null
}

/** Plans posés sur le tableau du module, par allié. */
const board = new Map<number, SentPlan>()

/** Tests : chaque IA du jeu a son propre module, les tests les partagent. */
export function resetTeamPlans(): void {
	board.clear()
}

export function sentPlanOf(leader: number, ally: Entity, plan: TacticalPlan): SentPlan {
	return {
		turn: Fight.turn, leader, ally: ally.id, origin: [ally.cell.x, ally.cell.y], target: plan.target.id,
		shot: [plan.shotCell.x, plan.shotCell.y], destination: [plan.destination.x, plan.destination.y],
		beforeMp: plan.beforeMp, afterMp: plan.afterMp, tpUsed: plan.tpUsed,
		segments: weaponSegmentsOf(plan).map((segment) => [segment.weapon.id, segment.shots] as const),
		chips: plan.chips.map((chip) => chip.id), protection: plan.protection.map((chip) => chip.id),
		chipAims: plan.chips.map((_, i) => { const aim = plan.chipAims?.[i] ?? null; return aim === null ? null : [aim.x, aim.y] as const }),
		boosts: (plan.boost?.chips ?? []).map((chip) => chip.id), tpGain: plan.boost?.tpGain ?? 0,
		mpBoost: plan.mpBoost?.chip.id ?? -1, mpGain: plan.mpBoost?.gain ?? 0,
		supports: (plan.allySupports ?? []).map((aid) => [aid.chip.id, aid.ally.id, aid.kind] as const),
		enemies: (plan.state?.enemies ?? []).map(({ enemy, cell }) => [enemy.id, cell.x, cell.y] as const),
		laserAllies: [...(plan.laserAllies ?? [])], usefulDamage: plan.usefulDamage, danger: plan.danger, score: plan.score,
		...(plan.followUp === undefined ? {} : { followUp: {
			target: plan.followUp.target.id, chips: plan.followUp.chips.map((chip) => chip.id),
			chipAims: plan.followUp.chips.map((_, i) => { const aim = plan.followUp!.chipAims?.[i] ?? null; return aim === null ? null : [aim.x, aim.y] as const }),
			segments: plan.followUp.weaponSegments.map((segment) => [segment.weapon.id, segment.shots] as const), usefulDamage: plan.followUp.usefulDamage
		} })
	}
}

/** Cases visées encodées : -1 (sur la cible) ou [x, y]. */
const encodeAims = (aims: SentPlan["chipAims"]): unknown[] => aims.map((aim) => aim === null ? -1 : [...aim])

/** Message `kassbi-plan-1` : 25 champs, puis la suite en champ final optionnel `[cible, puces, cases visées, segments, dégâts]`. */
export function encodePlan(sent: SentPlan): unknown[] {
	const follow = sent.followUp
	return [TAG, sent.turn, sent.leader, sent.ally, [...sent.origin], sent.target, [...sent.shot], [...sent.destination], sent.beforeMp,
		sent.afterMp, sent.tpUsed, sent.segments.map((s) => [...s]), [...sent.chips], [...sent.protection], [...sent.boosts], sent.tpGain,
		sent.mpBoost, sent.mpGain, sent.supports.map((s) => [s[0], s[1], s[2] === "heal" ? 0 : 1]), sent.enemies.map((e) => [...e]),
		[...sent.laserAllies], sent.usefulDamage, sent.danger, sent.score, encodeAims(sent.chipAims),
		...(follow === undefined ? [] : [[follow.target, [...follow.chips], encodeAims(follow.chipAims), follow.segments.map((s) => [...s]), follow.usefulDamage]])]
}

const isInt = (value: unknown): value is number => Number.isInteger(value)
const isNum = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value)
const ints = (value: unknown): number[] | null => Array.isArray(value) && value.every(isInt) ? value as number[] : null
const tuples = (value: unknown, size: number): number[][] | null =>
	Array.isArray(value) && value.every((entry) => Array.isArray(entry) && entry.length === size && entry.every(isInt)) ? value as number[][] : null
const pair = (value: unknown): [number, number] | null => { const v = ints(value); return v !== null && v.length === 2 ? [v[0]!, v[1]!] : null }
/** Cases visées décodées (-1 : sur la cible), ou null si l'une est malformée. */
const decodeAims = (aims: unknown): Array<[number, number] | null> | null => {
	if (!Array.isArray(aims)) return null
	const decoded = aims.map((aim) => aim === -1 ? null : pair(aim))
	return decoded.some((aim, i) => aim === null && aims[i] !== -1) ? null : decoded
}

/** Suite décodée (champ final optionnel), ou null si elle est malformée. */
function decodeFollowUp(value: unknown): SentFollowUp | null {
	if (!Array.isArray(value) || value.length !== 5) return null
	const [target, chips, aims, segments, usefulDamage] = value
	const c = ints(chips), a = decodeAims(aims), seg = tuples(segments, 2)
	if (!isInt(target) || c === null || a === null || a.length !== c.length || seg === null || !isNum(usefulDamage)) return null
	return { target, chips: c, chipAims: a, segments: seg.map((x) => [x[0]!, x[1]!] as const), usefulDamage }
}

export function decodePlan(params: unknown): SentPlan | null {
	if (!Array.isArray(params) || params[0] !== TAG || params.length < 25) return null
	const [, turn, leader, ally, origin, target, shot, destination, beforeMp, afterMp, tpUsed, segments, chips, protection, boosts, tpGain,
		mpBoost, mpGain, supports, enemies, laserAllies, usefulDamage, danger, score, aims, follow] = params
	const chipAims = decodeAims(aims)
	if (chipAims === null) return null
	// Suite : champ final optionnel ; un ancien message (25 champs) reste valide, une suite malformée invalide le message.
	const followUp = params.length > 25 ? decodeFollowUp(follow) : undefined
	if (followUp === null) return null
	const o = pair(origin), s = pair(shot), d = pair(destination)
	const seg = tuples(segments, 2), sup = tuples(supports, 3), en = tuples(enemies, 3)
	const c = ints(chips), p = ints(protection), b = ints(boosts), l = ints(laserAllies)
	if (!isInt(turn) || !isInt(leader) || !isInt(ally) || !isInt(target) || o === null || s === null || d === null || !isInt(beforeMp) ||
		!isInt(afterMp) || !isNum(tpUsed) || seg === null || c === null || p === null || b === null || !isNum(tpGain) || !isInt(mpBoost) ||
		!isNum(mpGain) || sup === null || en === null || l === null || !isNum(usefulDamage) || !isNum(danger) || !isNum(score)) return null
	return {
		turn, leader, ally, origin: o, target, shot: s, destination: d, beforeMp, afterMp, tpUsed,
		segments: seg.map((x) => [x[0]!, x[1]!] as const), chips: c, chipAims, protection: p, boosts: b, tpGain, mpBoost, mpGain,
		supports: sup.map((x) => [x[0]!, x[1]!, x[2] === 0 ? "heal" : "boost"] as const), enemies: en.map((x) => [x[0]!, x[1]!, x[2]!] as const),
		laserAllies: l, usefulDamage, danger, score, ...(followUp === undefined ? {} : { followUp })
	}
}

/**
 * L'allié vu par le planificateur pour SON prochain tour : ses champs copiés, PT et PM = `maxTP` / `maxMP` (doc officielle ; hors de
 * son tour, `tp` et `mp` sont ses restes : 0 juste après une invocation, plan à 0 PT au combat 55084891), sinon le plus grand `tp` vu.
 */
function viewOf(ally: Entity): Me {
	return {
		id: ally.id, name: ally.name, cell: ally.cell, life: ally.life, maxLife: ally.maxLife, mp: allyMp(ally), tp: allyTp(ally),
		weapon: ally.weapon, weapons: ally.weapons, chips: ally.chips, strength: ally.strength, agility: ally.agility,
		absoluteShield: ally.absoluteShield, relativeShield: ally.relativeShield, level: ally.level, science: ally.science,
		magic: ally.magic, resistance: ally.resistance, frequency: ally.frequency, cores: ally.cores, ram: ally.ram,
		wisdom: ally.wisdom, effects: ally.effects, launchedEffects: ally.launchedEffects, summoned: isAllySummon(ally),
		distance: (target: Entity) => Math.abs(ally.cell.x - target.cell.x) + Math.abs(ally.cell.y - target.cell.y)
	} as unknown as Me
}

/** Un plan d'allié de plus tient sous `TEAM_PLANS` : opérations du tour + coût mesuré du dernier plan d'allié du tour (0 au premier). */
export function allyPlanAffordable(used: number, maximum: number, lastCost: number): boolean {
	return !Number.isFinite(maximum) || maximum <= 0 || used + lastCost <= maximum * OPS_BUDGET.TEAM_PLANS
}

function operations(): number {
	return typeof System === "undefined" ? 0 : System.operations
}

/**
 * Chef, fin de tour : un plan pour chaque bulbe allié vivant (profil `bulbProfile`), posé sur le tableau et envoyé par message ;
 * aucun pour un poireau allié, qui cherche lui-même à son tour avec ses poids. Plafond `TEAM_PLANS` (0,95 du total : il ne
 * reste rien à jouer) pour la carte de danger de l'allié et son livre, SANS la réserve de la recherche du chef (levée ici, voir
 * `AllyPlanReserve.ts`) ; le premier allié du tour n'est jamais refusé pour son coût (la réserve lui a gardé sa place), un allié de
 * plus seulement si le coût mesuré du plan précédent de ce tour y tient. Les plans mesurés fixent la réserve du tour suivant :
 * `executionOps` (dépensé par le chef entre la fin de sa recherche et ici, son plan exécuté ; 0 sans plan) + le plus gros plan.
 * Lignes `[Team] plan sent to #… <poids>`, `[Team] plan for #… : …`, `[Team] ally plans cost: …`.
 */
export function planForAllies(leader: Me, bulbProfile: LeekProfile, focus: number | null, executionOps = 0): void {
	releaseAllyPlansReserve()
	const costs: number[] = []
	// Bulbes de notre éleveur seulement : un poireau allié cherche son plan à son tour, sur l'état réel ; l'IA d'un autre
	// éleveur ne lit pas nos plans.
	const allies = Fight.getAllies().filter((ally) => ally.id !== leader.id && ally.life > 0 && isAllySummon(ally) && isOurs(ally))
	allies.sort((a, b) => Number(isAllySummon(a)) - Number(isAllySummon(b)) || a.id - b.id)
	for (const ally of allies) {
		const bulb = isAllySummon(ally)
		const profile = bulb ? bulbProfile : announcedProfile(ally.id)
		if (profile === null) {
			board.delete(ally.id)
			log(() => `[Team] plan for #${ally.id}: none (profile not yet announced): it searches itself`, LOG_CONTEXT.STRATEGY)
			continue
		}
		const maximum = typeof System === "undefined" ? Number.POSITIVE_INFINITY : System.maxOperations
		const lastCost = costs.length === 0 ? 0 : costs[costs.length - 1]!
		if (!allyPlanAffordable(operations(), maximum, lastCost)) {
			log(() => `[Team] plan for #${ally.id}: skipped, ops ${operations()}/${maximum} + last ally plan ${Math.round(lastCost)} ` +
				`> ${OPS_BUDGET.TEAM_PLANS * 100}%: it searches itself`, LOG_CONTEXT.STRATEGY)
			break
		}
		const before = operations()
		guarded(FILE, "planForAlly", () => {
			const view = viewOf(ally)
			const context = { ...contextForAlly(view), hitMe: teamTargetRule }
			const target = focus === null ? undefined : aliveEnemies().find((enemy) => enemy.id === focus)
			const plan = planWithBook(view, context, profile, {
				focus: target !== undefined && focusInReach(view, target, context.reachable) ? target.id : undefined,
				...enemyModelOptions(),
				allies: Fight.getAllies().filter((other) => other.id !== ally.id && !isAllySummon(other)), bulbProfile,
				budget: new BookBudget(undefined, BOOK_SEARCH_FRACTION, OPS_BUDGET.TEAM_PLANS),
				cutLabel: { origin: `livre (plan de l'allié #${ally.id})`, fallback: "l'allié cherche lui-même à son tour" }
			})
			if (plan === null) {
				board.delete(ally.id)
				log(() => `[Team] plan for #${ally.id}: none (nothing useful found for it, or data cut): it searches itself`, LOG_CONTEXT.STRATEGY)
				return
			}
			const sent = sentPlanOf(leader.id, ally, plan)
			board.set(ally.id, sent)
			const channel = teamChannel()
			channel?.sendAll(encodePlan(sent))
			log(() => `[Team] plan sent to #${ally.id} (${bulb ? "bulb" : "leek"}): target #${sent.target}` +
				`${sent.followUp === undefined ? "" : ` then #${sent.followUp.target}`}, ${sent.tpUsed} TP` +
				`${sent.supports.map((s) => `, ally ${s[2]} #${s[1]}`).join("")}, ${channel === null ? "board only" : `board + message (${channel.where})`}` +
				`, ${bulb ? "bulb" : "announced"} weights ${weightsText(profile.weights)}`, LOG_CONTEXT.STRATEGY)
		})
		costs.push(operations() - before)
	}
	if (costs.length === 0) return
	const biggest = Math.max(...costs)
	noteAllyPlansCost(executionOps + biggest)
	log(() => `[Team] ally plans cost: ${costs.map((cost) => Math.round(cost)).join(" + ")} ops after ${Math.round(executionOps)} ops of leader execution, ` +
		`reserve for the next turns ${Math.round(executionOps + biggest)} ops`, LOG_CONTEXT.STRATEGY)
}

/**
 * Plan du chef `leaderId` pour `me`, du tour courant ou du précédent : tableau (si `useBoard`), sinon messages. Retiré du tableau ;
 * plan lu sur le tableau : ligne `[Team] message from #… (board)` (`TEAM_MESSAGE`).
 */
function receivePlan(me: Me, leaderId: number, useBoard: boolean): SentPlan | null {
	const fresh = (sent: SentPlan): boolean => sent.leader === leaderId && sent.ally === me.id && sent.turn >= Fight.turn - 1
	const stored = board.get(me.id)
	if (useBoard && stored !== undefined && fresh(stored)) {
		board.delete(me.id)
		logBoardMessage(stored.leader, () => encodePlan(stored))
		return stored
	}
	let best: SentPlan | null = null
	for (const message of teamChannel()?.received() ?? []) {
		if (message.author !== leaderId) continue
		const sent = decodePlan(message.params)
		if (sent !== null && fresh(sent) && (best === null || sent.turn > best.turn)) best = sent
	}
	return best
}

/** Plan relié aux objets du tour de `me`, ou la raison pour laquelle il ne vaut plus. */
function bindPlan(me: Me, sent: SentPlan): { plan: TacticalPlan } | { reason: string } {
	if (sent.turn !== Fight.turn) return { reason: "plan from another turn" }
	if (me.cell.x !== sent.origin[0] || me.cell.y !== sent.origin[1]) return { reason: "not on the planned cell" }
	const enemies = aliveEnemies()
	const enemyOf = (id: number): Entity | undefined => enemies.find((enemy) => enemy.id === id && enemy.life > 0)
	const state: Array<{ enemy: Entity; cell: Cell }> = []
	for (const [id, x, y] of sent.enemies) {
		const enemy = enemyOf(id)
		const cell = Field.cellFromXY(x, y)
		if (enemy === undefined || cell === null || enemy.cell.x !== x || enemy.cell.y !== y) return { reason: "enemies moved" }
		state.push({ enemy, cell })
	}
	const target = enemyOf(sent.target)
	if (target === undefined) return { reason: "target gone" }
	if (me.tp < sent.tpUsed - sent.tpGain || me.mp < sent.beforeMp + sent.afterMp - sent.mpGain) return { reason: "not enough TP or MP" }
	const chipOf = (id: number): Chip | undefined => me.chips.find((own) => own.id === id && own.currentCooldown === 0)
	const chipsOf = (ids: readonly number[]): Chip[] | null => {
		const out: Chip[] = []
		for (const id of ids) { const chip = chipOf(id); if (chip === undefined) return null; out.push(chip) }
		return out
	}
	const attack = chipsOf(sent.chips), protection = chipsOf(sent.protection), boosts = chipsOf(sent.boosts)
	const mpBoost = sent.mpBoost < 0 ? undefined : chipOf(sent.mpBoost)
	const segments: Array<{ weapon: Weapon; shots: number }> = []
	for (const [id, shots] of sent.segments) {
		const weapon = me.weapons.find((own) => own.id === id)
		if (weapon === undefined) return { reason: "weapon not available" }
		segments.push({ weapon, shots })
	}
	const supports: Array<{ chip: Chip; ally: Entity; kind: AidKind }> = []
	for (const [chipId, allyId, kind] of sent.supports) {
		const chip = chipOf(chipId)
		const ally = Fight.getAllies().find((other) => other.id === allyId && other.life > 0)
		if (chip === undefined || ally === undefined) return { reason: "ally support not available" }
		supports.push({ chip, ally, kind })
	}
	const cellsOf = (aims: SentPlan["chipAims"]): Array<Cell | null> | null => {
		const out: Array<Cell | null> = []
		for (const aim of aims) {
			const cell = aim === null ? null : Field.cellFromXY(aim[0], aim[1])
			if (aim !== null && cell === null) return null
			out.push(cell)
		}
		return out
	}
	const chipAims = cellsOf(sent.chipAims)
	if (chipAims === null) return { reason: "aimed cell unknown" }
	// Suite : cible vivante (parmi les ennemis prévus), puces prêtes, armes connues, cases visées connues.
	let followUp: TacticalPlan["followUp"]
	if (sent.followUp !== undefined) {
		const follow = sent.followUp
		const other = enemyOf(follow.target)
		if (other === undefined) return { reason: "follow-up target gone" }
		const chips = chipsOf(follow.chips)
		const aims = cellsOf(follow.chipAims)
		const weapons: Array<{ weapon: Weapon; shots: number }> = []
		for (const [id, shots] of follow.segments) {
			const weapon = me.weapons.find((own) => own.id === id)
			if (weapon === undefined) return { reason: "weapon not available" }
			weapons.push({ weapon, shots })
		}
		if (chips === null) return { reason: "chip not ready" }
		if (aims === null) return { reason: "aimed cell unknown" }
		followUp = {
			target: other, chips, chipAims: aims.some((cell) => cell !== null) ? aims : undefined, weaponSegments: weapons, usefulDamage: follow.usefulDamage
		}
	}
	const shotCell = Field.cellFromXY(sent.shot[0], sent.shot[1])
	const destination = Field.cellFromXY(sent.destination[0], sent.destination[1])
	if (attack === null || protection === null || boosts === null || (sent.mpBoost >= 0 && mpBoost === undefined) ||
		shotCell === null || destination === null) return { reason: "chip not ready" }
	const shots = segments.reduce((sum, segment) => sum + segment.shots, 0)
	return {
		plan: {
			target, shotCell, destination, beforeMp: sent.beforeMp, afterMp: sent.afterMp,
			weapon: segments[0]?.weapon ?? null, weaponShots: shots, weaponSegments: segments.length > 1 ? segments : undefined,
			laserAllies: sent.laserAllies.length > 0 ? sent.laserAllies : undefined, chips: attack, protection,
			chipAims: chipAims.some((cell) => cell !== null) ? chipAims : undefined,
			allySupports: supports.length > 0 ? supports : undefined,
			boost: boosts.length > 0 ? { chips: boosts, tpGain: sent.tpGain } : undefined,
			mpBoost: mpBoost === undefined ? undefined : { chip: mpBoost, gain: sent.mpGain },
			...(followUp === undefined ? {} : { followUp }),
			tpUsed: sent.tpUsed, usefulDamage: sent.usefulDamage, danger: sent.danger, score: sent.score,
			searchStatus: "leader plan", state: { turn: Fight.turn, enemies: state }
		}
	}
}

export function intentOf(sent: SentPlan): PlanIntent {
	const aid = sent.supports[0]
	return { target: sent.target, aid: aid === undefined ? null : { allyId: aid[1], kind: aid[2] } }
}

/**
 * Tour d'un allié (suiveur ou bulbe) : le plan du chef, relié à ses objets s'il vaut encore (`plan`), sinon son intention
 * (`intent`) et la raison ; rien sans plan reçu. Une ligne `[Team] leader plan`.
 */
export function followLeaderPlan(me: Me, leaderId: number, useBoard: boolean): { plan: TacticalPlan | null; intent: PlanIntent | null; reason: string } {
	const sent = receivePlan(me, leaderId, useBoard)
	if (sent === null) {
		log(() => `[Team] leader plan for #${me.id}: none received`, LOG_CONTEXT.STRATEGY)
		return { plan: null, intent: null, reason: "no leader plan" }
	}
	const bound = bindPlan(me, sent)
	if ("plan" in bound) {
		log(() => `[Team] leader plan for #${me.id}: executed as is (target #${sent.target})`, LOG_CONTEXT.STRATEGY)
		return { plan: bound.plan, intent: null, reason: "leader plan" }
	}
	const intent = intentOf(sent)
	log(() => `[Team] leader plan for #${me.id}: ${bound.reason}, own plan inspired by it (target #${intent.target})`, LOG_CONTEXT.STRATEGY)
	return { plan: null, intent, reason: bound.reason }
}

/**
 * Premier temps du tour d'un suiveur, AVANT son observation : journal des messages reçus (`logTeamMessages`, contexte `TEAM_MESSAGE`,
 * sans effet sur le jeu), puis le plan du chef (`followLeaderPlan`). Ni zone ni carte lues. `leaderPlan` faux (poireau suiveur, seul cas
 * appelé depuis la fiche 304) : aucun plan lu, `plan` et `intent` null.
 */
export function receiveLeaderPlan(me: Me, leaderId: number, useBoard: boolean, leaderPlan = true): {
	readonly plan: TacticalPlan | null; readonly intent: PlanIntent | null
} {
	guarded(FILE, "logTeamMessages", () => logTeamMessages(me.id))
	if (!leaderPlan) return { plan: null, intent: null }
	const leader = followLeaderPlan(me, leaderId, useBoard)
	return { plan: leader.plan, intent: leader.intent }
}

/**
 * Second temps, APRÈS l'observation (il lit la zone atteignable) : la cible de son propre livre, celle de l'intention du plan reçu si
 * elle est touchable, sinon l'ordre de cible (`followerFocus`) quand aucun plan n'a été reçu. Aucun soutien d'allié n'est imposé : le
 * livre le choisit par le score, sur les PV réels.
 */
export function followerTarget(me: Me, leaderId: number, intent: PlanIntent | null, reachable: ReachableCells | null, useBoard: boolean): number | undefined {
	if (intent === null) return followerFocus(me, leaderId, reachable, useBoard)
	const target = aliveEnemies().find((enemy) => enemy.id === intent.target && enemy.life > 0)
	return target !== undefined && focusInReach(me, target, reachable) ? target.id : undefined
}

/** Les deux temps d'un trait (poireau suiveur, observation déjà faite) : le plan du chef à exécuter (`plan`), sinon la cible (`focus`). */
export function followerPlanning(me: Me, leaderId: number, reachable: ReachableCells | null, useBoard: boolean, leaderPlan = true): {
	readonly plan: TacticalPlan | null; readonly focus?: number
} {
	const leader = receiveLeaderPlan(me, leaderId, useBoard, leaderPlan)
	if (leader.plan !== null) return { plan: leader.plan }
	return { plan: null, focus: followerTarget(me, leaderId, leader.intent, reachable, useBoard) }
}
