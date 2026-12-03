// @version:5.8
// file version: 9
import { MIN_LIFE_RATIO_FOR_BOOST } from "../../Brain/StrengthBoost.js"
import { addHitsExposure, boundExposure, feltExposure } from "./AllyGuard.js"
import { BULB_DEATH, LEEK_DEATH, deathChance, deathCost } from "./BookObjective.js"
import type { CareStats } from "../Context/ItemCare.js"
import type { Combo } from "./CombatBook.js"
import type { Shield } from "./BookDamage.js"
import { areaOffsets, countsEntity, infoOf, multipliedTargets } from "../Context/ShotPlan.js"
import { KILL_MARGIN } from "./TacticalScore.js"
import type { BeamEnv, DuelState, Plan, SimEnemy, SimState, Variant } from "./BeamTypes.js"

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
 * lancer qui soigne s'il la tue. Les PV de la cible ne remontent jamais au-dessus de ce qu'elle avait (`now` ≥ 0).
 */
interface Blow { readonly damage: number; readonly now: number; readonly before: number; readonly ticks: readonly number[] | null }

export function blowOf(enemy: SimEnemy, combo: Combo, net: number): Blow {
	const pending = enemy.poisoned
	const heal = combo.heal ?? 0
	if (combo.poison === undefined && pending === undefined && heal === 0) return { damage: Math.min(enemy.life, net), now: net, before: net, ticks: null }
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
	return { damage: Math.min(Math.max(0, enemy.life - credited), dealt), now, before: now + (ticks?.[0] ?? 0) + (pending?.[0] ?? 0), ticks }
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
 * Statistiques de mes soins, boucliers et protections d'allié du tour (`ItemCare.careAt`) : base + boosts actifs + boosts lancés CE tour par la
 * variante `variant` (ils partent avant les soins et boucliers) ; sagesse et agilité comme `wisdomOf` et `agilityOf`.
 */
export function careStatsOf(env: BeamEnv, state: SimState, variant: Variant): CareStats {
	let resistance = env.catalog.base.resistance
	for (const buff of state.buffs) if (buff.stat === "resistance") resistance += buff.value
	for (const buff of variant.buffs) if (buff.stat === "resistance") resistance += buff.value
	return { wisdom: wisdomOf(env, state, variant), resistance, science: env.catalog.base.science, agility: agilityOf(env, state, variant) }
}

/**
 * Vol de vie d'un coup (moteur `EffectDamage`) : dégâts DIRECTS infligés (plafonnés aux PV de la cible, jamais le poison) × sagesse
 * / 1000 ; moyenne, sans l'arrondi par coup. L'appelant le plafonne, avec mon soin, à mes PV manquants.
 */
export function stealOf(blow: Blow | null, enemy: SimEnemy | null | undefined, wisdom: number): number {
	return blow === null || enemy === null || enemy === undefined || !(wisdom > 0) ? 0 : Math.min(enemy.life, blow.now) * wisdom / 1000
}

/**
 * Soin de mes coups critiques (fiche 145, `CRITICAL_TO_HEAL` passif de mes armes, `BeamEnv.criticalHeal`) : chaque lancer du combo, à la
 * chance de critique `critical` (moteur `onCritical` : arme ou puce). 0 sans arme à ce passif. Plafond à mes PV manquants : à l'appelant.
 */
export function critHealOf(env: BeamEnv, combo: Combo | null | undefined, critical: number | undefined): number {
	const heal = env.criticalHeal
	return heal === undefined || combo === null || combo === undefined || !((critical ?? 0) > 0) ? 0 : heal * critical! * combo.items.length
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

export function nearestAlive(enemies: readonly SimEnemy[], cell: Cell): { enemy: SimEnemy; distance: number } | null {
	let best: { enemy: SimEnemy; distance: number } | null = null
	for (const enemy of enemies) {
		if (enemy.life <= 0) continue
		const distance = Math.abs(enemy.cell.x - cell.x) + Math.abs(enemy.cell.y - cell.y)
		if (best === null || distance < best.distance) best = { enemy, distance }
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
	/** Ennemis vivants. */
	readonly alive: number
	/** Identifiants des ennemis morts de l'état (PV <= 0) : leur part est retirée du danger des cases (`stateDanger`). */
	readonly dead: readonly number[]
	/** Invocations vivantes de chaque ennemi (identifiant → identifiants, les leurs comprises, `BeamEnv.summoners`) : elles meurent avec lui. */
	readonly summons: ReadonlyMap<number, readonly number[]>
	/** Duel appliqué à cet état (`env.duel`, sauf sous le seuil de PV des boosts). */
	readonly duel: DuelState | null
	/** Un ennemi vivant de l'état a des PV regagnés (`SimEnemy.regained`) ; faux : rien de plus n'est calculé pour eux. */
	readonly regaining: boolean
	/**
	 * Soigneurs (`BeamEnv.healers`) vivants et blessés dans l'état : ils se soignent après mon tour, leur part du danger des tours simulés
	 * est celle de leur plan à PT réduits (`stateDanger`). Un soigneur à PV pleins que mon tour blesse les rejoint (`hurtHealer`).
	 */
	readonly healing: readonly number[]
}

export const NO_DEAD: readonly number[] = []
const NO_SUMMONS: ReadonlyMap<number, readonly number[]> = new Map()

export function factsOf(env: BeamEnv, state: SimState): StateFacts {
	let absolute = 0
	let relative = 0
	for (const active of state.shields) { absolute += active.absolute; relative += active.relative }
	// Réduction d'effets ennemie prête à la phase de cet état (fiche 143) : mes boucliers y valent `debuff` en espérance.
	if (state.debuff !== undefined) { absolute *= state.debuff; relative *= state.debuff }
	let alive = 0
	let dead: number[] | null = null
	let summons: Map<number, number[]> | null = null
	let regaining = false
	let healing: number[] | null = null
	const summoners = env.summoners !== undefined && env.summoners.size > 0 ? env.summoners : null
	const healers = env.healers !== undefined && env.healers.size > 0 ? env.healers : null
	// Mon poison déjà posé qui le tue au début de son prochain tour (marge `KILL_MARGIN`, comme une mise à mort) : il ne joue plus, ses
	// invocations non plus (`Entity.die`) ; mort pour l'état (danger, victoire).
	let doomed: Set<number> | null = null
	for (const enemy of state.enemies) {
		const tick = enemy.poisoned?.[0]
		if (tick !== undefined && enemy.life > 0 && tick >= enemy.life * KILL_MARGIN) (doomed ??= new Set()).add(enemy.enemy.id)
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
			if (healers !== null) {
				const max = healers.get(enemy.enemy.id)
				if (max !== undefined && enemy.life < max) (healing ??= []).push(enemy.enemy.id)
			}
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
		duel: env.duel !== null && state.life / env.me.maxLife >= MIN_LIFE_RATIO_FOR_BOOST ? env.duel : null, regaining, healing: healing ?? NO_DEAD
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
 * seule équipe vit). Une invocation d'un vivant, ou d'invocateur inconnu, reste.
 */
export function wins(facts: StateFacts, a: SimEnemy, b?: SimEnemy): boolean {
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
	danger = withoutPart(env, danger, cell, id, k, facts.enemies, facts.healing)
	const summons = facts.summons.get(id)
	if (summons !== undefined) {
		for (const summon of summons) {
			if (summon !== before?.enemy.id && !prior?.includes(summon)) danger = withoutPart(env, danger, cell, summon, k, facts.enemies, facts.healing)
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

/**
 * `danger` sans la part de l'ennemi `enemyId` sur la case (`BeamEnv.partAt`), plancher 0 ; inchangé sans part. Ennemi de `healing` : sa
 * part déjà réduite par son soin (`healCut`) est seule retirée.
 */
export function withoutPart(
	env: BeamEnv, danger: number, cell: Cell, enemyId: number, k: number, enemies: readonly SimEnemy[], healing: readonly number[] = NO_DEAD
): number {
	let part = env.partAt === undefined ? 0 : env.partAt(cell, enemyId, k, enemies)
	if (part > 0 && healing.length > 0 && healing.includes(enemyId)) part -= healCut(env, cell, enemyId, k, enemies)
	return part > 0 ? Math.max(0, danger - part) : danger
}

/**
 * Borne sûre d'une déduction : mes boucliers retirés une fois du danger total de la case (la létalité la garde ; `shieldCredit` du repli gelé).
 * Même fonction pour les boucliers d'un allié (`AllyGuard.ts`, fiche 146).
 */
export { boundExposure }

/**
 * Danger exposé sous mes boucliers (`absolute`, `relative` % plafonné à 100). Moteur (`EffectDamage`) : chaque coup perd le relatif puis
 * l'absolu, plancher 0 ; le poison passe. Pour chaque ennemi de la case dont le plan retenu donne ses coups (`BeamEnv.partsAt`) et qui
 * n'est pas retiré (`removed` : morts de l'état, cibles tuées sans gagner, leurs invocations) : Σ coups × max(0, valeur × (1 − (relatif −
 * vulnérabilité) / 100) − (absolu − vulnérabilité absolue)) ; le reste du danger (coffres, coups inconnus) garde la borne d'une déduction.
 * Minorant : sous bouclier, l'ennemi peut préférer un autre plan à gros coups ; la létalité lit donc `boundExposure`. Null si aucun coup
 * n'est connu sur la case : la borne seule vaut alors. Soigneur de `paying` (il paie son soin, tours simulés : `healCut` a réduit sa part
 * dans `danger`) : sa part et ses coups sont ceux de son plan à PT réduits (`BeamEnv.healingAt`), pas ceux de la carte.
 */
export function shieldedExposure(
	env: BeamEnv, cell: Cell, k: number, enemies: readonly SimEnemy[], danger: number, removed: readonly number[], absolute: number,
	relative: number, paying: readonly number[] = NO_DEAD
): number | null {
	// Morts retirés : les parts des survivants relues sans leurs corps (`BeamEnv.freedAt`), sinon celles de la carte.
	const parts = (removed.length === 0 ? undefined : env.freedAt?.(cell, k, removed, enemies)?.parts) ?? env.partsAt?.(cell, k, enemies)
	if (parts === undefined || parts.length === 0) return null
	let known = 0
	let exposed = 0
	for (const part of parts) {
		if (removed.includes(part.enemyId)) continue
		// Même part que `healCut` : celle du plan à PT réduits quand elle est plus petite que celle de la carte.
		const paid = k > 0 && paying.length > 0 && env.healingAt !== undefined && paying.includes(part.enemyId)
			? env.healingAt(cell, part.enemyId, k, enemies) : null
		const reduced = paid !== null && paid.damage < part.damage ? paid : null
		const hits = reduced === null ? part.hits : reduced.hits
		if (hits === undefined) continue
		known += reduced === null ? part.damage : reduced.damage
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
 * survivants (`freedGain`) et, aux tours simulés, moins ce que le soin des soigneurs blessés leur prend (`facts.healing`, `healCut`) ; rien
 * de plus sans mort ni soigneur blessé.
 */
export function stateDanger(env: BeamEnv, facts: StateFacts, cell: Cell, k: number): number {
	const { enemies } = facts
	let danger = env.dangerAt(cell, k, enemies)
	for (const id of facts.dead) danger = withoutPart(env, danger, cell, id, k, enemies)
	// Leurs corps ne bouchent plus les chemins ni la vue des survivants (fiche 210).
	if (facts.dead.length > 0) danger += freedGain(env, cell, k, facts.dead, enemies)
	if (facts.healing.length > 0 && k > 0) for (const id of facts.healing) danger = Math.max(0, danger - healCut(env, cell, id, k, enemies))
	return danger
}

/**
 * Danger de la case que le soin de l'ennemi `id` lui retire au tour simulé `k` : sa part de la carte moins sa part quand il paie son soin
 * avant de tirer (`BeamEnv.healingAt`), plancher 0. Le soin simulé et ce retrait reposent sur la même hypothèse (`nextState` : il se
 * soigne, vivant et blessé après mon tour). 0 au tour réel (k = 0 : la carte du tour reste un majorant, il peut tirer de tous ses PT) ou
 * sans relecture. Limite mesurée (fiche 149, étape 4 non gardée) : la part du soigneur est aussi multipliée par sa fraction de perte apprise,
 * qui contient déjà ses tours de soin ; le danger réel au tour 2 vaut 1,6 fois le prévu face à un soigneur. Retirer ce retrait seul fait
 * perdre la mise à mort de la fiche 131 (la létalité lit l'exposition entière) : à reprendre avec la létalité.
 */
export function healCut(env: BeamEnv, cell: Cell, id: number, k: number, enemies: readonly SimEnemy[]): number {
	if (k === 0 || env.healingAt === undefined) return 0
	const healing = env.healingAt(cell, id, k, enemies)
	if (healing === null) return 0
	const part = env.partAt === undefined ? 0 : env.partAt(cell, id, k, enemies)
	return Math.max(0, part - healing.damage)
}

/**
 * Soigneur (`BeamEnv.healers`) à PV pleins dans l'état que mon tour laisse vivant et blessé (`left` PV quand il se soigne : vie moins
 * `blowOf.before`, mes dégâts directs et le 1er tick de mon poison, comme `nextState`) : il se soignera après mon tour comme ceux de
 * `StateFacts.healing`, sa part baisse (`healCut`). Faux au tour réel.
 */
export function hurtHealer(env: BeamEnv, facts: StateFacts, enemy: SimEnemy, left: number, k: number): boolean {
	if (k === 0 || env.healers === undefined) return false
	const max = env.healers.get(enemy.enemy.id)
	return max !== undefined && left > 0 && left < max && !facts.healing.includes(enemy.enemy.id)
}

/** Soigneurs à PV pleins que le plan blesse sans les tuer (`hurtHealer`) : sa cible, et celle de la suite. Même calcul que `stepOf`. */
export function hurtHealersOf(env: BeamEnv, facts: StateFacts, p: Plan): readonly number[] {
	if (env.healers === undefined || p.k === 0 || p.target === null) return NO_DEAD
	let ids: number[] | null = null
	if (hurtHealer(env, facts, p.target, p.target.life - blowOf(p.target, p.combo, p.net).before, p.k)) (ids ??= []).push(p.target.enemy.id)
	const follow = p.follow
	if (follow !== undefined && hurtHealer(env, facts, follow.target, follow.target.life - blowOf(follow.target, follow.combo, follow.net).before, p.k)) {
		(ids ??= []).push(follow.target.enemy.id)
	}
	return ids ?? NO_DEAD
}

/**
 * Soigneurs vivants et blessés après mon tour, d'après les PV `lives` (même rang que `enemies`) : ceux qui se soignent à la phase adverse
 * (tour d'un bulbe, case d'invocation). Aucun au tour réel.
 */
export function healingAfter(env: BeamEnv, enemies: readonly SimEnemy[], lives: readonly number[], k: number): readonly number[] {
	const healers = env.healers
	if (k === 0 || healers === undefined) return NO_DEAD
	let ids: number[] | null = null
	for (let i = 0; i < enemies.length; i++) {
		const max = healers.get(enemies[i]!.enemy.id)
		if (max !== undefined && lives[i]! > 0 && lives[i]! < max) (ids ??= []).push(enemies[i]!.enemy.id)
	}
	return ids ?? NO_DEAD
}

/**
 * Cibles tuées SANS gagner : mise à mort sûre (marge `KILL_MARGIN`, la même que pour la victoire) de la cible quand elle n'est pas le
 * dernier vivant, et de la cible de la suite (`Plan.follow`), avec leurs invocations. Rend leurs identifiants (leur part du danger de ma
 * case finale est retirée : un mort ne frappe plus) ; aucun si le tour gagne (`wins`) ou ne tue personne. Même règle que `stepOf`.
 */
export function finishedOf(p: Plan, facts: StateFacts): readonly number[] {
	if (p.target === null) return NO_DEAD
	// Mort avant de jouer (`blowOf.before`) : direct et 1er tick de poison.
	const sure = blowOf(p.target, p.combo, p.net).before >= p.target.life * KILL_MARGIN
	const follow = p.follow
	const followSure = follow !== undefined && blowOf(follow.target, follow.combo, follow.net).before >= follow.target.life * KILL_MARGIN
	if (sure && (follow === undefined ? wins(facts, p.target) : followSure && wins(facts, p.target, follow.target))) return NO_DEAD
	const ids: number[] = []
	const fall = (enemy: SimEnemy): void => {
		for (const id of [enemy.enemy.id, ...facts.summons.get(enemy.enemy.id) ?? NO_DEAD]) if (!ids.includes(id)) ids.push(id)
	}
	if (sure) fall(p.target)
	if (followSure) fall(follow!.target)
	return ids.length === 0 ? NO_DEAD : ids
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
 * Chance de mourir sur une case mortelle de rapport `ratio` (borne de l'exposition / mes PV de fin de tour, sans l'acceptation du duel ;
 * infini : mes tirs me tuent), courbe mesurée du poireau ou du bulbe (`BeamEnv.death`, fiche 150, `deathChance`).
 */
export function chanceOf(env: BeamEnv, ratio: number): number {
	return deathChance(ratio, env.death === undefined ? LEEK_DEATH : BULB_DEATH)
}

/**
 * Coût de mort d'une étape mortelle depuis `state`, `excess` : ce que l'exposition dépasse ma limite létale ; `chance` : celle d'y mourir
 * (`chanceOf`). Sans prix de ma vie (un poireau) : `deathCost` à chaque tour mortel. Ma vie a un prix (un bulbe, `BeamEnv.death`, fiche 132) :
 * compté au premier tour mortel de l'enchaînement, rien aux suivants (`SimState.alive` posé : ils sont déjà pesés par la chance d'être encore en vie).
 */
export function deathOf(env: BeamEnv, state: SimState, excess: number, chance: number): number {
	return env.death === undefined ? deathCost(env.objective, excess, chance)
		: state.alive === undefined ? deathCost(env.objective, excess, chance, env.death) : 0
}

/** Boucliers de l'ennemi à mon tour simulé `k` (`BeamEnv.shieldAt` ; absente : lus sur l'entité, la même valeur à tous les tours). */
export function enemyShieldAt(env: BeamEnv, enemy: Entity, k: number): Shield {
	return env.shieldAt === undefined ? { relative: enemy.relativeShield || 0, absolute: enemy.absoluteShield || 0 } : env.shieldAt(enemy, k)
}

/**
 * La cible `enemy` de l'état `state` au tour simulé `k` vue par la table (`Shield`) : ses boucliers de ce tour (`enemyShieldAt`, fiche 118) ;
 * si le livre distingue les sortes de cible, invocation ou non (`CombatBook.summonItems`) ; si un item du livre est multiplié par le nombre de
 * cibles, ce nombre pour chacun (`countsOf`).
 */
export function targetOf(env: BeamEnv, state: SimState, enemy: SimEnemy, k: number): Shield {
	const book = env.catalog.book
	let shield: Shield = enemyShieldAt(env, enemy.enemy, k)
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
 * ne frappent plus ; null : aucun mort), moins ce que leur soin prend aux soigneurs `healing` (`healingAfter`, `healCut`).
 */
export function dangerWithout(
	env: BeamEnv, k: number, enemies: readonly SimEnemy[], gone: readonly number[] | null, healing: readonly number[] = NO_DEAD
): (cell: Cell) => number {
	return gone === null && healing.length === 0 ? (cell) => env.dangerAt(cell, k, enemies) : (cell) => {
		let value = env.dangerAt(cell, k, enemies)
		for (const id of gone ?? NO_DEAD) value = withoutPart(env, value, cell, id, k, enemies)
		for (const id of healing) value = Math.max(0, value - healCut(env, cell, id, k, enemies))
		return value
	}
}
