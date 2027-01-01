// @version:5.8
// file version: 11
import type { AllyAid, AllyTarget } from "./BeamAllyAids.js"
import type { EnemyHeal, EnemySteal } from "../Context/HealModel.js"
import type { AllyHealer } from "./BeamAllyHeal.js"
import type { BookBudget } from "./BookBudget.js"
import type { Catalog, LeapItem } from "./BookCatalog.js"
import type { EnemyMover } from "./BookEnemyModel.js"
import type { BookObjective, DeathCurve, LifeValue, OrderKind } from "./BookObjective.js"
import type { BulbAid, BulbWorld, SummonOption } from "./BookSummon.js"
import type { ValueWeights } from "./BookSummonValue.js"
import type { Shield } from "./BookDamage.js"
import type { FriendBody, FriendlyFire } from "./BookFriendlyFire.js"
import type { ZoneSum } from "./BookZoneSum.js"
import type { ShotHit } from "../Context/ShotPlan.js"
import type { ReleaseFacts, Released } from "./BeamRelease.js"
import type { FightEnd } from "./BeamEnd.js"
import type { SupportBulb } from "./BookSupportBulbs.js"
import type { TeamMate } from "./BeamTeam.js"
import type { BeamMeter, BeamTrace, DuelState, FreedParts, SimEnemy, SimState, Zone } from "./BeamTypes.js"

/**
 * Environnement du faisceau (`BeamEnv`, bâti par `planBeam`, `BookPlanner.ts`) : ce que la recherche lit du tour réel, de la carte de danger
 * et des modèles ; et celui de l'invocation (`SummonEnv`). Types seuls (fiche 182, sortis de `BeamTypes.ts`).
 */

export interface BeamEnv {
	readonly me: Me
	readonly catalog: Catalog
	readonly objective: BookObjective
	/**
	 * Ce que vaut ma vie quand je suis un bulbe (fiche 132, `BookEntities.ts`, `bulbLifeValue`) : un tour mortel coûte sa chance (`BULB_DEATH`) ×
	 * cette valeur (`deathOf`). Absent (un poireau) : chance (`LEEK_DEATH`) × (`LETHAL_PENALTY` + excès). Chaque tour mortel le paie, pesé par la
	 * chance d'y arriver vivant (`SimState.alive`, `childOf` ; fiche 178 : avant, un bulbe ne le payait qu'au premier).
	 */
	readonly death?: LifeValue
	/** Courbe de mort du poireau (`death` absent) : `LEEK_DEATH_TEAM` en combat d'équipe et en guerre. Absente : `LEEK_DEATH`. */
	readonly leekDeath?: DeathCurve
	/**
	 * Courbe de mort du poireau selon sa case finale (`death` absent), en combat d'équipe et en guerre : `LEEK_DEATH_ISOLATED` sans poireau
	 * allié vivant à moins de `ISOLATION_DISTANCE` cases, `leekDeath` sinon. Absente : `leekDeath` partout.
	 */
	readonly leekDeathAt?: (cell: Cell) => DeathCurve
	/**
	 * Poireau allié vers qui ma marche mène aussi en combat d'équipe (zone `group` de `walkOf`, `COHESION_RADIUS`, `COHESION_SHARE`) : le plus
	 * proche de niveau au moins égal au mien, sinon le plus proche. Absent : aucune zone de groupe.
	 */
	readonly group?: Entity
	readonly budget: BookBudget
	readonly meter: BeamMeter
	/** PM que la zone du tour 0 couvre en plus de mes PM (boost de PM prêt, zone et danger obtenus) ; 0 : pas de boost de PM au tour 0. */
	readonly rootMpGain: number
	readonly mover: EnemyMover
	/**
	 * PM dont l'ennemi avance vers moi à chaque tour simulé, même hypothèse que `mover` (`BookEnemyModel.advanceSteps`, fiche 214) : le
	 * contact du crédit d'un boost sans tir (`idleBoostCredit`) le lit. Absent : tous ses PM.
	 */
	readonly stepsOf?: (enemy: Entity) => number
	/**
	 * Chance que l'ennemi garde sa distance quand mon tour le presse (fiche 217, `EnemyMemory.keepOf`) : l'étape du tour simulé suivant est
	 * notée aussi dans ce monde (`BeamKeep.ts`). Absente : il suit `mover`, sans autre monde.
	 */
	readonly keepOf?: (enemyId: number) => number
	/** Cases atteignables avec `mp` PM au tour simulé `k` (0 = tour courant) depuis la case de l'état ; `cost` = PM du trajet. */
	zone(state: SimState, k: number, mp: number): Zone
	/**
	 * Zone `base` complétée des cases atteintes avec le saut `leap` et les PM de l'état (fiche 144, `Movement.computeLeapCells`), entrées
	 * `ZoneCell.leap` après celles de `base` ; null : saut non lu (tour 0 sans sa carte de danger, `rootLeaps`). Absente : aucun saut.
	 */
	leapZone?(state: SimState, k: number, base: Zone, leap: LeapItem): Zone | null
	/** Sauts dont la zone et le danger du tour réel sont lus (fiche 144) : seuls ceux-là sont des variantes au tour 0. Absent : aucun. */
	readonly rootLeaps?: ReadonlySet<Chip>
	/**
	 * Inversion (`BookSwap.ts`) : cases que j'atteins depuis la case de l'ennemi `enemy` avec mes PM (coût depuis elle), leur danger du tour réel
	 * versé aux cases connues ; null : indisponibles (zone ou carte tronquée, danger inconnu). Tour joué seulement, mémoïsé par ennemi. Absent :
	 * aucune puce d'échange au livre.
	 */
	swapZone?(enemy: Entity): Zone | null
	/**
	 * Danger de la case au tour simulé `k` (somme des ennemis vivants au tour réel, coffres compris) : carte du jeu au tour 0 ; ensuite
	 * hypothèse de `BookEnemyModel` sur les ennemis de l'état `enemies` : un ennemi que l'état a déplacé menace par sa capacité depuis sa
	 * case simulée (`followedDangerOf`, fiche 114), les autres par leur part de la case connue. Le faisceau en retire la part des ennemis
	 * morts (`partAt`, `stateDanger`). Les lectures qui suivent prennent la même entrée (même `k`, mêmes `enemies`) : une lecture par état.
	 */
	dangerAt(cell: Cell, k: number, enemies: readonly SimEnemy[]): number
	/**
	 * Part de l'ennemi `enemyId` dans `dangerAt(cell, k, enemies)` (`ThreatMap.breakdownAt`, même entrée que le danger) : retirée pour un
	 * ennemi mort de l'état simulé et pour la cible que l'étape tue sans gagner (un mort ne frappe plus). Absente : 0, un mort menace encore.
	 */
	partAt?(cell: Cell, enemyId: number, k: number, enemies: readonly SimEnemy[]): number
	/**
	 * Ticks de poison du plan de chaque ennemi sur la case qui tombent APRÈS mon prochain tour (`EnemyThreat.later`, même entrée que le
	 * danger, qui n'en compte que le 1er) : retirés de mes PV au tour simulé où ils tombent (`nextPoison`). Absent : aucun.
	 */
	poisonAt?(cell: Cell, k: number, enemies: readonly SimEnemy[]): ReadonlyArray<{ readonly enemyId: number; readonly later: readonly number[] }>
	/**
	 * Parts de `dangerAt(cell, k, enemies)` par ennemi avec les coups de son plan retenu (`EnemyThreat.hits`, même entrée) : mes boucliers y
	 * sont retirés coup par coup (`shieldedExposure`). Absente, ou part sans coups : borne d'une déduction.
	 */
	partsAt?(cell: Cell, k: number, enemies: readonly SimEnemy[]): ReadonlyArray<{ readonly enemyId: number; readonly damage: number; readonly hits?: readonly ShotHit[] }>
	/**
	 * Fraction de la perte attendue de la case (fiche 116, `BookOptions.lossRateOf`, `TurnOutcome.rate`) : moyenne des fractions apprises des
	 * ennemis de la même entrée que le danger, sans ceux de `removed` (morts de l'état, cibles tuées par l'étape), pondérée par leur part de la
	 * carte, le danger d'un coffre à la fraction de l'objectif ; undefined sans part vivante (coffre seul : la fraction de l'objectif). Mes
	 * boucliers se retirent de l'exposition entière : la fraction ne change pas. Absente : aucune fraction apprise.
	 */
	lossRateAt?(cell: Cell, k: number, enemies: readonly SimEnemy[], removed: readonly number[]): number | undefined
	/**
	 * La case quand les corps des ennemis `gone` (morts de l'état, tués par l'étape) ne bouchent plus les chemins ni la vue des survivants
	 * (`ThreatMap.withoutBodies`, même entrée que le danger, fiche 210 ; un ennemi déplacé garde sa capacité). Null ou absente : rien ne change.
	 */
	freedAt?(cell: Cell, k: number, gone: readonly number[], enemies: readonly SimEnemy[]): FreedParts | null
	lineOfSight(from: Cell, to: Cell): boolean
	/** Case de coordonnées (x, y), null hors carte : cases visées d'un boost visé (fiche 200, `BeamAimedBoost.ts`). Absente : aucun boost visé. */
	cellAt?(x: number, y: number): Cell | null
	/**
	 * Items d'éclaboussure (`BookItem.withSplashItems`) utilisables depuis `shot` contre l'ennemi en `enemy`, pour cette classe de case
	 * (distance, ligne de vue S → E, forme) : bits dans `book.items`, 0 si chaque puce de zone peut tirer directement sur lui (`BookAim.ts`,
	 * mémoïsé par couple de cases).
	 */
	aim(shot: Cell, enemy: Cell, distance: number, los: boolean, shape: number): number
	/**
	 * Case visée de l'item d'éclaboussure `index` depuis `shot` contre l'ennemi en `enemy`, les autres ennemis vivants en `others` (fiche 145,
	 * `BookAim.cellOf`) : somme de zone (`BookZoneSum.ts`) et plan. Absente : aucune zone lue pour un item d'éclaboussure.
	 */
	aimCell?(shot: Cell, enemy: Cell, index: number, others: readonly Cell[]): Cell | null
	/**
	 * Items d'éclaboussure dont une case visée touche l'ennemi en `enemy` et un autre ennemi de `others` (fiche 145, `BookAim.spread`), bits :
	 * lus en combo de rechange sans le tir direct de leur puce (`expandTurn`). Absente : aucun.
	 */
	spread?(shot: Cell, enemy: Cell, others: readonly Cell[]): number
	/**
	 * Mes lancers de zone sur les autres ennemis de leur zone (fiche 145, `BookZoneSum.ts`). Absent : aucun item de zone au livre.
	 */
	readonly zoneSum?: ZoneSum
	/**
	 * Soin moyen que me rend chacun de mes coups critiques (fiche 145, `CRITICAL_TO_HEAL` passif de mes armes, `RareEffects.criticalHealOf`) :
	 * `ownHealOf`. Absent : aucune arme à ce passif.
	 */
	readonly criticalHeal?: number
	/** Un item du livre me soigne à chaque lancer (`CombatBook.selfHealing`, `BookItem.selfHeal`) : `ownHealOf` le lit. Absent : aucun. */
	readonly selfHealing?: true
	/**
	 * Boucliers de l'ennemi `enemy` à mon tour simulé `k` (fiche 118, `BookEnemyModel.shieldAt` : effets lus qui tombent, puces de bouclier
	 * relancées dès qu'elles sont prêtes ; k = 0 : la valeur lue au tour réel), lus par mes tables (`targetOf`) et par celles de mes bulbes
	 * du terrain à ce tour (`sceneOf`). `gone` : lanceurs morts dans l'état (fiche 160). Absente : la valeur lue sur l'entité, à tous les tours.
	 */
	shieldAt?(enemy: Entity, k: number, released?: Released, gone?: readonly number[]): Shield
	/** Bulbes de soutien ennemis de l'état, par identifiant (fiche 160, `BookSupportBulbs.ts`). Absent : aucun. */
	readonly supports?: ReadonlyMap<number, SupportBulb>
	/** Mes réductions d'effets et ce qu'elles trouvent sur chaque ennemi (fiche 152, `BeamRelease.ts`). Absent : aucune à lancer. */
	readonly release?: ReleaseFacts
	/**
	 * Soin des ennemis de l'état à leurs phases adverses simulées (fiche 149, `BookOptions.healOf`, `HealModel.phaseHealOf`), par identifiant. Absent
	 * (ou ennemi absent) : aucun soin.
	 */
	readonly heals?: ReadonlyMap<number, EnemyHeal>
	/**
	 * Bulbes ennemis vivants qui soignent leur invocateur (`BookOptions.ownerHealOf`, fiche 142), par invocateur : identifiant et soin par tour. À
	 * une phase adverse simulée où tous deux vivent (hors de l'état, il n'est jamais tué) et où l'invocateur est encore blessé après son propre
	 * soin, il le reçoit au lieu du soin du bulbe sur lui-même (`nextState`). Absent : aucun.
	 */
	readonly nurses?: ReadonlyMap<number, ReadonlyArray<{ readonly id: number; readonly heal: number }>>
	/** Vol de vie des ennemis aux phases simulées et fraction de perte, par identifiant (fiche 218, `BeamSteal.ts`). */
	readonly steals?: ReadonlyMap<number, EnemySteal & { readonly rate: number }>
	/** Ennemis à antidote (fiche 143) : identifiant → première phase adverse où il est prêt (`EffectChips.antidote`). Absent : aucun. */
	readonly cleansers?: ReadonlyMap<number, number>
	/** Ennemis à réduction d'effets sur moi (fiche 143, libération) : réduction et première phase où elle est prête. Absent : aucun. */
	readonly debuffers?: ReadonlyArray<{ readonly id: number; readonly reduction: number; readonly ready: number }>
	/** Un ennemi vivant porte une entrave sur moi (fiche 143, `EffectChips.shackles`) : ses plans sur ma case finale sont lus (`nextState`). */
	readonly shacklers?: true
	/**
	 * Soin et bouclier permis par le profil à cet état ; les poids du profil les départagent par le score (`objectiveOf`). `life` : soin sur la
	 * durée et vie max (`SupportItem.lasting`), qui valent aussi à PV pleins ; absent : comme `heal`. `team` : un allié poireau est blessé au tour
	 * réel ; un soin sur la durée seul n'est proposé à PV pleins que dans ce cas. Absent : non.
	 */
	supportAllowed(state: SimState): { heal: boolean; shield: boolean; life?: boolean; team?: boolean }
	/**
	 * Poireaux alliés que je peux soigner (blessés), booster ou protéger, lus au tour réel (aux tours simulés, fiche 318 : seulement par mes aides et
	 * la durée, `SimState.aidTargets`) ; vide ou absent : aucun soutien d'allié. Crédits : `TurnOutcome.allyHeal`, `allyBoost`, `allyGuard`.
	 */
	readonly allies?: readonly AllyTarget[]
	/**
	 * Cibles des soutiens d'allié au tour réel (fiche 141) : `allies`, puis les bulbes vivants de mon camp à PV manquants 0 (aucun soin de bulbe) : les
	 * miens reçoivent les boosts réservés aux invocations (`reservedForSummons` : Férocité, Fouet, cibles 22) ; tous, les protections qui les
	 * atteignent (fiche 146). Absent : `allies`.
	 */
	readonly aidTargets?: readonly AllyTarget[]
	/**
	 * Aides vers qui ma marche mène aussi (une zone de soutien par allié dans `walkOf`, fiches 126, 130 et 137) : les soins et boosts d'allié que
	 * le tour 1 sait noter (`allyAidsOf`, recharges ignorées), chacun si mon profil note son terme (`BookEntities.ts`, `needyAids`). Vide ou
	 * absent : la zone de tir seule.
	 */
	readonly needy?: readonly AllyAid[]
	/**
	 * Poireaux alliés soigneurs (fiche 136, `allyHealersOf`, lus une fois par recherche) : après chacun de mes tours simulés, chacun me soigne en
	 * espérance si ma case finale est à sa portée (`allyHealAfter`, dans `nextState`). Vide ou absent : aucun soin d'allié.
	 */
	readonly allyHealers?: readonly AllyHealer[]
	/**
	 * Zone des coffres vivants (`chestZoneOf`, celle du danger forfaitaire que `dangerAt` compte), lue une fois par recherche : la route du
	 * progrès ne la traverse pas et la zone de tir ou de soutien n'en garde aucune case (`walkOf`, fiche 127). Absente : aucun coffre.
	 */
	readonly chestZone?: (x: number, y: number) => boolean
	/**
	 * Mes coups de zone sur mes entités amies (fiche 128, `BookFriendlyFire.ts`) : modèle des items de zone du livre et entités amies vivantes
	 * du tour réel (poireaux alliés et bulbes de mon camp, jamais moi ; un de mes bulbes de l'état est lu à sa case simulée, `bodiesOf`).
	 * Absent : aucun item du livre ne touche un ami dans sa zone, ou aucun ami ni invocation possible.
	 */
	readonly friends?: { readonly fire: FriendlyFire; readonly bodies: readonly FriendBody[] }
	/**
	 * Écart à mes entités amies (fiche 308, `BookEntities.collateralOf`) : perte attendue, en points de mon score, des PV que les coups de zone des
	 * ennemis qui me visent sur cette case ôteraient à mes entités amies (`ThreatMap.collateralAt`, carte du tour réel) ; retranchée du score
	 * d'une étape du tour joué qui ne gagne pas. Absente : non comptée.
	 */
	readonly collateral?: (cell: Cell) => number
	/**
	 * Mes poireaux alliés dont une mise à mort épargne les PV (fiche 185, `BeamTeam.teamOf`) : crédit `TurnOutcome.spared` des cibles tuées.
	 * Absent : aucun allié, ou un objectif qui n'en paie pas les PV.
	 */
	readonly team?: readonly TeamMate[]
	/**
	 * Part de l'ennemi `enemyId` du danger de nos cases au tour réel : ma case et celles de mes alliés vivants, poireaux et bulbes (`partsAt` au
	 * tour 0, ennemis de la racine), lue une fois par recherche au premier besoin. Base de la prime de mise à mort d'un poireau ennemi (fiche
	 * 193, `BeamKill.killBaseOf`). Absente : 0 pour tout ennemi.
	 */
	teamPartOf?(enemyId: number): number
	/**
	 * Objectif du bulbe pour ce tour (fiche 308, `BookOptions.order`) : l'action demandée (soin ou boost du poireau allié `target`, tir sur
	 * l'ennemi `target`). Au tour joué, son crédit (`TurnOutcome.ordered`) compte au poids de l'ordre (`objectiveOf`) ; un soin ou un boost
	 * (`zone`) : la marche ne vise que les cases d'où sa puce atteint l'allié (`walkOf`). Absent : le profil seul.
	 */
	readonly order?: { readonly kind: OrderKind; readonly target: number; readonly zone?: { readonly ally: AllyTarget; readonly chip: Chip } }
	/**
	 * Invocateur connu de chaque ennemi de l'état (identifiant → identifiant, `Entity.summoner`) : le moteur tue les invocations d'une
	 * entité qui meurt (`Entity.die`), le faisceau aussi (`StateFacts.summons`). Sans entrée : l'ennemi ne meurt qu'à ses propres PV.
	 */
	readonly summoners?: ReadonlyMap<number, number>
	/** Ennemis vivants hors de l'état (plafond de cibles, `CappedTargets.outside`) : tuer ceux de l'état ne gagne pas (`StateFacts.alive`). */
	readonly outside?: number
	/**
	 * Tourelles d'équipe parmi les ennemis de l'état (identifiants, `Targets.isTurret`) : la mort d'une tourelle fait perdre son camp, la tuer
	 * gagne le combat quels que soient les poireaux encore vivants (`BeamFacts.wins`). Absent : aucune.
	 */
	readonly turrets?: ReadonlySet<number>
	/** Retraite après tir permise (`allowHiding`). */
	readonly allowRetreat: boolean
	/** Invocation et bulbes simulés ; null sans puce d'invocation (faisceau inchangé). */
	readonly summon: SummonEnv | null
	/** Duel constaté ; null sinon (comportement inchangé). */
	readonly duel: DuelState | null
	/** Impose (true) ou interdit (false) le niveau 2 ; indéfini : règle de `worthDeepening`. */
	readonly deepen?: boolean
	/** Fin du combat dans l'horizon (fiche 156, `BeamEnd.ts`) : mon dernier tour simulé, sa feuille vaut l'issue. Absente : loin de la fin. */
	readonly end?: FightEnd
	readonly trace?: BeamTrace
	/**
	 * Tour joué : chaque candidat construit en étape et gardé dans `trace.candidates` (tests, diagnostic complet). Absent : seuls les candidats
	 * que lisent la sélection, le raffinement, l'éclaireur, la pénalité de fuite et le journal le sont (fiche 139, `expandTurn`).
	 */
	readonly everyCandidate?: boolean
}

/**
 * Invocation dans le faisceau : puces d'invocation dont le bulbe est modélisé, places libres de l'équipe. L'invocation est une
 * action candidate du tour simulé (`bestSummon`), jugée par le même score que les tirs ; sa valeur est la moyenne `N_eff × V̄`
 * (`BookSummonValue.ts`), sans jouer le bulbe. Mes bulbes déjà sur le terrain jouent à chaque tour simulé juste après moi
 * (`bulbsRound`) : ils choisissent avec LEURS poids (`world.objective`), leurs dégâts, soins et boosts comptent avec les miens
 * (`env.objective`) et les poids des tours (`TURN_WEIGHTS`).
 */
export interface SummonEnv {
	readonly options: readonly SummonOption[]
	/** Invocations encore permises à l'équipe au tour réel (`summonLimit()`, `Fight.SUMMON_LIMIT` − invocations vivantes de l'équipe). */
	readonly slots: number
	/** Bulbes de l'état de départ : `state.bulbs.length − rootBulbs` = invocations faites dans l'enchaînement (un bulbe n'y meurt pas : sa survie est dans sa valeur moyenne). */
	readonly rootBulbs: number
	readonly world: BulbWorld
	readonly cellAt: (x: number, y: number) => Cell | null
	/** Mes poids (dégâts, soin sur moi), lus une fois : la valeur moyenne d'un bulbe invoqué est en points de MON score. */
	readonly weights: ValueWeights
	/** Mes dégâts moyens par tour à PT pleins avec cette force (`allyTurnDamage`, D̂ de la valeur moyenne), mémoïsés par force. */
	damageAt(force: number): number
	/**
	 * Gain estimé d'un boost de bulbe sur moi (`allyBoostGain`, « déjà boosté » jugé sur l'état simulé ; mes dégâts prévus, que cette
	 * recherche donne, pas encore connus : modèle de contact), mémoïsé par puce : choix d'un bulbe du terrain.
	 */
	leaderBoost(aid: BulbAid): number
	/** Valeur d'un boost de bulbe sur un poireau allié du tour 1 (`allyBoostValue` : ses effets actifs et ses dégâts prévus comptent), mémoïsée. */
	allyBoost(ally: AllyTarget, aid: BulbAid): number
}
