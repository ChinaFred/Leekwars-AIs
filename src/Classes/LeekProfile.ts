// @version:5.8
// file version: 6
import { getLogConfig, initLeekLogging, isLeekLoggingInstalled, LogConfig, LOG_CONTEXT, type LogContext } from "../Toolbox/Logger.js"

/**
 * Profil du poireau : tout ce qui le configure, en une déclaration (`new LeekProfile(50)`).
 *
 * - L'agressivité (0 à 100) est fixée à la construction. Elle pèse sur le choix des scénarios du livre (`objectiveFor`,
 *   `BookObjective.ts`) et sur les seuils du repli gelé (`TacticalScore.ts`).
 * - La journalisation du poireau est installée à la construction : tous les contextes actifs sauf les trois zones
 *   affichées (accessible, danger, visée), coupées par défaut car la zone visée coûte 290k à 690k ops par tour. Pour une
 *   mise au point, on les active par une méthode chaînée : `new LeekProfile(50).showTargetZone()`.
 * - Les comportements permis (`allow*`) restent à revoir : tous permis.
 */
export class LeekProfile {
	public readonly aggression: number
	public allowHealing = true
	public allowShielding = true
	public allowHiding = true
	/** Configuration de journalisation installée par ce profil (modifiable : les méthodes `show*` et `logContext`). */
	public readonly logConfig: LogConfig

	constructor(aggression = 50) {
		this.aggression = Math.max(0, Math.min(100, aggression))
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

	/** Active ou désactive un contexte de journalisation quelconque. */
	logContext(context: LogContext, enabled: boolean): this {
		this.logConfig.setEnabled(context, enabled)
		return this
	}
}
