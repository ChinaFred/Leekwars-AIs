// @version:5.8
// file version: 11

/**
 * Parts de `System.maxOperations`, sauf `BOOK_END_MARGIN` (un nombre d'opérations). Politiques, pas des mesures du moteur. Les limites
 * de volume (cases, ennemis, unités de travail) et les seuils de stratégie restent dans leurs fichiers.
 */
export const OPS_BUDGET = {
	/** Arrêt de la recherche tactique, depuis son entrée (0,30 → 0,60 ; le plafond global SEARCH_GLOBAL borne toujours le tour). */
	TACTICAL_SEARCH: 0.60,
	/**
	 * Arrêt de la recherche du plan B, depuis son entrée. 0,03 → 0,30 : combat 55051455 tours 2-4, coupure à 447 336 /
	 * 2 000 000 (22 %) : plan B sans mouvement, PM 0/5, 10 PT perdus. Le plafond global SEARCH_GLOBAL (0,95, via `searchGlobalCap()`)
	 * borne déjà le tour ; 0,30 reste sous TACTICAL_SEARCH (0,60). Valeur de politique, non calibrée.
	 */
	RESERVE_SEARCH: 0.30,
	/**
	 * Plafond absolu de la construction de la carte de danger (`buildThreatMap`). Combat 55041971 tour 6 : 1 830 paires dont
	 * 886 lignes de vue ont consommé le plafond global (30 cases sur 47, coupure à 1 615 534 / 2 000 000) : plus aucune recherche
	 * ne pouvait démarrer, l'IA est restée sur place et est morte. Une ligne de vue coûte 31 ops (coût officiel, `function/get-all`) :
	 * le coût venait de la boucle des paires, pas de l'appel natif.
	 * Sous le plafond global, il reste de quoi jouer (repli sur la recherche tactique) ; valeur de politique, non calibrée.
	 * 0,40 → 0,60 : à 0,40 la carte était coupée à 817 281 ops (paires 0/16000) alors que le tour entier n'en a coûté que
	 * 1 108 328 (55 %) ; à 0,60 il reste 0,20 avant le plafond global pour le repli.
	 * Carte du tour d'un BULBE : part relative à son compteur d'entrée (`bulbThreatMapFraction`) ; ce compteur garde le report hôte
	 * du chef et des bulbes précédents (combat 55084891 : carte du 3e bulbe coupée à 1 813 824 / 3 000 000).
	 */
	THREAT_MAP: 0.60,
	/**
	 * Plafond absolu du tour : au-delà, ni la recherche tactique, ni le livre, ni le plan B, ni la carte de danger ne continuent.
	 * 0,80 → 0,95 (demande : « ça ne sert à rien de conserver 20 % de marge ») : la fin de tour reste protégée par la réserve
	 * d'exécution (`EXECUTION_TAIL` + deux fois le plus gros segment observé). Risque : un dépassement des 100 % arrête l'IA.
	 * Le chef qui a un allié vivant à planifier s'arrête à `SEARCH_GLOBAL` moins la réserve des plans d'alliés
	 * (`ALLY_PLANS_RESERVE_*`, `searchGlobalCap()` de `ExecutionBudget.ts`) : sans elle, sa recherche prenait tout (combat 55085491
	 * tour 1 : 2 831 302 ops de planification, 96,7 % au total) et `TEAM_PLANS` n'avait plus rien.
	 */
	SEARCH_GLOBAL: 0.95,
	/**
	 * Marge ABSOLUE (opérations, pas une part) gardée sous le maximum par le livre seul (`bookSearchCap()` de `ExecutionBudget.ts`),
	 * à partir d'un maximum de 1 000 000 : plafond de base min(`SEARCH_GLOBAL`, 1 − marge / maximum), soit 0,90 à 1 M, 0,95 à 2 M et 3 M.
	 * Le dépassement à la détection d'une coupure et la fin de tour coûtent un nombre d'opérations à peu près fixe : pire tour mesuré
	 * 61 958 (combat 55031486 : 29 685 de dépassement + 32 273 jusqu'à la ligne `Operations:`), plus la garde d'exécution à 1 M
	 * (1 % + deux segments, environ 20 000), plus une marge. Paramètre de budget, pas une règle tactique. Décision de l'éleveur (fiche
	 * 107) : le repli gelé, la carte de danger et le boost de PM gardent `searchGlobalCap()`.
	 */
	BOOK_END_MARGIN: 100000,
	/**
	 * Plans que le chef calcule pour ses alliés en FIN de tour, après toutes ses actions (`Team/TeamPlans.ts`) : plafond absolu de la
	 * carte de danger de l'allié et de son livre. Rien ne reste à jouer ensuite que des écritures en mémoire et le journal. Avant :
	 * les plafonds de mon tour (0,60 pour la carte), coupés dès le 2e allié (combat 55084891 : 13 tours sur 32, coupure à 60 %).
	 * Ce plafond n'est PAS réduit par la réserve : elle ne retire de la place qu'à la recherche du chef, pour que les plans d'alliés
	 * l'utilisent (premier allié garanti, les suivants selon le coût mesuré du précédent).
	 */
	TEAM_PLANS: 0.95,
	/**
	 * Amorce de la réserve des plans d'alliés (part de `System.maxOperations` retirée à la recherche du chef), tant qu'aucun plan
	 * d'allié n'a été mesuré (tour 1 du chef, ou aucun plan jamais calculé : sans amorce, « jamais mesuré, donc jamais réservé,
	 * donc jamais calculé »). Ordre de grandeur, NON mesuré directement : les lignes `[Book] ops: prepare + beam` du plan d'un allié
	 * donnent 321 k à 448 k ops (11 à 15 % de 3 000 000, médiane 390 k, combat 55084979 et 55084891, un bulbe), plus l'exécution du
	 * chef (~50 k) et la carte de danger de l'allié, non journalisées : 0,20 (600 k) en laisse la marge. Remplacée par la mesure
	 * dès qu'un plan d'allié a été calculé (la ligne `[Team] ally plans cost` la journalise).
	 */
	ALLY_PLANS_RESERVE_PRIMER: 0.20,
	/**
	 * Plafond de la réserve, en part de `SEARCH_GLOBAL` : la moitié, pour qu'un plan d'allié mesuré très long n'affame pas le chef
	 * (sa recherche garde au moins 0,475 du tour). Valeur de politique, non calibrée.
	 */
	ALLY_PLANS_RESERVE_MAX_SHARE: 0.5,
	/**
	 * Réserve de fin de tour du garde d'exécution, en plus de deux fois le plus gros segment observé (la protection mesurée).
	 * 0,03 → 0,01 avec la recherche à 0,95 : à 3 %, il ne restait presque rien pour jouer le plan (exécution ~52 000 ops, 2,6 % de
	 * 2 000 000) ; à 1 %, il reste ~4 % moins deux segments. Valeur de politique, non calibrée.
	 */
	EXECUTION_TAIL: 0.01,
	/** Calcul de `N` (valeur de la case finale pour le tour suivant), depuis son entrée. */
	NEXT_TURN: 0.05,
	/** Plafond absolu de `buildTargetZone`, pour laisser sa fenêtre à la recherche tactique (50 % + fenêtre de recherche : la fenêtre de 60 % dépasse désormais ce reste de 30 %, le plafond global la coupe). */
	TARGET_ZONE: 0.50,
	/**
	 * Route de marche de la sortie de stagnation, depuis son entrée : part de base, multipliée par le nombre de tours
	 * bloqués. 0,04 → 0,10 : combat 55051455 tour 4, coupure à 590 334 / 2 000 000 (30 %, limite 590 265) alors que le
	 * tour n'avait pas consommé ses ops.
	 */
	STAGNATION_ROUTE: 0.10,
	/** Borne de cette part après multiplication (0,30 → 0,45, sous TACTICAL_SEARCH et SEARCH_GLOBAL) ; le plafond global s'y ajoute. */
	STAGNATION_ROUTE_MAX: 0.45
} as const

/**
 * Plafond de la carte de danger d'un bulbe (`observeForBulb`), en part de `System.maxOperations` : `THREAT_MAP` + (entrée / max) ×
 * (1 − `THREAT_MAP` / `SEARCH_GLOBAL`), au plus `SEARCH_GLOBAL`. Son compteur ne repart pas de zéro (moteur : opérations hôte du chef et
 * des bulbes précédents de la manche, instructions remises à zéro) : la carte garde à peu près la même place qu'à une entrée nulle et
 * rejoint le plafond global à une entrée de 95 % (0,60 à 0, 0,82 à 60 %, 0,95 à 95 %). `entry` : compteur lu au début du tour du bulbe.
 * Maximum invalide (hors jeu) : `THREAT_MAP`. Le plafond global et la garde d'exécution restent absolus.
 */
export function bulbThreatMapFraction(entry: number, max: number): number {
	if (!Number.isFinite(max) || max <= 0) return OPS_BUDGET.THREAT_MAP
	const share = Math.max(0, entry) / max
	return Math.min(OPS_BUDGET.SEARCH_GLOBAL, OPS_BUDGET.THREAT_MAP + share * (1 - OPS_BUDGET.THREAT_MAP / OPS_BUDGET.SEARCH_GLOBAL))
}
