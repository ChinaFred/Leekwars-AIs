---
id: "116"
titre: "Séparer la perte attendue de la garde létale, puis caler la fraction sur les combats"
couloir: FSC
priorite: P1
moteur: fable
reflexion: xhigh
taille: M
depend_de: [04, 01]
parallele_avec_precedente: non
autres_couloirs: [ENN, EQP]
decision_eleveur: prise
etat: en-cours
---
# 116 · Séparer la perte attendue de la garde létale, puis caler la fraction sur les combats

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (115) | Non : même couloir, une fiche à la fois. |
| Dépend de | 115, 01, 04 |
| Débloque | aucune |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P3 — à décider sur mesures |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Le danger d'une case est un quasi-majorant lu de trois façons (100 % pour la garde létale, 0,5 dans le score, 50 % pour les PV du tour suivant) et jamais calé sur ce que l'ennemi fait (réalisé : 0,38 en moyenne, 0,50 en duel, 0,18 avec invocations). Séparer les deux notions dans le code, journaliser prévu et subi par ennemi, puis caler.

## Ajout du 30 novembre 2026 : depuis la fiche 203, le danger est presque une moyenne

L'analyse des combats de J2 (`37e41a9`) rend cette fiche urgente et donne de nouvelles mesures.

- **Mesuré** : quand l'ennemi tire, il fait perdre 0,80 du danger prévu (médiane 0,84) en J2, contre 0,48 en J1 ; 26 % des tours
  touchés dépassent le prévu (14 % en J1, p = 0,04) ; 6 tours dépassent le prévu de plus de 10 % des PV (1 138 PV de trop), 0 en J1.
- **Mesuré** (55109796, tour 3) : enchaînement retenu [408 double_gun + stalactite, danger 500,24], puis [423, danger 230,88]. Le tour
  simulé suivant part de 682 − 0,5 × 500 ≈ 432 PV (`DAMAGE_TAKEN_FRACTION`) ; en réalité Kassbi perd 501 PV et en garde 181, moins que
  les 230,88 du tour suivant. Au tour 4, tous les enchaînements valent −1 129 ou moins ; il meurt au tour 6.
- **Déduit** : en moyenne 0,5 reste juste (0,46 mesuré) parce que l'ennemi ne tire pas dans 46 % des tours ; mais le test létal du tour
  simulé suivant lit cette moyenne, alors qu'un ennemi qui tire fait perdre 0,8 à 1 fois le danger.
- **Correction précisée** : une seule fonction de perte attendue pour le score (probabilité qu'il tire × perte s'il tire, apprise
  par ennemi pendant le combat) ; le test létal du tour simulé suivant lit les PV « s'il tire », pas la moyenne ; la garde du tour joué
  lit la queue de la distribution (jets uniformes par item, critique agilité / 1000 × 1,3), pas la moyenne.
- **Test** : monde 55109796 tour 3 : les PV simulés du tour suivant valent PV − perte s'il tire (environ 282 avec 0,8, au lieu de 432).
  Le banc dira si le choix change.
- **Risque** : retour vers la prudence de J1 (moins de dégâts infligés). Indicateurs : rapport subi / prévu quand l'ennemi tire, PV
  subis sur les 3 tours après le contact (J2 : 40,8 %), dégâts infligés sur la même fenêtre (J2 : 58 %).
- Le calage peut se faire tout de suite sur les combats de J2 : 21 combats de Kassbi seul de la version courante sont archivés.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BookBeam.ts`, `BookObjective.ts`, `BookPlanner.ts`, `BookSummon.ts` et `BookSummonValue.ts` sont sous `src/Classes/Plannification/`. Les combats cités sont dans `LWGarden/Data/fights/<id>/` (`fight.json`, `logs.json`). Vocabulaire : le « danger » d'une case est la somme, sur les ennemis, de leur meilleur tour contre cette case (carte de danger) : c'est un quasi-majorant. L'« exposition » (`exposed`) est ce danger moins mes boucliers, sans la part des ennemis morts. La « perte attendue » est ce que je m'attends vraiment à perdre.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort M

Source : vérification « tours-simules », verdict 3 ; constats d'audit : objectifs-en-combat-1.

**Ce qui est établi.** Un seul nombre, l'exposition de ma case finale (`exposed`, `BookBeam.ts:613-614`), sert à quatre usages :

- (a) garde létale : le tour est mortel si `exposed >= limit` (lignes 644-645). C'est l'usage légitime d'un majorant ;
- (b) perte attendue, par un poids : le score retranche `defense × exposed` (`BookObjective.ts:110-111`), avec `defense` = 0,5 pour Kassbi (ligne 81) ;
- (c) perte attendue, par une constante : les PV du tour simulé suivant perdent `exposed × DAMAGE_TAKEN_FRACTION` (0,5 ; `BookBeam.ts:36` et `:1763`), et la valeur d'un bulbe invoqué lit `taken = exposed × DAMAGE_TAKEN_FRACTION` (lignes 639-640) ;
- (d) garde létale des tours simulés : elle compare ce majorant à des PV déjà réduits par la perte attendue (`limit`, ligne 1369 ; test, ligne 1403 ; `stepOf`, ligne 644). Ce n'est ni une garde ni une espérance, et elle pèse −1 000 × 0,6 dans le total d'un enchaînement.

Le duel ajoute deux réglages sur le même nombre : `riskScale` au score et `accept` à la garde (lignes 643-652). Le poids 0,5 et la fraction 0,5 sont cohérents entre eux : un PV que je m'attends à perdre vaut un point de dégât infligé. Mais aucun des deux n'est calé sur ce que l'ennemi fait, et aucun ne décrit un tour donné : le réalisé vaut 0 (36 % des tours) ou environ 0,6. Le recomptage, sur un échantillon deux fois plus large que la première estimation, donne un réalisé de 0,38 en moyenne et de 0,50 en duel pur. Le taux de 50 % n'est donc pas contredit en moyenne ; ce qui cloche est la dispersion, et les invocations ennemies.

**Ampleur.**

- MESURÉ (`refactoring/sondes/tours-simules/parse.py` puis `danger.py` : PV perdus entre la fin de mon tour et mon tour suivant lus dans les actions de `fight.json`, danger prévu lu dans la ligne `[Book] chosen` ; un tour n'est gardé que si la case finale réelle est celle du plan et si un ennemi a joué). Kassbi, 98 combats, 9 versions (`201cbee` à `c7da0ca`), 864 tours dont 316 à danger > 0.
- MESURÉ sur ces 316 tours : subi / prévu = 0,38 en agrégé ; par tour, moyenne 0,40, écart-type 0,41, médiane 0,35, quartiles 0,00 et 0,73, 90e centile 1,00 ; 37 % des tours à 0 ; 9 % au-dessus du danger (excès moyen 17 %). Biais moyen de +20 PV par tour avec la fraction 0,5.
- MESURÉ : quand l'ennemi a tiré (201 tours, 64 %), 0,59 en agrégé, moyenne 0,63, écart-type 0,34, médiane 0,61, quartiles 0,38 et 0,88, 15 % au-dessus du danger. Quand il n'a pas tiré (115 tours, 36 %) : 0 exactement.
- MESURÉ : sans invocation ennemie, 0,51 (216 tours ; 0,50 à un seul ennemi). Avec invocation ennemie, 0,18 (100 tours). Le prix de mes PV dans le score va donc de 1,0 point par PV réellement perdu (duel) à 2,8 points (avec invocations).
- MESURÉ : par version, de 0,23 (`1290bf4`) à 0,59 (`5b54a62`). Par combat (39 combats de 3 observations ou plus) : moyenne 0,37, écart-type 0,22, de 0,00 à 0,70. Archive entière (598 tours) : 0,47.
- MESURÉ : la garde létale du tour joué est bien placée. 50 tours joués à danger ≥ PV, 27 morts ; 30 tours entre 75 % et 100 % des PV, 0 mort.
- MESURÉ : dans les journaux récents, 31 meilleurs enchaînements ont un tour 1 non mortel et un tour simulé noté mortel ; la mort a suivi 9 fois (29 %).
- MESURÉ (`refactoring/sondes/tours-simules/danger2.py`, mêmes 316 tours) : une fraction apprise par ennemi, lissée vers 0,5, donne une erreur absolue moyenne sur les PV perdus de 50,6, contre 59,8 avec 0,5 fixe et 56,9 avec 0,4 fixe ; écart quadratique 70,6, contre 79,1 et 74,2. Elle gagne 5 % d'écart quadratique sur la meilleure constante et 11 % sur l'actuelle. Corrélation du réalisé entre la première et la seconde moitié d'un combat : 0,42 sur 31 combats récents (une première estimation donnait 0,60 sur 17).
- MESURÉ, deux combats qui montrent le risque : 55085491, où l'ennemi réalise 0,87 de son danger ; 55082494, 8 observations à 0,07 ou moins, puis 351 PV perdus sur 547 de danger au tour 17.
- SUPPOSÉ : l'effet sur le taux de victoire.

## Travail demandé

Trois commits, dans cet ordre, plus un quatrième seulement si l'essai de la fin tranche. Les fiches 101 à 115 sont intégrées avant celle-ci : `stepOf`, `expandTurn`, `nextState` et `runBeam` ont changé, et la fiche 114 a changé la source du danger des tours simulés. Retrouve chaque endroit par son nom.

La fiche se joue en deux temps. Les commits 1 et 2 se font tout de suite. Le commit 3 (calage) attend au moins 20 combats joués par une version qui contient le commit 2 : aucun combat archivé ne porte ce journal, et le déploiement appartient à l'éleveur (contrat, sections 2 et 3). Après le commit 2, rends la main en disant ce qu'il manque pour le calage.

Rien ici ne pose de seuil : on corrige le modèle que le score lit.

### Commit 1 — `refactor(livre): une seule fonction de perte attendue`

Aucun changement de comportement : les valeurs figées de `tests/book-beam-equivalence.test.mjs` ne bougent pas.

1. Écris d'abord le test de la section suivante. Ses deux premières assertions ne peuvent pas s'écrire aujourd'hui : la fraction est une constante.
2. Dans `BookBeam.ts`, écris une seule fonction de perte attendue : fraction × exposition. La fraction garde sa valeur actuelle, 0,5 (`DAMAGE_TAKEN_FRACTION`). Elle se lit à un seul endroit, et un test peut la changer (par l'environnement du faisceau `BeamEnv`, ou par l'objectif : choisis et dis-le).
3. Fais lire cette fonction par les trois lecteurs de la perte attendue, et par eux seuls :
   - le terme de défense du score (`objectiveOf`, `BookObjective.ts`, aujourd'hui `w.defense * o.exposed`) ;
   - les PV du tour simulé suivant (`nextState`, aujourd'hui `step.outcome.exposed * DAMAGE_TAKEN_FRACTION`) ;
   - les dégâts encaissés par tour donnés à la valeur du bulbe invoqué (dernier argument de `summonOf`, dans `stepOf` ; champ `SummonFacts.taken`, `BookSummonValue.ts:103`).
4. Le terme de défense est calculé à plusieurs endroits, qui doivent rester égaux entre eux : `stepOf` (issue `judged`, avec le `riskScale` du duel), la notation sans construction des tours simulés dans `expandTurn` (`scratch.exposed`, `followScratch.exposed`, et leurs variantes `kill…`), `ceilingOf` (exposition mise à 0). Les issues écrites à la main avec `exposed: 0` suivent le type : `bulbValue` (`BookBeam.ts`), `playSimBulb` (`BookSummon.ts`), `valueWeights` (`BookSummonValue.ts`).
5. Le poids `defense` change de sens : il devient le prix d'un PV que je m'attends à perdre, et ne contient plus la fraction. Aujourd'hui le terme vaut `defense × exposition`. S'il devient `defense × fraction × exposition` avec la fraction à 0,5, il est divisé par deux. Pour que ce commit ne change aucun score, double chaque poids `defense` déclaré : `DEFAULT_PLAN_WEIGHTS` et `OBJECTIVES` (`BookObjective.ts` : 0,5 → 1 ; `survival` 2 → 4 ; `BULB_WEIGHTS` reste à 0), `src/Main/Kassbi_Book.ts`, `src/Main/Kassbi_Subordinate.ts` et `src/Main/Poireautecteur_Book.ts` (0,5 → 1), et les tests qui déclarent ou figent un poids `defense` non nul (`tests/profile-weights.test.mjs`, `tests/combat-book-beam.test.mjs`, `tests/team-plans.test.mjs`). Signale ces tests dans ta réponse (contrat, section 5). C'est déduit par lecture, pas essayé : si une valeur figée bouge, arrête-toi et dis-le.
6. La garde létale ne change pas dans ce commit. Elle reste sur le majorant `exposed`, au tour joué comme aux tours simulés : `exposed >= limit` dans `stepOf`, `lethal`, `killLethal` et `atLethal` dans `expandTurn`, et la pénalité `LETHAL_PENALTY + exposed − limit`.
7. Mets à jour les commentaires qui décrivent l'ancien sens : `DAMAGE_TAKEN_FRACTION` (`BookBeam.ts:35-36`), `PlanWeights.defense` (`BookObjective.ts:56-57`), `SummonFacts.taken`, l'exemple de `src/Classes/LeekProfile.ts:8` et l'en-tête de `src/Main/Kassbi_Book.ts:10`.
8. Documents, dans le même commit : `docs/strategies.md`, tableau des poids (ligne `defense`, ligne 168) ; `docs/observation-et-faisceau.md`, « Score d'un tour » (ligne 170 : « − 0,5 × danger exposé ») et « Passage au tour simulé suivant » (ligne 195 : « − 50 % du danger exposé »). Dis qu'il y a une fonction de perte attendue, sa fraction et ses trois lecteurs. `docs/strategies.md` est à 250 lignes pour un budget de 250 : modifie en place.
9. Incrémente `// file version: N` de chaque fichier `.ts` modifié, ajoute une ligne à `ChangeLog.md`. Ligne `Stratégie:` : aucun changement de comportement ; le poids `defense` change d'unité (valeurs doublées).

### Commit 2 — `feat(journal): danger prévu et dégâts subis par ennemi`

1. Dans `planWithBook` (`BookPlanner.ts`), juste après la ligne `[Book] chosen` (ligne 386), écris une nouvelle ligne de journal (contexte `PLANNING`) pour la case finale du plan retenu. Elle donne la part de danger prévue de chaque ennemi (`ThreatMap.breakdownAt` rend `enemyId`, `name` et `damage` ; `planBeam` garde déjà ces parts par case dans `KnownDanger.parts`, zone du boost de PM comprise), dit pour chacun s'il est une invocation (`Entity.summoned`), puis donne le danger retenu (`step.danger`) et l'exposition (`step.outcome.exposed`).
2. Ne change pas la ligne `[Book] chosen` elle-même : des tests la lisent par motif (`tests/book-follow-up.test.mjs`, `tests/subordinate-entry.test.mjs`, `tests/team-bulbs.test.mjs`, `tests/team-plans.test.mjs`, `tests/team-support.test.mjs`), ainsi que les sondes de l'étude.
3. Construis la ligne dans une fonction passée à `log` (comme les autres lignes du fichier) : elle ne coûte rien quand le contexte est coupé. Mesure son coût en opérations quand il est actif et donne-le (contrat, section 2).
4. Dégâts subis par ennemi : lis d'abord la première ligne des « Risques ». Ne cherche pas à attribuer en jeu un coup à un ennemi quand plusieurs ennemis vivent : le jeu ne le dit pas. Le total est déjà journalisé (`[History] … taken <n>`). La part de chaque ennemi se relève hors ligne, dans `fight.json` : PV que je perds pendant le tour de chaque entité ennemie (action 7 : début du tour d'une entité ; 101 : PV perdus ; 110 : poison ; voir `refactoring/sondes/boucliers-degats/danger_vs_taken.py`). Si tu ajoutes quand même une ligne en jeu (dégâts sur la durée, dont l'effet nomme le lanceur), elle va dans `src/Brain/TurnObservation.ts`, qui appartient au couloir ENN : dis-le.
5. `docs/observation-et-faisceau.md` : ajoute la ligne à la liste des lignes de journal du faisceau (lignes 239-255) et à la section 4, « Lire un tour dans un journal ».
6. Incrémente `// file version: N`, ajoute une ligne à `ChangeLog.md`. Ligne `Stratégie:` : aucun changement de décision ; coût du journal en opérations.

### Commit 3 — calage de la fraction (commit séparé, après au moins 20 combats)

À ne commencer que quand l'archive contient au moins 20 combats de Kassbi joués par une version qui porte le commit 2, dont des combats avec invocations ennemies.

1. Relevé hors ligne. Pour chaque tour où la case finale réelle est celle du plan et où un ennemi a joué : part prévue de chaque ennemi (ligne du commit 2) contre PV perdus pendant le tour de cet ennemi (`fight.json`). Agrège par type d'entité : poireau, invocation. Points de départ : `refactoring/sondes/tours-simules/parse.py`, `danger.py` et `danger2.py`. Le relevé n'écrit aucun fichier dans le dépôt.
2. Donne dans ta réponse, par type : nombre de tours, subi / prévu en agrégé, moyenne, écart-type. Étiquette : mesuré.
3. Remplace la fraction unique par une fraction par type d'entité, appliquée à la part de chaque ennemi dans l'exposition. La fonction du commit 1 reste le seul endroit qui calcule la perte attendue ; ses trois lecteurs suivent sans autre changement.
4. Ne touche pas au poids `defense` : il reste le prix d'un PV.
5. Régénère les valeurs figées qui changent et dis lesquelles (contrat, section 3). Mesure le coût en opérations de la lecture des parts (`[Book] ops`).
6. `docs/strategies.md` et `docs/observation-et-faisceau.md` : les valeurs, et les combats sur lesquels elles sont mesurées. Ligne `Stratégie:` : valeurs avant et après.
7. Si les mesures ne séparent pas les deux types, ne change rien et dis-le.

### Essai — garde létale des tours simulés (commit séparé, seulement si l'essai tranche)

À faire après le commit 1, jamais dans le `refactor`. Le point (d) du constat demande de trancher par essai entre deux lectures, la garde du tour joué restant inchangée :

- « PV du pire cas » : aux tours simulés, comparer le majorant aux PV qu'il me resterait si chaque tour précédent de l'enchaînement avait coûté toute son exposition ;
- « pas de pénalité létale aux tours simulés » : la garde et sa pénalité ne valent que pour le tour joué.

Compare chacune à l'existant sur les mêmes états (banc de la fiche 04 s'il est intégré, sinon mondes de test). Donne pour chaque variante : la part des tours 1 différents, l'exposition de la case finale retenue, et ce que deviennent les tours du type « tour 1 non mortel, tour simulé noté mortel ». Le constat ne fixe pas le critère de choix : si aucune variante ne se détache, ne change rien et rends les chiffres. Si l'une se détache, fais-en un commit `fix(livre): …` avec son test et les valeurs figées régénérées.

## Tests de régression attendus

- **Commit 1 — `tests/combat-book-beam.test.mjs` (existe).** Deux mondes identiques sauf la fraction de perte attendue, 0,2 et 0,8. Trois assertions : (1) le plan retenu diffère ; (2) les PV du tour simulé 2 valent PV − fraction × exposition (soin à part), avec la même fraction que le terme de défense ; (3) un plan dont l'exposition atteint mes PV reste classé après tout plan non mortel, quelle que soit la fraction. Les assertions 1 et 2 ne peuvent pas passer aujourd'hui (fraction constante) ; la 3 passe aujourd'hui et doit continuer de passer.
- **Commit 1, garde-fou — `tests/book-beam-equivalence.test.mjs` (existe).** Valeurs figées inchangées.
- **Commit 2 — `tests/combat-book-beam.test.mjs`** (ajout de la relecture). Monde à deux ennemis, un poireau et une invocation (`summoned: true`), carte de danger du test avec un `breakdown` renseigné : la nouvelle ligne donne les deux parts, leur nature, et leur somme vaut le danger de la case finale. La ligne `[Book] chosen` est inchangée.
- **Commit 3 — même fichier** (ajout de la relecture). Même danger porté une fois par un poireau, une fois par une invocation : les PV du tour simulé 2 suivent la fraction du type. Échoue avant le calage : une seule fraction.
- **Essai.** Si une variante est retenue : un test qui échoue sans elle, sur un enchaînement dont le tour 1 n'est pas mortel et dont un tour simulé est noté mortel aujourd'hui.

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : les dégâts subis ne s'attribuent pas par ennemi en jeu.** La fiche demande de journaliser « les dégâts subis attribués ». Vu à la relecture : `EnemyMemory.attributeDamage` (`src/Classes/Context/EnemyMemory.ts:623-671`) n'attribue un coup instantané que s'il reste un seul ennemi vivant ; sinon la perte est notée `ambiguous` et n'est pas journalisée (`src/Brain/TurnObservation.ts:146`). Le commentaire des lignes 589-591 dit qu'aucune fonction du jeu ne nomme l'auteur d'un coup instantané (seuls les effets sur la durée ont un lanceur). Dans le journal de 55082494, combat à invocations, il n'y a aucune ligne `hit`. Le subi par ennemi vient donc de `fight.json`, hors ligne, comme dans l'étude. Si tu trouves une fonction officielle qui le donne, vérifie-la dans la documentation (contrat, section 7) avant de t'en servir.
- **Deux temps.** Le calage dépend d'un déploiement et de 20 combats : la fiche ne se termine pas en une session. Dis clairement où tu t'arrêtes.
- **Commit 1, unité du poids `defense`.** Voir l'étape 5. Les profils voyagent entre poireaux par message (`src/Team/TeamProfiles.ts`) : la valeur doublée y passe telle quelle, le format ne change pas.
- **Calage.** Baisser la fraction rend le poireau plus hardi contre un ennemi qui réalise tout son danger (0,87 au combat 55085491). Une fraction apprise suit mal un ennemi passif qui déclenche une rafale (55082494, tour 17).
- **Calage, mes boucliers.** L'exposition retire mes boucliers du total, pas des parts. Dis comment tu répartis ce retrait entre les ennemis.
- **Essai.** Changer la garde des tours simulés déplace beaucoup de scores : valeurs de référence des tests à revoir.
- **Duel.** `riskScale` et `accept` règlent le même nombre (`BookStandoff.ts`) : garde-les branchés comme aujourd'hui, l'un sur la perte attendue du score, l'autre sur la garde.
- **Sondes.** `refactoring/sondes/tours-simules/` et `refactoring/sondes/boucliers-degats/` sont des points de départ non maintenus : chemins absolus à adapter ; `danger.py` et `danger2.py` lisent un fichier `turns.pkl` que `parse.py` produit dans son dossier.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/BookBeam.ts` (commit 1 : fonction de perte attendue, `stepOf`, `expandTurn`, `nextState`, `ceilingOf`, `bulbValue` ; commit 3 ; essai)
- `src/Classes/Plannification/BookObjective.ts` (commit 1 : `TurnOutcome`, `objectiveOf`, poids `defense`)
- `src/Classes/Plannification/BookSummon.ts`, `src/Classes/Plannification/BookSummonValue.ts` (commit 1 : issues écrites à la main, commentaire de `taken`)
- `src/Classes/Plannification/BookPlanner.ts` (commit 2 : ligne de journal ; commit 1 si la fraction passe par `BeamEnv`)
- `src/Main/Kassbi_Book.ts`, `src/Main/Kassbi_Subordinate.ts`, `src/Main/Poireautecteur_Book.ts` (commit 1 : poids `defense`)
- `src/Classes/LeekProfile.ts` (commit 1 : commentaire)
- `src/Brain/TurnObservation.ts` (commit 2, seulement si une ligne de dégâts subis est ajoutée en jeu ; couloir ENN)
- `tests/combat-book-beam.test.mjs` (tests des trois commits)
- `tests/profile-weights.test.mjs`, `tests/team-plans.test.mjs` (commit 1 : poids `defense` déclarés)
- `tests/book-beam-equivalence.test.mjs` (commit 3 et essai : valeurs figées régénérées)
- `docs/strategies.md`, `docs/observation-et-faisceau.md`
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `refactor(livre): une seule fonction de perte attendue`
- `feat(journal): danger prévu et dégâts subis par ennemi`
- calage : commit séparé, après au moins 20 combats
- garde létale des tours simulés : commit `fix(livre): …` séparé, seulement si l'essai tranche (ajout de la relecture : ce changement de comportement n'avait pas de commit et ne peut pas entrer dans le `refactor`)

## Hors périmètre

- Changer la garde létale : elle reste sur le majorant.
- La fraction apprise par ennemi au cours du combat : elle ne vient qu'après le calage par type, son gain mesuré étant faible (5 % d'écart quadratique sur la meilleure constante) (ajout de la relecture, repris du constat).

## Critères de fin

- Le calage ne se fait que sur des combats archivés de la version courante.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Le commit 1 ne change aucune valeur figée de `tests/book-beam-equivalence.test.mjs`.
- `src/Main/Kassbi_Book.ts`, `src/Main/Kassbi_Subordinate.ts` et `src/Main/Poireautecteur_Book.ts` ne sont dans aucun couloir, mais les fiches 302 et 305 (couloir EQP) les modifient : ne pas intégrer le commit 1 pendant qu'elles sont en cours d'intégration.
- `src/Brain/TurnObservation.ts` appartient au couloir ENN : s'il est modifié (commit 2), ne pas intégrer pendant qu'une fiche ENN est en cours d'intégration.

## Décision de l'éleveur (30 novembre 2026, question 6) : perte attendue apprise par ennemi

**Réponse (b)** : la fraction de la perte attendue (`DAMAGE_TAKEN_FRACTION`, 0,5 aujourd'hui pour tous) devient une valeur **apprise
par ennemi pendant le combat**. Elle part de la valeur mesurée sur l'archive (a priori, dit comme tel), puis se corrige avec ce que
cet ennemi fait vraiment : part de ses tours où il tire, et part du danger annoncé qu'il prend quand il tire (ligne
`[Book] danger by enemy` contre PV perdus pendant son tour). Une seule fonction de perte attendue reste le lieu du calcul ; le poids
`defense` reste le prix d'un PV. Aucun seuil. Le type d'entité (poireau, invocation) ne se sépare pas sur l'archive (invocations : 4
parts sur 148 en J3) : il n'est pas exigé. Mesures de départ (stratège) : part du danger annoncé perdue, tous tours, J5.1 0,35 (seul)
et 0,30 (éleveur) ; quand l'ennemi tire, J2 0,80, J3 0,70. La garde du tour joué (quantile haut) reste hors de cette passe.

## À trancher par l'éleveur

Après le commit 2 (journal), déploie-t-on pour récolter 20 combats puis relance-t-on la fiche pour le calage, ou coupe-t-on la fiche en deux ? Et si l'essai ne départage pas les deux gardes des tours simulés, laquelle veut-on ?

**Recommandation de l'étude.** Couper en deux passes : journal, puis calage après 20 combats.

**Décision de l'éleveur (30 novembre 2026).** Recommandation acceptée.

L'agent applique cette décision. Si elle contredit une étape de « Travail demandé », la décision l'emporte et il le dit dans sa réponse.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

MESURE refaite avec mon propre relevé (refactoring/sondes/tours-simules/parse.py puis danger.py) : actions de fight.json pour les PV perdus entre la fin de mon tour et mon tour suivant, ligne « [Book] chosen » pour le danger prévu, tours gardés seulement si la case finale réelle est celle du plan et si un ennemi a joué. Kassbi, 98 combats, 9 versions (201cbee à c7da0ca), 864 tours dont 316 à danger > 0.
- Ensemble : subi / prévu = 0,38 en agrégé ; par tour, moyenne 0,40, écart-type 0,41, médiane 0,35, quartiles 0,00 et 0,73, 90e centile 1,00 ; 37 % des tours à 0 ; 9 % au-dessus du danger (excès moyen 17 %).
- L'ennemi a tiré (201 tours, 64 %) : 0,59 en agrégé, moyenne 0,63, écart-type 0,34, médiane 0,61, quartiles 0,38 et 0,88, 15 % au-dessus du danger.
- L'ennemi n'a pas tiré (115 tours, 36 %) : 0 exactement.
- Sans invocation ennemie : 0,51 (216 tours ; 0,50 à un seul ennemi). Avec : 0,18 (100 tours).
- Par version : de 0,23 (1290bf4) à 0,59 (5b54a62). Par combat (39 combats de 3 observations ou plus) : moyenne 0,37, écart-type 0,22, de 0,00 à 0,70. Archive entière (598 tours) : 0,47.
COHÉRENCE : le poids 0,5 et la fraction 0,5 sont cohérents ENTRE EUX (un PV que je m'attends à perdre vaut un point de dégât infligé). Ils sont cohérents avec la mesure en duel pur (0,50) et faux d'un facteur 2,8 dès qu'une invocation ennemie porte une part du danger (0,18). Aucun des deux ne décrit un tour donné : le réalisé vaut 0 (36 %) ou environ 0,6.
GARDE LÉTALE : bien placée. 50 tours joués à danger >= PV, 27 morts ; 30 tours entre 75 % et 100 % des PV, 0 mort.
OÙ LE CODE CONFOND : un seul nombre `exposed` (BookBeam.ts:613-614) sert (a) de garde, `exposed >= limit` (:644-645), usage légitime ; (b) d'espérance par un poids, `w.defense * o.exposed` (BookObjective.ts:110-111) ; (c) d'espérance par une constante, PV suivants (:1763) et `taken` du bulbe (:640). Surtout (d) : la garde létale des tours SIMULÉS compare le majorant à des PV déjà réduits par l'espérance (:1369, :1403, :644), ni garde ni espérance, et pèse -1000 x 0,6 dans le total. Dans les journaux récents, 31 meilleurs enchaînements ont un tour 1 non mortel et un tour simulé noté mortel ; la mort a suivi 9 fois (29 %). Le duel ajoute deux réglages sur le même nombre (`riskScale` au score, `accept` à la garde, :643-652).
PROPOSITION de l'auditeur (fraction apprise par ennemi, lissée vers 0,5), testée sur les 316 tours (refactoring/sondes/tours-simules/danger2.py) : erreur absolue moyenne sur les PV perdus 59,8 avec 0,5 fixe, 56,9 avec 0,4 fixe, 50,6 avec la fraction apprise ; écart quadratique 79,1, 74,2, 70,6. Corrélation entre première et seconde moitié d'un combat : 0,42 sur 31 combats récents (l'auditeur : 0,60 sur 17).

</details>
