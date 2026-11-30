---
id: "107"
titre: "Budget du faisceau : garde par parent, niveau partiel gardé, fin de la règle des 30 %"
couloir: FSC
priorite: P1
moteur: fable
reflexion: high
taille: L
depend_de: [02, 06]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: prise
etat: a-faire
---
# 107 · Budget du faisceau : garde par parent, niveau partiel gardé, fin de la règle des 30 %

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (106) | Non : même couloir, une fiche à la fois. |
| Dépend de | 02, 06 |
| Débloque | 111, 115, 117 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | L (plusieurs sessions) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Un niveau du faisceau coupé en cours est jeté en entier (1,64 M d'opérations perdues dans le seul cas récent) et une règle périmée (30 % dépensés) empêche le 3e tour simulé dans 19 tours sur 20 arrêtés à la profondeur 2. Garder le travail déjà fait, puis retirer la règle des 30 %, sauter un niveau qui ne peut pas changer le tour joué, et donner une marge absolue aux poireaux à 1 M.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BookBeam.ts`, `BookBudget.ts`, `BookPlanner.ts` et `ExecutionBudget.ts` sont sous `src/Classes/Plannification/`. Les combats cités sont sous `LWGarden/Data/fights/<id>/` (`logs.json`). « Niveau » : un tour simulé du faisceau (le niveau 1 est le tour joué). « Parent » : un nœud du faisceau, développé pour ouvrir le niveau suivant. « Sonde » : un script de l'étude sur des mondes simulés, pas sur des combats.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « budget-recherche », verdict 2 ; constats d'audit : mesures-ops-5, faisceau-5.

**Ce qui est établi.** Avant d'ouvrir un niveau, `runBeam` (`BookBeam.ts`, lignes 1816-1896) compte les parents payables : reste d'opérations / (coût par nœud du niveau précédent × `NODE_COST_MARGIN`, 0,55 ; ligne 1841). Cette marge sous-estime le coût d'un nœud du niveau suivant : le rapport mesuré niveau 3 / niveau 2 par nœud a pour médiane 0,91, pour 9e décile 1,41 et pour maximum 3,37. Et quand le budget coupe un niveau en cours (bloc `catch`, lignes 1871-1884), le niveau est jeté en entier pour `k ≥ 1` ; seul un tour 1 coupé garde ses étapes. Recalibrer la marge ne corrige pas le seul cas récent journalisé : il faut une garde par parent à l'intérieur du niveau, et garder le niveau partiel.

**Ampleur.** MESURÉ dans l'archive : 1 niveau coupé sur 443 tours récents de Kassbi (0,2 %, versions `51a215f` à `c7da0ca`) ; 33 sur 910 tours avant `51a215f` ; 34 niveaux coupés en tout, 19,56 M d'opérations. Le cas récent est le combat 55085491, tour 1 : ligne `[Book] ops … 3:5n/1638962!`, soit 1,64 M d'opérations perdues, tour fini à 96,7 %. DÉDUIT de ce journal : à l'ouverture du niveau 3 il restait environ 1,61 M d'opérations et un nœud du niveau 2 avait coûté 171 890 ; les 5 nœuds sont ouverts avec une marge de 0,55 (17 payables), de 1,0 (9) comme de 1,5 (6) ; il aurait fallu au moins 1,88. MESURÉ par sonde (1 500 mondes, coupure simulée après i parents du niveau 3) : un niveau partiel gardé donne le même résultat qu'un niveau ouvert sur i parents, dans 6 000 cas sur 6 000 ; gardé après 1 parent, il ne corrige aucun des 164 tours que le niveau 3 change ; après 2 parents 34 %, après 3 65 %, après 4 84 % ; 2 à 4 tours dégradés sur 1 336. Rare aujourd'hui parce que le budget est rarement tendu ; ce sera le cas courant dès qu'on élargit la recherche ou qu'on retire la règle des 30 %. Le code du cas mesuré (bulbes simulés dans le faisceau) a été réécrit depuis : fréquence actuelle non mesurée.

### Constat 2 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « budget-recherche », verdict 3 ; constats d'audit : mesures-ops-4.

**Ce qui est établi.** `deepenOk` (`BookBudget.ts`, ligne 79) refuse le 3e tour simulé dès que le livre a dépensé 30 % du total d'opérations (`BOOK_DEEPEN_FRACTION`, ligne 23) depuis la création du budget. Le budget naît avant la préparation (`BookPlanner.ts`, ligne 169) : `prepare` compte dans ces 30 %. `runBeam` applique la règle à la ligne 1836, sauf si un boost est en jeu (`investsInBoost`). C'est une garde de budget périmée, pas une règle tactique. Son retrait n'est sûr qu'après la garde par parent.

**Ampleur.** MESURÉ : 20 tours de Kassbi arrêtés à la profondeur 2 sur 443 (versions `51a215f` à `c7da0ca`), dont 19 avec `cause=deepen fraction` et 1 coupure au plafond global : 4,3 % des tours perdent le 3e tour simulé. Ces 19 tours finissent entre 37 et 68 % des opérations (médiane 47,4 %). Dans 7 d'entre eux le faisceau seul était sous 30 % : c'est `prepare` qui fait franchir le seuil (220 000 à 453 000 opérations dans 5 cas, 2 cas à la limite). DÉDUIT : avec un niveau 3 estimé à 0,84 fois le niveau 2, 17 tours sur 19 tiendraient sous 95 % (15 à 1,0 ; 12 à 1,41). MESURÉ par sonde : le niveau 3 change le tour 1 de la profondeur 2 dans 10,9 % des mondes simulés ; DÉDUIT : environ 0,5 % des tours réellement touchés. Réserves : 15 des 19 tours sont de la version `51a215f` (plafonds à 80 %) et 3 de la version à bulbes simulés, réécrite depuis. Version actuelle : non mesuré.

### Constat 3 — confirmé avec corrections, gravité mineure, effort S

Source : vérification « budget-recherche », verdict 4 ; constats d'audit : faisceau-11.

**Ce qui est établi.** Seul le tour 1 du meilleur enchaînement est joué : `planWithBook` ne lit que `steps[0]` (`BookPlanner.ts`, lignes 375-388), et `laterOf` (ligne 445) pour l'arme des tours suivants. Les nœuds d'un niveau descendent tous du faisceau précédent. Quand tous les nœuds à développer partagent le même tour 1, un niveau de plus ne peut donc pas changer le plan joué : c'est vrai par construction. L'économie est nulle tant que les opérations libérées ne sont pas réinvesties.

**Ampleur.** MESURÉ par sonde : 115 mondes unanimes sur 600 après le niveau 2, aucun tour 1 changé, 10,8 % des unités de travail ; sur 2 000 mondes avec l'arrêt ajouté : 231 arrêts (11,6 %), aucun tour 1 changé, 4 % d'unités en moins. DÉDUIT : 12 à 19 % des tours × 26 à 30 % du tour = 3 à 6 % des opérations, sans effet sur les décisions. Une première estimation (42 % × 30 %) était environ trois fois trop haute : elle partait du faisceau final unanime dans les journaux (161 tours sur 403 pour Kassbi, 132 sur 277 pour Poireautecteur), qui n'est qu'un majorant (38,0 % d'unanimité finale pour 11,6 % après le niveau 2 dans les mondes simulés). Cas voisin : un niveau ouvert sur un seul parent ne change jamais le tour 1 (0 sur 164 dans la sonde) ; 2 lignes `beam nodes bound (5 > 1)` dans l'archive.

### Constat 4 — confirmé, gravité mineure, effort S

Source : vérification « bulbes-compteur », verdict 6 ; constats d'audit : execution-repli-budget-8, mesures-ops-12.

**Ce qui est établi.** La marge laissée après la recherche est une part du maximum : `searchGlobalCap()` (`ExecutionBudget.ts`, lignes 30-32) rend 0,95 (`OPS_BUDGET.SEARCH_GLOBAL`, `src/Toolbox/Budgets.ts`, ligne 34) moins la réserve des plans d'alliés. Or le dépassement à la détection d'une coupure et la fin de tour coûtent un nombre d'opérations à peu près fixe. À 1 000 000 d'opérations, 5 % (50 000) est du même ordre que ce coût. La garde d'exécution (`room`, `ExecutionBudget.ts`, ligne 36) exige ensuite un reste supérieur à 1 % du total plus deux fois le plus gros segment observé.

**Ampleur.** MESURÉ sur les journaux de 443 combats, poireaux à 2 M et 3 M : 26 coupures `operations reserve (global cap)` (18 à 2 M, 8 à 3 M ; 25 au plafond 0,80, 1 à 0,95). Dépassement à la détection : médiane 7 256, 9e décile 24 285, maximum 29 685. Opérations entre la coupure et la ligne `Operations:` : médiane 25 393, 9e décile 33 586, maximum 35 913. Pire tour réel : combat 55031486, 29 685 + 32 273 = 61 958 (une somme de 65 000 à 73 000, avancée d'abord, additionnait deux maxima de tours différents). DÉDUIT pour 1 M : après une coupure avec un dépassement de 24 000 ou plus, il reste environ 20 000 opérations pour une exigence d'environ 20 000 ; aucune action n'est jouée, le tour est perdu. SUPPOSÉ en combat à 1 M : jamais observé, 0 coupure au plafond sur 286 tours à 1 M (Poireautecteur, 62,2 % au plus avec le livre). Sans effet sur Kassbi (3 M : marge de 150 000).

## Travail demandé

Quatre commits, dans cet ordre. Les commits 2 et 3 ne se font qu'après le commit 1. Les fiches 101 à 106 sont intégrées avant celle-ci : la fiche 101 a modifié la branche « tour 1 coupé » du bloc `catch` de `runBeam`, les fiches 102 et 103 ses tris et `selectNodes`. Relis `runBeam` tel qu'il est et retrouve chaque endroit par son nom. Pour chaque commit : écris d'abord le test de la section suivante, vois-le échouer.

### Commit 1 — `fix(livre): garde par parent et niveau partiel gardé à la coupure`

Tout se passe dans `runBeam` (`BookBeam.ts`), pour les niveaux `k ≥ 1`. Le tour 1 (`k = 0`) ne change pas.

1. Mesure le coût de chaque parent développé dans le niveau (différence de `env.budget.ops()` autour de son développement, états suivants compris) et garde le plus grand du niveau.
2. Garde par parent : avant chaque parent après le premier, arrête le niveau si `env.budget.remainingOps()` est inférieur au coût du parent le plus cher déjà développé dans ce niveau. Ce n'est pas une coupure : aucun `BookCut`, aucune ligne `operations reserve`.
3. Premier parent : aucun coût n'est encore mesuré dans ce niveau. La référence est le coût par nœud du niveau précédent (`nodeOps`, ligne 1889) × 1,0. `NODE_COST_MARGIN` (ligne 49) ne sert plus qu'à ce contrôle (sa valeur : voir « Risques »). Si le reste ne couvre pas ce premier parent, le niveau n'est pas ouvert, comme aujourd'hui (`remaining ops < node cost`, lignes 1842-1846).
4. Le découpage fait d'avance (`affordable`, `beam.slice`, lignes 1841-1850) ne décide donc plus du nombre de parents : la garde décide, parent par parent. Quand elle arrête le niveau avant le dernier parent, garde la ligne rouge `beam nodes bound (<nœuds du faisceau> > <parents développés>)` qui existe déjà.
5. Niveau arrêté par la garde, ou coupé par le budget (bloc `catch`) : compte les parents complets, c'est-à-dire développés jusqu'au bout, tous leurs enfants dans `next`. Retiens la longueur de `next` au début de chaque parent : une coupure peut tomber entre deux enfants du parent en cours.
6. Avec au moins 2 parents complets : tronque `next` aux enfants de ces parents, puis `beam = selectNodes(next, width)` et `reached = k + 1`. Avec un seul parent complet, ou aucun : garde le niveau précédent, comme aujourd'hui.
7. Journal : dans la ligne `[Book] ops` (`BookPlanner.ts`, lignes 327-329), `!` veut dire aujourd'hui « niveau coupé, jeté ». Définis ce qu'il veut dire pour un niveau partiel gardé, et ce que compte `Nn` (parents complets, ou parents tentés). Écris-le dans `docs/observation-et-faisceau.md`, ligne 244.
8. Commentaires à mettre à jour : `NODE_COST_MARGIN` (lignes 37-49), en-tête de `runBeam` (lignes 1811-1815), `BeamResult.best` (ligne 326, « dernier niveau COMPLET »), `BookBudget.ts` (lignes 14-22).
9. `docs/observation-et-faisceau.md`, section « Profondeur et budget » (lignes 214-222) : phrase sur la marge 0,55 et phrase « Un niveau coupé en cours est abandonné ».
10. Réécris les tests qui figent l'ancien comportement (liste dans la section suivante), en gardant leur intention.

### Commit 2 — `fix(livre): retire la règle des 30 % qui fermait le 3e tour simulé`

1. Supprime `deepenOk` (`BookBudget.ts`, ligne 79) et `BOOK_DEEPEN_FRACTION` (ligne 23) avec son commentaire.
2. Supprime la condition de `runBeam` qui les lit (lignes 1834-1840) et sa ligne `deepen fraction`.
3. Retire ce qui n'a plus d'appelant, après l'avoir vérifié par une recherche : `investsInBoost` (`BookBeam.ts`, lignes 1778-1782) ne sert qu'à cette condition, `spent()` (`BookBudget.ts`, ligne 68) n'est lue que par `deepenOk`.
4. Ne relève pas le seuil à 0,5 à la place : ce serait garder une constante non mesurée.
5. Mets à jour le commentaire de `worthDeepening` (lignes 1784-1788), `docs/observation-et-faisceau.md` (lignes 216-217 : « tant que le livre a consommé moins de 30 % des opérations, ou si un boost est en jeu ») et `docs/strategies.md` (ligne 233 : la cause `deepen fraction` dans la liste des causes du livre).

### Commit 3 — `perf(livre): saute un niveau quand le tour 1 est unanime`

1. Dans `runBeam`, pour `k ≥ 1`, avant de développer : si tous les nœuds que le niveau va développer ont le même `steps[0].key` (un seul nœud compris), n'ouvre pas le niveau.
2. Pose `skipped` à `level N: unanimous turn 1` (N = `k + 1`) : la ligne `[Book] profile …` l'écrit déjà (`BookPlanner.ts`, lignes 324-326). Pas de ligne rouge : ce n'est pas une coupure.
3. Régénère les valeurs figées de `tests/book-beam-equivalence.test.mjs` pour les cas unanimes, et dis dans le commit lesquelles ont changé (contrat, section 3). La sonde donne un travail × 0,90 sur les 13 cas du fichier.
4. `docs/observation-et-faisceau.md`, section « Profondeur et budget » : une phrase sur ce saut.
5. Ce commit n'a de sens qu'après le commit 1 : seul, il n'apporte rien. Les opérations libérées ne sont réinvesties que par la fiche 117.

### Commit 4 — `fix(budget): marge absolue de 100 000 opérations sous le plafond`

1. `searchGlobalCap()` (`ExecutionBudget.ts`, lignes 30-32) : le plafond de base devient min(`SEARCH_GLOBAL_FRACTION`, 1 − 100 000 / `System.maxOperations`). La réserve des plans d'alliés s'en retranche comme aujourd'hui. Résultat : 0,90 à 1 M ; 0,95 inchangé à 2 M et à 3 M.
2. Range la constante 100 000 dans `OPS_BUDGET` (`src/Toolbox/Budgets.ts`) avec sa justification : pire tour mesuré (62 000) + garde d'exécution à 1 M (environ 20 000) + marge. C'est un paramètre de budget, pas une règle tactique.
3. Sans `System`, ou avec un maximum non fini : plafond de base inchangé. Les tests appellent `searchGlobalCap()` hors jeu.
4. Petits maxima : la formule est négative sous 100 000 opérations. Lis la première ligne des « Risques » avant d'écrire.
5. Ne modifie aucun lecteur : `BookBudget` (`BookBudget.ts`, ligne 43), `operationsCeiling` (`src/Classes/Context/ThreatMap.ts`, ligne 43), `Budget` (`TacticalTypes.ts`, ligne 233), `ReservePlan.ts` (ligne 152), `TacticalStagnation.ts` (ligne 146) et `src/Brain/StrengthBoost.ts` (ligne 229) lisent `searchGlobalCap()` : ils suivent seuls.
6. Ne change pas `OPS_BUDGET.TEAM_PLANS` (plans d'alliés en fin de tour) : le constat ne le couvre pas.
7. `docs/strategies.md`, tableau des budgets (ligne 113, « Arrêt de la recherche (global) ») : modifie la ligne en place.

### Dans chaque commit

1. Incrémente `// file version: N` de chaque fichier `.ts` modifié ; une ligne dans `ChangeLog.md`.
2. `docs/strategies.md` est à 250 lignes pour un budget de 250 : modifie en place, n'ajoute pas de ligne. La fiche 06 a pu réorganiser ce document : retrouve les phrases par leur contenu.
3. Message de commit : la ligne `Stratégie:` donne l'effet attendu avec les valeurs avant et après (contrat, section 4).

## Tests de régression attendus

Tests à écrire :

- **Commit 1, test A — `tests/combat-book-beam.test.mjs` (existe).** Reprends le montage des tests « levels: … » (ligne 597) : une sous-classe de `BookBudget` dont `ops()` et `remainingOps()` suivent les unités de travail. Les opérations franchissent le plafond pendant le 3e parent du niveau 3. Attendu : profondeur 3, faisceau bâti sur les enfants des 2 premiers parents. Échoue aujourd'hui : profondeur 2 (lecture du bloc `catch`).
- **Commit 1, test B — même fichier.** Le coût par nœud double au niveau 3. Attendu : le niveau s'arrête avant le parent qui ne tient plus ; aucune ligne `SEARCH CUT … operations reserve` ; profondeur 3 sur les parents développés. Échoue aujourd'hui : le niveau ouvre tous les nœuds payables à 0,55, il est coupé puis jeté (lecture du code ; non rejoué).
- **Commit 1, test C — même fichier.** Un seul parent complet à la coupure : profondeur 2 gardée. Garde-fou : il passe aujourd'hui et doit passer après.
- **Commit 2 — `tests/execution-budget.test.mjs` (existe), ou le fichier du test A.** Budget factice à 45 % dépensés après le niveau 2, dont le reste couvre 5 nœuds au coût mesuré. Attendu : profondeur 3 atteinte. Échoue aujourd'hui : profondeur 2, `cause=deepen fraction`.
- **Commit 3 — `tests/combat-book-beam.test.mjs`.** Monde où les 5 nœuds partagent le tour 1 après le niveau 2. Attendu : profondeur 2, `skipped` vaut `level 3: unanimous turn 1`, et le tour 1 retenu est celui que le faisceau de profondeur 3 retenait (relève-le avant de modifier le code). Monde non unanime : profondeur 3 inchangée. Échoue aujourd'hui pour le premier monde : profondeur 3.
- **Commit 4 — `tests/search-reserve.test.mjs` (existe).** `searchGlobalCap()` vaut 0,90 avec `maxOperations` à 1 000 000 et 0,95 à 3 000 000 ; sur un monde à 1 M, `new BookBudget().guard()` lève `BookCut` à 900 000 et pas à 899 999. Échoue aujourd'hui : 0,95 et 950 000.

Tests existants à réécrire, intention gardée (contrat, section 5) :

- `tests/combat-book-standoff-fight-55005067.test.mjs` : « heavy turn: 2.0 x the measured node cost remaining opens 3 of 5 nodes… » (ligne 327) et « fight 55027536: remaining ops 6.9 x the measured node cost open all 5 nodes… » (ligne 388, qui fige `NODE_COST_MARGIN` à 0,55). Mesuré par mutation : ils échouent avec une marge de 1,0.
- Même fichier : « step 3: the next level opens only the nodes the measured cost of a node allows… » (ligne 299) et « search cut: a deeper level refused or narrowed… » (ligne 353). Lus à la relecture : ils calculent leur budget avec `NODE_COST_MARGIN` et attendent `beam nodes bound (N > 2)` ; le second attend aussi `deepen fraction` (commit 2). À vérifier en lançant la suite.
- Deux tests de réserve du chef échouent aussi avec une marge de 1,0 (même mutation). L'étude ne les nomme pas. Ils sont à chercher dans `tests/team-plans.test.mjs` ; « leader: its search stops at 95% minus the ally plans reserve… » (ligne 309) attend exactement une coupure `global cap` du livre : candidat probable (supposé).
- `tests/execution-budget.test.mjs`, « the book may open its 3rd turn while it has spent less than 30 %… » (ligne 79) : il échoue dès le commit 2 (mesuré par mutation) ; il teste une règle supprimée, remplace-le par le test du commit 2.
- `tests/search-reserve.test.mjs` (commit 4) : ses attendus à 1 M (`stopsAt` 950 000, `remainingOps()` à −150 000) suivent le nouveau plafond.

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : la formule du commit 4 est négative pour un petit maximum.** L'étude écrit le plafond comme min(`SEARCH_GLOBAL`, 1 − 100 000 / max). Vu à la relecture : en jeu les maxima vont de 1 M à 3 M, mais beaucoup de tests posent un `System.maxOperations` factice de 100 ou de 1 000 et attendent une coupure à 95 % (`tests/threat-map.test.mjs`, `tests/mp-boost.test.mjs`, `tests/search-cut-log.test.mjs`, `tests/search-cut-bounds.test.mjs`, `tests/combat-book-standoff-fight-55005067.test.mjs`, `tests/tactical-planner.test.mjs`, `tests/marker.test.mjs`, `tests/toolbox.test.mjs`, `tests/logging.test.mjs`). Avec la formule nue, tout y est coupé d'entrée. La marge absolue ne doit s'appliquer qu'aux maxima où elle a un sens (à partir de 1 M, le plus petit maximum réel) ; en dessous, garde le plafond relatif. Dis la borne retenue dans le commit. Une dizaine d'autres fichiers de tests posent 1 000 000 (`tests/reserve-plan.test.mjs`, `tests/reserve-sequence.test.mjs`, `tests/planner-continuity.test.mjs`, `tests/planning-preview.test.mjs`, `tests/tactical-planner.test.mjs`, `tests/execution-budget.test.mjs`, `tests/helpers/random-world.mjs`…) : un attendu situé entre 900 000 et 950 000 peut y changer. Non rejoué.
- **Portée du commit 4.** `searchGlobalCap()` est lu par toutes les recherches, pas seulement par le livre : le repli gelé (`ReservePlan.ts`, `TacticalStagnation.ts`, `Budget` de `TacticalTypes.ts`), la carte de danger (`ThreatMap.ts`), le boost de PM (`StrengthBoost.ts`). À 1 M leur plafond passe de 95 % à 90 % ; à 2 M et 3 M rien ne change. C'est une garde de budget qui protège la fin de tour, pas une évolution de la logique du repli (contrat, section 1). Si un test du repli gelé change de résultat, dis lequel et pourquoi.
- **Marge du premier parent (commit 1).** L'étude dit deux choses : « premier parent : coût par nœud du niveau précédent × 1,0 » et « `NODE_COST_MARGIN` ne sert plus qu'au premier parent ». Lecture retenue ici : la constante passe de 0,55 à 1,0 et ne décide plus que de l'ouverture du premier parent. C'est cohérent avec la mesure (médiane 0,91) et avec les tests qui échouent à 1,0. Dis la valeur retenue dans le commit.
- **Commit 1.** Un niveau partiel ne compare que les meilleurs parents : c'est le même biais que la borne actuelle. Le sens du `!` change : aucun script de `LWGarden/src` ne le lit (recherche faite) ; les sondes de `refactoring/sondes/budget-recherche/` (`extract.py`) le lisent.
- **Commit 2.** Retirée seule, la règle des 30 % rouvre le cas 55085491 tour 1 (niveau ouvert, coupé, jeté, tour fini à 96,7 %). Même combat, tour 2 (déduit) : la borne à 0,55 aurait ouvert 5 nœuds avec un reste de 1,22 M pour un niveau qui en aurait coûté 1,18 à 1,30 M ; fin de tour vers 95 %, ou niveau coupé et jeté. D'où l'ordre des commits.
- **Commit 3.** `TacticalPlan.later` (arme équipée pour la suite, `laterOf`) et le score journalisé viennent alors de la profondeur 2. Si le saut a lieu dès le niveau 2 (un seul nœud au tour 1), `later.turns` vaut 0 et l'arme d'ouverture retombe sur son autre règle (`src/Brain/OpeningWeapon.ts`, ligne 92). Les valeurs figées de `tests/book-beam-equivalence.test.mjs` changent pour les cas unanimes. Au niveau 2, les nœuds du faisceau ont des tours 1 distincts (clés dédupliquées) : le saut n'y joue que si le faisceau n'a qu'un nœud. La règle « niveau 2 toujours ouvert » (combat 55029810 ; `tests/combat-book-beam.test.mjs`, ligne 565) reste vraie dès qu'il y a un choix.
- **Commit 4.** Poireautecteur perd 5 points d'un plafond qu'il n'a jamais approché. Aucun effet pour Kassbi.
- **Sondes.** `refactoring/sondes/budget-recherche/` : `stats.py` et `extract.py` (statistiques des journaux), `anytime.mjs` (niveau partiel gardé ; il dépend d'un module `kworld.mjs` et d'une copie modifiée de `dist/` non conservés), `mutate-check.mjs` (mutations). `refactoring/sondes/bulbes-compteur/opsdist.py` : dépassements et fins de tour. La sonde d'unanimité (`unanim.mjs`) n'est pas conservée. Ce sont des points de départ non maintenus : chemins absolus à adapter.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/BookBeam.ts` (commits 1 à 3 : `runBeam`, `NODE_COST_MARGIN`, `investsInBoost`, commentaires de `worthDeepening` et de `BeamResult`)
- `src/Classes/Plannification/BookBudget.ts` (commit 2 : `deepenOk`, `BOOK_DEEPEN_FRACTION`, `spent` ; commit 1 : commentaire)
- `src/Classes/Plannification/BookPlanner.ts` (commit 1, seulement si la ligne `[Book] ops` change de forme)
- `src/Classes/Plannification/ExecutionBudget.ts` (commit 4 : `searchGlobalCap` ; ce fichier n'est dans la liste d'aucun couloir)
- `src/Toolbox/Budgets.ts` (commit 4 : la constante)
- `tests/combat-book-beam.test.mjs` (commits 1 et 3)
- `tests/combat-book-standoff-fight-55005067.test.mjs` (commits 1 et 2 : tests réécrits)
- `tests/team-plans.test.mjs` (commit 1 : tests de réserve du chef à réécrire)
- `tests/execution-budget.test.mjs` (commit 2)
- `tests/book-beam-equivalence.test.mjs` (commit 3 : valeurs figées des cas unanimes)
- `tests/search-reserve.test.mjs` (commit 4), et les tests à 1 M dont l'attendu change
- `docs/observation-et-faisceau.md` (commits 1 à 3)
- `docs/strategies.md` (commits 2 et 4)
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): garde par parent et niveau partiel gardé à la coupure`
- `fix(livre): retire la règle des 30 % qui fermait le 3e tour simulé`
- `perf(livre): saute un niveau quand le tour 1 est unanime`
- `fix(budget): marge absolue de 100 000 opérations sous le plafond`

## Hors périmètre

- Élargir le faisceau : fiche 117.
- Recalibrer seulement la marge 0,55 : ne corrige pas le cas mesuré.

## Critères de fin

- Ordre des commits imposé : la règle des 30 % ne se retire qu'après la garde par parent.
- Le sens du `!` dans la ligne `[Book] ops` est mis à jour dans `docs/observation-et-faisceau.md`.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Le commit 4 modifie `ExecutionBudget.ts`, que lisent le repli gelé (couloir REP), la carte de danger (couloir ENN) et `StrengthBoost.ts` : ne pas l'intégrer pendant qu'une fiche REP ou ENN est en cours d'intégration. Aucun fichier de ces couloirs n'est modifié.
- La réponse finale liste les tests réécrits et dit ce que chacun vérifie encore.

## À trancher par l'éleveur

Le plafond de recherche à 90 % pour un poireau à 1 M s'applique, tel qu'écrit, à toutes les recherches : livre, carte de danger, boost de PM et repli gelé. L'éleveur l'accepte-t-il pour le repli gelé, ou veut-il le limiter au livre ?

**Recommandation de l'étude.** Le limiter au livre ; le repli gelé garde son plafond.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Recalcul sur les niveaux complets (refactoring/sondes/budget-recherche/stats.py) : Kassbi 51a215f à c7da0ca, niveau 3 / niveau 2 par nœud n = 423, p10 0,55, médiane 0,91, p90 1,41, max 3,37, au-dessus de 0,55 dans 90 % des tours ; niveau 2 / racine n = 443, médiane 0,84, p90 1,52 ; Poireautecteur : médianes 1,18 et 0,91. Niveaux marqués coupés dans l'archive : 34 (19,56 M ops), dont 33 avant 51a215f et 1 depuis (combat 55085491 tour 1, `3:5n/1638962!`, tour fini à 96,7 %). Lecture de BookBeam.ts:1871-1883 : pour k ≥ 1 rien n'est gardé. Cas 55085491 tour 1 refait à la main : à l'ouverture du niveau 3 il restait environ 1,61 M ops et un nœud du niveau 2 avait coûté 171 890 ; les 5 nœuds sont ouverts avec une marge de 0,55 (17 possibles), de 1,0 (9) comme de 1,5 (6) ; il aurait fallu au moins 1,88. La proposition de mesures-ops-5 (1,0, puis 1,5 quand le reste est court) n'aurait donc rien évité. Sonde refactoring/sondes/budget-recherche/anytime.mjs (1 500 mondes Kassbi, coupure simulée après i parents du niveau 3) : niveau partiel gardé = borne `affordable` de même taille dans 6 000 cas sur 6 000 ; gardé après 1 parent : 0 des 164 tours que le niveau 3 change est corrigé ; après 2 : 34 % ; 3 : 65 % ; 4 : 84 % ; 2 à 4 tours dégradés sur 1 336.

</details>

<details>
<summary>Constat 2</summary>

Recompté : 20 tours à profondeur 2 sur 443, 19 avec `cause=deepen fraction`, 1 coupure au plafond global ; ces 19 tours finissent entre 37 et 68 % des ops, médiane 47,4 % ; avec un niveau 3 estimé à 0,84 fois le niveau 2, 17 sur 19 tiennent sous 95 % (15 à 1,0 ; 12 à 1,41). Faisceau seul sous 30 % : 7 tours, dont 5 avec un `prepare` de 220 à 453 k et 2 à la limite (17 k et 40 k). Lecture : BookBudget.ts:79 et BookPlanner.ts:169, le budget naît avant `prepare`. Corrections : 15 des 19 tours sont de la version 51a215f (plafonds à 80 %) et 3 de la version à bulbes simulés, réécrite depuis ; sur 55085491 tour 2, `affordable` à 0,55 aurait ouvert 5 nœuds avec un reste de 1,22 M pour un niveau qui en aurait coûté 1,18 à 1,30 M : fin de tour vers 95 %, ou niveau coupé et jeté.

</details>

<details>
<summary>Constat 3</summary>

Lecture : BookPlanner.ts:375-388 ne lit que `steps[0]` (et `laterOf`, l. 445, pour l'arme des tours suivants) ; les nœuds d'un niveau descendent tous du faisceau précédent. Sonde unanim.mjs (script non conservé) relancée : 115 mondes unanimes sur 600 après le niveau 2, 0 tour 1 changé, 10,8 % des unités de travail. Ma sonde (2 000 mondes Kassbi, arrêt ajouté dans la copie de dist/) : 231 arrêts (11,6 %), 0 tour 1 changé, 4 % d'unités en moins. Journaux recomptés : faisceau final unanime dans 161 tours sur 403 pour Kassbi (40 %) et 132 sur 277 pour Poireautecteur ; ce n'est qu'un majorant : dans mes mondes, 38,0 % d'unanimité finale pour 11,6 % après le niveau 2. Cas voisin trouvé : un niveau ouvert sur un seul parent (`affordable` = 1, BookBeam.ts:1841) ne change jamais le tour 1 (0 sur 164 dans refactoring/sondes/budget-recherche/anytime.mjs) ; 2 lignes `beam nodes bound (5 > 1)` dans l'archive.

</details>

<details>
<summary>Constat 4</summary>

Recalcul (refactoring/sondes/bulbes-compteur/opsdist.py) sur les 443 journaux : 26 coupures `operations reserve (global cap)` (18 à 2 M, 8 à 3 M ; 25 au plafond 0,80, 1 à 0,95). Dépassement à la détection : médiane 7 256, 9e décile 24 285, maximum 29 685. Opérations entre la coupure et la ligne `Operations:` : médiane 25 393, 9e décile 33 586, maximum 35 913. Pire tour : 55031486, 29 685 + 32 273 = 61 958. Garde d'exécution (ExecutionBudget.ts:36) : reste > 1 % + 2 x plus gros segment. A 1 M, coupure avec un dépassement de 24 000 ou plus : il reste environ 20 000 pour une exigence d'environ 20 000 : AUCUNE action n'est jouée (tour perdu), pas seulement un plan tronqué. Avec le livre, les 286 tours à 1 M (Poireautecteur) culminent à 62,2 % ; les tours à 1 M au-dessus de 75 % (29, dont 98,0 % au combat 54942202) sont tous antérieurs au livre.

</details>
