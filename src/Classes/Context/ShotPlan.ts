// @version:5.8
// file version: 30
import { MODIFIER_ON_CASTER, SELF_LEEK, TARGET_CASTER, areaOffsets, featureReaches, reachesTarget, selfBits, selfLaunchFactor } from "./ItemReach.js"

export {
	type AreaOffset, MODIFIER_ON_CASTER, TARGET_ALLIES, TARGET_CASTER, TARGET_ENEMIES, TARGET_NON_SUMMONS, TARGET_SUMMONS, areaFactor, areaOffsets,
	countsEntity, reachesAlly, reachesTarget
} from "./ItemReach.js"

/** Arme ou puce : les deux ont coût, portées, `features` ; seule la puce a un cooldown. */
export type ShotItem = Weapon | Chip

/**
 * Caractéristiques fixes d'un item, lues une fois par instance (`infoOf`). En combat, chacune est un accesseur natif facturé à chaque
 * accès (coût, portées, type de lancer, zone, utilisations, recharge de base : 15 opérations ; `needsLos` : 10) ; les items sont des
 * objets uniques du moteur (mis en pool), fixes sur le combat. Valeurs brutes, absentes comprises (objets factices des tests). Jamais
 * d'état : `currentCooldown`, `currentCooldownOf` restent lus sur l'item.
 */
export interface ItemInfo {
	readonly cost: number
	readonly minRange: number
	readonly maxRange: number
	readonly launchType: number | undefined
	readonly area: number | undefined
	readonly needsLos: boolean
	readonly maxUses: number | undefined
	/** Recharge de BASE (`Chip.cooldown`) ; undefined pour une arme. */
	readonly cooldown: number | undefined
}

const infoCache = new WeakMap<object, ItemInfo>()
const featuresCache = new WeakMap<object, readonly unknown[]>()

/** Caractéristiques fixes de l'item (voir `ItemInfo`), mémorisées par instance. */
export function infoOf(item: ShotItem): ItemInfo {
	let info = infoCache.get(item)
	if (info === undefined) {
		info = {
			cost: item.cost, minRange: item.minRange, maxRange: item.maxRange, launchType: item.launchType, area: item.area,
			needsLos: item.needsLos, maxUses: item.maxUses, cooldown: (item as Partial<Chip>).cooldown
		}
		infoCache.set(item, info)
	}
	return info
}

/** `item.features` (liste vide si absente), mémorisée par instance : 125 opérations natives par accès en combat. Ne pas la modifier. */
export function featuresOf<F = Feature>(item: { readonly features?: readonly F[] }): readonly F[] {
	let features = featuresCache.get(item) as readonly F[] | undefined
	if (features === undefined) {
		features = item.features ?? []
		featuresCache.set(item, features)
	}
	return features
}

/** Somme des dégâts moyens de base (sans force) d'un item : précalculée une fois par instance (singletons du jeu). */
const baseDamageCache = new WeakMap<object, number>()

export function baseMeanDamage(item: ShotItem): number {
	const cached = baseDamageCache.get(item)
	if (cached !== undefined) {
		return cached
	}
	let total = 0
	for (const feature of featuresOf(item)) {
		if (feature.type === Effect.DAMAGE) {
			total += (feature.minValue + feature.maxValue) / 2
		}
	}
	baseDamageCache.set(item, total)
	return total
}

/**
 * Dégâts moyens d'UN tir : dégâts de base × (1 + max(0, force) / 100) (moteur `EffectDamage` : une force négative ne réduit pas
 * les dégâts). Sans critique (pas de × 1,3), sans tenir compte de mes boucliers ni de ma résistance : valeur brute. `strength`
 * absent ou non fini → 0. Ne tient compte ni du poison ni des dégâts sur la durée (seules les features DAMAGE
 * comptent), ni de la zone d'effet. Les dégâts de base sont mis en cache par instance d'item (les features
 * d'un item ne changent pas pendant le combat).
 */
export function meanDamage(item: ShotItem, strength: number): number {
	return baseMeanDamage(item) * statFactor(strength)
}

/** Facteur d'une caractéristique qui amplifie un effet (force, magie) : 1 + max(0, valeur) / 100 ; non finie → 1. */
function statFactor(value: number): number {
	return 1 + (Number.isFinite(value) && value > 0 ? value : 0) / 100
}

/**
 * Gain moyen d'une caractéristique qu'apporte une puce à une entité de bits `bits` (`ItemReach.targetBits` ; défaut : son lanceur poireau,
 * `SELF_LEEK`) : ses features qui l'atteignent (`featureReaches` : cibles, « sur le lanceur »), de type `amplified` (× (1 + science du
 * lanceur / 100), moteur `EffectBuffStrength`, `EffectBuffTP`…) ou `raw` (non amplifiable) ; 0 si aucune. Sans le facteur de zone ni la
 * légalité du lancer (`ItemReach.castsOnSelf`, `launchAllowed`) : à l'appelant. Lancer sur la case de l'entité : PT et PM bruts multipliés par
 * les cibles × `ownCellTargets` (fiche 198). Durées : `statTurnsOf`.
 */
function statGainOf(chip: Chip, science: number, bits: number, amplified: number | undefined, raw: number): number {
	const amplifier = statFactor(science)
	let gain = 0
	for (const feature of featuresOf(chip)) {
		if (!featureReaches(feature, bits)) continue
		const mean = (feature.minValue + feature.maxValue) / 2
		if (feature.type === amplified) gain += mean * amplifier
		else if (feature.type === raw) gain += mean * ownCellTargets(feature)
	}
	return gain > 0 ? gain : 0
}

/**
 * Nombre de cibles qu'un lancer sur la case de l'entité qu'il atteint garantit à une feature de PT ou PM bruts multipliée par les cibles
 * (`MULTIPLIED_BY_TARGETS`) : seuls `EffectRawBuffTP` et `EffectRawBuffMP` lisent `targetCount` parmi les boosts (ni `EffectBuffTP`, ni
 * `EffectBuffMP`, ni force, agilité, résistance, sagesse brutes : relu au moteur, fiche 198). « Sur le lanceur » : 0, le moteur ne compte
 * jamais le lanceur (`Attack.applyOnCell`) ; sinon 1, l'entité visée. Les autres entités de la zone ne sont pas lues : borne basse, exacte
 * quand la zone n'en retient aucune autre (Convoitise, Précipitation lancées sur ma case). 1 pour toute autre feature.
 */
export function ownCellTargets(feature: Feature): number {
	const modifiers = Number.isInteger(feature.modifiers) ? feature.modifiers : 0
	if ((modifiers & MODIFIER_MULTIPLIED_BY_TARGETS) === 0) return 1
	if (feature.type !== (Effect.RAW_BUFF_TP ?? RAW_BUFF_TP_ID) && feature.type !== (Effect.RAW_BUFF_MP ?? RAW_BUFF_MP_ID)) return 1
	return (modifiers & MODIFIER_ON_CASTER) !== 0 ? 0 : 1
}

/** Durée en tours (la plus longue) des features `is` d'une puce qui atteignent une entité de bits `bits` ; 0 sans. */
function statTurnsOf(chip: Chip, bits: number, is: (type: number) => boolean): number {
	let turns = 0
	for (const feature of featuresOf(chip)) {
		if (is(feature.type) && featureReaches(feature, bits)) turns = Math.max(turns, Number.isFinite(feature.turns) ? feature.turns : 0)
	}
	return turns
}

/** Identifiants officiels (`Effect.java`, `constant/get-all`) des effets bruts si l'API ne les nomme pas : PM 31, PT 32, force 38, agilité 41. */
const RAW_BUFF_MP_ID = 31
const RAW_BUFF_TP_ID = 32
const RAW_BUFF_STRENGTH_ID = 38
const RAW_BUFF_AGILITY_ID = 41
/** Identifiant officiel de l'effet « puissance brute » (TYPE_RAW_BUFF_POWER = 52, `Effect.java`) si l'API ne le nomme pas. */
const RAW_BUFF_POWER_ID = 52

/** La feature est-elle un boost de force (`BUFF_STRENGTH` ou `RAW_BUFF_STRENGTH`) ? */
export function isStrengthBoostType(type: number): boolean {
	return type === Effect.BUFF_STRENGTH || type === (Effect.RAW_BUFF_STRENGTH ?? RAW_BUFF_STRENGTH_ID)
}

/** La feature est-elle un boost de puissance (`RAW_BUFF_POWER` : × (1 + puissance / 100) sur dégâts et poison, `EffectDamage`) ? */
export function isPowerBoostType(type: number): boolean {
	return type === (Effect.RAW_BUFF_POWER ?? RAW_BUFF_POWER_ID)
}

/** La feature est-elle un boost de PT (`BUFF_TP`, amplifié par la science, ou `RAW_BUFF_TP`, non amplifiable) ? */
export function isTpBoostType(type: number): boolean {
	return type === Effect.BUFF_TP || type === (Effect.RAW_BUFF_TP ?? RAW_BUFF_TP_ID)
}

/** La feature est-elle un boost de PM (`BUFF_MP`, amplifié par la science, ou `RAW_BUFF_MP`, non amplifiable) ? */
export function isMpBoostType(type: number): boolean {
	return type === Effect.BUFF_MP || type === (Effect.RAW_BUFF_MP ?? RAW_BUFF_MP_ID)
}

/** La feature est-elle un boost d'agilité (`BUFF_AGILITY`, amplifié par la science, ou `RAW_BUFF_AGILITY` : Étirement, non amplifiable) ? */
export function isAgilityBoostType(type: number): boolean {
	return type === Effect.BUFF_AGILITY || type === (Effect.RAW_BUFF_AGILITY ?? RAW_BUFF_AGILITY_ID)
}

/** Force qu'une puce apporte à l'entité `bits` (`statGainOf` : `BUFF_STRENGTH` amplifié, `RAW_BUFF_STRENGTH`), effective dès le tir qui suit. */
export function strengthBoostOf(chip: Chip, science: number, bits = SELF_LEEK): number {
	return statGainOf(chip, science, bits, Effect.BUFF_STRENGTH, Effect.RAW_BUFF_STRENGTH ?? RAW_BUFF_STRENGTH_ID)
}

/** PT par tour d'effet qu'une puce apporte à l'entité `bits` (`BUFF_TP`, `RAW_BUFF_TP`) ; hypothèse : ajoutés dès le lancer. */
export function tpBoostOf(chip: Chip, science: number, bits = SELF_LEEK): number {
	return statGainOf(chip, science, bits, Effect.BUFF_TP, Effect.RAW_BUFF_TP ?? RAW_BUFF_TP_ID)
}

/** PM qu'une puce apporte à l'entité `bits` (`BUFF_MP`, `RAW_BUFF_MP`) ; le moteur arrondit au plus proche, l'appelant tronque. */
export function mpBoostOf(chip: Chip, science: number, bits = SELF_LEEK): number {
	return statGainOf(chip, science, bits, Effect.BUFF_MP, Effect.RAW_BUFF_MP ?? RAW_BUFF_MP_ID)
}

/** Agilité qu'une puce apporte à l'entité `bits` (`BUFF_AGILITY`, `RAW_BUFF_AGILITY`) ; critique : agilité / 1000, × 1,3 (`CRITICAL_FACTOR`). */
export function agilityBoostOf(chip: Chip, science: number, bits = SELF_LEEK): number {
	return statGainOf(chip, science, bits, Effect.BUFF_AGILITY, Effect.RAW_BUFF_AGILITY ?? RAW_BUFF_AGILITY_ID)
}

/**
 * Force, PT et PM qu'une puce apporte à son lanceur, poireau ou invocation (`summoned`), quand il se la lance (ennemi : carte de danger,
 * `EnemyMemory`, `ThreatOptions`) : ses effets qui l'atteignent (`selfBits`) × le facteur du meilleur lancer qui l'atteint (`selfLaunchFactor` :
 * 0 si portée et zone l'excluent, Férocité). PM non arrondis (le moteur arrondit au plus proche).
 */
export function selfBoostOf(chip: Chip, science: number, summoned: boolean): { readonly strength: number; readonly tp: number; readonly mp: number } {
	const factor = selfLaunchFactor(infoOf(chip))
	if (factor === 0) return { strength: 0, tp: 0, mp: 0 }
	const bits = selfBits(summoned)
	return { strength: strengthBoostOf(chip, science, bits) * factor, tp: tpBoostOf(chip, science, bits) * factor, mp: mpBoostOf(chip, science, bits) * factor }
}

/** Durées (la plus longue, 0 sans) des boosts de PM, d'agilité, de PT et de force d'une puce sur l'entité `bits`. */
export const mpBoostTurns = (chip: Chip, bits = SELF_LEEK): number => statTurnsOf(chip, bits, isMpBoostType)
export const agilityBoostTurns = (chip: Chip, bits = SELF_LEEK): number => statTurnsOf(chip, bits, isAgilityBoostType)
export const tpBoostTurns = (chip: Chip, bits = SELF_LEEK): number => statTurnsOf(chip, bits, isTpBoostType)
export const strengthBoostTurns = (chip: Chip, bits = SELF_LEEK): number => statTurnsOf(chip, bits, isStrengthBoostType)

/** Identifiants officiels des vulnérabilités relative (TYPE_VULNERABILITY = 26) et absolue (27), `Effect.java`, si l'API ne les nomme pas. */
const VULNERABILITY_ID = 26
const ABSOLUTE_VULNERABILITY_ID = 27
/**
 * Modificateurs d'une feature (`Effect.java`) : cumulable, appliquée au seul lanceur, non remplaçable (ignorée si l'effet de l'item est déjà
 * là). Les deux premiers servent aussi au bonus qu'une arme pose sur son lanceur (`BookItem.bookItemOf`).
 */
export const MODIFIER_STACKABLE = 1
/**
 * Effet multiplié par le nombre de cibles de la zone (`Attack.applyOnCell` : `targetCount`), lu par `EffectDamage` et, parmi les boosts, par
 * `EffectRawBuffTP` et `EffectRawBuffMP` seuls (`ownCellTargets`).
 */
export const MODIFIER_MULTIPLIED_BY_TARGETS = 2
export const MODIFIER_NOT_REPLACEABLE = 8
/** Identifiant officiel des dégâts selon les PV du lanceur (TYPE_LIFE_DAMAGE = 28, `Effect.java`) si l'API ne le nomme pas. */
const LIFE_DAMAGE_ID = 28

/** La feature fait-elle des dégâts directs : `DAMAGE` ou `LIFE_DAMAGE` (dégâts selon les PV du lanceur) ? */
function isHitType(type: number): boolean {
	return type === Effect.DAMAGE || type === (Effect.LIFE_DAMAGE ?? LIFE_DAMAGE_ID)
}

/** Identifiant officiel du soin brut (`constant/get-all` : EFFECT_RAW_HEAL = 57, `EffectRawHeal` : sans sagesse) si l'API ne le nomme pas. */
const RAW_HEAL_ID = 57

/** La feature est-elle un soin (`HEAL`, `RAW_HEAL`) ? Carte de danger, livre et lecteur de soin (`ItemCare.ts`). */
export function isHealType(type: number): boolean {
	return type === Effect.HEAL || type === (Effect.RAW_HEAL ?? RAW_HEAL_ID)
}

/** La feature fait-elle des dégâts selon les PV du lanceur (`LIFE_DAMAGE`, `EffectLifeDamage`) ? Carte de danger et livre. */
export function isLifeDamageType(type: number): boolean {
	return type === (Effect.LIFE_DAMAGE ?? LIFE_DAMAGE_ID)
}

const multipliedCache = new WeakMap<object, boolean>()

/** L'item a-t-il une feature `DAMAGE` multipliée par le nombre de cibles (`MULTIPLIED_BY_TARGETS`) ? Mémorisé par instance. */
export function multipliesTargets(item: ShotItem): boolean {
	let found = multipliedCache.get(item)
	if (found === undefined) {
		found = featuresOf(item).some((feature) => feature.type === Effect.DAMAGE && Number.isInteger(feature.modifiers) &&
			(feature.modifiers & MODIFIER_MULTIPLIED_BY_TARGETS) !== 0)
		multipliedCache.set(item, found)
	}
	return found
}

/**
 * Cibles (`targets`) des features `DAMAGE` multipliées par le nombre de cibles (`MULTIPLIED_BY_TARGETS`) qui atteignent une cible de la
 * sorte `summoned` (`reachesTarget`) ; vide : l'item n'en a aucune. `targets` illisible : -1 (toute entité compte). Moteur
 * (`Attack.applyOnCell`, `EffectDamage`) : parmi les dégâts, seul `EffectDamage` lit `targetCount` (ni poison, ni vulnérabilité, ni `LIFE_DAMAGE`).
 */
export function multipliedTargets(item: ShotItem, summoned: boolean): number[] {
	if (!multipliesTargets(item)) return []
	const masks: number[] = []
	for (const feature of featuresOf(item)) {
		if (feature.type !== Effect.DAMAGE || !Number.isInteger(feature.modifiers) || (feature.modifiers & MODIFIER_MULTIPLIED_BY_TARGETS) === 0) continue
		if (reachesTarget(feature, summoned)) masks.push(Number.isInteger(feature.targets) ? feature.targets : -1)
	}
	return masks
}

/**
 * Un nouveau lancer du même item augmente-t-il l'effet déjà posé ? Moteur (`Effect.createEffect`, `Attack.applyOnCell`) : cumulable
 * (`STACKABLE`) oui ; sinon il remplace celui du même item ; non remplaçable (`NOT_REPLACEABLE`) : il n'est pas reposé. Modificateurs
 * illisibles (objets factices) : cumulable.
 */
export function featureStacks(feature: Feature): boolean {
	const modifiers = feature.modifiers
	return !Number.isInteger(modifiers) || ((modifiers & MODIFIER_STACKABLE) !== 0 && (modifiers & MODIFIER_NOT_REPLACEABLE) === 0)
}

/** Type de vulnérabilité d'une feature : `STEP_ABSOLUTE`, `STEP_RELATIVE`, ou `STEP_HIT` (0) si elle n'en est pas une. Carte et livre. */
export function vulnerabilityKind(type: number): number {
	return type === (Effect.ABSOLUTE_VULNERABILITY ?? ABSOLUTE_VULNERABILITY_ID) ? STEP_ABSOLUTE
		: type === (Effect.VULNERABILITY ?? VULNERABILITY_ID) ? STEP_RELATIVE : STEP_HIT
}

/**
 * L'item menace-t-il un ennemi de son lanceur (invocation ou non, `reachesTarget`) : dégâts (`DAMAGE`, valeur max > 0), poison,
 * dégâts selon ses PV (`LIFE_DAMAGE`) ou vulnérabilité (moyenne > 0) ? Filtre des armes et puces ennemies de la carte de danger
 * (`EnemyMemory.enemyInputs`).
 */
export function threatens(item: ShotItem): boolean {
	for (const feature of featuresOf(item)) {
		const offensive = feature.type === Effect.DAMAGE ? feature.maxValue > 0
			: (feature.type === Effect.POISON || isHitType(feature.type) || vulnerabilityKind(feature.type) !== STEP_HIT) &&
				feature.minValue + feature.maxValue > 0
		if (offensive && (reachesTarget(feature, false) || reachesTarget(feature, true))) return true
	}
	return false
}

/**
 * Rayon d'auto-touche d'une puce de zone : distance de Manhattan à la cible jusqu'à laquelle le lanceur peut se trouver dans la
 * zone centrée sur la cible (la plus grande distance des cases de `areaOffsets`) ; une puce n'est jamais lancée d'une case à cette
 * distance ou moins (livre : `CombatBook`, plan conjoint, plan B) : cercles 1-3 : 1 à 3, plus 2-3 : 2, 3, X 1-3 : 2, 4, 6, carrés
 * 1-2 : 2, 4. Case seule, laser, premier en ligne, `area` absent ou inconnu : 0. Renvoie 0 si chaque effet
 * exclut le lanceur : `targets` sans le bit `TARGET_CASTER` = 4 (filtre `Attack.filterTarget` du moteur) ; Foudre : 27. Éclair
 * (flash) : `area` 3, `targets` 31 (API publique `chip/get-all`) : rayon 1, lanceur touché en combat (55080670 tour 9 : 89 PV sur
 * Kassbi pour 50 sur la cible). `targets` illisible : lanceur supposé touché. Non vérifié en combat : valeurs de `area` et `targets`
 * lues par l'API TypeScript.
 */
export function selfHitRadius(chip: Chip): number {
	const offsets = areaOffsets(infoOf(chip).area)
	const last = offsets[offsets.length - 1]
	const radius = last === undefined ? 0 : Math.abs(last[0]) + Math.abs(last[1])
	if (radius === 0 || featuresOf(chip).every((feature) =>
		Number.isInteger(feature.targets) && (feature.targets & TARGET_CASTER) === 0)) return 0
	return radius
}

/**
 * Plafond d'utilisations par tour : `maxUses` absent ou non numérique → illimité (Infinity) ; < 0 (doc :
 * « -1 s'il n'y a pas de limite ») → illimité ; sinon la valeur (0 = aucune utilisation, lu littéralement).
 */
export function maxUsesOf(item: ShotItem): number {
	const maxUses = infoOf(item).maxUses
	if (typeof maxUses !== "number" || Number.isNaN(maxUses) || maxUses < 0) {
		return Number.POSITIVE_INFINITY
	}
	return Math.floor(maxUses)
}

/**
 * Lancers d'une puce dans un même tour : `maxUsesOf` si son cooldown de BASE (`Chip.cooldown`, distinct de
 * `currentCooldown`) vaut 0 ; sinon 1 (0 si `maxUses` vaut 0). Cooldown de base inconnu (absent, non numérique)
 * ou infini (< 0) : 1, lecture prudente. Combat 54965081 : l'ennemi lance deux fois la même puce dans un tour.
 */
export function chipUsesOf(chip: Chip): number {
	const limit = maxUsesOf(chip)
	return infoOf(chip).cooldown === 0 ? limit : Math.min(1, limit)
}

/** Étape d'un lancer (`ShotStep.kind`) : coup de dégâts, vulnérabilité absolue (points par coup), relative (% par coup). */
export const STEP_HIT = 0
export const STEP_ABSOLUTE = 1
export const STEP_RELATIVE = 2

/**
 * Étape d'un lancer, dans l'ordre des features de l'item (moteur `Attack.applyOnCell`) : un coup de dégâts moyens (`value`, avant la
 * vulnérabilité), ou une vulnérabilité posée sur la cible (moteur : bouclier négatif, `value` sans caractéristique : `EffectVulnerability`).
 */
export interface ShotStep {
	readonly kind: number
	readonly value: number
	/** Vulnérabilité : cumulable à chaque lancer ; faux (non cumulable ou non remplaçable) : un lancer suivant ne l'augmente pas. */
	readonly stacks: boolean
}

/**
 * Coups identiques d'un plan ennemi sur ma case (moteur `EffectDamage`) : `count` coups de valeur moyenne `amount` avant mes boucliers ;
 * `shielded` faux pour un tick de poison (aucun bouclier ne le réduit, `EffectPoison`) ; `relative` (%) et `absolute` : vulnérabilité
 * que le plan a posée sur moi AVANT ces coups (bouclier négatif : dégâts en plus), absente : 0. Le livre y retire mes boucliers coup
 * par coup : max(0, amount × (1 − (mon relatif − relative) / 100) − (mon absolu − absolute)).
 */
export interface ShotHit {
	readonly amount: number
	readonly count: number
	readonly shielded: boolean
	readonly relative?: number
	readonly absolute?: number
}

/** Un item offensif prêt à être planifié (valeurs déjà calculées une fois par ennemi). */
export interface ShotCandidate {
	readonly item: ShotItem
	readonly isChip: boolean
	/** Dégâts moyens d'un tir (voir `meanDamage`). */
	readonly damage: number
	/** Coût en PT (> 0 et fini). */
	readonly cost: number
	/** Utilisations maximales dans un plan : arme = `maxUsesOf` ; puce = `chipUsesOf`. Peut valoir Infinity. */
	readonly uses: number
	/** Dégâts par PT. */
	readonly ratio: number
	/** Coups de dégâts d'un lancer (features DAMAGE : chacun gagne la vulnérabilité absolue) ; absent : 1. Carte de danger. */
	readonly hits?: number
	/** Valeur moyenne de chaque coup de dégâts d'un lancer, dans l'ordre des features (`threatCandidate`) ; absent : coups inconnus. */
	readonly amounts?: readonly number[]
	/** Étapes d'un lancer qui pose une vulnérabilité sur la cible (`threatCandidate`) ; absent : il n'en pose aucune. */
	readonly steps?: readonly ShotStep[]
	/** Part de `damage` qui est du poison cumulable (par lancer, son 1er tick) : ni boucliers ni vulnérabilité ne la changent. Absent : 0. */
	readonly poison?: number
	/** Poison non cumulable (ou non remplaçable), 1er tick : compté une fois par plan, au premier lancer (`stacks`). Absent : 0. */
	readonly poisonOnce?: number
	/** Ticks suivants du poison cumulable d'un lancer : [au début de mon 2e tour suivant, 3e…] ; absent : aucun. */
	readonly later?: readonly number[]
	/** Ticks suivants du poison non cumulable, une fois par plan ; absent : aucun. */
	readonly laterOnce?: readonly number[]
	/**
	 * Soin qu'un lancer rend à sa cible après ses coups (b_laser ennemi sur moi, fiche 142 ; `EffectHeal` × (1 + sagesse du lanceur / 100), sans
	 * critique comme le reste de la carte) : retranché de `damage` ; son dernier lancer du plan n'en rend pas (il peut me tuer : rien si le tir
	 * tue), compté une fois comme `poisonOnce` ; dans les coups (`addHits`), un bouclier en plus sur le dernier coup des autres lancers. Absent : 0.
	 */
	readonly heal?: number
}

/** Ajoute `times` × `ticks` à `into`, tick par tick (tableaux de longueurs différentes). */
export function addTicks(into: number[], ticks: readonly number[] | undefined, times = 1): void {
	if (ticks === undefined || times === 0) return
	for (let i = 0; i < ticks.length; i++) into[i] = (into[i] ?? 0) + ticks[i]! * times
}

/**
 * Candidat offensif, ou null s'il n'a aucun dégât, un coût invalide (≤ 0 ou non fini : évite les divisions
 * par zéro et les tirs infinis) ou aucune utilisation permise. Une puce sans cooldown de base est utilisable
 * plusieurs fois par plan, les autres une seule (`chipUsesOf`) ; `maxUses` = 0 l'exclut.
 */
export function toCandidate(item: ShotItem, isChip: boolean, strength: number): ShotCandidate | null {
	return candidateOf(item, isChip, meanDamage(item, strength))
}

/**
 * Candidat d'un item ENNEMI dans la carte de danger, lu feature par feature (moteur `Attack.applyOnCell`) ; seules comptent celles qui
 * atteignent la cible (`reachesTarget` : ni au seul lanceur, cibles qui incluent les ennemis et la sorte de la cible, bulbe ou non) :
 * - `DAMAGE` : moyenne × (1 + max(0, force) / 100) × (1 + puissance / 100) (`EffectDamage`), un coup chacune (`hits`) ; multipliée par
 *   le nombre de cibles (`MULTIPLIED_BY_TARGETS`) : × `targets` (entités de la zone que ses cibles comptent, moi compris : l'appelant) ;
 * - `LIFE_DAMAGE` : moyenne / 100 × PV du lanceur (`life`) × (1 + puissance / 100), sans force (`EffectLifeDamage`), un coup que les
 *   boucliers et la vulnérabilité réduisent ou relèvent comme `DAMAGE` ;
 * - `POISON` : un tick = moyenne × (1 + max(0, magie) / 100) × (1 + puissance / 100) (`EffectPoison`), ni boucliers ni vulnérabilité,
 *   au début de chaque tour de la cible pendant max(1, tours) tours (`Entity.startTurn`) : le 1er tick, avant mon prochain tour, compte
 *   dans les dégâts du plan ; les suivants vont dans `later`. Cumulable : à chaque lancer (`poison`, compris dans `damage`), sinon une
 *   fois (`poisonOnce`, `laterOnce`) ;
 * - vulnérabilités (`steps`) : moyenne, sans caractéristique (`EffectVulnerability`, `EffectAbsoluteVulnerability`).
 * Un item qui ne fait que poser une vulnérabilité ou un poison non cumulable est un candidat (`damage` peut valoir 0).
 * - `HEAL` qui atteint la cible (b_laser) : moyenne × (1 + sagesse / 100) × ses tours (`heal`) ; `RAW_HEAL` : moyenne.
 * `strength`, `magic`, `power`, `life`, `wisdom` non finis : 0 ; `targets` ≤ 1 : 1 (entier fini, `targetCount`).
 */
export function threatCandidate(
	item: ShotItem, isChip: boolean, strength: number, summoned: boolean, magic = 0, power = 0, life = 0, targets = 1, wisdom = 0
): ShotCandidate | null {
	const amplified = 1 + (Number.isFinite(power) ? power : 0) / 100
	const factor = statFactor(strength) * amplified
	const poisonFactor = statFactor(magic) * amplified
	const steps: ShotStep[] = []
	const amounts: number[] = []
	const later: number[] = []
	const laterOnce: number[] = []
	let hits = 0
	let direct = 0
	let poison = 0
	let poisonOnce = 0
	let heal = 0
	let vulnerable = false
	for (const feature of featuresOf(item)) {
		if (!reachesTarget(feature, summoned)) continue
		const mean = (feature.minValue + feature.maxValue) / 2
		// Coup direct : `DAMAGE` (modificateurs illisibles des objets factices : `undefined & 2` vaut 0, non multipliée), `LIFE_DAMAGE` ; NaN sinon.
		const value = feature.type === Effect.DAMAGE
			? (targets > 1 && (feature.modifiers & MODIFIER_MULTIPLIED_BY_TARGETS) !== 0 ? mean * factor * targets : mean * factor)
			: feature.type === (Effect.LIFE_DAMAGE ?? LIFE_DAMAGE_ID) ? mean / 100 * (Number.isFinite(life) && life > 0 ? life : 0) * amplified : Number.NaN
		if (value === value) {
			hits++
			direct += value
			amounts.push(value)
			steps.push({ kind: STEP_HIT, value, stacks: false })
			continue
		}
		if (!(mean > 0)) continue
		if (feature.type === Effect.POISON) {
			const tick = mean * poisonFactor
			const ticks = Math.max(1, Number.isFinite(feature.turns) ? feature.turns : 1)
			const cumulative = featureStacks(feature)
			if (cumulative) poison += tick
			else poisonOnce += tick
			addTicks(cumulative ? later : laterOnce, new Array<number>(ticks - 1).fill(tick))
			continue
		}
		if (isHealType(feature.type)) {
			heal += feature.type !== Effect.HEAL ? mean
				: mean * Math.max(0, 1 + (Number.isFinite(wisdom) ? wisdom : 0) / 100) * Math.max(1, Number.isFinite(feature.turns) ? feature.turns : 1)
			continue
		}
		const kind = vulnerabilityKind(feature.type)
		if (kind === STEP_HIT) continue
		steps.push({ kind, value: mean, stacks: featureStacks(feature) })
		vulnerable = true
	}
	const candidate = candidateOf(item, isChip, direct + poison - heal, vulnerable || poisonOnce > 0)
	if (candidate === null) return null
	return {
		...candidate, hits, amounts, ...(heal > 0 ? { heal } : {}), ...(vulnerable ? { steps } : {}), ...(poison > 0 ? { poison } : {}), ...(poisonOnce > 0 ? { poisonOnce } : {}),
		...(later.length > 0 ? { later } : {}), ...(laterOnce.length > 0 ? { laterOnce } : {})
	}
}

/** `allowZero` : l'item pose une vulnérabilité ou un poison non cumulable, il reste candidat sans dégâts par lancer (jamais négatifs). */
function candidateOf(item: ShotItem, isChip: boolean, damage: number, allowZero = false): ShotCandidate | null {
	const cost = infoOf(item).cost
	if (!(damage > 0 || (allowZero && damage >= 0)) || !Number.isFinite(cost) || cost <= 0) {
		return null
	}
	const uses = isChip ? chipUsesOf(item as Chip) : maxUsesOf(item)
	if (uses <= 0) {
		return null
	}
	return { item, isChip, damage, cost, uses, ratio: damage / cost }
}

/** Tri par dégâts/PT décroissant, stable (à égalité l'ordre d'origine est conservé). */
export function sortByRatio(candidates: readonly ShotCandidate[]): ShotCandidate[] {
	return candidates
		.map((candidate, index) => ({ candidate, index }))
		.sort((a, b) => b.candidate.ratio - a.candidate.ratio || a.index - b.index)
		.map((entry) => entry.candidate)
}

/** Une combinaison réalisable avec les PT : jamais la somme de tirs concurrents. */
export interface ShotPlan {
	/** Dégâts totaux (puces + tirs d'arme). */
	readonly damage: number
	readonly weapon: Weapon | null
	readonly weaponShots: number
	/** Une entrée par lancer : une puce sans cooldown peut y figurer plusieurs fois. */
	readonly chips: readonly Chip[]
	/** PT dépensés par le plan. */
	readonly tpUsed: number
	/** Ticks suivants du poison du plan (`ShotCandidate.later`), hors `damage` : [au début de mon 2e tour suivant, 3e…] ; absent : aucun. */
	readonly later?: readonly number[]
	/** Coups du plan (`ShotHit`), dans l'ordre joué ; absent si un de ses candidats n'a pas ses coups (`ShotCandidate.amounts`). */
	readonly hits?: readonly ShotHit[]
}

export const EMPTY_PLAN: ShotPlan = { damage: 0, weapon: null, weaponShots: 0, chips: [], tpUsed: 0 }

/** État du sac à dos pour un coût EXACT : dégâts, tirs d'arme, et dernier groupe de lancers d'une puce (`source`, chaîné). */
interface ShotState {
	readonly damage: number
	readonly shots: number
	readonly source: ShotCandidate | null
	readonly casts: number
	readonly previous: ShotState | null
}

/**
 * Coups de `times` lancers d'un candidat (`ShotHit`) ajoutés à `into`, sous la vulnérabilité `relative` / `absolute` déjà posée : chaque
 * coup de dégâts, le tick de poison cumulable de chaque lancer et, une fois, celui du poison non cumulable. Faux si ses coups sont inconnus.
 */
function addHits(into: ShotHit[], candidate: ShotCandidate, times: number, relative = 0, absolute = 0): boolean {
	if (candidate.amounts === undefined) return false
	if (times <= 0) return true
	const vulnerable = relative !== 0 || absolute !== 0 ? { relative, absolute } : {}
	const heal = candidate.heal ?? 0
	const amounts = candidate.amounts
	amounts.forEach((amount, j) => {
		// Soin du lancer sur moi après ses coups (`ShotCandidate.heal`) : un bouclier de plus sur son dernier coup, sauf au dernier lancer.
		if (heal > 0 && j === amounts.length - 1 && times > 1) {
			into.push({ amount, count: times - 1, shielded: true, relative, absolute: absolute - heal })
			into.push({ amount, count: 1, shielded: true, ...vulnerable })
		} else into.push({ amount, count: times, shielded: true, ...vulnerable })
	})
	if ((candidate.poison ?? 0) > 0) into.push({ amount: candidate.poison!, count: times, shielded: false })
	if ((candidate.poisonOnce ?? 0) > 0) into.push({ amount: candidate.poisonOnce!, count: 1, shielded: false })
	return true
}

/** Ticks suivants du poison de `times` lancers d'un candidat (cumulable × lancers, non cumulable une fois), ajoutés à `into`. */
function addLater(into: number[], candidate: ShotCandidate, times: number): void {
	if (times <= 0) return
	addTicks(into, candidate.later, times)
	addTicks(into, candidate.laterOnce)
}

/**
 * Meilleur plan pour `tp` PT avec les seuls items UTILISABLES depuis la case de tir considérée.
 *
 * - `weapon` : l'arme si elle touche la cible depuis cette case, sinon null.
 * - `chips` : puces offensives prêtes qui touchent la cible depuis cette case.
 *
 * Maximum EXACT des dégâts (sac à dos borné sur les PT, une entrée par coût exact) : tirs d'arme ≤ `uses`,
 * lancers de chaque puce ≤ `uses` (1 avec un cooldown de base, voir `chipUsesOf`). Jamais moins que l'arme seule
 * ni qu'une puce de chaque. À dégâts égaux : le moins de PT, puis l'arme et les premières puces de la liste.
 * Un item au coût non entier est ignoré (les coûts du jeu sont entiers). Coût : Σ puces PT × lancers possibles.
 * Un candidat qui pose une vulnérabilité (`steps`) : maximum exact sur les lancers ET leur ordre (`vulnerablePlan`).
 */
export function planShots(tp: number, weapon: ShotCandidate | null, chips: readonly ShotCandidate[]): ShotPlan {
	const budget = Number.isFinite(tp) && tp > 0 ? Math.floor(tp) : 0
	if (weapon?.steps !== undefined || chips.some((chip) => chip.steps !== undefined)) {
		return vulnerablePlan(budget, weapon, chips)
	}
	return plainPlan(budget, weapon, chips)
}

/** Ce qu'un candidat compte une fois s'il est lancé : poison non cumulable, soin que son dernier lancer ne rend pas (`ShotCandidate.heal`). */
const onceOf = (candidate: ShotCandidate): number => (candidate.poisonOnce ?? 0) + (candidate.heal ?? 0)

/**
 * Sac à dos de `planShots` sans vulnérabilité : dégâts additifs, un lancer vaut `damage` quel que soit l'ordre, plus `poisonOnce` une
 * fois pour un item lancé au moins une fois (sac à dos par groupe : chaque item est traité une fois, tous ses nombres de lancers).
 */
function plainPlan(budget: number, weapon: ShotCandidate | null, chips: readonly ShotCandidate[], relative = 0, absolute = 0): ShotPlan {
	let states: Array<ShotState | undefined> = new Array(budget + 1)
	states[0] = { damage: 0, shots: 0, source: null, casts: 0, previous: null }
	if (weapon !== null && Number.isInteger(weapon.cost)) {
		const limit = Math.min(Math.floor(budget / weapon.cost), weapon.uses)
		const once = onceOf(weapon)
		for (let shots = 1; shots <= limit; shots++) {
			states[shots * weapon.cost] = { damage: shots * weapon.damage + once, shots, source: null, casts: 0, previous: null }
		}
	}
	for (const chip of chips) {
		const cost = chip.cost
		if (!Number.isInteger(cost) || cost > budget) {
			continue
		}
		const limit = Math.min(Math.floor(budget / cost), chip.uses)
		const once = onceOf(chip)
		const next = states.slice()
		for (let spent = cost; spent <= budget; spent++) {
			let best = states[spent]
			for (let casts = 1; casts <= limit && casts * cost <= spent; casts++) {
				const previous = states[spent - casts * cost]
				if (previous === undefined) {
					continue
				}
				const damage = previous.damage + casts * chip.damage + once
				if (best === undefined || damage > best.damage) {
					best = { damage, shots: previous.shots, source: chip, casts, previous }
				}
			}
			next[spent] = best
		}
		states = next
	}
	let best = states[0]!
	let tpUsed = 0
	for (let spent = 1; spent <= budget; spent++) {
		const state = states[spent]
		if (state !== undefined && state.damage > best.damage) {
			best = state
			tpUsed = spent
		}
	}
	if (!(best.damage > 0)) {
		return EMPTY_PLAN
	}
	const groups: ShotState[] = []
	for (let state: ShotState | null = best; state !== null; state = state.previous) {
		groups.push(state)
	}
	const picked: Chip[] = []
	const later: number[] = []
	const hits: ShotHit[] = []
	let known = true
	if (weapon !== null) { addLater(later, weapon, best.shots); known = addHits(hits, weapon, best.shots, relative, absolute) }
	for (let i = groups.length - 1; i >= 0; i--) {
		const group = groups[i]!
		if (group.source === null) continue
		for (let cast = 0; cast < group.casts; cast++) {
			picked.push(group.source.item as Chip)
		}
		addLater(later, group.source, group.casts)
		known = addHits(hits, group.source, group.casts, relative, absolute) && known
	}
	return {
		damage: best.damage,
		weapon: best.shots > 0 && weapon !== null ? (weapon.item as Weapon) : null,
		weaponShots: best.shots,
		chips: picked,
		tpUsed,
		...(later.length > 0 ? { later } : {}),
		...(known ? { hits } : {})
	}
}

/** Item de `vulnerablePlan` qui pose une vulnérabilité : candidat, arme ou puce, lancers permis dans le budget. */
interface PosingEntry {
	readonly candidate: ShotCandidate
	readonly weapon: boolean
	readonly limit: number
	/** Vulnérabilité cumulable posée par un lancer : absolue, relative. */
	readonly stackAbsolute: number
	readonly stackRelative: number
	/** Vulnérabilité non cumulable en place après un lancer (la dernière posée) : absolue, relative. */
	readonly onceAbsolute: number
	readonly onceRelative: number
}

function posingEntry(candidate: ShotCandidate, weapon: boolean, limit: number): PosingEntry {
	let stackAbsolute = 0
	let stackRelative = 0
	let onceAbsolute = 0
	let onceRelative = 0
	for (const step of candidate.steps!) {
		if (step.kind === STEP_ABSOLUTE) {
			if (step.stacks) stackAbsolute += step.value
			else onceAbsolute = step.value
		} else if (step.kind === STEP_RELATIVE) {
			if (step.stacks) stackRelative += step.value
			else onceRelative = step.value
		}
	}
	return { candidate, weapon, limit, stackAbsolute, stackRelative, onceAbsolute, onceRelative }
}

/**
 * Dégâts d'un lancer sans vulnérabilité propre sous une vulnérabilité absolue `absolute` et relative `relative` (%) déjà posées : ses
 * coups directs la gagnent, pas son poison (`EffectPoison` ne lit aucun bouclier).
 */
function exposedCandidate(candidate: ShotCandidate, absolute: number, relative: number): ShotCandidate {
	if (absolute === 0 && relative === 0) return candidate
	const poison = candidate.poison ?? 0
	const heal = candidate.heal ?? 0
	const damage = (candidate.damage - poison + heal) * (1 + relative / 100) + absolute * (candidate.hits ?? 1) + poison - heal
	return { ...candidate, damage, ratio: damage / candidate.cost }
}

/**
 * Plan exact quand un candidat pose une vulnérabilité sur la cible. Moteur (`EffectDamage`, `EffectVulnerability`,
 * `EffectAbsoluteVulnerability`) : une vulnérabilité est un bouclier négatif, un coup vaut d × (1 + relative / 100) + absolue, avec
 * celle posée AVANT lui : l'ordre des lancers compte ; cumulable, chaque lancer l'augmente ; sinon un lancer suivant du même item la
 * remplace. Le poison ne la lit pas. Un lancer qui n'en pose pas gagne celle de tous les autres s'il vient après eux : il vient après.
 * Les lancers qui en posent sont ordonnés au mieux par programmation dynamique sur leurs nombres de lancers (la vulnérabilité avant un
 * lancer ne dépend que de ces nombres), puis, pour chaque vecteur de nombres, le sac à dos des autres (`plainPlan`) se fait aux
 * dégâts relevés par la vulnérabilité finale. Coût : Π (lancers permis + 1) vecteurs, un `plainPlan` chacun ; sans candidat qui
 * en pose une, `planShots` n'y passe pas. À dégâts égaux : le moins de PT, puis le premier vecteur (le moins de lancers qui en posent).
 */
function vulnerablePlan(budget: number, weapon: ShotCandidate | null, chips: readonly ShotCandidate[]): ShotPlan {
	const posing: PosingEntry[] = []
	let plainWeapon: ShotCandidate | null = null
	const plainChips: ShotCandidate[] = []
	const limitOf = (candidate: ShotCandidate): number => Math.min(Math.floor(budget / candidate.cost), candidate.uses)
	if (weapon !== null && Number.isInteger(weapon.cost)) {
		if (weapon.steps === undefined) plainWeapon = weapon
		else if (limitOf(weapon) > 0) posing.push(posingEntry(weapon, true, limitOf(weapon)))
	}
	for (const chip of chips) {
		if (!Number.isInteger(chip.cost) || chip.cost > budget) continue
		if (chip.steps === undefined) plainChips.push(chip)
		else if (limitOf(chip) > 0) posing.push(posingEntry(chip, false, limitOf(chip)))
	}
	const strides: number[] = []
	let size = 1
	for (const entry of posing) {
		strides.push(size)
		size *= entry.limit + 1
	}
	// Vecteur v (base mixte, chiffre j = lancers de posing[j]) : PT dépensés (NaN au-delà du budget), meilleurs dégâts de ces lancers
	// dans le meilleur ordre, dernier lancer de ce meilleur ordre.
	const spent: number[] = new Array(size).fill(Number.NaN)
	const value: number[] = new Array(size).fill(Number.NaN)
	const last: number[] = new Array(size).fill(-1)
	const counts: number[] = posing.map(() => 0)
	const exposure = (absolute: boolean): number => {
		let total = 0
		posing.forEach((entry, j) => {
			const n = counts[j]!
			total += absolute ? entry.stackAbsolute * n + (n > 0 ? entry.onceAbsolute : 0) : entry.stackRelative * n + (n > 0 ? entry.onceRelative : 0)
		})
		return total
	}
	let bestTotal = 0
	let bestTp = 0
	let bestVector = -1
	let bestRest: ShotPlan = EMPTY_PLAN
	for (let v = 0; v < size; v++) {
		if (v > 0) {
			// Compteur en base mixte : counts = chiffres de v.
			for (let j = 0; j < posing.length; j++) {
				if (counts[j]! < posing[j]!.limit) { counts[j]!++; break }
				counts[j] = 0
			}
			const first = counts.findIndex((n) => n > 0)
			const previousSpent = spent[v - strides[first]!]!
			const cost = previousSpent + posing[first]!.candidate.cost
			if (!(cost <= budget)) continue
			spent[v] = cost
			for (let j = 0; j < posing.length; j++) {
				if (counts[j] === 0 || Number.isNaN(value[v - strides[j]!]!)) continue
				// Lancer j joué en dernier : vulnérabilité posée par les autres (vecteur sans ce lancer), puis ses étapes dans l'ordre.
				counts[j]!--
				let absolute = exposure(true)
				let relative = exposure(false)
				const entry = posing[j]!
				let onceAbsolute = counts[j]! > 0 ? entry.onceAbsolute : 0
				let onceRelative = counts[j]! > 0 ? entry.onceRelative : 0
				// Poison du lancer : hors vulnérabilité ; non cumulable, compté au premier lancer seulement.
				let damage = value[v - strides[j]!]! + (entry.candidate.poison ?? 0) + (counts[j] === 0 ? onceOf(entry.candidate) : 0) - (entry.candidate.heal ?? 0)
				counts[j]!++
				for (const step of entry.candidate.steps!) {
					if (step.kind === STEP_HIT) damage += step.value * (1 + relative / 100) + absolute
					else if (step.kind === STEP_ABSOLUTE) {
						if (step.stacks) absolute += step.value
						else { absolute += step.value - onceAbsolute; onceAbsolute = step.value }
					} else if (step.stacks) relative += step.value
					else { relative += step.value - onceRelative; onceRelative = step.value }
				}
				if (Number.isNaN(value[v]!) || damage > value[v]!) { value[v] = damage; last[v] = j }
			}
		} else {
			spent[0] = 0
			value[0] = 0
		}
		if (Number.isNaN(value[v]!)) continue
		const absolute = exposure(true)
		const relative = exposure(false)
		const rest = plainWeapon === null && plainChips.length === 0 ? EMPTY_PLAN : plainPlan(budget - spent[v]!,
			plainWeapon === null ? null : exposedCandidate(plainWeapon, absolute, relative),
			plainChips.map((chip) => exposedCandidate(chip, absolute, relative)), relative, absolute)
		const total = value[v]! + rest.damage
		const tp = spent[v]! + rest.tpUsed
		if (total > bestTotal || (total === bestTotal && bestVector >= 0 && tp < bestTp)) {
			bestTotal = total
			bestTp = tp
			bestVector = v
			bestRest = rest
		}
	}
	if (!(bestTotal > 0) || bestVector < 0) {
		return EMPTY_PLAN
	}
	const order: PosingEntry[] = []
	for (let v = bestVector; v > 0; v -= strides[last[v]!]!) order.push(posing[last[v]!]!)
	order.reverse()
	const posed = order.filter((entry) => !entry.weapon).map((entry) => entry.candidate.item as Chip)
	const shots = order.length - posed.length + bestRest.weaponShots
	const later: number[] = [...bestRest.later ?? []]
	for (const entry of posing) addLater(later, entry.candidate, order.filter((cast) => cast === entry).length)
	// Coups dans l'ordre joué : chaque lancer qui pose une vulnérabilité lit celle des lancers d'avant (mêmes calculs que la programmation
	// dynamique), les autres la vulnérabilité finale (`plainPlan`).
	const hits: ShotHit[] = []
	let known = bestRest === EMPTY_PLAN || bestRest.hits !== undefined
	counts.fill(0)
	for (const entry of order) {
		const j = posing.indexOf(entry)
		if (entry.candidate.amounts === undefined) { known = false; break }
		let absolute = exposure(true)
		let relative = exposure(false)
		let onceAbsolute = counts[j]! > 0 ? entry.onceAbsolute : 0
		let onceRelative = counts[j]! > 0 ? entry.onceRelative : 0
		// Soin sur moi après les coups du lancer (`ShotCandidate.heal`) : sur son dernier coup, sauf au premier lancer de l'item (compté une fois).
		const steps = entry.candidate.steps!
		const lastHit = counts[j]! > 0 && (entry.candidate.heal ?? 0) > 0 ? steps.reduce((at, step, i) => step.kind === STEP_HIT ? i : at, -1) : -1
		for (const [i, step] of steps.entries()) {
			const healed = i === lastHit ? entry.candidate.heal! : 0
			if (step.kind === STEP_HIT) hits.push({ amount: step.value, count: 1, shielded: true, ...(relative !== 0 || absolute !== 0 || healed > 0 ? { relative, absolute: absolute - healed } : {}) })
			else if (step.kind === STEP_ABSOLUTE) {
				if (step.stacks) absolute += step.value
				else { absolute += step.value - onceAbsolute; onceAbsolute = step.value }
			} else if (step.stacks) relative += step.value
			else { relative += step.value - onceRelative; onceRelative = step.value }
		}
		if ((entry.candidate.poison ?? 0) > 0) hits.push({ amount: entry.candidate.poison!, count: 1, shielded: false })
		if (counts[j] === 0 && (entry.candidate.poisonOnce ?? 0) > 0) hits.push({ amount: entry.candidate.poisonOnce!, count: 1, shielded: false })
		counts[j]!++
	}
	if (known && bestRest.hits !== undefined) hits.push(...bestRest.hits)
	return {
		damage: bestTotal,
		weapon: shots > 0 && weapon !== null ? (weapon.item as Weapon) : null,
		weaponShots: shots,
		chips: [...posed, ...bestRest.chips],
		tpUsed: bestTp,
		...(later.length > 0 ? { later } : {}),
		...(known ? { hits } : {})
	}
}

/**
 * Identifiants officiels des effets de résistance et de sagesse (`constant/get-all`, `StatEffects.ts`) : EFFECT_BUFF_RESISTANCE = 21 et
 * EFFECT_BUFF_WISDOM = 22, × (1 + science du lanceur / 100) ; EFFECT_RAW_BUFF_RESISTANCE = 42 et _WISDOM = 44, bruts.
 */
const BUFF_RESISTANCE_ID = 21
const BUFF_WISDOM_ID = 22
const RAW_BUFF_RESISTANCE_ID = 42
const RAW_BUFF_WISDOM_ID = 44

/** La feature est-elle un boost de résistance (`BUFF_RESISTANCE`, amplifié par la science, ou `RAW_BUFF_RESISTANCE`, non amplifiable) ? */
export function isResistanceBoostType(type: number): boolean {
	return type === (Effect.BUFF_RESISTANCE ?? BUFF_RESISTANCE_ID) || type === (Effect.RAW_BUFF_RESISTANCE ?? RAW_BUFF_RESISTANCE_ID)
}

/** La feature est-elle un boost de sagesse (`BUFF_WISDOM`, amplifié par la science, ou `RAW_BUFF_WISDOM`, non amplifiable) ? */
export function isWisdomBoostType(type: number): boolean {
	return type === (Effect.BUFF_WISDOM ?? BUFF_WISDOM_ID) || type === (Effect.RAW_BUFF_WISDOM ?? RAW_BUFF_WISDOM_ID)
}

/**
 * Résistance moyenne (Solidification, Écorce) et sagesse moyenne (Connaissance, Collier) qu'une puce lancée par un lanceur de science `science`
 * apporte à l'entité `bits` (`statGainOf`) ; leurs durées (0 sans).
 */
export const resistanceBoostOf = (chip: Chip, science: number, bits = SELF_LEEK): number =>
	statGainOf(chip, science, bits, Effect.BUFF_RESISTANCE ?? BUFF_RESISTANCE_ID, Effect.RAW_BUFF_RESISTANCE ?? RAW_BUFF_RESISTANCE_ID)
export const resistanceBoostTurns = (chip: Chip, bits = SELF_LEEK): number => statTurnsOf(chip, bits, isResistanceBoostType)
export const wisdomBoostOf = (chip: Chip, science: number, bits = SELF_LEEK): number =>
	statGainOf(chip, science, bits, Effect.BUFF_WISDOM ?? BUFF_WISDOM_ID, Effect.RAW_BUFF_WISDOM ?? RAW_BUFF_WISDOM_ID)
export const wisdomBoostTurns = (chip: Chip, bits = SELF_LEEK): number => statTurnsOf(chip, bits, isWisdomBoostType)

/** Identifiant officiel de la magie brute (`constant/get-all` : EFFECT_RAW_BUFF_MAGIC = 39 ; aucun boost de magie non brut au jeu). */
const RAW_BUFF_MAGIC_ID = 39
const isMagicBoostType = (type: number): boolean => type === (Effect.RAW_BUFF_MAGIC ?? RAW_BUFF_MAGIC_ID)
/** Magie moyenne qu'une puce apporte à l'entité `bits` (Sorcellerie ; moteur `EffectRawBuffMagic` : round(v1 + jet × v2), brute) ; sa durée. */
export const magicBoostOf = (chip: Chip, bits = SELF_LEEK): number => statGainOf(chip, 0, bits, undefined, Effect.RAW_BUFF_MAGIC ?? RAW_BUFF_MAGIC_ID)
export const magicBoostTurns = (chip: Chip, bits = SELF_LEEK): number => statTurnsOf(chip, bits, isMagicBoostType)
