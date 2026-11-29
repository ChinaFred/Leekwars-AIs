---
id: "104"
titre: "Trois économies d'opérations exactes dans le livre"
couloir: FSC
priorite: P1
moteur: opus
reflexion: high
taille: M
depend_de: [103]
parallele_avec_precedente: non
etat: a-faire
---
# 104 · Trois économies d'opérations exactes dans le livre

| | |
|---|---|
| Moteur | **Opus** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (103) | Non : même couloir. |
| Dépend de | 103 |
| Débloque | 105 |
| Couloir | FSC — Livre et faisceau (`src/Classes/Plannification/Book*.ts`, `CombatBook.ts`, `AllySupport.ts`, `StrengthBoost.ts`) |
| Priorité | P1 — à faire d'abord |
| Taille | M (une journée d'agent) |
| Agents | `developpeur`, puis `testeur` |

Avant de commencer : lire `refactoring/CONTRAT.md` (règles communes à toutes les fiches). Cette fiche se suffit à elle-même pour le reste.

## Mission

Réduire le coût du livre par trois changements qui ne modifient aucun calcul : lecture du danger par identifiant de case, danger déjà calculé passé à la recherche de repli, et un livre gardé par entité au lieu d'une seule place.

## Constats vérifiés

Chaque constat a été établi par l'étude du 29 novembre 2026 (commit `791ed05`), puis vérifié de façon contradictoire. Les numéros de ligne valent pour ce commit : les relire avant de modifier.

### Constat 1 — nouveau, trouvé pendant la vérification

Source : vérification « accesseurs-ops », constat nouveau 1.

**Ce qui est établi.** nearestKnownOf recalcule sa clé par cell.x et cell.y à chaque lecture de danger et relit quatre coordonnées par case connue : deuxième site natif du tour, absent des emplacements cités

**Emplacements.** src/Classes/Plannification/BookEnemyModel.ts:95, src/Classes/Plannification/BookEnemyModel.ts:106, src/Classes/Plannification/BookPlanner.ts:203, src/Classes/Plannification/BookPlanner.ts:227, src/Classes/Plannification/BookPlanner.ts:309

**Effet.** 4 à 6,5 % des opérations de chaque tour du livre, pour une lecture de table. C'est le meilleur rapport gain/effort du lot.

### Constat 2 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « accesseurs-ops », verdict 5 ; constats d'audit : faisceau-12.

**Ce qui est établi.** bestRetreat recalcule le danger de chaque case atteinte pour chacun des groupes raffinés alors que la boucle des candidats vient de le calculer, et relit cell.x et cell.y huit fois par case visitée pour chercher ses voisins.

**Ampleur.** MODÉLISÉ : 2 à 6 % du tour selon le nombre de groupes raffinés. La phase retreat pèse 14,8 à 22 % du tour dans mes rejeux (8,9 à 14,2 % mesurés par les auditeurs) : les corrections en reprennent un quart à un tiers.

### Constat 3 — confirmé avec corrections, gravité moyenne, effort S

Source : vérification « accesseurs-ops », verdict 8 ; constats d'audit : livre-preparation-10, mesures-ops-13.

**Ce qui est établi.** Le livre de combat est gardé dans une seule place du module, avec une clé qui commence par l'arme en main : il est rebâti à chaque changement d'arme tenue et dès qu'un bulbe ou un allié est planifié entre deux tours du chef. Le coût est d'environ 5 % du tour du chef, pas de moins de 1 %.

**Ampleur.** MODÉLISÉ : environ 54 k ops par tour du chef où le cache est perdu. Fréquence : rare en solo (4 combats avec changement d'arme tenue), à chaque tour dès qu'un bulbe vit (la puce puny_bulb est équipée) ou qu'un allié est planifié.

## Travail demandé

**Pour le constat 1.** Clé `cell.id` pour `known` et pour le mémo ; champs x et y dans KnownDanger, remplis à la construction dans BookPlanner ; coordonnées de la case demandée lues une fois avant la boucle. Test : valeurs de dangerAt et partAt identiques sur toutes les cases d'un monde aléatoire, et compteur de lectures de cell.x borné.

**Pour le constat 2.** Faire (1) tout de suite. Faire (2) seulement à la première visite de chaque case (tableau par zone rempli à la demande), jamais en bloc dans toZone. La réutilisation des tableaux de travail n'apporte rien de mesurable.

**Pour le constat 3.** Une Map de livres par id d'entité, avec une clé indépendante de l'arme en main (ensemble des items), et le modèle de bulbe mémorisé par (puce, niveau). Pas besoin d'attendre une mesure en combat.

## Tests de régression attendus

- **Constat 2.** tests/book-beam-equivalence.test.mjs inchangé, plus un test qui compte les appels à dangerAt par noeud (au plus un par case de la zone).
- **Constat 3.** bookFor(moi), bookFor(allié), bookFor(moi) rend le même objet avec ses tables ; même objet après changement de l'arme tenue ; mêmes combos lus avant et après.

## Risques et points d'attention

- **Constat 2.** Faible : le danger est relu sur le même indice de zone ; une coupure de budget pendant la boucle des candidats sort avant le raffinement.
- **Constat 3.** Mémoire : un livre par entité planifiée (quelques dizaines de tables). L'arme en main reste un paramètre de lecture (`held`), pas de la clé.

## Fichiers concernés (prévision)

- src/Classes/Plannification/BookPlanner.ts
- src/Classes/Plannification/BookBeam.ts
- src/Classes/Plannification/BookCatalog.ts
- tests/
- docs/observation-et-faisceau.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `perf(livre): danger d'une case lu par son identifiant`
- `perf(livre): le repli réutilise le danger déjà calculé`
- `perf(livre): un livre de combat gardé par entité`

## Hors périmètre

- Toute économie qui change l'ordre des candidats (points 2 et 3 du constat « boucle des candidats »).

## Critères de fin

- Chaque commit prouve l'équivalence : mêmes valeurs sur des mondes aléatoires, à travail égal.
- Le gain est chiffré avant et après (journal `[Book] ops` ou banc de la fiche 05), et dit « modélisé » ou « mesuré ».
- Le message de commit dit que moins d'opérations ouvre plus souvent le niveau 3 : ce n'est pas « aucun changement de comportement ».
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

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

Lu : BookCatalog.ts:88-104 ; `refs` commence par me.weapon et la comparaison est positionnelle ; BookSummon.ts:82 crée un CombatBook par modèle de bulbe à chaque planBeam. Mesure sur 54 états réels comparables (même profondeur, mêmes noeuds, même plan) : livre remis à zéro entre deux tours contre livre chaud, +5,2 % du tour en médiane (p10 2,9, p90 7,6, max 13,3), soit 54 k ops ; prepare passe de 26 405 à 43 415 (cohérent avec les +12 k mesurés par l'auditeur) et cand prend 12 k de plus, que l'auditeur ne voyait pas.

</details>
