---
id: "118"
titre: "Aux tours simulés, le bouclier de la cible expire et se relance"
couloir: FSC
priorite: P3
moteur: fable
reflexion: high
taille: L
depend_de: [117]
parallele_avec_precedente: non
etat: a-faire
---
# 118 · Aux tours simulés, le bouclier de la cible expire et se relance

| | |
|---|---|
| Moteur | **Fable** |
| Niveau de réflexion | **élevé (`high`)** |
| Parallèle avec la fiche précédente (117) | Non : même couloir. |
| Dépend de | 117 |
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

### Constat 1 — confirmé avec corrections, gravité moyenne, effort L

Source : vérification « boucliers-degats », verdict 6 ; constats d'audit : objectifs-en-combat-3.

**Ce qui est établi.** Partie « boucliers adverses » seulement : le bouclier de la cible est relu en direct à chaque tour réel, mais les tours simulés 2 et 3 gardent la valeur du tour réel (BookBeam.ts:1135 et 1146, BookSummon.ts:217). Ni son expiration ni sa relance ne sont simulées.

**Ampleur.** MESURÉ : quand la cible porte un bouclier absolu, la valeur lue par le tour simulé 2 est fausse une fois sur deux (52 %) et celle du tour simulé 3 deux fois sur trois (65 %), dans les deux sens. SUPPOSÉ : l'effet sur le résultat, puisque seul le tour 1 est exécuté ; l'enjeu est le placement pour le tour où le bouclier tombe.

## Travail demandé

**Pour le constat 1.** Lire une fois par tour et par ennemi ses effets de bouclier (valeur, tours restants) et la recharge de ses puces de bouclier. Fournir au faisceau `shieldAt(ennemi, k)` = boucliers encore actifs au tour k + puces de bouclier redevenues prêtes, relancées dès que possible (comportement observé, hypothèse à écrire dans docs/strategies.md). `expandTurn` lit la table `book.at(stats, shieldAt(ennemi, k))`. Les tables sont déjà mises en cache par valeur de bouclier : quelques valeurs par combat (0, 17, 56, 73 dans 55082504). C'est une correction du modèle lu par le score, conforme à la règle d'or. La partie « gradient vers la case de tir » du même constat n'est pas jugée ici.

## Tests de régression attendus

- **Constat 1.** Cible à bouclier absolu 73, un tour restant, aucune puce de bouclier prête : le combo du tour simulé 2 est lu avec bouclier 0 et ses étincelles valent plus que 0 (aujourd'hui 0). Même cible avec une puce de bouclier prête au tour suivant : le tour simulé 2 garde le bouclier.

## Risques et points d'attention

- **Constat 1.** Plus de tables à construire (coût non mesuré, à journaliser dans la ligne « [Book] ops »). L'hypothèse de relance immédiate est pessimiste si l'ennemi ne relance pas. Environ 55 opérations de plus par ennemi et par tour, plus 30 par puce de bouclier.

## Fichiers concernés (prévision)

- src/Classes/Plannification/BookBeam.ts
- src/Classes/Plannification/BookEnemyModel.ts
- src/Classes/Plannification/BookSummon.ts
- tests/
- docs/strategies.md

## Commits attendus

Un commit par changement, au format du dépôt (`Version:`, `Stratégie:`, `Tests:` dès que `src/**/*.ts` change).

- `feat(livre): bouclier de la cible avec durée et relance aux tours simulés`

## Hors périmètre

- Rien de particulier.

## Critères de fin

- Le coût en tables supplémentaires est journalisé dans la ligne `[Book] ops`.
- L'hypothèse « relance dès que possible » est écrite dans `docs/strategies.md`.
- `npm run typecheck` et `npm test` passent ; chaque changement de comportement a un test qui échoue sans lui.
- La réponse finale dit ce qui est mesuré, déduit ou supposé, et ce qui n'a pas été fait.

## Preuves détaillées

Texte des vérificateurs, pour contrôle. Un script cité sous `refactoring/sondes/` est un point de départ non maintenu (voir `refactoring/sondes/README.md`).

<details>
<summary>Constat 1</summary>

Code : `shieldOf` lit `enemy.enemy.absoluteShield` et `relativeShield`, qui sont des accesseurs en direct (objects.js : getAbsoluteShield, 15 opérations), à chaque `expandTurn`, donc la même valeur pour k = 0, 1, 2. `SimEnemy` ne porte aucun bouclier.

Moteur : le bouclier tombe au début du tour de son lanceur quand `turns` atteint 0. `entity.effects` donne type, valeur et tours restants (getEffects, 25 opérations) ; `chip.currentCooldownOf(entity)` donne la recharge d'une puce ennemie (getCooldown, 30 opérations).

MESURE (enemy_shield_persistence.py, 212 combats de Kassbi avec le livre, 2 328 observations « tour de Kassbi × poireau ennemi ») :
- bouclier absolu présent dans 815 observations (35 %) ;
- au tour suivant (749 cas) : identique 48 %, plus faible 41 % (dont nul 30 %), plus fort 11 % ;
- deux tours plus tard (663 cas) : identique 35 %, plus faible 51 % ;
- sans bouclier (1 467 cas) : un bouclier apparaît au tour suivant dans 16 % des cas.

Corrections de détail : dans 55082504 le bouclier vaut 0 aux tours 5, 9, 13, 25, 37 et 17 (pas 0) aux tours 17, 21, 29, 33. 55084891 tours 15 à 17 : 90 / 142 / 142, conforme. Je n'ai pas recompté les « 30 tours sur 49 annulés par le bouclier ».

La proposition (durée lue dans les effets) est juste mais incomplète : sans la RELANCE elle devient optimiste. Dans 55082504 le bouclier revient le tour qui suit sa chute, à chaque cycle.

</details>
