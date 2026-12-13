// @version:5.8
// file version: 26
import type { ShotHit } from "../Context/ShotPlan.js"
import type { EnemyPart, ThreatMap } from "../Context/ThreatMap.js"
import type { Shield } from "./BookDamage.js"

/**
 * Hypothèses sur l'adversaire aux tours SIMULÉS (le tour 1 lit la carte de danger du jeu). Isolées ici : remplacer
 * `EnemyMover`, `nearestKnownOf`, `followedDangerOf` ou `shieldAt` change l'hypothèse sans toucher au faisceau.
 */

/**
 * Effet lu au tour réel sur un ennemi qui change ses boucliers (moteur `stats.setStat` : bouclier, brut ou non, positif ; vulnérabilité,
 * négative) : sa part de `relativeShield` et d'`absoluteShield`, ses tours restants (-1 : permanent), l'item qui l'a posé (identifiant ;
 * null : inconnu) et son type d'effet (un lancer ne remplace qu'un effet du même type et du même item, `Effect.createEffect`).
 */
export interface ShieldEffect {
	readonly type: number
	readonly relative: number
	readonly absolute: number
	readonly turns: number
	readonly item: number | null
	/** Modificateur `IRREDUCTIBLE` : une réduction d'effets (`DEBUFF`) ne le touche pas (fiche 152). */
	readonly irreducible?: true
	/** Lanceur, quand ce n'est pas lui (identifiant) : l'effet tombe à sa mort (fiche 160, `shieldAt`). */
	readonly caster?: number
}

/**
 * Effet de bouclier qu'un lancer pose sur l'ennemi (une feature) : type d'effet, valeur espérée (jet, arrondi du moteur et critique
 * du lanceur compris), durée en tours (-1 : permanent), cumulable (`STACKABLE` : il s'ajoute à celui de la même puce au lieu de le remplacer).
 */
export interface ShieldPart {
	readonly type: number
	readonly relative: number
	readonly absolute: number
	readonly turns: number
	readonly stacks: boolean
}

/**
 * Puce de bouclier qui protège l'ennemi, relancée dès qu'elle est prête (hypothèse « relance dès que possible », combat 55082504) :
 * `ready`, premier tour de son lanceur où elle l'est (1 : son prochain tour, avant mon tour simulé 2 ; recharge lue ≤ 1) ; `every`, tours
 * entre deux lancers (recharge de base ; Infinity : une fois par combat) ; `locked` (`NOT_REPLACEABLE`) : pas posée tant qu'un effet de
 * la puce est sur lui (`Attack.applyOnCell`), relancée au premier tour où il est tombé.
 */
export interface ShieldCast {
	readonly item: number
	readonly ready: number
	readonly every: number
	readonly locked: boolean
	readonly parts: readonly ShieldPart[]
	/** Lanceur, quand ce n'est pas lui (son bulbe) : plus de relance après sa mort (fiche 160). */
	readonly caster?: number
}

/** Boucliers d'un ennemi lus au tour réel (`BookShieldReading.shieldReadingOf`, une fois par recherche) : valeurs en direct, effets, relances. */
export interface ShieldReading {
	readonly relative: number
	readonly absolute: number
	readonly effects: readonly ShieldEffect[]
	readonly casts: readonly ShieldCast[]
}

/** Effet en cours dans `shieldAt` : il vaut à mon tour m tant que m < `end` ; `read` : lu au tour réel (sa part est dans la valeur lue). */
interface LiveShield { readonly type: number; readonly relative: number; readonly absolute: number; readonly end: number; readonly item: number | null; readonly read: boolean }

/**
 * Boucliers de l'ennemi à mon tour simulé `k` (fiche 118), sans appel au jeu. k = 0 : la valeur lue. Ensuite, la valeur lue moins les
 * effets lus tombés ou remplacés, plus ceux des relances encore actifs. Moteur : un effet perd un tour au début du tour de son lanceur et
 * tombe à 0 (`Entity.startTurn`), tout lanceur joue une fois entre deux de mes tours : un effet lu avec `turns` tours restants vaut encore
 * à mon tour k si turns > k (-1 : toujours). Relance (`ShieldCast`) au tour adverse j (entre mes tours j − 1 et j) : un effet de durée T
 * y vaut à mes tours j à j + T − 1 ; non cumulable, il remplace le premier effet du même type et de la même puce (`Effect.createEffect`).
 * Un bouclier que les effets lus n'expliquent pas reste compté. Réduction d'effets lancée au tour joué (`released`, fiche 152) : chaque effet
 * lu réductible (tous si `total`) garde (1 − réduction) de sa valeur dès le tour 0 ; les relances posent leur valeur entière. Lanceurs morts dans
 * l'état (`gone`, fiche 160, moteur `Entity.die`) : leurs effets lus tombent dès le tour `k` lu, irréductibles compris, et leurs relances n'ont pas lieu.
 */
export function shieldAt(
	reading: ShieldReading, k: number, released?: { readonly reduction: number; readonly total: boolean }, gone?: readonly number[]
): Shield {
	let relative = reading.relative
	let absolute = reading.absolute
	const off = (effect: { readonly caster?: number }): boolean => gone !== undefined && effect.caster !== undefined && gone.includes(effect.caster)
	const cut = (effect: ShieldEffect): number =>
		off(effect) ? 1 : released === undefined || (effect.irreducible === true && !released.total) ? 0 : released.reduction
	if (released !== undefined || gone !== undefined) {
		for (const effect of reading.effects) { relative -= cut(effect) * effect.relative; absolute -= cut(effect) * effect.absolute }
	}
	if (k <= 0 || (reading.effects.length === 0 && reading.casts.length === 0)) return { relative, absolute }
	const live: LiveShield[] = []
	for (const effect of reading.effects) {
		if (off(effect)) continue
		const keep = 1 - cut(effect)
		live.push({
			type: effect.type, relative: effect.relative * keep, absolute: effect.absolute * keep, end: effect.turns < 0 ? Infinity : effect.turns, item: effect.item,
			read: true
		})
	}
	const removed: LiveShield[] = []
	const next = reading.casts.map((cast) => cast.ready)
	for (let j = 1; j <= k; j++) {
		reading.casts.forEach((cast, s) => {
			if (next[s]! > j || off(cast)) return
			// Un effet qui tombe au tour j est parti avant le lancer (hypothèse : son lanceur joue avant ; c'est lui-même pour ses puces).
			if (cast.locked && live.some((effect) => effect.item === cast.item && effect.end > j)) return
			for (const part of cast.parts) {
				if (!part.stacks) {
					const at = live.findIndex((effect) => effect.item === cast.item && effect.type === part.type)
					if (at >= 0) removed.push(...live.splice(at, 1))
				}
				live.push({ type: part.type, relative: part.relative, absolute: part.absolute, end: part.turns < 0 ? Infinity : j + part.turns, item: cast.item, read: false })
			}
			next[s] = j + cast.every
		})
	}
	for (const effect of removed) if (effect.read) { relative -= effect.relative; absolute -= effect.absolute }
	for (const effect of live) {
		if (effect.read && effect.end <= k) { relative -= effect.relative; absolute -= effect.absolute }
		else if (!effect.read && effect.end > k) { relative += effect.relative; absolute += effect.absolute }
	}
	return { relative, absolute }
}

/** Position de l'ennemi après son tour, sachant que je finis le mien sur `me`. */
export type EnemyMover = (enemy: { cell: Cell; mp: number; id?: number }, me: Cell) => Cell

/** Hypothèse « il reste là ». */
export const stayStill: EnemyMover = (enemy) => enemy.cell

/**
 * Il avance vers moi de ses PM, un pas à la fois sur l'axe de plus grand écart (puis l'autre), sans entrer dans un obstacle ni une case
 * occupée, et s'arrête au contact. Hypothèse d'un ennemi sans tour observé (`moverByAdvance`) et sans modèle d'ennemi (tests). Mêmes pas
 * pour les cases candidates du bulbe simulé (`BookSummon.ts`, vers sa cible ou vers moi), avec un cache de cases (`cellAt`).
 */
export const advanceTowardMe: EnemyMover = (enemy, me) => advanceToward(enemy, me, (x, y) => Field.cellFromXY(x, y))

export function advanceToward(enemy: { cell: Cell; mp: number }, me: Cell, cellAt: (x: number, y: number) => Cell | null): Cell {
	let cell = enemy.cell
	for (let step = 0; step < enemy.mp; step++) {
		const dx = me.x - cell.x
		const dy = me.y - cell.y
		if (Math.abs(dx) + Math.abs(dy) <= 1) break
		const axes: Array<[number, number]> = Math.abs(dx) >= Math.abs(dy)
			? [[Math.sign(dx), 0], [0, Math.sign(dy)]] : [[0, Math.sign(dy)], [Math.sign(dx), 0]]
		let moved = false
		for (const [sx, sy] of axes) {
			if (sx === 0 && sy === 0) continue
			const next = cellAt(cell.x + sx, cell.y + sy)
			if (next !== null && !next.obstacle && next.entity === null) { cell = next; moved = true; break }
		}
		if (!moved) break
	}
	return cell
}

/**
 * PM dont l'ennemi avance vers moi à chaque tour simulé (fiche 214) : son avance nette moyenne observée (`EnemyStanceReport.advance`,
 * `ADVANCE_WINDOW` derniers tours) arrondie à la case, entre 0 et ses PM ; tous ses PM sans tour observé. Un ennemi qui s'est éloigné
 * reste sur sa case : sur l'archive, simuler son recul (ancienne règle d'un ennemi `defensive` qui vient de fuir) se trompait de
 * 4,7 cases en moyenne sur sa distance au tour suivant, contre 2,1 (304 tours ; ensuite il s'approche 40 fois sur 100).
 */
export function advanceSteps(advance: number | null, mp: number): number {
	return advance === null ? mp : Math.min(mp, Math.max(0, Math.round(advance)))
}

/**
 * Hypothèse des tours simulés : chaque ennemi avance vers moi de `advanceSteps` (mêmes pas que `advanceTowardMe`). Un ennemi qui alterne
 * approche et recul n'est plus simulé en marche de tous ses PM après chaque approche (contact fantôme, combats de J4 : 35 % des tirs
 * prévus aux tours 2 et 3 sans dégât réel) ; un ennemi qui tient sa distance reste là (combat 55039476, tours 9 à 64) ; un soigneur
 * immobile n'est pas imaginé en fuite (combat 55082502).
 */
export function moverByAdvance(advanceOf: (enemyId: number) => number | null): EnemyMover {
	return (enemy, me) => enemy.id === undefined ? advanceTowardMe(enemy, me)
		: advanceToward({ cell: enemy.cell, mp: advanceSteps(advanceOf(enemy.id), enemy.mp) }, me, (x, y) => Field.cellFromXY(x, y))
}

/**
 * Monde « il garde sa distance » (fiche 217) : case de l'ennemi `enemy` (sa case pendant mon tour, ses PM) après son tour quand mon tour le
 * presse (parti de `from`, je finis sur `me`, plus près de lui). Il recule de ma case finale des cases dont je me suis approché, au plus ses
 * PM : il retrouve sa distance. Mesuré sur l'archive (780 reculs de poireaux pressés vus par Kassbi) : erreur sur sa distance après son tour
 * 1,27 case, contre 1,56 en reculant de tous ses PM et 1,42 en sortant de ma portée (mes PM + portée max ; 8,7 % seulement en sortent).
 * Un pas à la fois sur l'axe de plus grand écart, puis l'autre (à écart nul sur un axe, d'un côté puis de l'autre), sans entrer dans un
 * obstacle ni une case occupée ; il s'arrête s'il ne peut plus s'éloigner.
 */
export function keptCellOf(enemy: { cell: Cell; mp: number }, from: Cell, me: Cell, cellAt: (x: number, y: number) => Cell | null): Cell {
	let cell = enemy.cell
	const steps = Math.min(enemy.mp, Math.abs(from.x - cell.x) + Math.abs(from.y - cell.y) - Math.abs(me.x - cell.x) - Math.abs(me.y - cell.y))
	for (let step = 0; step < steps; step++) {
		const dx = cell.x - me.x
		const dy = cell.y - me.y
		const across = (sign: number, horizontal: boolean): Array<[number, number]> =>
			sign !== 0 ? [horizontal ? [sign, 0] : [0, sign]] : horizontal ? [[1, 0], [-1, 0]] : [[0, 1], [0, -1]]
		const moves = Math.abs(dx) >= Math.abs(dy)
			? [...across(Math.sign(dx), true), ...across(Math.sign(dy), false)] : [...across(Math.sign(dy), false), ...across(Math.sign(dx), true)]
		let moved = false
		for (const [sx, sy] of moves) {
			const next = cellAt(cell.x + sx, cell.y + sy)
			if (next !== null && !next.obstacle && next.entity === null) { cell = next; moved = true; break }
		}
		if (!moved) break
	}
	return cell
}

/**
 * Case de la carte du tour 1 (ou de la zone du boost de PM) : son danger sans coffre et la part de chaque ennemi. `x` et `y` : les
 * coordonnées de `cell`, lues une fois à la construction (`cell.x` est un accesseur facturé à chaque lecture). Aux tours simulés, une
 * entrée suivie (`followedDangerOf`) remplace la part des ennemis déplacés (`followed`) par leur capacité depuis leur case simulée.
 */
export interface KnownDanger {
	readonly cell: Cell
	readonly x: number
	readonly y: number
	readonly danger: number
	/**
	 * Parts par ennemi (`ThreatMap.breakdownAt` : dégâts > 0 seulement), avec les ticks de poison de son plan qui tombent après mon
	 * prochain tour (`EnemyThreat.later`) et les coups de son plan (`EnemyThreat.hits`) ; absentes : aucune part connue.
	 */
	readonly parts?: readonly EnemyPart[]
	/** Carte d'où viennent les parts : relue sans des corps, à PM réduits ou depuis sa case simulée ; absente : pas de relecture. */
	readonly source?: ThreatMap
	/** Entrée suivie : ennemis dont la part est leur capacité depuis leur case simulée (`ThreatMap.reachOf`) ; absente : parts de la carte. */
	readonly followed?: readonly number[]
	/** Entrée suivie : la case connue d'où viennent les autres parts (relue sans des corps, `followedFreedOf`). */
	readonly known?: KnownDanger
}

/** Ennemi vivant que l'état simulé a déplacé (case ≠ sa case du tour réel) : son identifiant et sa case simulée. */
export interface MovedEnemy { readonly id: number; readonly x: number; readonly y: number }

/**
 * Hypothèse des tours simulés (fiche 114) : danger de la case (`x`, `y`) quand des ennemis ont bougé dans l'état simulé. Un ennemi déplacé
 * la menace par sa capacité à la distance de sa case simulée (`ThreatMap.reachOf` de la carte de `entry` : tous ses items à portée
 * touchent depuis une case à ses PM ; majorant, ni obstacle ni ligne de vue), au lieu de sa part de la case connue ; les autres gardent
 * leur part de la case connue `entry`, ligne de vue comprise. Sans capacité lisible (carte faite à la main), sa part de la carte reste.
 * Rend `entry` si aucune part ne change de source.
 */
export function followedDangerOf(entry: KnownDanger | null, moved: readonly MovedEnemy[], x: number, y: number): KnownDanger | null {
	const source = entry?.source
	if (entry === null || source === undefined) return entry
	let parts: EnemyPart[] | null = null
	let followed: number[] | null = null
	let danger = entry.danger
	for (const enemy of moved) {
		const reach = source.reachOf(enemy.id)
		if (reach === null) continue
		const kept: EnemyPart[] = []
		for (const part of parts ?? entry.parts ?? NO_PARTS) {
			if (part.enemyId === enemy.id) danger -= part.damage
			else kept.push(part)
		}
		const part = reach(Math.abs(x - enemy.x) + Math.abs(y - enemy.y))
		if (part !== null) { kept.push(part); danger += part.damage }
		parts = kept
		if (followed === null) followed = []
		followed.push(enemy.id)
	}
	if (parts === null || followed === null) return entry
	return { cell: entry.cell, x: entry.x, y: entry.y, danger: Math.max(0, danger), parts, source, followed, known: entry }
}

/**
 * Ennemi entravé pendant une phase adverse (fiche 143, `BeamShackle.ts`) : sa case dans l'état (`x`, `y`), ses caractéristiques ôtées (`Weakening`
 * de `BeamShackle.ts` : PM et PT entiers), sa force et sa magie au tour réel (facteurs des coups relus).
 */
export interface WeakEnemy {
	readonly id: number
	readonly x: number
	readonly y: number
	readonly mp: number
	readonly tp: number
	readonly strength: number
	readonly magic: number
	/** Amputé (Sabre luisant) : son plan relu sans ses armes, ses puces seules (`ThreatMap.withFewerTp`). */
	readonly unarmed: boolean
	readonly stats: { readonly strength: number; readonly magic: number }
}

/** Facteur d'un coup à `stat` quand elle perd `less` (moteur : × (1 + max(0, stat) / 100)) ; 1 sans perte. */
function lessFactor(stat: number, less: number): number {
	if (!(less > 0)) return 1
	const base = 1 + Math.max(0, Number.isFinite(stat) ? stat : 0) / 100
	return (1 + Math.max(0, (Number.isFinite(stat) ? stat : 0) - less) / 100) / base
}

/**
 * Part `part` d'un ennemi entravé (`WeakEnemy`) sur la case connue `entry` (hypothèse des tours simulés, fiche 143 : il joue la phase avec ses
 * caractéristiques réduites). PM : ennemi déplacé (`followed`), sa capacité à PM réduits depuis sa case simulée (`reachOf`) ; sinon sa part de la
 * carte relue sur ses seules cases de tir à PM réduits (`withFewerMp`). PT : son plan relu à PT réduits (`withFewerTp`, mêmes items qui touchent) ;
 * amputé (`unarmed`), relu de même sans ses armes (ses puces seules).
 * Force et magie : coups du plan × (1 + (stat − perte) / 100) / (1 + stat / 100) (dégâts × force, poison × magie, `meanDamage`) ; même plan :
 * minorant du danger (à force réduite, un plan de poison pourrait faire mieux). Null : il ne fait plus de dégâts ; `part` : rien ne change.
 */
export function weakenedPartOf(entry: KnownDanger, part: EnemyPart, enemy: WeakEnemy, followed: boolean, x: number, y: number): EnemyPart | null {
	const source = entry.source
	if (source === undefined) return part
	let read: EnemyPart | null = part
	if (enemy.mp > 0) {
		if (followed) {
			const reach = source.reachOf(enemy.id)
			if (reach !== null) read = reach(Math.abs(x - enemy.x) + Math.abs(y - enemy.y), enemy.mp)
		} else {
			const fewer = source.withFewerMp(entry.cell, enemy.id, enemy.mp)
			if (fewer !== undefined) read = fewer
		}
	}
	if (read !== null && (enemy.tp > 0 || enemy.unarmed)) {
		const plan = source.withFewerTp(read, enemy.tp, enemy.unarmed)
		if (plan !== null) {
			const { hits: _hits, later: _later, ...rest } = read
			read = plan.damage > 0 ? {
				...rest, damage: plan.damage, weapon: plan.weapon, weaponShots: plan.weaponShots, chips: plan.chips,
				...(plan.hits === undefined ? {} : { hits: plan.hits }), ...(plan.later === undefined ? {} : { later: plan.later })
			} : null
		}
	}
	if (read !== null && (enemy.strength > 0 || enemy.magic > 0)) {
		const strength = lessFactor(enemy.stats.strength, enemy.strength)
		const magic = lessFactor(enemy.stats.magic, enemy.magic)
		const hits = read.hits
		let damage = read.damage * strength
		let scaled: ShotHit[] | undefined
		if (hits !== undefined) {
			damage = read.damage
			scaled = hits.map((hit) => {
				const factor = hit.shielded ? strength : magic
				damage -= hit.count * hit.amount * (1 - factor)
				return factor === 1 ? hit : { ...hit, amount: hit.amount * factor }
			})
		}
		const later = read.later === undefined || magic === 1 ? read.later : read.later.map((tick) => tick * magic)
		const { hits: _hits, later: _later, ...rest } = read
		read = { ...rest, damage: Math.max(0, damage), ...(scaled === undefined ? {} : { hits: scaled }), ...(later === undefined ? {} : { later }) }
	}
	return read
}

/**
 * Entrée de la case (`x`, `y`) pendant une phase où des ennemis sont entravés (fiche 143) : la part de chacun relue (`weakenedPartOf`), le danger
 * refait. Ils rejoignent les ennemis suivis (`followed` : leur part relue reste celle de l'entrée, relecture sans les corps comprise,
 * `followedFreedOf`). Rend `entry` si aucune part ne change.
 */
export function weakenedDangerOf(entry: KnownDanger | null, weak: readonly WeakEnemy[], x: number, y: number): KnownDanger | null {
	if (entry === null || entry.source === undefined || entry.parts === undefined) return entry
	let parts: EnemyPart[] | null = null
	let danger = entry.danger
	const followed = [...entry.followed ?? []]
	for (const enemy of weak) {
		const list: readonly EnemyPart[] = parts ?? entry.parts
		const at = list.findIndex((part) => part.enemyId === enemy.id)
		if (at < 0) continue
		const part = list[at]!
		const read = weakenedPartOf(entry, part, enemy, followed.includes(enemy.id), x, y)
		if (read === part) continue
		parts = [...list]
		if (read === null) parts.splice(at, 1)
		else parts[at] = read
		danger += (read?.damage ?? 0) - part.damage
		if (!followed.includes(enemy.id)) followed.push(enemy.id)
	}
	if (parts === null) return entry
	return { cell: entry.cell, x: entry.x, y: entry.y, danger: Math.max(0, danger), parts, source: entry.source, followed, known: entry.known ?? entry }
}

/** Part relue sans des corps (`BeamTypes.FreedParts`) : dégâts, coups et poison à venir. */
type FreedPart = { readonly enemyId: number; readonly damage: number; readonly hits?: readonly ShotHit[]; readonly later?: readonly number[] }

/**
 * Parts d'une entrée suivie quand les corps de `gone` ne bouchent plus rien (`BeamEnv.freedAt`), d'après celles de sa case connue
 * (`freed`, relue sans eux) : un ennemi déplacé garde sa capacité (elle ignore déjà chemins et vue), les autres prennent leur part relue ;
 * gain : celui des seuls ennemis non déplacés. Null si la case connue ne change pas.
 */
export function followedFreedOf(
	entry: KnownDanger, freed: { readonly parts: readonly FreedPart[] } | null, gone: readonly number[]
): { gain: number; parts: FreedPart[] } | null {
	const followed = entry.followed
	if (freed === null || followed === undefined) return null
	let gain = 0
	const parts: FreedPart[] = []
	for (const part of freed.parts) if (!followed.includes(part.enemyId)) { parts.push(part); gain += part.damage }
	for (const part of entry.known?.parts ?? NO_PARTS) if (!followed.includes(part.enemyId) && !gone.includes(part.enemyId)) gain -= part.damage
	for (const part of entry.parts ?? NO_PARTS) if (followed.includes(part.enemyId) && !gone.includes(part.enemyId)) parts.push(part)
	return { gain: Math.max(0, gain), parts }
}

/**
 * Case connue qui donne le danger d'une case : elle-même si elle est sur la carte du tour 1, sinon la case connue la plus proche
 * (Manhattan, la première à égalité) ; null sans case connue. Hypothèse simple : la menace dépend surtout de la distance aux
 * ennemis, pas de la case exacte. L'entrée est mémoïsée par case : danger et parts par ennemi se lisent sur la même. `known` et le
 * mémo sont indexés par `cell.id` ; les coordonnées d'une case inconnue sont lues une fois, celles des cases connues dans l'entrée.
 * Recherche (fiche 163) : anneaux de distance croissante autour de la case dans un index des cases connues par coordonnées (leur rang dans
 * `known`, bâti à la première case inconnue, refait si `known` a grandi) ; le premier anneau qui touche une case connue donne la plus proche,
 * la première à égalité (plus petit rang). Aucune case connue n'est plus près que la distance de la case à la première case connue moins
 * le rayon des cases connues autour d'elle : le premier anneau lu est là. Au-delà de `known.size` cases d'anneau lues, toutes les cases
 * connues sont parcourues, comme avant. Même entrée ; les cases simulées au-delà de ma zone en lisaient toutes (lecture des sorties, 158).
 */
export function nearestKnownOf(known: ReadonlyMap<number, KnownDanger>): (cell: Cell) => KnownDanger | null {
	const memo = new Map<number, KnownDanger | null>()
	let entries: KnownDanger[] = []
	const ranks = new Map<number, number>()
	let cx = 0
	let cy = 0
	let radius = 0
	const index = (): void => {
		entries = [...known.values()]
		ranks.clear()
		radius = 0
		entries.forEach((entry, rank) => {
			const x = entry.x
			const y = entry.y
			if (rank === 0) { cx = x; cy = y }
			const at = x * 4096 + y
			if (!ranks.has(at)) ranks.set(at, rank)
			radius = Math.max(radius, Math.abs(x - cx) + Math.abs(y - cy))
		})
	}
	// Plus petit rang entre `found` et celui de la case connue en (x, y).
	const rankAt = (x: number, y: number, found: number): number => {
		const rank = ranks.get(x * 4096 + y)
		return rank !== undefined && rank < found ? rank : found
	}
	const nearestOf = (x: number, y: number): KnownDanger | null => {
		const count = entries.length
		let found = count
		let read = 0
		for (let d = Math.max(0, Math.abs(x - cx) + Math.abs(y - cy) - radius); read <= count; d++) {
			if (d === 0) { found = rankAt(x, y, found); read++ }
			for (let i = 0; i < d; i++) {
				found = rankAt(x + i, y + d - i, found)
				found = rankAt(x + d - i, y - i, found)
				found = rankAt(x - i, y - d + i, found)
				found = rankAt(x - d + i, y + i, found)
			}
			read += 4 * d
			if (found < count) return entries[found]!
		}
		let best = Infinity
		let nearest: KnownDanger | null = null
		for (const entry of entries) {
			const distance = Math.abs(entry.x - x) + Math.abs(entry.y - y)
			if (distance < best) { best = distance; nearest = entry }
		}
		return nearest
	}
	return (cell) => {
		const key = cell.id
		const direct = known.get(key)
		if (direct !== undefined) return direct
		let nearest = memo.get(key)
		if (nearest === undefined) {
			if (entries.length !== known.size) index()
			nearest = nearestOf(cell.x, cell.y)
			memo.set(key, nearest)
		}
		return nearest
	}
}

/** Part de l'ennemi `enemyId` dans le danger de cette case connue ; 0 sans case ou sans part. */
export function partOf(entry: KnownDanger | null, enemyId: number): number {
	if (entry === null || entry.parts === undefined) return 0
	for (const part of entry.parts) if (part.enemyId === enemyId) return part.damage
	return 0
}

const NO_PARTS: NonNullable<KnownDanger["parts"]> = []

/** Parts par ennemi de cette case connue (coups des plans compris) ; vide sans case ou sans part. */
export function partsOf(entry: KnownDanger | null): NonNullable<KnownDanger["parts"]> {
	return entry === null || entry.parts === undefined ? NO_PARTS : entry.parts
}

const NO_POISON: ReadonlyArray<{ readonly enemyId: number; readonly later: readonly number[] }> = []

/** Ticks de poison à venir de chaque ennemi sur cette case connue (parts avec `later`) ; vide sans case ou sans poison. */
export function poisonOf(entry: KnownDanger | null): ReadonlyArray<{ readonly enemyId: number; readonly later: readonly number[] }> {
	if (entry === null || entry.parts === undefined) return NO_POISON
	let found: Array<{ readonly enemyId: number; readonly later: readonly number[] }> | null = null
	for (const part of entry.parts) if (part.later !== undefined && part.later.length > 0) (found ??= []).push({ enemyId: part.enemyId, later: part.later })
	return found ?? NO_POISON
}
