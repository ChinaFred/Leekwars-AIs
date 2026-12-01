// @version:5.8
// file version: 21
import { isCellInLaunchPattern } from "../Context/LaunchPattern.js"
import {
	MODIFIER_MULTIPLIED_BY_TARGETS, MODIFIER_NOT_REPLACEABLE, MODIFIER_ON_CASTER, MODIFIER_STACKABLE, STEP_ABSOLUTE, STEP_HIT, STEP_RELATIVE, ShotItem,
	areaFactor, areaOffsets, chipUsesOf, featureStacks, isLifeDamageType, isStrengthBoostType, maxUsesOf, reachesAlly, reachesTarget, selfHitRadius,
	vulnerabilityKind
} from "../Context/ShotPlan.js"

/**
 * Table de combos précalculée (« CombatBook ») : au lieu de chercher les meilleurs tirs à chaque case et à chaque
 * tour, on la construit une fois par état de statistiques et on la lit par index. Aucun appel natif ici : la
 * géométrie (distance de Manhattan, ligne de vue, alignement) est fournie par l'appelant.
 *
 * Dégâts moyens sans critique ni plafond par PV (l'appelant plafonne). Le classement des combos se fait sur les dégâts NETS
 * des boucliers de la cible (`Shield`, une table par couple de boucliers) : relatif puis absolu par feature avec plancher
 * à 0, comme `netDamage`. `Combo.raw` garde les dégâts bruts par statistique, `Combo.total` les nets (valeur de classement).
 */

export type ScaleStat = "strength" | "magic" | "fixed"

/**
 * La cible d'une table : boucliers relatif en % (au plus 100) et absolu en points, appliqués par feature (négatifs : la cible est
 * vulnérable) ; `summoned` : une invocation (cibles des features, `reachesTarget` : table des items contre les invocations,
 * `CombatBook.summonItems`) ; `counts` : nombre de cibles de la zone de chaque item multiplié (`BookItem.multiplied`, par indice ; absent : 1).
 */
export interface Shield {
	readonly relative: number
	readonly absolute: number
	readonly summoned?: boolean
	readonly counts?: readonly number[]
	/**
	 * Items (bits dans `book.items`) dont la vulnérabilité NON cumulable, posée à mon tour précédent, est encore sur la cible (déjà comptée
	 * dans `relative` et `absolute`) : un nouveau lancer la remplace sans l'augmenter (`Effect.createEffect`). Absent : aucun.
	 */
	readonly posedItems?: number
}
export const NO_SHIELD: Shield = { relative: 0, absolute: 0 }

/**
 * Statistiques du tireur lues par la table. `critical` : chance de critique (agilité / 1000, plafonnée à 1, `criticalChanceOf`) ; absente :
 * 0. Moteur (`EffectDamage`, `EffectPoison`) : le critique multiplie le coup par 1,3 AVANT les boucliers de la cible.
 */
export interface Stats {
	readonly strength: number
	readonly magic: number
	readonly critical?: number
	/** Mes PV : dégâts selon mes PV (`BookItem.life`, `EffectLifeDamage`) ; absents : 0. Lus par la table seulement si un item en a. */
	readonly life?: number
}

export interface DamageByStat { readonly strength: number; readonly magic: number; readonly fixed: number }

/**
 * Bonus de force qu'un tir d'arme pose sur son lanceur (features de force « sur le lanceur », `bookItemOf`). Moteur (`Attack.applyOnCell`) :
 * posé à chaque tir, après les effets précédents du même tir, facteur de zone 1 ; force brute (`EffectRawBuffStrength`) ou × (1 + science
 * / 100) (`EffectBuffStrength`) ; perd un tour au début de mon tour. Épée large : +40, 2 tours, cumulable. Sans critique, comme les boosts.
 */
export interface SelfBoost {
	/** Force moyenne gagnée par tir. */
	readonly gain: number
	/** Force au jet minimal (`minValue`) : un tir partage son jet entre ses effets (jet minimal d'un combo, `BookBeam.ts`). */
	readonly low: number
	/** Durée en tours, le tour du tir compris (au moins 1). */
	readonly turns: number
	/** Cumulable (`STACKABLE`) : chaque tir ajoute `gain` ; sinon un tir remplace l'effet du tir précédent de la même arme (`Effect.createEffect`). */
	readonly stacks: boolean
	/** Le gain dépend de la science du lanceur (`BUFF_STRENGTH`) : livre reconstruit si elle change (`bookFor`). */
	readonly science: boolean
}

/** Coup en % de mes PV (`LIFE_DAMAGE` sur le lanceur, `SelfStep.kind`) ; les autres sortes sont celles de `ShotStep` (`ShotPlan.ts`). */
export const STEP_LIFE = 3

/**
 * Effet d'un lancer sur son lanceur (feature `ON_CASTER` ; moteur `Attack.applyOnCell` : appliqué au lanceur, facteur de zone 1, dans
 * l'ordre des features du lancer). `kind` : `STEP_HIT` (dégâts à ma force, `EffectDamage`), `STEP_LIFE` (% de mes PV, `EffectLifeDamage`),
 * `STEP_RELATIVE` ou `STEP_ABSOLUTE` (vulnérabilité posée sur moi : bouclier négatif, `EffectVulnerability`).
 */
export interface SelfStep {
	readonly kind: number
	/** Moyenne : dégâts de base, % de PV, ou points de vulnérabilité. */
	readonly value: number
	/** Plus grande valeur (`maxValue`) : jet uniforme entre 2 × `value` − `high` et `high`. */
	readonly high: number
	/** Vulnérabilité : cumulable à chaque lancer (`featureStacks`) ; sinon un lancer suivant du même item la remplace. */
	readonly stacks: boolean
	/** Vulnérabilité : durée en tours, le tour du lancer compris (au moins 1 : elle couvre la phase adverse qui suit). */
	readonly turns: number
}

/**
 * Vulnérabilité qu'un lancer pose sur sa cible (feature `VULNERABILITY` ou `ABSOLUTE_VULNERABILITY` qui l'atteint ; moteur : bouclier négatif,
 * `EffectVulnerability` : valeur × critique, sans statistique). `at` : nombre de coups de `hits` posés avant elle dans l'ordre des features
 * (ils ne la lisent pas) ; `low` : valeur minimale (jet minimal, `BookBeam.ts`) ; `turns` : durée, le tour du lancer compris (elle perd un
 * tour au début de mon tour : 1, mes tirs du tour seulement ; 2, aussi mon tour suivant).
 */
export interface PoseStep {
	readonly kind: number
	readonly value: number
	readonly low: number
	readonly stacks: boolean
	readonly turns: number
	readonly at: number
}

/** Vulnérabilité posée sur la cible (bouclier négatif) : relative (%), absolue (points). */
export interface Posed { readonly relative: number; readonly absolute: number }
export const NOT_POSED: Posed = { relative: 0, absolute: 0 }

/** Item offensif (arme ou puce) décrit sans API : toute la donnée dont la table a besoin. */
export interface BookItem {
	/** Objet du jeu d'origine, rendu tel quel dans les combos (inutilisé par la table). */
	readonly ref?: ShotItem
	readonly isWeapon: boolean
	/** Dégâts moyens de base (sans statistique) de chaque feature DAMAGE ; leur somme = dégâts bruts à statistique 0. */
	readonly hits: readonly number[]
	/** Plus petite valeur (`minValue`) de chaque feature DAMAGE, même rang que `hits` : jet minimal d'un coup (`BookBeam.ts`) ; vide : poison pur. */
	readonly lows: readonly number[]
	/**
	 * Même rang que `hits` : coup selon mes PV (`LIFE_DAMAGE`, moteur `EffectLifeDamage` : valeur en % × mes PV / 100 × critique, ni force ni
	 * nombre de cibles ; mes PV au début du tour, `Stats.life`). Absent : aucun.
	 */
	readonly life?: readonly boolean[]
	/**
	 * Même rang que `hits` : coup multiplié par le nombre de cibles de la zone (`MULTIPLIED_BY_TARGETS`, `EffectDamage` : avant les boucliers ;
	 * `Shield.counts`). Absent : aucun.
	 */
	readonly multiplied?: readonly boolean[]
	/**
	 * Plus grande valeur (`maxValue`) de chaque feature DAMAGE, même rang que `hits` : le jet est uniforme entre `2 × hit − high` et `high`
	 * (plancher exact sous un bouclier absolu, `itemNet`). Absent (items décrits à la main) : coup de valeur fixe `hit`.
	 */
	readonly highs?: readonly number[]
	readonly cost: number
	readonly minRange: number
	readonly maxRange: number
	readonly needsLos: boolean
	/** Motif de lancer (`LAUNCH_TYPE_*`) ; absent = tout permis. */
	readonly launchType?: number
	/** Lancers permis dans un tour (maxUses, et 1 pour une puce à cooldown de base) ; Infinity permis. */
	readonly uses: number
	readonly stat: ScaleStat
	/**
	 * Puce de poison pure (aucune feature DAMAGE : Venin) : chaque `hits` = poison TOTAL d'une feature (moyenne × tours),
	 * proportionnel à la magie (`stat` = "magic") et que les boucliers ne réduisent pas. Un item mixte dégâts + poison (double_gun) garde
	 * ses dégâts dans `hits` (`stat` = "strength") et son poison dans `ticks`.
	 */
	readonly poison?: boolean
	/**
	 * Valeur de base de chaque tick de poison d'un lancer, `ticks[0]` au début du prochain tour de la cible, puis un par tour (moteur
	 * `EffectPoison`, `Entity.startTurn` : rien au lancer) ; × (1 + magie / 100), critique compris, sans bouclier. Poison pur : somme = somme de
	 * `hits` ; item mixte : en plus de `hits`. Absent : aucun poison.
	 */
	readonly ticks?: readonly number[]
	/**
	 * Poison non cumulable (feature sans `STACKABLE`, ou `NOT_REPLACEABLE`) : un lancer suivant du même item dans le combo le remplace
	 * (`Effect.createEffect`), il compte une fois par combo. Absent : cumulable, à chaque lancer.
	 */
	readonly poisonOnce?: boolean
	/** Cooldown de base d'une puce en tours (0 : aucun) ; sert à la propagation des cooldowns, pas à la table. */
	readonly cooldown?: number
	/** Rayon d'auto-touche (`selfHitRadius`, puces de zone) : la table ne propose pas l'item à une distance ≤ rayon ; absent : 0. */
	readonly selfRadius?: number
	/**
	 * Item d'ÉCLABOUSSURE (`withSplashItems`) : la puce `of` lancée sur une case voisine de la cible, la cible à `distance` de la case
	 * visée, dégâts × `factor` (`areaFactor`). Utilisable dans toute classe de case, mais jamais dans le masque par défaut (`maskOf`) :
	 * l'appelant l'ajoute pour un couple (case de tir, case ennemie) dont la géométrie le permet (`BookAim.ts`).
	 */
	readonly splash?: { readonly of: number; readonly distance: number; readonly factor: number }
	/**
	 * Arme qui pose un bonus de force sur son lanceur (`SelfBoost`) : dans la table, son n-ième tir lit la force de ses tirs d'avant et la
	 * 2e arme du combo celle de tous ; les puces, lancées avant les tirs (`TacticalExecution.ts`), n'en lisent aucun. Absent : aucun bonus.
	 */
	readonly self?: SelfBoost
	/**
	 * Effets de chaque lancer sur moi, dans l'ordre des features (`SelfStep` : dark_katana, 44 dégâts et 15 % de vulnérabilité). La table
	 * ne les compte pas (ils ne touchent pas la cible) ; le faisceau les retire de mes PV (`selfHurtOf`). Absent : aucun.
	 */
	readonly onMe?: readonly SelfStep[]
	/**
	 * Vulnérabilités que chaque lancer pose sur la cible (`PoseStep`, shotgun : 25 absolus ; shuriken : 30 %) : la table les compte pour les
	 * coups suivants du combo (ordre joué : puces, puis armes), le faisceau pour mes tours qu'elles couvrent. Absent : aucune.
	 */
	readonly poses?: readonly PoseStep[]
}

/**
 * `items` suivis de leurs items d'éclaboussure : pour chaque puce de zone (`areaOffsets` de sa `ref`), un item par distance de la zone
 * au facteur > 0 (Éclair, cercle 1 : un item à 0,8). Mêmes coût, lancers, cooldown et statistique que la puce ; portée [0, portée
 * max], sans ligne de vue ni motif ni rayon d'auto-touche : la géométrie réelle est vérifiée par couple de cases (`BookAim.ts`).
 */
export function withSplashItems(items: readonly BookItem[]): BookItem[] {
	const all = [...items]
	items.forEach((item, of) => {
		if (item.isWeapon || item.ref === undefined || item.splash !== undefined) return
		let last = 0
		for (const [dx, dy] of areaOffsets(item.ref.area)) {
			const distance = Math.abs(dx) + Math.abs(dy)
			const factor = areaFactor(distance)
			if (factor <= 0 || distance === last) continue
			last = distance
			const { launchType: _launchType, ...rest } = item
			all.push({
				...rest, hits: item.hits.map((hit) => hit * factor), lows: item.lows.map((low) => low * factor), minRange: 0, needsLos: false, selfRadius: 0,
				...(item.highs === undefined ? {} : { highs: item.highs.map((high) => high * factor) }),
				splash: { of, distance, factor }, ...(item.ticks === undefined ? {} : { ticks: item.ticks.map((tick) => tick * factor) })
			})
		}
	})
	return all
}

/** Items d'éclaboussure d'une même puce, par distance croissante (indices dans `book.items`). */
export interface SplashGroup { readonly of: number; readonly levels: readonly number[] }

/**
 * Items d'un livre au plus : les masques d'items sont des entiers de 32 bits (`1 << indice`, bit de signe exclu). Au-delà, le livre
 * n'est pas lu (`planBeam` : ligne SEARCH CUT, repli).
 */
export const MAX_BOOK_ITEMS = 31

/**
 * Item du jeu vers `BookItem`, ou null (aucun dégât, coût ou portée invalides, aucun lancer permis) : mêmes exclusions
 * que `toCandidate`. Tous les dégâts sont supposés proportionnels à la force (comme `meanDamage`) : `stat` = "strength" ; le poison
 * (pur ou d'un item mixte) à la magie (`ticks`).
 * Arme : ses features de force « sur le lanceur » (`MODIFIER_ON_CASTER`, `isStrengthBoostType`) donnent `self`, `science` = celle du
 * lanceur ; plusieurs (aucune arme du jeu) : gains additionnés, durée la plus longue, cumulable si toutes le sont.
 * `allied` (fiche 128) : l'item lu contre une entité de MON camp (`reachesAlly`), pour mes coups de zone sur mes alliés.
 */
export function bookItemOf(item: ShotItem, isChip: boolean, science = 0, summoned = false, allied = false): BookItem | null {
	const hits: number[] = []
	const lows: number[] = []
	const highs: number[] = []
	const life: boolean[] = []
	const multiplied: boolean[] = []
	const poses: PoseStep[] = []
	const poisonHits: number[] = []
	const ticks: number[] = []
	let poisonOnce = false
	let self = null as SelfBoost | null
	const onMe: SelfStep[] = []
	for (const feature of item.features ?? []) {
		const mean = (feature.minValue + feature.maxValue) / 2
		// Sur le lanceur (`ON_CASTER`) : rien sur la cible. Dégâts et vulnérabilité sur moi (`onMe`) ; bonus de force d'une arme (`self`).
		const onCaster = Number.isInteger(feature.modifiers) && (feature.modifiers & MODIFIER_ON_CASTER) !== 0
		const vulnerability = vulnerabilityKind(feature.type)
		if (onCaster && mean > 0 && (feature.type === Effect.DAMAGE || isLifeDamageType(feature.type) || vulnerability !== STEP_HIT)) {
			onMe.push({
				kind: feature.type === Effect.DAMAGE ? STEP_HIT : isLifeDamageType(feature.type) ? STEP_LIFE : vulnerability, value: mean,
				high: feature.maxValue, stacks: featureStacks(feature), turns: Math.max(1, Number.isFinite(feature.turns) ? feature.turns : 1)
			})
		} else if (onCaster && !(!isChip && isStrengthBoostType(feature.type))) {
			continue
		} else if (!onCaster && !(allied ? reachesAlly(feature, summoned) : reachesTarget(feature, summoned))) {
			// Cibles de la feature (moteur `Attack.filterTarget`) : ni les ennemis, ni cette sorte de cible (invocation ou non) : rien sur elle.
			continue
		} else if (feature.type === Effect.DAMAGE || isLifeDamageType(feature.type)) {
			if (mean > 0) {
				hits.push(mean); lows.push(Math.max(0, feature.minValue)); highs.push(feature.maxValue)
				life.push(feature.type !== Effect.DAMAGE)
				// Seul `EffectDamage` lit le nombre de cibles (`multipliedTargets`).
				multiplied.push(feature.type === Effect.DAMAGE && Number.isInteger(feature.modifiers) && (feature.modifiers & MODIFIER_MULTIPLIED_BY_TARGETS) !== 0)
			}
		} else if (vulnerability !== STEP_HIT) {
			if (mean > 0) {
				poses.push({ kind: vulnerability, value: mean, low: Math.max(0, feature.minValue), stacks: featureStacks(feature),
					turns: Math.max(1, Number.isFinite(feature.turns) ? feature.turns : 1), at: hits.length })
			}
		} else if (feature.type === Effect.POISON && mean > 0) {
			// Poison : `mean` points à chaque tour de la cible pendant `turns` tours (au moins 1).
			const turns = Math.max(1, Number.isFinite(feature.turns) ? feature.turns : 1)
			poisonHits.push(mean * turns)
			for (let tick = 0; tick < turns; tick++) ticks[tick] = (ticks[tick] ?? 0) + mean
			if (Number.isInteger(feature.modifiers) && ((feature.modifiers & MODIFIER_STACKABLE) === 0 || (feature.modifiers & MODIFIER_NOT_REPLACEABLE) !== 0)) poisonOnce = true
		} else if (!isChip && mean > 0 && isStrengthBoostType(feature.type) && Number.isInteger(feature.modifiers) &&
			(feature.modifiers & MODIFIER_ON_CASTER) !== 0) {
			const amplified = feature.type === Effect.BUFF_STRENGTH
			const factor = amplified ? 1 + (Number.isFinite(science) && science > 0 ? science : 0) / 100 : 1
			self = {
				gain: (self?.gain ?? 0) + mean * factor, low: (self?.low ?? 0) + Math.max(0, feature.minValue) * factor,
				turns: Math.max(self?.turns ?? 1, Number.isFinite(feature.turns) ? feature.turns : 1),
				stacks: (self?.stacks ?? true) && (feature.modifiers & MODIFIER_STACKABLE) !== 0, science: (self?.science ?? false) || amplified
			}
		}
	}
	const poison = hits.length === 0 && poisonHits.length > 0
	if (poison) hits.push(...poisonHits)
	const uses = isChip ? chipUsesOf(item as Chip) : maxUsesOf(item)
	// Un item qui ne fait que poser une vulnérabilité (j_laser) vaut par les coups qui la suivent.
	if ((hits.length === 0 && poses.length === 0) || !Number.isInteger(item.cost) || item.cost <= 0 || uses <= 0 ||
		!Number.isFinite(item.minRange) || !Number.isFinite(item.maxRange)) return null
	return {
		ref: item, isWeapon: !isChip, hits, lows, highs, cost: item.cost, minRange: item.minRange, maxRange: item.maxRange,
		needsLos: item.needsLos, launchType: item.launchType, uses, stat: poison ? "magic" : "strength", ...(poison ? { poison } : {}),
		...(ticks.length > 0 ? { ticks } : {}), ...(poisonOnce && ticks.length > 0 ? { poisonOnce } : {}),
		...(!poison && life.includes(true) ? { life } : {}), ...(!poison && multiplied.includes(true) ? { multiplied } : {}),
		cooldown: isChip && Number.isFinite((item as Chip).cooldown) ? (item as Chip).cooldown : 0,
		selfRadius: isChip ? selfHitRadius(item as Chip) : 0, ...(self === null ? {} : { self }), ...(onMe.length === 0 ? {} : { onMe }),
		...(poses.length === 0 ? {} : { poses })
	}
}

/**
 * Item qui ne fait rien sur une sorte de cible (`bookItemOf` null pour elle, pas pour l'autre) : mêmes coût, portées, lancers, effets sur
 * moi, sans dégâts ni poison ; la table ne le propose jamais (`CombatTable`, items bloqués). Garde les rangs des deux listes du livre.
 */
export function inertOf(item: BookItem): BookItem {
	const { poison: _poison, ticks: _ticks, poisonOnce: _once, life: _life, multiplied: _multiplied, poses: _poses, ...rest } = item
	return { ...rest, hits: [], lows: [], highs: [] }
}

/**
 * Ce que les lancers `casts` (indices dans `items`, dans l'ordre joué) m'infligent (`BookItem.onMe`), et la vulnérabilité qu'ils me laissent
 * pour la phase adverse (`marks`, une par lancer cumulable ; un lancer non cumulable remplace celle du même item). Moteur (`EffectDamage`,
 * `EffectLifeDamage`, `EffectVulnerability`) : un coup vaut sa moyenne × (1 + max(0, force) / 100) (ma force à ce tir : `stats` et les
 * bonus de force des tirs d'arme d'avant, `BookItem.self`), ou value / 100 × mes PV à ce moment ; × critique 1,3 (chance `stats.critical`) ;
 * puis mon bouclier relatif moins la vulnérabilité déjà posée sur moi, puis l'absolu, plancher 0 pris sur le jet (`floorMean`). Une
 * vulnérabilité vaut sa moyenne × critique espéré. Au plus `life` : à 0 PV je meurs, rien ne suit. Sans critique espéré par branche pour
 * la vulnérabilité d'un lancer critique (sa moyenne est prise pour les lancers suivants).
 */
export function selfHurtOf(
	items: readonly BookItem[], casts: readonly number[], stats: Stats, life: number, shield: Shield
): { readonly damage: number; readonly relative: number; readonly absolute: number; readonly marks: readonly SelfMark[] } {
	const chance = stats.critical ?? 0
	const critical = 1 + (CRITICAL_FACTOR - 1) * chance
	let damage = 0
	let gained = 0
	const marks: SelfMark[] = []
	const vulnerable = (kind: number): number => {
		let total = 0
		for (const mark of marks) total += kind === STEP_RELATIVE ? mark.relative : mark.absolute
		return total
	}
	casts.forEach((index, at) => {
		const item = items[index]!
		const steps = item.onMe
		if (steps !== undefined && damage < life) {
			for (const step of steps) {
				if (step.kind === STEP_RELATIVE || step.kind === STEP_ABSOLUTE) {
					const value = step.value * critical
					// Non cumulable : il remplace la vulnérabilité que le même item a posée sur moi.
					const replaced = step.stacks ? -1 : marks.findIndex((mark) => mark.item === index && mark.kind === step.kind)
					const mark: SelfMark = { item: index, kind: step.kind, turns: step.turns, relative: step.kind === STEP_RELATIVE ? value : 0,
						absolute: step.kind === STEP_ABSOLUTE ? value : 0 }
					if (replaced >= 0) marks[replaced] = mark
					else marks.push(mark)
					continue
				}
				const scale = step.kind === STEP_LIFE ? Math.max(0, life - damage) / 100 : 1 + Math.max(0, stats.strength + (item.isWeapon ? gained : 0)) / 100
				const keep = scale * (1 - Math.min(100, (shield.relative || 0) - vulnerable(STEP_RELATIVE)) / 100)
				const absolute = (shield.absolute || 0) - vulnerable(STEP_ABSOLUTE)
				const low = (2 * step.value - step.high) * keep
				const high = step.high * keep
				const plain = floorMean(low, high, absolute)
				damage += chance > 0 ? (1 - chance) * plain + chance * floorMean(low * CRITICAL_FACTOR, high * CRITICAL_FACTOR, absolute) : plain
			}
		}
		// Non cumulable : seul le 1er tir de l'arme pose son bonus (les suivants le remplacent), comme la table.
		if (item.self !== undefined && (item.self.stacks || casts.indexOf(index) === at)) gained += item.self.gain
	})
	return { damage: Math.min(Math.max(0, life), damage), relative: vulnerable(STEP_RELATIVE), absolute: vulnerable(STEP_ABSOLUTE), marks }
}

/** Vulnérabilité qu'un lancer de l'item `item` a posée sur moi (`selfHurtOf`) : sorte, valeur, durée (le tour du lancer compris). */
export interface SelfMark { readonly item: number; readonly kind: number; readonly turns: number; readonly relative: number; readonly absolute: number }

/** Force gagnée sur le lanceur après `shots` tirs de l'arme (`SelfBoost`) : `gain` par tir si cumulable, sinon une fois ; `low` : jet minimal. */
export function selfGain(item: BookItem, shots: number, low = false): number {
	const self = item.self
	if (self === undefined || !(shots > 0)) return 0
	const value = low ? self.low : self.gain
	return self.stacks ? value * shots : value
}

/** Force gagnée sur moi par les tirs `indices` d'un combo (dans `items`) : `selfGain` de chaque arme à bonus, ses tirs comptés. */
export function selfGainOf(items: readonly BookItem[], indices: readonly number[], low = false): number {
	let gain = 0
	indices.forEach((index, at) => {
		const self = items[index]!.self
		// Non cumulable : seul le premier tir de l'arme ajoute (les suivants remplacent son effet).
		if (self !== undefined && (self.stacks || indices.indexOf(index) === at)) gain += low ? self.low : self.gain
	})
	return gain
}

/** Multiplicateur d'un coup critique (CRITICAL_FACTOR officiel = 1,3), chance = agilité / 1000 : partagé par mes tirs et ceux d'un bulbe simulé. */
export const CRITICAL_FACTOR = 1.3

/** Chance de critique d'un tireur d'agilité `agility` : agilité / 1000, entre 0 et 1. */
export function criticalChanceOf(agility: number): number {
	return Math.min(1, Math.max(0, Number.isFinite(agility) ? agility : 0) / 1000)
}

/** Facteur des dégâts moyens BRUTS d'un tireur d'agilité `agility` (critiques espérés, sans bouclier de la cible). */
export function criticalFactorOf(agility: number): number {
	return 1 + (CRITICAL_FACTOR - 1) * criticalChanceOf(agility)
}

/** Alignement du tireur sur la cible : le motif de lancer distingue ligne, diagonale et autres cases. */
export const SHAPE = { LINE: 0, DIAGONAL: 1, OTHER: 2 } as const

export function shapeOf(dx: number, dy: number): number {
	return dx === 0 || dy === 0 ? SHAPE.LINE : Math.abs(dx) === Math.abs(dy) ? SHAPE.DIAGONAL : SHAPE.OTHER
}

export interface Combo {
	/** Indices (dans `book.items`) un par lancer, dans l'ordre joué : les tirs de la 1re arme, ceux de la 2e (au plus 2 armes), puis les puces. */
	readonly items: readonly number[]
	/** Dégâts bruts (sans boucliers) par statistique ; `raw.magic` = poison (pur, `BookItem.poison`, et des items mixtes, `BookItem.ticks`). */
	readonly raw: DamageByStat
	/**
	 * Ticks de mon poison (pur ou d'item mixte) à la statistique de la table (somme = `raw.magic`) : `poison[0]` tombe au début du prochain tour de la cible,
	 * avant qu'elle joue ; absent sans poison. Les dégâts IMMÉDIATS du combo sont `total − raw.magic` (le poison passe les boucliers).
	 */
	readonly poison?: readonly number[]
	/** Dégâts nets des boucliers de la cible : le critère de classement. */
	readonly total: number
	/** Nombre de features DAMAGE touchées (pour le bouclier absolu). */
	readonly hitCount: number
	/** PT dépensés, changement d'arme compris (1 PT si l'arme n'est pas en main). */
	readonly tp: number
	readonly weaponShots: number
	/** Portée utile du combo : intersection des portées (max des min, min des max ; au-delà du rayon d'auto-touche) ; ligne de vue dès qu'un item la veut. */
	readonly minRange: number
	readonly maxRange: number
	readonly needsLos: boolean
}

const NO_DAMAGE: DamageByStat = { strength: 0, magic: 0, fixed: 0 }
export const EMPTY_COMBO: Combo = {
	items: [], raw: NO_DAMAGE, total: 0, hitCount: 0, tp: 0, weaponShots: 0, minRange: 0, maxRange: Infinity, needsLos: false
}

export interface BookQuery {
	/** Distance de Manhattan tireur-cible. */
	readonly distance: number
	readonly los: boolean
	/** `SHAPE` : voir `shapeOf`. */
	readonly shape: number
	/** PT disponibles (≤ `book.maxTp`, sinon la lecture se fait à `maxTp`). */
	readonly tp: number
	/** Items disponibles, un bit par indice d'item : armes toujours, puces sans cooldown (voir `CombatBook.maskOf`). */
	readonly mask: number
	/** Indice de l'arme en main, -1 si aucune. */
	readonly held: number
	/** Arme du combo : `ANY` (défaut : le meilleur de puces seules, une arme ou DEUX armes différentes, avec puces), `NONE` (puces seules) ou un indice d'arme (cette arme seule). */
	readonly weapon?: number
}

export const ANY = -2
export const NONE = -1

/** Boost de statistique : `turns` = tours restants (1 = actif ce tour seulement). */
export interface Boost { readonly stat: "strength" | "magic"; readonly value: number; readonly turns: number }

/** Facteur sur des dégâts à `stat` quand la statistique passe à `stat + boost` : (1 + (stat + boost)/100) / (1 + stat/100). */
export function boostFactor(stat: number, boost: number): number {
	return (1 + (stat + boost) / 100) / (1 + stat / 100)
}

/** Statistiques après les boosts encore actifs `offset` tours plus tard (0 = ce tour : actif si `turns` > `offset`) ; chance de critique gardée. */
export function boostedStats(stats: Stats, boosts: readonly Boost[], offset = 0): Stats {
	let strength = stats.strength
	let magic = stats.magic
	for (const boost of boosts) {
		if (boost.turns <= offset) continue
		if (boost.stat === "strength") strength += boost.value
		else magic += boost.value
	}
	return { ...stats, strength, magic }
}

interface State {
	readonly total: number
	readonly strength: number
	readonly magic: number
	readonly fixed: number
	readonly hitCount: number
	readonly shots: number
	readonly tp: number
	readonly items: readonly number[]
	/** Force posée sur moi par les tirs d'arme à bonus déjà joués (`selfGain`) : la lisent les tirs suivants. */
	readonly gained: number
	/** Vulnérabilité posée sur la cible par les lancers déjà joués (`BookItem.poses`) : la lisent les lancers suivants. */
	readonly posed: Posed
}

const EMPTY_STATE: State = { total: 0, strength: 0, magic: 0, fixed: 0, hitCount: 0, shots: 0, tp: 0, items: [], gained: 0, posed: NOT_POSED }
const STATS_KEY = (stats: Stats): string => `${stats.strength}|${stats.magic}|${stats.critical ?? 0}`

function scaled(item: BookItem, stats: Stats): number {
	return item.stat === "strength" ? 1 + stats.strength / 100 : item.stat === "magic" ? 1 + stats.magic / 100 : 1
}

/**
 * Dégâts bruts d'un item à `stats` (somme des features × (1 + statistique / 100), ou × mes PV / 100 pour un coup selon mes PV, × `count` pour
 * un coup multiplié), critiques espérés compris ; sans le poison d'un item mixte.
 */
function itemRaw(item: BookItem, stats: Stats, count = 1): number {
	const scale = scaled(item, stats)
	let base = 0
	item.hits.forEach((hit, j) => {
		base += hit * (item.life?.[j] === true ? (stats.life ?? 0) / 100 : scale) * (item.multiplied?.[j] === true ? count : 1)
	})
	return base * (1 + (CRITICAL_FACTOR - 1) * (stats.critical ?? 0))
}

/**
 * Poison d'un lancer d'un item MIXTE (`ticks` hors poison pur, dont `hits` porte déjà le total) : somme des ticks × (1 + magie / 100),
 * critiques espérés compris (moteur `EffectPoison`), sans bouclier ; 0 sans poison.
 */
function mixedPoison(item: BookItem, stats: Stats): number {
	if (item.ticks === undefined || item.poison === true) return 0
	let base = 0
	for (const tick of item.ticks) base += tick
	return base * (1 + stats.magic / 100) * (1 + (CRITICAL_FACTOR - 1) * (stats.critical ?? 0))
}

/**
 * Un lancer de `item` dans la table : `net` (dégâts nets, poison cumulable compris), `direct` (brut de sa statistique, `item.stat`),
 * `poison` (brut du poison cumulable d'un item mixte, magie) et `once` (poison non cumulable, `poisonOnce` : compté au premier lancer du
 * combo seulement ; net = brut, magie).
 */
interface Cast { readonly net: number; readonly direct: number; readonly poison: number; readonly once: number; readonly after: Posed }

/**
 * Un lancer sous la vulnérabilité `posed` que les lancers d'avant ont posée sur la cible ; `after` : celle qui reste après lui. Ses propres
 * vulnérabilités (`BookItem.poses`) comptent pour ses coups qui les suivent : cumulable, chaque lancer ajoute la sienne ; sinon seul le
 * premier lancer de l'item (`first`) l'ajoute, les suivants la remplacent. Valeur × critique espéré (chance `stats.critical`).
 */
function castOf(item: BookItem, stats: Stats, shield: Shield, count = 1, posed: Posed = NOT_POSED, first = true): Cast {
	let own: Array<{ readonly at: number; readonly relative: number; readonly absolute: number }> | null = null
	let after = posed
	if (item.poses !== undefined) {
		const critical = 1 + (CRITICAL_FACTOR - 1) * (stats.critical ?? 0)
		own = []
		for (const step of item.poses) {
			if (!step.stacks && !first) continue
			const value = step.value * critical
			const added = { at: step.at, relative: step.kind === STEP_RELATIVE ? value : 0, absolute: step.kind === STEP_ABSOLUTE ? value : 0 }
			own.push(added)
			after = { relative: after.relative + added.relative, absolute: after.absolute + added.absolute }
		}
	}
	if (item.poison === true) {
		const raw = itemRaw(item, stats)
		return item.poisonOnce === true ? { net: 0, direct: 0, poison: 0, once: raw, after } : { net: raw, direct: raw, poison: 0, once: 0, after }
	}
	const direct = directNet(item, stats, shield, count, posed, own)
	const poison = mixedPoison(item, stats)
	return item.poisonOnce === true ? { net: direct, direct: itemRaw(item, stats, count), poison: 0, once: poison, after }
		: { net: direct + poison, direct: itemRaw(item, stats, count), poison, once: 0, after }
}

/**
 * Dégâts nets espérés des lancers `casts` (indices, dans l'ordre joué) sur UNE entité de boucliers `shield` : `items[index]` est l'item tel
 * que cette entité le reçoit (null : il ne la touche pas). Mêmes règles que la table (`castOf`) : vulnérabilité posée par les lancers
 * d'avant, poison non cumulable compté une fois, force posée par les tirs d'arme d'avant (`selfOf`, bonus de l'item du livre) ; `counts` :
 * nombre de cibles de la zone par indice (coup multiplié). Mes coups de zone sur mes alliés (fiche 128, `BookFriendlyFire.ts`).
 */
export function castsNet(
	items: ReadonlyArray<BookItem | null>, casts: readonly number[], stats: Stats, shield: Shield, selfOf: (index: number) => SelfBoost | undefined,
	counts?: readonly number[]
): number {
	let total = 0
	let gained = 0
	let posed = NOT_POSED
	const seen = new Set<number>()
	casts.forEach((index, at) => {
		const item = items[index] ?? null
		const first = !seen.has(index)
		seen.add(index)
		if (item !== null) {
			const own = item.isWeapon && gained !== 0 ? { ...stats, strength: stats.strength + gained } : stats
			const cast = castOf(item, own, shield, counts?.[index] ?? 1, posed, first)
			total += cast.net + (first ? cast.once : 0)
			posed = cast.after
		}
		// Non cumulable : seul le 1er tir de l'arme pose son bonus, comme `selfGainOf`.
		const self = selfOf(index)
		if (self !== undefined && (self.stacks || casts.indexOf(index) === at)) gained += self.gain
	})
	return total
}

/** Espérance de max(0, X − `shield`) pour X uniforme sur [`low`, `high`] (jet du moteur : `value1 + jet × value2`). */
export function floorMean(low: number, high: number, shield: number): number {
	if (!(high > low)) return Math.max(0, low - shield)
	if (shield <= low) return (low + high) / 2 - shield
	if (shield >= high) return 0
	return (high - shield) * (high - shield) / (2 * (high - low))
}

/**
 * Dégâts nets espérés d'un item (moteur `EffectDamage`) : par feature, jet uniforme × statistique × critique (1,3, chance
 * `Stats.critical`), PUIS bouclier relatif (plafonné à 100) et absolu, plancher à 0 par coup : l'espérance du plancher est prise sur
 * le jet (`floorMean`), pas sur sa moyenne. Un bouclier négatif (la cible est vulnérable : `EffectVulnerability`,
 * `EffectAbsoluteVulnerability`) augmente chaque coup. Le poison (pur, `itemRaw`, ou d'un item mixte, `mixedPoison`) passe les boucliers.
 * Un lancer du caillou d'un bulbe invoqué sur sa cible (fiche 133, `BookSummonValue.ts`, `pebbleNet`).
 */
export function itemNet(item: BookItem, stats: Stats, shield: Shield): number {
	if (item.poison === true) return itemRaw(item, stats)
	return directNet(item, stats, shield) + mixedPoison(item, stats)
}

/**
 * Dégâts nets des seules features DAMAGE et LIFE_DAMAGE d'un lancer (`itemNet` sans le poison) ; `count` : nombre de cibles de sa zone pour
 * un coup multiplié (`BookItem.multiplied`).
 */
function directNet(
	item: BookItem, stats: Stats, shield: Shield, count = 1, posed: Posed = NOT_POSED,
	own: ReadonlyArray<{ readonly at: number; readonly relative: number; readonly absolute: number }> | null = null
): number {
	const base = scaled(item, stats)
	const chance = stats.critical ?? 0
	let net = 0
	item.hits.forEach((hit, j) => {
		// Vulnérabilité de la cible à ce coup : celle des lancers d'avant, et celles de ce lancer posées avant ce coup (bouclier négatif).
		let relative = (shield.relative || 0) - posed.relative
		let absolute = (shield.absolute || 0) - posed.absolute
		if (own !== null) for (const step of own) if (step.at <= j) { relative -= step.relative; absolute -= step.absolute }
		const kept = 1 - Math.min(100, relative) / 100
		const high = item.highs?.[j] ?? hit
		const low = 2 * hit - high
		const keep = (item.life?.[j] === true ? (stats.life ?? 0) / 100 : base) * kept * (item.multiplied?.[j] === true ? count : 1)
		const plain = floorMean(low * keep, high * keep, absolute)
		net += chance > 0 ? (1 - chance) * plain + chance * floorMean(low * keep * CRITICAL_FACTOR, high * keep * CRITICAL_FACTOR, absolute) : plain
	})
	return net
}

export class CombatBook {
	readonly items: readonly BookItem[]
	readonly maxTp: number
	/** Clé d'invalidation des items et de `maxTp` : un livre construit avec une autre clé est périmé. */
	readonly key: string
	/** Plus grande portée max des items : au-delà, aucun combo. */
	readonly maxDistance: number
	/** Unités de travail comptées (itérations élémentaires), pour mesurer le coût de construction : pas des opérations du jeu. */
	work = 0
	/** Items d'éclaboussure par puce de zone (vide sans puce de zone ou sans `withSplashItems`). */
	readonly splashGroups: readonly SplashGroup[]
	/** Une arme au moins pose un bonus de force sur son lanceur (`BookItem.self`) ; faux : rien n'en lit. */
	readonly selfBoosted: boolean
	/** Un item au moins a un effet sur moi (`BookItem.onMe`) ; faux : `selfHurtOf` n'est jamais appelé. */
	readonly hurtsMe: boolean
	/**
	 * Items contre une invocation, même rang que `items` (contre un poireau) : présents seulement si les cibles d'une feature distinguent
	 * les deux sortes (`reachesTarget` ; burning : dégâts sur les invocations seules). Une table par sorte (`Shield.summoned`).
	 */
	readonly summonItems?: readonly BookItem[]
	/** Un item au moins fait des dégâts selon mes PV (`BookItem.life`) : la clé des tables lit `Stats.life`. */
	readonly lifeScaled: boolean
	/** Un item au moins a un coup multiplié par le nombre de cibles (`BookItem.multiplied`) : la clé des tables lit `Shield.counts`. */
	readonly multiplies: boolean
	/** Items qui posent une vulnérabilité sur la cible (`BookItem.poses`), bits ; 0 : la table n'en lit aucune. */
	readonly posing: number
	/** Items sans effet sur un poireau (`inertOf`), sur une invocation : jamais proposés par leur table. */
	readonly inertLeek: number
	readonly inertSummon: number
	private readonly classUsable: Int32Array
	private readonly weaponBits: number
	private readonly splashBits: number
	private readonly tables = new Map<string, CombatTable>()
	/** Base des clés de ligne de `CombatTable` : plus que tout indice d'arme en main (+ 1) et d'option d'arme (+ 2). */
	readonly rowRadix: number
	/** Tables construites depuis la création du livre (mesure). */
	tablesBuilt = 0

	constructor(items: readonly BookItem[], maxTp: number, summonItems?: readonly BookItem[]) {
		this.items = items
		if (summonItems !== undefined && summonItems.length === items.length) this.summonItems = summonItems
		const all = this.summonItems === undefined ? items : [...items, ...this.summonItems]
		this.lifeScaled = all.some((item) => item.life !== undefined)
		this.multiplies = all.some((item) => item.multiplied !== undefined)
		const inert = (list: readonly BookItem[]): number =>
			list.reduce((bits, item, i) => item.hits.length === 0 && item.poses === undefined ? bits | (1 << i) : bits, 0)
		this.posing = all.reduce((bits, item, i) => item.poses !== undefined ? bits | (1 << (i % items.length)) : bits, 0)
		this.inertLeek = inert(items)
		this.inertSummon = this.summonItems === undefined ? this.inertLeek : inert(this.summonItems)
		this.maxTp = Math.max(0, Math.floor(maxTp))
		this.key = CombatBook.keyOf(items, this.maxTp)
		this.rowRadix = items.length + 3
		let maxDistance = 0
		let weaponBits = 0
		let splashBits = 0
		const groups = new Map<number, number[]>()
		items.forEach((item, i) => {
			maxDistance = Math.max(maxDistance, item.maxRange)
			if (item.isWeapon) weaponBits |= 1 << i
			if (item.splash !== undefined) {
				splashBits |= 1 << i
				const levels = groups.get(item.splash.of)
				if (levels === undefined) groups.set(item.splash.of, [i])
				else levels.push(i)
			}
		})
		this.maxDistance = maxDistance
		this.weaponBits = weaponBits
		this.splashBits = splashBits
		this.splashGroups = [...groups].map(([of, levels]) => ({ of, levels }))
		this.selfBoosted = items.some((item) => item.self !== undefined)
		this.hurtsMe = items.some((item) => item.onMe !== undefined)
		// Classes (distance, ligne de vue, alignement) : seul compte l'ensemble des items utilisables, partagé entre classes.
		this.classUsable = new Int32Array((maxDistance + 1) * 2 * 3)
		for (let distance = 0; distance <= maxDistance; distance++) {
			for (let los = 0; los < 2; los++) {
				for (let shape = 0; shape < 3; shape++) {
					// Décalage représentatif : ligne (d, 0), diagonale (d/2, d/2), autre (d-1, 1) ; absent si impossible.
					const offset: [number, number] | null = shape === SHAPE.LINE ? [distance, 0] :
						shape === SHAPE.DIAGONAL ? (distance > 0 && distance % 2 === 0 ? [distance / 2, distance / 2] : null) :
						(distance >= 3 ? [distance - 1, 1] : null)
					let usable = 0
					if (offset !== null) {
						for (let i = 0; i < items.length; i++) {
							this.work++
							const item = items[i]!
							const selfHit = (item.selfRadius ?? 0) > 0 && distance <= item.selfRadius!
							if (distance >= item.minRange && distance <= item.maxRange && !selfHit && (los === 1 || !item.needsLos) &&
								isCellInLaunchPattern(item.launchType, offset[0], offset[1])) usable |= 1 << i
						}
					}
					this.classUsable[(distance * 2 + los) * 3 + shape] = usable
				}
			}
		}
	}

	static keyOf(items: readonly BookItem[], maxTp: number): string {
		return `${maxTp}#` + items.map((item) => [
			item.isWeapon ? "W" : "C", item.hits.join("+") + (item.highs === undefined ? "" : `/${item.highs.join("+")}`), item.cost, item.minRange, item.maxRange, item.needsLos ? 1 : 0,
			item.launchType ?? "-", item.uses, item.stat, item.cooldown ?? 0, item.poison === true ? "P" : "", item.selfRadius ?? 0,
			(item.splash === undefined ? "" : `S${item.splash.of}:${item.splash.distance}`) +
			(item.self === undefined ? "" : `B${item.self.gain}/${item.self.low}/${item.self.turns}/${item.self.stacks ? 1 : 0}`) +
			(item.ticks === undefined ? "" : `T${item.ticks.join("+")}${item.poisonOnce === true ? "O" : ""}`) +
			(item.onMe === undefined ? "" : `M${item.onMe.map((step) => `${step.kind}:${step.value}:${step.high}:${step.stacks ? 1 : 0}:${step.turns}`).join("+")}`) +
			(item.life === undefined ? "" : `L${item.life.map(Number).join("")}`) + (item.multiplied === undefined ? "" : `X${item.multiplied.map(Number).join("")}`) +
			(item.poses === undefined ? "" : `V${item.poses.map((step) => `${step.kind}:${step.value}:${step.low}:${step.stacks ? 1 : 0}:${step.turns}:${step.at}`).join("+")}`)
		].join(",")).join(";")
	}

	/** Masque des items disponibles : toutes les armes, et les puces pour lesquelles `ready` répond vrai (pas de cooldown), sans les items d'éclaboussure. */
	maskOf(ready: (item: BookItem, index: number) => boolean): number {
		let mask = this.weaponBits
		this.items.forEach((item, i) => { if (!item.isWeapon && item.splash === undefined && ready(item, i)) mask |= 1 << i })
		return mask
	}

	/** Items d'éclaboussure pour lesquels `ready` répond vrai (leur puce est prête) : à ajouter au masque couple par couple. */
	splashMaskOf(ready: (item: BookItem, index: number) => boolean): number {
		let mask = 0
		this.items.forEach((item, i) => { if ((this.splashBits & (1 << i)) !== 0 && ready(item, i)) mask |= 1 << i })
		return mask
	}

	/** Items utilisables dans la classe (distance, ligne de vue, alignement), avant le masque de disponibilité. */
	usableAt(distance: number, los: boolean, shape: number): number {
		return this.classUsable[(distance * 2 + (los ? 1 : 0)) * 3 + shape]!
	}

	/** Table pour cet état de statistiques (mémoïsée : construite à la première lecture, une fois par état). */
	at(stats: Stats, shield: Shield = NO_SHIELD): CombatTable {
		// Mes PV, la sorte de la cible et les nombres de cibles ne font une autre table que si un item les lit.
		const key = `${STATS_KEY(stats)}|${shield.relative}|${shield.absolute}` + (this.lifeScaled ? `|L${stats.life ?? 0}` : "") +
			(this.summonItems !== undefined && shield.summoned === true ? "|S" : "") + (this.multiplies && shield.counts !== undefined ? `|C${shield.counts.join(",")}` : "") +
			(this.posing !== 0 && (shield.posedItems ?? 0) !== 0 ? `|P${shield.posedItems}` : "")
		let table = this.tables.get(key)
		if (table === undefined) {
			this.tables.set(key, table = new CombatTable(this, stats, shield))
			this.tablesBuilt++
		}
		return table
	}

	/** Lecture à statistiques actuelles (raccourci de `at(stats).read(query)`). */
	read(stats: Stats, query: BookQuery, shield: Shield = NO_SHIELD): Combo {
		return this.at(stats, shield).read(query)
	}

	/**
	 * Lecture avec boosts actifs `offset` tours plus tard. Si les boosts changent le facteur d'items de statistiques
	 * différentes (force contre magie ou dégâts fixes), si la cible a un bouclier absolu (net non proportionnel) ou si une arme pose un
	 * bonus de force sur son lanceur (`selfBoosted` : le n-ième tir lit la force des précédents, les dégâts ne sont plus proportionnels à
	 * 1 + force / 100), le classement peut changer : la table de l'état virtuel est lue (construite une fois, mémoïsée). Sinon la table actuelle est lue et les dégâts reçoivent le facteur
	 * `boostFactor` de leur statistique ; `combo.raw` reste alors à statistiques actuelles, `raw` retourné est boosté.
	 */
	readBoosted(
		stats: Stats, boosts: readonly Boost[], query: BookQuery, offset = 0, shield: Shield = NO_SHIELD
	): { combo: Combo; raw: DamageByStat; net: number; rebuilt: boolean } {
		const resolved = this.resolveBoost(stats, boosts, offset, shield)
		const combo = resolved.table.read(query)
		return {
			combo, rebuilt: resolved.rebuilt, net: combo.total * resolved.netFactor,
			raw: resolved.rawStrength === 1 && resolved.rawMagic === 1 ? combo.raw : {
				strength: combo.raw.strength * resolved.rawStrength, magic: combo.raw.magic * resolved.rawMagic, fixed: combo.raw.fixed
			}
		}
	}

	/**
	 * Décide UNE fois (par variante de boost et cible, pas par case) quelle table lire et quels facteurs appliquer :
	 * `table` (actuelle ou de l'état virtuel), `netFactor` sur `Combo.total`, facteurs sur le brut par statistique.
	 */
	resolveBoost(
		stats: Stats, boosts: readonly Boost[], offset = 0, shield: Shield = NO_SHIELD
	): { table: CombatTable; netFactor: number; rawStrength: number; rawMagic: number; rebuilt: boolean } {
		const virtual = boostedStats(stats, boosts, offset)
		if (virtual.strength === stats.strength && virtual.magic === stats.magic) {
			return { table: this.at(stats, shield), netFactor: 1, rawStrength: 1, rawMagic: 1, rebuilt: false }
		}
		// Bouclier absolu, positif ou négatif (vulnérabilité), ou bonus de force par tir : le net n'est plus proportionnel à la statistique,
		// le facteur seul serait faux.
		if (shield.absolute !== 0 || this.selfBoosted || this.rankingMayChange(stats, virtual)) {
			return { table: this.at(virtual, shield), netFactor: 1, rawStrength: 1, rawMagic: 1, rebuilt: true }
		}
		const strength = boostFactor(stats.strength, virtual.strength - stats.strength)
		const magic = boostFactor(stats.magic, virtual.magic - stats.magic)
		const first = this.items[0]
		const factor = first === undefined ? 1 : first.stat === "strength" ? strength : first.stat === "magic" ? magic : 1
		return { table: this.at(stats, shield), netFactor: factor, rawStrength: strength, rawMagic: magic, rebuilt: false }
	}

	/**
	 * Le classement des combos peut-il changer ? Oui si les parts des items n'ont pas toutes le même facteur : dégâts (leur statistique) et
	 * poison d'un item mixte (magie).
	 */
	rankingMayChange(stats: Stats, virtual: Stats): boolean {
		const factorOf = (stat: ScaleStat): number => stat === "strength" ? boostFactor(stats.strength, virtual.strength - stats.strength) :
			stat === "magic" ? boostFactor(stats.magic, virtual.magic - stats.magic) : 1
		let factor: number | null = null
		const differs = (f: number): boolean => {
			if (factor === null) factor = f
			return Math.abs(f - factor) > 1e-9
		}
		for (const item of this.summonItems === undefined ? this.items : [...this.items, ...this.summonItems]) {
			if (differs(factorOf(item.stat))) return true
			if (item.ticks !== undefined && item.poison !== true && differs(factorOf("magic"))) return true
			// Coup selon mes PV : la force ne le change pas.
			if (item.life !== undefined && differs(1)) return true
		}
		return false
	}

	/** Oublie les tables mémoïsées (changement d'items : construire plutôt un nouveau livre). */
	clear(): void { this.tables.clear() }

	/**
	 * Meilleur combo à `maxTp` budgets pour (items utilisables, arme en main, armes du combo) : tableau indexé par PT. `weapons` =
	 * armes jouées DANS CET ORDRE (aucune : puces seules ; une ou deux : au moins un tir de chacune). Chaque arme autre que `held`
	 * coûte 1 PT de changement ; l'arme en main doit donc venir en premier (sinon la remettre coûterait un PT de plus).
	 * Bonus de force sur le lanceur (`BookItem.self`) : le n-ième tir d'une arme lit la force de ses n − 1 tirs d'avant et de ceux de
	 * la 1re arme (`State.gained`) ; le 1er tir ne lit pas le sien (le moteur pose les dégâts avant le bonus). Les puces, lancées avant
	 * les tirs (`TacticalExecution.ts`), lisent `stats` : la table est exacte pour l'ordre joué (puces, 1re arme, 2e arme).
	 */
	buildOption(stats: Stats, shield: Shield, usable: number, held: number, weapons: readonly number[], items: readonly BookItem[] = this.items): Array<State | null> {
		const posing: number[] = []
		if ((this.posing & usable) !== 0) items.forEach((item, i) => { if (!item.isWeapon && (usable & (1 << i)) !== 0 && item.poses !== undefined) posing.push(i) })
		if (posing.length === 0) return this.knapsack(stats, shield, usable, held, weapons, items, EMPTY_STATE)
		return this.posingOption(stats, shield, usable, held, weapons, items, posing)
	}

	/**
	 * `buildOption` avec des puces qui posent une vulnérabilité (`posing`) : maximum exact sur leurs nombres de lancers et leur ordre
	 * (programmation dynamique sur les vecteurs de lancers, comme `vulnerablePlan` côté carte : la vulnérabilité avant un lancer ne dépend
	 * que des lancers d'avant), puis, pour chaque vecteur, le sac à dos des autres puces et des armes (`knapsack`) part de ces lancers, joués
	 * en premier : les autres les lisent tous. Coût : Π (lancers permis + 1) sacs à dos. À total égal, le vecteur le moins chargé.
	 */
	private posingOption(
		stats: Stats, shield: Shield, usable: number, held: number, weapons: readonly number[], items: readonly BookItem[], posing: readonly number[]
	): Array<State | null> {
		const { maxTp } = this
		let rest = usable
		for (const index of posing) rest &= ~(1 << index)
		const carried = shield.posedItems ?? 0
		const limits = posing.map((index) => Math.min(items[index]!.uses, Math.floor(maxTp / items[index]!.cost)))
		const strides: number[] = []
		let size = 1
		for (const limit of limits) { strides.push(size); size *= limit + 1 }
		const value: number[] = new Array(size).fill(Number.NaN)
		const spent: number[] = new Array(size).fill(Number.NaN)
		const posedAt: Posed[] = new Array(size).fill(NOT_POSED)
		const last: number[] = new Array(size).fill(-1)
		const counts = posing.map(() => 0)
		const best: Array<State | null> = new Array(maxTp + 1).fill(null)
		for (let v = 0; v < size; v++) {
			if (v > 0) {
				for (let j = 0; j < posing.length; j++) { if (counts[j]! < limits[j]!) { counts[j]!++; break } counts[j] = 0 }
				const first = counts.findIndex((n) => n > 0)
				const cost = spent[v - strides[first]!]! + items[posing[first]!]!.cost
				if (!(cost <= maxTp)) continue
				spent[v] = cost
				for (let j = 0; j < posing.length; j++) {
					const previous = v - strides[j]!
					if (counts[j] === 0 || Number.isNaN(value[previous]!)) continue
					this.work++
					const index = posing[j]!
					const cast = castOf(items[index]!, stats, shield, shield.counts?.[index] ?? 1, posedAt[previous]!, counts[j] === 1 && (carried & (1 << index)) === 0)
					const total = value[previous]! + cast.net + cast.once
					if (Number.isNaN(value[v]!) || total > value[v]!) { value[v] = total; last[v] = j; posedAt[v] = cast.after }
				}
				if (Number.isNaN(value[v]!)) continue
			} else { value[0] = 0; spent[0] = 0 }
			// Lancers du vecteur dans le meilleur ordre, rejoués pour l'état de départ du sac à dos.
			const order: number[] = []
			for (let at = v; at > 0; at -= strides[last[at]!]!) order.push(posing[last[at]!]!)
			order.reverse()
			let start = EMPTY_STATE
			for (const index of order) {
				const item = items[index]!
				const cast = castOf(item, stats, shield, shield.counts?.[index] ?? 1, start.posed, !start.items.includes(index) && (carried & (1 << index)) === 0)
				start = this.extend(start, item, cast.net + cast.once, cast.direct, index, 1, false, 0, 0, cast.poison + cast.once, cast.after)
			}
			const out = this.knapsack(stats, shield, rest, held, weapons, items, start)
			for (let tp = 0; tp <= maxTp; tp++) {
				const state = out[tp]!
				if (state !== null && (best[tp] === null || state.total > best[tp]!.total)) best[tp] = state
			}
		}
		return best
	}

	/**
	 * Sac à dos de `buildOption` depuis l'état `start` (lancers déjà joués, `posingOption` ; sinon l'état vide) : armes, puis puces
	 * ajoutées au combo, jouées avant les armes (elles lisent la vulnérabilité de `start`, les armes celle de tous les lancers d'avant).
	 */
	private knapsack(
		stats: Stats, shield: Shield, usable: number, held: number, weapons: readonly number[], items: readonly BookItem[], start: State
	): Array<State | null> {
		const { maxTp } = this
		const countOf = (index: number): number => shield.counts?.[index] ?? 1
		const carried = shield.posedItems ?? 0
		let states: Array<State | undefined> = new Array(maxTp + 1)
		states[start.tp] = start
		// Combo à arme : seuls des états avec au moins un tir de chaque arme (un état sans arme au même coût exact masquerait le combo à arme).
		for (const option of weapons) {
			const weapon = items[option]!
			const equip = option !== held ? 1 : 0
			const cast = castOf(weapon, stats, shield, countOf(option))
			const next: Array<State | undefined> = new Array(maxTp + 1)
			for (let cost = 0; cost <= maxTp; cost++) {
				const base = states[cost]
				if (base === undefined) continue
				const limit = Math.min(weapon.uses, Math.floor((maxTp - cost - equip) / weapon.cost))
				// Force du tir variable (bonus de cette arme ou de la 1re) ou vulnérabilité de la cible (posée par les lancers d'avant ou par
				// cette arme) : dégâts sommés tir par tir.
				const exact = weapon.self !== undefined || base.gained !== 0 || weapon.poses !== undefined || base.posed !== NOT_POSED
				let net = 0
				let brut = 0
				let poison = 0
				let posed = base.posed
				for (let shots = 1; shots <= limit; shots++) {
					this.work++
					const at = cost + equip + shots * weapon.cost
					if (exact) {
						// Critique espéré compris (avant : perdu dans cette branche, épée large sans critique).
						const force = { ...stats, strength: stats.strength + base.gained + selfGain(weapon, shots - 1) }
						const shot = castOf(weapon, force, shield, countOf(option), posed, shots === 1 && (carried & (1 << option)) === 0)
						posed = shot.after
						net += shot.net
						brut += shot.direct
						poison += shot.poison
						if (base.total + net + shot.once > (next[at]?.total ?? -1)) {
							next[at] = this.extend(base, weapon, net + shot.once, brut, option, shots, true, equip, base.gained + selfGain(weapon, shots), poison + shot.once, posed)
						}
					} else if (base.total + cast.net * shots + cast.once > (next[at]?.total ?? -1)) {
						next[at] = this.extend(base, weapon, cast.net * shots + cast.once, cast.direct * shots, option, shots, true, equip, base.gained, cast.poison * shots + cast.once)
					}
				}
			}
			states = next
		}
		for (let i = 0; i < items.length; i++) {
			const chip = items[i]!
			if (chip.isWeapon || (usable & (1 << i)) === 0) continue
			// Jouée avant les armes : elle lit la vulnérabilité des lancers de `start` (puces qui en posent), pas celle des armes.
			const one = castOf(chip, stats, shield, countOf(i), start.posed)
			const casts = Math.min(chip.uses, Math.floor(maxTp / chip.cost))
			for (let cast = 0; cast < casts; cast++) {
				const next = states.slice()
				let improved = false
				for (let cost = 0; cost + chip.cost <= maxTp; cost++) {
					this.work++
					const state = states[cost]
					if (state === undefined) continue
					// Poison non cumulable : compté au premier lancer de la puce dans l'état seulement.
					const once = one.once > 0 && !state.items.includes(i) ? one.once : 0
					const total = state.total + one.net + once
					if (total > (next[cost + chip.cost]?.total ?? -1)) {
						next[cost + chip.cost] = this.extend(state, chip, one.net + once, one.direct, i, 1, false, 0, state.gained, one.poison + once)
						improved = true
					}
				}
				if (!improved) break
				states = next
			}
		}
		// Meilleur état de coût ≤ T (le moins de PT à total égal) ; un combo à arme exige au moins un tir.
		const best: Array<State | null> = []
		let current: State | null = null
		for (let cost = 0; cost <= maxTp; cost++) {
			this.work++
			const state = states[cost]
			if (state !== undefined && state.total > 0 && (weapons.length === 0 || state.shots > 0) &&
				(current === null || state.total > current.total)) current = state
			best.push(current)
		}
		return best
	}

	/**
	 * `base` suivi de `count` lancers de l'item : `damage` et `raw` sont leurs totaux (net, et brut de sa statistique), `gained` la force posée
	 * après eux, `poison` le brut du poison de ses lancers hors `raw` (item mixte, poison non cumulable : magie).
	 */
	private extend(
		base: State, item: BookItem, damage: number, raw: number, index: number, count: number, weapon = true, equip = 0, gained = base.gained, poison = 0,
		posed = base.posed
	): State {
		const items = base.items.slice()
		for (let n = 0; n < count; n++) items.push(index)
		return {
			total: base.total + damage,
			strength: base.strength + (item.stat === "strength" ? raw : 0),
			magic: base.magic + (item.stat === "magic" ? raw : 0) + poison,
			fixed: base.fixed + (item.stat === "fixed" ? raw : 0),
			hitCount: base.hitCount + (item.poison === true ? 0 : item.hits.length) * count,
			shots: base.shots + (weapon ? count : 0),
			tp: base.tp + item.cost * count + equip,
			items, gained, posed
		}
	}

	comboOf(state: State | null, items: readonly BookItem[] = this.items): Combo {
		if (state === null) return EMPTY_COMBO
		let minRange = 0
		let maxRange = Infinity
		let needsLos = false
		let ticks: number[] | null = null
		let base = 0
		for (let at = 0; at < state.items.length; at++) {
			const index = state.items[at]!
			const item = items[index]!
			minRange = Math.max(minRange, item.minRange, item.selfRadius ? item.selfRadius + 1 : 0)
			maxRange = Math.min(maxRange, item.maxRange)
			needsLos ||= item.needsLos
			// Poison non cumulable : les ticks du premier lancer de l'item seulement (comme la table).
			if (item.ticks !== undefined && (item.poisonOnce !== true || state.items.indexOf(index) === at)) {
				const into: number[] = ticks ??= []
				item.ticks.forEach((tick, i) => { into[i] = (into[i] ?? 0) + tick; base += tick })
			}
		}
		// Ticks à la magie de la table : même facteur que le total du poison (`raw.magic`, poison pur et poison des items mixtes).
		const poison = ticks === null || !(base > 0) ? null : ticks.map((tick) => tick * state.magic / base)
		return {
			items: state.items, raw: { strength: state.strength, magic: state.magic, fixed: state.fixed },
			total: state.total, hitCount: state.hitCount, tp: state.tp, weaponShots: state.shots,
			minRange, maxRange, needsLos, ...(poison === null ? {} : { poison })
		}
	}
}

/** Lecture par index pour un état de statistiques. */
export class CombatTable {
	private readonly cache = new Map<number, Array<Combo>>()
	/** Items de la table : contre une invocation, ceux du livre pour elle (`CombatBook.summonItems`) ; sinon ceux contre un poireau. */
	readonly items: readonly BookItem[]
	/** Items sans effet sur cette sorte de cible (`inertOf`) : retirés des utilisables. */
	private readonly inert: number

	constructor(private readonly book: CombatBook, readonly stats: Stats, readonly shield: Shield) {
		const summon = shield.summoned === true && book.summonItems !== undefined
		this.items = summon ? book.summonItems! : book.items
		this.inert = summon ? book.inertSummon : book.inertLeek
	}

	read(query: BookQuery): Combo {
		const book = this.book
		const distance = query.distance
		if (!(distance >= 0 && distance <= book.maxDistance) || !(query.tp > 0)) return EMPTY_COMBO
		const tp = Math.min(Math.floor(query.tp), book.maxTp)
		const usable = book.usableAt(distance, query.los, query.shape) & query.mask & ~this.inert
		const option = query.weapon ?? ANY
		const key = ((usable * book.rowRadix + query.held + 1) * book.rowRadix) + option + 2
		let row = this.cache.get(key)
		if (row === undefined) this.cache.set(key, row = this.build(usable, query.held, option))
		return row[tp]!
	}

	/**
	 * Ligne mémoïsée de `read` pour la même requête sans les PT : indice T = meilleur combo de coût ≤ T (0 à `maxTp`), la même que
	 * `read` lit ; null hors des distances de la table. Sert à trouver le combo le moins cher qui atteint un seuil (`BookBeam.ts`).
	 */
	row(query: Omit<BookQuery, "tp">): readonly Combo[] | null {
		const book = this.book
		if (!(query.distance >= 0 && query.distance <= book.maxDistance)) return null
		const usable = book.usableAt(query.distance, query.los, query.shape) & query.mask & ~this.inert
		const option = query.weapon ?? ANY
		const key = ((usable * book.rowRadix + query.held + 1) * book.rowRadix) + option + 2
		let row = this.cache.get(key)
		if (row === undefined) this.cache.set(key, row = this.build(usable, query.held, option))
		return row
	}

	private build(usable: number, held: number, option: number): Combo[] {
		const book = this.book
		// ANY : puces seules, chaque arme seule, puis chaque PAIRE d'armes (l'arme en main d'abord). Ordre = départage des égalités :
		// à total égal, le combo le plus simple (moins d'armes) gagne.
		const options: number[][] = option === ANY ? [[]] : [option === NONE ? [] : [option]]
		if (option === ANY) {
			const weapons: number[] = []
			book.items.forEach((item, i) => { if (item.isWeapon && (usable & (1 << i)) !== 0) weapons.push(i) })
			for (const i of weapons) options.push([i])
			for (let a = 0; a < weapons.length; a++) {
				for (let b = a + 1; b < weapons.length; b++) options.push(weapons[b] === held ? [weapons[b]!, weapons[a]!] : [weapons[a]!, weapons[b]!])
			}
		} else if (option >= 0 && (usable & (1 << option)) === 0) return new Array(book.maxTp + 1).fill(EMPTY_COMBO)
		const vectors = options.map((o) => book.buildOption(this.stats, this.shield, usable, held, o, this.items))
		const row: Combo[] = []
		for (let tp = 0; tp <= book.maxTp; tp++) {
			let best: State | null = null
			for (const vector of vectors) {
				const state = vector[tp]!
				if (state !== null && (best === null || state.total > best.total)) best = state
			}
			row.push(book.comboOf(best, this.items))
		}
		return row
	}
}
