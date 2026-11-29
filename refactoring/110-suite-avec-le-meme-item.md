---
id: "110"
titre: "« Achever puis entamer » : le même item peut servir sur la cible suivante"
couloir: FSC
priorite: P2
moteur: opus
reflexion: high
taille: S
depend_de: [109]
parallele_avec_precedente: non
etat: a-faire
---
# 110 · « Achever puis entamer » : le même item peut servir sur la cible suivante

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (109) | Non : même couloir. |
| Dépend de | 109 |
| Débloque | 111 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P2 — après les premières mesures |
| Taille | S (moins d'une demi-journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Après avoir achevé une cible, le livre interdit sur la suivante tout item déjà tiré, même s'il lui reste des lancers : une étincelle qui tue un bulbe prive la suite de l'étincelle. N'interdire que les items épuisés.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « tours-simules », verdict 7 ; constats d'audit : faisceau-8.

**Ce qui est établi.** Dans « achever puis entamer », tout item tiré sur la cible achevée est interdit sur la cible suivante, même s'il lui reste des lancers ce tour. Confirmé pour l'arme. J'élargis : la même règle interdit aussi les puces sans cooldown (étincelle et flamme, le cœur de l'équipement de Kassbi), que l'auditeur proposait de laisser en l'état. Je simplifie la correction.

**Ampleur.** MESURÉ par sonde : +17,6 points sur le scénario à étincelle. MESURÉ : 28 % des tours ont plusieurs ennemis vivants. NON MESURABLE en combat : aucun combat archivé ne contient la suite « achever puis entamer » (publiée après la version 2f97ffa).

### Constat 2 — nouveau, trouvé pendant la vérification

Source : vérification « tours-simules », constat nouveau 1.

**Ce qui est établi.** Suite « achever puis entamer » : une puce sans cooldown lancée sur la cible achevée est interdite sur la cible suivante (étincelle et flamme de Kassbi)

**Emplacements.** src/Classes/Plannification/BookBeam.ts:1282, src/Classes/Plannification/BookBeam.ts:1307, src/Classes/Context/ShotPlan.ts:302

**Effet.** Avec l'équipement réel (étincelle et flamme sans cooldown, 117 combats sur 179), achever un bulbe ennemi d'une étincelle prive la suite de l'étincelle : le faisceau doit choisir entre tuer le bulbe et frapper le poireau. 28 % des tours récents ont au moins 2 entités ennemies vivantes (mesuré). Fréquence en combat non mesurable : aucun combat archivé ne contient encore la suite.

## Travail demandé

**Pour le constat 1.** Plus simple que la clé de ligne étendue proposée. Dans `finisherOf`, compter les lancers par famille et n'interdire d'office que les items épuisés (lancers >= `uses`). Dans `followOf`, lire la table de B avec les items non épuisés, puis valider le total des lancers par famille (combo qui achève + suite) contre `uses` ; s'il dépasse, ou s'il ne fait pas mieux, garder la lecture prudente actuelle. La relecture à PT réduits (`reread`) applique la même validation. Jamais de combo illégal, aucune table nouvelle, le score tranche.

**Pour le constat 2.** La même que pour l'arme : n'interdire d'office que les items dont les lancers sont épuisés, lire la suite avec les autres, puis valider le total des lancers par famille contre `uses` ; sinon garder la lecture prudente. Mesuré sur 400 mondes à plusieurs ennemis : 95 totaux meilleurs, 5 pires, +0,2 % d'unités de travail.

## Tests de régression attendus

- **Constat 1.** Deux tests. (1) Pistolet seul, A à 15 PV et B à 500 PV à portée, 12 PT : le plan retenu tire une fois sur A puis deux fois sur B. (2) Étincelle seule à portée, bulbe à 10 PV qui porte une part de danger et poireau à 500 PV : le plan retenu a une suite à l'étincelle. Assertion commune : lancers du combo + lancers de la suite <= `uses` pour chaque item.

## Risques et points d'attention

- **Constat 1.** Quelques totaux pires par effet de faisceau (5 sur 400 mondes) : davantage de groupes se disputent les cinq places. L'exécution rejoue les puces de la suite après celles de la cible : `canUseChip` reste la garde native. Le compte doit se faire par famille pour les puces de zone et leurs items d'éclaboussure.

## Fichiers concernés (prévision)

- src/Classes/Plannification/BookBeam.ts (`finisherOf`, `followOf`)
- tests/combat-book-beam.test.mjs
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `fix(livre): la suite après une mise à mort réutilise les items non épuisés`

## Hors périmètre

- Une clé de table étendue : plus lourd, écarté.

## Critères de fin

- Jamais de combo illégal : le total des lancers par famille est validé contre `uses`.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

LECTURE : `finisherOf` met dans `used` chaque arme tirée et la famille de chaque puce lancée (BookBeam.ts:1279-1283) ; la suite lit la table avec `mask & ~finisher.used` (:1307). Or `uses` d'une puce sans cooldown de base vaut `maxUses` (ShotPlan.ts:302-305).
SCRIPT (follow-same-weapon.mjs relancé, puis follow.mjs sur la copie P1 patchée par patch-follow.mjs) :
- pistolet seul : 0 candidat avec suite, 3 tirs sur B (61,8) ; patché : un tir sur A puis deux sur B, 63,7 et un ennemi en moins ;
- étincelle seule à portée, bulbe à 10 PV et poireau à 500 PV à 9 cases : 0 candidat avec suite, étincelle x3 sur le poireau, note -7,9 ; patché : étincelle sur le bulbe puis x2 sur le poireau, note 9,7 (la part de danger du bulbe disparaît) ;
- 400 mondes à 2 ou 3 ennemis dont un faible : total meilleur 95 fois (médiane +5,8, 90e centile +19,4), pire 5 fois, tour 1 changé 71 fois, +0,2 % d'unités de travail.
CONDITIONS RÉELLES (shields.py) : équipement de Kassbi dans 117 combats sur 179 = épée large, magnum, flamme, éclair, bottes, motivation, protéine, étincelle. 292 tours récents sur 1 050 (28 %, 19 combats sur 99) ont au moins 2 entités ennemies vivantes.

</details>

<details>
<summary>Constat 2</summary>

`finisherOf` ajoute à `used` la FAMILLE de chaque puce lancée sur la cible achevée (`used |= familyOf(index)`), et la suite lit la table avec `mask & ~finisher.used`. Une puce sans cooldown de base a pourtant `uses = maxUses` (`chipUsesOf`), et Kassbi lance l'étincelle 3 ou 4 fois par tour dans les journaux.
Sonde refactoring/sondes/tours-simules/follow.mjs, sur dist : deux ennemis à 9 cases (bulbe à 10 PV, poireau à 500 PV), étincelle seule à portée, 10 PT. Actuel : 0 candidat avec suite, étincelle x3 sur le poireau, note -7,9. Copie patchée (patch-follow.mjs) : étincelle sur le bulbe puis x2 sur le poireau, note 9,7.
L'auditeur de faisceau-8 n'a vu que l'arme et proposait de garder la règle prudente pour les puces.

</details>
