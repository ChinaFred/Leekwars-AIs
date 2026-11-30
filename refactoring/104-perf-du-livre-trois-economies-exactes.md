---
id: "104"
titre: "Trois économies d'opérations exactes dans le livre"
couloir: FSC
priorite: P1
moteur: opus
reflexion: high
taille: M
depend_de: [02, 06]
parallele_avec_precedente: non
autres_couloirs: []
decision_eleveur: non
etat: a-faire
---
# 104 · Trois économies d'opérations exactes dans le livre

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (103) | Non : même couloir, une fiche à la fois. |
| Dépend de | 02, 06 |
| Débloque | 207 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Réduire le coût du livre par trois changements qui ne modifient aucun calcul : lecture du danger par identifiant de case, danger déjà calculé passé à la recherche de repli, et un livre gardé par entité au lieu d'une seule place.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

Chemins abrégés : `BookBeam.ts`, `BookPlanner.ts`, `BookEnemyModel.ts`, `BookCatalog.ts`, `BookSummon.ts` et `CombatBook.ts` sont sous `src/Classes/Plannification/`. « Prototype » : un essai fait pendant l'étude sur une copie de `dist/` modifiée hors du dépôt (non conservée) ; cette fiche décrit le changement. « État réel » : un tour rejoué à partir d'un combat archivé (`LWGarden/Data/fights/`) dans le modèle de coût de `refactoring/sondes/accesseurs-ops/`. Les coûts de cette fiche sortent de ce modèle : ils sont déduits, pas mesurés en combat.

### Constat 1 — nouveau, trouvé pendant la vérification

Source : vérification « accesseurs-ops », constat nouveau 1.

**Ce qui est établi.** `nearestKnownOf` (`BookEnemyModel.ts`, lignes 95-113) rend la case connue qui donne le danger d'une case. À chaque appel, elle calcule sa clé par `cell.x * 4096 + cell.y` (ligne 98), même quand la case est connue : deux accesseurs natifs facturés. Pour une case inconnue, elle parcourt toutes les cases connues et lit quatre coordonnées par case connue (ligne 106). `dangerAt` et `partAt` passent par elle (`BookPlanner.ts`, lignes 309-310) ; la table `known` est bâtie avec la même clé (`BookPlanner.ts`, lignes 203 et 227).

**Ampleur.** DÉDUIT par le modèle de coût : sur 96 états réels, 3,8 % des opérations du tour en moyenne (9e décile 5,9 %). Prototype (clé `cell.id`, coordonnées rangées en champs, coordonnées de la case demandée lues une fois) : 4,3 % du tour gagnés en médiane quand tout est prêt (9e décile 6,6 %, maximum 9,0 %), 6,5 % avec les boosts en recharge (9e décile 10,0 %), mêmes plans à profondeur égale. C'est le meilleur rapport gain / effort des trois changements. Avec le prototype, un seul test était à adapter (étape 6 du commit 1).

### Constat 2 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « accesseurs-ops », verdict 5 ; constats d'audit : faisceau-12.

**Ce qui est établi.** `bestRetreat` (`BookBeam.ts`, lignes 814-861) cherche la case de repli d'un groupe d'actions. Pour chacun des groupes raffinés (12 au plus, `REFINE_KEEP`), elle recalcule le danger de chaque case atteinte (`stateDanger`, ligne 852). Or la boucle des candidats d'`expandTurn` vient de calculer ce même danger pour toutes les cases de la même zone (ligne 1390). Elle relit aussi `cell.x` et `cell.y` huit fois par case visitée pour trouver ses quatre voisines (lignes 837-838).

**Ampleur.** DÉDUIT par le modèle de coût : 2 à 6 % du tour selon le nombre de groupes raffinés. Prototypes sur 287 états réels : le danger passé en tableau rend 2,3 % du tour (boosts en recharge) à 3,3 % (tout prêt), jamais négatif ; les voisines calculées à la première visite d'une case rendent 2,1 à 6,2 % ; calculées d'avance pour toute la zone, elles rendent 5,8 % quand 12 groupes se partagent la zone, mais 0,7 % et parfois une perte avec peu de groupes. La phase `retreat` pèse 14,8 à 22 % du tour dans les rejeux de la vérification (une première mesure donnait 8,9 à 14,2 %) : ces changements en reprennent un quart à un tiers. Avec les prototypes, la suite donnait le même résultat qu'avant (949 tests réussis sur 956 des deux côtés), `tests/book-beam-equivalence.test.mjs` compris.

### Constat 3 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « accesseurs-ops », verdict 8 ; constats d'audit : livre-preparation-10, mesures-ops-13.

**Ce qui est établi.** `bookFor` (`BookCatalog.ts`, lignes 96-107) garde le livre de combat dans une seule variable du module (`cached`, ligne 88). Sa clé est la liste `refs`, qui commence par l'arme en main (ligne 97) et se compare position par position (lignes 99-100). Le livre est donc rebâti à chaque changement d'arme tenue, et dès qu'une autre entité est planifiée dans le même module entre deux tours du chef : un bulbe qui joue (il exécute le module de son invocateur), ou un allié pour qui le chef calcule un plan (`planForAllies`, `src/Team/TeamPlans.ts`). De plus, `modelOf` (`BookSummon.ts`, ligne 82) crée un `CombatBook` par modèle de bulbe à chaque `planBeam` (`bulbModelOf`, appelé à `BookPlanner.ts:184`).

**Ampleur.** DÉDUIT par le modèle de coût, sur 54 états réels comparables (même profondeur, mêmes nœuds, même plan), livre remis à zéro contre livre gardé : + 5,2 % du tour en médiane (1er décile 2,9 %, 9e décile 7,6 %, maximum 13,3 %), soit environ 54 000 opérations par tour du chef où le livre est perdu. La préparation passe de 26 405 à 43 415 opérations, et la boucle des candidats en prend 12 000 de plus (tables relues). Une première estimation donnait moins de 1 % du tour. Fréquence : rare en solo (4 combats archivés avec changement d'arme tenue) ; à chaque tour dès qu'un bulbe vit (la puce `puny_bulb` est équipée) ou qu'un allié est planifié.

## Travail demandé

Trois commits, dans cet ordre. Chacun est indépendant des deux autres et ne change aucun résultat : mêmes dangers, mêmes plans, mêmes unités de travail (`budget.tick` inchangés partout). Les fiches 101 à 103 sont intégrées avant celle-ci et ont modifié `BookBeam.ts` : retrouve chaque endroit par le nom de la fonction, pas par le numéro de ligne. Pour chaque commit : écris d'abord le test de la section suivante, vois-le échouer, puis fais le changement.

### Commit 1 — `perf(livre): danger d'une case lu par son identifiant`

1. `BookEnemyModel.ts`, interface `KnownDanger` (lignes 83-88) : ajoute deux champs `x` et `y`, les coordonnées de `cell`, lues une fois à la construction.
2. `BookEnemyModel.ts`, `nearestKnownOf` (lignes 95-113) : la clé de `known` et celle du mémo deviennent `cell.id`. Pour une case inconnue, lis `cell.x` et `cell.y` une seule fois avant la boucle, et compare avec `entry.x` et `entry.y`.
3. Garde l'ordre de parcours (`known.values()`) et le `<` strict de la ligne 107 : à distance égale, la première case connue gagne, comme aujourd'hui.
4. `BookPlanner.ts`, `planBeam` : remplis `known` avec la clé `entry.cell.id` et les champs `x` et `y`, aux deux endroits : zone du tour (lignes 200-206) et zone du boost de PM (lignes 222-231, où le champ `key` de `extra` devient aussi l'identifiant). L'ordre d'insertion ne change pas.
5. `BookPlanner.ts`, `cellAt` (lignes 253-260) lit aussi `known`, mais par coordonnées (`known.get(x * 4096 + y)`, ligne 254). Avec la nouvelle clé, cette lecture rendrait une mauvaise case (voir « Risques »). Donne à `cellAt` un accès par coordonnées qui ne dépend plus de la clé de `known`, par exemple une table `x * 4096 + y` → case bâtie à son premier appel (`cellAt` ne sert qu'avec une puce d'invocation). Elle doit rendre les mêmes cases qu'aujourd'hui.
6. Adapte le test « enemy hypotheses are replaceable functions » (`tests/combat-book-beam.test.mjs`, ligne 286) : il bâtit `known` à la main avec l'ancienne clé et des cases sans `id` (ligne 291). Garde son intention : la case connue la plus proche donne le danger.
7. Ne touche pas à `toZone` (`BookPlanner.ts`, lignes 212-213) dans ce commit : sa table `byKey` reste par coordonnées, `bestRetreat` la lit ainsi.

### Commit 2 — `perf(livre): le repli réutilise le danger déjà calculé`

1. `expandTurn` (`BookBeam.ts`) : dans la boucle des candidats, range le danger de chaque case de la zone (`stateDanger`, ligne 1390) dans un tableau indexé comme `zone.cells`. La boucle passe par toutes les cases de la zone avant le raffinement ; une coupure de budget pendant cette boucle sort d'`expandTurn` avant tout appel à `bestRetreat`.
2. `bestRetreat` (lignes 814-861, appelée ligne 1610) : reçois ce tableau et lis-y le danger de la case, au lieu d'appeler `stateDanger` (ligne 852). Le retrait de la part des cibles tuées (`spared`, ligne 853) reste fait par groupe, sur la valeur lue.
3. Voisines : dans `bestRetreat`, calcule les indices de zone des quatre voisines d'une case à sa première visite seulement, et garde-les sur la zone (tableau rempli à la demande, par indice de case). Les groupes suivants, et les nœuds qui partagent la zone, les relisent sans accéder à `cell.x` ni `cell.y`.
4. Ne calcule pas les voisines en bloc dans `toZone` (`BookPlanner.ts`, ligne 212) : le gain devient nul ou négatif quand peu de groupes se partagent la zone.
5. Le champ ajouté à `Zone` (`BookBeam.ts`, ligne 90) doit être facultatif et créé par `bestRetreat` : trois tests bâtissent une `Zone` à la main (`tests/combat-book-beam.test.mjs:820`, `tests/book-follow-up.test.mjs:204`, `tests/book-focus.test.mjs:147`).
6. Ne réutilise pas les tableaux de travail de `bestRetreat` (`distance`, `origin`, `buckets`) d'un groupe à l'autre : rien de mesurable à gagner.
7. Ne change ni l'ordre de visite, ni le départage (moindre danger, puis moindre coût), ni `env.budget.tick(visited + count)` (ligne 846).

### Commit 3 — `perf(livre): un livre de combat gardé par entité`

1. `BookCatalog.ts`, `bookFor` (lignes 96-107) : remplace la variable `cached` (ligne 88) par une table de livres par identifiant d'entité (`me.id`).
2. La clé d'un livre ne dépend plus de l'arme en main : c'est l'ensemble des items (armes et puces). L'arme en main reste un paramètre de lecture (`held`, calculé à `BookPlanner.ts:210` par recherche dans `book.items`).
3. Un livre gardé est rendu tel quel, avec ses tables, tant que l'ensemble des items est le même et que son `maxTp` suffit (condition `cached.book.maxTp >= need` d'aujourd'hui). Sinon il est rebâti et remplace l'ancien pour cette entité.
4. `resetBookCache` (ligne 110) vide toute la table : les tests l'appellent avant chaque monde.
5. `BookSummon.ts` : mémorise le modèle rendu par `bulbModelOf(chip, level)` (lignes 89-109) par (puce, niveau). La clé est l'objet puce, pas son `id` : `bookFor` compare déjà ses items par identité, et des tests bâtissent deux puces de même `id` et de contenus différents (`tests/summon-value.test.mjs`, ligne 44).
6. Ne mémorise pas `bulbModelOfEntity` (`BookSummon.ts`, lignes 112-117) : il lit les caractéristiques réelles du bulbe, qui changent avec ses boosts, et son champ `tables` (ligne 58) garde une table par ennemi bâtie avec les boucliers du moment.
7. Livre sans attendre une mesure en combat : le changement est exact.

### Dans chaque commit

1. Incrémente `// file version: N` de chaque fichier `.ts` modifié.
2. Message de commit : la ligne `Stratégie:` dit que les calculs sont inchangés, et que moins d'opérations ouvre plus souvent le 3e tour simulé (contrat, section 4). Ce n'est donc pas « aucun changement de comportement ».
3. Donne le gain avec son étiquette. Sans compteur d'opérations hors combat (voir « Risques »), donne les compteurs du test (lectures de coordonnées, appels à `dangerAt`, livres bâtis) et reprends le chiffre de l'étude en le disant déduit.
4. `docs/observation-et-faisceau.md` : corrige une phrase seulement si elle décrit ce qui change (la ligne 209 cite `nearestKnownOf`, « entrée mémoïsée par case » : elle reste vraie). `ChangeLog.md` : une ligne par commit.

## Tests de régression attendus

- **Commit 1 — `tests/combat-book-beam.test.mjs` (existe ; il importe déjà `nearestKnownOf`).** Un ensemble aléatoire de cases connues, puis toutes les cases d'une grille : `nearestKnownOf` rend la même entrée qu'une recherche de référence écrite dans le test (distance de Manhattan la plus petite, la première insérée à égalité). Les cases du test comptent les lectures de `x` et `y` (accesseurs). Attendu : aucune lecture de coordonnée pour une case connue ; deux au plus pour une case inconnue (les siennes, une fois), quel que soit le nombre de cases connues ; aucune au second appel pour la même case. Échoue aujourd'hui : deux lectures pour une case connue, quatre par case connue pour une case inconnue (lecture du code, lignes 98 et 106).
- **Commit 1 — `tests/book-beam-equivalence.test.mjs` (existe).** Inchangé : mêmes plans, mêmes scores, mêmes unités de travail.
- **Commit 1 — `tests/combat-book-beam.test.mjs`, à côté des tests d'invocation (aide `summonBeam`, ligne 658).** Un monde avec une puce d'invocation où le poireau est près du coin (0,0) de la grille de test, par exemple en (1,1) : les cases connues y ont de petits identifiants (dans cette grille, la case (x,0) a l'identifiant x), et `cellAt(0, y)` est appelé pour les cases d'invocation. Attendu : la même case d'invocation qu'avant le changement (relève-la d'abord). Les tests d'invocation existants placent le poireau en (6,5) : aucune case connue n'y a un identifiant égal à un `y` demandé, ils ne verraient pas l'erreur décrite dans « Risques ». Ce test passe aujourd'hui ; il doit passer après.
- **Commit 2 — `tests/combat-book-beam.test.mjs`.** Le test « simulated turn with a dead enemy and a finishing shot… » (ligne 809) bâtit déjà un environnement à la main et appelle `expandTurn` : reprends ce montage, sans puce d'invocation, et compte les appels à `env.dangerAt` pendant un `expandTurn`. Attendu : au plus un appel par case de la zone, plus un par étape de repli construite (`stepOf` relit le danger de la case finale, ligne 1616 ; 12 groupes raffinés au plus). Échoue aujourd'hui : chaque groupe raffiné rappelle `dangerAt` pour chaque case qu'il atteint.
- **Commit 2 — `tests/book-beam-equivalence.test.mjs`.** Inchangé, unités de travail comprises.
- **Commit 3 — `tests/book-multi-weapon.test.mjs` (existe, mondes à deux armes), ou un nouveau `tests/book-cache.test.mjs`.** `bookFor(moi)`, puis `bookFor(allié)`, puis `bookFor(moi)` : le troisième appel rend le même objet que le premier, avec ses tables (`tablesBuilt` inchangé). Même objet après un changement de l'arme tenue. Mêmes combos lus avant et après ce changement, pour le même `held`, qu'avec un livre rebâti. Échoue aujourd'hui : le troisième appel et le changement d'arme rebâtissent le livre (lecture du code).
- **Commit 3 — `tests/team-bulbs.test.mjs` (existe).** `bulbModelOf(puce, 49)` appelé deux fois rend le même objet ; avec un autre niveau, ou une autre puce de même `id`, un autre objet. Échoue aujourd'hui pour le premier cas.

## Risques et points d'attention

- **À VÉRIFIER AVANT D'AGIR : `known` a un troisième lecteur, par coordonnées.** Les emplacements relevés par l'étude pour le constat 1 sont `BookEnemyModel.ts:95` et `:106`, `BookPlanner.ts:203`, `:227` et `:309`. Vu à la relecture : `cellAt` (`BookPlanner.ts`, lignes 253-260) lit aussi `known`, par `x * 4096 + y`, pour les cases d'invocation et les pas des bulbes simulés. Si `known` passe à la clé `cell.id` sans que `cellAt` change, `cellAt(0, y)` rend la case d'identifiant `y` dès qu'elle est connue (un petit identifiant, pour `y` positif), sans erreur visible ; partout ailleurs `cellAt` ne trouve plus rien dans `known` et paie un appel natif de plus par case. L'étape 5 du commit 1 traite ce point ; l'étude ne dit pas si son prototype le traitait.
- **Constat 2.** Risque faible : le danger est relu sur le même indice de zone, et une coupure de budget pendant la boucle des candidats sort avant le raffinement. L'étape de repli construite (`stepOf`, ligne 1616) relit encore le danger de sa case finale : c'est attendu.
- **Constat 3, mémoire.** Un livre par entité planifiée (quelques dizaines de tables chacun) ; un bulbe mort laisse son livre dans la table.
- **Constat 3, ordre des items.** Aujourd'hui l'arme en main est placée en tête de `refs` : l'ordre des items du livre change quand elle change. Avec une clé indépendante de l'arme, l'ordre est celui de la première construction. Or l'ordre des items départage les combos de même total (`CombatBook.ts`, `build` et `buildOption` : comparaison stricte, le premier gagne). Déduit par lecture, non mesuré : les égalités exactes entre armes sont rares. Le test « mêmes combos » du commit 3 doit le couvrir ; si une égalité se départage autrement, dis-le dans le commit.
- **Mesure du gain.** `[Book] ops` ne compte que dans le jeu (`System.operations` vaut 0 hors combat). Le banc de la fiche 05 n'est pas une dépendance de cette fiche. Sans lui, ne donne pas un coût inventé (contrat, section 2) : compteurs du test, et chiffre de l'étude dit « déduit ».
- **Sondes.** `refactoring/sondes/accesseurs-ops/` (`instrument.mjs`, `vworld.mjs`, `replay_turn.mjs`, `batch.py`) est le modèle de coût de l'étude : un point de départ non maintenu, aux chemins absolus à adapter. Les copies optimisées de `dist/` ne sont pas conservées.
- **Autre couloir.** La fiche 202 (couloir ENN) modifie aussi `BookBeam.ts` (`nextState`) et peut-être `BookSummon.ts` (`summonCells`). Ce ne sont pas les mêmes fonctions ; attends-toi au seul conflit de `// file version`.

## Fichiers concernés (prévision)

- `src/Classes/Plannification/BookEnemyModel.ts` (commit 1 : `KnownDanger`, `nearestKnownOf`)
- `src/Classes/Plannification/BookPlanner.ts` (commit 1 : `known`, `cellAt`)
- `src/Classes/Plannification/BookBeam.ts` (commit 2 : `expandTurn`, `bestRetreat`, interface `Zone`)
- `src/Classes/Plannification/BookCatalog.ts` (commit 3 : `bookFor`, `resetBookCache`)
- `src/Classes/Plannification/BookSummon.ts` (commit 3 : `bulbModelOf`)
- `tests/combat-book-beam.test.mjs` (commits 1 et 2)
- `tests/book-multi-weapon.test.mjs` ou `tests/book-cache.test.mjs` (nouveau), et `tests/team-bulbs.test.mjs` (commit 3)
- `tests/book-beam-equivalence.test.mjs` (non modifié : ses valeurs figées doivent rester)
- `docs/observation-et-faisceau.md` (seulement si une phrase décrit ce qui change)
- `ChangeLog.md`

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `perf(livre): danger d'une case lu par son identifiant`
- `perf(livre): le repli réutilise le danger déjà calculé`
- `perf(livre): un livre de combat gardé par entité`

## Hors périmètre

- Toute économie qui change l'ordre des candidats (points 2 et 3 du constat « boucle des candidats »).
- Précision : ce constat « boucle des candidats » est le constat 2 de la fiche 02 (une case sans tir reclassée pour chaque variante de boost, écritures de `tpSpent` et de `boostsCast`, `BookBeam.ts`, lignes 1424-1511). Il est différé : une erreur d'ordre y change le faisceau sans erreur visible. Ne touche pas à l'ordre d'arrivée des candidats.

## Critères de fin

- Chaque commit prouve l'équivalence : mêmes valeurs sur des mondes aléatoires, à travail égal.
- Le gain est chiffré avant et après (journal `[Book] ops` ou banc de la fiche 05), et dit « modélisé » ou « mesuré ».
- Le message de commit dit que moins d'opérations ouvre plus souvent le niveau 3 : ce n'est pas « aucun changement de comportement ».
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.
- Aucun fichier d'un autre couloir n'est touché. `cellAt` rend les mêmes cases qu'avant (commit 1).

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Lu : `const key = cell.x * 4096 + cell.y` à chaque appel de dangerAt et de partAt (10 ops natives même quand la case est connue), puis, pour une case inconnue, `entry.cell.x - cell.x` et `entry.cell.y - cell.y` dans la boucle sur toutes les cases connues (20 ops natives par case connue). Pile d'appel sur 96 états réels : 3,8 % des opérations du tour en moyenne (p90 5,9 %), juste derrière expectedHealOf. Prototype de 6 lignes sur une copie de dist (clé `cell.id`, x et y rangés en champs dans KnownDanger, coordonnées de la case lues une fois hors de la boucle) : gain modélisé de 4,3 % du tour en médiane quand tout est prêt (p90 6,6, max 9,0) et de 6,5 % avec les boosts en recharge (p90 10,0), mêmes plans à profondeur égale. Suite de tests sur la copie : 948 réussis, un seul test à adapter (« enemy hypotheses are replaceable functions », qui construit `known` avec l'ancienne clé). Copie : refactoring/sondes/accesseurs-ops/ (copie optimisée non conservée).

</details>

<details>
<summary>Constat 2</summary>

Lu : BookBeam.ts:814-861 (boucle des voisins l. 837-838, stateDanger l. 852) et l. 1390 (même danger, toutes les cases de la zone, avant le raffinement). Prototypes sur copies de dist, 287 états réels : (1) tableau des dangers rempli par la boucle des candidats et passé à bestRetreat : 2,3 % du tour (boosts en recharge) à 3,3 % (tout prêt), jamais négatif. (2) voisins précalculés pour toute la zone, comme proposé : 5,8 % quand 12 groupes se partagent la zone, mais 0,7 % et parfois négatif avec peu de groupes ; calculés à la première visite d'une case : 2,1 à 6,2 %. Les 956 tests donnent le même résultat qu'avant (949 réussis), book-beam-equivalence compris.

</details>

<details>
<summary>Constat 3</summary>

Lu : BookCatalog.ts:88-107 ; `refs` commence par me.weapon et la comparaison est positionnelle ; BookSummon.ts:82 crée un CombatBook par modèle de bulbe à chaque planBeam. Mesure sur 54 états réels comparables (même profondeur, mêmes noeuds, même plan) : livre remis à zéro entre deux tours contre livre chaud, +5,2 % du tour en médiane (p10 2,9, p90 7,6, max 13,3), soit 54 k ops ; prepare passe de 26 405 à 43 415 (cohérent avec les +12 k mesurés par l'auditeur) et cand prend 12 k de plus, que l'auditeur ne voyait pas.

</details>
