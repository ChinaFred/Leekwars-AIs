---
id: "206"
titre: "Quatre petites exactitudes de la carte de danger"
couloir: ENN
priorite: P2
moteur: sonnet
reflexion: high
taille: M
depend_de: [02, 06]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: non
etat: a-faire
---
# 206 · Quatre petites exactitudes de la carte de danger

| | |
|---|---|
| Moteur | **Sonnet** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (205) | Non : même couloir, une fiche à la fois. |
| Dépend de | 02, 06 |
| Débloque | aucune |
| Couloir | ENN — Modèle de l'ennemi et carte de danger (`src/Classes/Context/`, `src/Brain/TurnObservation.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Quatre défauts vrais mais rares, chacun d'une ligne à quelques lignes : nombre d'ennemis vivants passé au repli, plafond de cases porté à la taille de la carte, filtre de « dominance » supprimé, ennemi mort retiré de la carte calculée pour un allié.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `ThreatMap.ts`, `EnemyMemory.ts` et `ReachableCells.ts` sont sous `src/Classes/Context/` ; `TacticalPlanner.ts`, `ReservePlan.ts`, `BookPlanner.ts` et `BookBeam.ts` sous `src/Classes/Plannification/` ; `TurnObservation.ts` sous `src/Brain/` ; `TeamPlans.ts` sous `src/Team/`. « Armé » veut dire : ennemi qui a au moins une arme ou une puce offensive prête.

### Constat 1 — confirmé, gravité mineure, effort S

Source : vérification « modele-ennemi », verdict 5 ; constats d'audit : observation-9, carte-danger-14.

**Ce qui est établi.** `ThreatMap.enemyCount` vaut le nombre d'entrées passées à `buildThreatMap` (`enemies.length`, `ThreatMap.ts` ligne 1170). Or `EnemyMemory.enemyInputs` saute les ennemis sans item offensif prêt (`EnemyMemory.ts`, lignes 363-365) : le champ compte donc les ennemis armés. Le repli gelé le compare au nombre d'ennemis vivants (`TacticalPlanner.ts` ligne 164, `ReservePlan.ts` ligne 216). Dès qu'un vivant n'est pas armé, le plan conjoint lève « stale/inconsistent enemy count » et le plan B traite le danger comme inconnu. Le commentaire du champ dit le contraire de ce que fait le code (`ThreatMap.ts` ligne 306). Le livre ne lit pas ce champ.

**Ampleur.**

- Mesuré dans les journaux : 17 tours sur 4 974 ont moins d'armés que de vivants (5 combats : 54931579, 54931870, 54982229, 55085310, 55085315). 3 d'entre eux sont des replis « stale/inconsistent enemy count » (3 combats sur 443) ; dans les 14 autres, le livre a joué et le défaut est sans effet.
- Le défaut ne touche que le repli gelé. C'est une correction de bug, permise par le contrat (section 1).
- Il se cumulait avec le défaut de recharge traité par la fiche 201 : un ennemi dont la seule puce offensive (Venin) était crue en recharge sortait de la carte et faisait tomber le compte.

### Constat 2 — confirmé, gravité mineure, effort S

Source : vérification « modele-ennemi », verdict 8 ; constats d'audit : observation-13.

**Ce qui est établi.** `MAX_REACHABLE_CELLS` vaut 500 (`ReachableCells.ts` ligne 17), moins que les 613 cases de la carte (35 × 18 − 17, soit le losange de rayon 17). Une zone ennemie de plus de 500 cases est marquée tronquée (lignes 169-172). `ThreatMap.inputsTruncated` devient vrai (`ThreatMap.ts`, lignes 1123-1125) et le livre rend la main (« truncated data », `BookPlanner.ts` lignes 155-158), à chaque tour tant que l'ennemi garde ces PM.

**Ampleur.**

- Mesuré dans les journaux (4 985 lignes `[Reachable]`) : aucune zone tronquée dans l'archive. Plus grande zone : 490 cases (un ennemi à 48 PM, combat de boss 54979777), soit une marge de 10 cases, dans un seul combat.
- Défaut latent, effet nul aux niveaux joués. Déduit : contre un boss à très gros PM sur une carte peu encombrée, repli gelé à tous les tours.

### Constat 3 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « modele-ennemi », verdict 6 ; constats d'audit : carte-danger-6.

**Ce qui est établi.** Le filtre `dominates` (`ThreatMap.ts` lignes 526-533, appliqué lignes 639-643) écarte une arme en comparant les dégâts de chaque arme seule (`weaponOnlyDamage`, lignes 516-519). Or le plan réel est un sac à dos arme plus puces : une arme écartée, y compris l'arme équipée, peut laisser des PT qu'une puce remplit. Le défaut de logique est réel. Son effet en conditions réelles est nul dans l'archive ; une première estimation l'annonçait « sur l'équipement le plus courant », le rejeu ne le confirme pas.

**Ampleur.**

- Mesuré par rejeu : 0 tour sur 4 800 où une case change sans le filtre.
- Mesuré sur les équipements de l'archive : 7 équipements ennemis sur 222 (à deux armes de dégâts ou plus) sont exposés en théorie, chacun vu dans 1 ou 2 combats ; écart au plus de 16 % (pistolet, magnum, flamme à 11 PT, combat 55084846), surtout aux distances 1 et 2.
- Sens dangereux (danger sous-estimé), mais marginal aux niveaux joués.
- Mesuré sur le même rejeu : le filtre n'économise rien de mesurable (paires et lignes de vue identiques avec et sans lui).

### Constat 4 — confirmé, gravité mineure, effort S

Source : vérification « modele-ennemi », verdict 4 ; constats d'audit : observation-8, carte-danger-7.

**Ce qui est établi.** En fin de tour, le chef calcule la carte d'un allié ou d'un bulbe par `updateAllyContext(ally, turn, null, …)` (`EnemyMemory.ts`, lignes 392-413 ; appelé par `contextForAlly`, `TurnObservation.ts` lignes 367-376, depuis `TeamPlans.ts` lignes 230-232). Cette branche repart de `threatInputs`, les ennemis du début de mon tour (lignes 402-405), sans retirer ceux que je viens de tuer. Leur part de danger reste dans la carte de l'allié. Le faisceau de l'allié ne la retire jamais : il n'enlève que la part des ennemis morts dans son état simulé, et le mort n'y figure pas.

**Ampleur.**

- Mesuré dans les combats archivés (`fight.json`) : 322 mises à mort pendant un tour de Kassbi ; 49 avec d'autres ennemis encore vivants ; 1 seule avec un allié ou un bulbe vivant pour qui un plan est calculé (55084979).
- Sens : danger surestimé pour l'allié (recul ou protection inutile, case jugée mortelle à tort pour un bulbe à peu de PV). Jamais dangereux.
- Déduit : avec un bulbe invoqué à chaque combat, plafond de l'ordre de 1 % des tours (les 49 cas).

## Travail demandé

Quatre commits, dans cet ordre. Chacun est indépendant des trois autres. Les fiches 201 à 205 sont intégrées avant celle-ci et ont modifié `ThreatMap.ts` et `EnemyMemory.ts` : retrouve chaque endroit par le nom de la fonction, pas par le numéro de ligne. Pour chaque commit : écris d'abord le test de la section suivante, vois-le échouer, puis fais le changement. Lis d'abord les lignes « À VÉRIFIER AVANT D'AGIR » des risques : plusieurs tests existants figent le comportement actuel.

### Commit 1 — `fix(danger): le nombre d'ennemis de la carte est celui des vivants`

1. `ThreatMap.ts` : ajoute une option `enemyCount` à `ThreatMapOptions` (lignes 268-280). Dans `buildThreatMap`, rends `options.enemyCount ?? enemies.length` (ligne 1170). Corrige le commentaire du champ (ligne 306) : ennemis vivants, armés ou non.
2. `EnemyMemory.updateThreatMap` (lignes 315-344) : passe le nombre d'ennemis vivants distincts de la liste `enemies` reçue (même filtre que le début de la boucle d'`enemyInputs`, lignes 350-354 : `life > 0`, un seul passage par `id`).
3. Garde le nombre d'armés dans `ThreatUpdate.enemies` (`inputs.length`, ligne 339) : la ligne `[Threat]` du journal dit toujours « N armed enemies ».
4. `EnemyMemory.updateAllyContext` (lignes 392-413) : quand `enemies` n'est pas nul (tour d'un bulbe, dont le repli `planAct` lit ce champ), passe le même compte. Quand `enemies` est nul (carte qu'un chef calcule pour un allié), ne passe rien : cette carte n'est lue que par le livre (`TeamPlans.ts` lignes 230-232), qui ne lit pas `enemyCount`.
5. `EnemyMemory.threatMapFor` (lignes 425-430) bâtit une autre carte avec les mêmes entrées, lue par la seconde recherche du repli (boost de PM, `TacticalPlanner.ts` lignes 49-67, même contrôle ligne 164). Passe-lui le compte de la carte du tour (`this.threatMap.enemyCount`), sinon cette seconde recherche lèverait à son tour « stale/inconsistent enemy count ». Relevé à la relecture du code ; l'étude ne citait que `updateThreatMap` et `updateAllyContext`.
6. Ne change pas `buildTargetZone` (ligne 1621) : la zone visée ne sert qu'à l'affichage.
7. Ne touche à aucun lecteur gelé : `TacticalPlanner.ts` ligne 164 et `ReservePlan.ts` ligne 216 restent tels quels.
8. Réécris les tests qui figent le défaut, en gardant leur intention, et signale-le (contrat, section 5). La liste est dans les risques.
9. Documents, dans le même commit : `docs/strategies.md`, une phrase en place là où le contrôle `ThreatMap.enemyCount` est cité (ligne 19) ou dans la section « Carte de danger » : le compte est celui des vivants. `ChangeLog.md` : une ligne.
10. Incrémente `// file version: N` de chaque fichier `.ts` modifié.

### Commit 2 — `fix(danger): plafond de cases à la taille de la carte`

1. `ReachableCells.ts`, ligne 17 : porte `MAX_REACHABLE_CELLS` à 613. Une zone qui couvre toute la carte est alors complète : la coupure n'a lieu qu'à l'ajout d'une 614e case (lignes 169-172), qui n'existe pas en combat.
2. Mets à jour le commentaire qui justifie 500 (lignes 11-16). Dis-y aussi ceci : un ennemi à plus de 500 cases de tir coûte cher à la carte de danger (les paires sont proportionnelles aux cases de tir) ; c'est alors le plafond d'opérations de la carte qui coupe, avec le même repli.
3. `EnemyMemory.ts`, commentaire d'`updateThreatMap` (ligne 310, « ≤ ~4 × 500 appels ») : mets le chiffre à jour.
4. Ne touche pas à `RESERVE_LIMITS.cells` = 500 (`ReservePlan.ts` ligne 32) : c'est une borne propre au repli gelé.
5. Adapte les deux tests qui figent 500 (voir les risques), en gardant leur intention.
6. Documents, dans le même commit : `docs/strategies.md`, ligne 203 (« Plafond `MAX_REACHABLE_CELLS` = 500 ») et ligne 233 (« coupure de la zone atteignable à 481 cases »). `ChangeLog.md` : une ligne.
7. Incrémente `// file version: N` de chaque fichier `.ts` modifié.

### Commit 3 — `fix(danger): retire le filtre de dominance des armes`

À faire en passant, pas en priorité.

1. `ThreatMap.ts` : supprime `dominates` (lignes 526-533) et `weaponOnlyDamage` (lignes 516-519). Dans `prepareVariant`, garde toutes les armes de `found` (lignes 639-643 : retire le filtre, garde la pose de `index`). `MAX_THREAT_WEAPONS` reste la seule borne.
2. La fiche 204, intégrée avant, a retouché ce filtre (une arme à vulnérabilité ne devait plus être écartée). Supprime le filtre entier, exception comprise.
3. `tests/threat-map-equivalence.test.mjs` : retire le même élagage de l'oracle `naiveBest` (lignes 195-206 : `alone`, `dominates`, le filtre de `weapons`). Corrige le commentaire d'en-tête (lignes 98-101), qui annonce trois élagages dont « une arme dominée écartée ».
4. `docs/strategies.md`, lignes 222-223 : la phrase cite « élagage des configurations dominées ». Elle vise aussi les configurations de boosts, dont l'élagage est exact et reste. Précise-la (« configurations de boosts dominées ») ; ne la retire pas.
5. Ne raffine pas le filtre à la place : la suppression est le plus simple, et la carte devient exacte sur ce point.
6. `ChangeLog.md` : une ligne. Incrémente `// file version: N` de `ThreatMap.ts`.

### Commit 4 — `fix(danger): un ennemi tué ce tour sort de la carte d'un allié`

1. Vérifie d'abord que ce commit a encore un objet (voir « Critères de fin ») : si `playBookTurn` n'appelle plus `planForAllies` (fiche 304 intégrée), `contextForAlly` n'a plus d'appelant en jeu. Dans ce cas, dis-le et saute ce commit.
2. `EnemyMemory.updateAllyContext`, branche `enemies === null` (lignes 402-405) : ne garde de `threatInputs` que les entrées dont l'`id` est celui d'une entité vivante de `field`. `contextForAlly` passe déjà `aliveEnemies()` dans `field`, avec les alliés (`TurnObservation.ts` lignes 372-373) : tires-en l'ensemble des `id`. Une ligne de filtre.
3. Garde le cas « `field` vide » sans danger : le paramètre vaut `[]` par défaut, et un filtre aveugle viderait alors la carte (danger 0 partout, sens dangereux). Les deux appelants actuels passent les ennemis vivants (`contextForAlly`, et `tests/threat-map-sight.test.mjs` ligne 112). Dis dans la réponse finale ce que tu as fait de ce cas.
4. Ne change rien à la branche `enemies !== null` (tour d'un bulbe) : elle relit déjà les ennemis vivants.
5. Documents, dans le même commit : `docs/observation-et-faisceau.md`, section 1, étape 4 (phrase sur la carte qu'un chef calcule pour un allié) ; `docs/strategies.md`, ligne 32 (« d'après les ennemis observés par le chef »), en place. `ChangeLog.md` : une ligne.
6. Incrémente `// file version: N` de chaque fichier `.ts` modifié.

## Tests de régression attendus

- **Commit 1.** `tests/tactical-planner.test.mjs` (existe). Réécris le test « EnemyMemory map omitting an unarmed enemy causes explicit unknown-danger fallback » (lignes 579-596) : deux ennemis vivants, un armé et un sans item (le cas de combat est un poireau armé et son bulbe de soin). Attendu : `getThreatMap().enemyCount` = 2, et `evaluateTacticalPlans` ne rend plus la raison « stale/inconsistent enemy count ». Échoue aujourd'hui : le compte vaut 1 et le plan conjoint est refusé (c'est ce que le test actuel affirme).
- **Commit 2.** `tests/reachable-cells.test.mjs` (existe). Entité à 60 PM sur une carte vide de 613 cases (losange de rayon 17 ; la grille de ce fichier est rectangulaire : borne-la par des obstacles ou par un `Field.cellFromXY` propre au test). Attendu : `truncated` faux et 613 cases. Échoue aujourd'hui : zone tronquée à 500.
- **Commit 3.** `tests/threat-map.test.mjs` (existe ; aides `weapon`, `chip` et `addEnemy`). Ennemi à 11 PT et force 100, à distance 4 de ma case. Pistolet équipé (coût 3, dégâts 15 à 20, portée 1 à 7, 4 usages), magnum en réserve (coût 5, 25 à 40, portée 1 à 8, 2 usages), puce flamme (coût 4, 29 à 31, portée 2 à 7, recharge 0, 3 usages) ; valeurs relues dans les données publiques du jeu. Attendu : danger 155 (2 flammes à 60 + 1 tir de pistolet à 35, 11 PT). Échoue aujourd'hui : 130 (2 tirs de magnum à 65 ; le pistolet est écarté par le filtre).
- **Commit 3, équivalence.** `tests/threat-map-equivalence.test.mjs` (existe) passe avec l'oracle sans élagage d'armes. Aujourd'hui ni la présence ni l'absence du filtre n'est couverte : l'oracle l'applique aussi.
- **Commit 4.** `tests/threat-map-sight.test.mjs` (existe ; l'aide `chiefAndAllyViews`, ligne 109, appelle déjà `updateAllyContext(ally, 1, null, [], {}, [leader, ally, enemy])`). Le chef calcule sa carte avec deux ennemis (l'aide `myTurn` de ce fichier n'en prend qu'un : étends-la) ; l'un passe à 0 PV et sort de `field` ; puis `updateAllyContext(ally, turn, null, …)`. Attendu : aucune part de cet ennemi dans `breakdownAt` de la case de l'allié. Échoue aujourd'hui : sa part reste (52,5 dans la sonde de l'étude, script non conservé ; la valeur dépend de l'arme choisie).

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : commit 1, les tests à reprendre ne sont pas ceux que l'étude annonçait.** L'étude annonçait « deux assertions de tests de coffres à ajuster (0 devient 1) » : `tests/chest-danger-fights.test.mjs:201` et `tests/chests-planning.test.mjs:146`. Relu sur le code :
  - `tests/chest-danger-fights.test.mjs`, ligne 201 : oui, `enemyCount` passe de 0 à 1 (un ennemi vivant sans item connu) ;
  - `tests/chests-planning.test.mjs`, ligne 146 : non. Ce test n'a aucun ennemi vivant (`arena({ enemy: false })`), le compte reste 0 ;
  - `tests/chests-planning.test.mjs`, lignes 108-114 (« control: without the Chest class… ») : oui. Il attend `enemyCount` = 1 et la raison « stale/inconsistent enemy count » ; après le correctif le compte vaut 2 et le plan conjoint n'est plus refusé pour cette raison ;
  - `tests/tactical-planner.test.mjs`, lignes 579-596 : oui. Ce test fige le défaut lui-même (compte 1, repli « danger unknown »). C'est lui qui devient le test de régression du commit 1 ;
  - `tests/strength-boost-turn.test.mjs`, ligne 34 : un commentaire dit que la carte « compte les ennemis armés ». À corriger.
- **À VÉRIFIER AVANT D'AGIR : commit 2, l'étude disait « nul en comportement » sans citer de test, mais deux tests figent 500.** Relu sur le code :
  - `tests/reachable-cells.test.mjs`, lignes 181-206 : il attend `MAX_REACHABLE_CELLS` = 500, 500 cases, 481 cases de coût 15 au plus et un coût maximal de 16. Avec 613 : le losange de rayon 17 fait exactement 613 cases, le coût maximal devient 17 ;
  - `tests/threat-map.test.mjs`, lignes 898-907 (« truncated reachable inputs are flagged ») : sa zone ennemie fait 509 cases (16 PM depuis (20,30) sur une grille de 41 × 41). Elle est tronquée à 500, elle ne l'est plus à 613. Agrandis la zone (un losange de rayon 18 fait 685 cases) pour garder l'intention : une entrée tronquée est signalée.
- **Commit 1, effet.** Faible : le repli gelé retrouve le plan conjoint dans des tours où il jouait le plan B. Aucun code gelé n'est modifié ; seule sa donnée d'entrée est corrigée.
- **Commit 1, autres tests.** Supposé, non vérifié test par test : des tests de tour complet avec un ennemi sans arme peuvent changer de chemin (plan conjoint au lieu du plan B) sans citer la raison « stale/inconsistent enemy count ». Seuls les deux tests listés plus haut la citent. Lance toute la suite après ce commit ; pour chaque test touché, garde son intention et signale-le.
- **Commit 2, effet.** Nul aux niveaux joués (aucune troncature dans l'archive). Coût : voir l'étape 2.
- **Commit 3, coût.** Quelques plans de plus par signature ; paires et lignes de vue inchangées. Mesuré sous Node sur le rejeu : +17 % de temps processeur, bruit compris. Non mesuré en opérations du jeu. L'étude annonce qu'aucun test existant ne casse sans le filtre ; elle l'a mesuré pour le test d'équivalence (24 tests sur 24 contre une copie de `dist/` sans le filtre, non conservée). Si un autre test casse, dis-le.
- **Commit 4, effet.** Nul sur le chemin du chef. Coût en baisse : un parcours ennemi de moins par ennemi tué.
- **Documents.** `docs/strategies.md` est à 250 lignes pour un budget de 250 (`scripts/check-doc-budget.mjs`) : modifie en place, n'ajoute pas de ligne.
- **Sondes.** `refactoring/sondes/modele-ennemi/scripts/` garde `replay.mjs` (rejeu des 4 800 tours), `logscan.py` (comptes des journaux) et `dom_check.mjs` (balayage des équipements, constat 3). Ce sont des points de départ non maintenus : chemins absolus à adapter ; `replay.mjs` et `dom_check.mjs` lisent une copie de `dist/` sans le filtre et des fichiers de données qui ne sont pas conservés. Les sondes `probe_memory.mjs`, `probe_dominance2.mjs` et `probe_ally.mjs`, citées dans les preuves, ne sont pas conservées.

## Fichiers concernés (prévision)

- `src/Classes/Context/ThreatMap.ts` (commit 1 : option `enemyCount` ; commit 3 : filtre de dominance)
- `src/Classes/Context/EnemyMemory.ts` (commit 1 : `updateThreatMap`, `updateAllyContext`, `threatMapFor` ; commit 2 : un commentaire ; commit 4 : `updateAllyContext` ; ajout de la relecture)
- `src/Classes/Context/ReachableCells.ts` (commit 2 ; ajout de la relecture)
- `src/Brain/TurnObservation.ts` (commit 4 : seulement si la liste des ennemis vivants doit être passée autrement que par `field`)
- `tests/tactical-planner.test.mjs`, `tests/chests-planning.test.mjs`, `tests/chest-danger-fights.test.mjs`, `tests/strength-boost-turn.test.mjs` (commit 1)
- `tests/reachable-cells.test.mjs`, `tests/threat-map.test.mjs` (commit 2)
- `tests/threat-map.test.mjs`, `tests/threat-map-equivalence.test.mjs` (commit 3)
- `tests/threat-map-sight.test.mjs` (commit 4)
- `docs/strategies.md`
- `docs/observation-et-faisceau.md` (commit 4)
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(danger): le nombre d'ennemis de la carte est celui des vivants`
- `fix(danger): plafond de cases à la taille de la carte`
- `fix(danger): retire le filtre de dominance des armes`
- `fix(danger): un ennemi tué ce tour sort de la carte d'un allié`

## Hors périmètre

- L'attribution des frappes à plusieurs ennemis (posture) : ne rien faire.
- Relevé à la relecture : lire la taille réelle de la carte au lieu de la constante 613 (autre voie du constat 2). Non demandé : 613 est la taille maximale de la carte du jeu.
- Relevé à la relecture : raffiner le filtre de dominance au lieu de le supprimer (autre voie du constat 3). Écarté par l'étude.

## Critères de fin

- Le quatrième commit est sans objet si la fiche 304 supprime les plans calculés pour les bulbes : le dire et le sauter.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Relevé à la relecture : aucun fichier source d'un autre couloir n'est modifié. Mais le commit 1 change la donnée que lit le repli gelé (couloir REP : `TacticalPlanner.ts` ligne 164, `ReservePlan.ts` ligne 216) et réécrit un test de `tests/tactical-planner.test.mjs` : ne pas l'intégrer pendant qu'une fiche du couloir REP (401) est en cours d'intégration.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Code relu : EnemyMemory.ts:363-365 (`continue`), ThreatMap.ts:1170 (`enemyCount: enemies.length`), commentaire du champ l.306 qui dit le contraire, TacticalPlanner.ts:164, ReservePlan.ts:216. Sonde observation/probe_memory.mjs (script non conservé) cas A relancée : 2 vivants, enemyCount 1, plan conjoint null. Journaux recomptés (`refactoring/sondes/modele-ennemi/scripts/logscan.py` et un second script) : 17 tours sur 4 974 ont moins d'armés que de vivants (5 combats : 54931579, 54931870, 54982229, 55085310, 55085315) ; 3 lignes « stale/inconsistent enemy count ». Des tests figent le comptage actuel : tests/chest-danger-fights.test.mjs:201 et tests/chests-planning.test.mjs:146 (enemyCount 0 avec un ennemi sans item).

</details>

<details>
<summary>Constat 2</summary>

Code relu : ReachableCells.ts:17 et :169-172, ThreatMap.ts:1123-1125, BookPlanner.ts:155-158. Journaux recomptés (`refactoring/sondes/modele-ennemi/scripts/logscan.py`, 4 985 lignes `[Reachable]`) : plus grande zone 490 cases (« enemy#9 », 48 PM, combat de boss 54979777), aucune zone tronquée. 613 = 35 x 18 - 17, vérifié.

</details>

<details>
<summary>Constat 3</summary>

Sondes relancées (probe_dominance2.mjs, script non conservé : 59 cas sur 4 000 tirages ALÉATOIRES d'armes, pire 130 pour 155). J'ai copié dist/ dans mon dossier et neutralisé `dominates` (dist-nodom) : le pire cas de l'auditeur donne bien 130 avec, 155 sans. Puis conditions réelles : (1) rejeu des 4 800 tours de Kassbi : AUCUNE case ne change sans le filtre ; (2) `refactoring/sondes/modele-ennemi/scripts/dom_check.mjs` : sur les 222 équipements ennemis distincts à 2 armes de dégâts ou plus de l'archive, 7 seulement sont sensibles dans au moins une configuration (arme équipée, PT, distance 1 à 12), chacun vu dans 1 ou 2 combats, écart maximal 16 % (pistolet, magnum, flamme à 11 PT, combat 55084846), surtout aux distances 1 et 2. Coût : paires (554 229) et lignes de vue (465 449) identiques avec et sans filtre ; le filtre ne rapporte donc rien de mesurable. Tests : la copie du test d'équivalence lancée contre dist-nodom passe 24 sur 24 : ni la présence ni l'absence du filtre n'est couverte (l'oracle l'applique aussi, l.199-206).

</details>

<details>
<summary>Constat 4</summary>

Code relu : EnemyMemory.ts:402-405 (branche `enemies === null` : `this.threatInputs?.map(...)` sans filtre de vie), TurnObservation.ts:368-376 (`contextForAlly`), TeamPlans.ts:230-232. BookBeam.ts:501-505 : `stateDanger` ne retire que les parts de `facts.dead`, ennemis morts DANS l'état simulé ; BookPlanner.ts:206-209 construit `root.enemies` avec les vivants seulement. Sondes relancées : carte-danger/probe_ally.mjs (52,5 après la mort de B, 0 dans la carte que l'allié calcule lui-même) et observation/probe_memory.mjs cas D (146,3 avant et après) ; scripts non conservés.

</details>
