// @version:5.8
// file version: 22

/**
 * Parts de `System.maxOperations`, sauf `BOOK_END_MARGIN`, `TIME_GUARD` et `TIME_GUARD_AFTER_CUT` (des nombres d'opérations) et
 * `TIME_GUARD_COLD_SHARE` (part de la garde en vigueur). Politiques, pas des
 * mesures du moteur, sauf la garde de temps (bornes chiffrées sur les coupures de J9). Les limites de volume (cases, ennemis, unités de
 * travail) et les seuils de stratégie restent dans leurs fichiers.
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
	 * Plafond de la carte de danger en tournoi d'IA (poireaux imposés, `ImposedProfile.isAiTournament`). Manche Éleveur du 19 décembre 2026
	 * (niveau 254, 9 à 14 cœurs, 17 à 20 puces) : à 0,60 la carte prenait 2 à 5 M sur 11 M et le livre, sans place, ne rendait aucun plan à 70 %
	 * des tours de l'agile. Les cases de la carte sont lues de la plus proche à la plus lointaine : la coupure retire les plus lointaines.
	 */
	THREAT_MAP_AI_TOURNAMENT: 0.30,
	/**
	 * Plafond absolu du tour : au-delà, ni la recherche tactique, ni le livre, ni le plan B, ni la carte de danger ne continuent.
	 * 0,80 → 0,95 (demande : « ça ne sert à rien de conserver 20 % de marge ») : la fin de tour reste protégée par la réserve
	 * d'exécution (`EXECUTION_TAIL` + deux fois le plus gros segment observé). Risque : un dépassement des 100 % arrête l'IA.
	 * Lu par `searchGlobalCap()` (`ExecutionBudget.ts`), pour toute entité : aucun plan d'allié n'en retire de réserve (fiches 304 et 305).
	 */
	SEARCH_GLOBAL: 0.95,
	/**
	 * Plancher ABSOLU (opérations, pas une part) de la marge gardée sous le maximum par le livre seul (`bookSearchCap()` de
	 * `ExecutionBudget.ts`), à partir d'un maximum de 1 000 000 : marge max(`BOOK_END_MARGIN` ; maximum × `BOOK_END_SHARE`), plafond de
	 * base min(`SEARCH_GLOBAL`, 1 − marge / maximum), soit 0,80 à 1 M, 0,90 à 2 M et 0,9167 à partir de 2,4 M. Manche Guerre du tournoi
	 * d'IA du 24 décembre 2026 : le tank imposé n'a qu'un cœur (1 M) ; avec 100 000, le livre coupé à 900 000 laissait le plan B et la fin du
	 * tour finir au-delà du maximum, et l'IA s'arrêtait dans 88 combats sur 95 (82 tours perdus). Rejeu sous plafond de 40 de ces combats
	 * (512 tours) : tours modélisés à 96,5 % du maximum ou plus 101 → 3, tours où il joue une puce ou une arme 69 → 81 %. Paramètre de budget,
	 * pas une règle tactique. Décision de l'éleveur (fiche 107) : le repli gelé, la carte de danger et le boost de PM gardent `searchGlobalCap()`.
	 */
	BOOK_END_MARGIN: 200000,
	/**
	 * Marge ABSOLUE (opérations) que toute recherche (`searchGlobalCap()` : plan B, carte de danger, repli) laisse sous le maximum, à partir
	 * de 1 000 000 : plafond min(`SEARCH_GLOBAL`, 1 − marge / maximum), soit 0,87 à 1 M, 0,935 à 2 M et 0,95 à partir de 2,6 M. Même mesure
	 * que `BOOK_END_MARGIN` : quand le livre ne rend aucun plan, le plan B jusqu'à 0,95 laissait trop peu à la fin du tour d'un poireau à un cœur.
	 */
	SEARCH_END_MARGIN: 130000,
	/**
	 * Part du maximum gardée par le livre quand elle dépasse `BOOK_END_MARGIN` (fiche 135 : au-delà de 1,2 M). À 3 M, 100 000 ne
	 * couvraient pas la fin d'un tour coupé (combat 55167566, tour 17 : tri du niveau 1 coupé 95 326, journal 11 000 à 17 000, garde
	 * d'exécution 1 % + deux segments) : limite du tour dépassée, deux tours perdus. 1/12 : 250 000 à 3 M. Borne de budget.
	 */
	BOOK_END_SHARE: 1 / 12,
	/**
	 * Garde de temps par tour (fiche 147), en opérations depuis le début de l'exécution (tour d'un poireau : 0 ; tour d'un bulbe : son
	 * compteur d'entrée), quel que soit le maximum du poireau ; lue par `timeGuardCeiling` et `timeGuardBookCap` (`ExecutionBudget.ts`).
	 * Moteur (`PolyglotEntityAI`, copie du 29 novembre) : une exécution de plus de 5 s de temps réel est coupée (`too_much_ops`, tour perdu,
	 * module rechargé), l'IA est neutralisée au 3e dépassement ; le compteur d'opérations ne suit pas le temps. Mesure de J9 (`de569fe`,
	 * opérations à la coupure = `data.ops` − lignes `Operations:`) : hors premier tour d'un contexte, la plus basse coupure est le tour 11 de
	 * 55262043, entre 5,9 M et 8,4 M (déduit : sa somme avec le tour 1 vaut 12,1 M, chacun borné par son coût complet rejoué), soit au pire
	 * 0,85 µs par opération ; ailleurs 12,7 M à 13,6 M (0,37 à 0,39 µs). 3 M → 4 M (décision de l'éleveur, 3 décembre, question 29 : « déploie
	 * avec 4 M ») : 3,4 s à ce pire rythme, sous les 5 s ; aucune coupure de J9 sous 4,7 M. Au rejeu modélisé de J9, la profondeur 3 passe de 24 %
	 * à 35 % des tours de GrosPoivreau (20 M) et de 47 % à 61 % de ceux de Kassbi (7 M) ; les lignes rouges `COUPURE` diront si la marge suffit.
	 * 4 M → 8 M (décision de l'éleveur, 5 décembre : « garde à 8 M pour toutes les IA ») ; combat de test 55392951 sans garde : 5 tours de Kassbi
	 * jusqu'à 5,1 M, aucun coupé par le jeu. Risque connu : au pire rythme de J9 (0,85 µs par opération), 8 M font 6,8 s, au-delà des 5 s du
	 * jeu ; les lignes rouges `COUPURE [jeu]` le diront. Kassbi (7 M) reste borné par son maximum. Borne de budget, pas une règle tactique.
	 * 8 M → 20 M, TEMPORAIRE (décision de l'éleveur, 5 décembre : « enlever la limite à 8 M pour la mettre temporairement à 20 M »). Mesure sur
	 * 475 combats (2 au 5 décembre) : sans garde, 14 tours coupés par le jeu (12 GrosPoivreau, 2 Kassbi), tous entre 16 h 21 et 22 h 23 UTC,
	 * alors que GrosPoivreau y a fini 47 tours à plus de 8 M (13 à plus de 12 M) ; garde 4 M : 7 042 tours, 0 coupure ; garde 8 M : 1 047 tours
	 * (seulement entre 01 h 46 et 03 h 23 UTC), 0 coupure. Risque connu : 20 M est le plafond d'opérations des poireaux à 20 M, la garde ne
	 * les borne donc plus hors premier tour d'un contexte (10 M, alors que les coupures de J9 au premier tour étaient à 4,68 M et 5,12 M).
	 * Filet : après une coupure du jeu, `TIME_GUARD_AFTER_CUT` jusqu'à la fin du combat.
	 * 20 M → 30 M (décision de l'éleveur, 16 décembre : « passer à 30 M au total », donc 15 M au premier tour par la part de 50 %). Le chargement
	 * de l'IA a quitté le tour 1 (bibliothèques en JavaScript, chargées avant le combat par le hook). Mesure sur 431 combats des 14 au 16 décembre,
	 * garde à 20 M : aucune coupure du jeu sur les poireaux à 22 M, 1 083 tours au-dessus de 10 M (jusqu'à 18,4 M) ; au tour 1, un tour sur cinq de
	 * GrosPoivreau butait sur les 10 M. Risque connu : le code reste froid au tour 1 (1,6 à 3 fois plus de temps par opération sur le moteur
	 * local), 15 M peuvent dépasser les 5 s ; à 30 M la garde ne borne plus aucun poireau hors premier tour.
	 */
	TIME_GUARD: 30000000,
	/**
	 * Garde de repli après une coupure du jeu (décision de l'éleveur, 5 décembre : « elle redescend à 4 M pour le reste du combat ; une garde
	 * haute ne coûte alors qu'un tour au pire »). Dès qu'une exécution recharge le module après le tour 1 (`openTurnGuard`, `ExecutionBudget.ts`),
	 * la garde du contexte vaut min(`TIME_GUARD` ; cette valeur) pour cette exécution (× `TIME_GUARD_COLD_SHARE` : code froid) et les suivantes,
	 * tours du poireau et de ses bulbes. 4 M : garde sous laquelle 7 042 tours de poireau des 3 au 5 décembre n'ont eu aucune coupure du jeu.
	 */
	TIME_GUARD_AFTER_CUT: 4000000,
	/**
	 * Garde du premier tour d'un contexte (tour 1, ou tour qui recharge le module après une coupure) : code froid. Mesure de J9 : 55223142
	 * tour 1 coupé à 4,68 M (1,07 µs par opération), Kassbi 55265644 tour 1 à 5,12 M (0,98 µs). 2,3 M → 4 M (décision de l'éleveur, 5 décembre) :
	 * sous la plus basse coupure du jeu observée au premier tour (4,68 M), 4,3 s au pire rythme ; combat de test 55392951 : tour 1 à 3,3 M, non coupé.
	 * Exprimée en part de la garde en vigueur (demande de l'éleveur, 5 décembre) : elle suit la garde. 0,5 × 8 M = 4 M alors ; 0,5 × 20 M = 10 M
	 * au passage temporaire à 20 M ; 0,5 × 30 M = 15 M depuis le 16 décembre (au-dessus des deux coupures ci-dessus : risque connu) ; 0,5 × 4 M = 2 M
	 * après une coupure du jeu.
	 */
	TIME_GUARD_COLD_SHARE: 0.5,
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
