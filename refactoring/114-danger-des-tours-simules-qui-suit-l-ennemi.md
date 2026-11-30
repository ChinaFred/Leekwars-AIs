---
id: "114"
titre: "Aux tours simulés, le danger de ma case suit la position simulée de l'ennemi"
couloir: FSC
priorite: P2
moteur: fable
reflexion: xhigh
taille: L
depend_de: [02, 06, 04]
parallele_avec_precedente: non
autres_couloirs: [ENN]
decision_eleveur: prise
etat: a-faire
---
# 114 · Aux tours simulés, le danger de ma case suit la position simulée de l'ennemi

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (113) | Non : même couloir, une fiche à la fois. |
| Dépend de | 02, 06, 04 |
| Débloque | 115 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | L (plusieurs sessions) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Aux tours simulés 2 et 3 le faisceau déplace l'ennemi pour calculer mes tirs, mais lit le danger de ma case sur la carte du tour réel. Donner au danger des tours simulés une source qui suit l'ennemi : sa capacité par distance, que la carte calcule déjà. Commencer par journaliser l'erreur de prévision actuelle.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BookBeam.ts`, `BookPlanner.ts` et `BookEnemyModel.ts` sont sous `src/Classes/Plannification/` ; `ThreatMap.ts` et `EnemyMemory.ts` sous `src/Classes/Context/` (couloir ENN) ; `BulbTurn.ts` et `TeamPlans.ts` sous `src/Team/` (couloir EQP). Les emplacements cités ont été relus dans le code à la relecture de cette fiche.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « tours-simules », verdict 1 ; constats d'audit : carte-danger-9, faisceau-9, livre-preparation-8, objectifs-en-combat-4.

**Ce qui est établi.** Après chaque tour simulé, `nextState` déplace chaque ennemi vivant (`moveEnemy`, `BookBeam.ts:1754` ; hypothèses de `BookEnemyModel.ts` : il avance, il reste ou il recule). Mes tirs des tours 2 et 3 sont calculés contre cette position simulée. Le danger de ma case, lui, est lu sur la carte du tour réel : `dangerAt: (cell) => …` et `partAt: (cell, enemyId) => …` (`BookPlanner.ts:309-310`) ne lisent ni `k` ni l'état simulé. Pour une case hors de la carte, ils prennent la case connue la plus proche, par position absolue (`nearestKnownOf`, `BookEnemyModel.ts:95-113`). Aucune garde ailleurs. Le défaut de modèle est confirmé.

Deux corrections à l'analyse d'origine. Son ampleur est plus faible qu'annoncé : la prévision est juste dans 78 % des cas comparables, et les dégâts prévus au tour 2 sont sans biais ; dire que « la profondeur 3 n'apporte rien au choix du tour 1 » est exagéré. Et les quatre corrections d'abord proposées ne traitent pas le cas reproduit : elles lisent toutes des cases connues du tour 1 (voir « Hors périmètre »).

**Ampleur.** Journaux de Kassbi, 9 versions de `201cbee` à `c7da0ca`, 829 paires de tours consécutifs (`refactoring/sondes/tours-simules/lookahead.py` et `zero_map.py`).

- Mesuré, à case identique (case finale du tour 2 simulé retrouvée dans les étapes journalisées du tour suivant, 267 cas) : exact à 1 point près 209 fois (78 %), sous-estimé 49 fois (18 %, de 100 à 440 points quand cela arrive), surestimé 9 fois. Quand le prévu vaut 0 (187 cas), le réel est positif 22 fois, 178 en moyenne. L'échantillon penche vers les cases peu dangereuses, celles que le faisceau a gardées : le vrai taux de sous-estimation est sans doute plus haut.
- Mesuré : 94 paires sur 829 (11 %) ont une carte toute à 0 au tour T et du danger au tour T + 1 (phase d'approche) ; un tir était prévu au tour 2 dans 70 d'entre elles. Exemple : combat 55085491, tour 1 « danger max 0.0 », puis 379,6 au tour suivant.
- Mesuré : 484 étapes de tour 2 étaient prévues à danger 0 ; le tour suivant finit à danger positif 128 fois (26 %, 167 en moyenne). Une première estimation donnait 29 % sur 202 ; le recomptage donne 26 % sur 484. Ce relevé mêle l'erreur de modèle et un choix volontaire.
- Mesuré : la prévision « tir ou pas de tir » du tour 2 est fausse 210 fois sur 829 (25 % ; première estimation : 27 %). Mais les dégâts prévus au tour 2 valent 75 243 contre 73 403 réels (rapport 0,98) : sans biais.
- Mesuré par script sur `dist/` (`refactoring/sondes/tours-simules/frozen.mjs`) : ennemi à 16 cases qui avance de 5 PM, danger réel 100 à 6 cases ou moins de lui. Tour 2 simulé : je finis à 6 cases de l'ennemi simulé, danger retenu 0. Tour 3 : à 1 case, danger retenu 0.
- Déduit : un plan « attendre puis tirer sans risque » est surévalué d'environ 0,6 x 0,5 x le danger réel.
- Supposé : l'effet sur les décisions du tour 1, faute de rejeu.

## Travail demandé

Deux commits, dans cet ordre. Le premier est livré et mesuré avant d'écrire le second.

### Commit 1 — `feat(journal): erreur de prévision du danger des tours simulés`

But : écrire à chaque tour l'écart entre le danger prévu au tour précédent pour le tour 2 simulé et le danger réel de la même case au tour courant. Ce commit ne change aucune décision.

1. Dans `planWithBook` (`BookPlanner.ts:366-390`), quand le plan est retenu (ligne `[Book] chosen`, ligne 386), retiens pour le poireau qui joue (`me.id`) : le tour (`Fight.turn`), la case finale du tour 2 simulé de l'enchaînement retenu (`node.steps[1].finalCell`) et le danger que le faisceau lui donne (`node.steps[1].danger`). Ne retiens rien si l'enchaînement n'a qu'un tour.
2. Au tour suivant de ce même poireau, lis le danger de cette case sur la carte du tour (`context.threat`, `ThreatMap.dangerAt`, qui rend null hors de la carte) et écris une ligne `[Book] …` au contexte `LOG_CONTEXT.PLANNING` : case, danger prévu, danger réel, écart. Si la case n'est pas sur la carte, écris-le ; n'invente pas de valeur.
3. Compare des grandeurs de même nature. Le danger du faisceau est celui de la carte, plus les coffres (`chestDanger`), moins la part des ennemis que l'enchaînement tue. Dis dans la ligne ce qui est comparé.
4. Garde la prévision par identifiant d'entité : le module est partagé. Un bulbe exécute le module de son invocateur et appelle `planWithBook` (`BulbTurn.ts:41`) ; le chef l'appelle pour ses alliés (`TeamPlans.ts:232`, option `cutOrigin` présente). Ne retiens rien pour un plan calculé pour un allié. Ne modifie pas ces deux fichiers (couloir EQP).
5. Aucune décision ne lit cette mémoire. Dans le commit : `Stratégie: aucun changement de comportement`.
6. Documents : `docs/observation-et-faisceau.md`, liste « Lignes de journal » de la section « Choix du meilleur plan » (lignes 240-250) : la nouvelle ligne et sa lecture.
7. Incrémente `// file version: N` de chaque `.ts` modifié ; une ligne dans `ChangeLog.md`.
8. Mesure, avant le commit 2. Avec le banc de la fiche 04 (intégrée : la fiche 113, dont celle-ci dépend, en dépend), rejoue les tours archivés et compte : cas comparables, part exacte à 1 point près (78 % dans l'étude, sur un échantillon plus étroit), part sous-estimée (18 %), écart moyen, part des cartes toutes à 0 (11 %). Si l'archive contient des combats joués avec ce commit, donne aussi leurs chiffres. Rends ces chiffres, avec leur étiquette, avant de commencer le commit 2.

### Commit 2 — `feat(livre): le danger des tours simulés suit l'ennemi simulé`

But : donner au danger des tours simulés une source qui existe hors de mes cases atteignables. C'est une hypothèse de modèle, sans seuil.

1. Lis d'abord la ligne « À VÉRIFIER AVANT D'AGIR » des risques : la source ci-dessous n'est pas disponible telle quelle.
2. Écris les tests du commit 2 (section suivante) et vois échouer le premier.
3. Source : la capacité de chaque ennemi par distance de tir, que la carte de danger calcule pendant sa construction (`PreparedEnemy.boundByDistance`, `ThreatMap.ts:465-497`, remplie par `distanceInfo`, lignes 818-842). C'est un majorant : les dégâts du meilleur plan de l'ennemi si tous ses items à portée touchaient. Rends-la lisible par le livre, pour chaque ennemi et chaque distance utile, sans changer la carte du tour 1.
4. Règle, pour un tour simulé `k` ≥ 1 : danger(case) = somme, sur les ennemis vivants de l'état simulé, du plus grand `boundByDistance[r]` pour r entre (distance − PM de l'ennemi) et (distance + PM de l'ennemi). La distance est prise entre la case et la case SIMULÉE de l'ennemi.
5. Un ennemi que le modèle ne déplace pas (sa case simulée est sa case réelle) garde sa part exacte de la carte (`KnownDanger.parts`, `BookEnemyModel.ts:83-88`), ligne de vue comprise.
6. Le tour 1 (`k` = 0) garde la carte exacte. Rien ne change pour lui.
7. Signatures. `BeamEnv.dangerAt` et `BeamEnv.partAt` (`BookBeam.ts:160` et `165`) doivent recevoir de quoi connaître la case simulée des ennemis ; leur implémentation est dans `BookPlanner.ts:309-310`. Leurs lecteurs changent de signature : `withoutPart` (`BookBeam.ts:496`), `stateDanger` (ligne 502), `bestRetreat` (ligne 814), `sceneOf` et `dangerWithout` (lignes 708 et 743), et le choix de la case d'invocation dans `summonOf` (lignes 986-989).
8. Garde ce qui marche déjà : la part d'un ennemi mort de l'état, ou tué par l'étape, est retirée du danger (`facts.dead`, `finishedOf`) ; le danger des coffres reste ajouté à tous les tours.
9. Documents, dans le même commit : `docs/observation-et-faisceau.md`, section « Passage au tour simulé suivant » (phrase « Le danger d'une case hors de la carte réelle est celui de la case connue la plus proche… », lignes 208-209) ; `docs/strategies.md`, section « Livre », en place (250 lignes pour un budget de 250). Écris que c'est une hypothèse, et laquelle.
10. Mesure : la ligne de journal du commit 1 donne l'erreur avant et après, sur le banc de la fiche 04. Rends aussi le coût : unités de travail du faisceau, et opérations si l'outil de la fiche 05 est disponible.
11. Incrémente `// file version: N` de chaque `.ts` modifié ; une ligne dans `ChangeLog.md`.

## Tests de régression attendus

Commit 1 (journal) :

- **Ligne de prévision.** Fichier proposé : `tests/combat-book-beam.test.mjs` (existe). Situation : deux tours de suite du même poireau, le premier avec un enchaînement d'au moins deux tours. Attendu : au second tour, la ligne donne le danger prévu et le danger réel de la case ; aucune ligne au premier tour ; aucune ligne pour un plan calculé pour un allié. Vérifie aussi `tests/logging.test.mjs` : il compare des tours joués dans des mondes différents et efface le détail des lignes `[Book] profile|beam|unchosen|chosen` (ligne 348) ; une ligne qui dépend du tour précédent doit y être traitée de la même façon si elle casse la comparaison.

Commit 2 (danger qui suit l'ennemi) :

- **Carte toute à 0, ennemi qui avance.** Fichier proposé : `tests/combat-book-beam.test.mjs`. Situation de la sonde `frozen.mjs` : moi en (2,5), 10 PT, 3 PM, une puce de dégâts de portée 6 ; ennemi en (18,5), 1 000 PV, 5 PM, qui inflige 100 à 6 cases ou moins de sa case ; hypothèse par défaut (il avance) ; profondeur 3. Au tour 1 il est hors de portée : la carte est toute à 0. Attendu : l'étape du tour 2 qui finit à 6 cases ou moins de la case simulée de l'ennemi a un danger > 0. Échoue aujourd'hui : danger retenu 0 au tour 2 (à 6 cases de l'ennemi simulé) et au tour 3 (à 1 case).
- **Ennemi immobile.** Même monde avec `approaching: () => false`. Attendu : le danger des tours simulés reste celui de la carte, comme aujourd'hui.
- **Tour 1 et cas figés.** Le danger des étapes du tour 1 ne change dans aucun monde. Si des valeurs de `tests/book-beam-equivalence.test.mjs` changent, nomme les cas et dis pourquoi (contrat, section 3) ; `tests/threat-map-equivalence.test.mjs` doit rester identique, la carte du tour 1 ne changeant pas.

L'aide `world` de `tests/combat-book-beam.test.mjs` fabrique la carte à la main (`new ThreatMap(…)`) : elle ne porte aucune capacité par distance. Le test du commit 2 doit donc passer par une carte construite par `buildThreatMap` avec un ennemi armé, ou fournir la capacité par l'interface que tu ajoutes.

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : la capacité par distance « que ThreatMap calcule déjà » n'est pas lisible telle quelle.** Vu dans le code : (1) `PreparedEnemy` est une interface interne de `ThreatMap.ts`, non exportée ; (2) les `PreparedEnemy` sont des variables locales de `buildThreatMap` (ligne 1121), perdues à la fin de la construction : ni `ThreatMap` ni `EnemyMemory` ne les gardent ; (3) `boundByDistance` est rempli à la demande, seulement pour les distances rencontrées pendant la construction ; (4) quand l'ennemi est hors de portée de toutes mes cases, `bestThreat` sort avant tout calcul (lignes 963-966) : la table est vide. C'est justement le cas que cette fiche veut traiter. Le commit 2 doit donc MODIFIER `ThreatMap.ts` (couloir ENN) : garder la préparation de chaque ennemi, l'exposer en lecture, et calculer les distances manquantes à la demande (`distanceInfo`). Ne pas se contenter de lire.
- **Coût.** L'étude l'estimait faible : une lecture de table par ennemi et par case, moins que le balayage des cases connues (supposé). S'y ajoute le remplissage des distances manquantes : un appel de `distanceInfo`, donc un `pairOutcome`, par ennemi et par distance, une seule fois par tour. Non mesuré : rends le chiffre.
- **Ligne de vue ignorée.** Le majorant par distance ignore la ligne de vue : à l'intérieur de la portée ennemie, le danger des tours 2 et 3 devient presque uniforme et les abris ne comptent plus. Le faisceau peut alors préférer les suites qui sortent de sa portée (plus de recul). N'ajoute aucune correction à seuil pour compenser : mesure et dis-le.
- **Deux sources mêlées.** Un ennemi immobile garde sa part exacte, un ennemi déplacé reçoit un majorant : le danger d'une même case peut sauter d'un tour simulé à l'autre. À surveiller avec la ligne de journal du commit 1.
- **Sans capacité disponible.** Carte tronquée, carte construite à la main dans un test, ennemi sans item offensif : décide du repli (le comportement d'aujourd'hui est le choix sûr) et dis-le.
- **Journal (commit 1).** Le module est partagé entre le poireau, ses bulbes et les plans que le chef calcule pour ses alliés : une mémoire sans identifiant d'entité mélangerait les prévisions.
- **Validation.** À valider sur des combats de test avant déploiement : ce geste appartient à l'éleveur. À regarder : l'erreur de prévision journalisée (78 % exact, 18 % sous-estimé avant), la part des tours de recul, les dégâts subis par tour.
- **Sondes.** Points de départ non maintenus, chemins absolus à adapter : `refactoring/sondes/tours-simules/frozen.mjs`, `lookahead.py`, `zero_map.py`. L'aide `world.mjs`, la copie de `dist/` et le fichier intermédiaire `turns.pkl` qu'ils chargent n'ont pas été conservés.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/BookPlanner.ts` (commit 1 : mémoire de la prévision et ligne de journal dans `planWithBook` ; commit 2 : `dangerAt` et `partAt`, lignes 309-310)
- `src/Classes/Plannification/BookBeam.ts` (commit 2 : `BeamEnv.dangerAt` et `partAt`, `withoutPart`, `stateDanger`, `bestRetreat`, `sceneOf`, `dangerWithout`, `summonOf`)
- `src/Classes/Plannification/BookEnemyModel.ts` (commit 2 : l'hypothèse de danger des tours simulés, à côté de `nearestKnownOf`)
- `src/Classes/Context/ThreatMap.ts` (commit 2, couloir ENN : garder et exposer la capacité par distance ; modification, pas seulement lecture)
- `src/Classes/Context/EnemyMemory.ts` (commit 2, couloir ENN : seulement si la capacité ne peut pas être portée par l'objet `ThreatMap`)
- `tests/combat-book-beam.test.mjs` (commits 1 et 2), ou un nouveau fichier `tests/book-simulated-danger.test.mjs`
- `tests/logging.test.mjs` (commit 1 : seulement si la nouvelle ligne casse sa comparaison)
- `tests/book-beam-equivalence.test.mjs` (commit 2 : seulement si des valeurs figées changent)
- `docs/strategies.md` (commit 2)
- `docs/observation-et-faisceau.md` (commits 1 et 2)
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `feat(journal): erreur de prévision du danger des tours simulés`
- `feat(livre): le danger des tours simulés suit l'ennemi simulé`

## Hors périmètre

- Recalculer une carte de danger par tour simulé : trop cher, écarté.
- Les quatre corrections d'abord proposées (translation de la case connue, table par distance bâtie sur les cases connues du tour 1) : elles lisent toutes des cases connues du tour 1. Quand l'ennemi est hors de portée, la carte est toute à 0 et toute fonction de ces cases reste à 0 : c'est le cas du scénario reproduit et du combat 55085491 au tour 1. Écartées.
- Changer le calcul de la carte du tour 1 ou des dégâts ennemis (`bestThreat`, `planShots`) : couloir ENN. Ici, `ThreatMap.ts` ne reçoit que de quoi garder et exposer la capacité par distance.

## Critères de fin

- Le premier commit est livré et mesuré avant le second.
- Lit `ThreatMap.ts` : ne pas intégrer pendant une fiche ENN qui modifie `boundByDistance`.
- Relecture : le commit 2 MODIFIE `src/Classes/Context/ThreatMap.ts` (couloir ENN), et peut-être `EnemyMemory.ts`. Ne pas l'intégrer pendant qu'une fiche ENN qui touche ces fichiers (202 à 207) est en cours d'intégration. La carte du tour 1 reste identique (`tests/threat-map-equivalence.test.mjs` inchangé).
- Le commit 1 ne change aucune décision : aucun test de comportement existant ne change.
- Les chiffres de mesure du commit 1 (erreur de prévision avant) et du commit 2 (erreur après, coût) sont dans la réponse, avec leur étiquette.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## À trancher par l'éleveur

La mesure entre les deux commits : le banc de la fiche 04 (rejeu des tours archivés) suffit-il, ou l'éleveur veut-il jouer des combats avec le commit 1 avant d'autoriser le commit 2 ? Dans le second cas, la fiche se fait en deux sessions.

**Recommandation de l'étude.** Le banc suffit pour autoriser le second commit ; les combats jugent ensuite au jalon.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

LECTURE : src/Classes/Plannification/BookPlanner.ts:309-310 (`dangerAt: (cell) => ...`, k et état non lus), BookBeam.ts:1754 (ennemi déplacé), BookEnemyModel.ts:95-113 (case connue la plus proche, par position absolue). Aucune garde ailleurs.
SCRIPT sur dist (frozen.mjs) : ennemi à 16 cases qui avance de 5 PM, danger réel 100 à 6 cases ou moins. Tour 2 simulé : je finis à 6 cases de l'ennemi simulé, danger retenu 0. Tour 3 : à 1 case, danger retenu 0.
JOURNAUX (lookahead.py, Kassbi, 9 versions de 201cbee à c7da0ca, 829 paires de tours consécutifs) :
- mesure à case identique (case finale du tour 2 simulé retrouvée dans les étapes du tour suivant, 267 cas) : exact à 1 point près 209 fois (78 %), sous-estimé 49 fois (18 %), surestimé 9 fois ; quand le prévu vaut 0 (187 cas), le réel est positif 22 fois, 178 en moyenne. L'échantillon est biaisé vers les cases peu dangereuses (ce sont celles que le faisceau a gardées) : le taux réel de sous-estimation est sans doute plus haut ;
- relevé de l'auditeur refait : 484 étapes de tour 2 prévues à danger 0, le tour suivant finit à danger positif 128 fois (26 %, 167 en moyenne ; l'auditeur : 29 % sur 202). Ce relevé mêle l'erreur de modèle et un choix volontaire ;
- prévision tir / pas de tir du tour 2 fausse 210 fois sur 829 (25 % ; l'auditeur : 27 %), mais les dégâts prévus au tour 2 valent 75 243 contre 73 403 réels (0,98).
PROPOSITIONS : les quatre lisent des cases CONNUES du tour 1 (translation de la case, ou table par distance bâtie sur ces cases). Quand l'ennemi est hors de portée, la carte du tour est toute à 0 et toute fonction de ces cases reste à 0. C'est le cas du scénario reproduit et du combat 55085491 tour 1 cité par l'auditeur (« danger max 0.0 », puis 379,6 au tour suivant). zero_map.py : 94 paires sur 829 (11 %) ont une carte nulle au tour T et du danger au tour T+1 ; un tir était prévu au tour 2 dans 70 d'entre elles.

</details>
