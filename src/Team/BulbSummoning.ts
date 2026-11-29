// @version:5.8
// file version: 8
/**
 * Invocation de bulbes : ce que le moteur impose (effet, limite d'équipe, codes de retour). La DÉCISION (invoquer ou non, quand,
 * sur quelle case) est une action du plan du livre, jugée par le score du faisceau (`BookSummon.ts`), jouée par
 * `TacticalExecution.ts` : `me.summon(chip, cell, () => playBulbTurn(profil des bulbes))` (doc officielle `leekwars.d.ts`) ; la
 * fonction est l'IA du bulbe, rejouée à chacun de ses tours dans le module de l'invocateur (il y lit les ordres et les plans du
 * chef, `TeamOrders.ts`, `TeamPlans.ts`) ; sans elle le moteur renvoie -1 (`ChipClass.summon` : 65 invocations sur 65 à -1 dans
 * les combats 55082099 à 55082504). Ce module n'importe pas `BulbTurn.ts` : `Brain/BookTurn.ts` passe l'IA du bulbe à l'exécution.
 * Moteur (`State.summonEntity`) : -2 PT, -3 recharge, -4 case hors portée, hors vue ou occupée, -5 limite d'invocations vivantes de
 * l'équipe atteinte (`Fight.SUMMON_LIMIT`, 8 selon la doc, `summonLimit`). Non vérifié en combat : l'effet `Effect.SUMMON` (14 si la
 * constante est absente), la valeur réelle de `Fight.SUMMON_LIMIT`.
 */

/** Codes de retour d'une invocation (`State.summonEntity` du moteur leek-wars-generator, valeurs de `Attack.java`). */
const SUMMON_RESULTS: Readonly<Record<number, string>> = {
	0: "FAILED", 1: "SUCCESS", 2: "CRITICAL", [-1]: "INVALID_TARGET (AI function, cell or chip refused)", [-2]: "NOT_ENOUGH_TP",
	[-3]: "INVALID_COOLDOWN", [-4]: "INVALID_POSITION", [-5]: "TOO_MANY_SUMMONS", [-8]: "INVALID_STATE (sterile summoner)"
}

export function summonResultName(code: number): string {
	return SUMMON_RESULTS[code] ?? "unknown code"
}

export const SUMMON_EFFECT_FALLBACK = 14

/**
 * Repli de la limite d'invocations si `Fight.SUMMON_LIMIT` est absent ou invalide : 8, valeur de la doc officielle (page SUMMON_LIMIT ;
 * page summon : `USE_TOO_MANY_SUMMONS` « if your team already has the maximum number of living summons (SUMMON_LIMIT, i.e. 8) »).
 */
export const SUMMON_LIMIT_FALLBACK = 8

/**
 * Limite d'invocations VIVANTES de l'équipe, celle du jeu : `Fight.SUMMON_LIMIT` (entier > 0), sinon `SUMMON_LIMIT_FALLBACK`. Toutes
 * les invocations vivantes de l'équipe comptent, pas seulement les miennes (moteur `Team.getSummonCount`).
 */
export function summonLimit(): number {
	const limit: unknown = Fight.SUMMON_LIMIT
	return typeof limit === "number" && Number.isInteger(limit) && limit > 0 ? limit : SUMMON_LIMIT_FALLBACK
}

function summonEffect(): number {
	return typeof Effect !== "undefined" && Effect.SUMMON !== undefined ? Effect.SUMMON : SUMMON_EFFECT_FALLBACK
}

export function isSummonChip(chip: Chip): boolean {
	const effect = summonEffect()
	return chip.features.some((feature) => feature.type === effect)
}
