// @version:5.8
// file version: 7
/**
 * Invocation de bulbes : ce que le moteur impose (effet, limite d'équipe, codes de retour). La DÉCISION (invoquer ou non, quand,
 * sur quelle case) est une action du plan du livre, jugée par le score du faisceau (`BookSummon.ts`), jouée par
 * `TacticalExecution.ts` : `me.summon(chip, cell, () => playBulbTurn(profil des bulbes))` (doc officielle `leekwars.d.ts`) ; la
 * fonction est l'IA du bulbe, rejouée à chacun de ses tours dans le module de l'invocateur (il y lit les ordres et les plans du
 * chef, `TeamOrders.ts`, `TeamPlans.ts`) ; sans elle le moteur renvoie -1 (`ChipClass.summon` : 65 invocations sur 65 à -1 dans
 * les combats 55082099 à 55082504). Ce module n'importe pas `BulbTurn.ts` : `Brain/BookTurn.ts` passe l'IA du bulbe à l'exécution.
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
 * Invocations VIVANTES par équipe au plus : moteur `State.SUMMON_LIMIT` = 8 ; au-delà, `summonEntity` renvoie -5
 * (`Team.getSummonCount` compte toutes les invocations vivantes de l'équipe, pas seulement les miennes).
 */
export const SUMMON_LIMIT = 8

function summonEffect(): number {
	return typeof Effect !== "undefined" && Effect.SUMMON !== undefined ? Effect.SUMMON : SUMMON_EFFECT_FALLBACK
}

export function isSummonChip(chip: Chip): boolean {
	const effect = summonEffect()
	return chip.features.some((feature) => feature.type === effect)
}
