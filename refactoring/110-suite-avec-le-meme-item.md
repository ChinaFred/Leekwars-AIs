---
id: "110"
titre: "« Achever puis entamer » : le même item peut servir sur la cible suivante"
couloir: FSC
priorite: P2
moteur: opus
reflexion: high
taille: S
depend_de: [02, 06]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: non
etat: a-faire
---
# 110 · « Achever puis entamer » : le même item peut servir sur la cible suivante

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (109) | Non : même couloir, une fiche à la fois. |
| Dépend de | 02, 06 |
| Débloque | aucune |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Après avoir achevé une cible, le livre interdit sur la suivante tout item déjà tiré, même s'il lui reste des lancers : une étincelle qui tue un bulbe prive la suite de l'étincelle. N'interdire que les items épuisés.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BookBeam.ts` et `CombatBook.ts` sont sous `src/Classes/Plannification/`, `ShotPlan.ts` sous `src/Classes/Context/`. « A » : la cible achevée. « B » : la cible suivante. « Suite » : les tirs sur B avec les PT laissés par le combo le moins cher qui tue A (« achever puis entamer »). « Famille » : une puce et ses items d'éclaboussure (`familyOf`, `BookBeam.ts`, lignes 1245-1258) ; une arme est seule dans la sienne. « Sonde » : un script de l'étude sur le code compilé, pas un combat.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « tours-simules », verdict 7 ; constats d'audit : faisceau-8.

**Ce qui est établi.** `finisherOf` (`BookBeam.ts`, lignes 1264-1285) cherche le combo le moins cher qui tue A, puis range dans `used` chaque arme tirée et la famille de chaque puce lancée (lignes 1279-1283). `followOf` (lignes 1291-1331) lit ensuite la table de B avec le masque `(mask | splash) & ~finisher.used` (ligne 1307). Tout item tiré sur A est donc interdit sur B, même s'il lui reste des lancers ce tour. C'est établi pour l'arme (`maxUses`). La même règle interdit aussi les puces sans recharge de base (constat 2). Une première proposition gardait la règle prudente pour les puces et passait par une clé de table étendue ; la vérification l'étend aux puces et retient une correction plus simple.

**Ampleur.** MESURÉ par sonde (`refactoring/sondes/tours-simules/follow.mjs`), sur deux cas à la profondeur 1. Pistolet seul, A à 15 PV, B à 500 PV, 12 PT : aucun candidat avec suite, trois tirs sur B (note 61,8) ; avec la correction, un tir sur A puis deux sur B (note 63,7, un ennemi en moins). Étincelle seule à portée, ennemi faible à 10 PV et poireau à 500 PV, tous deux à 9 cases : aucun candidat avec suite, étincelle × 3 sur le poireau (note −7,9) ; avec la correction, étincelle sur l'ennemi faible puis × 2 sur le poireau (note 9,7, soit + 17,6 points : sa part de danger disparaît). Sur 400 mondes à 2 ou 3 ennemis dont un faible : total meilleur 95 fois (médiane + 5,8, 9e décile + 19,4), pire 5 fois, tour 1 changé 71 fois, + 0,2 % d'unités de travail. MESURÉ dans l'archive : 292 tours récents sur 1 050 (28 %, 19 combats sur 99) ont au moins 2 entités ennemies vivantes. NON MESURABLE en combat : aucun combat archivé ne contient la suite, publiée après la version `2f97ffa`.

### Constat 2 — nouveau, trouvé pendant la vérification

Source : vérification « tours-simules », constat nouveau 1.

**Ce qui est établi.** C'est le même défaut, pour les puces. `finisherOf` ajoute à `used` la famille de chaque puce lancée sur A (`used |= familyOf(index)`, ligne 1282). Or une puce sans recharge de base peut être relancée dans le tour : son `uses` vaut `maxUses` (`chipUsesOf`, `ShotPlan.ts`, lignes 302-305). C'est le cas de l'étincelle et de la flamme, le cœur de l'équipement de Kassbi, qui lance l'étincelle 3 ou 4 fois par tour dans les journaux. Achever un bulbe ennemi d'une étincelle prive donc la suite de l'étincelle : le faisceau doit choisir entre tuer le bulbe et frapper le poireau.

**Ampleur.** MESURÉ dans l'archive : l'équipement de Kassbi est épée large, magnum, flamme, éclair, bottes, motivation, protéine, étincelle dans 117 combats sur 179 ; 28 % des tours récents ont au moins 2 entités ennemies vivantes. MESURÉ par sonde : le cas à l'étincelle du constat 1 (note −7,9 contre 9,7). Fréquence en combat non mesurable : aucun combat archivé ne contient encore la suite.

## Travail demandé

Un seul commit pour les deux constats : `fix(livre): la suite d'une mise à mort garde les items non épuisés`. Tout se passe dans `expandTurn` (`BookBeam.ts`). Les fiches 101 à 109 sont intégrées : retrouve chaque endroit par son nom.

1. Écris les tests de la section suivante et vois échouer les deux premiers.
2. `finisherOf` (lignes 1264-1285) : compte les lancers du combo qui achève A, par famille. Garde ces comptes dans `Finisher` (lignes 1038-1045).
3. Une famille est épuisée quand ses lancers atteignent le `uses` de l'item (`book.items[index].uses`, `CombatBook.ts` : `maxUses` pour une arme et pour une puce sans recharge de base, 1 pour une puce à recharge). N'interdis d'office à la suite que les familles épuisées.
4. `followOf` (lignes 1291-1331) : fais d'abord la lecture prudente d'aujourd'hui (masque privé de tout item tiré sur A, ligne 1307). Puis, s'il reste des PT et si une famille tirée sur A n'est pas épuisée, lis aussi la table de B avec les seules familles épuisées retirées du masque.
5. Valide cette lecture large : pour chaque famille, lancers du combo qui achève A + lancers de la suite ≤ `uses`. Garde la lecture large seulement si elle est légale et si son total (`combo.total`) dépasse celui de la lecture prudente. Sinon garde la lecture prudente.
6. Compte une unité de travail pour la lecture large (`budget.tick(1)`), comme pour la lecture de suite d'aujourd'hui (ligne 1305).
7. `reread` (lignes 1162-1180) relit la suite à PT réduits quand un soin, un bouclier ou une invocation prend des PT ; elle lit avec `follow.query` (ligne 1166). Applique-lui la même validation : la relecture large n'est gardée que si le total des lancers par famille reste ≤ `uses` ; sinon relis avec le masque prudent. `FollowUp.query` (ligne 242) doit donc porter de quoi refaire les deux lectures.
8. N'ajoute aucune table et n'étends pas la clé des tables. Ne retire aucun candidat : le tir ordinaire (tout sur A, ou tout sur B) reste en concurrence, le score tranche.
9. Ne modifie pas l'exécution (`TacticalExecution.ts`) : voir « Risques ».
10. Commentaires à mettre à jour : `FollowUp` (lignes 228-233, « Hypothèse prudente : un 2e lancer encore permis par `maxUses` est perdu »), `Finisher.used` (ligne 1041), en-tête de `followOf` (lignes 1286-1290).
11. Documents, dans le même commit : `docs/strategies.md`, ligne 120 (« items tirés sur A interdits à B, hypothèse prudente… ») ; `docs/observation-et-faisceau.md`, lignes 152-153 (« items tirés sur A exclus, même si `maxUses` en permettait un 2e lancer »). `docs/strategies.md` est à 250 lignes pour un budget de 250 : modifie en place.
12. `tests/book-beam-equivalence.test.mjs` fige les unités de travail et les candidats de quatre cas à deux ennemis. Si ces valeurs changent, régénère-les et dis dans le commit lesquelles et pourquoi (contrat, section 3).
13. Incrémente `// file version: N` de `BookBeam.ts` ; une ligne dans `ChangeLog.md`. La ligne `Stratégie:` du commit donne le plan avant et après sur le test 2.

## Tests de régression attendus

Tous dans `tests/combat-book-beam.test.mjs` (existe ; son aide `world` prend la case, les PT, les PM, les puces, les ennemis et les parts de danger).

- **Test 1 — pistolet seul.** Le pistolet du fichier (`gun` : 4 PT, 20 dégâts, 3 tirs par tour, portée 1 à 6), moi en (6,5), 12 PT ; A à 15 PV en (9,5), B à 500 PV en (9,7) ; profondeur 1. Attendu : le plan retenu tire une fois sur A, puis deux fois sur B. Échoue aujourd'hui : aucun candidat avec suite, trois tirs sur B.
- **Test 2 — étincelle seule à portée.** La puce `sparkChip` du fichier (ligne 341 : 3 PT, sans recharge, portée 10), moi en (2,5), 10 PT, 0 PM ; un ennemi faible à 10 PV en (11,5) qui porte 30 de danger sur chaque case, un poireau à 500 PV en (10,6) qui en porte 60 (`threats`) ; profondeur 1. Attendu : le plan retenu a une suite à l'étincelle, une étincelle sur l'ennemi faible puis deux sur le poireau. Échoue aujourd'hui : aucun candidat avec suite, étincelle × 3 sur le poireau.
- **Assertion commune aux tests 1 et 2.** Pour chaque item, lancers du combo + lancers de la suite ≤ `uses`.
- **Test 3 — lecture large illégale.** Le monde du test 1 avec 16 PT : après un tir sur A, la lecture large donnerait trois tirs sur B, soit 4 tirs pour 3 permis. Attendu : aucun candidat ne dépasse 3 tirs de pistolet, combo et suite additionnés. Garde-fou : il passe aujourd'hui (aucune suite) et doit passer après.
- **Test 4 — relecture à PT réduits.** Le monde du test 2 avec une puce de soin prête et des PV manquants : parmi les candidats, aucune étape avec soin et suite ne dépasse le `uses` d'un item. Garde-fou de l'étape 7.
- **Tests existants.** `tests/book-follow-up.test.mjs` doit passer sans changement d'attendu : ses puces ont une recharge de base (un lancer les épuise) et son magnum n'est pas tiré sur A. À confirmer en lançant le fichier.

## Risques et points d'attention

- **Effet de faisceau.** Quelques totaux deviennent pires (5 sur 400 mondes) : davantage de groupes se disputent les cinq places du faisceau.
- **Exécution.** Elle rejoue les puces de la suite après celles de la cible. Vu à la relecture : le compteur `casts` de `cast` (`TacticalExecution.ts`) est commun au plan et à la suite et borné par `chipUsesOf` ; `canUseChip` reste la garde native. Pour une arme, `shoot` compte les tirs par segment, pas sur le tour : c'est la validation du faisceau (étape 5) qui garantit le total.
- **Familles.** Le compte se fait par famille : une puce de zone et ses items d'éclaboussure partagent leurs lancers.
- **Lecture large refusée.** Quand la lecture large dépasse `uses`, on retombe sur la lecture prudente, sans chercher un combo légal intermédiaire (deux tirs au lieu de trois). C'est le prix de « aucune table nouvelle » ; déduit par lecture, non mesuré.
- **Sondes.** `refactoring/sondes/tours-simules/follow.mjs` (la mesure), `patch-follow.mjs` (le correctif d'essai, appliqué à une copie de `dist/` : il montre le compte par famille et la lecture large, mais il ne valide pas la relecture de `reread`) et `shields.py` (équipement, tours à plusieurs ennemis). Ce sont des points de départ non maintenus : chemins absolus à adapter, module d'aide `world.mjs` et copies de `dist/` non conservés. La sonde `follow-same-weapon.mjs` n'est pas conservée.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/BookBeam.ts` (`finisherOf`, `followOf`, `reread`, interfaces `Finisher` et `FollowUp`)
- `tests/combat-book-beam.test.mjs`
- `tests/book-beam-equivalence.test.mjs` (seulement si des valeurs figées changent)
- `docs/strategies.md`
- `docs/observation-et-faisceau.md`
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): la suite d'une mise à mort garde les items non épuisés`

## Hors périmètre

- Une clé de table étendue : plus lourd, écarté.

## Critères de fin

- Jamais de combo illégal : le total des lancers par famille est validé contre `uses`.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- La relecture à PT réduits (`reread`) est validée comme la première lecture.
- Aucun fichier d'un autre couloir n'est touché ; l'exécution (`TacticalExecution.ts`) n'est pas modifiée.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

LECTURE : `finisherOf` met dans `used` chaque arme tirée et la famille de chaque puce lancée (BookBeam.ts:1279-1283) ; la suite lit la table avec `mask & ~finisher.used` (:1307). Or `uses` d'une puce sans cooldown de base vaut `maxUses` (ShotPlan.ts:302-305).
SCRIPT (follow-same-weapon.mjs, script non conservé, relancé, puis refactoring/sondes/tours-simules/follow.mjs sur la copie P1 patchée par refactoring/sondes/tours-simules/patch-follow.mjs) :
- pistolet seul : 0 candidat avec suite, 3 tirs sur B (61,8) ; patché : un tir sur A puis deux sur B, 63,7 et un ennemi en moins ;
- étincelle seule à portée, bulbe à 10 PV et poireau à 500 PV à 9 cases : 0 candidat avec suite, étincelle x3 sur le poireau, note -7,9 ; patché : étincelle sur le bulbe puis x2 sur le poireau, note 9,7 (la part de danger du bulbe disparaît) ;
- 400 mondes à 2 ou 3 ennemis dont un faible : total meilleur 95 fois (médiane +5,8, 90e centile +19,4), pire 5 fois, tour 1 changé 71 fois, +0,2 % d'unités de travail.
CONDITIONS RÉELLES (refactoring/sondes/tours-simules/shields.py) : équipement de Kassbi dans 117 combats sur 179 = épée large, magnum, flamme, éclair, bottes, motivation, protéine, étincelle. 292 tours récents sur 1 050 (28 %, 19 combats sur 99) ont au moins 2 entités ennemies vivantes.

</details>

<details>
<summary>Constat 2</summary>

`finisherOf` ajoute à `used` la FAMILLE de chaque puce lancée sur la cible achevée (`used |= familyOf(index)`), et la suite lit la table avec `mask & ~finisher.used`. Une puce sans cooldown de base a pourtant `uses = maxUses` (`chipUsesOf`), et Kassbi lance l'étincelle 3 ou 4 fois par tour dans les journaux.
Sonde refactoring/sondes/tours-simules/follow.mjs, sur dist : deux ennemis à 9 cases (bulbe à 10 PV, poireau à 500 PV), étincelle seule à portée, 10 PT. Actuel : 0 candidat avec suite, étincelle x3 sur le poireau, note -7,9. Copie patchée (patch-follow.mjs) : étincelle sur le bulbe puis x2 sur le poireau, note 9,7.
L'auditeur de faisceau-8 n'a vu que l'arme et proposait de garder la règle prudente pour les puces.

</details>
