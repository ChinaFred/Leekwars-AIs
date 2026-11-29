---
id: "120"
titre: "Donner une valeur à la mort d'un bulbe ennemi au lieu de l'exclure des cibles"
couloir: FSC
priorite: P3
moteur: fable
reflexion: xhigh
taille: L
depend_de: [109, 119]
parallele_avec_precedente: non
etat: a-faire
---
# 120 · Donner une valeur à la mort d'un bulbe ennemi au lieu de l'exclure des cibles

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **très élevé (`xhigh`)** |
| Parallèle avec la fiche précédente (119) | Non : même couloir. |
| Dépend de | 109, 119 |
| Débloque | aucune |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P3 — à décider sur mesures |
| Taille | L (plusieurs sessions) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Une invocation ennemie qui n'a pas pu me toucher n'est jamais visée : c'est un filtre posé à côté du score. Or tuer un bulbe de soutien retire d'un coup les boucliers et boosts qu'il a lancés. Remplacer le filtre par une valeur que le score lit.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — nouveau, trouvé pendant la vérification

Source : vérification « heuristiques », constat nouveau 1.

**Ce qui est établi.** Règle des cibles : un bulbe ennemi de soutien n'est jamais visé, alors que sa mort retire d'un coup les boucliers et boosts qu'il a lancés

**Emplacements.** src/Classes/Context/Targets.ts:24, src/Classes/Plannification/BookPlanner.ts:111, src/Classes/Plannification/BookPlanner.ts:141

**Effet.** Famille 1 : le filtre retire du faisceau une cible dont la valeur est réelle (bouclier et protéine retirés immédiatement, 6 PT de réinvocation pour l'adversaire). Le score ne peut pas la voir : il ne valorise que les dégâts, la mise à mort et la part de danger d'un mort. Fréquence mesurée du filtre : 104 tours dans 5 combats.

### Constat 2 — confirmé avec corrections, gravité mineure, effort M

Source : vérification « heuristiques », verdict 10 ; constats d'audit : observation-11, livre-preparation-16, carte-danger-15.

**Ce qui est établi.** Reste de l'inventaire des règles posées à côté du score, classé par famille : (a) règle des cibles, une invocation qui n'a pas pu me toucher n'est pas visée (Targets.ts:24-27) : famille 1 ; (b) tir de piège sur le coffre avant le plan (ChestTrap.ts:113-128) et arme d'ouverture en fin de tour (BookTurn.ts:105) : famille 2 ; (c) borne de 4 ennemis visés (BookPlanner.ts:151), soutien d'allié au tour 1 seulement (BookBeam.ts:1336) : gardes de budget, famille 3 ; (d) danger forfaitaire du coffre (ChestDanger.ts:17-19), `FLEE_NO_SHOT_WEIGHT`, `IDLE_BOOST_SHOT_WEIGHT` : termes DU score, non calibrés, pas des règles hors score.

**Ampleur.** MESURÉ : seule (a) a un enjeu chiffré (voir le constat nouveau). Arme d'ouverture : 1 PT de reste au tour 1, enjeu nul avec une seule arme utile. Borne d'ennemis : jamais atteinte, mais elle écarterait le livre à chaque tour d'un combat à 5 cibles ou plus.

## Travail demandé

**Pour le constat 1.** Remplacer le filtre par une valeur notée par le score : garder les invocations ennemies dans l'état ; la mort de l'une vaut les effets qu'elle a lancés (lisibles dans les `effects` des ennemis par leur `caster`) plus sa valeur moyenne de soutien restante, modèle symétrique de `BookSummonValue`. Hypothèse de modèle à documenter : un bulbe ennemi se comporte comme la moyenne mesurée de mes bulbes. Le garde-fou d'origine (623 dégâts du repli perdus sur des bulbes inoffensifs) est alors tenu par la valeur, nulle pour un bulbe sans effet lancé. Test : cible à bouclier absolu dont 17 points viennent d'un bulbe à portée d'étincelle, PT restants : le plan tue le bulbe.

**Pour le constat 2.** (a) Remplacer le filtre par une valeur (constat nouveau). (b) Laisser : enjeu nul. (c) Tronquer aux 4 cibles les plus proches au lieu d'écarter le livre, quand un combat à 5 ennemis existera. (d) Rien à déplacer : ce sont des poids à calibrer.

## Tests de régression attendus

- À définir par l'agent : un test qui échoue sans le changement (règle du dépôt), ou dire pourquoi aucun test ne s'applique.

## Risques et points d'attention

- **Constat 2.** Faible ; (a) dépend d'un modèle de valeur des bulbes ennemis.

## Fichiers concernés (prévision)

- src/Classes/Context/Targets.ts
- src/Classes/Plannification/BookBeam.ts
- src/Classes/Plannification/BookSummonValue.ts
- tests/
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `feat(livre): la mort d'un bulbe ennemi a une valeur, il n'est plus exclu des cibles`

## Hors périmètre

- Les points (b), (c) et (d) du second constat : enjeu nul ou combat à 5 ennemis inexistant.

## Critères de fin

- Le garde-fou d'origine du filtre est relu avant de l'ôter : dire ce qu'il protégeait et montrer que le score le couvre.
- Hypothèse de modèle écrite dans `docs/strategies.md` : un bulbe ennemi se comporte comme la moyenne mesurée de mes bulbes.
- Touche `src/Classes/Context/Targets.ts` (couloir ENN).
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Moteur (state/Entity.java, `die()`, lignes 1078-1083, lu par GET) : à la mort d'une entité, tous les effets qu'elle a LANCÉS sont retirés de leurs cibles. Combat 55082504 (défaite, 38 tours), journal `[Book] summons not targeted (never hit me): puny_bulb #4` ; fight.json (bulb_shield.py) : le casque du bulbe #4 donne 17 des 73 points de bouclier absolu de Guirum pendant 16 des tours 11 à 35. Aux 25 tours 11 à 35, depuis la case de tir de Kassbi, ce bulbe (91 PV, sans bouclier propre) est à 10 cases, portée de l'étincelle sans ligne de vue ; 7 PT restent inutilisés à 19 de ces tours (deux étincelles, environ 62 dégâts bruts : bulbe mort en deux tours). Sans son casque, le flash passe de 14 à 31 nets par tour.

</details>

<details>
<summary>Constat 2</summary>

Inventaire exact à la lecture ; le classement des auditeurs mélange des règles hors score et des termes du score. Recomptes : (a) 104 tours dans 5 combats avec `summons not targeted` ; (b) tir de piège : 4 tours dans 3 combats ; arme d'ouverture : 248 combats, toujours au tour 1, 1 PT pris sur les restes, source « plan » 22 fois et règle de repli 143 fois ; (c) `enemies bound` : 0 occurrence. Non vérifié : le détail « dernière tique d'un poison expiré rend suspects tous les ennemis à portée » d'observation-11.

</details>
