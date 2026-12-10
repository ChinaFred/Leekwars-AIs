// @version:5.8
// file version: 4
import type { MoveCast } from "./Movement.js"
import { ReachableCells } from "./ReachableCells.js"
import { AreaOffset, ItemInfo, ShotCandidate, ShotItem, ShotPlan } from "./ShotPlan.js"
import { BodyRef, Shooter, ThreatBody, ThreatEnemy } from "./ThreatTypes.js"

/** Carte de danger : types internes d'un ennemi préparé (armes, puces, variantes, zones) et constantes des signatures (fiche 216). */

/** Arme d'un ennemi prête à être évaluée, avec les PT de changement qu'elle exige (0 si équipée). */
export interface PreparedWeapon {
	readonly candidate: ShotCandidate
	readonly swapTp: number
	/** Position de l'arme dans `PreparedEnemy.items` (un `canHit` par item et par paire, partagé). */
	readonly index: number
}

export interface PreparedChip {
	readonly candidate: ShotCandidate
	readonly index: number
}

/**
 * Une configuration de force de l'ennemi : aucun boost, ou une combinaison de puces de boost lancées avant
 * de tirer (PT payés, force gagnée). Dégâts et PT restants ne dépendent pas de la case : calculés une fois.
 */
export interface PreparedVariant {
	readonly boostTp: number
	readonly strengthGain: number
	readonly tpGain: number
	/** PM gagnés (puces de PM) : la configuration n'est jouée que depuis les cases de tir de la zone à PM + gain (`PreparedEnemy.mpGain`). */
	readonly mpGain: number
	/** PT payés pour tuer le corps de l'option (`bodyOption`) avant de tirer, déjà retirés de `tpLeft` ; 0 sans corps. */
	readonly killTp: number
	/** PT restants après les boosts (coût payé, PT gagnés ajoutés ; avant tout changement d'arme). */
	readonly tpLeft: number
	readonly weapons: readonly PreparedWeapon[]
	/** Puces triées par dégâts/PT décroissant. */
	readonly chips: readonly PreparedChip[]
}

/**
 * Éclaboussure d'un item de zone sur ma case X : X à `distance` (Manhattan) de la case visée T, dégâts × `factor`
 * (`areaFactor`). Chaque niveau est un item « virtuel » de la paire (position `index` dans `hits` / `weights`, après les items
 * directs) : dans les configurations, une copie du candidat de l'item aux dégâts × `factor`.
 */
export interface SplashLevel {
	readonly distance: number
	readonly factor: number
	/** Décalages T − X de ce niveau (masque symétrique : X est dans la zone de T). */
	readonly offsets: readonly AreaOffset[]
	readonly index: number
}

export interface PreparedSplash {
	/** Item de zone (position dans `PreparedEnemy.items`). */
	readonly item: number
	/** Niveaux par distance croissante, facteur > 0. */
	readonly levels: readonly SplashLevel[]
}

/**
 * Préparation d'un ennemi, calculée une fois par carte (aucune valeur dépendante de la case) : une OPTION de l'ennemi (`prepareOptions`),
 * soit ses configurations sans PM gagnés (la première), soit celles d'un même gain de PM, jouées depuis sa zone à PM + gain.
 */
export interface PreparedEnemy {
	readonly enemy: ThreatEnemy
	/** L'ennemi et sa case actuelle, passés au fournisseur (`ShotCellsProvider.canHit`). */
	readonly shooter: Shooter
	/** PM gagnés par les configurations de l'option (toutes le même gain) ; 0 : option de base. */
	readonly mpGain: number
	/**
	 * Saut de l'option (fiche 144) : sa zone est celle du saut (`Movement.computeLeapCells`, réduite aux cases hors de la zone de base), ses
	 * configurations le paient ; null : aucun.
	 */
	readonly leap: MoveCast | null
	/** Attraction de l'option (fiche 144, `ThreatPull.ts`) : ses configurations la paient ; null : aucune. */
	readonly pull: MoveCast | null
	/** Nombres de cibles de ses items multipliés lus par ses candidats (`targetCount`, `EnemyThreat.countKey`) ; "" : 1 chacun. */
	readonly countKey: string
	/** Ces nombres par item (absent : 1), relus pour ses coups sur mes entités amies (`friendAmounts`, fiche 215). */
	readonly counts: ReadonlyMap<ShotItem, number>
	/**
	 * Zone dont viennent les cases de tir (`shotCells`) : `enemy.reachable`, ou sa zone à PM + `mpGain`, sans les corps `removed` ; une option
	 * de PM couverte par l'option de base (`covers`) ne garde que ses cases hors de la zone de base.
	 */
	readonly zone: ReachableCells
	/** Corps tué avant de tirer (`bodyOption`) ; null : aucun. */
	readonly killed: ThreatBody | null
	/** Corps absents des chemins et des lignes de vue de l'option (`killed`, et ceux que mon plan tue : `ThreatMap.withoutBodies`). */
	readonly removed: readonly BodyRef[]
	/** Le corps tué (`killed`) bordait la zone : elle a été refaite sans lui ; faux : même zone, seule la vue peut changer. */
	readonly moved: boolean
	/**
	 * Plus grands dégâts d'un plan de l'option (tous ses items directs touchent) : une case où l'ennemi fait déjà autant n'est pas relue. Lus à
	 * la première demande (`topOf`), jamais à la préparation (fiche 199 : un ennemi hors de portée de mes cases n'en a pas besoin) ; partagés
	 * par les copies de l'option à mêmes configurations (`fewerMpOption`, `withoutBodiesOption`).
	 */
	readonly top: { value?: number }
	readonly variants: readonly PreparedVariant[]
	/** Items distincts (armes et puces de toutes les configurations). */
	readonly items: readonly ShotItem[]
	/** Caractéristiques fixes de `items` (`infoOf`), même ordre. */
	readonly infos: readonly ItemInfo[]
	/** Items de zone (vide pour la zone visée, `prepareOptions(…, false)`). */
	readonly splash: readonly PreparedSplash[]
	/** Portées élargies du plus grand niveau d'éclaboussure de chaque item de zone (T à k de X : S à d(S, T) ± k de X). */
	readonly minRange: number
	readonly maxRange: number
	readonly shotCells: readonly Cell[]
	/** Coordonnées des cases de tir, même ordre que `shotCells` (`shotsOf` : celles du parcours, aucune lecture de `cell.x`). */
	readonly sx: readonly number[]
	readonly sy: readonly number[]
	/** Plans déjà calculés, par (configuration, arme, masque de puces qui touchent) : un seul `planShots` par combinaison. */
	readonly plans: Map<number, ShotPlan>
	/** Réponses de `canHit` de la paire en cours, items directs puis niveaux d'éclaboussure (réutilisé, réécrit à chaque paire). */
	readonly hits: boolean[]
	/** 2^i pour l'item ou le niveau i : la signature d'une paire est la somme des poids de ce qui touche. */
	readonly weights: readonly number[]
	/** Meilleur plan d'une paire par signature (un même ensemble d'items qui touchent donne le même résultat). */
	readonly outcomes: Map<number, PairOutcome | null>
	/** Même chose à PT réduits (`withFewerTp`), par PT retirés puis signature : rempli après la carte, à la demande du livre. */
	readonly fewer: Map<number, Map<number, PairOutcome | null>>
	/**
	 * Majorant d'éclaboussure d'une paire (`SplashHead`, fiche 219), par distance de la case de tir à la case puis signature directe ; null :
	 * aucun niveau possible. Il ne dépend que des items et des configurations : partagé par les copies de l'option à autres cases de tir.
	 */
	readonly heads: Array<Map<number, SplashHead | null> | undefined>
	/** Indices des items, lasers exceptés, dont le motif de lancer n'est pas CIRCLE : leur coup dépend de (dx, dy), pas seulement de la distance. */
	readonly shaped: readonly number[]
	/** Indices des lasers (`isLaser`), quel que soit leur motif : testés paire par paire (`GeometricShotCells.laser`). */
	readonly lasers: readonly number[]
	/**
	 * Par distance de Manhattan (rempli à la demande, `distanceInfo`) : somme des poids des items CIRCLE à portée (lasers exceptés), sans
	 * ligne de vue exigée (`plainByDistance`) et avec (`sightByDistance`) ; majorant de dégâts (`boundByDistance`) =
	 * meilleur plan si TOUS les items à portée touchaient (ajouter un item ne diminue jamais le plan exact).
	 */
	readonly plainByDistance: number[]
	readonly sightByDistance: number[]
	readonly boundByDistance: number[]
	/** Réutilisés à chaque case X : indices (dans `shotCells`) des cases de tir rangées par distance, distances présentes. */
	readonly buckets: number[][]
	readonly distances: number[]
}

/**
 * Majorant d'éclaboussure d'une paire (S, X) à une distance et une signature directe données (`splashSignature`) : dégâts du plan si chaque
 * item de zone qui ne touche pas X en direct touchait à son meilleur niveau possible (−∞ : aucun plan), et si le tir direct seul les atteint
 * déjà (lu à la première demande).
 */
export interface SplashHead { readonly top: number; directWins?: boolean }

/** Meilleur plan d'une paire (S, X) : il ne dépend que de l'ensemble des items qui touchent depuis S. */
export interface PairOutcome {
	readonly plan: ShotPlan
	readonly swap: number
	readonly variant: number
}

/** Au-delà, 2^i n'est plus exact en nombre à virgule flottante : pas de mémo par signature. */
export const MAX_SIGNATURE_ITEMS = 52

/** Puces offensives retenues par configuration (les mieux classées en dégâts/PT, niveaux d'éclaboussure ensuite) : borne le masque de plans. */
export const MAX_MASK_CHIPS = 30
export const MASK_RADIX = 1073741824 // 2^30
/** Armes d'une configuration dans la clé des plans : `MAX_THREAT_WEAPONS` × (1 + 4 niveaux d'éclaboussure au plus) + « aucune ». */
export const WEAPON_SLOTS = 32

/** Candidats écartés par `MAX_THREAT_WEAPONS` / `MAX_THREAT_BOOSTS` (nombre éligible observé, 0 : rien d'écarté), tous ennemis confondus. */
export interface PrepareCuts { weapons: number; boosts: number }

/** Tireur vu par `targetCount` : id, case de départ, PM (gains compris), invocation ou non, camp (`ThreatEnemy.side`). */
export interface Caster { readonly id: number; readonly x: number; readonly y: number; readonly mp: number; readonly summoned: boolean; readonly side?: number }

/**
 * Options d'un ennemi par case (`buildThreatMap`) : celles de base, ou, s'il porte un item multiplié par le nombre de cibles, celles des
 * nombres de cibles de la case (`targetCount`, une option par clé de nombres, bâtie au premier besoin). `optionsAt` : options de la case.
 */
export interface EnemyOptions {
	readonly base: readonly PreparedEnemy[]
	at(cell: Cell): readonly PreparedEnemy[]
	/** Options d'une clé de nombres (`EnemyThreat.countKey`) ; "" : celles de base. */
	of(key: string): readonly PreparedEnemy[]
}

/** Option relue sans des corps (`withoutBodiesOption`) : les corps retirés à sa portée (`near`), et si sa zone a changé (`moved`). */
export interface FreedOption { readonly option: PreparedEnemy; readonly near: readonly BodyRef[]; readonly moved: boolean }
