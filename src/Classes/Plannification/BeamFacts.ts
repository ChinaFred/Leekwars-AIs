// @version:5.8
// file version: 33
import { MIN_LIFE_RATIO_FOR_BOOST } from "../../Brain/StrengthBoost.js"
import { STANDOFF_NEVER_EXPOSED } from "./BookStandoff.js"
import { addHitsExposure, boundExposure, feltExposure } from "./AllyGuard.js"
import { BULB_DEATH, LEEK_DEATH, deathChance, deathCost } from "./BookObjective.js"
import type { CareStats } from "../Context/ItemCare.js"
import type { Combo } from "./CombatBook.js"
import { type Shield, type Stats, criticalChanceOf } from "./BookDamage.js"
import { areaOffsets, countsEntity, infoOf, multipliedTargets } from "../Context/ShotPlan.js"
import { KILL_MARGIN } from "./TacticalScore.js"
import { type Released, releasedShield } from "./BeamRelease.js"
import type { DuelState, SimEnemy, SimState, Variant } from "./BeamTypes.js"
import type { ShieldBuff } from "./BookCatalog.js"
import type { BeamEnv } from "./BeamEnv.js"

/**
 * Faits d'un état simulé du faisceau : coup d'un combo sur un ennemi (`blowOf`), mise à mort et victoire, boucliers d'une cible
 * (`targetOf`), et danger de ma case sans les ennemis tués ou blessés (`stateDanger`, `shieldedExposure`, `factsOf`).
 */

/**
 * Coup d'un combo sur `enemy` (moteur `EffectDamage`, `EffectPoison`) : `damage` = dégâts utiles crédités (poison compris, plafonnés par
 * les PV qui ne sont pas déjà promis à un poison crédité : `SimEnemy.poisoned`) ; `now` = dégâts directs du tour (sans le poison, qui
 * ne retire rien au lancer) ; `before` = ce qu'il a perdu avant de jouer son prochain tour (direct + 1er tick du combo + tick déjà
 * posé) : mise à mort, victoire et part du danger retirée se lisent sur lui ; `ticks` : ticks du combo (null sans poison).
 * Soin que le combo rend à sa cible (`Combo.heal`, b_laser, fiche 142 ; moteur `EffectHeal` après les dégâts du même lancer) : `net` l'a déjà
 * retranché en entier ; il ne lui rend que ses PV manquants après les coups (min(soin, PV manquants + dégâts directs)), et rien du dernier
 * lancer qui soigne s'il la tue. Les PV de la cible ne remontent jamais au-dessus de ce qu'elle avait (`now` ≥ 0). Bulbe de soutien ennemi
 * (fiche 160, `SimEnemy.support`) : `damage` = 0, ni dégâts crédités ni prime ; ses PV retirés (`now`, `before`) et sa mort comptent.
 */
interface Blow { readonly damage: number; readonly now: number; readonly before: number; readonly ticks: readonly number[] | null }

export function blowOf(enemy: SimEnemy, combo: Combo, net: number): Blow {
	const pending = enemy.poisoned
	const heal = combo.heal ?? 0
	const credit = enemy.support === true ? 0 : 1
	if (combo.poison === undefined && pending === undefined && heal === 0) return { damage: credit * Math.min(enemy.life, net), now: net, before: net, ticks: null }
	// Poison du combo à la lecture (`net` / `total` : facteur des boosts), critiques espérés compris comme le reste du combo (table).
	const scale = combo.total > 0 ? net / combo.total : 0
	const read = combo.poison === undefined ? null : combo.poison.map((tick) => tick * scale)
	let total = 0
	if (read !== null) for (const tick of read) total += tick
	// Antidote prêt (fiche 143, `SimEnemy.cleanse`) : son 1er tick tombe au début de son tour, avant qu'il le lance ; les suivants, à (1 − chance).
	let ticks = read
	let kept = total
	const cleanse = enemy.cleanse
	if (cleanse !== undefined && read !== null && read.length > 1) {
		ticks = read.map((tick, i) => i === 0 ? tick : tick * (1 - cleanse))
		kept = read[0]! + (total - read[0]!) * (1 - cleanse)
	}
	let credited = 0
	if (pending !== undefined) for (const tick of pending) credited += tick
	let now = Math.max(0, net - total)
	if (heal > 0) {
		// Dégâts directs avant le soin ; le dernier lancer qui soigne tue-t-il ? Sinon, le soin plafonné aux PV manquants après les coups.
		const gross = net - total + heal
		const before = gross - heal + (combo.healLast ?? heal)
		const max = enemy.enemy.maxLife
		now = before >= enemy.life ? before : Math.max(0, gross - Math.min(heal, (Number.isFinite(max) ? Math.max(0, max - enemy.life) : 0) + gross))
	}
	const dealt = now + kept
	return { damage: credit * Math.min(Math.max(0, enemy.life - credited), dealt), now, before: now + (ticks?.[0] ?? 0) + (pending?.[0] ?? 0), ticks }
}

/** Sagesse du tour : base + boosts actifs + boosts lancés CE tour (ils partent avant soins, boucliers et tirs). */
export function wisdomOf(env: BeamEnv, state: SimState, variant: Variant): number {
	let wisdom = env.catalog.base.wisdom
	for (const buff of state.buffs) if (buff.stat === "wisdom") wisdom += buff.value
	for (const buff of variant.buffs) if (buff.stat === "wisdom") wisdom += buff.value
	return wisdom
}

/** Agilité du tour (critique de mes lancers), comme `wisdomOf`. */
export function agilityOf(env: BeamEnv, state: SimState, variant: Variant): number {
	let agility = env.catalog.base.agility
	for (const buff of state.buffs) if (buff.stat === "agility") agility += buff.value
	for (const buff of variant.buffs) if (buff.stat === "agility") agility += buff.value
	return agility
}

/**
 * Statistiques de mes lancers du tour : force, magie (Sorcellerie), critique (agilité), PV et sagesse, boosts actifs et lancés CE tour compris
 * (`wisdomOf`) : zone sur mes amis et sur les autres ennemis, effets sur moi (`BeamStep`).
 */
export function castStatsOf(env: BeamEnv, state: SimState, variant: Variant): Stats {
	const base = env.catalog.base
	let strength = base.strength, magic = base.magic, agility = base.agility, wisdom = base.wisdom
	for (const buffs of [state.buffs, variant.buffs]) {
		for (const buff of buffs) {
			if (buff.stat === "strength") strength += buff.value
			else if (buff.stat === "magic") magic += buff.value
			else if (buff.stat === "agility") agility += buff.value
			else if (buff.stat === "wisdom") wisdom += buff.value
		}
	}
	return { strength, magic, critical: criticalChanceOf(agility), life: state.life, wisdom }
}

/** Statistiques de soin par état simulé puis par variante (`careStatsOf`) ; un état n'appartient qu'à une recherche, donc à un livre. */
const careStatsMemo = new WeakMap<SimState, Map<Variant, CareStats>>()

/**
 * Statistiques de mes soins, boucliers et protections d'allié du tour (`ItemCare.careAt`) : base + boosts actifs + boosts lancés CE tour par la
 * variante `variant` (ils partent avant les soins et boucliers) ; sagesse et agilité comme `wisdomOf` et `agilityOf`. Lues une fois par (état,
 * variante) : chaque ensemble d'aides du raffinement les relisait (fiche 165) ; l'objet rendu est partagé et sert de clé (`BeamStep`).
 */
export function careStatsOf(env: BeamEnv, state: SimState, variant: Variant): CareStats {
	let byVariant = careStatsMemo.get(state)
	if (byVariant === undefined) careStatsMemo.set(state, byVariant = new Map())
	let stats = byVariant.get(variant)
	if (stats === undefined) {
		let resistance = env.catalog.base.resistance
		for (const buff of state.buffs) if (buff.stat === "resistance") resistance += buff.value
		for (const buff of variant.buffs) if (buff.stat === "resistance") resistance += buff.value
		stats = { wisdom: wisdomOf(env, state, variant), resistance, science: env.catalog.base.science, agility: agilityOf(env, state, variant) }
		byVariant.set(variant, stats)
	}
	return stats
}

/**
 * Vol de vie d'un coup (moteur `EffectDamage`) : dégâts DIRECTS infligés (plafonnés aux PV de la cible, jamais le poison) × sagesse
 * / 1000 ; moyenne, sans l'arrondi par coup. L'appelant le plafonne, avec mon soin, à mes PV manquants.
 */
export function stealOf(blow: Blow | null, enemy: SimEnemy | null | undefined, wisdom: number): number {
	return blow === null || enemy === null || enemy === undefined || !(wisdom > 0) ? 0 : Math.min(enemy.life, blow.now) * wisdom / 1000
}

/**
 * Soin que me rendent les lancers d'un combo, hors vol de vie de ma sagesse (`stealOf`) : celui de mes coups critiques (fiche 145, `CRITICAL_TO_HEAL`
 * passif de mes armes, `BeamEnv.criticalHeal` : chaque lancer, à la chance de critique `critical` ; moteur `onCritical` : arme ou puce) et celui de
 * chaque lancer « sur le lanceur » (`BookItem.selfHeal`, `BeamEnv.selfHealing` : soin brut du Foudroyeur amélioré, vol de vie du fusil quantique).
 * 0 sans tel item. Plafond à mes PV manquants : à l'appelant.
 */
export function ownHealOf(env: BeamEnv, combo: Combo | null | undefined, critical: number | undefined): number {
	const heal = env.criticalHeal
	const crit = heal === undefined || combo === null || combo === undefined || !((critical ?? 0) > 0) ? 0 : heal * critical! * combo.items.length
	if (env.selfHealing !== true || combo === null || combo === undefined) return crit
	const items = env.catalog.book.items
	let own = crit
	for (const index of combo.items) own += items[index]!.selfHeal ?? 0
	return own
}

/** Part de `left` (PV qu'il garde après des dégâts) venue du soin simulé : les dégâts retirent d'abord les PV regagnés (`SimEnemy.regained`). */
export function regainedPart(enemy: SimEnemy, left: number): number {
	const regained = enemy.regained
	return regained === undefined ? 0 : Math.max(0, regained - (enemy.life - left))
}

/** Danger en plus sur la case quand les corps de `gone` ne bouchent plus rien (`BeamEnv.freedAt`) ; 0 sans mort ni relecture. */
export function freedGain(env: BeamEnv, cell: Cell, k: number, gone: readonly number[], enemies: readonly SimEnemy[]): number {
	return gone.length === 0 || env.freedAt === undefined ? 0 : env.freedAt(cell, k, gone, enemies)?.gain ?? 0
}

/**
 * Danger d'une case dont la part des ennemis `fallen` (tués par l'étape) est déjà retirée, plus ce que leurs corps libèrent pour les
 * survivants (`freedGain` des morts de l'état et de `fallen`, moins celui des seuls morts de l'état, déjà compté par `stateDanger`).
 */
export function withFreed(env: BeamEnv, facts: StateFacts, danger: number, cell: Cell, k: number, fallen: readonly number[]): number {
	if (fallen.length === 0 || env.freedAt === undefined) return danger
	const { enemies } = facts
	return Math.max(0, danger + freedGain(env, cell, k, [...facts.dead, ...fallen], enemies) - freedGain(env, cell, k, facts.dead, enemies))
}

/** Ennemi vivant le plus proche de `cell` ; un bulbe de soutien (fiche 160) seulement s'il ne reste que des bulbes de soutien vivants. */
export function nearestAlive(enemies: readonly SimEnemy[], cell: Cell): { enemy: SimEnemy; distance: number } | null {
	let best: { enemy: SimEnemy; distance: number } | null = null
	for (const enemy of enemies) {
		if (enemy.life <= 0) continue
		const distance = Math.abs(enemy.cell.x - cell.x) + Math.abs(enemy.cell.y - cell.y)
		if (best === null || (best.enemy.support === true && enemy.support !== true) ||
			(distance < best.distance && (enemy.support === true) === (best.enemy.support === true))) best = { enemy, distance }
	}
	return best
}

/**
 * Signature d'un combo : lancers par item, indices croissants (`0+1x3` : un lancer de l'item 0, trois de l'item 1), mémoïsée par combo.
 * Exacte pour tout livre (une somme de 16^indice en nombre flottant confondait deux combos dès l'indice 14).
 */
const signatures = new WeakMap<Combo, string>()
export function signatureOf(combo: Pick<Combo, "items">): string {
	let signature = signatures.get(combo as Combo)
	if (signature === undefined) {
		const counts = new Map<number, number>()
		for (const index of combo.items) counts.set(index, (counts.get(index) ?? 0) + 1)
		signature = [...counts].sort((a, b) => a[0] - b[0]).map(([index, count]) => count === 1 ? `${index}` : `${index}x${count}`).join("+")
		signatures.set(combo as Combo, signature)
	}
	return signature
}

/** Ce qui ne dépend que de l'état simulé (pas de la case ni de la variante) : calculé une fois par `expandTurn`. */
export interface StateFacts {
	/** Ennemis de l'état : leurs cases simulées font le danger des tours simulés (`BeamEnv.dangerAt` et les lectures de la même entrée). */
	readonly enemies: readonly SimEnemy[]
	/** Somme des boucliers absolus et relatifs déjà actifs (sans plafond), dans l'ordre de `state.shields`. */
	readonly absolute: number
	readonly relative: number
	/** Ennemis vivants, ceux que le plafond de cibles laisse hors de l'état compris (`BeamEnv.outside`) : lu par la seule victoire (`wins`). */
	readonly alive: number
	/** Tourelles ennemies de l'état (`BeamEnv.turrets`) : en tuer une gagne (`wins`). Absent : aucune. */
	readonly turrets?: ReadonlySet<number>
	/** Identifiants des ennemis morts de l'état (PV <= 0) : leur part est retirée du danger des cases (`stateDanger`). */
	readonly dead: readonly number[]
	/** Invocations vivantes de chaque ennemi (identifiant → identifiants, les leurs comprises, `BeamEnv.summoners`) : elles meurent avec lui. */
	readonly summons: ReadonlyMap<number, readonly number[]>
	/** Duel appliqué à cet état (`env.duel`, sauf sous le seuil de PV des boosts). */
	readonly duel: DuelState | null
	/** Un ennemi vivant de l'état a des PV regagnés (`SimEnemy.regained`) ; faux : rien de plus n'est calculé pour eux. */
	readonly regaining: boolean
	/** Un ennemi de l'état n'y vit qu'à une chance < 1 (`SimEnemy.alive`, fiche 190) ; faux : gains sur les cibles pesés 1. */
	readonly living: boolean
}

export const NO_DEAD: readonly number[] = []
const NO_SUMMONS: ReadonlyMap<number, readonly number[]> = new Map()

export function factsOf(env: BeamEnv, state: SimState): StateFacts {
	let absolute = 0
	let relative = 0
	for (const active of state.shields) { absolute += active.absolute; relative += active.relative }
	// Réduction d'effets ennemie prête à la phase de cet état (fiche 143) : mes boucliers y valent `debuff` en espérance.
	if (state.debuff !== undefined) { absolute *= state.debuff; relative *= state.debuff }
	// Ennemis hors de l'état (plafond de cibles) : vivants pour la seule règle de victoire (`wins`).
	let alive = env.outside ?? 0
	let dead: number[] | null = null
	let summons: Map<number, number[]> | null = null
	let regaining = false
	let living = false
	const summoners = env.summoners !== undefined && env.summoners.size > 0 ? env.summoners : null
	// Mon poison déjà posé qui le tue au début de son prochain tour (marge `KILL_MARGIN` sur son tick moyen : le jet minimal d'un tick n'est
	// pas gardé, fiche 119) : il ne joue plus, ses invocations non plus (`Entity.die`) ; mort pour l'état (danger, victoire).
	let doomed: Set<number> | null = null
	for (const enemy of state.enemies) {
		const tick = enemy.poisoned?.[0]
		if (tick !== undefined && enemy.life > 0 && tick >= enemy.life * KILL_MARGIN) (doomed ??= new Set()).add(enemy.enemy.id)
		if (enemy.alive !== undefined) living = true
	}
	if (doomed !== null && summoners !== null) {
		for (const enemy of state.enemies) {
			let id = enemy.enemy.id
			for (let up = summoners.get(id), n = 0; up !== undefined && n < state.enemies.length; up = summoners.get(id), n++) {
				if (doomed.has(up)) { doomed.add(enemy.enemy.id); break }
				id = up
			}
		}
	}
	for (const enemy of state.enemies) {
		if (enemy.life > 0 && (doomed === null || !doomed.has(enemy.enemy.id))) {
			alive++
			if (enemy.regained !== undefined) regaining = true
			// Chaque invocateur connu, et le sien (borné par le nombre d'ennemis contre une boucle) : l'invocation meurt avec chacun.
			if (summoners !== null) {
				let id = enemy.enemy.id
				for (let up = summoners.get(id), n = 0; up !== undefined && n < state.enemies.length; up = summoners.get(id), n++) {
					summons ??= new Map()
					const list = summons.get(up)
					if (list === undefined) summons.set(up, [enemy.enemy.id]); else list.push(enemy.enemy.id)
					id = up
				}
			}
		} else (dead ??= []).push(enemy.enemy.id)
	}
	return {
		enemies: state.enemies, absolute, relative, alive, dead: dead ?? NO_DEAD, summons: summons ?? NO_SUMMONS,
		...(env.turrets === undefined ? {} : { turrets: env.turrets }),
		duel: env.duel !== null && state.life / env.me.maxLife >= MIN_LIFE_RATIO_FOR_BOOST ? env.duel : null, regaining, living
	}
}

/** PV regagnés par le soin simulé (`SimEnemy.regained`) que `damage` dégâts utiles retirent à `enemy` : retirés d'abord, sans crédit. */
export function eatenOf(enemy: SimEnemy, damage: number): number {
	const regained = enemy.regained
	return regained === undefined ? 0 : Math.min(damage, regained)
}

/**
 * Le tour gagne-t-il si `a` meurt (et `b`, cible de la suite) ? Seule règle de victoire du faisceau : aucun ennemi vivant de l'état ne
 * reste, hors des invocations des morts (`StateFacts.summons` : le moteur les tue avec leur invocateur, et le combat s'arrête dès qu'une
 * seule équipe vit). Une invocation d'un vivant, ou d'invocateur inconnu, reste. Tourelle d'équipe (`StateFacts.turrets`) : sa mort fait perdre
 * son camp (encyclopédie « Tourelles » ; 55408667, 55408670 et 55408672 finis à sa mort, poireaux adverses vivants), la tuer gagne toujours.
 */
export function wins(facts: StateFacts, a: SimEnemy, b?: SimEnemy): boolean {
	const turrets = facts.turrets
	if (turrets !== undefined && (turrets.has(a.enemy.id) || (b !== undefined && turrets.has(b.enemy.id)))) return true
	const ofA = facts.summons.get(a.enemy.id)
	if (b === undefined) return 1 + (ofA?.length ?? 0) === facts.alive
	const ofB = facts.summons.get(b.enemy.id)
	if (ofB?.includes(a.enemy.id)) return 1 + ofB.length === facts.alive
	if (ofA?.includes(b.enemy.id)) return 1 + ofA.length === facts.alive
	return 2 + (ofA?.length ?? 0) + (ofB?.length ?? 0) === facts.alive
}

/**
 * `danger` sans la part de `enemy` tué ni celle de ses invocations (`StateFacts.summons`) ; `before` : cible déjà tuée dans le même tour
 * (suite), dont la part et celle de ses invocations sont déjà retirées.
 */
export function withoutFallen(env: BeamEnv, facts: StateFacts, danger: number, cell: Cell, k: number, enemy: SimEnemy, before?: SimEnemy): number {
	const id = enemy.enemy.id
	const prior = before === undefined ? undefined : facts.summons.get(before.enemy.id)
	if (prior?.includes(id)) return danger
	danger = withoutPart(env, danger, cell, id, k, facts.enemies)
	const summons = facts.summons.get(id)
	if (summons !== undefined) {
		for (const summon of summons) {
			if (summon !== before?.enemy.id && !prior?.includes(summon)) danger = withoutPart(env, danger, cell, summon, k, facts.enemies)
		}
	}
	return danger
}

/**
 * Le moteur tue les invocations d'une entité qui meurt (`Entity.die`) : PV à 0 dans `lives` (même rang que `enemies`) pour chaque ennemi
 * vivant dont un invocateur connu de l'état est mort. Rien sans invocateur connu (`BeamEnv.summoners`).
 */
export function killSummonsOfDead(env: BeamEnv, enemies: readonly SimEnemy[], lives: number[]): void {
	const summoners = env.summoners
	if (summoners === undefined || summoners.size === 0) return
	for (let i = 0; i < enemies.length; i++) {
		if (!(lives[i]! > 0)) continue
		let id = enemies[i]!.enemy.id
		for (let up = summoners.get(id), n = 0; up !== undefined && n < enemies.length; up = summoners.get(id), n++) {
			const j = enemies.findIndex((enemy) => enemy.enemy.id === up)
			if (j >= 0 && !(lives[j]! > 0)) { lives[i] = 0; break }
			id = up
		}
	}
}

/** `danger` sans la part de l'ennemi `enemyId` sur la case (`BeamEnv.partAt`), plancher 0 ; inchangé sans part. */
export function withoutPart(env: BeamEnv, danger: number, cell: Cell, enemyId: number, k: number, enemies: readonly SimEnemy[]): number {
	const part = env.partAt === undefined ? 0 : env.partAt(cell, enemyId, k, enemies)
	return part > 0 ? Math.max(0, danger - part) : danger
}

/**
 * Borne sûre d'une déduction : mes boucliers retirés une fois du danger total de la case (la létalité la garde ; `shieldCredit` du repli gelé).
 * Même fonction pour les boucliers d'un allié (`AllyGuard.ts`, fiche 146).
 */
export { boundExposure }

/** Renvoi de dégâts actif pendant la phase adverse (`ShieldBuff.returned`, Épine), en % ; 0 sans lui. */
export function returnedOf(shields: readonly ShieldBuff[]): number {
	let percent = 0
	for (const shield of shields) if (shield.returned !== undefined) percent += shield.returned
	return percent
}

/**
 * Dégâts que mon renvoi (`percent` %, `returnedOf`) inflige à mes assaillants pendant la phase adverse (moteur `EffectDamage` : part des dégâts
 * du coup AVANT mes boucliers, renvoyée à son auteur) : `percent` / 100 × perte attendue du danger `danger` de ma case à la fraction `rate`
 * (`expectedLoss`, sans mes boucliers). Crédités au poids de l'attaque (`BookObjective.dealt`). Hypothèses : le danger compte aussi le poison,
 * que le moteur ne renvoie pas ; ni plafond aux PV de l'auteur, ni réduction d'effets ennemie.
 */
export function returnedDamage(env: BeamEnv, percent: number, danger: number, rate: number | undefined): number {
	return percent > 0 && danger > 0 ? percent / 100 * env.objective.expectedLoss(danger, rate) : 0
}

/**
 * Danger exposé sous mes boucliers (`absolute`, `relative` % plafonné à 100). Moteur (`EffectDamage`) : chaque coup perd le relatif puis
 * l'absolu, plancher 0 ; le poison passe. Pour chaque ennemi de la case dont le plan retenu donne ses coups (`BeamEnv.partsAt`) et qui
 * n'est pas retiré (`removed` : morts de l'état, cibles tuées sans gagner, leurs invocations) : Σ coups × max(0, valeur × (1 − (relatif −
 * vulnérabilité) / 100) − (absolu − vulnérabilité absolue)) ; le reste du danger (coffres, coups inconnus) garde la borne d'une déduction.
 * Minorant : sous bouclier, l'ennemi peut préférer un autre plan à gros coups ; la létalité lit donc `boundExposure`. Null si aucun coup
 * n'est connu sur la case : la borne seule vaut alors. Un soigneur garde la part et les coups de la carte (fiche 149 : la fraction de perte
 * apprise, `lossFraction`, compte déjà ses phases de soin).
 */
export function shieldedExposure(
	env: BeamEnv, cell: Cell, k: number, enemies: readonly SimEnemy[], danger: number, removed: readonly number[], absolute: number, relative: number
): number | null {
	// Morts retirés : les parts des survivants relues sans leurs corps (`BeamEnv.freedAt`), sinon celles de la carte.
	const parts = (removed.length === 0 ? undefined : env.freedAt?.(cell, k, removed, enemies)?.parts) ?? env.partsAt?.(cell, k, enemies)
	if (parts === undefined || parts.length === 0) return null
	let known = 0
	let exposed = 0
	for (const part of parts) {
		if (removed.includes(part.enemyId)) continue
		const hits = part.hits
		if (hits === undefined) continue
		known += part.damage
		// Coup par coup, même calcul que les boucliers d'un allié (`AllyGuard.addHitsExposure`, fiche 146).
		exposed = addHitsExposure(exposed, hits, absolute, relative)
	}
	if (known === 0) return null
	// Le reste du danger garde la borne ; sous des boucliers positifs, jamais plus que le danger ; une vulnérabilité sur moi l'augmente.
	return feltExposure(exposed, known, danger, absolute, relative)
}

/** Le combo lance-t-il un item de `bits` ? */
export function castsAny(combo: Combo, bits: number): boolean {
	return bits !== 0 && combo.items.some((index) => (bits & (1 << index)) !== 0)
}

/** `enemy` et ses invocations (`StateFacts.summons`) : ce qu'une mise à mort retire du danger. */
export function fallenWith(facts: StateFacts, enemy: SimEnemy): readonly number[] {
	const summons = facts.summons.get(enemy.enemy.id)
	return summons === undefined ? [enemy.enemy.id] : [enemy.enemy.id, ...summons]
}

/**
 * Danger de la case dans l'état simulé : `dangerAt` sans la part des ennemis morts (`facts.dead`), plus ce que leurs corps libèrent pour les
 * survivants (`freedGain`) ; rien de plus sans mort. Un soigneur garde sa part de la carte (fiche 149 : sa fraction de perte apprise,
 * `lossFraction`, réduit seule la perte attendue, une fois).
 */
export function stateDanger(env: BeamEnv, facts: StateFacts, cell: Cell, k: number): number {
	const { enemies } = facts
	let danger = env.dangerAt(cell, k, enemies)
	for (const id of facts.dead) danger = withoutPart(env, danger, cell, id, k, enemies)
	// Leurs corps ne bouchent plus les chemins ni la vue des survivants (fiche 210).
	if (facts.dead.length > 0) danger += freedGain(env, cell, k, facts.dead, enemies)
	return danger
}

/** Plafond de mon soin crédité à cet état (`SimState.unhealed`) : à l'état de départ, mes PV manquants. */
export function unhealedOf(env: BeamEnv, state: SimState): number {
	return state.unhealed ?? Math.max(0, env.me.maxLife - state.life)
}

/** Ma vie max à cet état (`SimState.maxLife` : gains de vie max de l'enchaînement) : plafond de mes PV et de mes soins. */
export function maxLifeOf(env: BeamEnv, state: SimState): number {
	return state.maxLife ?? env.me.maxLife
}

/**
 * Part tenue d'une promesse d'ouverture (fiche 174, `openingShareOf`) : mes dégâts promis au tour simulé 2, avant tout dégât de ma part et sans
 * saut prêt à ce tour, × `TURN_WEIGHTS[1]`, valent les dégâts réellement infligés à ce tour. Mesuré sur l'archive v9 à v29 (tous nos poireaux,
 * hors combats internes et de test) : 242 promesses (151 combats), part tenue 0,357 (moindres carrés), ρ = 0,357 / 0,6 = 0,595, IC95 [0,475 ;
 * 0,728] par bootstrap sur les combats. Validation croisée par version (erreur quadratique par promesse) : 27 829 contre 32 240 pour les poids
 * seuls (écart IC95 [−7 817 ; −1 174]) ; la même part sur toutes les étapes ou au tour 3 n'est pas confirmée ; saut prêt : 1,07 [0,80 ; 1,36].
 */
export const OPENING_SHOT_SHARE = 0.595

/**
 * Part tenue de mes dégâts et de ma mise à mort à l'étape du tour simulé `k` depuis `state` (`TurnOutcome.share`) : `OPENING_SHOT_SHARE` au tour
 * simulé 2 (k = 1) tant que je n'ai infligé aucun dégât (`SimState.opening`) et qu'aucune de mes puces de saut n'y est prête (recharge 0 : sa
 * marche est plus souple, la promesse tient comme les autres) ; 1 sinon (× 1 : score inchangé au bit près).
 */
export function openingShareOf(env: Pick<BeamEnv, "catalog">, state: SimState, k: number): number {
	if (k !== 1 || state.opening !== true) return 1
	const { leaps, chipIndex } = env.catalog
	for (const leap of leaps) if (state.cooldowns[chipIndex.get(leap.chip)!] === 0) return 1
	return OPENING_SHOT_SHARE
}

/**
 * Chance de mourir sur une case mortelle de rapport `ratio` (borne de l'exposition / mes PV de fin de tour, sans l'acceptation du duel ;
 * infini : mes tirs me tuent), courbe mesurée du poireau ou du bulbe (`BeamEnv.death`, fiche 150, `deathChance`). Avec ma case finale `cell` :
 * la courbe du poireau à cette case (`BeamEnv.leekDeathAt`, isolé ou non en équipe).
 */
export function chanceOf(env: BeamEnv, ratio: number, cell?: Cell): number {
	if (env.death !== undefined) return deathChance(ratio, BULB_DEATH)
	return deathChance(ratio, cell !== undefined && env.leekDeathAt !== undefined ? env.leekDeathAt(cell) : env.leekDeath ?? LEEK_DEATH)
}

/**
 * Coût de mort d'une étape mortelle (`deathCost`), `excess` : ce que l'exposition dépasse ma limite létale ; `chance` : celle d'y mourir
 * (`chanceOf`). Ma vie : un poireau, `LETHAL_PENALTY` + excès ; un bulbe, sa valeur (`BeamEnv.death`, fiche 132). Chaque tour mortel le paie, et
 * le faisceau pèse ce tour par ma chance d'y arriver vivant (`SimState.alive`, `childOf`, fiche 178 ; avant, un bulbe ne le payait qu'au premier).
 */
export function deathOf(env: BeamEnv, excess: number, chance: number): number {
	return deathCost(env.objective, excess, chance, env.death)
}

/**
 * Mes PV au début d'un tour simulé dans les deux mondes de la phase adverse d'avant (fiche 181, `SimState.worlds`, posés par `nextState`) : il
 * m'a touché, à la chance `chance`, et je commence à `hit` PV ; il ne m'a pas touché, et je commence à `miss` PV. `SimState.life` en est la
 * moyenne ; la mort du tour se lit dans chacun (`fateIn`, `deathAt`).
 */
export interface TwoWorlds { readonly chance: number; readonly hit: number; readonly miss: number }

/** Mort d'une étape dans un monde (`fateIn`) : limite létale, drapeau mortel, chance d'y mourir et coût de mort. */
export interface Fate { readonly limit: number; readonly lethal: boolean; readonly chance: number; readonly death: number }

/**
 * Poison déjà posé sur moi au tour réel qui tombe au début de mon prochain tour depuis `state` (fiche 196, entrées `posed` de `SimState.poison`,
 * `ticks[0]`, `BookEntities.myPoisonOf`) : une perte sûre, sans celui des lanceurs de `removed` (morts de l'état, cibles tuées à coup sûr par
 * l'étape : le moteur retire les effets d'un mort, `Entity.die`). Il passe mes boucliers ; la carte de danger n'en compte jamais rien. Le poison
 * des plans ennemis aux phases simulées (`nextPoison`) n'en est pas : il n'est posé que si l'ennemi joue son plan.
 * Fiche 201, ordre des ticks (moteur `Entity.startTurn` : chaque effet périodique dans l'ordre de ma liste d'effets, mort au tick qui me met à 0) :
 * le soin sur la durée posé avant un poison (`PendingPoison.cover`) est rendu avant lui ; la perte qui compte est la plus forte, sur chaque
 * poison, du poison tombé jusqu'à lui moins le soin rendu avant lui (sans soin avant : la somme, comme la fiche 196). `covered` faux : la somme
 * (mes PV simulés, `BeamNext.nextState`, qui ajoutent ce soin à part). Fiche 204 : `fall` reçoit aussi cette somme du même passage (perte sûre
 * du score, `TurnStep.poisonLoss` : ce soin est rendu aussi quand le poison ne tombe pas).
 * Version 44 : fiche 196 (ce poison), avec 198 (PT et PM bruts × cibles, lanceur non compté) et 199 (coût de la carte et du saut).
 * Version 45 : fiches 201 (antidote lancé sur moi, soin posé lu) et 204 (ce poison, perte sûre de toute étape non gagnée), avec 203 (plafond de la carte).
 * Version 48 : fiches 328 (mes bulbes mobiles hors des murs de mes tours simulés, route du tour 2 payée par leur case) et 329 (journal).
 */
/**
 * Mon état après une réduction d'effets sur moi (`SupportItem.purges`, Libération) : chaque poison sur moi garde (1 − part) de ses ticks à venir
 * (moteur `Entity.reduceEffects` : la valeur de l'effet est réduite pour le reste de sa durée). Sans réduction, l'état tel quel.
 */
export function purgedState(state: SimState, supports: readonly { readonly purges?: number }[]): SimState {
	let keep = 1
	for (const support of supports) if (support.purges !== undefined) keep *= 1 - support.purges
	if (keep === 1 || state.poison === undefined) return state
	return { ...state, poison: state.poison.map((entry) => ({ ...entry, ticks: entry.ticks.map((tick) => tick * keep) })) }
}

export function poisonDueOf(state: SimState, removed: readonly number[], covered = true, fall?: { raw: number }): number {
	const pending = state.poison
	if (pending === undefined) {
		if (fall !== undefined) fall.raw = 0
		return 0
	}
	let fallen = 0
	let due = 0
	for (const entry of pending) {
		if (entry.posed !== true || removed.includes(entry.enemyId)) continue
		fallen += entry.ticks[0] ?? 0
		const net = covered ? fallen - (entry.cover?.[0] ?? 0) : fallen
		if (net > due) due = net
	}
	if (fall !== undefined) fall.raw = fallen
	return due
}

/**
 * Mort d'une étape dans un monde où je commence le tour à `life` PV et où mon tour m'en rend `restored` : la règle du monde unique de
 * `stepReaderOf` (fiches 129 et 150). Limite létale : mes PV de fin de tour moins mes pertes sûres avant mon prochain tour (`self` : mes tirs sur
 * moi ; `poison` : le poison posé sur moi qui tombe au début de mon prochain tour, fiche 196, `poisonDueOf`, rien au tour gagné : le combat
 * s'arrête) × l'acceptation du duel (élargi : mortel aussi à 2 × mes PV ou plus) ; tour gagné : mortel si mes tirs me tuent ; chance sur la
 * borne `bound` / ces PV, sans l'acceptation, sûre si ces pertes me tuent ; coût `deathOf`. `cell` : ma case finale (courbe, `chanceOf`).
 */
export function fateIn(
	env: BeamEnv, duel: DuelState | null, won: boolean, life: number, restored: number, self: number, bound: number, poison = 0, cell?: Cell
): Fate {
	const sure = won ? self : self + poison
	const limit = (life + restored - sure) * (duel === null ? 1 : duel.accept)
	const lethal = won ? self > 0 && self >= life + restored
		: bound >= limit || (duel !== null && duel.accept > 1 && bound >= STANDOFF_NEVER_EXPOSED * life)
	const chance = !lethal ? 0 : chanceOf(env, sure >= life + restored ? Number.POSITIVE_INFINITY : bound / (life + restored - sure), cell)
	return { limit, lethal, chance, death: lethal ? deathOf(env, bound - limit, chance) : 0 }
}

/**
 * Coût de mort d'un candidat noté sans étape (`expandTurn`), mortel sur la borne `bound` : mes PV de l'état plus `heal` (vol de vie de la
 * lecture) moins le poison posé sur moi qui tombe avant mon prochain tour (`poison`, fiche 196), comme `stepOf`. En deux mondes, chacun à sa
 * chance (`fateIn`) ; le soin de la lecture n'y est pas replafonné : l'étape le fait. `cell` : la case finale du candidat (`chanceOf`).
 */
export function deathAt(env: BeamEnv, state: SimState, duel: DuelState | null, bound: number, heal: number, poison = 0, cell?: Cell): number {
	const worlds = state.worlds
	if (worlds === undefined) {
		const standing = state.life + heal - poison
		return deathOf(env, bound - standing * (duel === null ? 1 : duel.accept), chanceOf(env, poison >= state.life + heal ? Number.POSITIVE_INFINITY : bound / standing, cell))
	}
	return worlds.chance * fateIn(env, duel, false, worlds.hit, heal, 0, bound, poison, cell).death +
		(1 - worlds.chance) * fateIn(env, duel, false, worlds.miss, heal, 0, bound, poison, cell).death
}

/**
 * Bulbes de soutien morts dans l'état `state` qui ont lancé des effets sur l'ennemi `carrierId`, plus `extra` (tué par le tour, avant sa suite) :
 * leurs effets ne sont plus sur lui (`targetOf`). Undefined : aucun.
 */
export function goneOf(env: BeamEnv, state: SimState, carrierId: number, extra?: number): readonly number[] | undefined {
	const supports = env.supports
	let gone: number[] | undefined = extra === undefined ? undefined : [extra]
	if (supports === undefined) return gone
	for (const enemy of state.enemies) {
		if (enemy.life > 0) continue
		const support = supports.get(enemy.enemy.id)
		if (support !== undefined && support.carriers.some((carrier) => carrier.id === carrierId)) (gone ??= []).push(enemy.enemy.id)
	}
	return gone
}

/**
 * Boucliers de l'ennemi à mon tour simulé `k` (`BeamEnv.shieldAt` ; absente : lus sur l'entité, la même valeur à tous les tours), réduits par ma
 * réduction d'effets `released` (fiche 152), sans les effets des lanceurs morts `gone` (fiche 160).
 */
export function enemyShieldAt(env: BeamEnv, enemy: Entity, k: number, released?: Released, gone?: readonly number[]): Shield {
	return env.shieldAt === undefined ? releasedShield({ relative: enemy.relativeShield || 0, absolute: enemy.absoluteShield || 0 }, released)
		: env.shieldAt(enemy, k, released, gone)
}

/**
 * La cible `enemy` de l'état `state` au tour simulé `k` vue par la table (`Shield`) : ses boucliers de ce tour (`enemyShieldAt`, fiche 118) ;
 * si le livre distingue les sortes de cible, invocation ou non (`CombatBook.summonItems`) ; si un item du livre est multiplié par le nombre de
 * cibles, ce nombre pour chacun (`countsOf`). Sans les effets des bulbes de soutien morts dans l'état, ni de `gone` (tué avant la suite, fiche 160).
 */
export function targetOf(env: BeamEnv, state: SimState, enemy: SimEnemy, k: number, gone?: number): Shield {
	const book = env.catalog.book
	let shield: Shield = enemyShieldAt(env, enemy.enemy, k, enemy.released, env.supports === undefined ? undefined : goneOf(env, state, enemy.enemy.id, gone))
	// Vulnérabilités que j'ai posées aux tours simulés d'avant et qui couvrent ce tour (bouclier négatif) ; non cumulables : retenues par item.
	if (enemy.exposed !== undefined) {
		let relative = shield.relative
		let absolute = shield.absolute
		let posedItems = 0
		for (const mark of enemy.exposed) { relative -= mark.relative; absolute -= mark.absolute; if (!mark.stacks) posedItems |= 1 << mark.item }
		shield = { relative, absolute, ...(posedItems === 0 ? {} : { posedItems }), ...(shield.invincible === true ? { invincible: true } : {}) }
	}
	const summoned = book.summonItems !== undefined && enemy.enemy.summoned === true
	const counts = book.multiplies ? countsOf(env, state, enemy) : null
	return !summoned && counts === null ? shield : { ...shield, ...(summoned ? { summoned } : {}), ...(counts === null ? {} : { counts }) }
}

/**
 * Nombre de cibles de chaque item multiplié du livre (`BookItem.multiplied`) lancé sur `enemy` (moteur `Attack.applyOnCell` : entités vivantes
 * de la zone que les cibles de la feature retiennent, `countsEntity`, `targetCount` côté carte), par indice : 1 (la cible) plus, dans la zone
 * centrée sur sa case (`areaOffsets`), les autres ennemis vivants de l'état à leur case simulée, mes poireaux alliés (case du tour réel) et
 * mes bulbes ; jamais moi (une puce qui me toucherait n'est pas lancée de si près, `selfRadius`). Plusieurs features multipliées : la plus
 * grande. Item d'éclaboussure (case visée voisine, choisie par paire de cases, `BookAim.ts`) et laser : 1, la cible seule (minorant). Null si
 * tous valent 1.
 */
export function countsOf(env: BeamEnv, state: SimState, enemy: SimEnemy): readonly number[] | null {
	const items = env.catalog.book.items
	let counts: number[] | null = null
	const x = enemy.cell.x
	const y = enemy.cell.y
	items.forEach((item, index) => {
		if (item.multiplied === undefined || item.splash !== undefined || item.ref === undefined) return
		const offsets = areaOffsets(infoOf(item.ref).area)
		if (offsets.length === 0) return
		const inZone = (cell: Cell): boolean => offsets.some(([dx, dy]) => cell.x - x === dx && cell.y - y === dy)
		let best = 1
		for (const mask of multipliedTargets(item.ref, enemy.enemy.summoned === true)) {
			let count = 1
			for (const other of state.enemies) {
				if (other !== enemy && other.life > 0 && inZone(other.cell) && countsEntity(mask, false, other.enemy.summoned === true)) count++
			}
			for (const ally of env.allies ?? []) if (inZone(ally.cell) && countsEntity(mask, true, ally.entity.summoned === true)) count++
			for (const bulb of state.bulbs) if (inZone(bulb.cell) && countsEntity(mask, true, true)) count++
			best = Math.max(best, count)
		}
		if (best > 1) (counts ??= new Array<number>(items.length).fill(1))[index] = best
	})
	return counts
}

/**
 * Danger d'une case au tour simulé `k`, ennemis aux cases de l'état (`enemies`), sans la part des ennemis `gone` (morts après mon tour : ils
 * ne frappent plus ; null : aucun mort).
 */
export function dangerWithout(env: BeamEnv, k: number, enemies: readonly SimEnemy[], gone: readonly number[] | null): (cell: Cell) => number {
	return gone === null ? (cell) => env.dangerAt(cell, k, enemies) : (cell) => {
		let value = env.dangerAt(cell, k, enemies)
		for (const id of gone) value = withoutPart(env, value, cell, id, k, enemies)
		return value
	}
}
