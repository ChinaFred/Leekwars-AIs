// @version:5.8
// file version: 13
import {
	MODIFIER_MULTIPLIED_BY_TARGETS, MODIFIER_NOT_REPLACEABLE, MODIFIER_ON_CASTER, MODIFIER_STACKABLE, STEP_ABSOLUTE, STEP_HIT, STEP_RELATIVE, type ShotItem,
	areaFactor, areaOffsets,
	chipUsesOf, infoOf, featureStacks, isHealType, isLifeDamageType, isStrengthBoostType, maxUsesOf, reachesAlly, reachesTarget, selfHitRadius, vulnerabilityKind
} from "../Context/ShotPlan.js"
import { type EffectStat, isShackleType, statEffectOf } from "../Context/StatEffects.js"
import { STATE_AMPUTATED, addStateType, killType, novaDamageType } from "../Context/RareEffects.js"

/**
 * Item du livre (`BookItem`) : arme ou puce lue dans ses caractéristiques (`bookItemOf` : features, cibles, modificateurs, zone,
 * recharge), items d'éclaboussure d'une puce de zone (`withSplashItems`) et bonus que ses tirs posent sur moi (`selfGain`).
 */

export type ScaleStat = "strength" | "magic" | "fixed"

/**
 * Bonus de force qu'un tir d'arme pose sur son lanceur (features de force « sur le lanceur », `bookItemOf`). Moteur (`Attack.applyOnCell`) :
 * posé à chaque tir, après les effets précédents du même tir, facteur de zone 1 ; force brute (`EffectRawBuffStrength`) ou × (1 + science
 * / 100) (`EffectBuffStrength`) ; perd un tour au début de mon tour. Épée large : +40, 2 tours, cumulable. Sans critique, comme les boosts.
 */
export interface SelfBoost {
	/** Force moyenne gagnée par tir. */
	readonly gain: number
	/** Force au jet minimal (`minValue`) : un tir partage son jet entre ses effets (jet minimal d'un combo, `BeamKill.ts` `minRollOf`). */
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
 * `STEP_RELATIVE` ou `STEP_ABSOLUTE` (vulnérabilité posée sur moi : bouclier négatif, `EffectVulnerability` ; valeur négative : bouclier brut
 * posé sur moi, `EffectRawRelativeShield`, `EffectRawAbsoluteShield`, fiche 143 : épée, 8 % sur 2 tours, cumulable).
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
 * (ils ne la lisent pas) ; `low` : valeur minimale (jet minimal, `BeamKill.ts` `minRollOf`) ; `turns` : durée, le tour du lancer compris (elle perd un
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

/**
 * Caractéristique d'une entrave, ou `weapon` : état amputé (`ADD_STATE` 13, Sabre luisant, `RareEffects.ts`), valeur 1, jamais cumulable ; aux
 * phases qu'il couvre, la cible ne tire d'aucune arme (`BookEnemyModel.weakenedPartOf` : son plan relu sans ses armes). `contagion` : poison qui se
 * propage (`PROPAGATION` 43, Covid) : valeur d'un tick (× magie), `radius` ; je le reçois si ma case finale est à `radius` ou moins de sa cible
 * (`BookContagion.ts`).
 */
export type ShackleStat = EffectStat | "weapon" | "contagion"

/**
 * Entrave qu'un lancer pose sur sa cible (fiche 143 : `SHACKLE_*`, `RAW_SHACKLE_STRENGTH`, table `StatEffects.ts`) : caractéristique ôtée,
 * valeurs de base du jet (`min`, `max` ; × facteur de zone d'un item d'éclaboussure), amplifiées par la magie du lanceur (`scaled` ; moteur
 * `EffectShackle*` : round((v1 + jet × v2) × (1 + max(0, magie) / 100) × zone × critique)), durée (elle perd un tour au début de MON tour :
 * `turns` phases adverses, celle qui suit le lancer comprise), cumulable (`featureStacks` ; sinon un lancer du même item la remplace).
 * `weapon` : état amputé (`ShackleStat`).
 */
export interface ShackleStep {
	readonly stat: ShackleStat
	readonly min: number
	readonly max: number
	readonly scaled: boolean
	readonly turns: number
	readonly stacks: boolean
	/** Contagion (`ShackleStat`) : distance de propagation (moteur `Entity.endTurn`, `getEntitiesAround`). */
	readonly radius?: number
}

/** Identifiants officiels (`constant/get-all`) de l'attraction (EFFECT_ATTRACT = 46) et de la poussée (EFFECT_PUSH = 51). */
const ATTRACT_ID = 46
const PUSH_ID = 51
/** Échange de places (EFFECT_INVERT = 11, moteur `EffectPermutation`, `State.invertEntities`) : absent de l'objet `Effect` déclaré. */
export const INVERT_ID = 11
/** Répulsion (EFFECT_REPEL = 53, moteur `Attack.applyOnCell` : chaque entité de la zone sauf le lanceur repoussée de `value1` cases loin de lui). */
const REPEL_ID = 53
/** Soin brut (EFFECT_RAW_HEAL = 57) et vol de vie (EFFECT_STEAL_LIFE = 61, moteur `EffectStealLife` : la valeur totale de l'effet précédent). */
const RAW_HEAL_ID = 57
const STEAL_LIFE_ID = 61
/** Propagation (EFFECT_PROPAGATION = 43, moteur `Attack.applyOnCell` puis `Entity.endTurn`) : absente de l'objet `Effect` déclaré. */
export const PROPAGATION_ID = 43

/**
 * Caractéristiques d'une entrave que relit le faisceau : PM, PT, force, magie au danger de la phase adverse (`BeamShackle.weakeningOf`) ; sagesse
 * au soin et au vol de vie simulés de la cible (`BeamShackle.wisdomKeepOf`) ; agilité : rien.
 */
const BOUND_STATS: ReadonlySet<ShackleStat> = new Set<ShackleStat>(["mp", "tp", "strength", "magic", "wisdom", "weapon"])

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
	/** Plus petite valeur (`minValue`) de chaque feature DAMAGE, même rang que `hits` : jet minimal d'un coup (`BeamKill.ts` `minRollOf`) ; vide : poison pur. */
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
	 * Item d'ÉCLABOUSSURE (`withSplashItems`) : la puce ou l'arme de zone `of` lancée sur une case voisine de la cible, la cible à `distance` de la case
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
	/**
	 * Soin que chaque lancer rend à sa cible (fiche 142, b_laser : `HEAL` 50-60, cibles 31 ; moteur `EffectHeal`, après les dégâts du même lancer) :
	 * moyenne × (1 + sagesse du lanceur / 100) × critique (`BookDamage.castOf`), soin sur la durée compté en entier ; `rawHeal` : soin brut
	 * (`RAW_HEAL`, sans sagesse). La table le retranche des dégâts du lancer ; `BeamFacts.blowOf` le plafonne aux PV manquants de la cible après
	 * le coup, et rien si le tir la tue. Absents : aucun.
	 */
	readonly heal?: number
	readonly rawHeal?: number
	/**
	 * Entraves que chaque lancer pose sur sa cible (`ShackleStep`, fiche 143 : hache, PM ; destructeur, force) : hors de la table (aucun dégât) ;
	 * le faisceau les pose sur l'ennemi simulé (`BeamShackle.ts`) et relit sa part du danger aux phases qu'elles couvrent. Absent : aucune.
	 */
	readonly shackles?: readonly ShackleStep[]
	/**
	 * Mise à mort (fiche 145, `KILL`, `EffectKill`) : chaque lancer retire tous ses PV à la cible, sans bouclier, même invincible (`castOf` :
	 * `KILL_DAMAGE`, plafonné aux PV par `blowOf`). Absent : aucune.
	 */
	readonly kill?: true
	/**
	 * Vie max que chaque lancer retire à la cible (fiche 145, `NOVA_DAMAGE`, `EffectNovaDamage`) : moyenne × (1 + science du lanceur / 100), au
	 * plus ses PV manquants, 0 si elle est invincible ; aucun dégât. Le faisceau la retire de sa vie max simulée (`nextState`), qui plafonne son
	 * soin. Absente : aucune.
	 */
	readonly nova?: number
	/**
	 * Échange de places avec la cible (Inversion, `INVERT_ID` ; moteur `State.invertEntities` : je prends sa case, elle la mienne, avant ses
	 * autres effets) : jamais dans un combo ordinaire (`CombatBook.maskOf`) ; lu seulement comme un saut sur sa case, quand les tirs qui suivent
	 * la tuent à coup sûr (`BookSwap.ts`). Absent : aucun.
	 */
	readonly swap?: true
	/**
	 * Arme qui repousse sa cible (`REPEL`, Lance solaire : 4 cases loin de moi, 5 sur critique ; moteur `Attack.applyOnCell`, `Map.getRepelLastAvailableCell`) :
	 * le déplacement n'est pas simulé, donc rien ne la suit dans le tour (`CombatBook` : 2e arme d'un combo à deux armes ; `BeamFollow` : aucune
	 * suite après elle). Une puce qui repousse n'est pas au livre (`bookItemOf` null : les armes sont tirées après les puces). Absent : aucune.
	 */
	readonly repels?: true
	/**
	 * Soin moyen que chaque lancer me rend (features « sur le lanceur ») : soin brut (`RAW_HEAL`, Foudroyeur amélioré : 100) et vol de vie (`STEAL_LIFE`,
	 * fusil quantique : la vie max ôtée par l'effet qui le précède, `nova`, au plus les PV manquants de la cible, ici non plafonnée) ; sans critique.
	 * Crédité comme mon vol de vie (`BeamFacts.ownHealOf`), plafonné à mes PV manquants. Absent : aucun.
	 */
	readonly selfHeal?: number
}

/**
 * `items` suivis de leurs items d'éclaboussure : pour chaque puce ou arme de zone (`areaOffsets` de sa `ref` ; Lance-grenades, cercle 2 : deux
 * items, à 0,8 et 0,6), un item par distance de la zone au facteur > 0 (Éclair, cercle 1 : un item à 0,8). Laser et arme qui repousse : aucun. Mêmes coût, lancers, cooldown et statistique que la puce ; portée [0, portée
 * max + distance] (fiche 145 : la case visée est à portée, la cible jusqu'à `distance` plus loin), sans ligne de vue ni motif ni rayon
 * d'auto-touche : la géométrie réelle est vérifiée par couple de cases (`BookAim.ts`). `bare` : indices sans éclaboussure (entrave seule contre
 * les deux sortes de cible, `bookFor` : elle ne se lance que sur sa cible, `BeamBind.ts`).
 */
export function withSplashItems(items: readonly BookItem[], bare?: ReadonlySet<number>): BookItem[] {
	const all = [...items]
	items.forEach((item, of) => {
		if (item.ref === undefined || item.splash !== undefined || item.repels === true || bare?.has(of) === true) return
		let last = 0
		for (const [dx, dy] of areaOffsets(item.ref.area)) {
			const distance = Math.abs(dx) + Math.abs(dy)
			const factor = areaFactor(distance)
			if (factor <= 0 || distance === last) continue
			last = distance
			const { launchType: _launchType, ...rest } = item
			all.push({
				...rest, hits: item.hits.map((hit) => hit * factor), lows: item.lows.map((low) => low * factor), minRange: 0, maxRange: item.maxRange + distance,
				needsLos: false, selfRadius: 0,
				...(item.highs === undefined ? {} : { highs: item.highs.map((high) => high * factor) }),
				splash: { of, distance, factor }, ...(item.ticks === undefined ? {} : { ticks: item.ticks.map((tick) => tick * factor) }),
				...(item.heal === undefined ? {} : { heal: item.heal * factor }), ...(item.nova === undefined ? {} : { nova: item.nova * factor }), ...(item.rawHeal === undefined ? {} : { rawHeal: item.rawHeal * factor }),
				...(item.shackles === undefined ? {} : { shackles: item.shackles.map((step) => ({ ...step, min: step.min * factor, max: step.max * factor })) })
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
 * Item du jeu vers `BookItem`, ou null (aucun dégât, entrave jouée ni vie max ôtée, échange de places avec une invocation ou un allié, coût ou portée
 * invalides, aucun lancer permis) : mêmes exclusions que `toCandidate` ; échange avec un poireau ennemi : `swap` (`BookSwap.ts`). Tous les dégâts
 * sont supposés proportionnels à la force (comme `meanDamage`) : `stat` = "strength" ; le poison (pur ou d'un item mixte) à la magie (`ticks`).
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
	let kill = false
	let nova = 0
	let heal = 0
	let rawHeal = 0
	let self = null as SelfBoost | null
	const onMe: SelfStep[] = []
	const shackles: ShackleStep[] = []
	// Effet sur la cible qu'aucune branche ne lit : une entrave seule n'est alors pas jouée (`binds`).
	let unread = false
	let swap = false
	let repels = false
	let selfHeal = 0
	// Vie max ôtée par la feature précédente (`STEAL_LIFE` en rend la valeur au lanceur) ; 0 si la précédente est d'une autre sorte.
	let lastNova = 0
	// Distance de propagation des features suivantes (`PROPAGATION`, moteur `Attack.applyOnCell`) ; 0 : aucune.
	let propagate = 0
	for (const feature of item.features ?? []) {
		const novaBefore = lastNova
		lastNova = 0
		const mean = (feature.minValue + feature.maxValue) / 2
		// Sur le lanceur (`ON_CASTER`) : rien sur la cible. Dégâts, vulnérabilité et bouclier brut sur moi (`onMe`) ; bonus de force d'une arme (`self`).
		const onCaster = Number.isInteger(feature.modifiers) && (feature.modifiers & MODIFIER_ON_CASTER) !== 0
		const vulnerability = vulnerabilityKind(feature.type)
		// Bouclier brut sur moi (épée : `RAW_RELATIVE_SHIELD`, 8 %, 2 tours, cumulable ; fiche 143) : une vulnérabilité négative (`selfHurtOf`).
		const line = onCaster ? statEffectOf(feature.type) : null
		const guard = line === null || line.sign < 0 || line.scale !== "none" ? STEP_HIT
			: line.stat === "relative" ? STEP_RELATIVE : line.stat === "absolute" ? STEP_ABSOLUTE : STEP_HIT
		if (onCaster && mean > 0 && (feature.type === Effect.DAMAGE || isLifeDamageType(feature.type) || vulnerability !== STEP_HIT || guard !== STEP_HIT)) {
			onMe.push({
				kind: feature.type === Effect.DAMAGE ? STEP_HIT : isLifeDamageType(feature.type) ? STEP_LIFE : guard !== STEP_HIT ? guard : vulnerability,
				value: guard !== STEP_HIT ? -mean : mean, high: guard !== STEP_HIT ? -feature.maxValue : feature.maxValue, stacks: featureStacks(feature),
				turns: Math.max(1, Number.isFinite(feature.turns) ? feature.turns : 1)
			})
		} else if (onCaster && (feature.type === (Effect.RAW_HEAL ?? RAW_HEAL_ID) || feature.type === (Effect.STEAL_LIFE ?? STEAL_LIFE_ID))) {
			// Soin rendu au lanceur (moteur : facteur de zone 1, une fois par lancer) : soin brut fixe, ou vol de la vie max ôtée juste avant.
			selfHeal += feature.type === (Effect.STEAL_LIFE ?? STEAL_LIFE_ID) ? novaBefore : Math.max(0, mean)
		} else if (onCaster && !(!isChip && isStrengthBoostType(feature.type))) {
			continue
		} else if (!onCaster && !(allied ? reachesAlly(feature, summoned) : reachesTarget(feature, summoned))) {
			// Cibles de la feature (moteur `Attack.filterTarget`) : ni les ennemis, ni cette sorte de cible (invocation ou non) : rien sur elle.
			continue
		} else if (feature.type === INVERT_ID) {
			// Échange de places avec la cible (Inversion) : seulement sur un poireau ennemi, joué comme un saut sur sa case quand la suite la tue
			// (`BookSwap.ts`) ; sur une invocation ou un allié, hors du livre.
			if (allied || summoned) return null
			swap = true
		} else if (feature.type === Effect.DAMAGE || isLifeDamageType(feature.type)) {
			if (mean > 0) {
				hits.push(mean); lows.push(Math.max(0, feature.minValue)); highs.push(feature.maxValue)
				life.push(feature.type !== Effect.DAMAGE)
				// Seul `EffectDamage` lit le nombre de cibles (`multipliedTargets`).
				multiplied.push(feature.type === Effect.DAMAGE && Number.isInteger(feature.modifiers) && (feature.modifiers & MODIFIER_MULTIPLIED_BY_TARGETS) !== 0)
			}
		} else if ((feature.type === (Effect.PUSH ?? PUSH_ID) || feature.type === (Effect.ATTRACT ?? ATTRACT_ID)) && areaOffsets(infoOf(item).area).length === 0) {
			// Poussée, attraction (Gant de boxe, Grappin) d'un item sans zone autour : le livre le lance sur la case de sa cible (`useChip`), vers
			// laquelle le moteur la déplace (`Map.getPushLastAvailableCell`, `getAttractLastAvailableCell` : sur sa propre case, rien ne bouge).
		} else if (feature.type === (Effect.REPEL ?? REPEL_ID)) {
			// Répulsion : non simulée ; une arme ne la tire qu'en dernier (`repels`), une puce n'est pas au livre (tirée avant les armes).
			if (isChip) return null
			repels = true
		} else if (feature.type === killType()) {
			// Mise à mort (fiche 145) : tous les PV de la cible, quels que soient ses boucliers.
			kill = true
		} else if (feature.type === novaDamageType()) {
			// Vie max retirée (fiche 145) : × science du lanceur, ni force ni bouclier.
			if (mean > 0) {
				lastNova = mean * (1 + (Number.isFinite(science) && science > 0 ? science : 0) / 100)
				nova += lastNova
			}
		} else if (vulnerability !== STEP_HIT) {
			if (mean > 0) {
				poses.push({ kind: vulnerability, value: mean, low: Math.max(0, feature.minValue), stacks: featureStacks(feature),
					turns: Math.max(1, Number.isFinite(feature.turns) ? feature.turns : 1), at: hits.length })
			}
		} else if (isShackleType(feature.type) && feature.maxValue > 0 && feature.turns !== 0) {
			// Entrave sur la cible (fiche 143) : hors de la table, posée sur l'ennemi simulé ; durée -1 (permanente) : tout l'horizon.
			const shackle = statEffectOf(feature.type)!
			shackles.push({
				stat: shackle.stat, min: Math.max(0, feature.minValue), max: feature.maxValue, scaled: shackle.scale === "magic",
				turns: Number.isFinite(feature.turns) && feature.turns > 0 ? feature.turns : Number.POSITIVE_INFINITY, stacks: featureStacks(feature)
			})
		} else if (feature.type === addStateType() && feature.minValue === STATE_AMPUTATED && feature.turns !== 0) {
			// Amputation (Sabre luisant) : la cible ne tire plus d'arme aux phases adverses que l'état couvre ; posée sur l'ennemi simulé comme une entrave.
			shackles.push({ stat: "weapon", min: 1, max: 1, scaled: false, turns: feature.turns > 0 ? feature.turns : Number.POSITIVE_INFINITY, stacks: false })
		} else if (isHealType(feature.type) && mean > 0) {
			// Soin de la cible (b_laser) : rendu après les dégâts du lancer ; sur la durée, tous ses ticks (moteur `EffectHeal`).
			if (feature.type === Effect.HEAL) heal += mean * Math.max(1, Number.isFinite(feature.turns) ? feature.turns : 1)
			else rawHeal += mean
		} else if (feature.type === PROPAGATION_ID) {
			propagate = Math.max(0, Math.floor(feature.minValue))
		} else if (feature.type === Effect.POISON && mean > 0) {
			// Poison : `mean` points à chaque tour de la cible pendant `turns` tours (au moins 1).
			const turns = Math.max(1, Number.isFinite(feature.turns) ? feature.turns : 1)
			// Propagé (Covid) : à la fin de chaque tour de sa cible, posé sur toute entité à `propagate` ou moins (moi compris, `BookContagion.ts`).
			if (propagate > 0) {
				shackles.push({ stat: "contagion", min: Math.max(0, feature.minValue), max: feature.maxValue, scaled: true, turns, stacks: false, radius: propagate })
			}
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
		} else unread = true
	}
	const poison = hits.length === 0 && poisonHits.length > 0
	if (poison) hits.push(...poisonHits)
	const uses = isChip ? chipUsesOf(item as Chip) : maxUsesOf(item)
	// Un item qui ne fait que poser une vulnérabilité (j_laser) vaut par les coups qui la suivent ; une entrave seule (Tranquillisant), par le
	// danger relu de la phase adverse (`BeamBind.ts`), si elle ôte une caractéristique que ce danger lit et rien d'autre sur la cible ; une vie
	// max ôtée seule (Altération, Désintégration), par le soin adverse qu'elle plafonne (`BeamNext.nextState`), même voie.
	const binds = !unread && (nova > 0 || shackles.some((step) => BOUND_STATS.has(step.stat)))
	if ((hits.length === 0 && poses.length === 0 && !kill && !binds) || !Number.isInteger(item.cost) || item.cost <= 0 || uses <= 0 ||
		!Number.isFinite(item.minRange) || !Number.isFinite(item.maxRange)) return null
	return {
		ref: item, isWeapon: !isChip, hits, lows, highs, cost: item.cost, minRange: item.minRange, maxRange: item.maxRange,
		needsLos: item.needsLos, launchType: item.launchType, uses, stat: poison ? "magic" : "strength", ...(poison ? { poison } : {}),
		...(ticks.length > 0 ? { ticks } : {}), ...(poisonOnce && ticks.length > 0 ? { poisonOnce } : {}),
		...(!poison && life.includes(true) ? { life } : {}), ...(!poison && multiplied.includes(true) ? { multiplied } : {}),
		cooldown: isChip && Number.isFinite((item as Chip).cooldown) ? (item as Chip).cooldown : 0,
		selfRadius: isChip ? selfHitRadius(item as Chip) : 0, ...(self === null ? {} : { self }), ...(onMe.length === 0 ? {} : { onMe }),
		...(poses.length === 0 ? {} : { poses }), ...(heal > 0 ? { heal } : {}), ...(rawHeal > 0 ? { rawHeal } : {}),
		...(shackles.length === 0 ? {} : { shackles }), ...(kill ? { kill: true } : {}), ...(nova > 0 ? { nova } : {}), ...(swap ? { swap: true } : {}),
		...(repels && !isChip ? { repels: true } : {}), ...(selfHeal > 0 ? { selfHeal } : {})
	}
}

/**
 * Item qui ne fait rien sur une sorte de cible (`bookItemOf` null pour elle, pas pour l'autre) : mêmes coût, portées, lancers, effets sur
 * moi, sans dégâts ni poison ; la table ne le propose jamais (`CombatTable`, items bloqués). Garde les rangs des deux listes du livre.
 */
export function inertOf(item: BookItem): BookItem {
	const {
		poison: _poison, ticks: _ticks, poisonOnce: _once, life: _life, multiplied: _multiplied, poses: _poses, heal: _heal, rawHeal: _raw, shackles: _shackles, kill: _kill, nova: _nova, ...rest
	} = item
	return { ...rest, hits: [], lows: [], highs: [] }
}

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
