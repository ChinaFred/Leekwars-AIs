---
id: "207"
titre: "Économies d'opérations de la carte : coordonnées en champs, zones à la demande"
couloir: ENN
priorite: P3
moteur: opus
reflexion: high
taille: M
depend_de: [05, 104]
parallele_avec_precedente: non
autres_couloirs: [FSC]
decision_eleveur: prise
etat: a-faire
---
# 207 · Économies d'opérations de la carte : coordonnées en champs, zones à la demande

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (206) | Non : même couloir, une fiche à la fois. |
| Dépend de | 05, 104 |
| Débloque | aucune |
| Couloir | ENN — Modèle de l'ennemi et carte de danger (`src/Classes/Context/`, `src/Brain/TurnObservation.ts`) |
| Priorité | P3 — à décider sur mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Les coordonnées de case sont relues par des accesseurs natifs à chaque accès et les zones atteignables des autres entités sont calculées à chaque tour sans lecteur. Poser les coordonnées en champs sur nos propres entrées, indexer par `cell.id`, et calculer les zones à la demande.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `ThreatMap.ts`, `ReachableCells.ts`, `EnemyMemory.ts` et `ShotPlan.ts` sont sous `src/Classes/Context/` ; `TurnObservation.ts` sous `src/Brain/` ; `BookBeam.ts`, `BookPlanner.ts` et `BookEnemyModel.ts` sous `src/Classes/Plannification/` ; `BulbTurn.ts` sous `src/Team/`. « Natif » veut dire : lecture facturée par le jeu à chaque accès (coûts officiels : `cell.x` et `cell.y` 5 opérations ; portées et type de lancer 15 ; `features` 125 ; `lineOfSight` 31). « Parcours » veut dire : parcours en largeur de `computeReachableCells`.

Les parts « du tour » de cette fiche sont déduites du modèle de coût de l'étude (coûts natifs officiels, plus 0,6 opération par nœud d'expression JavaScript), comparé à trois phases journalisées d'un tour réel (écart de 1 à 3 %). Ce ne sont pas des mesures en combat.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « accesseurs-ops », verdict 1 ; constats d'audit : observation-1.

**Ce qui est établi.** Coordonnées de case, obstacles et caractéristiques d'armes et de puces sont relus par des accesseurs natifs facturés à chaque accès. Le pont JavaScript du moteur ne garde rien en cache, et ses objets (cases, entités, items) sont gelés : rien ne peut y être rangé ; seul `id` est un champ simple. Mais ce natif ne fait que 25 à 31 % des opérations d'un tour (39 % de l'observation) ; le reste est le JavaScript. La part « données fixes » vaut 20 à 25 % du tour ; une première estimation donnait environ 30 %. Elle est surtout dans le faisceau (`expectedHealOf`, `nearestKnownOf`, `bestRetreat`, `summonCells`), pas dans la carte de danger (3 à 5 % du tour, plus de 5 % seulement au-delà d'environ 300 paires).

Ce constat est partagé entre quatre fiches. La fiche 05 fait l'outil de mesure. La fiche 202 fait la partie « items ». La fiche 104 fait `nearestKnownOf` et `bestRetreat`. Celle-ci fait le reste de la partie « coordonnées ».

**Ampleur.** Déduit du modèle :

- accesseurs de données fixes : 20 à 25 % des opérations d'un tour en médiane ;
- coordonnées : gain atteignable de 9 à 12 % du tour si elles deviennent des champs simples de nos propres entrées ; environ 3 % seulement derrière des fonctions `cx(cell)` et `cy(cell)` (un appel coûte 8 nœuds, soit 4,8 opérations, contre 6,2 pour l'accesseur) ;
- parts sur 287 états réels (45 combats) : coordonnées 11,3 à 14,6 % du tour, items 8,5 à 10,3 %, grille 0,7 % ; observation entière 9,4 à 12,1 % ;
- sites natifs par pile d'appel (96 états) : `nearestKnownOf` 3,8 % du tour et `bestRetreat` 2,3 % (confiés à la fiche 104), `bestThreat` 1,3 + 0,5 % (carte de danger), `expectedHealOf` 4,2 % et `summonCells` 1,1 % (items, fiche 202) ;
- carte de danger seule : 3 à 5 % du tour ; une paire coûte 581 opérations, dont 271 natives ;
- déduit à la relecture, à confirmer par la mesure : une fois les fiches 104 et 202 faites, ce qui reste à cette fiche n'est qu'une petite part des 9 à 12 %. D'où l'étape de mesure du travail demandé ;
- items lus une fois par combat (fiche 202) : 7,8 à 9,9 % du tour ;
- trois retouches prototypées plus un instantané des items : 17,5 % du tour (1er décile 12, 9e décile 22), profondeur 3 atteinte dans 203 états sur 287 au lieu de 160.

### Constat 2 — confirmé, gravité mineure, effort S

Source : vérification « accesseurs-ops », verdict 11 ; constats d'audit : observation-12.

**Ce qui est établi.** `updateReachable` (`EnemyMemory.ts`, lignes 246-292) calcule et range à chaque tour la zone atteignable de chaque allié (ligne 267) et de chaque ennemi (ligne 277). Or la planification ne lit que la mienne : `getReachable` n'est appelé que pour `me.id` (`BookTurn.ts` ligne 74, `TurnObservation.ts` ligne 286, `EnemyMemory.ts` ligne 321), et pour les autres seulement par `displayAccessibleZones` (`TurnObservation.ts` lignes 204-229), un affichage coupé par défaut. La carte de danger et les plans d'alliés refont leurs propres parcours (`enemyInputs`, ligne 377 ; `updateAllyContext`, lignes 398 et 404).

**Ampleur.**

- Déduit du modèle : 100 à 180 opérations par case parcourue. En duel, un parcours ennemi inutile vaut 0,5 à 1 % du tour.
- Déduit, d'une ancienne version : en équipe ou contre un boss, 90 à 135 000 opérations par tour. Journal du combat de boss 54979777 : 11 à 14 alliés de 8 à 150 cases et un ennemi à 347 cases parcourus à chaque tour, dans des tours à 81-86 % des opérations.

### Constat 3 — confirmé, gravité mineure, effort S

Source : vérification « accesseurs-ops », verdict 4 ; constats d'audit : carte-danger-11.

**Ce qui est établi.** Trois économies exactes de second rang :

- (a) chaque ennemi armé est parcouru deux fois par tour : sa zone rangée (`updateReachable`, ligne 277), puis sa zone « en ignorant mon corps » (`enemyInputs`, ligne 377). Les deux parcours sont identiques quand ma case est plus loin que ses PM ;
- (b) à dégâts égaux, `bestThreat` continue son parcours pour garder la case de tir d'indice le plus petit (`ThreatMap.ts`, lignes 1013 et 1070). Personne ne lit cette case : les parts de la carte ne sont lues que par le livre (`BookPlanner.ts` ligne 204, `BookEnemyModel.partOf`), qui n'en lit que `enemyId` et `damage` ; `shotCell`, `weapon` et `chips` ne sont lus que par les tests ;
- (c) le bulbe calcule sa carte avant de savoir s'il exécute le plan du chef (`BulbTurn.ts` ligne 32 : `observeForBulb` précède `followerPlanning`).

**Ampleur.**

- Déduit du modèle : un parcours ennemi de 25 à 60 cases coûte 4 000 à 10 000 opérations, soit 0,5 à 1 % du tour.
- (b) : une première estimation donnait 1,3 % du tour. Mesuré sur un banc de l'étude (script non conservé) : paires 103 396 → 91 176, lignes de vue 58 537 → 49 799, aucune carte différente sur 400.
- (a) : mesuré sur le même banc, parcours identiques 429 fois sur 521.
- Chacune reste sous le seuil de 5 % du contrat (section 2).

## Travail demandé

Un commit par économie. Aucune ne change un calcul : mêmes cartes, mêmes dangers. Les fiches 201 à 206 sont intégrées avant celle-ci et ont modifié `ThreatMap.ts`, `EnemyMemory.ts` et `ReachableCells.ts` : retrouve chaque endroit par le nom de la fonction, pas par le numéro de ligne.

### Avant tout : mesurer

1. Avec l'outil de la fiche 05, chiffre sur des tours réels (duel, et combat en équipe ou contre un boss) la part de chaque économie visée : lectures de coordonnées dans la carte et les parcours ; parcours des alliés et des ennemis dans `updateReachable`.
2. Ne fais pas une économie qui pèse moins de 5 % du tour (contrat, section 2 ; skill `profil-ops`). Dis lesquelles tu écartes et sur quel chiffre. L'étude place la carte entière entre 3 et 5 % du tour et chaque économie du constat 3 sous le seuil : attends-toi à en écarter.
3. Lis les deux lignes « À VÉRIFIER AVANT D'AGIR » des risques avant de choisir.

### Commit 1 — coordonnées en champs (constat 1, partie « coordonnées »)

1. Écris d'abord le test à accesseurs comptés (section suivante). Vois-le échouer.
2. Pose les coordonnées en champs simples sur nos propres entrées, là où le parcours les connaît déjà. N'écris pas de module global à accesseurs fonctionnels (`cx(cell)`, `cy(cell)`) : le gain tombe à environ 3 %.
3. Dans cet ordre :
   - `bestThreat` (`ThreatMap.ts`, lignes 955-1100) : tableaux `sx` et `sy` des cases de tir, remplis une fois par ennemi dans `prepare` (à côté de `shotCells`, lignes 715-718). Aujourd'hui `bestThreat` relit `from.x`, `from.y`, `target.x` et `target.y` pour chaque paire (lignes 974, 1024 et 1025) ;
   - `computeReachableCells` (`ReachableCells.ts`, lignes 126-180) : champs `x` et `y` sur `ReachableCell` (lignes 27-30), posés quand le parcours calcule la voisine (lignes 154-155). Aujourd'hui il relit `current.cell.x` et `current.cell.y` pour chaque voisine ;
   - clés par `cell.id` : `ReachableCells.byKey` (lignes 86-93), `ThreatMap.byKey` (`cellKey`, lignes 290-292, lue lignes 360-377) et le cache de ligne de vue (`pairKey`, lignes 101-105). Lis d'abord la première ligne « À VÉRIFIER AVANT D'AGIR ».
4. Hors du couloir, en dernier, et seulement si la mesure le justifie : champs `x` et `y` sur `ZoneCell` (`BookBeam.ts` ligne 89) et géométrie du faisceau. `BookBeam.ts` et `BookPlanner.ts` sont des fichiers du couloir FSC, que la fiche 104 modifie aussi (voir « Critères de fin »). Sinon laisse-les et dis-le dans la réponse finale. L'ordre de l'étude était : tableaux `sx` et `sy`, géométrie du faisceau, parcours en largeur ; la géométrie du faisceau passe ici en dernier parce qu'elle est hors du couloir.
5. Ne mémorise jamais un état. Fixe sur un combat : la correspondance `id` → (x, y), les obstacles, les caractéristiques d'un item. Non fixe : l'entité sur une case, la position, les PV, les PT et PM, les effets, la recharge courante, l'arme en main, les listes d'armes et de puces (`setLoadout` existe).
6. Garde les objets `Cell` de l'API passés tels quels partout (actions natives, identité des objets).
7. Ne change aucun calcul. `tests/threat-map-equivalence.test.mjs`, `tests/threat-map-bound.test.mjs` et `tests/book-beam-equivalence.test.mjs` doivent passer sans y toucher.
8. Chiffre le gain avant et après : lectures comptées par le test (mesuré) × coût officiel (déduit) ; en part du tour avec l'outil de la fiche 05.
9. `ChangeLog.md` : une ligne. Incrémente `// file version: N` de chaque fichier `.ts` modifié.

### Commit 2 — zones des autres entités à la demande (constat 2)

1. Écris d'abord le test du compteur de parcours. Vois-le échouer.
2. `EnemyMemory.updateReachable` (lignes 246-292) : garde mon parcours (lignes 256-258). Pour les alliés et les ennemis, ne calcule plus la zone (`refreshReachable`, lignes 267 et 277). Garde le reste : identification de l'ennemi (`identify`, ligne 275), relevé de ses PM, ménage des morts (lignes 280-290).
3. Relevé des PM : au commit `791ed05`, c'est `observeMp` (lignes 266 et 276), qui alimente `maxMpSeen`, lu par `enemyInputs` pour la carte. La fiche 203, intégrée avant celle-ci, retire `maxMpSeen` et `observeMp`, et lit les PM courants. Règle à tenir dans les deux cas : ce que `enemyInputs` lit pour les PM d'un ennemi reste alimenté.
4. Affichage : `displayAccessibleZones` (`TurnObservation.ts`, lignes 204-229) lit `getReachable` pour chaque allié et chaque ennemi. Calcule ces zones à la demande, seulement quand le contexte `ACCESSIBLE_ZONE` est actif (la fonction sort déjà ligne 206 quand il ne l'est pas).
5. Ligne `[Reachable]` (`observeReachableCells`, lignes 161-175) : elle perd les tailles des autres entités, ou les prend dans les entrées de la carte (`ThreatEnemy.reachable.size` : ennemis armés seulement, zone calculée en ignorant mon corps). Choisis, et écris-le dans `docs/observation-et-faisceau.md` (section 1, étape 3 « Cases atteignables », et tableau du journal, ligne 66). Aucun outil ne lit le contenu de cette ligne : `LWGarden/src/FightSummary.py` la classe en bruit (ligne 81).
6. Ne change pas `updateAllyContext` : il range déjà la zone de l'allié qu'il calcule (lignes 398-399).
7. La carte de danger doit rester identique.
8. Réécris les tests qui figent le comportement actuel, en gardant leur intention, et signale-le (voir les risques).
9. Si la section « Cases atteignables » de `docs/strategies.md` (lignes 200-204) décrit ce qui change, corrige-la en place : le fichier est à 250 lignes pour un budget de 250. `ChangeLog.md` : une ligne. Incrémente `// file version: N` de chaque fichier `.ts` modifié.

### Commit 3 — économie (a) du constat 3, seulement si le commit 2 n'est pas fait

À faire en passant, pas en priorité.

1. Si le commit 2 est fait, ne fais pas ce commit : il ne reste alors qu'un parcours par ennemi armé, celui d'`enemyInputs`, et il n'y a plus de zone rangée à reprendre. Dis-le dans la réponse finale.
2. Sinon, dans `enemyInputs` (`EnemyMemory.ts`, ligne 377) : quand la distance de l'ennemi à ma case dépasse ses PM, reprends la zone déjà rangée par `updateReachable` au lieu de refaire le parcours « en ignorant mon corps » (les deux sont identiques : mon corps est hors d'atteinte).
3. La carte de danger doit rester identique dans les deux cas : ennemi à plus, et à moins, de ses PM de moi.
4. N'applique pas (b) et (c) : voir « Hors périmètre ».

### Dans chaque commit

1. Sujet `perf(...)` de 72 caractères au plus (`scripts/check-commit-message.mjs`).
2. La ligne `Stratégie:` ne peut pas dire « aucun changement de comportement » : moins d'opérations ouvre plus souvent le 3e tour simulé (contrat, section 4). Dis que les calculs sont inchangés et donne le gain chiffré.
3. Donne la preuve d'équivalence : mêmes cartes sur les mondes aléatoires des tests d'équivalence.

## Tests de régression attendus

- **Commit 1, accesseurs comptés.** Nouveau fichier proposé : `tests/cell-accessors.test.mjs` (n'existe pas ; si la fiche 202 a créé `tests/item-accessors.test.mjs`, tu peux y ajouter ce test). Cases factices dont `x` et `y` sont des accesseurs qui incrémentent un compteur ; un tour d'observation complet (`updateReachable`, `updateThreatMap`). Attendu : le nombre de lectures ne dépend plus du nombre de paires ; borne-le par un petit multiple du nombre de cases distinctes parcourues, et fige le compte obtenu. Échoue aujourd'hui : les lectures croissent avec les paires (lu sur le code : quatre lectures par case de tir et par case X ligne 974, quatre de plus par paire examinée lignes 1024-1025, quatre par appel à `pairKey`). La moitié « `features` au plus une fois par item » de ce test appartient à la fiche 202.
- **Commit 1, équivalence.** `tests/threat-map-equivalence.test.mjs`, `tests/threat-map-bound.test.mjs` et `tests/book-beam-equivalence.test.mjs` (existent) passent inchangés.
- **Commit 2, compteur de parcours.** `tests/reachable-cells.test.mjs` (existe ; sa grille trace les appels à `Field.cellFromXY` dans `grid.calls`). Un tour d'observation (`updateReachable`, puis `updateThreatMap`), affichage coupé. Attendu : un parcours pour moi, un par ennemi armé, aucun pour les alliés ni pour un ennemi sans arme ; carte de danger identique à celle d'aujourd'hui. Échoue aujourd'hui : chaque allié et chaque ennemi est parcouru dans `updateReachable` (lu sur le code, lignes 267 et 277).
- **Commit 2, affichage.** `tests/marker.test.mjs` (existe) : contexte `ACCESSIBLE_ZONE` actif, les zones des alliés et des ennemis sont toujours affichées. Passe aujourd'hui et doit continuer de passer.
- **Commit 3 (a).** `tests/threat-map.test.mjs` (existe ; aide `memoryScenario`, ligne 968). Carte identique avec et sans reprise de la zone rangée, pour un ennemi à plus, puis à moins, de ses PM de moi. Passe aujourd'hui ; garde contre une reprise à tort.

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : les clés par `cell.id` cassent bien plus qu'un test.** L'étude annonçait « un test à adapter » (« enemy hypotheses are replaceable functions », `tests/combat-book-beam.test.mjs` ligne 286) : il concerne la table `known` du livre, donc la fiche 104, pas celle-ci. Relu sur le code pour les tables de cette fiche :
  - `ThreatMap` reçoit sa table `byKey` de l'appelant (constructeur public, `ThreatMap.ts` lignes 322-348). 28 appels dans 23 fichiers de tests la bâtissent à la main avec la clé `cell.x * 4096 + cell.y`, dont `tests/book-beam-equivalence.test.mjs` (ligne 69), qui doit pourtant « passer inchangé », et l'aide `tests/helpers/random-world.mjs` (ligne 171) ;
  - `ReachableCells` : un appel bâtit sa table à la main (`tests/future-position-route.test.mjs` ligne 154), et le test « canReach and costTo match by coordinates, not by object identity » (`tests/reachable-cells.test.mjs` lignes 96-102) interroge avec une case d'`id` −1 ;
  - le repli gelé lit ces tables (`dangerAt`, `costTo`) : résultat identique tant que chaque case porte son vrai `id`, ce qui est le cas en combat.
  Ne réécris pas 23 fichiers de tests pour un gain non mesuré. Version conforme : garde la forme du constructeur et le sens des lecteurs ; si la clé interne change, bâtis l'index par `cell.id` à l'intérieur, à partir des entrées reçues. Si même cela oblige à modifier des tests existants, arrête-toi et dis-le (contrat, sections 1 et 5). L'étude ne dit pas comment ses prototypes traitaient ces appelants.
- **À VÉRIFIER AVANT D'AGIR : le constat 2 et l'économie (a) du constat 3 se recouvrent.** Une fois les zones des autres calculées à la demande (commit 2), il n'y a plus de zone rangée à reprendre, et il ne reste déjà qu'un parcours par ennemi armé. C'est pourquoi le commit 3 n'est demandé que si le commit 2 est écarté.
- **Décisions.** À travail égal, aucune décision ne change (prototypes de l'étude : mêmes cartes, mêmes plans à profondeur égale). Mais moins d'opérations ouvre plus souvent le niveau 3 (seuil de 30 % au commit `791ed05`) : 2 à 7 états sur 287 choisissent un autre plan, plus profond.
- **Cases de test sans `id` unique.** Avec des clés par `id`, deux cases factices de même `id` se confondraient. En combat chaque case est un objet unique du jeu.
- **Commit 2, tests qui figent le comportement actuel.** `tests/reachable-cells.test.mjs` : « updateReachable fills the profiles of me, an ally and an enemy » (lignes 250-281) attend les zones de l'allié et de l'ennemi rangées ; la ligne 460 fige `[Reachable] me:23 (3 MP), ally#21:12 (2 MP), enemy#20:13 (2 MP)`. Relis aussi les tests voisins du même fichier (lignes 284 à 400), qui lisent `getReachable` d'un allié ou d'un ennemi, et `tests/marker.test.mjs` (lignes 429-436 et 496).
- **Commit 2, journal.** La ligne `[Reachable]` change de contenu.
- **Économie (b), pour mémoire.** Relâcher l'égalité changerait la case de tir rapportée dans le détail par ennemi : sans effet sur le danger, mais un futur lecteur de `shotCell` aurait une autre valeur.
- **Items, pour mémoire (fiche 202).** Le mémo par instance d'item est exact parce que les items sont des objets uniques du jeu.
- **Sondes.** `refactoring/sondes/accesseurs-ops/` (`instrument.mjs`, `vworld.mjs`, `replay_turn.mjs`, `batch.py`) porte le modèle de coût de l'étude. Ce sont des points de départ non maintenus : chemins absolus à adapter ; la fiche 05 en fait un banc réutilisable. Le banc `bench.mjs` du constat 3 et les copies optimisées de `dist/` ne sont pas conservés.

## Fichiers concernés (prévision)

- `src/Classes/Context/ThreatMap.ts` (commit 1 : `prepare`, `bestThreat`, `cellKey`, `pairKey`)
- `src/Classes/Context/ReachableCells.ts` (commit 1 : `ReachableCell`, `computeReachableCells`, clés)
- `src/Classes/Context/EnemyMemory.ts` (commit 2 : `updateReachable` ; commit 3 : `enemyInputs` ; ajout de la relecture)
- `src/Brain/TurnObservation.ts` (commit 2 : `observeReachableCells`, `displayAccessibleZones`)
- `src/Classes/Plannification/BookBeam.ts`, `src/Classes/Plannification/BookPlanner.ts` (couloir FSC : seulement si l'étape 4 du commit 1 est faite)
- `tests/cell-accessors.test.mjs` (nouveau) ou `tests/item-accessors.test.mjs` (créé par la fiche 202)
- `tests/reachable-cells.test.mjs`, `tests/marker.test.mjs` (commit 2)
- `tests/threat-map.test.mjs` (commit 3)
- `docs/observation-et-faisceau.md`
- `docs/strategies.md` (seulement si la section « Cases atteignables » décrit ce qui change)
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- un commit `perf(...)` par économie, chacun avec sa preuve d'équivalence et son gain chiffré

## Hors périmètre

- La seconde carte du boost de PM : seulement si une puce de PM revient dans l'équipement.
- Relevé à la relecture : la partie « items » du constat 1 (`featuresOf` et `infoOf` dans `ShotPlan.ts`, qui couvrent aussi `expectedHeal`, les infos d'items de `ThreatMap` et de `summonCells`) : fiche 202.
- Relevé à la relecture : `nearestKnownOf` et `bestRetreat`, avec les champs `x` et `y` de `KnownDanger` et la table `known` : fiche 104.
- Relevé à la relecture : un module global à accesseurs fonctionnels : écarté par l'étude.
- Relevé à la relecture : économie (b) du constat 3 (relâcher l'égalité de `bestThreat`). Elle oblige à retirer le test « à dégâts égaux, la case de tir retenue est celle d'indice le plus petit… » (`tests/threat-map-bound.test.mjs`, ligne 166), ce que le contrat interdit sans accord (section 5). Par défaut : laisser.
- Relevé à la relecture : économie (c) du constat 3 (le bulbe lit le plan du chef avant d'observer) : fiche 303.

## Critères de fin

- Seule la partie (2) « coordonnées » du constat sur les accesseurs est demandée ici.
- Ne pas optimiser une phase sous 5 % du tour (skill `profil-ops`) : chiffrer d'abord avec l'outil de la fiche 05.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Relevé à la relecture : si l'étape 4 du commit 1 est faite, la fiche touche `BookBeam.ts` et `BookPlanner.ts` (couloir FSC) : l'intégrer après la fiche 104, et pas pendant qu'une fiche du couloir FSC est en cours d'intégration.

## À trancher par l'éleveur

Deux choix. (1) Accepte-t-on de retirer le test « à dégâts égaux, la case de tir retenue est celle d'indice le plus petit » (tests/threat-map-bound.test.mjs ligne 166) pour l'économie (b) ? Par défaut la fiche la laisse hors périmètre. (2) Veut-on les clés par `cell.id` si elles obligent à modifier des tests existants, pour un gain que l'étude place sous 5 % du tour pour la carte seule ?

**Recommandation de l'étude.** (1) Non. (2) Non tant que le gain reste sous 5 % du tour.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Moteur relu par GET. src/main/resources/polyglot/objects.js : `get x() { return F.getCellX(this.id); }`, `get features() { return feats(F.getWeaponEffects(this.id)); }` ; cases, entités et items sont mis en pool puis gelés (Object.freeze), seul `id` est un champ, aucun cache de x/y ; `me.id` est lui-même un accesseur getEntity (5 ops). polyglot/PolyglotAPIBridge.java, makeProxy : `ai.ops(COSTS[name])` à chaque appel. PolyglotEntityAI.java : opérations = hôte + compteur x 0,6 pour JS ; sort, fill, slice, concat, join, JSON.stringify facturés 1 op par élément. StatementCounter.java : instructions + expressions, prélude exclu. leekscript SystemClass.debug : 1 op par caractère en plus des 100. Coûts relus dans FightFunctions.java et api/function/get-all (5, 5, 15, 125, 31).
Le dépôt public est bien ce qui tourne : j'ai instrumenté une copie de dist pour compter les noeuds d'expression (949 tests sur 956 passent comme sur dist, les 5 échecs lisent src/) et rejoué le tour 1 du combat 55085491 sur sa carte réelle (fight.json) : prepare 44 389 modélisé contre 44 843 au journal (-1 %), cand du niveau 1 50 804 contre 52 552 (-3 %), support 634 contre 640, zones 36 et 17 cases identiques. Sans coût natif, prepare vaudrait 22 500. Tours 2 à 4 (état approché) : hors-planification modélisé 1,01 à 1,23 fois le mesuré.
Parts sur 287 états réels distincts (45 combats, code et équipement actuels) : natif 24,9 % (tout prêt) à 31,1 % (boosts en recharge, total médian 844 k contre 808 k mesurés), coordonnées 11,3 à 14,6 %, items 8,5 à 10,3 %, grille 0,7 %. Observation : 9,4 à 12,1 % du tour ; par paire 581 ops dont 271 natives. Sondes de l'auditeur relancées : mêmes chiffres natifs (109 845, 290 960).
Sites par pile d'appel (96 états) : expectedHealOf 4,2 % du tour, nearestKnownOf 3,8 %, bestRetreat 2,3 %, bestThreat 1,3 + 0,5 %, summonCells 1,1 %.
Impact cité périmé : les 4 tours « carte à 60 % » (55041971, 55041992, 55054681, 55055180) sont des versions antérieures à 681ca8d ; les 33 coupures du combat 55084891 sont des cartes de bulbe (compteur partagé, autre lot).

</details>

<details>
<summary>Constat 2</summary>

Recherche refaite : getReachable n'est appelé que pour me.id (BookTurn.ts:74, TurnObservation.ts:286, EnemyMemory.ts:321) et par displayAccessibleZones (affichage coupé par défaut) ; enemyInputs (EnemyMemory.ts:377) et updateAllyContext (:398) recalculent. getAllyThreatMap, hasHitMe, getProfile, maxKnownWeaponRange n'ont aucun appelant dans src/. Journal du combat de boss 54979777 relu : 11 à 14 alliés de 8 à 150 cases et un ennemi à 347 cases parcourus à chaque tour, dans des tours à 81-86 % des opérations.

</details>

<details>
<summary>Constat 3</summary>

(a) Lu : EnemyMemory.ts:273-277 (refreshReachable par ennemi) puis :377 (computeReachableCells avec ignoreEntityId) ; les deux parcours sont identiques quand ma case est plus loin que ses PM. (b) Lu : les parts de la carte ne sont lues que par BookPlanner.ts:204 et BookEnemyModel.partOf, qui ne lisent que enemyId et damage ; shotCell, weapon, chips ne sont lus que par les tests. Banc bench.mjs (script non conservé) relancé : paires 103 396 vers 91 176, lignes de vue 58 537 vers 49 799, 0 carte différente sur 400, parcours identiques 429 fois sur 521. (c) Lu : BulbTurn.ts:32, observeForBulb précède followerPlanning.

</details>
