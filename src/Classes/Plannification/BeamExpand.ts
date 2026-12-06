// @version:5.8
// file version: 23
import { STANDOFF_NEVER_EXPOSED } from "./BookStandoff.js"
import { BookCut } from "./BookBudget.js"
import { type Combo, EMPTY_COMBO, shapeOf } from "./CombatBook.js"
import type { LeapItem } from "./BookCatalog.js"
import type { Shield } from "./BookDamage.js"
import type { CareStats } from "../Context/ItemCare.js"
import { KILL_MARGIN } from "./TacticalScore.js"
import type {
	AllyAid, BeamEnv, ClassRead, FollowUp, Group, Pending, Plan, PreparedVariant, SimEnemy, SimState, TurnStep, ZoneCell
} from "./BeamTypes.js"
import {
	blowOf, careStatsOf, castsAny, chanceOf, critHealOf, deathOf, eatenOf, factsOf, fallenWith, freedGain, maxLifeOf, nearestAlive, shieldedExposure,
	openingShareOf, signatureOf, stateDanger, stealOf, targetOf, unhealedOf, wins, withFreed, withoutFallen
} from "./BeamFacts.js"
import { canCastFrom, progressOf, walkOf } from "./BeamWalk.js"
import { NO_BOOST, boostVariants, prepareVariants } from "./BeamVariants.js"
import { allyOptionsOf } from "./BeamAllyAids.js"
import { guardValueOf } from "./BeamGuard.js"
import { type CellView, bodiesOf, hurtsMe, stepOf } from "./BeamStep.js"
import { betterStep, insertTop, rankOrder } from "./BeamRank.js"
import { leadersOf, refineGroups, retain } from "./BeamRefine.js"
import { followReaders } from "./BeamFollow.js"
import { otherCells } from "./BookZoneSum.js"
import { releaseVariants } from "./BeamRelease.js"
import { boostsOn } from "./BookSupportBulbs.js"

/** Étapes candidates d'un tour simulé du faisceau (`expandTurn`) : lecture de la table par case, cible et variante de boost. */

const NO_PREPARED: readonly PreparedVariant[] = []

const NO_READ: ClassRead = { combo: EMPTY_COMBO, net: 0, group: null, damage: 0, won: false, kills: false, finishes: false, regained: 0, heal: 0 }

/**
 * Étapes candidates du tour simulé `k` depuis `state`, ajoutées à `sink` : un candidat par (case atteignable, cible, variante de
 * boost) dont la table donne un tir, et un sans tir par (case, variante) contre l'ennemi le plus proche. La table est lue une fois
 * par (variante, cible, classe de case : distance, ligne de vue, forme), au premier besoin, pas une fois par case. Un tir qui achève sa
 * cible sans gagner (`ClassRead.finishes`) ajoute un candidat « achever puis entamer » par autre ennemi touché (`followOf`, mémoïsé
 * par classe de case des deux ennemis), en concurrence avec le tir ordinaire : le score tranche. Pas de suite avec un soutien d'allié.
 * Aucun ennemi achevable : aucune lecture de plus.
 *
 * Sans `keep`, ou au tour joué avec `env.everyCandidate` (tests, diagnostic complet) : chaque candidat est construit en étape dès sa lecture.
 *
 * Avec `keep` (largeur du faisceau) : chaque candidat est noté en scalaires (même calcul que `stepOf` sans soin ni bouclier lancé ; sans
 * tir, une note par case, car l'objectif ne lit ni `tpSpent` ni `boostsCast`, laissés à 0) et seuls ceux que `selectTop` ou le raffinement
 * peuvent lire sont construits, à leur rang d'arrivée dans `sink` : les `keep` meilleurs (la 2e passe de `selectTop` ne prend que les
 * premiers), le meilleur des `keep` meilleurs groupes (la 1re passe ne prend qu'un meilleur de groupe) et le meilleur des groupes raffinés.
 * Clés distinctes : `selectTop` rend le même résultat (tri stable). Le budget compte tous les candidats, construits ou non. Tours
 * simulés : une coupure abandonne le nœud en cours (`runBeam` ne garde que les parents complets).
 *
 * Tour joué (fiche 139 : niveau 1 jusqu'à 1,4 M d'opérations quand chaque tir sur des invocations presque mortes et chaque suite étaient
 * construits en étape) : aussi noté sans étape, avec ce que lisent en plus `runBeam` et le journal.
 * Versés au puits quels qu'ils soient (`Pending.direct`) : les candidats sans dégâts (pénalité de fuite `penalizeFleeNoShot`, éclaireur
 * `scoutOf`), sauf un tir sur un bulbe de soutien (fiche 160), et ceux qui gagnent (rang de victoire de `betterPlayedStep`). `flee.lost` reçoit les dégâts du meilleur candidat non létal,
 * construit ou non (plancher de la pénalité). Crédit de l'ordre de tir et collatéral (fiche 308) notés comme `stepOf`. Le candidat noté le
 * plus riche en dégâts (puis en score) est construit pour `unchosen` (`env.trace`). Une coupure construit et verse au puits les candidats
 * retenus de ce qui est lu : le tour 1 coupé choisit parmi eux comme parmi toutes les étapes lues.
 *
 * Rend vrai si le tour joué lit une réduction d'effets (fiche 152, `releaseVariants`) : elle a une place de plus dans le faisceau (`runBeam`),
 * que `keep` compte ici.
 */
export function expandTurn(env: BeamEnv, state: SimState, k: number, sink: TurnStep[], keep?: number, flee?: { lost: number }): boolean {
	const { catalog, budget } = env
	const book = catalog.book
	if (!state.enemies.some((enemy) => enemy.life > 0)) return false
	const variants = boostVariants(env, state, k)
	// Une seule zone, à PM + meilleur gain : une variante sans boost de PM en ignore les cases au-delà de ses PM (le coût est celui du trajet).
	let zone = env.zone(state, k, state.mp + Math.max(...variants.map((variant) => variant.mpGain)))
	// Sauts des variantes (fiche 144) : la zone reçoit les cases que chacun atteint (`ZoneCell.leap`), lues par ses seules variantes.
	const leaping = variants.some((variant) => variant.leap !== undefined)
	for (const leap of leaping ? new Set(variants.flatMap((variant) => variant.leap === undefined ? [] : [variant.leap])) : []) {
		const merged = env.leapZone?.(state, k, zone, leap) ?? null
		if (merged !== null) zone = merged
	}
	const ready = (item: { readonly ref?: unknown }): boolean => state.cooldowns[catalog.chipIndex.get(item.ref as Chip)!] === 0
	const mask = book.maskOf(ready)
	// Items d'éclaboussure de puces prêtes : ajoutés au masque couple (case, ennemi) par couple, quand la géométrie le permet (`env.aim`).
	const readySplash = book.splashMaskOf(ready)
	const alive = state.enemies.filter((enemy) => enemy.life > 0)
	const facts = factsOf(env, state)
	// PV manquants au début du tour : plafond du vol de vie des lectures (`ClassRead.heal`) ; crédité, au plus `unhealed` (fiche 130, `stepOf`).
	const missing = Math.max(0, maxLifeOf(env, state) - state.life)
	const creditable = unhealedOf(env, state)
	const startNearest = nearestAlive(state.enemies, state.cell)!
	// Progrès de chaque case : pas de marche gagnés vers les zones de l'état, pesés par leur valeur (`walkOf`, `progressOf`).
	const walk = walkOf(env, state, k)
	const shieldOf = (enemy: SimEnemy, gone?: number): Shield => targetOf(env, state, enemy, k, gone)
	const prepared = prepareVariants(env, state, k, variants, alive, startNearest, mask, shieldOf)
	// Fiche 152 : réduction d'effets du tour joué, une variante par ennemi qui porte de quoi réduire (`BeamRelease.ts`), lue aux cases sans saut
	// dans sa propre boucle (sans elle, la boucle des candidats ne paie rien de plus), avec une place de plus au faisceau (`keep`).
	const releases = releaseVariants(env, state, k, alive, prepared[0]!, shieldOf, prepared.length)
	const freeing = releases.length > 0
	if (freeing) { prepared.push(...releases); if (keep !== undefined) keep++ }
	// Fiche 144 : une case atteinte par un saut n'est lue que par les variantes de ce saut, une case de marche par celles sans saut.
	const plainPrepared = leaping || freeing ? prepared.filter((pv) => pv.variant.leap === undefined && pv.variant.release === undefined) : prepared
	const leapPrepared = new Map<LeapItem, PreparedVariant[]>()
	if (leaping) {
		for (const pv of prepared) {
			const leap = pv.variant.leap
			if (leap === undefined) continue
			const list = leapPrepared.get(leap)
			if (list === undefined) leapPrepared.set(leap, [pv])
			else list.push(pv)
		}
	}
	const query = { distance: 0, los: false, shape: 0, tp: 0, mask, held: state.held }
	// Nom du groupe : une chaîne par (variante, cible, combo), pas par candidat (les combos d'une table sont des objets stables).
	const groupNames: Array<Map<Combo, string>> = []
	const shotGroup = (variantIdx: number, enemyIdx: number, combo: Combo): string => {
		const slot = variantIdx * alive.length + enemyIdx
		let names = groupNames[slot]
		if (names === undefined) groupNames[slot] = names = new Map()
		let name = names.get(combo)
		if (name === undefined) names.set(combo, name = `${alive[enemyIdx]!.enemy.id}:${signatureOf(combo)}:${variantIdx}:0`)
		return name
	}
	const idleGroup = prepared.map((entry) => `-::${entry.variantIdx}:0`)
	// Groupes dans l'ordre de première apparition : il départage le classement des groupes, donc l'ordre des étapes de repli et de soin.
	const groups: Group[] = []
	const shotGroups = new Map<string, Group>()
	const idleGroups: Array<Group | undefined> = new Array(prepared.length)
	const newGroup = (name: string, pv: PreparedVariant, enemyIdx: number): Group => {
		const group: Group = { name, pv, enemyIdx, cells: [], costs: [], combos: [], stay: null, best: null }
		groups.push(group)
		return group
	}
	// Lecture par (variante, cible, classe de case), au premier besoin : une ligne de table se construit à sa première lecture, le
	// travail compté reste celui d'une lecture par case. Le groupe d'un tir naît avec son premier candidat.
	const classCount = (book.maxDistance + 1) * 6
	const reads = new Map<number, Array<ClassRead | undefined>>()
	const readClass = (pv: PreparedVariant, enemyIdx: number, distance: number, los: boolean, shape: number, splash: number): ClassRead => {
		query.distance = distance; query.los = los; query.shape = shape; query.tp = pv.variant.tp; query.mask = mask | splash
		const resolved = pv.resolved[enemyIdx]!
		const combo = resolved.table.read(query)
		return readOf(pv, enemyIdx, combo, combo.total * resolved.netFactor)
	}
	// Ordre de tir du tour joué (fiche 308, `BeamEnv.order`) : cible désignée, dont les dégâts hors PV regagnés sont crédités (`ClassRead.ordered`).
	const orderTarget = k === 0 && env.order !== undefined && env.order.kind === "attack" ? env.order.target : null
	/** Issue d'un combo sur la cible `enemyIdx` (variante `pv`), comme `stepOf` : groupe, dégâts plafonnés, victoire, mise à mort, vol de vie. */
	const readOf = (pv: PreparedVariant, enemyIdx: number, combo: Combo, net: number): ClassRead => {
		if (combo.items.length === 0) return { combo, net, group: null, damage: 0, won: false, kills: false, finishes: false, regained: 0, heal: 0 }
		const name = shotGroup(pv.variantIdx, enemyIdx, combo)
		let group = shotGroups.get(name)
		if (group === undefined) shotGroups.set(name, group = newGroup(name, pv, enemyIdx))
		const target = alive[enemyIdx]!
		const blow = blowOf(target, combo, net)
		const damage = blow.damage
		const sure = blow.before >= target.life * KILL_MARGIN
		const won = sure && wins(facts, target)
		const kills = blow.before >= target.life
		const heal = Math.min(missing, stealOf(blow, target, pv.wisdom) + critHealOf(env, combo, pv.stats.critical))
		const ordered = orderTarget !== null && orderTarget === target.enemy.id
		if (target.regained === undefined) {
			return { combo, net, group, damage, won, kills, finishes: sure && !won, regained: 0, heal, ...(ordered ? { ordered: damage } : {}) }
		}
		// Soin ennemi simulé, mêmes calculs que `stepOf` : PV regagnés retirés d'abord sans crédit, prime sur le reste.
		const regained = eatenOf(target, damage)
		return {
			combo, net, group, damage, won, kills, finishes: sure && !won, regained, heal, ...(kills && regained > 0 ? { killed: damage - regained } : {}),
			...(ordered ? { ordered: damage - (facts.regaining ? regained : 0) } : {})
		}
	}
	// Items qui agissent sur moi (`BookItem.onMe`), bits dans `book.items` ; 0 sans tel item.
	const hurting = book.hurtsMe ? book.items.reduce((bits, item, i) => item.onMe === undefined ? bits : bits | (1 << i), 0) : 0
	// Items de zone qui, visés sur chaque ennemi vivant, touchent une entité amie (fiche 128, `FriendlyFire.maskAt`), bits ; 0 : aucun.
	const bodies = bodiesOf(env, state)
	const harmful: readonly number[] = bodies.length === 0 ? alive.map(() => 0)
		: alive.map((enemy) => env.friends!.fire.maskAt(env.friends!.fire.bits, enemy.cell, bodies))
	// Une lecture peut avoir des combos de rechange (tir qui me blesse ou qui touche un ami) : le candidat sans tir n'est noté qu'une fois par case.
	const sparing = hurting !== 0 || harmful.some((bits) => bits !== 0)
	/** Lecture sur l'ennemi `enemyIdx` qui me blesse (`hurtsMe`) ou dont un item de zone touche une entité amie (`harmful`). */
	const harms = (combo: Combo, enemyIdx: number): boolean => (hurting !== 0 && hurtsMe(env, combo)) || castsAny(combo, harmful[enemyIdx]!)
	// Items qui entravent leur cible (fiche 143, `BookItem.shackles`) : le danger de la phase adverse dépend du combo, noté par son étape (`stepOf`).
	const binding = book.shackling
	const binds = (combo: Combo): boolean => castsAny(combo, binding)
	// Bulbes de soutien dont la mort entrave un porteur boosté (fiche 160, `deathMarksOf`) : tir sur eux noté par son étape, comme une entrave.
	const boosting = alive.map((enemy) => boostsOn(env, enemy))
	const lag = alive.map((enemy) => enemy.support === true ? 1e6 : 0)
	// Coordonnées (appels au jeu) lues une fois (fiche 161) : ennemis vivants, case courante.
	const ex = alive.map((enemy) => enemy.cell.x), ey = alive.map((enemy) => enemy.cell.y)
	let cx = 0, cy = 0
	// Somme de zone (fiche 145, `BookZoneSum.ts`) : autres ennemis vivants de chaque cible (cases, pour `BookAim`), items de zone prêts dont la zone
	// visée sur elle touche un autre ennemi (`touching`), et, par case, items d'éclaboussure dont la case visée en touche un (`splashTouch`) ou
	// qui visent une case qui en touche un (`spreading`, lus en combo de rechange). Un combo qui en lance un est noté par son étape (`stepOf`).
	const zoneSum = env.zoneSum
	const others: ReadonlyArray<readonly Cell[]> | null = zoneSum === undefined || alive.length < 2 ? null : alive.map((enemy) => otherCells(alive, enemy))
	const otherBodies = others === null ? null
		: alive.map((enemy) => alive.filter((other) => other !== enemy).map((other) => ({ cell: other.cell, summoned: other.enemy.summoned === true })))
	const touching: readonly number[] = otherBodies === null ? alive.map(() => 0) : alive.map((enemy, e) => zoneSum!.touching(mask, enemy.cell, otherBodies[e]!))
	const splashTouch: number[] = new Array(alive.length).fill(0)
	const spreading: number[] = new Array(alive.length).fill(0)
	const spreads = (combo: Combo, enemyIdx: number): boolean =>
		others !== null && castsAny(combo, touching[enemyIdx]! | splashTouch[enemyIdx]! | spreading[enemyIdx]!)
	// Famille d'items d'éclaboussure (`bits`) : leurs puces et tous leurs niveaux, retirés du masque du combo de rechange.
	const familyOf = (bits: number): number => {
		let family = 0
		for (const group of book.splashGroups) {
			if (!group.levels.some((index) => (bits & (1 << index)) !== 0)) continue
			family |= 1 << group.of
			for (const index of group.levels) family |= 1 << index
		}
		return family
	}
	const spreadReads = new Map<number, Array<ClassRead | undefined>>()
	/**
	 * Combos de rechange d'une lecture qui me blesse ou touche une entité amie : la table donne le plus de dégâts, le score retire ce que je
	 * m'inflige et ce que je leur inflige (et un tour où mes tirs me tuent est mortel). Sont aussi examinés : les combos qui blessent à moins de
	 * PT (combos distincts de la même ligne, `CombatTable.row`) et le meilleur combo sans ces items, à défaut sans tir. Mémoïsés sur la lecture.
	 */
	const alternativesOf = (read: ClassRead, pv: PreparedVariant, enemyIdx: number, distance: number, los: boolean, shape: number, splash: number): readonly ClassRead[] => {
		if (read.alternatives !== undefined) return read.alternatives
		const resolved = pv.resolved[enemyIdx]!
		// Combos distincts par leurs lancers (`signatureOf`) : la ligne rend un objet par nombre de PT.
		const seen = new Set<string>([signatureOf(read.combo)])
		const combos: Combo[] = []
		const row = resolved.table.row({ distance, los, shape, mask: mask | splash, held: state.held })
		for (let t = Math.min(Math.floor(pv.variant.tp), book.maxTp) - 1; row !== null && t >= 1; t--) {
			const combo = row[t]!
			if (!harms(combo, enemyIdx) || seen.has(signatureOf(combo))) continue
			seen.add(signatureOf(combo))
			combos.push(combo)
		}
		const spare = resolved.table.read({ distance, los, shape, tp: pv.variant.tp, mask: (mask | splash) & ~(hurting | harmful[enemyIdx]!), held: state.held })
		combos.push(spare)
		budget.tick(combos.length)
		return read.alternatives = combos.map((combo) => readOf(pv, enemyIdx, combo, combo.total * resolved.netFactor))
	}
	const planOf = (entry: ZoneCell, enemyIdx: number, pv: PreparedVariant, combo: Combo, net: number, allyAid?: AllyAid, follow?: FollowUp): Plan => ({
		state, k, target: combo.items.length > 0 ? alive[enemyIdx]! : null, enemyIdx, variantIdx: pv.variantIdx, shotCell: entry.cell,
		finalCell: entry.cell, beforeMp: entry.cost, afterMp: 0, combo, net, variant: pv.variant, supports: [],
		startDistance: startNearest.distance, idleCredit: pv.idle, ...(allyAid === undefined ? {} : { allyAid }), ...(follow === undefined ? {} : { follow }),
		...(entry.leap === undefined ? {} : { leap: entry.leap })
	})
	// Géométrie (forme, ligne de vue, éclaboussure) de chaque ennemi vivant depuis la case courante, au premier besoin (boucle des ennemis,
	// ou plus tôt une suite qui vise un ennemi pas encore parcouru), une fois par case et ennemi.
	const geoAt: number[] = new Array(alive.length).fill(-1)
	const shapes: number[] = new Array(alive.length)
	const sights: boolean[] = new Array(alive.length)
	const splashes: number[] = new Array(alive.length)
	const geometry = (e: number, cell: Cell, cellIdx: number, distance: number): void => {
		if (geoAt[e] === cellIdx) return
		geoAt[e] = cellIdx
		const enemy = alive[e]!
		const shape = shapeOf(cx - ex[e]!, cy - ey[e]!)
		const inRange = distance <= book.maxDistance
		let los = false
		if (inRange && book.usableAt(distance, true, shape) !== book.usableAt(distance, false, shape)) los = env.lineOfSight(cell, enemy.cell)
		shapes[e] = shape
		sights[e] = los
		// Puce de zone visée sur une case voisine de l'ennemi : la lecture de la classe dépend aussi des items d'éclaboussure permis.
		splashes[e] = readySplash === 0 || !inRange ? 0 : env.aim(cell, enemy.cell, distance, los, shape) & readySplash
		// Somme de zone (fiche 145) : cases visées qui touchent un autre ennemi.
		if (others !== null && readySplash !== 0 && inRange) {
			let touched = 0
			for (let index = 0; splashes[e] !== 0 && index < book.items.length; index++) {
				if ((splashes[e]! & (1 << index)) === 0) continue
				const center = env.aimCell?.(cell, enemy.cell, index, others[e]!) ?? null
				if (center !== null && zoneSum!.touching(1 << index, center, otherBodies![e]!) !== 0) touched |= 1 << index
			}
			splashTouch[e] = touched
			spreading[e] = (env.spread?.(cell, enemy.cell, others[e]!) ?? 0) & readySplash
		} else {
			splashTouch[e] = 0
			spreading[e] = 0
		}
	}
	// Distance à chaque ennemi vivant depuis la case courante (remplie par la boucle des candidats, lue par les suites).
	const distances: number[] = new Array(alive.length)
	// Suites (« achever puis entamer ») et relecture à PT réduits (`BeamFollow.ts`).
	const { followOf, reread } = followReaders(env, state, alive, prepared, mask, readySplash, facts, missing, shieldOf, distances, shapes, sights, splashes,
		geometry, shotGroups, newGroup, orderTarget)
	// Soutiens d'allié du tour (`allyOptionsOf`, au tour joué et aux tours simulés, fiche 318 : puce de soin pur prête × allié blessé ; boost prêt ×
	// allié, valeur > 0 ; protection prête × allié, poireau ou bulbe, fiche 146), essayés à chaque case candidate d'où la puce atteint l'allié (une
	// protection, si `guardValueOf` > 0 depuis cette case, fiche 320) ; chacun forme ses propres groupes (repli et soin/bouclier comme les autres), le
	// score tranche. Lanceur : moi, poireau ou bulbe (un bulbe mort retire ses effets : valeur pondérée par sa survie, `AllySupport.ts`, `AllyGuard.ts`).
	const allyOptions = allyOptionsOf(env, state, k)
	const allyGroups = new Map<string, Group>()
	const guardAt: number[] = new Array(allyOptions.length).fill(-1)
	const guardOk: boolean[] = new Array(allyOptions.length).fill(false)
	let guardStats: CareStats | null = null
	const viewOf = (cell: Cell, danger: number, nearest: number, progress: number): CellView =>
		({ facts, danger, distance: nearest, progress, prefix: `${cell.id}:${cell.id}:` })
	const prune = keep !== undefined && keep >= 1 && (k > 0 || env.everyCandidate !== true)
	// Tour joué noté sans étape (fiche 139) : collatéral retranché comme `stepOf`, lu une fois par case ; plancher de la pénalité de fuite.
	const played = prune && k === 0
	const charged = played && env.collateral !== undefined
	const fleeing = flee ?? { lost: 0 }
	// Journal du tour joué (`unchosen`) : candidat noté le plus riche en dégâts, puis en score (le premier arrivé), construit au raffinement.
	const tracing = played && env.trace !== undefined
	let richest: Pending | null = null
	let richDamage = 0
	let richScore = 0
	const richer = (damage: number, score: number): boolean => damage > richDamage || (damage === richDamage && damage > 0 && score > richScore)
	// Notation sans étape : `scratch` (champs de `TurnOutcome`) et `probe` (rang), sans allocation ; `top` : les `keep`
	// meilleurs ; `direct` : candidats du tour joué versés au puits ; `arrival` : rang d'arrivée (soutiens d'allié compris).
	const scratch = {
		damage: 0, heal: 0, shield: 0, exposed: 0, rate: undefined as number | undefined, lossCap: undefined as number | undefined, kills: false, won: false, progress: 0,
		tpSpent: 0, boostsCast: 0, regained: 0, killed: undefined as number | undefined, ordered: undefined as number | undefined, share: openingShareOf(env, state, k)
	}
	const followScratch = {
		damage: 0, heal: 0, shield: 0, exposed: 0, rate: undefined as number | undefined, lossCap: undefined as number | undefined, kills: true, won: false, progress: 0,
		tpSpent: 0, boostsCast: 0, killed: 0, regained: 0, ordered: undefined as number | undefined, share: scratch.share
	}
	const probe = { score: 0, danger: 0, tpUsed: 0, beforeMp: 0, afterMp: 0, seq: 0 }
	const top: Pending[] = []
	const direct: Pending[] = []
	let arrival = 0
	// Candidat noté par son étape (combo qui agit sur moi, `hurtsMe` : dégâts sûrs et vulnérabilité sur moi, que la notation par la case ne
	// lit pas ; soutien d'allié) : même rang que les autres, l'étape est gardée pour le raffinement.
	const noteBuilt = (step: TurnStep, read: ClassRead, group: Group, entry: ZoneCell, enemyIdx: number, nearest: number, progress: number, danger: number): void => {
		probe.score = step.score; probe.danger = step.danger; probe.tpUsed = step.tpUsed; probe.beforeMp = entry.cost; probe.seq = arrival
		const leads = group.best === null || betterStep(probe, group.best) < 0
		const ranks = top.length < keep! || rankOrder(probe, top[top.length - 1]!) < 0
		const damage = step.outcome.damage
		if (played && !step.lethal && damage > fleeing.lost) fleeing.lost = damage
		const rich = tracing && richer(damage, step.score)
		if (!leads && !ranks && !rich) return
		const pending: Pending = {
			score: step.score, danger: step.danger, cellDanger: danger, tpUsed: step.tpUsed, beforeMp: entry.cost, afterMp: 0, seq: arrival,
			entry, enemyIdx, read, nearest, progress, group, step: null, built: step
		}
		if (leads) group.best = pending
		if (ranks) insertTop(top, pending, keep!)
		if (rich) { richest = pending; richDamage = damage; richScore = step.score }
	}
	// Tour joué : candidat versé au puits quel qu'il soit (sans dégâts, ou qui gagne), meilleur de son groupe s'il l'est, hors de `top`.
	const noteDirect = (step: TurnStep, read: ClassRead, group: Group, entry: ZoneCell, enemyIdx: number, nearest: number, progress: number, danger: number): void => {
		const pending: Pending = {
			score: step.score, danger: step.danger, cellDanger: danger, tpUsed: step.tpUsed, beforeMp: entry.cost, afterMp: 0, seq: arrival,
			entry, enemyIdx, read, nearest, progress, group, step: null, built: step, direct: true
		}
		if (group.best === null || betterStep(pending, group.best) < 0) group.best = pending
		direct.push(pending)
	}
	/** Tour joué : le candidat (construit) est-il versé au puits quel qu'il soit ? Sans dégâts hors soutien d'allié (pénalité, éclaireur), ou gagnant. */
	const settled = (step: TurnStep): boolean => step.outcome.won || (step.outcome.damage === 0 && step.allyAid === null)
	const relative = Math.min(100, facts.relative)
	// Boucliers actifs : exposition coup par coup (`shieldedExposure`) ; sinon le danger tel quel, sans lecture des coups.
	const shielded = facts.absolute !== 0 || relative !== 0
	const accept = facts.duel === null ? 1 : facts.duel.accept
	const limit = state.life * accept
	// Plafond de la perte attendue d'un candidat (fiche 131, `TurnOutcome.lossCap`) : mes PV de l'état plus son soin (`ClassRead.heal`), au
	// facteur de risque du duel de l'exposé jugé. Le soin est positif : une perte sous `life` n'atteint jamais le plafond.
	const life = state.life
	const riskScale = facts.duel !== null && facts.duel.riskScale !== 1 ? facts.duel.riskScale : 1
	// Limite létale relevée par le vol de vie d'une lecture (`ClassRead.heal`), comme `stepOf` : (PV + soin) × acceptation du duel.
	const lethalOf = (bare: number, healed: number): boolean => bare >= (state.life + healed) * accept ||
		(facts.duel !== null && facts.duel.accept > 1 && bare >= STANDOFF_NEVER_EXPOSED * state.life)
	// Case (indice) du dernier candidat sans tir de chaque variante : un seul par case et variante, combos de rechange compris.
	const idleAt: number[] = new Array(prepared.length).fill(-1)
	// Danger de l'état de chaque case de la zone (indice de `zone.cells`) : calculé par la boucle, relu par le repli.
	const dangers: number[] = new Array(zone.cells.length)
	let candidates = 0
	// Sous-phases mesurées (`env.meter`) : quelques lectures d'opérations par appel, jamais par candidat. Coupure : la boucle des candidats
	// est comptée jusqu'à elle, pas le raffinement du nœud coupé (total du niveau exact).
	const meter = env.meter
	let mark = budget.ops()
	try {
		for (let cellIdx = 0; cellIdx < zone.cells.length; cellIdx++) {
			const entry = zone.cells[cellIdx]!
			budget.tick(1)
			const cell = entry.cell
			cx = cell.x
			cy = cell.y
			// Distance à chaque ennemi vivant (lue par les suites) ; le plus proche (candidat sans tir, recul) : le premier à égalité, un bulbe
			// de soutien après les autres, comme `nearestAlive`.
			let closest = 0
			for (let e = 0; e < alive.length; e++) {
				distances[e] = Math.abs(ex[e]! - cx) + Math.abs(ey[e]! - cy)
				if (distances[e]! + lag[e]! < distances[closest]! + lag[closest]!) closest = e
			}
			const nearest = distances[closest]!
			// Variantes de la case : sans saut, ou de son saut (fiche 144, `ZoneCell.leap`).
			const variantsAt = entry.leap === undefined ? plainPrepared : leapPrepared.get(entry.leap.item) ?? NO_PREPARED
			const progress = progressOf(walk, cell)
			const danger = stateDanger(env, facts, cell, k)
			dangers[cellIdx] = danger
			// Vue de la case : pour chaque candidat construit ; notation sans étape, au premier construit. Collatéral (tour joué) au premier besoin.
			let view = prune ? null : viewOf(cell, danger, nearest, progress)
			let collateral: number | null = null
			// Notation sans étape : tour non gagné, crédit des boucliers actifs, exposition et létalité de la case, au premier candidat noté ainsi
			// (`termed` ; tour joué : une case sans tir n'a que des candidats construits) ; note sans tir au premier besoin.
			let termed = false
			let credit = 0
			let exposed = 0
			let judged = 0
			let lethal = false
			// Fraction de la perte attendue de la case (fiche 116), sans les morts de l'état. Perte attendue à cette fraction (`loss`), plafonnée
			// par mes PV de chaque candidat (fiche 131, `TurnOutcome.lossCap`).
			let rate: number | undefined
			let loss = 0
			let idleScore: number | null = null
			for (let enemyIdx = 0; enemyIdx < alive.length; enemyIdx++) {
				const enemy = alive[enemyIdx]!
				budget.tick(variants.length)
				// Tours simulés, tir qui tue cet ennemi sans gagner : mêmes termes sans sa part du danger, au premier besoin (une fois par case et cible).
				let killDanger = -1
				let killCredit = 0
				let killExposed = 0
				let killJudged = 0
				let killLethal = false
				let killRate: number | undefined
				let killLoss = 0
				const distance = distances[enemyIdx]!
				const inRange = distance <= book.maxDistance
				geometry(enemyIdx, cell, cellIdx, distance)
				const shape = shapes[enemyIdx]!
				const los = sights[enemyIdx]!
				const splash = splashes[enemyIdx]!
				let row: Array<ClassRead | undefined> | undefined
				for (const pv of variantsAt) {
					if (entry.cost > state.mp + pv.variant.mpGain) continue
					let read = NO_READ
					if (inRange && pv.variant.tp > 0) {
						if (row === undefined) {
							const slot = (splash * alive.length + enemyIdx) * classCount + (distance * 2 + (los ? 1 : 0)) * 3 + shape
							row = reads.get(slot)
							if (row === undefined) reads.set(slot, row = new Array(prepared.length))
						}
						read = row[pv.variantIdx] ??= readClass(pv, enemyIdx, distance, los, shape, splash)
					}
					const shot = read.group !== null
					// Sans tir : un seul candidat par case et variante, contre l'ennemi le plus proche (la cible désignée tant qu'elle vit).
					if (!shot && (enemyIdx !== closest || (sparing && idleAt[pv.variantIdx] === cellIdx))) continue
					candidates++
					arrival++
					const group = read.group ?? (idleGroups[pv.variantIdx] ??= newGroup(idleGroup[pv.variantIdx]!, pv, -1))
					if (!shot) { if (sparing) idleAt[pv.variantIdx] = cellIdx }
					else if (env.allowRetreat) { group.cells.push(cellIdx); group.costs.push(entry.cost); group.combos.push(read.combo) }
					// Tir qui me blesse (`hurtsMe`) ou touche une entité amie (`harmful`) : noté par son étape, et ses combos de rechange examinés (plus bas).
					const wounds = sparing && shot && harms(read.combo, enemyIdx)
					if (!prune) {
						const step = stepOf(env, planOf(entry, enemyIdx, pv, read.combo, read.net), view!, group.name)
						sink.push(step)
						if (group.stay === null || betterStep(step, group.stay) < 0) group.stay = step
					} else if (played && (read.won || (read.damage === 0 && alive[enemyIdx]!.support !== true))) {
						noteDirect(stepOf(env, planOf(entry, enemyIdx, pv, read.combo, read.net), view ??= viewOf(cell, danger, nearest, progress), group.name),
							read, group, entry, enemyIdx, nearest, progress, danger)
					} else if (wounds || (binding !== 0 && shot && binds(read.combo)) || (shot && (spreads(read.combo, enemyIdx) || boosting[enemyIdx]!))) {
						noteBuilt(stepOf(env, planOf(entry, enemyIdx, pv, read.combo, read.net), view ??= viewOf(cell, danger, nearest, progress), group.name),
							read, group, entry, enemyIdx, nearest, progress, danger)
					} else {
						if (!termed) {
							termed = true
							// Borne pour la létalité (`exposed`), coups des plans retenus pour le score (`felt`), comme `stepOf`.
							const bounded = Math.min(danger, facts.absolute + danger * relative / 100)
							exposed = danger - bounded
							const hits = shielded ? shieldedExposure(env, cell, k, facts.enemies, danger, facts.dead, facts.absolute, relative) : null
							const felt = hits ?? exposed
							credit = hits === null ? bounded : danger - hits
							judged = facts.duel !== null && facts.duel.riskScale !== 1 ? felt * facts.duel.riskScale : felt
							lethal = exposed >= limit || (facts.duel !== null && facts.duel.accept > 1 && exposed >= STANDOFF_NEVER_EXPOSED * state.life)
							rate = env.lossRateAt === undefined ? undefined : env.lossRateAt(cell, k, facts.enemies, facts.dead)
							loss = env.objective.expectedLoss(felt, rate)
						}
						// Même calcul que `stepOf` sans soin ni bouclier lancé : tir (issue de la classe) ou sans tir (une note par case).
						const tpUsed = read.combo.tp + pv.variant.cost
						const finishes = read.finishes
						if (finishes && killDanger < 0) {
							killDanger = withFreed(env, facts, withoutFallen(env, facts, danger, cell, k, enemy), cell, k, fallenWith(facts, enemy))
							const bounded = Math.min(killDanger, facts.absolute + killDanger * relative / 100)
							killExposed = killDanger - bounded
							const hits = shielded
								? shieldedExposure(env, cell, k, facts.enemies, killDanger, [...facts.dead, ...fallenWith(facts, enemy)], facts.absolute, relative) : null
							const felt = hits ?? killExposed
							killCredit = hits === null ? bounded : killDanger - hits
							killJudged = facts.duel !== null && facts.duel.riskScale !== 1 ? felt * facts.duel.riskScale : felt
							killLethal = killExposed >= limit || (facts.duel !== null && facts.duel.accept > 1 && killExposed >= STANDOFF_NEVER_EXPOSED * state.life)
							killRate = env.lossRateAt === undefined ? undefined : env.lossRateAt(cell, k, facts.enemies, [...facts.dead, ...fallenWith(facts, enemy)])
							killLoss = env.objective.expectedLoss(felt, killRate)
						}
						// Termes du candidat : ceux de la case, ou sans la part de la cible qu'il tue (`kill*`). Sur ce danger, comme `stepOf` : crédit et
						// exposé jugé coup par coup sous mes boucliers (`shieldedExposure`), létalité sur la borne (`cellExposed`).
						let rankDanger = danger
						let cellCredit = credit
						let cellExposed = exposed
						let cellJudged = judged
						let cellLethal = lethal
						let cellRate = rate
						let cellLoss = loss
						if (finishes) {
							rankDanger = killDanger; cellCredit = killCredit; cellExposed = killExposed; cellJudged = killJudged; cellLethal = killLethal; cellRate = killRate
							cellLoss = killLoss
						}
						const heal = read.heal
						const atLethal = !read.won && (heal > 0 ? lethalOf(cellExposed, heal) : cellLethal)
						let score: number
						if (shot || idleScore === null) {
							scratch.damage = read.damage
							scratch.heal = Math.min(heal, creditable)
							scratch.shield = read.won ? 0 : cellCredit
							scratch.exposed = read.won ? 0 : cellJudged
							scratch.rate = cellRate
							scratch.lossCap = cellLoss > life && cellLoss > life + heal ? (life + heal) * riskScale : undefined
							scratch.kills = read.kills
							scratch.won = read.won
							scratch.progress = progress
							if (facts.regaining) { scratch.regained = read.regained; scratch.killed = read.killed }
							scratch.ordered = read.ordered
							score = env.objective.score(scratch) -
								(atLethal ? deathOf(env, state, cellExposed - (state.life + heal) * accept, chanceOf(env, cellExposed / (state.life + heal))) : 0)
							if (charged) score -= collateral ??= env.collateral!(cell)
							if (!shot) idleScore = score
						} else score = idleScore
						if (played && !atLethal && read.damage > fleeing.lost) fleeing.lost = read.damage
						probe.score = score; probe.danger = rankDanger; probe.tpUsed = tpUsed; probe.beforeMp = entry.cost; probe.seq = arrival
						const leads = group.best === null || betterStep(probe, group.best) < 0
						const ranks = top.length < keep! || rankOrder(probe, top[top.length - 1]!) < 0
						const rich = tracing && richer(read.damage, score)
						if (leads || ranks || rich) {
							const pending: Pending = {
								score, danger: rankDanger, cellDanger: danger, tpUsed, beforeMp: entry.cost, afterMp: 0, seq: arrival, entry, enemyIdx,
								read, nearest, progress, group, step: null
							}
							if (leads) group.best = pending
							if (ranks) insertTop(top, pending, keep!)
							if (rich) { richest = pending; richDamage = read.damage; richScore = score }
						}
					}
					for (let h = 0; h < allyOptions.length; h++) {
						const allyAid = allyOptions[h]!
						const tp = pv.variant.tp - allyAid.cost
						// Une puce de boost lancée sur moi par cette variante ne peut pas l'être aussi sur l'allié.
						if (tp < 0 || pv.variant.boosts.some((boost) => boost.chip === allyAid.chip) ||
							!canCastFrom(env, allyAid.chip, cell, allyAid.ally.cell)) continue
						if (allyAid.kind === "protect") {
							if (guardAt[h] !== cellIdx) {
								guardAt[h] = cellIdx
								guardOk[h] = guardValueOf(env, state.enemies, allyAid.chip, allyAid.care, allyAid.guard!, allyAid.ally,
									guardStats ??= careStatsOf(env, state, NO_BOOST), k, cell) > 0
							}
							if (!guardOk[h]) continue
						}
						budget.tick(1)
						// Le soin passe d'abord : le combo est relu avec les PT qui restent.
						let combo = read.combo
						let net = read.net
						if (shot && combo.tp > tp) {
							query.distance = distance; query.los = los; query.shape = shape; query.tp = tp; query.mask = mask | splash
							const resolved = pv.resolved[enemyIdx]!
							combo = resolved.table.read(query)
							net = combo.total * resolved.netFactor
						}
						const shoots = combo.items.length > 0
						if (!shoots && enemyIdx !== closest) continue
						arrival++
						const name = `${shoots ? shotGroup(pv.variantIdx, enemyIdx, combo) : idleGroup[pv.variantIdx]!}:h${h}`
						let healGroup = allyGroups.get(name)
						if (healGroup === undefined) {
							allyGroups.set(name, healGroup = newGroup(name, pv, shoots ? enemyIdx : -1))
							healGroup.allyAid = allyAid
						}
						if (shoots && env.allowRetreat) { healGroup.cells.push(cellIdx); healGroup.costs.push(entry.cost); healGroup.combos.push(combo) }
						const healed = stepOf(env, planOf(entry, enemyIdx, pv, combo, net, allyAid), view ??= viewOf(cell, danger, nearest, progress), name)
						if (!prune) {
							sink.push(healed)
							if (healGroup.stay === null || betterStep(healed, healGroup.stay) < 0) healGroup.stay = healed
						} else if (healed.outcome.won) noteDirect(healed, read, healGroup, entry, enemyIdx, nearest, progress, danger)
						else noteBuilt(healed, read, healGroup, entry, enemyIdx, nearest, progress, danger)
					}
					// Somme de zone (fiche 145) : combo de rechange qui vise la case touchant le plus d'ennemis (`spreading`), sans le tir direct de sa
					// puce (ses lancers sont ceux de la puce) ; noté par son étape, le score tranche contre le tir ordinaire.
					const spread = spreading[enemyIdx]!
					if (spread !== 0 && inRange && pv.variant.tp > 0) {
						const slot = ((spread * alive.length + enemyIdx) * classCount + (distance * 2 + (los ? 1 : 0)) * 3 + shape)
						let spreadRow = spreadReads.get(slot)
						if (spreadRow === undefined) spreadReads.set(slot, spreadRow = new Array(prepared.length))
						let alt = spreadRow[pv.variantIdx]
						if (alt === undefined) {
							budget.tick(1)
							const resolved = pv.resolved[enemyIdx]!
							const combo = resolved.table.read({ distance, los, shape, tp: pv.variant.tp, mask: ((mask | splash) & ~familyOf(spread)) | spread, held: state.held })
							alt = spreadRow[pv.variantIdx] = readOf(pv, enemyIdx, combo, combo.total * resolved.netFactor)
						}
						if (alt.group !== null && castsAny(alt.combo, spread) && signatureOf(alt.combo) !== signatureOf(read.combo)) {
							candidates++
							arrival++
							const altGroup = alt.group
							if (env.allowRetreat) { altGroup.cells.push(cellIdx); altGroup.costs.push(entry.cost); altGroup.combos.push(alt.combo) }
							const step = stepOf(env, planOf(entry, enemyIdx, pv, alt.combo, alt.net), view ??= viewOf(cell, danger, nearest, progress), altGroup.name)
							if (!prune) {
								sink.push(step)
								if (altGroup.stay === null || betterStep(step, altGroup.stay) < 0) altGroup.stay = step
							} else if (played && settled(step)) noteDirect(step, alt, altGroup, entry, enemyIdx, nearest, progress, danger)
							else noteBuilt(step, alt, altGroup, entry, enemyIdx, nearest, progress, danger)
						}
					}
					// Tir qui me blesse ou touche un ami : ses combos de rechange (`alternativesOf`), chacun noté par son étape, comme un candidat de la case.
					if (wounds) {
						for (const alt of alternativesOf(read, pv, enemyIdx, distance, los, shape, splash)) {
							const fires = alt.group !== null
							if (!fires && idleAt[pv.variantIdx] === cellIdx) continue
							candidates++
							arrival++
							const altGroup = alt.group ?? (idleGroups[pv.variantIdx] ??= newGroup(idleGroup[pv.variantIdx]!, pv, -1))
							if (!fires) idleAt[pv.variantIdx] = cellIdx
							if (fires && env.allowRetreat) { altGroup.cells.push(cellIdx); altGroup.costs.push(entry.cost); altGroup.combos.push(alt.combo) }
							const step = stepOf(env, planOf(entry, enemyIdx, pv, alt.combo, alt.net), view ??= viewOf(cell, danger, nearest, progress), altGroup.name)
							if (!prune) {
								sink.push(step)
								if (altGroup.stay === null || betterStep(step, altGroup.stay) < 0) altGroup.stay = step
							} else if (played && settled(step)) noteDirect(step, alt, altGroup, entry, enemyIdx, nearest, progress, danger)
							else noteBuilt(step, alt, altGroup, entry, enemyIdx, nearest, progress, danger)
						}
					}
					// Suites (« achever puis entamer ») : le tir achève sa cible sans gagner ; chaque autre ennemi vivant reçoit les PT laissés par
					// le combo le moins cher qui l'achève, depuis la même case. Un candidat de plus par ennemi touché, noté par le même score.
					if (!read.finishes) continue
					for (let other = 0; other < alive.length; other++) {
						if (other === enemyIdx) continue
						const followRead = followOf(read, pv, enemyIdx, other, cell, cellIdx, distance, los, shape, splash)
						if (followRead === null) continue
						candidates++
						arrival++
						const followGroup = followRead.group!
						const follow = followRead.follow!
						if (env.allowRetreat) {
							followGroup.cells.push(cellIdx); followGroup.costs.push(entry.cost); followGroup.combos.push(followRead.combo); followGroup.follows!.push(follow)
						}
						if (!prune) {
							const step = stepOf(env, planOf(entry, enemyIdx, pv, followRead.combo, followRead.net, undefined, follow), view!, followGroup.name)
							sink.push(step)
							if (followGroup.stay === null || betterStep(step, followGroup.stay) < 0) followGroup.stay = step
							continue
						}
						const harmed = (sparing && (harms(followRead.combo, enemyIdx) || harms(follow.combo, other))) || (binding !== 0 && (binds(followRead.combo) || binds(follow.combo))) ||
							spreads(followRead.combo, enemyIdx) || spreads(follow.combo, other) || boosting[enemyIdx]! || boosting[other]!
						if (harmed || (played && (followRead.won || followRead.damage === 0))) {
							const step = stepOf(env, planOf(entry, enemyIdx, pv, followRead.combo, followRead.net, undefined, follow), view ??= viewOf(cell, danger, nearest, progress),
								followGroup.name)
							if (played && settled(step)) noteDirect(step, followRead, followGroup, entry, enemyIdx, nearest, progress, danger)
							else noteBuilt(step, followRead, followGroup, entry, enemyIdx, nearest, progress, danger)
							continue
						}
						// Même calcul que `stepOf` : sans la part de la cible achevée (`killDanger`, lu par le tir ordinaire ; à défaut ici : tir noté par
						// son étape) ni, tuée avec la marge, celle de la cible de la suite ; tour gagné : aucune part retirée, rien d'exposé.
						if (killDanger < 0) killDanger = withFreed(env, facts, withoutFallen(env, facts, danger, cell, k, enemy), cell, k, fallenWith(facts, enemy))
						const tpUsed = followRead.combo.tp + follow.combo.tp + pv.variant.cost
						const won = followRead.won
						// Corps de la cible de la suite aussi retiré (fiche 210) : relecture sans les deux, moins celle sans la cible seule (dans `killDanger`).
						const rankDanger = won ? danger : !followRead.followSure ? killDanger : Math.max(0,
							withoutFallen(env, facts, killDanger, cell, k, follow.target, enemy) +
							freedGain(env, cell, k, [...facts.dead, ...fallenWith(facts, enemy), ...fallenWith(facts, follow.target)], facts.enemies) -
							freedGain(env, cell, k, [...facts.dead, ...fallenWith(facts, enemy)], facts.enemies))
						// Sur ce danger, comme `stepOf` : mes boucliers coup par coup pour le score, la borne pour la létalité.
						const bounded = Math.min(rankDanger, facts.absolute + rankDanger * relative / 100)
						const bare = won ? 0 : rankDanger - bounded
						const hits = won || !shielded ? null : shieldedExposure(env, cell, k, facts.enemies, rankDanger,
							[...facts.dead, ...fallenWith(facts, enemy), ...(followRead.followSure ? fallenWith(facts, follow.target) : [])], facts.absolute, relative)
						const felt = hits ?? bare
						const shield = hits === null ? bounded : rankDanger - hits
						const heal = followRead.heal
						const atLethal = !won && lethalOf(bare, heal)
						followScratch.damage = followRead.damage
						followScratch.heal = Math.min(heal, creditable)
						followScratch.shield = won ? 0 : shield
						followScratch.exposed = facts.duel !== null && facts.duel.riskScale !== 1 ? felt * facts.duel.riskScale : felt
						followScratch.rate = won || env.lossRateAt === undefined ? undefined : env.lossRateAt(cell, k, facts.enemies,
							[...facts.dead, ...fallenWith(facts, enemy), ...(followRead.followSure ? fallenWith(facts, follow.target) : [])])
						const followLoss = env.objective.expectedLoss(felt, followScratch.rate)
						followScratch.lossCap = followLoss > life && followLoss > life + heal ? (life + heal) * riskScale : undefined
						followScratch.won = won
						followScratch.progress = progress
						followScratch.killed = followRead.killed!
						if (facts.regaining) followScratch.regained = followRead.regained
						followScratch.ordered = followRead.ordered
						let score = env.objective.score(followScratch) -
							(atLethal ? deathOf(env, state, bare - (state.life + heal) * accept, chanceOf(env, bare / (state.life + heal))) : 0)
						if (charged && !won) score -= collateral ??= env.collateral!(cell)
						if (played && !atLethal && followRead.damage > fleeing.lost) fleeing.lost = followRead.damage
						probe.score = score; probe.danger = rankDanger; probe.tpUsed = tpUsed; probe.beforeMp = entry.cost; probe.seq = arrival
						const leads = followGroup.best === null || betterStep(probe, followGroup.best) < 0
						const ranks = top.length < keep! || rankOrder(probe, top[top.length - 1]!) < 0
						const rich = tracing && richer(followRead.damage, score)
						if (!leads && !ranks && !rich) continue
						const pending: Pending = {
							score, danger: rankDanger, cellDanger: danger, tpUsed, beforeMp: entry.cost, afterMp: 0, seq: arrival, entry, enemyIdx,
							read: followRead, nearest, progress, group: followGroup, step: null
						}
						if (leads) followGroup.best = pending
						if (ranks) insertTop(top, pending, keep!)
						if (rich) { richest = pending; richDamage = followRead.damage; richScore = score }
					}
				}
				// Réductions d'effets (fiche 152), après les variantes de la case comme leur rang : sur leur ennemi, lançables de la case, avec un
				// tir ; notées par leur étape (poison retiré, danger de ses boosts réduits), sans suite ni soutien d'allié.
				if (freeing && inRange && entry.leap === undefined) {
					for (const pv of releases) {
						const release = pv.variant.release!
						if (entry.cost > state.mp || !(pv.variant.tp > 0) || release.enemyId !== enemy.enemy.id ||
							!canCastFrom(env, release.item.chip, cell, enemy.cell)) continue
						if (row === undefined) {
							const slot = (splash * alive.length + enemyIdx) * classCount + (distance * 2 + (los ? 1 : 0)) * 3 + shape
							row = reads.get(slot)
							if (row === undefined) reads.set(slot, row = new Array(prepared.length))
						}
						const read = row[pv.variantIdx] ??= readClass(pv, enemyIdx, distance, los, shape, splash)
						const group = read.group
						if (group === null) continue
						candidates++
						arrival++
						if (env.allowRetreat) { group.cells.push(cellIdx); group.costs.push(entry.cost); group.combos.push(read.combo) }
						const step = stepOf(env, planOf(entry, enemyIdx, pv, read.combo, read.net), view ??= viewOf(cell, danger, nearest, progress), group.name)
						if (!prune) {
							sink.push(step)
							if (group.stay === null || betterStep(step, group.stay) < 0) group.stay = step
						} else if (played && settled(step)) noteDirect(step, read, group, entry, enemyIdx, nearest, progress, danger)
						else noteBuilt(step, read, group, entry, enemyIdx, nearest, progress, danger)
					}
				}
			}
		}
		// Regroupement et tri des candidats, dans le bloc (fiche 158) : coupé ici, le tour joué garde aussi ses retenus.
		budget.tick(candidates)
	} catch (error) {
		// Tour joué coupé : les candidats retenus de ce qui est lu sont construits et versés au puits (le tour 1 coupé choisit parmi eux) ;
		// une coupure de plus pendant leur construction garde ceux déjà versés.
		if (played && error instanceof BookCut) {
			try { retain(env, sink, [...top, ...leadersOf(groups, keep!, freeing), ...direct], planOf, viewOf) } catch (again) { if (!(again instanceof BookCut)) throw again }
		}
		throw error
	} finally {
		const now = budget.ops()
		meter.candidates += now - mark
		mark = now
	}
	if (env.trace !== undefined && k === 0) env.trace.candidates = sink
	if (env.trace !== undefined && k === 0 && freeing) env.trace.release = true
	const kept = played ? [...top, ...direct, ...(richest === null ? [] : [richest])] : top
	refineGroups(env, state, k, sink, keep, prune, groups, kept, zone, dangers, facts, planOf, viewOf, reread, mark, freeing)
	return freeing
}
