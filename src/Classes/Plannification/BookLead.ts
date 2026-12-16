// @version:5.8
// file version: 5
import { PASSIVE_RISK_STEP } from "../Context/StagnationTracker.js"
import { isSummon, isTurret } from "../Context/Targets.js"

/** Vie à peu près égale (`leadScale`, égalité passive) : part de vie des poireaux ennemis au plus 1,25 fois la mienne. */
export const EVEN_LIFE_BAND = 1.25

/**
 * Égalité passive : tours sans dégât infligé à plein prix avant que la passivité ne réduise le prix de ma perte attendue à vie égale (6 : moitié
 * au 7e, nul au 8e, pas de `PASSIVE_RISK_STEP`). Plus tard qu'en avance (2) : à vie égale, une attente courte reste souvent juste (combats 55167564
 * tour 9 et 55699324 tours 12 à 15, passivité 3 à 6 : l'avance exposée sans tir y perdait 122 PV).
 */
export const EVEN_PASSIVE_TURNS = 6

/** Facteur de passivité à vie égale, de `passiveTurns` tours sans dégât infligé (`StagnationTracker.passiveTurns`) : 1, puis 0,5, puis 0. */
export function evenPassiveFactor(passiveTurns: number): number {
	return Number.isFinite(passiveTurns) ? Math.max(0, Math.min(1, 1 - PASSIVE_RISK_STEP * (passiveTurns - EVEN_PASSIVE_TURNS))) : 1
}

/**
 * Prix de mes PV selon mon avance, en combat sans poireau allié vivant (combat 55743785 : Kassbi à 1 043 PV sur 1 403 recule aux tours 8 à
 * 11 devant le dernier ennemi à 428 PV sur 1 060, qui regagne 190 PV). Le score échange un PV perdu contre un PV infligé au même prix du
 * premier au dernier tour ; or le combat se gagne au premier mort : quand il me reste une plus grande part de ma vie qu'à mes ennemis, je
 * peux perdre plus de PV qu'eux avant de mourir. Le prix d'un PV de ma perte attendue (terme de défense du score, `objectiveOf`) est multiplié
 * par part de vie des poireaux ennemis / part de la mienne, au plus 1 : rien ne change à égalité ni quand je suis derrière. Une perte sûre
 * (poison posé, mes tirs sur moi), le coût d'un tour mortel (`survival`), la limite létale et mes PV simulés ne changent pas : l'avance ne
 * fait accepter aucune mort et ne retire rien à l'antidote. Lu une fois par tour sur l'état réel, arrondi au centième (journal : `lead x…`
 * en fin de ligne `[Book] profile`). Invocations et tourelles ne comptent pas.
 *
 * Avance passive (`passive` : `StagnationTracker.riskFactor`, 1 jusqu'à 2 tours sans dégât infligé par mes actions, 0,5 au 3e, 0 au 4e) : en
 * avance seulement, le facteur est multiplié par lui. Nuls du 11 au 12 décembre (167 combats solo) : 10 nuls cumulent 217 tours où l'ennemi a
 * au plus 45 % de sa vie et moi au moins 60 %, dont 126 sans un dégât (55716182 : Poireaujectile attend 55 tours à 9 cases, l'approche coûtait
 * 45,6 de perte attendue sans tir dans l'horizon). Attendre mène au nul du tour 64 ; à égalité ou derrière, rien ne change, et un tour mortel
 * garde son coût : ce n'est pas l'approche forcée retirée par la fiche 307 (qui jouait sans le score, quelle que soit l'avance).
 *
 * Égalité passive (décision de l'éleveur du 16 décembre 2026) : à vie à peu près égale (part de vie des ennemis au plus `EVEN_LIFE_BAND` fois
 * la mienne), le facteur est la seule passivité, comptée plus tard (`even`, `evenPassiveFactor`). Combat 55936184 (nul) : Poireautecteur à 730 PV sur 757 contre Tottor à 646 sur 646 reste
 * 23 tours à 8 cases, 0 dégât en 64 tours, la case de tir la plus proche à 6 PM ; ses 4 approches lui ont coûté 36 à 226 PV. Derrière (au-delà
 * de la bande), rien ne change.
 */
export function leadScale(me: { readonly life: number; readonly maxLife: number }, enemies: readonly Entity[], passive = 1, even = 1): number {
	let life = 0
	let top = 0
	for (const enemy of enemies) {
		if (isSummon(enemy) || isTurret(enemy) || !(enemy.life > 0)) continue
		life += enemy.life
		top += Math.max(enemy.life, enemy.maxLife || 0)
	}
	if (!(top > 0) || !(me.life > 0) || !(me.maxLife > 0)) return 1
	const mine = Math.min(1, me.life / me.maxLife)
	const scale = life / top / mine
	if (scale > EVEN_LIFE_BAND) return 1
	const factor = scale < 1 ? passive : even
	const risk = Number.isFinite(factor) ? Math.max(0, Math.min(1, factor)) : 1
	return Math.round(Math.min(1, scale) * risk * 100) / 100
}

/**
 * Camp passif (décision de l'éleveur du 16 décembre 2026, guerre 55942558 : GrosPoivreau, à pleine vie dans un camp en tête, reste 8 tours
 * à 20 cases et plus des deux derniers ennemis, sur les cases à danger 0, sans un PT dépensé). En équipe et en guerre (situation `equipe`,
 * lue par `BookTurn`), avec un poireau allié vivant, l'avance ne s'applique pas (`leadScale`) ; à camps de vie à peu près égale ou quand le mien mène (part de vie des poireaux ennemis au plus
 * `EVEN_LIFE_BAND` fois celle de mon camp, moi compris), le prix d'un PV de ma perte attendue fond avec ma passivité : × 1 jusqu'au
 * `TEAM_PASSIVE_TURNS`e tour sec (`StagnationTracker.dryTurns` : sans dégât infligé, sans gel d'approche), × 0,5 au suivant, × 0 après (pas de `PASSIVE_RISK_STEP`). Camp derrière : 1. Le coût d'un
 * tour mortel (`survival`), la limite létale et les pertes sûres ne changent pas : la passivité ne fait accepter aucune mort.
 * Invocations et tourelles ne comptent pas.
 */
export const TEAM_PASSIVE_TURNS = 3

export function campPassiveScale(
	camp: readonly { readonly life: number; readonly maxLife: number }[], enemies: readonly Entity[], dryTurns: number
): number {
	const share = (entities: readonly { readonly life: number; readonly maxLife: number }[]): number => {
		let life = 0
		let top = 0
		for (const entity of entities) {
			if (!(entity.life > 0)) continue
			life += entity.life
			top += Math.max(entity.life, entity.maxLife || 0)
		}
		return top > 0 ? life / top : 0
	}
	const foes = share(enemies.filter((enemy) => !isSummon(enemy) && !isTurret(enemy)))
	const mine = share(camp)
	if (!(foes > 0) || !(mine > 0) || foes / mine > EVEN_LIFE_BAND || !Number.isFinite(dryTurns)) return 1
	return Math.max(0, Math.min(1, 1 - PASSIVE_RISK_STEP * (dryTurns - TEAM_PASSIVE_TURNS)))
}
