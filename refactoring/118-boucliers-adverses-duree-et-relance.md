---
id: "118"
titre: "Aux tours simulés, le bouclier de la cible expire et se relance"
couloir: FSC
priorite: P3
moteur: fable
reflexion: high
taille: L
depend_de: [115]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: non
etat: a-faire
---
# 118 · Aux tours simulés, le bouclier de la cible expire et se relance

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (117) | Non : même couloir, une fiche à la fois. |
| Dépend de | 115 |
| Débloque | 119 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P3 — à décider sur mesures |
| Taille | L (plusieurs sessions) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Le bouclier de la cible est lu à sa valeur du tour réel pour les trois tours simulés : la valeur est fausse une fois sur deux au tour 2 et deux fois sur trois au tour 3. Lire ses effets (valeur, tours restants) et la recharge de ses puces de bouclier.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BookBeam.ts`, `BookEnemyModel.ts`, `BookPlanner.ts`, `BookSummon.ts` et `CombatBook.ts` sont sous `src/Classes/Plannification/`. Les combats cités sont dans `LWGarden/Data/fights/<id>/` (`fight.json`, `logs.json`). Dans le code, `k` numérote les tours du faisceau à partir de 0 : `k = 0` est le tour joué, `k = 1` le « tour simulé 2 », `k = 2` le « tour simulé 3 ».

### Constat 1 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « boucliers-degats », verdict 6 ; constats d'audit : objectifs-en-combat-3.

**Ce qui est établi.** Le faisceau lit le bouclier de la cible sur l'entité réelle, à chaque appel de `expandTurn` : `shieldOf` (`BookBeam.ts:1135`) lit `enemy.enemy.absoluteShield` et `enemy.enemy.relativeShield`, des accesseurs en direct, et la table de combos de chaque cible est résolue avec cette valeur (ligne 1146). La valeur est donc juste au tour joué, mais les tours simulés 2 et 3 reprennent la même : ni l'expiration du bouclier ni sa relance ne sont simulées, et `SimEnemy` (ligne 64) ne porte aucun bouclier. Le tour simulé d'un de mes bulbes fait de même (`strike`, `BookSummon.ts:217`). Côté moteur : un bouclier tombe au début du tour de son lanceur quand ses tours restants atteignent 0 ; `entity.effects` donne le type, la valeur et les tours restants de chaque effet ; `chip.currentCooldownOf(entity)` donne la recharge d'une puce d'une autre entité. Lire la durée sans la relance serait juste mais incomplet : la prévision deviendrait optimiste.

Ce constat ne couvre que la partie « boucliers adverses » du constat d'origine. Sa partie « gradient vers la case de tir » n'a pas été jugée.

**Ampleur.**

- MESURÉ (`refactoring/sondes/boucliers-degats/enemy_shield_persistence.py`, 212 combats de Kassbi avec le livre, 2 328 observations « tour de Kassbi × poireau ennemi ») : un bouclier absolu est présent dans 815 observations (35 %). Au tour suivant (749 cas), il est identique dans 48 % des cas, plus faible dans 41 % (dont nul 30 %), plus fort dans 11 %. Deux tours plus tard (663 cas) : identique 35 %, plus faible 51 %. Sans bouclier (1 467 cas), un bouclier apparaît au tour suivant dans 16 % des cas.
- Donc, quand la cible porte un bouclier absolu, la valeur lue par le tour simulé 2 est fausse une fois sur deux (52 %) et celle du tour simulé 3 deux fois sur trois (65 %), dans les deux sens.
- MESURÉ, combat 55082504 : le bouclier vaut 0 aux tours 5, 9, 13, 25 et 37, et 17 aux tours 17, 21, 29 et 33 ; il revient le tour qui suit sa chute, à chaque cycle. Quatre valeurs seulement dans tout le combat : 0, 17, 56, 73. Combat 55084891, tours 15 à 17 : 90 / 142 / 142.
- MESURÉ par l'étude sur 55082504 (constat de la fiche 120) : 17 des 73 points de bouclier de la cible viennent du casque lancé sur elle par son bulbe, pas de ses propres puces.
- NON RECOMPTÉ : une première estimation parlait de « 30 tours sur 49 annulés par le bouclier ».
- DÉDUIT des coûts officiels (`getEffects` 25 opérations, `getAbsoluteShield` 15, `getCooldown` 30) : environ 55 opérations de plus par ennemi et par tour, plus 30 par puce de bouclier. Le coût des tables de combos en plus n'est pas mesuré.
- SUPPOSÉ : l'effet sur le résultat, puisque seul le tour 1 est exécuté. L'enjeu est le placement pour le tour où le bouclier tombe.

## Travail demandé

Un seul commit : `feat(livre): bouclier de la cible avec durée et relance simulées`. La fiche 117 est intégrée avant de commencer (et avec elle les fiches 101 à 116) : `expandTurn` a changé, retrouve chaque endroit par son nom.

C'est une correction du modèle que le score lit, pas une règle : le faisceau garde les mêmes candidats et le même score, seule la valeur du bouclier aux tours simulés change.

1. Écris d'abord les tests de la section suivante. Vois le premier échouer.
2. Lecture, une fois par recherche et par ennemi de l'état, dans la préparation du faisceau (`planBeam`, `BookPlanner.ts`) :
   - ses effets de bouclier : dans `enemy.effects`, les effets de type `Effect.ABSOLUTE_SHIELD` ou `Effect.RELATIVE_SHIELD`, avec `value` et `turns` (`BookCatalog.ts:140-143` lit les miens de la même façon) ;
   - ses puces de bouclier : dans `enemy.chips`, celles dont une feature est un bouclier ; pour chacune, sa recharge lue par `chip.currentCooldownOf(enemy)`, sa valeur moyenne, sa durée (`turns` de la feature) et sa recharge de base (`chip.cooldown`).
   Ne fais aucune de ces lectures dans `expandTurn`, ni par case, ni par nœud.
3. Dans `BookEnemyModel.ts` (le fichier des hypothèses sur l'adversaire aux tours simulés), écris le calcul du bouclier d'un ennemi au tour `k` à partir de ces lectures, sans appel au jeu. La fiche le nomme `shieldAt(ennemi, k)` ; il rend un `Shield` (`CombatBook.ts:19`). Règles :
   - `k = 0` : la valeur lue en direct, comme aujourd'hui ;
   - un effet lu avec `turns` tours restants vaut encore à mon tour `k` si `turns > k` (il perd un tour par manche, au début du tour de son lanceur : contrat, section 8) ;
   - une puce de bouclier dont la recharge lue vaut 1 ou moins est prête au prochain tour de l'ennemi (contrat, section 8) ; une recharge lue de 2 la rend prête au tour d'après, et ainsi de suite. Elle est relancée au tour où elle devient prête, puis dès que sa recharge de base est écoulée. C'est l'hypothèse « relance dès que possible » ;
   - un bouclier relancé vaut la moyenne de la feature × (1 + résistance de l'ennemi / 100) et dure `turns` tours ; lancé par la même puce, il remplace l'ancien, il ne s'ajoute pas (moteur officiel, relu : `effect/EffectAbsoluteShield.java` et `effect/Effect.java`, `createEffect`).
4. Ajoute cet accès à `BeamEnv` (`BookBeam.ts`) et branche-le dans `planBeam`. Dans `expandTurn`, `shieldOf` lit le bouclier du tour `k` au lieu de l'entité ; `book.resolveBoost(stats, boosts, 0, shieldOf(enemy))` reçoit donc la bonne valeur. Les tables de mon livre sont déjà en cache par valeur de bouclier (`CombatBook.at`, clé statistiques + bouclier).
5. Bulbes simulés : `strike` (`BookSummon.ts:206-221`) lit le bouclier sur l'entité et garde une seule table par ennemi (`model.tables`, clé = identifiant de l'ennemi, ligne 215). Donne-lui le bouclier du tour simulé (la scène du bulbe est construite par `sceneOf`, dans `BookBeam.ts`, qui connaît `k`) et fais dépendre la clé du cache de ce bouclier.
6. Ne change rien au tour joué : à `k = 0`, mêmes tables, mêmes scores qu'aujourd'hui. `idleBoostCredit` ne sert qu'au tour joué : il ne change pas.
7. Journal : ajoute à la ligne `[Book] ops` (`BookPlanner.ts`, lignes 327-329) le nombre de tables construites pendant cette recherche (différence de `catalog.book.tablesBuilt`, qui est cumulé sur tout le combat). Ajoute le champ sans changer le reste de la ligne : `refactoring/sondes/budget-recherche/extract.py` la lit, et les fiches 02 et 05 s'appuient sur elle. Mesure aussi le coût de la lecture de l'étape 2 (il entre dans `prepare`).
8. Documents, dans le même commit : `docs/strategies.md`, section « Livre » : l'hypothèse « l'ennemi relance son bouclier dès que la puce est prête », en place, sans ajouter de ligne (250 lignes pour un budget de 250) ; `docs/observation-et-faisceau.md` : « Préparation » (la lecture), « Passage au tour simulé suivant » (ligne 206 : un ennemi « ne se protège pas » n'est plus vrai), ligne `[Book] ops` de la liste des lignes de journal.
9. Incrémente `// file version: N` de chaque fichier `.ts` modifié, ajoute une ligne à `ChangeLog.md`. Ligne `Stratégie:` : valeur du bouclier lue aux tours simulés avant et après, et coût mesuré.

## Tests de régression attendus

Tous dans `tests/combat-book-beam.test.mjs` (existe), sauf mention. Les ennemis des mondes de test portent `absoluteShield`, `effects` et `chips` : renseigne-les.

- **Test 1, expiration.** Cible à bouclier absolu 73 porté par un effet à un tour restant, aucune puce de bouclier prête ; mes étincelles sont entièrement absorbées par 73. Attendu : le combo du tour simulé 2 (`best.steps[1]`) est lu avec un bouclier 0 et ses étincelles valent plus que 0. Échoue aujourd'hui : 0 (déduit par lecture, `shieldOf` rend 73 à tous les tours).
- **Test 2, relance.** Même cible, avec une puce de bouclier prête à son prochain tour (`currentCooldownOf` rend 1 ou 0). Attendu : le tour simulé 2 garde un bouclier, celui de la puce relancée. Donne à la puce une valeur différente de 73 pour que le test distingue « relancé » de « figé » : avec la même valeur, il passerait déjà aujourd'hui.
- **Test 3, tour joué inchangé** (ajout de la relecture). Dans les deux mondes ci-dessus, le tour 1 lit le bouclier 73. `tests/book-beam-equivalence.test.mjs` (existe) : valeurs figées inchangées, ses ennemis n'ont ni bouclier ni effet.
- **Test 4, bulbe simulé** (ajout de la relecture). Avec un de mes bulbes sur le terrain, son tir du tour simulé 2 lit le même bouclier que le mien (0 après expiration). Échoue aujourd'hui pour la même raison que le test 1.

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : le cache des tables d'un bulbe n'est pas par bouclier.** La fiche dit que « les tables sont déjà mises en cache par valeur de bouclier ». Vu à la relecture : c'est vrai de mon livre (`CombatBook.at`), pas du modèle d'un bulbe : `BulbModel.tables` (`BookSummon.ts:57-58` et `:215-218`) garde une table par identifiant d'ennemi, avec le commentaire « ses boucliers ne changent pas pendant la planification ». Sans l'étape 5, un bulbe simulé lirait à tous les tours le bouclier de sa première lecture.
- **Bouclier lancé par une autre entité.** Le constat ne parle que des puces de l'ennemi lui-même. Or un bouclier peut venir d'un bulbe (casque du bulbe sur son invocateur : 17 des 73 points dans 55082504). `effect.caster` et `effect.item` disent qui l'a lancé et avec quoi ; dans les types locaux, `caster` et `item` peuvent être un objet ou un identifiant (`types/leekwars.d.ts:36-50`). Au minimum, un tel bouclier expire à sa durée. Dis dans ta réponse si tu simules aussi sa relance par son lanceur, et pourquoi.
- **Hypothèse de relance.** « Relance dès que possible » est pessimiste si l'ennemi ne relance pas. C'est le comportement observé (55082504), pas une certitude : écris-la comme hypothèse dans `docs/strategies.md`.
- **Bouclier sans effet lisible.** Aux tours simulés, pars de la valeur lue en direct et retires-en les effets expirés, plutôt que de refaire la somme des effets : un bouclier que la lecture des effets n'explique pas reste compté, comme aujourd'hui. Une vulnérabilité est un bouclier négatif (contrat, section 8) : `itemNet` la ramène à 0, ne la traite pas ici.
- **`currentCooldownOf`.** La méthode est optionnelle dans les types (`types/leekwars.d.ts:107`) et absente des mondes de test. Pour un bulbe, son absence vaut « prête » (`simBulbOf`, `BookSummon.ts:137-143`). Dis ce que tu retiens pour une puce ennemie.
- **Coût.** Plus de tables à construire : une par valeur de bouclier et par état de statistiques (avec un bouclier absolu, `resolveBoost` construit une table de plus par boost de force). Dans 55082504 il n'y a que quatre valeurs (0, 17, 56, 73). Coût non mesuré : c'est l'objet de l'étape 7.
- **Mesure.** La sonde ne compte que les boucliers absolus ; le relatif suit la même règle par lecture, sans mesure.
- **Sondes.** `refactoring/sondes/boucliers-degats/enemy_shield_persistence.py` est un point de départ non maintenu : chemins absolus à adapter.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/BookEnemyModel.ts` (calcul du bouclier au tour `k`)
- `src/Classes/Plannification/BookBeam.ts` (`BeamEnv`, `expandTurn` : `shieldOf` ; `sceneOf` pour les bulbes)
- `src/Classes/Plannification/BookPlanner.ts` (`planBeam` : lecture une fois par recherche, branchement, ligne `[Book] ops`)
- `src/Classes/Plannification/BookSummon.ts` (`strike`, scène du bulbe, cache `BulbModel.tables`)
- `tests/combat-book-beam.test.mjs`
- `docs/strategies.md`
- `docs/observation-et-faisceau.md`
- `ChangeLog.md`

`types/leekwars.d.ts` déclare déjà `Entity.effects`, `Effect.turns` et `Chip.currentCooldownOf` : rien à y ajouter.

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `feat(livre): bouclier de la cible avec durée et relance simulées`

## Hors périmètre

- Rien de particulier.
- La partie « gradient vers la case de tir » du constat d'origine : non jugée par l'étude (ajout de la relecture, repris du constat).
- Retirer le bouclier qu'un bulbe ennemi a posé quand ce bulbe meurt dans l'état simulé : fiche 120 (ajout de la relecture).

## Critères de fin

- Le coût en tables supplémentaires est journalisé dans la ligne `[Book] ops`.
- L'hypothèse « relance dès que possible » est écrite dans `docs/strategies.md`.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Aucun fichier d'un autre couloir n'est touché : la lecture des effets et des recharges de l'ennemi se fait dans `planBeam`, pas dans `src/Classes/Context/`.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Code : `shieldOf` lit `enemy.enemy.absoluteShield` et `relativeShield`, qui sont des accesseurs en direct (objects.js : getAbsoluteShield, 15 opérations), à chaque `expandTurn`, donc la même valeur pour k = 0, 1, 2. `SimEnemy` ne porte aucun bouclier.

Moteur : le bouclier tombe au début du tour de son lanceur quand `turns` atteint 0. `entity.effects` donne type, valeur et tours restants (getEffects, 25 opérations) ; `chip.currentCooldownOf(entity)` donne la recharge d'une puce ennemie (getCooldown, 30 opérations).

MESURE (refactoring/sondes/boucliers-degats/enemy_shield_persistence.py, 212 combats de Kassbi avec le livre, 2 328 observations « tour de Kassbi × poireau ennemi ») :
- bouclier absolu présent dans 815 observations (35 %) ;
- au tour suivant (749 cas) : identique 48 %, plus faible 41 % (dont nul 30 %), plus fort 11 % ;
- deux tours plus tard (663 cas) : identique 35 %, plus faible 51 % ;
- sans bouclier (1 467 cas) : un bouclier apparaît au tour suivant dans 16 % des cas.

Corrections de détail : dans 55082504 le bouclier vaut 0 aux tours 5, 9, 13, 25, 37 et 17 (pas 0) aux tours 17, 21, 29, 33. 55084891 tours 15 à 17 : 90 / 142 / 142, conforme. Je n'ai pas recompté les « 30 tours sur 49 annulés par le bouclier ».

La proposition (durée lue dans les effets) est juste mais incomplète : sans la RELANCE elle devient optimiste. Dans 55082504 le bouclier revient le tour qui suit sa chute, à chaque cycle.

</details>
