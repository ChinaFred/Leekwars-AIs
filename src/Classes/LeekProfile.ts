// @version:5.8
// file version: 9
import { getLogConfig, initLeekLogging, isLeekLoggingInstalled, LogConfig, LOG_CONTEXT, type LogContext } from "../Toolbox/Logger.js"
import { LeekStory, SPEECH_LEEK_LIFE } from "../Toolbox/Speeches.js"
import { planWeights, type PlanWeights } from "./Plannification/BookObjective.js"

/**
 * Profil d'une IA : tout ce qui la configure, en une déclaration (`new LeekProfile({ attack: 1, defense: 0.5, ... })`).
 *
 * - Les POIDS du choix des plans (`PlanWeights`, `BookObjective.ts`) : attaque, mise à mort, défense, bouclier, soin
 *   personnel, soin des alliés, progrès. Le livre note chaque plan avec eux (`objectiveOf`) ; un poids absent prend sa valeur
 *   par défaut (`DEFAULT_PLAN_WEIGHTS`, ceux de Kassbi).
 * - `fallbackAggression` (0 à 100, 50 par défaut) : réglage du seul repli gelé (plan conjoint, plan B : seuils et posture de
 *   `TacticalScore.ts`) ; le livre ne le lit pas.
 * - La journalisation du poireau est installée à la construction : tous les contextes actifs sauf les trois zones
 *   affichées (accessible, danger, visée), coupées par défaut car la zone visée coûte 290k à 690k ops par tour. Pour une
 *   mise au point, on les active par une méthode chaînée : `new LeekProfile().showTargetZone()`. Les messages d'équipe reçus
 *   (`TEAM_MESSAGE`, `[Team] message from …`) sont affichés par défaut : `.showTeamMessages(false)` les coupe.
 * - Les comportements permis (`allow*`) restent à revoir : tous permis.
 * - Le récit dit en fin de tour (`story`, `TurnSpeech.tellLeekLife`) : celui de Kassbi par défaut, `.lifeStory(lignes)` le remplace.
 */
export class LeekProfile {
	public readonly weights: PlanWeights
	public readonly fallbackAggression: number
	public allowHealing = true
	public allowShielding = true
	public allowHiding = true
	/** Configuration de journalisation installée par ce profil (modifiable : les méthodes `show*` et `logContext`). */
	public readonly logConfig: LogConfig
	/** Récit du poireau, curseur propre à ce profil (persiste d'un tour à l'autre). */
	public story = new LeekStory(SPEECH_LEEK_LIFE)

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

	/** Remplace le récit dit en fin de tour (repart de sa première ligne). */
	lifeStory(lines: readonly string[]): this {
		this.story = new LeekStory(lines)
		return this
	}

	/** Active ou désactive un contexte de journalisation quelconque. */
	logContext(context: LogContext, enabled: boolean): this {
		this.logConfig.setEnabled(context, enabled)
		return this
	}
}
