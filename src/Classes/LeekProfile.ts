// @version:5.8
// file version: 18
import { getLogConfig, initLeekLogging, isLeekLoggingInstalled, LogConfig, LOG_CONTEXT, type LogContext } from "../Toolbox/Logger.js"
import { LeekStory, lifeLinesOf } from "../Toolbox/Speeches.js"
import { planWeights, type PlanWeights } from "./Plannification/BookObjective.js"
import { LEADER_GUARD, ORDER } from "./Plannification/WeightLevels.js"
import type { Situation } from "./SituationProfile.js"

/**
 * Profil d'une IA : tout ce qui la configure, en une déclaration (`new LeekProfile({ attack: 1, defense: 1, ... })`).
 *
 * - Les POIDS du choix des plans (`PlanWeights`, `BookObjective.ts`) : attaque, mise à mort, défense, bouclier, soin
 *   personnel, soin des alliés, progrès. Le livre note chaque plan avec eux (`objectiveOf`) ; un poids absent prend sa valeur
 *   par défaut (`DEFAULT_PLAN_WEIGHTS`, ceux de Kassbi).
 * - `fallbackAggression` (0 à 100, 50 par défaut) : réglage du seul repli gelé (plan conjoint, plan B : seuils et posture de
 *   `TacticalScore.ts`) ; le livre ne le lit pas.
 * - `orderFactor` (`ORDER.suivi`, `WeightLevels.ts`) : profil d'un allié qui suit le chef (bulbe, poireau suiveur), facteur du poids de
 *   l'action que demande son objectif (fiches 308 et 312, `Team/BulbObjectives.ts`), ce tour seulement.
 * - La journalisation du poireau est installée à la construction : tous les contextes actifs sauf les trois zones
 *   affichées (accessible, danger, visée), coupées par défaut car la zone visée coûte 290k à 690k ops par tour. Pour une
 *   mise au point, on les active par une méthode chaînée : `new LeekProfile().showTargetZone()`. Les messages d'équipe reçus
 *   (`TEAM_MESSAGE`, `[Team] message from …`) sont affichés par défaut : `.showTeamMessages(false)` les coupe.
 * - `leaderGuardFactor` (`LEADER_GUARD`, `WeightLevels.ts`) : facteur de la valeur d'une protection (bouclier, vie max) lancée sur le chef élu
 *   (fiche 146) ; 1 par défaut : le chef vaut un allié comme un autre.
 * - Les ÉCARTS PAR SITUATION (`when`, `SituationProfile.ts`) : poids propres au solo, au combat d'éleveur, d'équipe, au colosse, à la battle
 *   royale, à sa finale et à la chasse aux coffres ; un poids non déclaré garde sa valeur. Aucun par défaut.
 * - Les comportements permis (`allow*`) restent à revoir : tous permis.
 * - Le récit dit en fin de tour (`storyOf`, `TurnSpeech.tellLeekLife`) : choisi par le NOM du poireau qui joue le profil
 *   (`lifeLinesOf`), pas par le fichier d'IA ; sauf récit imposé (`tells`) : une tourelle, dont le nom en combat n'est pas le nôtre.
 */
export class LeekProfile {
	public readonly weights: PlanWeights
	public readonly fallbackAggression: number
	public allowHealing = true
	public allowShielding = true
	public allowHiding = true
	/** Facteur du poids de l'action demandée par l'objectif d'un allié qui suit le chef (fiches 308, 312) ; 1 : l'ordre ne change rien. */
	public orderFactor: number = ORDER.suivi
	/** Facteur de la valeur d'une protection lancée sur le chef élu (`BookOptions.leaderId`, `alliesOf`) ; 1 : aucun traitement de faveur. */
	public leaderGuardFactor = 1
	/** Configuration de journalisation installée par ce profil (modifiable : les méthodes `show*` et `logContext`). */
	public readonly logConfig: LogConfig
	/** Récit en cours et nom du poireau pour lequel il a été choisi (curseur propre à ce profil, persiste d'un tour à l'autre). */
	private story: LeekStory | null = null
	private storyLeek = ""
	/** Récit imposé par le fichier d'IA (`tells`) : dit quel que soit le nom de l'entité ; null : récit du nom. */
	private ownLines: readonly string[] | null = null
	/** Profil dont celui-ci dit le récit (`tellsLike` : copie d'une situation) ; null : le sien. */
	private storySource: LeekProfile | null = null
	/**
	 * Écarts de poids déclarés par situation (`when`), dans l'ordre des déclarations ; clé : la situation, ou plusieurs jointes par `+` (toutes
	 * réunies). Lus par `SituationProfile.situationProfile`.
	 */
	public readonly situations = new Map<string, Partial<PlanWeights>>()

	constructor(weights: Partial<PlanWeights> = {}, fallbackAggression = 50) {
		this.weights = planWeights(weights)
		this.fallbackAggression = Number.isFinite(fallbackAggression) ? Math.max(0, Math.min(100, fallbackAggression)) : 50
		// Une configuration déjà installée (tests, autre profil) est conservée : seul le premier profil installe la sienne.
		this.logConfig = isLeekLoggingInstalled() ? getLogConfig() : initLeekLogging(new LogConfig({
			[LOG_CONTEXT.ACCESSIBLE_ZONE]: false,
			[LOG_CONTEXT.DANGER_ZONE]: false,
			[LOG_CONTEXT.TARGET_ZONE]: false
		}))
	}

	/** Même profil (réglages, comportements permis, journal) avec les poids `weights` à la place des siens ; le récit reste à l'original. */
	withWeights(weights: Partial<PlanWeights>): LeekProfile {
		const copy = new LeekProfile({ ...this.weights, ...weights }, this.fallbackAggression)
		copy.allowHealing = this.allowHealing
		copy.allowShielding = this.allowShielding
		copy.allowHiding = this.allowHiding
		copy.orderFactor = this.orderFactor
		copy.leaderGuardFactor = this.leaderGuardFactor
		for (const [situation, declared] of this.situations) copy.situations.set(situation, declared)
		return copy
	}

	/**
	 * Déclare les poids de ce profil dans la situation `situation` (`SITUATION`, `SituationProfile.ts`) : seuls les poids nommés changent, les
	 * autres gardent leur valeur ; une seconde déclaration de la même situation complète la première. Ils l'emportent sur la règle du mode.
	 * Une liste (`when([SITUATION.battleRoyale, SITUATION.blesse], …)`) ne vaut que quand TOUTES ces situations sont réunies ; plus précise,
	 * elle passe après les déclarations d'une seule situation.
	 */
	when(situation: Situation | readonly Situation[], weights: Partial<PlanWeights>): this {
		const key = typeof situation === "string" ? situation : situation.join("+")
		this.situations.set(key, { ...(this.situations.get(key) ?? {}), ...weights })
		return this
	}

	/** Ce profil dit le récit de `source`, avec son curseur (copie jouée dans une situation : le récit ne repart pas de zéro). */
	tellsLike(source: LeekProfile): this {
		this.storySource = source === this ? null : source
		return this
	}

	/** Ce profil protège le chef élu plus que les autres alliés : sa protection vaut `factor` fois (`LEADER_GUARD.favori`). */
	favorLeaderGuard(factor: number = LEADER_GUARD.favori): this {
		this.leaderGuardFactor = Number.isFinite(factor) && factor >= 0 ? factor : 1
		return this
	}

	/** Affiche (ou masque) la zone accessible de chaque poireau (marques + pause). */
	showAccessibleZone(enabled = true): this {
		return this.logContext(LOG_CONTEXT.ACCESSIBLE_ZONE, enabled)
	}

	/** Affiche (ou masque) la zone de danger de mon poireau. */
	showDangerZone(enabled = true): this {
		return this.logContext(LOG_CONTEXT.DANGER_ZONE, enabled)
	}

	/** Affiche (ou masque) la zone visée (toutes les cases qu'un ennemi peut toucher). */
	showTargetZone(enabled = true): this {
		return this.logContext(LOG_CONTEXT.TARGET_ZONE, enabled)
	}

	/** Affiche (ou masque) les messages d'équipe reçus par un suiveur ou un bulbe (`Team/TeamChannel.ts`). */
	showTeamMessages(enabled = true): this {
		return this.logContext(LOG_CONTEXT.TEAM_MESSAGE, enabled)
	}

	/** Impose le récit de ce profil, quel que soit le nom de l'entité qui le joue (tourelle : son nom en combat est celui du jeu). */
	tells(lines: readonly string[]): this {
		this.ownLines = lines
		this.story = null
		return this
	}

	/** Récit du poireau `leekName` (`lifeLinesOf`), ou le récit imposé (`tells`) ; son curseur persiste d'un tour à l'autre, il repart de zéro si le nom change. */
	storyOf(leekName: string): LeekStory {
		if (this.storySource !== null) return this.storySource.storyOf(leekName)
		if (this.story === null || (this.ownLines === null && this.storyLeek !== leekName)) {
			this.story = new LeekStory(this.ownLines ?? lifeLinesOf(leekName))
			this.storyLeek = leekName
		}
		return this.story
	}

	/** Active ou désactive un contexte de journalisation quelconque. */
	logContext(context: LogContext, enabled: boolean): this {
		this.logConfig.setEnabled(context, enabled)
		return this
	}
}
